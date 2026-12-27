import { apiFetch, currentAccount } from "./api";

type Page = { id: string | number; [key: string]: unknown };
type Change = { id: string; body: string | null };

function serialize(pages: Page[]) {
  return new Map(pages.map((page) => [String(page.id), JSON.stringify(page)]));
}

// Il journal contiene solo le modifiche locali non confermate. La semplice
// presenza di una vecchia pagina in cache non deve ricrearla sul server.
export class PageSync {
  private previous: Map<string, string>;
  private known: Set<string>;
  private pending = new Map<string, Change>();
  private running: Promise<void> | null = null;
  private key: string;

  constructor(readonly owner: string, serverPages: Page[]) {
    this.key = "taskly_pending_pages_v1:" + owner;
    this.previous = serialize(serverPages);
    this.known = new Set(this.previous.keys());
  }

  private read() {
    const raw = localStorage.getItem(this.key);
    const entries: Change[] = raw ? JSON.parse(raw) : [];
    return new Map(entries.map((change) => [change.id, change]));
  }

  restore() {
    this.pending = this.read();
    for (const change of this.pending.values()) {
      const { id, body } = change;
      if (body === null) this.previous.delete(id);
      else this.previous.set(id, body);
    }
    return Array.from(this.previous.values(), (body) => JSON.parse(body));
  }

  stage(pages: Page[]) {
    const next = serialize(pages);
    const changed: Change[] = [];
    for (const [id, body] of next) {
      if (body !== this.previous.get(id)) changed.push({ id, body });
    }
    for (const id of this.previous.keys()) {
      if (!next.has(id)) changed.push({ id, body: null });
    }
    this.previous = next;
    if (!changed.length) return true;
    for (const change of changed) this.pending.set(change.id, change);
    try {
      const entries = this.read();
      for (const change of changed) entries.set(change.id, change);
      localStorage.setItem(this.key, JSON.stringify([...entries.values()]));
      return true;
    } catch {
      return false;
    }
  }

  private acknowledge(change: Change) {
    if (this.pending.get(change.id) !== change) return;
    this.pending.delete(change.id);
    // Non rimuovere bozze create nel frattempo da un'altra scheda.
    const entries = this.read();
    if (entries.get(change.id)?.body !== change.body) return;
    entries.delete(change.id);
    if (entries.size) localStorage.setItem(this.key, JSON.stringify([...entries.values()]));
    else localStorage.removeItem(this.key);
  }

  get remaining() {
    return this.pending.size;
  }

  flush() {
    if (!this.running) {
      this.running = this.send().finally(() => { this.running = null; });
    }
    return this.running;
  }

  private async send() {
    for (const change of [...this.pending.values()]) {
      if (this.owner !== currentAccount()) return;
      const { id, body } = change;
      if (this.pending.get(id) !== change) continue;
      const base = "/resources/pages";
      const route = base + "/" + encodeURIComponent(id);
      const headers = { "Content-Type": "application/json" };
      try {
        if (body === null) {
          const result = await apiFetch(route, { method: "DELETE" });
          if (!result.ok && result.status !== 404) continue;
          this.known.delete(id);
        } else {
          let result = this.known.has(id)
            ? await apiFetch(route, { method: "PUT", headers, body })
            : await apiFetch(base, { method: "POST", headers, body });
          if (result.status === 404 && this.known.has(id) && this.owner === currentAccount()) {
            result = await apiFetch(base, { method: "POST", headers, body });
          }
          if (!result.ok) continue;
          this.known.add(id);
        }
        // Un salvataggio lento non può cancellare una modifica successiva.
        this.acknowledge(change);
      } catch {
        // La modifica resta in coda per il prossimo tentativo.
      }
    }
  }
}
