import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import { getEffectiveLimits } from "@/lib/server/billing";
import { addManualAccount, listAccounts } from "@/lib/server/publish";
import { recordEvent } from "@/lib/server/analytics";

export async function GET() {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to manage connected accounts." }, { status: 401 });
  const [accounts, limits] = await Promise.all([listAccounts(user.id), getEffectiveLimits(user.id)]);
  return NextResponse.json({
    accounts,
    limit: limits.limits.connectedAccounts,
    plan: limits.plan,
    oauthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  });
}

export async function POST(request: Request) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to connect an account." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { provider?: string; handle?: string; displayName?: string } | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  const { limits } = await getEffectiveLimits(user.id);
  const result = await addManualAccount(user.id, body, limits.connectedAccounts);
  if (!result.ok) return NextResponse.json({ error: result.message, code: result.code }, { status: result.status });
  await recordEvent({
    event: "account_connected",
    userId: user.id,
    properties: { provider: result.value.provider, mode: "manual" },
    source: "server",
  });
  return NextResponse.json({ account: result.value });
}
