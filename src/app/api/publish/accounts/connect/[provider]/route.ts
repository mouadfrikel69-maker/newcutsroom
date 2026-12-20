import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { getServerUser } from "@/lib/server/auth";

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider } = await context.params;
  const origin = new URL(request.url).origin;
  const user = await getServerUser();
  if (!user) return NextResponse.redirect(new URL("/sign-in?next=/dashboard/publish", origin));
  if (provider !== "youtube") {
    return NextResponse.redirect(new URL("/dashboard/publish?oauth=unsupported", origin));
  }
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET) {
    return NextResponse.redirect(new URL("/dashboard/publish?oauth=unconfigured", origin));
  }
  const state = randomBytes(24).toString("hex");
  const store = await cookies();
  store.set("cutsroom_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: "/",
    maxAge: 600,
  });
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.searchParams.set("client_id", clientId);
  auth.searchParams.set("redirect_uri", `${origin}/api/publish/accounts/callback/youtube`);
  auth.searchParams.set("response_type", "code");
  auth.searchParams.set("scope", "https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly");
  auth.searchParams.set("access_type", "offline");
  auth.searchParams.set("prompt", "consent");
  auth.searchParams.set("state", state);
  return NextResponse.redirect(auth);
}
