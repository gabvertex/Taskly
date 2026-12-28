import { NextRequest, NextResponse } from "next/server";
import { ownedSubscription, stripeClient } from "@/lib/server/billing";
import { getProfile } from "@/lib/server/db";
import { getAuthUser } from "@/lib/server/auth";
import { unauthorized } from "@/lib/server/http";
import { APP_URL } from "@/lib/site";

export async function POST(request: NextRequest) {
  const user = getAuthUser(request);
  if (!user) return unauthorized();

  try {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) return NextResponse.json({ message: "Portale non disponibile." }, { status: 503 });
    const profile = await getProfile(user.id);
    const stripe = stripeClient(key);
    const linked = await ownedSubscription(stripe, user.id, profile?.subscription ?? {});
    if (!linked || typeof linked.customer !== "string") {
      return NextResponse.json({ message: "Nessun cliente Stripe associato a questo account." }, { status: 400 });
    }
    const session = await stripe.billingPortal.sessions.create({
      customer: linked.customer,
      return_url: `${APP_URL}/settings?tab=billing&billing=returned`,
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("Portal error:", (error as Error).name);
    return NextResponse.json(
      { message: "Errore durante l'apertura del portale clienti." },
      { status: 500 },
    );
  }
}
