import { NextResponse } from "next/server";
import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import path from "node:path";
import { startJob } from "@/lib/jobs";
import { saveAssetFromPath } from "@/lib/assets";
import { makeTempDir, removeQuietly } from "@/lib/storage";
import { findExecutable, findPython, missingPythonMessage } from "@/lib/python";
import { parseYouTubeUrl, validateOwnership } from "@/lib/youtube-import";
import { getServerUser } from "@/lib/server/auth";
import { claimYouTubeImport, lookupYouTubeMeta, updateImportJob } from "@/lib/server/youtube-import";
import { recordEvent } from "@/lib/server/analytics";

export const runtime = "nodejs";
export const maxDuration = 1800;

async function resolveYtDlp(): Promise<{ command: string; prefix: string[] }> {
  const python = await findPython("yt_dlp");
  if (python) return { command: python.command, prefix: [...python.prefix, "-m", "yt_dlp"] };
  if (await findExecutable("yt-dlp", ["--version"])) return { command: "yt-dlp", prefix: [] };
  const pythonAny = await findPython();
  if (!pythonAny) throw new Error(missingPythonMessage("yt-dlp"));
  throw new Error(
    "yt-dlp is not installed for this Python. Run: pip install yt-dlp (or pip install -U yt-dlp), then retry.",
  );
}

async function runYtDlp(args: string[], onLine: (line: string) => void): Promise<void> {
  const runner = await resolveYtDlp();
  return new Promise((resolve, reject) => {
    const child = spawn(runner.command, [...runner.prefix, ...args], {
      cwd: process.cwd(),
      env: process.env,
      windowsHide: true,
    });
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      for (const line of chunk.toString().split(/\r?\n/)) if (line.trim()) onLine(line);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr = `${stderr}${chunk.toString()}`.slice(-4000);
    });
    child.on("error", (error) => {
      reject(new Error(`yt-dlp could not start (${error.message}). Install it with: pip install yt-dlp`));
    });
    child.on("close", (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      if (/sign in to confirm|not a bot|cookies/i.test(stderr)) {
        reject(
          new Error(
            "YouTube asked this server to sign in before downloading. Run Cutroom on your own computer, or point YTDLP_COOKIES at a cookies.txt exported from your browser, then retry.",
          ),
        );
        return;
      }
      const tail = stderr
        .trim()
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(-3)
        .join(" ");
      reject(new Error(tail || `yt-dlp exited with code ${code}`));
    });
  });
}

export async function POST(request: Request) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in before importing a YouTube video.", code: "auth" }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    url?: string;
    channelName?: string;
    confirmOwnership?: boolean;
    confirmPermission?: boolean;
  };
  const url = (body.url || "").trim();
  if (!url) return NextResponse.json({ error: "Paste a YouTube link first" }, { status: 400 });
  const target = parseYouTubeUrl(url);
  if (!target) {
    return NextResponse.json(
      { error: "That is not a YouTube link. Paste a youtube.com/watch, /shorts or youtu.be URL." },
      { status: 400 },
    );
  }
  const meta = await lookupYouTubeMeta(target.videoId);
  const check = validateOwnership(
    {
      confirmOwnership: body.confirmOwnership === true,
      confirmPermission: body.confirmPermission === true,
      channelName: typeof body.channelName === "string" ? body.channelName : "",
    },
    meta?.channelTitle,
  );
  if (!check.ok) {
    await recordEvent({
      event: "youtube_import_blocked",
      userId: user.id,
      properties: { videoId: target.videoId, reason: meta ? "attestation" : "metadata-unavailable" },
      source: "server",
    });
    return NextResponse.json({ error: check.error, code: "ownership" }, { status: 403 });
  }
  const claim = await claimYouTubeImport({
    userId: user.id,
    videoId: target.videoId,
    title: meta?.title || "YouTube video",
    channelTitle: meta?.channelTitle || "",
    sourceUrl: url,
    attestationText: `Ownership and permission confirmed by ${user.email} for channel "${meta?.channelTitle}"`,
  });
  if (!claim.ok) {
    await recordEvent({
      event: "youtube_import_blocked",
      userId: user.id,
      properties: { videoId: target.videoId, reason: "claimed-by-other" },
      source: "server",
    });
    return NextResponse.json({ error: claim.message, code: "claimed" }, { status: 409 });
  }
  await recordEvent({
    event: "youtube_import_started",
    userId: user.id,
    properties: { videoId: target.videoId, kind: target.kind },
    source: "server",
  });

  const job = startJob("youtube-import", "Fetching YouTube video", async (update) => {
    const workDir = await makeTempDir("youtube");
    try {
      update({ progress: 0.04, message: "Connecting to YouTube" });
      const ytArgs = [
        "--no-playlist",
        "--no-warnings",
        "--write-info-json",
        "-f",
        "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/b",
        "--merge-output-format",
        "mp4",
        "-o",
        path.join(workDir, "source.%(ext)s"),
      ];
      if (process.env.YTDLP_COOKIES) ytArgs.push("--cookies", process.env.YTDLP_COOKIES);
      ytArgs.push(url);
      await runYtDlp(
        ytArgs,
        (line) => {
          const percent = line.match(/(\d+(?:\.\d+)?)%/);
          if (percent) {
            const value = Math.min(100, Number(percent[1]));
            update({
              progress: 0.05 + (value / 100) * 0.8,
              message: `Downloading from YouTube ${Math.round(value)}%`,
            });
          }
        },
      );

      const files = await fs.readdir(workDir);
      const mediaFiles = files
        .filter((file) => !/\.(json|part|ytdl|temp)$/i.test(file))
        .map((file) => path.join(workDir, file));
      if (mediaFiles.length === 0) throw new Error("YouTube did not return a video file");

      const sizes = await Promise.all(
        mediaFiles.map(async (file) => ({ file, size: (await fs.stat(file)).size })),
      );
      sizes.sort((left, right) => right.size - left.size);
      const target = sizes[0].file;

      let title = "YouTube video";
      const infoFile = files.find((file) => file.endsWith(".info.json"));
      if (infoFile) {
        try {
          const info = JSON.parse(await fs.readFile(path.join(workDir, infoFile), "utf8")) as {
            title?: string;
          };
          if (info.title) title = info.title;
        } catch {
          // a missing title is not fatal
        }
      }

      update({ progress: 0.92, message: "Adding to library" });
      const asset = await saveAssetFromPath(target, title, "video/mp4");
      return { asset, title };
    } finally {
      await removeQuietly(workDir);
    }
  });

  await updateImportJob(claim.record.id, job.id);
  return NextResponse.json({ job, import: { videoId: target.videoId, channelTitle: meta?.channelTitle, title: meta?.title } });
}
