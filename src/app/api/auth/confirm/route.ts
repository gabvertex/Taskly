import { NextResponse } from "next/server";
import { createAuthClient } from "@/lib/server/supabase";

const failed = (status: number) => NextResponse.json({ ok: false }, { status });

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return failed(415);
  }
  const body = await request.json().catch(() => null);
  try {
    if (body?.action === "resend") {
      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return failed(400);
      const { error } = await createAuthClient().auth.resend({ type: "signup", email });
      if (error?.status === 429) return failed(429);
      if (error && (!error.status || error.status >= 500)) return failed(503);
      // Do not disclose whether the address exists or is already confirmed.
      return NextResponse.json({ ok: true });
    }

    if (body?.action !== "confirm" || typeof body.tokenHash !== "string" ||
        !/^[a-zA-Z0-9_-]{32,160}$/.test(body.tokenHash)) return failed(400);
    const { auth } = createAuthClient();
    const { data, error } = await auth.verifyOtp({ type: "signup", token_hash: body.tokenHash });
    if (error?.status === 429) return failed(429);
    if (error && (!error.status || error.status >= 500)) return failed(503);
    if (error || !data.user?.email_confirmed_at) return failed(400);
    // Only verify ownership here. Never replace another browser user's login.
    if (data.session) await auth.signOut({ scope: "local" }).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch {
    return failed(503);
  }
}
