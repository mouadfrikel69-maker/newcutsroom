import { NextResponse } from "next/server";
import { findOrCreateDemoUser, startSession } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function POST() {
  const user = await findOrCreateDemoUser();
  await startSession(user.id);
  return NextResponse.json({ user });
}
