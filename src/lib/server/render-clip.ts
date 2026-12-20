import { promises as fs } from "node:fs";
import path from "node:path";
import { assetFilePath, type StoredAsset } from "@/lib/assets";
import { runWithProgress } from "@/lib/ffmpeg";
import { buildShortPlan, type ReframeMode, type ShortBackground } from "@/lib/short-render";
import { sliceCaptions } from "@/lib/subtitles";
import { EXPORT_DIR, makeTempDir, removeQuietly } from "@/lib/storage";
import { defaultCaptionStyle, type CaptionSegment, type CaptionStyle } from "@/lib/types";

const FONT_DIR = path.join(process.cwd(), "assets", "fonts");

export interface ClipRenderInput {
  stored: StoredAsset;
  start: number;
  duration: number;
  reframe: ReframeMode;
  focusX: number;
  width: number;
  height: number;
  fps: number;
  burnCaptions: boolean;
  captions: CaptionSegment[];
  captionStyle: CaptionStyle;
  background?: ShortBackground;
  filePrefix: string;
  onProgress?: (ratio: number) => void;
}

export interface ClipRenderResult {
  file: string;
  url: string;
  start: number;
  duration: number;
}

export async function resolveBackground(
  background?: { mode?: "color" | "image"; color?: string; assetId?: string },
): Promise<ShortBackground | undefined> {
  if (background?.mode === "image" && background.assetId) {
    const imagePath = await assetFilePath(background.assetId);
    if (imagePath) return { mode: "image", imagePath };
  } else if (background?.mode === "color") {
    return { mode: "color", color: background.color || "#101014" };
  }
  return undefined;
}

/**
 * Renders one vertical clip from a stored asset and moves it into the export folder.
 * Shared by the immediate render route and the export queue worker.
 */
export async function renderClip(input: ClipRenderInput): Promise<ClipRenderResult> {
  const { stored } = input;
  const source = path.join(process.cwd(), ".data", "media", stored.file);
  const start = Math.max(0, input.start);
  const duration = Math.max(0.5, Math.min(input.duration, stored.duration - start || input.duration));
  const workDir = await makeTempDir("short");
  const fileName = `${input.filePrefix}.mp4`;
  const outputPath = path.join(workDir, fileName);
  const captionStyle = { ...defaultCaptionStyle(), ...(input.captionStyle || {}) };
  const sliced = input.burnCaptions ? sliceCaptions(input.captions, start, start + duration) : [];
  const plan = buildShortPlan({
    inputPath: source,
    start,
    duration,
    width: input.width,
    height: input.height,
    fps: input.fps,
    reframe: input.reframe,
    focusX: input.focusX,
    hasAudio: stored.hasAudio,
    captions: sliced,
    captionStyle,
    background: input.background,
    outputPath,
  });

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

  await fs.mkdir(EXPORT_DIR, { recursive: true });
  try {
    await runWithProgress(plan.args, {
      cwd: workDir,
      totalDuration: duration,
      onProgress: (ratio) => input.onProgress?.(ratio),
    });
    await fs.rename(outputPath, path.join(EXPORT_DIR, fileName));
  } finally {
    await removeQuietly(workDir);
  }
  return {
    file: fileName,
    url: `/api/exports/${fileName}`,
    start: Math.round(start * 100) / 100,
    duration: Math.round(duration * 100) / 100,
  };
}
