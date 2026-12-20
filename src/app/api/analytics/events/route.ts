import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import { isFunnelEvent, readEvents, recordEvent } from "@/lib/server/analytics";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    event?: string;
    sessionId?: string;
    properties?: Record<string, unknown>;
  } | null;
  if (!body?.event || !isFunnelEvent(body.event)) {
    return NextResponse.json({ error: "Unknown analytics event." }, { status: 400 });
  }
  const user = await getServerUser().catch(() => null);
  await recordEvent({
    event: body.event,
    userId: user?.id || null,
    sessionId: typeof body.sessionId === "string" ? body.sessionId.slice(0, 64) : null,
    properties: body.properties && typeof body.properties === "object" ? body.properties : {},
    source: "client",
  });
  return NextResponse.json({ ok: true });
}

export async function GET() {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to read analytics." }, { status: 401 });
  const events = (await readEvents(500)).filter((item) => item.userId === user.id).slice(-100);
  return NextResponse.json({ events });
}
