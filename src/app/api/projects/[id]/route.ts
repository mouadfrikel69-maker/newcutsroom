import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import { deleteProject, getProject, updateProject, type ProjectPatch } from "@/lib/server/projects";

export const runtime = "nodejs";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to see your projects." }, { status: 401 });
  const { id } = await params;
  const project = await getProject(user.id, id);
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  return NextResponse.json({ project });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to save projects." }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as ProjectPatch | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const project = await updateProject(user.id, id, body);
  if (!project) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  return NextResponse.json({ project });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to manage projects." }, { status: 401 });
  const { id } = await params;
  const removed = await deleteProject(user.id, id);
  if (!removed) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
