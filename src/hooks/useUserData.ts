import { useState, useEffect, useCallback } from "react";
import { loadTasksFromStorage, saveTasksToStorage } from "../lib/taskModel";
import { fromRow } from "../lib/taskFeed";
import { PageSync } from "../lib/pageSync";
import { apiFetch, currentAccount, localKey } from "../lib/api";
import { normalizeIconKey } from "../lib/pageIcons";

/** Cache locale delle pagine: avvio immediato per gli ospiti. */
const PAGES_CACHE_KEY = "taskly_pages_v1";

function loadPagesCache(): any[] {
  if (typeof window === "undefined" || currentAccount()) return [];
  try {
    const raw = localStorage.getItem(PAGES_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((p) => p && p.id !== undefined && p.id !== null);
      }
    }
  } catch {}
  return [];
}

export function useUserData(workspace = false) {
  const [user, setUser] = useState<{
    name?: string;
    email?: string;
    picture?: string;
    id?: string;
  } | null>(null);
  const [tasks, setTasks] = useState<any[]>([]);
  const [goals, setGoals] = useState<any[]>([]);
  const [ideas, setIdeas] = useState<any[]>([]);
  const [pages, setPages] = useState<any[]>(loadPagesCache);
  const [plannerMeta, setPlannerMeta] = useState<Record<string, any>>({});
  const [plan, setPlan] = useState<any>(null);
  const [subscription, setSubscription] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [hasLoadedUserData, setHasLoadedUserData] = useState(false);
  const [pageSync, setPageSync] = useState<PageSync | null>(null);
  const [taskSync, setTaskSync] = useState<PageSync | null>(null);
  const [offline, setOffline] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const fetchUserData = useCallback(async (signal: AbortSignal, refresh = false) => {
    const account = currentAccount();
    try {
      const response = await apiFetch("/user/data", { signal });
      if (!response.ok) throw new Error("User data unavailable");
      const data = await response.json();
      if (signal.aborted || currentAccount() !== account) return;
      const owner = data.id || account;
      if (!owner || owner === "pending" || (account !== "pending" && owner !== account) ||
        !Array.isArray(data.pages)) throw new Error("Invalid account data");
      if (!workspace) setTasks(data.tasks || []);
      setGoals(data.goals || []);
      setIdeas(data.ideas || []);
      const rawPages = data.pages || [];
      const sanitizedPages = rawPages.map((page: any) => {
        // Icona: normalizza ma NON forzare un fallback.
        // undefined = "nessuna icona scelta" → il renderer usa il fallback per tipo.
        // "" esplicito = "icona rimossa" → mantieni "" così resta senza icona.
        const rawIcon = page.icon;
        const icon =
          rawIcon === ""
            ? ""
            : (normalizeIconKey(rawIcon) ??
              (typeof rawIcon === "string" && rawIcon.trim()
                ? rawIcon.trim()
                : undefined));
        return { ...page, icon };
      });
      const sync = new PageSync(owner, sanitizedPages);
      const restored = sync.restore();
      setPages(restored);
      if (workspace) {
        const personal = (data.tasks || []).filter(r => r.workspaceId === "personal").map(fromRow);
        const queue = new PageSync(owner, personal, "tasks");
        const initial = queue.restore();
        const flag = "taskly_tasks_imported:" + owner;
        if (owner === account && !localStorage.getItem(flag)) {
          const seen = new Set(initial.map(task => task.id));
          const legacy = loadTasksFromStorage().filter(task => !seen.has(task.id));
          for (const task of legacy) initial.push({ ...task, id: crypto.randomUUID(), legacyId: task.id });
          if (queue.stage(initial)) localStorage.setItem(flag, "1");
        }
        setTaskSync(queue);
        setTasks(initial);
      }
      setPageSync(sync);
      setPlannerMeta(data.plannerMeta || {});
      setPlan(data.plan || null);
      setSubscription(data.subscription || null);

      const updatedUser = {
        id: owner,
        name: data.name,
        email: data.email,
        picture: data.picture,
      };
      setUser(updatedUser);
      localStorage.setItem("user", JSON.stringify(updatedUser));
      setHasLoadedUserData(true);
    } catch {
      if (signal.aborted || currentAccount() !== account || refresh) return;
      if (workspace && account && account !== "pending" && !navigator.onLine) {
        try {
          const snapshot = JSON.parse(localStorage.getItem(localKey("taskly_offline")) || "null");
          if (snapshot?.owner === account && Array.isArray(snapshot.pages) && Array.isArray(snapshot.tasks)) {
            const pages = new PageSync(account, snapshot.pages);
            const tasks = new PageSync(account, snapshot.tasks, "tasks");
            setPages(pages.restore());
            setTasks(tasks.restore());
            setTaskSync(tasks);
            setPageSync(pages);
            setOffline(true);
            setHasLoadedUserData(true);
            return;
          }
        } catch { /* Mostra il recupero se manca una copia leggibile. */ }
      }
      setLoadError(true);
    } finally {
      if (!signal.aborted && !refresh) setLoading(false);
    }
  }, [workspace]);

  useEffect(() => {
    const controller = new AbortController();
    if (currentAccount()) {
      try {
        setUser(JSON.parse(localStorage.getItem("user") || "null"));
      } catch {
        // Il profilo viene comunque recuperato dal server.
      }
      void fetchUserData(controller.signal);
    } else {
      if (workspace) setTasks(loadTasksFromStorage());
      setLoading(false);
      setHasLoadedUserData(true);
    }
    const onSessionChange = (event: StorageEvent) => {
      if (!event.key || event.key === "user" || (event.key === "token" && !event.newValue)) {
        window.location.reload();
      }
    };
    window.addEventListener("storage", onSessionChange);
    return () => {
      controller.abort();
      window.removeEventListener("storage", onSessionChange);
    };
  }, [fetchUserData, workspace]);

  useEffect(() => {
    if (!workspace || !hasLoadedUserData || currentAccount() !== (taskSync?.owner ?? null)) return;
    saveTasksToStorage(tasks);
    const changed = (event: CustomEvent) => {
      if (currentAccount() === (taskSync?.owner ?? null) && Array.isArray(event.detail)) setTasks(event.detail);
    };
    window.addEventListener("taskly-tasks-updated", changed as EventListener);
    return () => window.removeEventListener("taskly-tasks-updated", changed as EventListener);
  }, [tasks, taskSync, hasLoadedUserData, workspace]);

  useEffect(() => {
    if (!hasLoadedUserData || currentAccount() !== (pageSync?.owner ?? null)) return;
    try {
      localStorage.setItem(localKey(PAGES_CACHE_KEY), JSON.stringify(pages));
    } catch {
      // La coda di sincronizzazione viene salvata separatamente.
    }
  }, [pages, hasLoadedUserData, pageSync]);

  useEffect(() => {
    if (!workspace || !pageSync || !taskSync || offline) return;
    let request: AbortController | undefined;
    const refresh = () => {
      if (document.hidden || !navigator.onLine || pageSync.remaining || taskSync.remaining ||
          currentAccount() !== pageSync.owner || new URLSearchParams(location.search).has("page") ||
          document.activeElement?.matches("textarea, input, [contenteditable=true]")) return;
      request?.abort();
      request = new AbortController();
      void fetchUserData(request.signal, true);
    };
    const timer = setInterval(refresh, 90000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      request?.abort();
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [workspace, pageSync, taskSync, pages, tasks, offline, fetchUserData]);

  return {
    user,
    tasks,
    setTasks,
    goals,
    setGoals,
    ideas,
    setIdeas,
    pages,
    setPages,
    plannerMeta,
    setPlannerMeta,
    plan,
    subscription,
    loading,
    hasLoadedUserData,
    loadError,
    pageSync,
    taskSync,
    offline,
  };
}
