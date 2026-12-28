import { NextResponse } from "next/server";
import { getSupabase } from "@/lib/server/supabase";
import { APP_URL } from "@/lib/site";

// FormSubmit can acknowledge an accepted email after a minute.
export const maxDuration = 120;

// La destinazione viene scelta dal server, mai dal modulo pubblico.
const inbox = process.env.SUPPORT_EMAIL?.trim() || "gabriele.forestieri0912@gmail.com";
const endpoint = process.env.FORMSUBMIT_TOKEN?.trim() || inbox;
const validEmail = (email: string) =>
  email.length <= 254 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email);
const failure = (status: number, error: string) => NextResponse.json({ error }, { status });

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return failure(415, "invalid_format");
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body.message !== "string" ||
      (body.name != null && typeof body.name !== "string") ||
      (body.email != null && typeof body.email !== "string") || body.website) {
    return failure(400, "invalid_form");
  }
  const name = body.name?.trim() || "";
  const email = body.email?.trim() || "";
  const message = body.message.trim();
  if (!message || message.length > 5000 || name.length > 100 || /[\r\n]/.test(name) ||
      (email && !validEmail(email))) return failure(400, "invalid_form");

  // A receipt only acknowledges a committed insert. Never return the submitted text.
  async function saveRequest(status: number, reason: string) {
    try {
      const { data, error } = await getSupabase().from("support_requests")
        .insert({ name: name || null, email: email || null, message, reason })
        .select("id").abortSignal(AbortSignal.timeout(8000)).single();
      if (!error && data?.id) {
        return NextResponse.json({ saved: true, reference: data.id }, { status: 201 });
      }
    } catch { /* Leave the message in the form. */ }
    return failure(status, reason);
  }

  // This path goes through the same validation, honeypot and IP limit. No second email.
  if (body.saveOnly === true) return saveRequest(502, "browser_unconfirmed");
  if (!validEmail(endpoint) && !/^[a-z0-9_-]{16,128}$/i.test(endpoint)) {
    return saveRequest(503, "not_configured");
  }
  try {
    const url = new URL("/support", APP_URL);
    const response = await fetch("https://formsubmit.co/ajax/" + endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(105_000),
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Origin: url.origin,
        Referer: url.href,
      },
      body: JSON.stringify({
        ...(name && { name }),
        ...(email && { email }),
        message,
        _subject: "Taskly - richiesta di assistenza",
        _url: url.href,
      }),
    });
    const data = await response.json().catch(() => null);
    if (/activat|confirm your email/i.test(String(data?.message || ""))) {
      return saveRequest(503, "activation_required");
    }
    if (response.status === 429) return saveRequest(429, "delivery_failed");
    if (response.status >= 500) return saveRequest(502, "provider_unavailable");
    if (!response.ok) {
      // Only a definitive rejection may be retried from the browser. Never expose the token.
      if (response.status >= 400 && response.status < 500 && response.status !== 408 &&
          inbox === "gabriele.forestieri0912@gmail.com") {
        return NextResponse.json({ error: "provider_rejected", retryInBrowser: true }, { status: 502 });
      }
      return saveRequest(502, "provider_rejected");
    }
    if (!(data?.success === true || data?.success === "true")) return saveRequest(502, "delivery_failed");
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") return saveRequest(504, "provider_timeout");
    return saveRequest(502, "provider_unreachable");
  }
}
