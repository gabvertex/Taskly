import { NextRequest, NextResponse } from "next/server";
import { createPageRow } from "@/lib/server/db";
import { getAuthUser } from "@/lib/server/auth";
import { parseBody, unauthorized } from "@/lib/server/http";

export async function POST(request: NextRequest) {
  const user = getAuthUser(request);
  if (!user) return unauthorized();

  try {
    const body = await parseBody(request);
    if (!body || !String(body.id ?? "").trim() || typeof body.type !== "string" || !body.type) {
      return NextResponse.json({ ok: false, error: "invalid_json" }, { status: 400 });
    }
    const result = await createPageRow(user.id, body, request.headers.get("if-none-match") === "*");
    return NextResponse.json({ ok: true, data: result });
  } catch (e) {
    if (e instanceof Error && e.message === "conflict") return NextResponse.json({ error: "conflict" }, { status: 409 });
    console.error(e);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
