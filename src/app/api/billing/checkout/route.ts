import { NextRequest, NextResponse } from "next/server";
import { checkoutOrigin, ownedSubscription, stripeClient } from "@/lib/server/billing";
import { getAuthUser } from "@/lib/server/auth";
import { CHECKOUT_PLANS } from "@/lib/plans";
import { getProfile } from "@/lib/server/db";
import { parseBody, unauthorized } from "@/lib/server/http";

export async function GET(request: NextRequest) {
  return NextResponse.json({ enabled: !!(await checkoutOrigin(request)) }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest) {
  const user = getAuthUser(request);
  if (!user) return unauthorized();

  const origin = await checkoutOrigin(request);
  const key = process.env.STRIPE_SECRET_KEY;
  if (!origin || !key) {
    return NextResponse.json({ message: "Checkout non disponibile." }, { status: 503 });
  }
  try {
    const body = await parseBody(request);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
    }

    const { planId } = body;

    if (typeof planId !== "string" || !Object.hasOwn(CHECKOUT_PLANS, planId)) {
      return NextResponse.json(
        { message: "Piano non valido per il checkout." },
        { status: 400 },
      );
    }

    const plan = CHECKOUT_PLANS[planId as keyof typeof CHECKOUT_PLANS];
    const profile = await getProfile(user.id);
    if (!profile) return unauthorized();
    const subscription = profile.subscription;
    if (subscription?.stripeSubscriptionId && !["canceled", "incomplete_expired"].includes(subscription.status)) {
      return NextResponse.json({ message: "Gestisci il tuo abbonamento dalle impostazioni." }, { status: 409 });
    }
    const stripe = stripeClient(key);
    if (subscription?.stripeCustomerId) {
      const linked = await ownedSubscription(stripe, user.id, subscription);
      if (!linked || !["canceled", "incomplete_expired"].includes(linked.status)) {
        return NextResponse.json({ message: "Verifica il tuo abbonamento nelle impostazioni." }, { status: 409 });
      }
    }
    const metadata = { app: "taskly", userId: user.id, planId };

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      integration_identifier: "taskly-web-mqvtwzka",
      subscription_data: { metadata },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "eur",
            product_data: { name: plan.name },
            recurring: { interval: plan.interval },
            unit_amount: plan.cents,
          },
        },
      ],
      success_url: `${origin}/dashboard?checkout=success`,
      cancel_url: `${origin}/?checkout=cancel#pricing`,
      ...(subscription?.stripeCustomerId
        ? { customer: subscription.stripeCustomerId }
        : { customer_email: profile.email || user.email }),
      allow_promotion_codes: true,
      billing_address_collection: "auto",
      metadata,
    }, { idempotencyKey: `taskly-checkout-${user.id}-${planId}-${Math.floor(Date.now() / 60000)}` });

    if (!session.url?.startsWith("https://checkout.stripe.com/")) throw new Error("Missing Stripe URL");
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("Checkout error:", (error as Error).name);
    return NextResponse.json(
      { message: "Errore durante la creazione del checkout." },
      { status: 500 },
    );
  }
}
