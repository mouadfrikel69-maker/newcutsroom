import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import { removeAccount } from "@/lib/server/publish";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to manage connected accounts." }, { status: 401 });
  const { id } = await context.params;
  const result = await removeAccount(user.id, id);
  if (!result.ok) return NextResponse.json({ error: result.message, code: result.code }, { status: result.status });
  return NextResponse.json({ ok: true });
}
