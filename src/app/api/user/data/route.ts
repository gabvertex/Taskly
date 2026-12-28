import { NextRequest, NextResponse } from "next/server";
import {
  getProfile,
  listPages,
  listAllTasks,
  listGoals,
  listIdeas,
  replaceGoals,
  replaceIdeas,
} from "@/lib/server/db";
import { getAuthUser } from "@/lib/server/auth";
import { getSupabase } from "@/lib/server/supabase";
import { verifiedSubscription } from "@/lib/server/billing";
import { getPlan } from "@/lib/plans";
import { parseBody, unauthorized } from "@/lib/server/http";

export async function GET(request: NextRequest) {
  const user = getAuthUser(request);
  if (!user) return unauthorized();

  try {
    const profile = await getProfile(user.id);
    if (!profile) {
      return NextResponse.json({ message: "User not found" }, { status: 404 });
    }

    const [pages, tasks, goals, ideas, subscription] = await Promise.all([
      listPages(user.id),
      listAllTasks(user.id),
      listGoals(user.id),
      listIdeas(user.id),
      verifiedSubscription(user.id, profile.subscription),
    ]);

    return NextResponse.json({
      id: user.id,
      name: profile.name,
      email: profile.email,
      picture: profile.picture,
      subscription,
      plan: getPlan(subscription),
      tasks,
      goals,
      ideas,
      pages,
      plannerMeta: profile.plannerMeta,
    });
  } catch (error) {
    console.error("Error fetching user data:", error);
    return NextResponse.json(
      { message: "Error fetching user data" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const user = getAuthUser(request);
  if (!user) return unauthorized();

  try {
    const body = await parseBody(request);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
    }

    const { tasks, goals, ideas, pages, plannerMeta } = body as {
      tasks?: unknown;
      goals?: unknown;
      ideas?: unknown;
      pages?: unknown;
      plannerMeta?: unknown;
    };

    for (const [key, list] of Object.entries({ tasks, goals, ideas, pages })) {
      if (list === undefined) continue;
      if (!Array.isArray(list) || list.some((item) =>
        !item || typeof item !== "object" || Array.isArray(item) ||
        (key === "pages" && (!String(item.id ?? "").trim() || !item.type))
      )) {
        return NextResponse.json({ message: `Invalid collection: ${key}` }, { status: 400 });
      }
    }

    // Le app aggiornano pagine e attività con revisioni per singola risorsa.
    // Una vecchia copia completa cancellerebbe modifiche su altri dispositivi.
    if (tasks !== undefined || pages !== undefined) {
      return NextResponse.json({ error: "use_resource_routes" }, { status: 409 });
    }

    if (plannerMeta && typeof plannerMeta === "object") {
      const { error } = await getSupabase().from("profiles")
        .update({ planner_meta: plannerMeta }).eq("id", user.id);
      if (error) throw error;
    }

    // Full-replace sync for tasks / goals / ideas (only when provided)
    const [updatedTasks, updatedGoals, updatedIdeas, updatedPages] =
      await Promise.all([
        listAllTasks(user.id),
        goals !== undefined
          ? replaceGoals(user.id, goals as never[])
          : listGoals(user.id),
        ideas !== undefined
          ? replaceIdeas(user.id, ideas as never[])
          : listIdeas(user.id),
        listPages(user.id),
      ]);

    return NextResponse.json({
      message: "Data updated successfully",
      tasks: updatedTasks,
      goals: updatedGoals,
      ideas: updatedIdeas,
      pages: updatedPages,
      plannerMeta: plannerMeta || null,
    });
  } catch (error) {
    console.error("Error updating user data:", error);
    return NextResponse.json(
      { message: "Error updating user data" },
      { status: 500 },
    );
  }
}
