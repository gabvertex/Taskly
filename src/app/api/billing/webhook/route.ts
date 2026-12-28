import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { CHECKOUT_PLANS } from "@/lib/plans";
import { stripeClient } from "@/lib/server/billing";
import { getProfile, updateProfileSubscription } from "@/lib/server/db";
import { getSupabase } from "@/lib/server/supabase";

function statusFields(sub: Stripe.Subscription) {
  const end = sub.items.data[0]?.current_period_end;
  return {
    status: sub.status,
    currentPeriodEnd: end ? new Date(end * 1000).toISOString() : null,
    cancelAtPeriodEnd: sub.cancel_at_period_end,
    updatedAt: new Date().toISOString(),
  };
}

async function fulfill(stripe: Stripe, session: Stripe.Checkout.Session) {
  const { app, userId, planId } = session.metadata ?? {};
  if (app !== "taskly" || !userId || !planId || !Object.hasOwn(CHECKOUT_PLANS, planId) ||
      session.mode !== "subscription" || typeof session.subscription !== "string" ||
      typeof session.customer !== "string" ||
      !["paid", "no_payment_required"].includes(session.payment_status)) return;

  // Fetch current state even on retries. An old Checkout event cannot revive a canceled plan.
  const sub = await stripe.subscriptions.retrieve(session.subscription);
  const plan = CHECKOUT_PLANS[planId as keyof typeof CHECKOUT_PLANS];
  const item = sub.items.data[0];
  if (sub.customer !== session.customer || sub.metadata.app !== app ||
      sub.metadata.userId !== userId || sub.metadata.planId !== planId ||
      sub.items.data.length !== 1 || item.quantity !== 1 ||
      item.price.currency !== "eur" || item.price.unit_amount !== plan.cents ||
      item.price.recurring?.interval !== plan.interval || item.price.recurring.interval_count !== 1) {
    throw new Error("Checkout mismatch");
  }
  if (!["active", "trialing", "past_due"].includes(sub.status)) return;
  const profile = await getProfile(userId);
  if (!profile) throw new Error("Missing billing profile");
  const current = profile.subscription;
  if (current.stripeSubscriptionId && current.stripeSubscriptionId !== sub.id &&
      !["canceled", "incomplete_expired"].includes(current.status)) {
    throw new Error("Another subscription already linked");
  }
  await updateProfileSubscription(userId, current, {
    ...statusFields(sub), planId, stripeCustomerId: session.customer, stripeSubscriptionId: sub.id,
  });
}

async function syncSubscription(stripe: Stripe, eventSub: Stripe.Subscription) {
  // Vertex also receives events for other apps. Only update already linked subscriptions.
  const { data, error } = await getSupabase().from("profiles")
    .select("id,subscription")
    .filter("subscription->>stripeSubscriptionId", "eq", eventSub.id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return;
  const sub = await stripe.subscriptions.retrieve(eventSub.id);
  if (sub.metadata.app !== "taskly" || sub.metadata.userId !== data.id ||
      data.subscription.stripeCustomerId !== sub.customer) return;
  await updateProfileSubscription(data.id, data.subscription, statusFields(sub));
}

export async function POST(request: NextRequest) {
  const key = process.env.STRIPE_SECRET_KEY;
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!key || !secret) return new NextResponse("Stripe webhook non configurato.", { status: 500 });
  const stripe = stripeClient(key);
  try {
    const event = stripe.webhooks.constructEvent(
      await request.text(), request.headers.get("stripe-signature") ?? "", secret,
    );
    if (event.livemode !== /^[sr]k_live_/.test(key)) return new NextResponse("Wrong mode", { status: 400 });
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        await fulfill(stripe, event.data.object);
        break;
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
        await syncSubscription(stripe, event.data.object);
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    if (error instanceof Stripe.errors.StripeSignatureVerificationError || error instanceof SyntaxError) {
      return new NextResponse("Invalid event", { status: 400 });
    }
    console.error("Stripe webhook processing failed");
    return new NextResponse("Webhook processing failed", { status: 500 });
  }
}
