import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import { getBilling, getEffectiveLimits, stripeConfigured, stripeWebhookConfigured } from "@/lib/server/billing";
import { getUsageRecord } from "@/lib/server/export-queue";
import { quotaStatus, utcDay } from "@/lib/usage";

export async function GET() {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to see your plan." }, { status: 401 });
  const [billing, effective, record] = await Promise.all([
    getBilling(user.id),
    getEffectiveLimits(user.id),
    getUsageRecord(user.id),
  ]);
  const now = Date.now();
  return NextResponse.json({
    plan: effective.plan,
    limits: effective.limits,
    status: billing.status,
    currentPeriodEnd: billing.currentPeriodEnd || null,
    hasCustomer: Boolean(billing.stripeCustomerId),
    usage: quotaStatus(record ?? { day: utcDay(now), exports: 0, seconds: 0 }, effective.limits, now),
    stripeConfigured: stripeConfigured(),
    webhookConfigured: stripeWebhookConfigured(),
  });
}
