import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from "react";
import { remember } from "../lib/recovery";
import { currentAccount, localKey } from "../lib/api";
import { pageTasks, changePageTasks, type FeedTask } from "../lib/taskFeed";
import type { useUserData } from "./useUserData";
import { purgeExpiredTasksLocal } from "../lib/taskModel";

export function useWorkspace(data: ReturnType<typeof useUserData>) {
  const { pages, tasks, setPages, setTasks, pageSync, taskSync, hasLoadedUserData, offline } = data;
  const guest = useRef<{ pages: Map<string,string>; tasks: Map<string,string> } | null>(null);
  useEffect(() => {
    if (!hasLoadedUserData || currentAccount() || pageSync) return;
    const serialize = (list: any[]) => new Map(list.map(item => [String(item.id), JSON.stringify(item)]));
    const next = { pages: serialize(pages), tasks: serialize(tasks) };
    if (guest.current) {
      remember("pages", guest.current.pages, next.pages);
      remember("tasks", guest.current.tasks, next.tasks);
    }
    guest.current = next;
  }, [pages, tasks, hasLoadedUserData, pageSync]);
  const [status, setStatus] = useState<"local" | "pending" | "saved" | "error" | "offline" | "conflict" | "full">("local");
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/dashboard-sw.js", { scope: "/dashboard" })
      .then(() => navigator.serviceWorker.ready)
      .then(registration => registration.active?.postMessage("cache-dashboard"))
      .catch(() => {});
  }, []);

  const feed = useMemo<FeedTask[]>(() => [...tasks, ...pageTasks(pages)], [tasks, pages]);

  const update = useCallback((action: SetStateAction<FeedTask[]>) => {
    if (!hasLoadedUserData || currentAccount() !== (pageSync?.owner ?? null)) return;
    const next = typeof action === "function" ? action(feed) : action;
    const changes = new Map<string, FeedTask | null>();
    const byId = new Map(next.map(t => [t.id, t]));
    for (const old of feed) {
      if (old.sourcePage && byId.get(old.id) !== old) changes.set(old.id, byId.get(old.id) ?? null);
    }
    if (changes.size) setPages(current => changePageTasks(current, changes));
    const personal = next.filter(t => !t.sourcePage);
    if (personal.length !== tasks.length || personal.some((t, i) => t !== tasks[i])) setTasks(personal);
  }, [feed, tasks, hasLoadedUserData, pageSync, setPages, setTasks]);

  useEffect(() => {
    if (!hasLoadedUserData) return;
    const { kept, purgedIds } = purgeExpiredTasksLocal(feed);
    if (purgedIds.length) update(kept);
  }, [feed, hasLoadedUserData, update]);

  useEffect(() => {
    if (!pageSync || !taskSync || currentAccount() !== pageSync.owner) return;
    let active = true;
    let delay = 2000;
    let timer: ReturnType<typeof setTimeout>;
    const pagesDurable = pageSync.stage(pages);
    const tasksDurable = taskSync.stage(tasks);
    const save = async () => {
      clearTimeout(timer);
      if (!active || currentAccount() !== pageSync.owner) return;
      if (!navigator.onLine) { setStatus(pagesDurable && tasksDurable ? "offline" : "full"); return; }
      await Promise.all([pageSync.flush(), taskSync.flush()]);
      if (!active || currentAccount() !== pageSync.owner) return;
      const pending = pageSync.remaining + taskSync.remaining;
      const blocked = pageSync.conflicts + taskSync.conflicts;
      if (pending) {
        setStatus(blocked ? "conflict" : pagesDurable && tasksDurable ? "error" : "full");
        if (pending > blocked) {
          timer = setTimeout(save, delay);
          delay = Math.min(delay * 2, 60000);
        }
      } else {
        try {
          localStorage.setItem(localKey("taskly_offline"), JSON.stringify({
            owner: pageSync.owner, pages: pageSync.snapshot(), tasks: taskSync.snapshot(),
          }));
          setStatus("saved");
        } catch { setStatus("full"); }
        if (offline) window.location.reload();
      }
    };
    const disconnected = () => setStatus("offline");
    queueMicrotask(() => {
      if (!active) return;
      if (!pagesDurable || !tasksDurable) setStatus("full");
      else if (!navigator.onLine) disconnected();
      else if (pageSync.remaining || taskSync.remaining) setStatus("pending");
    });
    timer = setTimeout(save, 450);
    window.addEventListener("online", save);
    window.addEventListener("offline", disconnected);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("online", save);
      window.removeEventListener("offline", disconnected);
    };
  }, [pageSync, taskSync, pages, tasks, offline]);

  function resolve() {
    try {
      pageSync?.preserveCopies();
      taskSync?.preserveCopies();
      window.location.reload();
    } catch { setStatus("full"); }
  }

  return { feed, update, status, resolve };
}
