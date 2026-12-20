import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import { createProject, listProjects, type ProjectPatch } from "@/lib/server/projects";

export const runtime = "nodejs";

export async function GET() {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to see your projects." }, { status: 401 });
  const projects = await listProjects(user.id);
  return NextResponse.json({ projects });
}

export async function POST(request: Request) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to save projects." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as ProjectPatch | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const project = await createProject(user.id, body);
  return NextResponse.json({ project }, { status: 201 });
}
