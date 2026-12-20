import { NextResponse } from "next/server";
import { validateEmail, validateName, validatePassword } from "@/lib/auth";
import { createAccount, startSession } from "@/lib/server/auth";
import { appOrigin, mailerConfigured, sendMail } from "@/lib/server/mail";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    email?: string;
    password?: string;
  };
  const name = body.name || "";
  const email = body.email || "";
  const password = body.password || "";
  const fieldError =
    validateName(name) || validateEmail(email) || validatePassword(password);
  if (fieldError) return NextResponse.json({ error: fieldError }, { status: 400 });

  const result = await createAccount({ name, email, password });
  if (!result.ok) {
    return NextResponse.json({ error: result.message, code: result.code }, { status: 409 });
  }

  const verifyUrl = `${appOrigin(request)}/verify-email?token=${result.verifyToken}`;
  const mail = await sendMail({
    to: result.user.email,
    subject: "Verify your Cutsroom email",
    text: `Welcome to Cutsroom, ${result.user.name}.\n\nConfirm your email address to finish setting up your cutting room:\n${verifyUrl}\n\nThis link works for 24 hours.`,
  });
  await startSession(result.user.id);
  return NextResponse.json({
    user: result.user,
    emailSent: mail.delivered,
    mailReason: mail.delivered ? undefined : mail.reason,
    // Without an email provider the link is handed back so the account can still be verified locally.
    verifyUrl: mail.delivered && mailerConfigured() ? undefined : verifyUrl,
  });
}
