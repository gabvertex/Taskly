import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/server/auth";
import { parseBody, unauthorized } from "@/lib/server/http";
import { listPages, listAllTasks, updatePageRow, updateTask, getTask } from "@/lib/server/db";
import { changePageTasks, fromRow, pageTasks, toRow } from "@/lib/taskFeed";
import { softDeleteTaskLocal } from "@/lib/taskModel";

export async function GET(request: NextRequest) {
  const user = getAuthUser(request);
  if (!user) return unauthorized();
  const [rows, pages] = await Promise.all([listAllTasks(user.id), listPages(user.id)]);
  const personal = rows.filter(r => r?.workspaceId === "personal").map(fromRow);
  const revisions = new Map(pages.map(page => [String(page.id), page.updatedAt]));
  const tasks = [...personal, ...pageTasks(pages)].filter(t => !t.deleted);
  return NextResponse.json(tasks.map(t => ({
    _id: t.id, title: t.title, status: t.status, deadline: t.deadline, priority: t.priority,
    revision: t.sourcePage ? revisions.get(t.sourcePage) : t.updatedAt, sourcePage: t.sourcePage,
  })));
}

export async function PATCH(request: NextRequest) {
  const user = getAuthUser(request);
  if (!user) return unauthorized();
  const body = await parseBody(request);
  if (typeof body?.id !== "string" || !body.revision || typeof body.revision !== "string" ||
    (body.deleted !== true && !["todo", "in_progress", "done"].includes(body.status))) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }
  const change = task => body.deleted === true ? softDeleteTaskLocal(task) : ({
    ...task, status: body.status, completedAt: body.status === "done" ? new Date().toISOString() : undefined,
  });
  const conflict = () => NextResponse.json({ error: "conflict" }, { status: 409 });
  if (body.sourcePage) {
    const page = (await listPages(user.id)).find(p => String(p.id) === body.sourcePage);
    if (!page || page.updatedAt !== body.revision) return conflict();
    const task = pageTasks([page]).find(t => t.id === body.id && !t.deleted);
    if (!task) return conflict();
    const [next] = changePageTasks([page], new Map([[task.id, change(task)]]));
    if (!await updatePageRow(user.id, page.id, { data: next.data }, body.revision)) return conflict();
  } else {
    const row = await getTask(user.id, body.id);
    if (!row || row.workspaceId !== "personal" || row.updatedAt !== body.revision) return conflict();
    if (!await updateTask(user.id, row._id, toRow(change(fromRow(row))), body.revision)) return conflict();
  }
  return NextResponse.json({ ok: true });
}
