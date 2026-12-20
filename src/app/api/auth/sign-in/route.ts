import { NextResponse } from "next/server";
import { startSession, verifyCredentials } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { email?: string; password?: string };
  const result = await verifyCredentials({ email: body.email || "", password: body.password || "" });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.message, code: result.code },
      { status: result.code === "missing" ? 404 : 401 },
    );
  }
  await startSession(result.user.id);
  return NextResponse.json({ user: result.user });
}
