import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getServerUser } from "@/lib/server/auth";
import { getEffectiveLimits } from "@/lib/server/billing";
import { saveOAuthAccount } from "@/lib/server/publish";
import { recordEvent } from "@/lib/server/analytics";

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  const url = new URL(request.url);
  const origin = url.origin;
  const fail = (reason: string) => NextResponse.redirect(new URL(`/dashboard/publish?oauth=${reason}`, origin));
  const user = await getServerUser();
  if (!user) return NextResponse.redirect(new URL("/sign-in?next=/dashboard/publish", origin));
  if (provider !== "youtube") return fail("unsupported");
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const stored = (await cookies()).get("cutsroom_oauth_state")?.value || "";
  if (!state || !stored || state !== stored) return fail("state");
  if (!code) return fail("denied");
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
  if (!clientId || !clientSecret) return fail("unconfigured");
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${origin}/api/publish/accounts/callback/youtube`,
        grant_type: "authorization_code",
      }).toString(),
    });
    const token = (await tokenResponse.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!tokenResponse.ok || !token.access_token) return fail("token");
    const channelResponse = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
      { headers: { Authorization: `Bearer ${token.access_token}` } },
    );
    const channelData = (await channelResponse.json().catch(() => ({}))) as {
      items?: { id?: string; snippet?: { title?: string; customUrl?: string } }[];
    };
    const channel = channelData.items?.[0];
    if (!channel?.id) return fail("channel");
    const handle = channel.snippet?.customUrl || `@${(channel.snippet?.title || "channel").replace(/\s+/g, "").toLowerCase()}`;
    const { limits } = await getEffectiveLimits(user.id);
    const result = await saveOAuthAccount(
      user.id,
      {
        provider: "youtube",
        externalId: channel.id,
        handle: handle.startsWith("@") ? handle : `@${handle}`,
        displayName: channel.snippet?.title || handle,
        token: {
          accessToken: token.access_token,
          refreshToken: token.refresh_token,
          expiresAt: token.expires_in ? Date.now() + token.expires_in * 1000 : undefined,
        },
      },
      limits.connectedAccounts,
    );
    if (!result.ok) return fail(result.code === "plan-limit" ? "limit" : "save");
    await recordEvent({
      event: "account_connected",
      userId: user.id,
      properties: { provider: "youtube", mode: "oauth" },
      source: "server",
    });
    const response = NextResponse.redirect(new URL("/dashboard/publish?oauth=connected", origin));
    (await cookies()).delete("cutsroom_oauth_state");
    return response;
  } catch {
    return fail("error");
  }
}
