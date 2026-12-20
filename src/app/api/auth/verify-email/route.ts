import { NextResponse } from "next/server";
import { issueVerificationToken, verifyEmailToken } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { token?: string; resendFor?: string };
  if (body.token) {
    const user = await verifyEmailToken(body.token);
    if (!user) {
      return NextResponse.json({ error: "This verification link is invalid or has expired." }, { status: 400 });
    }
    return NextResponse.json({ user });
  }
  if (body.resendFor) {
    const email = body.resendFor.trim().toLowerCase();
    const { listUsers } = await import("@/lib/server/auth");
    const user = (await listUsers()).find((item) => item.email === email);
    if (!user || user.emailVerified) {
      return NextResponse.json({ sent: true });
    }
    const token = await issueVerificationToken(user.id);
    return NextResponse.json({ sent: true, token });
  }
  return NextResponse.json({ error: "Missing token" }, { status: 400 });
}
