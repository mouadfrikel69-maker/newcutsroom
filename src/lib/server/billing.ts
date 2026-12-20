import { promises as fs } from "node:fs";
import path from "node:path";
import { limitsForPlan, type PlanId, type PlanLimits } from "@/lib/plans";
import { limitsFromEnv } from "@/lib/usage";
import {
  checkoutParams,
  planFromSubscription,
  stripeObjectId,
  verifyStripeSignature,
  type StripeEvent,
  type StripeSessionLike,
  type StripeSubscriptionLike,
} from "@/lib/stripe";
import { dataPath, readJson, withLock, writeJson } from "./store";

export interface BillingRecord {
  userId: string;
  plan: PlanId;
  status: string;
  stripeCustomerId?: string;
  stripeSubscriptionId?: string;
  currentPeriodEnd?: number;
  updatedAt: number;
}

const BILLING_DIR = dataPath("billing");

function billingFile(userId: string): string {
  return path.join(BILLING_DIR, `${userId}.json`);
}

export function stripeSecret(): string {
  return process.env.STRIPE_SECRET_KEY || "";
}

export function stripeConfigured(): boolean {
  return Boolean(stripeSecret() && process.env.STRIPE_PRICE_PRO_MONTHLY);
}

export function stripeWebhookConfigured(): boolean {
  return Boolean(process.env.STRIPE_WEBHOOK_SECRET);
}

export function priceIdFor(interval: "monthly" | "yearly"): string {
  return interval === "yearly"
    ? process.env.STRIPE_PRICE_PRO_YEARLY || ""
    : process.env.STRIPE_PRICE_PRO_MONTHLY || "";
}

export async function getBilling(userId: string): Promise<BillingRecord> {
  const record = await readJson<BillingRecord | null>(billingFile(userId), null);
  if (record) return record;
  return { userId, plan: "free", status: "free", updatedAt: 0 };
}

export async function saveBilling(record: BillingRecord): Promise<void> {
  await writeJson(billingFile(record.userId), record);
}

export async function getUserPlan(userId: string, now = Date.now()): Promise<PlanId> {
  const record = await getBilling(userId);
  if (record.plan !== "pro") return "free";
  const status = (record.status || "").toLowerCase();
  if (status === "active" || status === "trialing") return "pro";
  if (record.currentPeriodEnd && record.currentPeriodEnd > now) return "pro";
  return "free";
}

export async function getEffectiveLimits(userId: string): Promise<{ plan: PlanId; limits: PlanLimits }> {
  const plan = await getUserPlan(userId);
  if (plan === "pro") return { plan, limits: limitsForPlan("pro") };
  const env = limitsFromEnv();
  return {
    plan,
    limits: { ...limitsForPlan("free"), dailyExports: env.dailyExports, dailySeconds: env.dailySeconds },
  };
}

async function findUserBy(predicate: (record: BillingRecord) => boolean): Promise<BillingRecord | null> {
  let names: string[] = [];
  try {
    names = await fs.readdir(BILLING_DIR);
  } catch {
    return null;
  }
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const record = await readJson<BillingRecord | null>(path.join(BILLING_DIR, name), null);
    if (record && predicate(record)) return record;
  }
  return null;
}

export async function applySubscription(
  userId: string,
  subscription: StripeSubscriptionLike,
  now = Date.now(),
): Promise<BillingRecord> {
  return withLock(BILLING_DIR, async () => {
    const existing = await getBilling(userId);
    const { plan, active } = planFromSubscription(subscription, now);
    const status = (subscription.status || (plan === "pro" ? "active" : "free")).toLowerCase();
    const record: BillingRecord = {
      ...existing,
      userId,
      plan,
      status: plan === "pro" ? status : active ? status : "free",
      stripeCustomerId: stripeObjectId(subscription.customer) || existing.stripeCustomerId,
      stripeSubscriptionId: subscription.id || existing.stripeSubscriptionId,
      currentPeriodEnd: subscription.current_period_end ? subscription.current_period_end * 1000 : existing.currentPeriodEnd,
      updatedAt: now,
    };
    await saveBilling(record);
    return record;
  });
}

