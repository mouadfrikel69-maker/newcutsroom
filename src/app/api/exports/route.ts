import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import {
  enqueueExport,
  getExportsForUser,
  getUserQuota,
  listExports,
  resumeQueueIfNeeded,
  type EnqueueInput,
} from "@/lib/server/export-queue";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to manage exports." }, { status: 401 });
  await resumeQueueIfNeeded();
  const url = new URL(request.url);
  const ids = (url.searchParams.get("ids") || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const jobs = ids.length ? await getExportsForUser(user.id, ids) : await listExports(user.id);
  const quota = await getUserQuota(user.id);
  return NextResponse.json({ jobs, quota });
}

export async function POST(request: Request) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to export clips." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as EnqueueInput | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const result = await enqueueExport(user.id, body);
  if (!result.ok) {
    return NextResponse.json(
      { error: result.message, code: result.code, quota: result.quota },
      { status: result.status },
    );
  }
  return NextResponse.json(
    { job: result.job, quota: result.quota, queuedAhead: result.queuedAhead },
    { status: 202 },
  );
}
