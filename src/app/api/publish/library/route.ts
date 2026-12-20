import { NextResponse } from "next/server";
import { getServerUser } from "@/lib/server/auth";
import { getEffectiveLimits } from "@/lib/server/billing";
import { listExports } from "@/lib/server/export-queue";
import { addLibraryItem, listLibrary } from "@/lib/server/library";
import { recordEvent } from "@/lib/server/analytics";

export async function GET() {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to open your clip library." }, { status: 401 });
  const [clips, limits] = await Promise.all([listLibrary(user.id), getEffectiveLimits(user.id)]);
  return NextResponse.json({ clips, limit: limits.limits.libraryClips, plan: limits.plan });
}

export async function POST(request: Request) {
  const user = await getServerUser();
  if (!user) return NextResponse.json({ error: "Sign in to save clips." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as {
    exportId?: string;
    title?: string;
    hook?: string;
    projectId?: string;
    clipIndex?: number;
  } | null;
  if (!body?.exportId) return NextResponse.json({ error: "Choose a finished export to add to the library." }, { status: 400 });
  const exports = await listExports(user.id, 200);
  const job = exports.find((item) => item.id === body.exportId);
  if (!job) return NextResponse.json({ error: "That export is not in your account." }, { status: 404 });
  if (job.status !== "done" || !job.file || !job.url) {
    return NextResponse.json({ error: "Wait for the export to finish before approving it." }, { status: 409 });
  }
  const { limits, plan } = await getEffectiveLimits(user.id);
  const fallbackTitle = `Clip ${String(job.clipIndex).padStart(2, "0")}`;
  const result = await addLibraryItem(
    user.id,
    {
      title: body.title?.trim() || fallbackTitle,
      hook: body.hook,
      file: job.file,
      url: job.url,
      duration: job.seconds,
      projectId: body.projectId || job.projectId,
      clipIndex: body.clipIndex ?? job.clipIndex,
      source: "render",
    },
    limits.libraryClips,
  );
  if (!result.ok) return NextResponse.json({ error: result.message, code: result.code }, { status: result.status });
  await recordEvent({
    event: "clip_approved",
    userId: user.id,
    properties: { clipId: result.item.id, exportId: job.id, duration: result.item.duration, plan },
    source: "server",
  });
  return NextResponse.json({ clip: result.item, limit: limits.libraryClips });
}
