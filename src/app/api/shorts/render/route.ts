import { NextResponse } from "next/server";
import { startJob } from "@/lib/jobs";
import { readStoredAsset } from "@/lib/assets";
import type { ReframeMode } from "@/lib/short-render";
import { defaultCaptionStyle, type CaptionSegment, type CaptionStyle } from "@/lib/types";
import { renderClip, resolveBackground } from "@/lib/server/render-clip";

export const runtime = "nodejs";
export const maxDuration = 3600;

interface RenderRequest {
  assetId?: string;
  windows?: Array<{
    start: number;
    duration: number;
    score?: number;
    burnCaptions?: boolean;
    index?: number;
  }>;
  reframe?: ReframeMode;
  focusX?: number;
  width?: number;
  height?: number;
  fps?: number;
  captions?: CaptionSegment[];
  captionStyle?: CaptionStyle;
  background?: { mode?: "color" | "image"; color?: string; assetId?: string };
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as RenderRequest;
  if (!body.assetId || !Array.isArray(body.windows) || body.windows.length === 0) {
    return NextResponse.json({ error: "assetId and windows are required" }, { status: 400 });
  }
  const stored = await readStoredAsset(body.assetId);
  if (!stored) return NextResponse.json({ error: "Asset not found" }, { status: 404 });

  const width = body.width || 1080;
  const height = body.height || 1920;
  const fps = body.fps || 30;
  const reframe: ReframeMode = body.reframe || "blur";
  const focusX = typeof body.focusX === "number" ? body.focusX : 0.5;
  const captionStyle = body.captionStyle || defaultCaptionStyle();
  const captions = Array.isArray(body.captions) ? body.captions : [];
  const jobIdSeed = Date.now().toString(36);
  const background = await resolveBackground(body.background);

  const job = startJob("shorts-render", "Rendering shorts", async (update) => {
    const items: Array<{
      index: number;
      start: number;
      duration: number;
      score: number;
      url: string;
      file: string;
    }> = [];

    for (let index = 0; index < body.windows!.length; index += 1) {
      const window = body.windows![index];
      const base = index / body.windows!.length;
      const span = 1 / body.windows!.length;
      const result = await renderClip({
        stored,
        start: window.start,
        duration: Math.min(window.duration, stored.duration - Math.max(0, window.start) || window.duration),
        reframe,
        focusX,
        width,
        height,
        fps,
        burnCaptions: window.burnCaptions !== false,
        captions,
        captionStyle,
        background,
        filePrefix: `short_${jobIdSeed}_${index + 1}`,
        onProgress: (ratio) => {
          update({
            progress: Math.min(0.99, base + ratio * span),
            message: `Rendering short ${index + 1} of ${body.windows!.length}`,
          });
        },
      });
      items.push({
        index: window.index ?? index + 1,
        start: result.start,
        duration: result.duration,
        score: window.score ?? 0,
        url: result.url,
        file: result.file,
      });
    }

    return { items, width, height };
  });

  return NextResponse.json({ job });
}
