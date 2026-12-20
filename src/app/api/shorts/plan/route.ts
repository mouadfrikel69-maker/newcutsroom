import { NextResponse } from "next/server";
import path from "node:path";
import { startJob } from "@/lib/jobs";
import { readStoredAsset } from "@/lib/assets";
import { evenlySpaced, pickWindows } from "@/lib/shorts";
import { analyseVideo } from "@/lib/analysis";
import { DATA_DIR } from "@/lib/storage";

export const runtime = "nodejs";
export const maxDuration = 600;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    assetId?: string;
    windowLength?: number;
    count?: number;
    mode?: "auto" | "even";
  };
  if (!body.assetId || !body.windowLength) {
    return NextResponse.json({ error: "assetId and windowLength are required" }, { status: 400 });
  }
  const stored = await readStoredAsset(body.assetId);
  if (!stored) return NextResponse.json({ error: "Asset not found" }, { status: 404 });

  const windowLength = Math.max(2, Math.min(180, body.windowLength));
  const count = Math.max(1, Math.min(100, Math.round(body.count ?? 3)));
  const mode = body.mode ?? "auto";
  const source = path.join(DATA_DIR, "media", stored.file);

  const job = startJob("shorts-plan", "Scanning footage", async (update) => {
    if (mode === "even") {
      return {
        windows: evenlySpaced({ duration: stored.duration, windowLength, count }),
        mode,
      };
    }
    update({ progress: 0.1, message: "Detecting cuts and loud moments" });
    const analysis = await analyseVideo(source, stored.duration);
    update({ progress: 0.8, message: "Picking the best moments" });
    const windows = pickWindows({
      duration: stored.duration,
      windowLength,
      count,
      scenes: analysis.scenes,
      audio: analysis.audio,
    });
    return {
      windows: windows.length ? windows : evenlySpaced({ duration: stored.duration, windowLength, count }),
      mode,
      scenes: analysis.scenes.length,
    };
  });

  return NextResponse.json({ job });
}
