import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import { createPortalSession } from "@/lib/server/billing";

export async function POST(request: Request) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to manage billing." }, { status: 401 });
  const origin = process.env.NEXT_PUBLIC_APP_URL || request.headers.get("origin") || new URL(request.url).origin;
  try {
    const session = await createPortalSession({ userId: user.id, origin });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Billing portal could not open." },
      { status: 503 },
    );
  }
}
