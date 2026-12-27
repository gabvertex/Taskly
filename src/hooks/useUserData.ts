import { useState, useEffect, useCallback } from "react";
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

export function useUserData() {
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
  const [loadError, setLoadError] = useState(false);

  const fetchUserData = useCallback(async (signal: AbortSignal) => {
    const account = currentAccount();
    try {
      const response = await apiFetch("/user/data", { signal });
      if (!response.ok) throw new Error("User data unavailable");
      const data = await response.json();
      if (signal.aborted || currentAccount() !== account) return;
      const owner = data.id || account;
      if (!owner || owner === "pending" || (account !== "pending" && owner !== account) ||
        !Array.isArray(data.pages)) throw new Error("Invalid account data");
      setTasks(data.tasks || []);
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
      setPages((current) => {
        const ids = new Set(restored.map((page) => String(page.id)));
        return [...restored, ...current.filter((page) => !ids.has(String(page.id)))];
      });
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
      if (!signal.aborted) setLoadError(true);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, []);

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
  }, [fetchUserData]);

  useEffect(() => {
    if (!hasLoadedUserData || currentAccount() !== (pageSync?.owner ?? null)) return;
    try {
      localStorage.setItem(localKey(PAGES_CACHE_KEY), JSON.stringify(pages));
    } catch {
      // La coda di sincronizzazione viene salvata separatamente.
    }
  }, [pages, hasLoadedUserData, pageSync]);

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
  };
}
