import { NextRequest, NextResponse } from "next/server";
import { createAuthClient } from "@/lib/server/supabase";
import { buildSessionResponse } from "@/lib/server/session";
import { parseBody } from "@/lib/server/http";

export async function POST(request: NextRequest) {
  try {
    const body = await parseBody(request);
    if (body === undefined) {
      return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
    }

    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const password = body?.password;
    if (!name || name.length > 100 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        typeof password !== "string" || password.length < 8) {
      return NextResponse.json({ message: "Invalid registration" }, { status: 400 });
    }

    const supabase = createAuthClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name } },
    });

    if (error && !["user_already_exists", "email_exists"].includes(error.code ?? "")) {
      return NextResponse.json({ message: "Registration failed" }, { status: error.status === 429 ? 429 : 400 });
    }

    if (!data.session) {
      return NextResponse.json({ confirmationRequired: true }, { status: 201 });
    }

    const payload = await buildSessionResponse(data.session);
    return NextResponse.json(
      { message: "User registered successfully", ...payload },
      { status: 201 },
    );
  } catch {
    return NextResponse.json(
      { message: "Error registering user" },
      { status: 500 },
    );
  }
}
