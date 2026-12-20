import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import { createCheckoutSession } from "@/lib/server/billing";
import { recordEvent } from "@/lib/server/analytics";

export async function POST(request: Request) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to upgrade to Pro." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { interval?: string } | null;
  const interval = body?.interval === "yearly" ? "yearly" : "monthly";
  const origin = process.env.NEXT_PUBLIC_APP_URL || request.headers.get("origin") || new URL(request.url).origin;
  try {
    const session = await createCheckoutSession({ userId: user.id, email: user.email, interval, origin });
    await recordEvent({
      event: "checkout_started",
      userId: user.id,
      properties: { interval },
      source: "server",
    });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Checkout could not start." },
      { status: 503 },
    );
  }
}
