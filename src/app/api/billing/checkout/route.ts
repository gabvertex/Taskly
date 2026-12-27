import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { getAuthUser } from "@/lib/server/auth";
import { CHECKOUT_PLANS } from "@/lib/plans";
import { getProfile } from "@/lib/server/db";
import { parseBody, unauthorized } from "@/lib/server/http";
import { APP_URL } from "@/lib/site";

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;

export async function POST(request: NextRequest) {
  const user = getAuthUser(request);
  if (!user) return unauthorized();

  if (process.env.NEXT_PUBLIC_ENABLE_CHECKOUT !== "true") {
    return NextResponse.json({ message: "Durante la beta è disponibile il piano gratuito." }, { status: 503 });
  }
  try {
    const body = await parseBody(request);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ message: "Invalid JSON body" }, { status: 400 });
    }

    const { planId } = body;

    if (!STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
      return NextResponse.json(
        { message: "Checkout non disponibile." },
        { status: 500 },
      );
    }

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
    const stripe = new Stripe(STRIPE_SECRET_KEY);

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      subscription_data: { metadata: { userId: user.id, planId } },
      payment_method_types: ["card"],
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
      success_url: `${APP_URL}/dashboard?checkout=success`,
      cancel_url: `${APP_URL}/?checkout=cancel#pricing`,
      ...(subscription?.stripeCustomerId
        ? { customer: subscription.stripeCustomerId }
        : { customer_email: profile.email || user.email }),
      allow_promotion_codes: true,
      billing_address_collection: "auto",
      metadata: {
        planId,
        userId: user.id,
      },
    }, { idempotencyKey: `checkout-${user.id}-${planId}-${Math.floor(Date.now() / 60000)}` });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("Checkout error:", (error as Error).name);
    return NextResponse.json(
      { message: "Errore durante la creazione del checkout." },
      { status: 500 },
    );
  }
}
