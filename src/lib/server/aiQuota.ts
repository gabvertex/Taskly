import type { NextRequest } from "next/server";
import { getAuthUser } from "./auth";
import { getSupabase } from "./supabase";
import { verifiedSubscription } from "./billing";
import { getPlan } from "@/lib/plans";

/**
 * Quota giornaliera messaggi AI (minichat + chat condividono la stessa route,
 * quindi un solo contatore copre entrambe).
 * - Utenti autenticati: 5/giorno sullo Starter, illimitati sui piani a
 *   pagamento. Conteggio persistente in profiles.subscription.aiQuota
 *   { date: "YYYY-MM-DD", count } — nessuna migrazione DB richiesta.
 * - Ospiti: nessun accesso (la route /api/ai/chat risponde 401 prima).
 * Se il piano o il contatore non sono verificabili la route risponde 503.
 */

const FREE_LIMIT =
  Number(process.env.AI_DAILY_LIMIT_FREE) > 0
    ? Number(process.env.AI_DAILY_LIMIT_FREE)
    : 5;

export interface QuotaResult {
  allowed: boolean;
  /** Messaggi rimasti oggi (null = illimitati o sconosciuti). */
  remaining: number | null;
  unavailable?: boolean;
  refund?: () => Promise<void>;
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

// Aggiornamento condizionale per non sovrascrivere cambi di piano o richieste concorrenti.
async function changeQuota(id: string, date: string, delta: 1 | -1): Promise<QuotaResult> {
  const db = getSupabase();
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, error } = await db.from("profiles").select("subscription").eq("id", id).single();
    if (error || !data) throw new Error("quota_read");
    const current = data.subscription;
    const subscription = await verifiedSubscription(id, current);
    if (subscription.status === "unavailable" && delta > 0) throw new Error("plan_unavailable");
    const plan = getPlan(subscription);
    const limit = plan.id === "starter" ? FREE_LIMIT : plan.dailyAiMessages;
    if (limit === null) return { allowed: true, remaining: null };
    const stored = current.aiQuota;
    const count = stored?.date === date ? Number(stored.count) || 0 : 0;
    if (delta > 0 && count >= limit) return { allowed: false, remaining: 0 };
    if (delta < 0 && !count) return { allowed: true, remaining: null };
    const next = count + delta;
    const write = await db.from("profiles")
      .update({ subscription: { ...current, aiQuota: { date, count: next } } })
      .eq("id", id).eq("subscription", JSON.stringify(current)).select("id").maybeSingle();
    if (write.error) throw new Error("quota_write");
    if (write.data) return { allowed: true, remaining: limit - next };
  }
  throw new Error("quota_busy");
}

export async function checkAiQuota(request: NextRequest): Promise<QuotaResult> {
  const user = getAuthUser(request);
  if (!user) return { allowed: false, remaining: 0 };
  const date = todayKey();
  try {
    const quota = await changeQuota(user.id, date, 1);
    if (!quota.allowed || quota.remaining === null) return quota;
    let refunded = false;
    quota.refund = async () => {
      if (refunded) return;
      refunded = true;
      try { await changeQuota(user.id, date, -1); }
      catch { console.warn("AI quota refund unavailable"); }
    };
    return quota;
  } catch {
    return { allowed: false, remaining: null, unavailable: true };
  }
}

export function quotaExceededMessage(limit: number): string {
  return `Hai esaurito i ${limit} messaggi AI giornalieri del tuo piano. Fai l'upgrade per continuare a usare l'assistente senza limiti.`;
}
