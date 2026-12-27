import type { Task, TaskPriority } from "./taskModel";
import { nextDeadline } from "./recurrence";

export type FeedTask = Task & { sourcePage?: string; recurrence?: string; customFields?: Record<string, unknown> };

export function localDay(date = new Date()) {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

export function dayOffset(day: string, offset: number) {
  const d = new Date(day + "T12:00:00");
  d.setDate(d.getDate() + offset);
  return localDay(d);
}

export const itemPriority = { low: "Bassa", medium: "Media", high: "Alta", urgent: "Alta" };
function priority(value: string): TaskPriority {
  if (value === "Alta") return "high";
  if (value === "Bassa") return "low";
  return Object.hasOwn(itemPriority, value) ? value as TaskPriority : "medium";
}

export function fromRow(row: any): FeedTask {
  const extra = row.customFields?.taskly || {};
  return {
    ...extra, sourcePage: undefined, id: String(row._id ?? row.id), title: row.title || "", description: row.description || "",
    status: ["inprogress", "doing", "in_progress"].includes(row.status) ? "in_progress" : row.status === "done" ? "done" : "todo",
    priority: priority(extra.priority ?? row.priority), deadline: row.deadline || row.dueDate?.slice(0, 10) || "",
    subtasks: Array.isArray(row.subtasks) ? row.subtasks : [], assignee: row.assignee || "",
    createdAt: row.createdAt, updatedAt: row.updatedAt, recurrence: row.recurrence,
    customFields: row.customFields,
  };
}

export function toRow(task: FeedTask) {
  const { id, title, description, status, deadline, subtasks, assignee, recurrence, customFields,
    createdAt, updatedAt, sourcePage, ...extra } = task;
  return { id, title, description, status, dueDate: deadline || null, subtasks, assignee, recurrence,
    customFields: { ...customFields, taskly: extra } };
}

// L'identità include pagina e blocco. Due template clonati possono contenere
// lo stesso id locale. La proiezione non viene mai salvata nella tabella tasks.
function visitPage(page: any, project: (task: FeedTask) => FeedTask | null) {
  if (!page || page.deleted || page.locked || page.isTemplate || !page.data) return page;
  const wrap = (item: any, block: string, kind: "calendar" | "list" | "checkbox") => {
    if (!item || item.id == null) return item;
    const calendar = kind === "calendar", check = kind === "checkbox";
    const sourcePage = String(page.id);
    const task: FeedTask = {
      ...item, id: "page:" + JSON.stringify([sourcePage, block, String(item.id)]),
      sourcePage, project: sourcePage, projectName: page.label,
      title: (check ? item.content : item.title) || "",
      status: (check ? item.checked : calendar ? item.completed : item.status === "done")
        ? "done" : ["doing", "in_progress"].includes(item.status) ? "in_progress" : "todo",
      priority: priority(item.tasklyPriority === "urgent" && item.priority === "Alta" ? "urgent" : item.priority),
      deadline: (calendar ? item.date : item.deadline) || "", subtasks: item.subtasks || [],
    };
    const next = project(task);
    if (!next || next === task) return next ? item : null;
    const output = {
      ...item, recurrence: next.recurrence, description: next.description, priority: itemPriority[next.priority],
      tasklyPriority: next.priority, subtasks: next.subtasks, assignee: next.assignee, tags: next.tags,
      deleted: next.deleted, deletedAt: next.deletedAt, completedAt: next.completedAt, updatedAt: next.updatedAt,
      status: next.status === "in_progress" ? "doing" : next.status,
      ...(check ? { content: next.title, checked: next.status === "done" } : { title: next.title }),
      ...(calendar ? { date: next.deadline, completed: next.status === "done" } : { deadline: next.deadline }),
    };
    if (!calendar && task.status !== "done" && next.status === "done" && item.recurrence) {
      const deadline = nextDeadline(item.deadline, item.recurrence);
      if (deadline !== item.deadline) Object.assign(output, {
        status: "todo", deadline, completedAt: undefined, subtasks: next.subtasks.map(s => ({ ...s, done: false })),
      });
    }
    return output;
  };
  const map = (items: any[], fn: (item: any) => any) => {
    if (!Array.isArray(items)) return items;
    const next = items.map(fn);
    return next.every((item, i) => item === items[i]) ? items : next.filter(Boolean);
  };
  const list = (items: any[], block = "") => map(items, i => wrap(i, block, "list"));
  const planner = (data: any, block = "") => {
    const items = Array.isArray(data) ? data : data?.tasks;
    const tasks = map(items, i => wrap(i, block, "calendar"));
    return items === tasks ? data : Array.isArray(data) ? tasks : { ...data, tasks };
  };
  let data = page.data;
  if (page.type === "tasks" && Array.isArray(data)) data = list(data);
  else if (page.type === "calendar") data = planner(data);
  else if (Array.isArray(data.blocks) && !data.blocks.some(b => typeof b?.content === "string" && b.content.startsWith("E2EE_"))) {
    const blocks = map(data.blocks, b => {
      if (!b) return b;
      if (b.type === "checkbox" && b.content) return wrap(b, "checkbox", "checkbox");
      if (b.type === "tasks-embed") {
        const items = list(b.items, b.id);
        if (items !== b.items) return { ...b, items };
      }
      if (b.type === "planner-embed") {
        const schedule = planner(b.schedule, b.id);
        if (schedule !== b.schedule) return { ...b, schedule };
      }
      return b;
    });
    if (blocks !== data.blocks) data = { ...data, blocks };
  }
  return data === page.data ? page : { ...page, data };
}

export function pageTasks(pages: any[]) {
  const result: FeedTask[] = [];
  for (const page of pages) visitPage(page, task => { result.push(task); return task; });
  return result;
}

export function changePageTasks(pages: any[], changes: Map<string, FeedTask | null>) {
  return pages.map(page => visitPage(page, task => changes.has(task.id) ? changes.get(task.id)! : task));
}

export function rankedTasks(tasks: FeedTask[], day: string) {
  const weight = { urgent: 4, high: 3, medium: 2, low: 1 };
  const score = (t: FeedTask) => (t.deadline && t.deadline <= day ? 10 : 0) +
    weight[t.priority] + (t.status === "in_progress" ? 1 : 0);
  return tasks.filter(t => !t.deleted && t.status !== "done").sort((a,b) =>
    score(b) - score(a) || (a.deadline || "9999").localeCompare(b.deadline || "9999"));
}
