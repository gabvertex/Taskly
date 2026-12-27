import { localKey } from "./api";
import { fromRow } from "./taskFeed";

export type Revision = { at: number; kind: "pages" | "tasks"; record: any };

export function historyList(): Revision[] {
  try {
    const data = JSON.parse(localStorage.getItem(localKey("page_history")) || "[]");
    return Array.isArray(data) ? data.filter(r => r?.at && r.record?.id && ["pages","tasks"].includes(r.kind)) : [];
  } catch { return []; }
}

// Una copia prima della prima modifica e al massimo una per elemento ogni
// cinque minuti. L'eliminazione definitiva rimuove anche le copie locali.
export function remember(kind: Revision["kind"], before: Map<string,string>, after: Map<string,string>) {
  try {
    const key = localKey("page_history");
    const now = Date.now();
    let list = historyList();
    let changed = false;
    for (const [id, text] of before) {
      if (text === after.get(id)) continue;
      const matches = (r: Revision) => r.kind === kind && String(r.record.id) === id;
      const next = after.get(id);
      if (!next || next.includes("E2EE_") || (kind === "pages" && JSON.parse(next).locked)) {
        list = list.filter(r => !matches(r));
        changed = true;
      } else if (text.length < 200000 && !list.some(r => matches(r) && now - r.at < 300000)) {
        const record = JSON.parse(text);
        if (record.deleted || record.locked || record.data?.blocks?.some?.(b => String(b?.content).startsWith("E2EE_"))) continue;
        list.unshift({ kind, at: now, record });
        changed = true;
      }
    }
    if (!changed) return;
    list = list.slice(0, 25);
    while (JSON.stringify(list).length > 400000) list.pop();
    localStorage.setItem(key, JSON.stringify(list));
  } catch { /* La coda di invio ha precedenza sulla cronologia. */ }
}

export function previewBackup(input: any): Revision[] {
  if (input?.version !== "2.0" || !input.local) throw new Error("invalid");
  const at = Date.parse(input.exportedAt);
  if (!Number.isFinite(at)) throw new Error("invalid");
  const result: Revision[] = [];
  for (const kind of ["pages", "tasks"] as const) {
    const server = input.server?.[kind];
    const records = server ?? input.local["taskly_" + kind + "_v1"] ?? [];
    const byId = new Map<string,any>();
    if (!Array.isArray(records)) throw new Error("invalid");
    for (const row of records) {
      if (kind === "tasks" && row.workspaceId && row.workspaceId !== "personal") continue;
      const record = kind === "tasks" && row._id ? fromRow(row) : row;
      if (!record?.id) continue;
      byId.set(String(record.id),record);
    }
    for (const change of input.local["taskly_pending_" + kind + "_v1"] || []) {
      if (change.body) byId.set(String(change.id), JSON.parse(change.body));
      else byId.delete(String(change.id));
    }
    for (const record of byId.values()) {
      if (kind === "tasks" ? typeof record?.title !== "string" :
        !["tasks","empty","notes","calendar","goals","braindump"].includes(record?.type) ||
        (record.label != null && typeof record.label !== "string")) continue;
      result.push({ at, kind, record });
    }
  }
  return result;
}
