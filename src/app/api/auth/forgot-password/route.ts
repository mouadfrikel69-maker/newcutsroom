import { NextResponse } from "next/server";
import { listUsers, issueResetToken } from "@/lib/server/auth";
import { appOrigin, mailerConfigured, sendMail } from "@/lib/server/mail";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { email?: string };
  const email = (body.email || "").trim().toLowerCase();
  const generic = {
    sent: true,
    message: "If an account uses that email, we sent a link to reset the password. It works for one hour.",
  };
  if (!email) return NextResponse.json({ error: "Enter your email address." }, { status: 400 });
  const user = (await listUsers()).find((item) => item.email === email);
  if (!user) return NextResponse.json(generic);

  const token = await issueResetToken(user.id);
  const resetUrl = `${appOrigin(request)}/reset-password?token=${token}`;
  const mail = await sendMail({
    to: user.email,
    subject: "Reset your Cutsroom password",
    text: `Hi ${user.name},\n\nSomeone asked to reset the password for your Cutsroom account. Open this link to choose a new one:\n${resetUrl}\n\nThis link works for one hour. If you did not ask for this, you can ignore this email.`,
  });
  return NextResponse.json({
    ...generic,
    emailSent: mail.delivered,
    // Without a mail provider the link is returned so the reset can be completed locally.
    resetUrl: mail.delivered && mailerConfigured() ? undefined : resetUrl,
  });
}
