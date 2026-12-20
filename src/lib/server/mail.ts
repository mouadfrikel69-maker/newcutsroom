import { dataPath, readJson, withLock, writeJson } from "./store";

export interface MailResult {
  delivered: boolean;
  reason?: string;
}

interface MailConfig {
  apiKey: string;
  from: string;
}

function mailConfig(): MailConfig | null {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  return { apiKey, from: process.env.EMAIL_FROM || "Cutsroom <onboarding@resend.dev>" };
}

export function mailerConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export async function sendMail(input: { to: string; subject: string; text: string }): Promise<MailResult> {
  const config = mailConfig();
  if (!config) {
    // No mail provider connected: keep the message in the local outbox so the link is still reachable.
    await withLock(dataPath("auth", "outbox.json"), async () => {
      const outbox = await readJson<Array<{ to: string; subject: string; text: string; at: number }>>(
        dataPath("auth", "outbox.json"),
        [],
      );
      outbox.push({ ...input, at: Date.now() });
      await writeJson(dataPath("auth", "outbox.json"), outbox.slice(-50));
    });
    return { delivered: false, reason: "No email provider is configured (set RESEND_API_KEY and EMAIL_FROM)." };
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.from,
        to: [input.to],
        subject: input.subject,
        text: input.text,
      }),
    });
    if (!response.ok) {
      return { delivered: false, reason: `Email provider answered ${response.status}` };
    }
    return { delivered: true };
  } catch (error) {
    return { delivered: false, reason: error instanceof Error ? error.message : "Email could not be sent" };
  }
}

export function appOrigin(request: Request): string {
  const configured = process.env.APP_URL;
  if (configured) return configured.replace(/\/$/, "");
  const url = new URL(request.url);
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedHost) return `${forwardedProto || url.protocol.replace(":", "")}://${forwardedHost}`;
  return url.origin;
}
