import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import { listSchedules, runDueSchedules } from "@/lib/server/publish";

export async function POST() {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to publish scheduled posts." }, { status: 401 });
  const result = await runDueSchedules();
  const schedules = await listSchedules(user.id);
  return NextResponse.json({ processed: result.processed, schedules });
}
