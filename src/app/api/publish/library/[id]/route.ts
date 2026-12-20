import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import { deleteLibraryItem, updateLibraryItem } from "@/lib/server/library";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to edit clips." }, { status: 401 });
  const { id } = await context.params;
  const body = (await request.json().catch(() => null)) as { title?: string; hook?: string } | null;
  if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  const result = await updateLibraryItem(user.id, id, body);
  if (!result.ok) return NextResponse.json({ error: result.message, code: result.code }, { status: result.status });
  return NextResponse.json({ clip: result.item });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to remove clips." }, { status: 401 });
  const { id } = await context.params;
  const result = await deleteLibraryItem(user.id, id);
  if (!result.ok) return NextResponse.json({ error: result.message }, { status: 404 });
  return NextResponse.json({ ok: true });
}
