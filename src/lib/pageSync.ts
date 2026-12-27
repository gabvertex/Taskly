import { remember } from "./recovery";
import { apiFetch, currentAccount } from "./api";

import { toRow, type FeedTask } from "./taskFeed";

type Page = { id: string | number; [key: string]: unknown };
type Change = { id: string; body: string | null; base?: string | null };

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

  private revisions = new Map<string, string>();
  private blocked = new Set<string>();

  constructor(readonly owner: string, serverPages: Page[], readonly kind: "pages" | "tasks" = "pages") {
    this.key = "taskly_pending_" + kind + "_v1:" + owner;
    for (const page of serverPages) {
      if (typeof page.updatedAt === "string") this.revisions.set(String(page.id), page.updatedAt);
    }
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
      const { id, body, base } = change;
      if (base !== undefined && (this.revisions.get(id) ?? null) !== base && (body || this.known.has(id))) {
        this.blocked.add(id);
      }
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
    for (const change of changed) {
      change.base = this.pending.has(change.id) ? this.pending.get(change.id)?.base : this.revisions.get(change.id) ?? null;
    }
    if (!changed.length) return true;
    const before = this.previous;
    this.previous = next;
    for (const change of changed) this.pending.set(change.id, change);
    try {
      const entries = this.read();
      for (const change of changed) entries.set(change.id, change);
      localStorage.setItem(this.key, JSON.stringify([...entries.values()]));
      remember(this.kind, before, next);
      return true;
    } catch {
      return false;
    }
  }

  private acknowledge(change: Change, revision?: string) {
    if (revision) this.revisions.set(change.id, revision);
    else if (!change.body) this.revisions.delete(change.id);
    const latest = this.pending.get(change.id);
    const entries = this.read();
    const stored = entries.get(change.id);
    if (latest !== change) {
      if (latest) {
        latest.base = revision ?? null;
        if (stored?.body === latest.body) {
          entries.set(change.id, latest);
          localStorage.setItem(this.key, JSON.stringify([...entries.values()]));
        }
      }
      return;
    }
    if (stored?.body === change.body) {
      entries.delete(change.id);
      if (entries.size) localStorage.setItem(this.key, JSON.stringify([...entries.values()]));
      else localStorage.removeItem(this.key);
    }
    this.pending.delete(change.id);
  }

  get conflicts() { return this.blocked.size; }

  // Conserva la versione remota. Le modifiche locali in conflitto diventano
  // copie con id indipendenti. Una cancellazione in conflitto viene annullata.
  preserveCopies() {
    if (currentAccount() !== this.owner) return;
    const entries = this.read();
    for (const id of this.blocked) {
      const current = this.pending.get(id);
      if (!current) continue;
      if (current.body) {
        const copy = JSON.parse(current.body);
        copy.id = crypto.randomUUID();
        delete copy.updatedAt;
        delete copy.deletedAt;
        copy.deleted = false;
        const field = this.kind === "tasks" ? "title" : "label";
        copy[field] = (copy[field] || "") + " (copia locale)";
        entries.set(copy.id, { id: copy.id, body: JSON.stringify(copy), base: null });
      }
      if (entries.get(id)?.body === current.body) entries.delete(id);
    }
    localStorage.setItem(this.key, JSON.stringify([...entries.values()]));
  }

  snapshot() {
    return Array.from(this.previous, ([id, raw]) => ({ ...JSON.parse(raw), updatedAt: this.revisions.get(id) }));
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
      if (this.blocked.has(id)) continue;
      const base = this.kind === "tasks" ? "/tasks" : "/resources/pages";
      const route = base + "/" + encodeURIComponent(id);
      const revision = change.base ?? this.revisions.get(id);
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (revision) headers["If-Match"] = revision;
      try {
        const create = !this.known.has(id);
        if (create && body) headers["If-None-Match"] = "*";
        const response = body === null
          ? await apiFetch(route, { method: "DELETE", headers })
          : await apiFetch(create ? base : route, {
              method: create ? "POST" : "PUT", headers,
              body: this.kind === "tasks" ? JSON.stringify(toRow(JSON.parse(body) as FeedTask)) : body,
            });
        if (response.status === 409 || (body && response.status === 404)) {
          this.blocked.add(id);
          continue;
        }
        if (!response.ok && !(body === null && response.status === 404)) continue;
        if (body === null) {
          this.known.delete(id);
          this.acknowledge(change);
        } else {
          const saved = await response.json();
          this.known.add(id);
          this.acknowledge(change, (saved.data ?? saved).updatedAt);
        }
      } catch {
        // La modifica resta in coda per il prossimo tentativo.
      }
    }
  }
}
