import { createHmac, timingSafeEqual } from "node:crypto";
export type BillingPlanId = "free" | "pro";

export interface StripeEvent {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
}

export interface StripeSubscriptionLike {
  id?: string;
  status?: string;
  customer?: string | { id?: string };
  current_period_end?: number;
  cancel_at_period_end?: boolean;
  metadata?: Record<string, string>;
}

export interface StripeSessionLike {
  id?: string;
  mode?: string;
  customer?: string | { id?: string };
  subscription?: string | { id?: string };
  client_reference_id?: string;
  metadata?: Record<string, string>;
}

export function verifyStripeSignature(
  payload: string,
  header: string | null,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
  toleranceSeconds = 300,
): boolean {
  if (!header || !secret) return false;
  let timestamp = 0;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [key, value] = part.trim().split("=");
    if (key === "t") timestamp = Number.parseInt(value || "", 10);
    if (key === "v1" && value) signatures.push(value);
  }
  if (!Number.isFinite(timestamp) || timestamp <= 0 || !signatures.length) return false;
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
  const expectedBuffer = Buffer.from(expected, "utf8");
  for (const signature of signatures) {
    const candidate = Buffer.from(signature, "utf8");
    if (candidate.length === expectedBuffer.length && timingSafeEqual(candidate, expectedBuffer)) return true;
  }
  return false;
}

export function stripeObjectId(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && typeof (value as { id?: unknown }).id === "string") {
    return (value as { id: string }).id;
  }
  return "";
}

/**
 * A subscription grants Pro while it is active or trialing, and keeps Pro until the
 * end of the paid period after a cancellation or failed renewal.
 */
export function planFromSubscription(
  subscription: StripeSubscriptionLike | null,
  nowMs = Date.now(),
): { plan: BillingPlanId; active: boolean } {
  if (!subscription) return { plan: "free", active: false };
  const status = (subscription.status || "").toLowerCase();
  if (status === "active" || status === "trialing") return { plan: "pro", active: true };
  const periodEndMs = (subscription.current_period_end || 0) * 1000;
  if ((status === "canceled" || status === "past_due" || status === "unpaid") && periodEndMs > nowMs) {
    return { plan: "pro", active: status !== "canceled" };
  }
  return { plan: "free", active: false };
}

export function checkoutParams(input: {
  userId: string;
  priceId: string;
  successUrl: string;
  cancelUrl: string;
  customerId?: string;
  customerEmail?: string;
}): URLSearchParams {
  const params = new URLSearchParams();
  params.set("mode", "subscription");
  params.set("line_items[0][price]", input.priceId);
  params.set("line_items[0][quantity]", "1");
  params.set("success_url", input.successUrl);
  params.set("cancel_url", input.cancelUrl);
  params.set("client_reference_id", input.userId);
  params.set("metadata[userId]", input.userId);
  params.set("subscription_data[metadata][userId]", input.userId);
  params.set("allow_promotion_codes", "true");
  if (input.customerId) params.set("customer", input.customerId);
  else if (input.customerEmail) params.set("customer_email", input.customerEmail);
  return params;
}