export async function applyStripeEvent(event: StripeEvent, now = Date.now()): Promise<{ handled: boolean; userId?: string }> {
  const object = event.data?.object || {};
  if (event.type === "checkout.session.completed") {
    const session = object as StripeSessionLike;
    if (session.mode && session.mode !== "subscription") return { handled: false };
    const userId = session.metadata?.userId || session.client_reference_id || "";
    const subscriptionId = stripeObjectId(session.subscription);
    if (!userId) return { handled: false };
    return withLock(BILLING_DIR, async () => {
      const existing = await getBilling(userId);
      await saveBilling({
        ...existing,
        userId,
        plan: "pro",
        status: "active",
        stripeCustomerId: stripeObjectId(session.customer) || existing.stripeCustomerId,
        stripeSubscriptionId: subscriptionId || existing.stripeSubscriptionId,
        updatedAt: now,
      });
      return { handled: true, userId };
    });
  }
  if (event.type.startsWith("customer.subscription.")) {
    const subscription = object as StripeSubscriptionLike;
    const customerId = stripeObjectId(subscription.customer);
    const metaUser = subscription.metadata?.userId;
    let userId = metaUser || "";
    if (!userId && customerId) {
      const found = await findUserBy((record) => record.stripeCustomerId === customerId);
      userId = found?.userId || "";
    }
    if (!userId) return { handled: false };
    await applySubscription(userId, subscription, now);
    return { handled: true, userId };
  }
  if (event.type === "invoice.payment_failed") {
    const customerId = stripeObjectId((object as { customer?: unknown }).customer);
    if (!customerId) return { handled: false };
    const found = await findUserBy((record) => record.stripeCustomerId === customerId);
    if (!found) return { handled: false };
    await saveBilling({ ...found, status: "past_due", updatedAt: now });
    return { handled: true, userId: found.userId };
  }
  return { handled: false };
}

export function verifyWebhook(payload: string, signature: string | null): boolean {
  const secret = process.env.STRIPE_WEBHOOK_SECRET || "";
  return verifyStripeSignature(payload, signature, secret);
}

async function stripeRequest(pathname: string, init: RequestInit): Promise<Record<string, unknown>> {
  const secret = stripeSecret();
  if (!secret) throw new Error("Stripe is not connected. Set STRIPE_SECRET_KEY on the server.");
  const response = await fetch(`https://api.stripe.com/v1/${pathname}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/x-www-form-urlencoded",
      ...(init.headers || {}),
    },
  });
  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const error = data.error as { message?: string } | undefined;
    throw new Error(error?.message || `Stripe request failed (${response.status})`);
  }
  return data;
}

export async function createCheckoutSession(input: {
  userId: string;
  email: string;
  interval: "monthly" | "yearly";
  origin: string;
}): Promise<{ url: string }> {
  const priceId = priceIdFor(input.interval);
  if (!stripeSecret() || !priceId) {
    throw new Error(
      input.interval === "yearly"
        ? "Billing is not connected yet: set STRIPE_SECRET_KEY and STRIPE_PRICE_PRO_YEARLY."
        : "Billing is not connected yet: set STRIPE_SECRET_KEY and STRIPE_PRICE_PRO_MONTHLY.",
    );
  }
  const existing = await getBilling(input.userId);
  const params = checkoutParams({
    userId: input.userId,
    priceId,
    successUrl: `${input.origin}/dashboard/publish?billing=success`,
    cancelUrl: `${input.origin}/pricing?billing=cancelled`,
    customerId: existing.stripeCustomerId,
    customerEmail: input.email,
  });
  const session = await stripeRequest("checkout/sessions", { method: "POST", body: params.toString() });
  const url = typeof session.url === "string" ? session.url : "";
  if (!url) throw new Error("Stripe did not return a checkout link.");
  return { url };
}

export async function createPortalSession(input: { userId: string; origin: string }): Promise<{ url: string }> {
  const existing = await getBilling(input.userId);
  if (!stripeSecret()) throw new Error("Billing is not connected yet: set STRIPE_SECRET_KEY.");
  if (!existing.stripeCustomerId) throw new Error("There is no Stripe customer on this account yet.");
  const params = new URLSearchParams({ customer: existing.stripeCustomerId, return_url: `${input.origin}/dashboard/publish` });
  const session = await stripeRequest("billing_portal/sessions", { method: "POST", body: params.toString() });
  const url = typeof session.url === "string" ? session.url : "";
  if (!url) throw new Error("Stripe did not return a portal link.");
  return { url };
}
