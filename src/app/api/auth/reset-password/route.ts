import { NextResponse } from "next/server";
import { validatePassword } from "@/lib/auth";
import { resetPasswordWithToken, startSession } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { token?: string; password?: string };
  const passwordError = validatePassword(body.password || "");
  if (passwordError) return NextResponse.json({ error: passwordError }, { status: 400 });
  const user = await resetPasswordWithToken(body.token || "", body.password || "");
  if (!user) {
    return NextResponse.json(
      { error: "This reset link is invalid or has expired. Ask for a new one." },
      { status: 400 },
    );
  }
  await startSession(user.id);
  return NextResponse.json({ user });
}
