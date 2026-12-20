import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { startJob } from "@/lib/jobs";
import { buildRenderPlan, type RenderAsset } from "@/lib/render";
import { runWithProgress } from "@/lib/ffmpeg";
import { readStoredAsset } from "@/lib/assets";
import { EXPORT_DIR, makeTempDir, removeQuietly } from "@/lib/storage";
import { uid, type Project } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 3600;

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");

export async function POST(request: Request) {
  let body: { project?: Project; name?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const project = body.project;
  if (!project || !Array.isArray(project.tracks)) {
    return NextResponse.json({ error: "Missing project" }, { status: 400 });
  }

  const assets = new Map<string, RenderAsset>();
  const lookup = (assetId: string) => assets.get(assetId);
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (!clip.assetId || assets.has(clip.assetId)) continue;
      const stored = await readStoredAsset(clip.assetId);
      if (!stored) continue;
      assets.set(clip.assetId, {
        path: path.join(process.cwd(), ".data", "media", stored.file),
        width: stored.width,
        height: stored.height,
        hasAudio: stored.hasAudio,
      });
    }
  }

  const workDir = await makeTempDir("export");
  const exportId = uid("exp");
  const outputName = `${exportId}.mp4`;
  const outputPath = path.join(workDir, outputName);

  const plan = buildRenderPlan(project, lookup, { outputPath });
  if (plan.assContent) {
    await fs.writeFile(path.join(workDir, "subs.ass"), plan.assContent, "utf8");
    try {
      await fs.symlink(FONT_DIR, path.join(workDir, "fonts"), "dir");
    } catch {
      await fs.mkdir(path.join(workDir, "fonts"), { recursive: true });
      for (const font of await fs.readdir(FONT_DIR)) {
        await fs.copyFile(path.join(FONT_DIR, font), path.join(workDir, "fonts", font));
      }
    }
  }

  const job = startJob("export", "Rendering timeline", async (update) => {
    await runWithProgress(plan.args, {
      cwd: workDir,
      totalDuration: plan.duration,
      onProgress: (ratio) => update({ progress: Math.min(0.97, ratio), message: "Rendering timeline" }),
    });
    await fs.mkdir(EXPORT_DIR, { recursive: true });
    await fs.rename(outputPath, path.join(EXPORT_DIR, outputName));
    await removeQuietly(workDir);
    return {
      url: `/api/exports/${outputName}`,
      duration: plan.duration,
      width: project.width,
      height: project.height,
      name: `${(body.name || project.name || "cutroom").replace(/[^a-zA-Z0-9-_ ]+/g, "").trim() || "cutroom"}.mp4`,
    };
  });

  return NextResponse.json({ job });
}
