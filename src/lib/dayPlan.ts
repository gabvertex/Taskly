import { dayOffset } from "./taskFeed";

export function parsePlan(raw: string, today: string, count: number) {
  const value = JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\x60{3}$/, ""));
  if (!Array.isArray(value.tasks)) throw new Error("invalid_plan");
  const seen = new Set<string>();
  const tasks: { title: string; date: string; index?: number }[] = [];
  for (const task of value.tasks.slice(0, 20)) {
    if (!task || typeof task.title !== "string" || !task.title.trim()) continue;
    const title = task.title.trim().slice(0, 250);
    const date = task.date;
    if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
        date < today || date > dayOffset(today, 365) || dayOffset(date, 0) !== date) continue;
    if (count && (!Number.isInteger(task.index) || task.index < 0 || task.index >= count)) continue;
    const key = count ? String(task.index) : title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tasks.push({ title, date, ...(count ? { index: task.index } : {}) });
  }
  const summary = typeof value.summary === "string" ? value.summary.trim().slice(0, 2000) : "";
  if (!tasks.length && !summary) throw new Error("empty_plan");
  return { summary, tasks };
}
