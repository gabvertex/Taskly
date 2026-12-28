import Stripe from "stripe";
import type { NextRequest } from "next/server";
import { APP_URL, PRODUCTION_URL } from "@/lib/site";

export const BILLING_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.updated",
  "customer.subscription.deleted",
] as const;

export function stripeClient(key: string) {
  return new Stripe(key, { httpClient: Stripe.createFetchHttpClient(), maxNetworkRetries: 1 });
}

export async function ownedSubscription(
  stripe: Stripe, userId: string,
  record: { stripeSubscriptionId?: string; stripeCustomerId?: string },
) {
  if (!record.stripeSubscriptionId || !record.stripeCustomerId) return null;
  const sub = await stripe.subscriptions.retrieve(record.stripeSubscriptionId);
  return sub.metadata.app === "taskly" && sub.metadata.userId === userId &&
    sub.customer === record.stripeCustomerId ? sub : null;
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
