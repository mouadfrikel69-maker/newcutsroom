import { NextResponse } from "next/server";
import { applyStripeEvent, verifyWebhook } from "@/lib/server/billing";
import { recordEvent } from "@/lib/server/analytics";
import type { StripeEvent } from "@/lib/stripe";

export async function POST(request: Request) {
  const payload = await request.text();
  if (!verifyWebhook(payload, request.headers.get("stripe-signature"))) {
    return NextResponse.json({ error: "Invalid Stripe signature." }, { status: 400 });
  }
  let event: StripeEvent;
  try {
    event = JSON.parse(payload) as StripeEvent;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }
  try {
    const result = await applyStripeEvent(event);
    if (result.userId && (event.type === "checkout.session.completed" || event.type === "customer.subscription.updated")) {
      await recordEvent({
        event: "subscription_activated",
        userId: result.userId,
        properties: { stripeEvent: event.type },
        source: "server",
      });
    }
    return NextResponse.json({ received: true, handled: result.handled });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Webhook handling failed." },
      { status: 500 },
    );
  }
}
