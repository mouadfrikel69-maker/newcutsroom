import { NextResponse } from "next/server";
import { promises as fs } from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { startJob } from "@/lib/jobs";
import { readStoredAsset } from "@/lib/assets";
import { FFMPEG } from "@/lib/ffmpeg";
import { DATA_DIR, makeTempDir, removeQuietly } from "@/lib/storage";
import { uid } from "@/lib/types";
import { findPython, missingPythonMessage } from "@/lib/python";

export const runtime = "nodejs";
export const maxDuration = 3600;

interface RawSegment {
  start: number;
  end: number;
  text: string;
}

async function runPython(args: string[]): Promise<{ stdout: string; stderr: string }> {
  const python = await findPython("faster_whisper");
  if (!python) {
    const any = await findPython();
    throw new Error(
      any
        ? "faster-whisper is not installed for this Python. Run: pip install faster-whisper, then retry."
        : missingPythonMessage("faster-whisper"),
    );
  }
  return new Promise((resolve, reject) => {
    const child = spawn(python.command, [...python.prefix, ...args], {
      cwd: process.cwd(),
      env: { ...process.env, OMP_NUM_THREADS: "4", HF_HUB_DISABLE_XET: "1" },
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => {
      stderr += d.toString();
      if (stderr.length > 100_000) stderr = stderr.slice(-60_000);
    });
    child.on("error", (error) => reject(error));
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`transcription failed (exit ${code})\n${stderr.slice(-1500)}`));
    });
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    assetId?: string;
    language?: string;
    model?: string;
  };
  if (!body.assetId) {
    return NextResponse.json({ error: "Missing assetId" }, { status: 400 });
  }
  const stored = await readStoredAsset(body.assetId);
  if (!stored) return NextResponse.json({ error: "Asset not found" }, { status: 404 });
  if (!stored.hasAudio) {
    return NextResponse.json({ error: "This file has no audio track" }, { status: 400 });
  }

  const source = path.join(DATA_DIR, "media", stored.file);
  const model = body.model || process.env.WHISPER_MODEL || "base";

  const job = startJob("transcribe", "Preparing audio", async (update) => {
    const workDir = await makeTempDir("asr");
    const audioPath = path.join(workDir, "audio.wav");
    const outPath = path.join(workDir, "transcript.json");
    try {
      await new Promise<void>((resolve, reject) => {
        const child = spawn(FFMPEG, [
          "-y",
          "-hide_banner",
          "-loglevel",
          "error",
          "-i",
          source,
          "-vn",
          "-ac",
          "1",
          "-ar",
          "16000",
          "-c:a",
          "pcm_s16le",
          audioPath,
        ]);
        let stderr = "";
        child.stderr.on("data", (d) => (stderr += d.toString()));
        child.on("error", reject);
        child.on("close", (code) =>
          code === 0 ? resolve() : reject(new Error(`audio extraction failed\n${stderr.slice(-800)}`)),
        );
      });

      update({ progress: 0.15, message: `Transcribing with Whisper (${model})` });
      await runPython([
        path.join("scripts", "transcribe.py"),
        "--audio",
        audioPath,
        "--out",
        outPath,
        "--model",
        model,
        "--cache",
        path.join(DATA_DIR, "models"),
        ...(body.language ? ["--language", body.language] : []),
      ]);

      const raw = JSON.parse(await fs.readFile(outPath, "utf8")) as {
        language: string | null;
        segments: RawSegment[];
      };
      update({ progress: 0.95, message: "Building captions" });
      return {
        language: raw.language,
        captions: raw.segments.map((segment) => ({
          id: uid("cap"),
          start: segment.start,
          end: Math.max(segment.start + 0.2, segment.end),
          text: segment.text,
        })),
      };
    } finally {
      await removeQuietly(workDir);
    }
  });

  return NextResponse.json({ job });
}
