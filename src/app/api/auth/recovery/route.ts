import { NextRequest, NextResponse } from "next/server";
import { createAuthClient, SUPABASE_URL } from "@/lib/server/supabase";
import { APP_URL } from "@/lib/site";

const cookie = "taskly_recovery";
const verifierKey = "recovery-code-verifier";
const invalid = () => NextResponse.json({ ok: false }, { status: 400 });

// Consume the one-time token only on password submission. A scanner opening the
// email link never hits /verify. Only the server chooses the provider and callback.
async function recoveryCode(tokenHash: unknown) {
  if (!SUPABASE_URL || typeof tokenHash !== "string" ||
      !/^[a-zA-Z0-9_-]{32,160}$/.test(tokenHash)) return null;
  const verify = new URL("/auth/v1/verify", SUPABASE_URL);
  const target = new URL("/login", APP_URL);
  verify.searchParams.set("type", "recovery");
  verify.searchParams.set("token", tokenHash);
  verify.searchParams.set("redirect_to", target.href);
  const result = await fetch(verify, {
    redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  const location = result.headers.get("location");
  if (!location || ![302, 303, 307].includes(result.status)) return null;
  const callback = new URL(location);
  if (callback.origin !== target.origin || callback.pathname !== target.pathname ||
      callback.hash || callback.searchParams.has("error")) return null;
  return callback.searchParams.get("code");
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const storage = new Map<string, string>();
  try {
    if (typeof body?.email === "string") {
      const email = body.email.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return invalid();
      const { error } = await createAuthClient(storage).auth.resetPasswordForEmail(email, {
        redirectTo: APP_URL + "/login",
      });
      const verifier = storage.get(verifierKey);
      if (error || !verifier) return invalid();
      const response = NextResponse.json({ ok: true });
      // Il browser conserva soltanto il verificatore temporaneo, mai la sessione.
      response.cookies.set(cookie, verifier, {
        httpOnly: true, secure: process.env.NODE_ENV === "production",
        sameSite: "lax", path: "/api/auth/recovery", maxAge: 3600,
      });
      return response;
    }

    const verifier = request.cookies.get(cookie)?.value;
    if (!verifier || typeof body?.password !== "string" || body.password.length < 8) return invalid();
    // Existing confirmation links already carry the PKCE authorization code.
    const code = body.tokenHash === undefined ? body.code : await recoveryCode(body.tokenHash);
    if (typeof code !== "string" || !code) return invalid();
    storage.set(verifierKey, verifier);
    const { auth } = createAuthClient(storage);
    const { data, error } = await auth.exchangeCodeForSession(code);
    if (error || !data.session || !("redirectType" in data) || data.redirectType !== "recovery") {
      return invalid();
    }
    const update = await auth.updateUser({ password: body.password });
    if (update.error) return invalid();
    const response = NextResponse.json({ ok: true });
    response.cookies.set(cookie, "", { path: "/api/auth/recovery", maxAge: 0 });
    return response;
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
