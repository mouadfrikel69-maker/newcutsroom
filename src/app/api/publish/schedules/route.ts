import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import { createSchedule, listSchedules, runDueSchedules } from "@/lib/server/publish";
import { recordEvent } from "@/lib/server/analytics";

export async function GET() {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to see your calendar." }, { status: 401 });
  await runDueSchedules().catch(() => undefined);
  const schedules = await listSchedules(user.id);
  return NextResponse.json({ schedules });
}

export async function POST(request: Request) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to schedule posts." }, { status: 401 });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  const result = await createSchedule(user.id, body);
  if (!result.ok) return NextResponse.json({ error: result.message, code: result.code }, { status: result.status });
  await recordEvent({
    event: "schedule_created",
    userId: user.id,
    properties: {
      scheduleId: result.value.id,
      clipId: result.value.clipId,
      accounts: result.value.accountIds.length,
      privacy: result.value.privacy,
    },
    source: "server",
  });
  return NextResponse.json({ schedule: result.value });
}
