import Stripe from "stripe";
import { CHECKOUT_PLANS } from "@/lib/plans";
import type { NextRequest } from "next/server";
import { APP_URL, PRODUCTION_URL } from "@/lib/site";

export const BILLING_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.updated",
  "customer.subscription.deleted",
] as const;

export function stripeClient(key: string) {
  return new Stripe(key, { httpClient: Stripe.createFetchHttpClient(), timeout: 6000, maxNetworkRetries: 1 });
}

export function matchesPrice(sub: Stripe.Subscription, planId: string) {
  if (!Object.hasOwn(CHECKOUT_PLANS, planId) || sub.items.data.length !== 1) return false;
  const plan = CHECKOUT_PLANS[planId as keyof typeof CHECKOUT_PLANS];
  const item = sub.items.data[0];
  return item.quantity === 1 && item.price.currency === "eur" && item.price.unit_amount === plan.cents &&
    item.price.recurring?.interval === plan.interval && item.price.recurring.interval_count === 1;
}

export async function ownedSubscription(
  stripe: Stripe, userId: string,
  record: { stripeSubscriptionId?: unknown; stripeCustomerId?: unknown },
) {
  if (typeof record.stripeSubscriptionId !== "string" || !/^sub_[a-zA-Z0-9]+$/.test(record.stripeSubscriptionId) ||
      typeof record.stripeCustomerId !== "string" || !record.stripeCustomerId) return null;
  const sub = await stripe.subscriptions.retrieve(record.stripeSubscriptionId);
  return sub.metadata.app === "taskly" && sub.metadata.userId === userId &&
    sub.customer === record.stripeCustomerId ? sub : null;
}

// Plan privileges never depend on client-writable profile fields alone.
export async function verifiedSubscription(userId: string, record: Record<string, unknown> | null) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (key && record?.stripeSubscriptionId && record.stripeCustomerId) {
    try {
      const sub = await ownedSubscription(stripeClient(key), userId, record);
      if (sub && matchesPrice(sub, sub.metadata.planId)) {
        return {
          ...record, stripeSubscriptionId: sub.id, stripeCustomerId: sub.customer,
          planId: sub.metadata.planId, status: sub.status, cancelAtPeriodEnd: sub.cancel_at_period_end,
          cancelAt: sub.cancel_at ? new Date(sub.cancel_at * 1000).toISOString() : null,
          currentPeriodEnd: new Date(sub.items.data[0].current_period_end * 1000).toISOString(),
        };
      }
    } catch {
      console.warn("Stripe plan verification unavailable");
      return { status: "unavailable", planId: null };
    }
  }
  return { status: "inactive", planId: null, aiQuota: record?.aiQuota };
}

let verifiedUntil = 0;
let pending: Promise<boolean> | undefined;

async function verifyEndpoint(key: string) {
  try {
    const endpoints = await stripeClient(key).webhookEndpoints.list({ limit: 100 });
    const ready = endpoints.data.some(endpoint =>
      endpoint.url === PRODUCTION_URL + "/api/billing/webhook" &&
      endpoint.livemode && endpoint.status === "enabled" &&
      (endpoint.enabled_events.includes("*") ||
        BILLING_EVENTS.every(type => endpoint.enabled_events.includes(type)))
    );
    if (ready) verifiedUntil = Date.now() + 60_000;
    return ready;
  } catch {
    console.error("Taskly billing endpoint check failed");
    return false;
  } finally {
    pending = undefined;
  }
}

// Never open a live session from a preview or a copy of the project.
export async function checkoutOrigin(request: NextRequest) {
  const key = process.env.STRIPE_SECRET_KEY;
  const flag = process.env.NEXT_PUBLIC_ENABLE_CHECKOUT;
  if (!key || !process.env.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_") ||
      (flag !== undefined && flag !== "true")) return null;
  if (/^[sr]k_test_/.test(key)) {
    return flag === "true" && process.env.VERCEL_ENV !== "production" ? APP_URL : null;
  }
  if (!/^[sr]k_live_/.test(key) || process.env.VERCEL_ENV !== "production" ||
      request.nextUrl.origin !== PRODUCTION_URL) return null;
  if (verifiedUntil > Date.now() || await (pending ??= verifyEndpoint(key))) return PRODUCTION_URL;
  return null;
}
