import { NextRequest, NextResponse } from "next/server";
import { createAuthClient } from "@/lib/server/supabase";
import { APP_URL } from "@/lib/site";

const cookie = "taskly_recovery";
const verifierKey = "recovery-code-verifier";
const invalid = () => NextResponse.json({ ok: false }, { status: 400 });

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
    if (!verifier || typeof body?.code !== "string" || !body.code ||
        typeof body.password !== "string" || body.password.length < 8) return invalid();
    storage.set(verifierKey, verifier);
    const { auth } = createAuthClient(storage);
    const { data, error } = await auth.exchangeCodeForSession(body.code);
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
