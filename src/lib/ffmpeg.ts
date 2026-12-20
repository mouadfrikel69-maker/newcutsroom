import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const cwdRequire = createRequire(path.join(process.cwd(), "package.json"));

function bundled(name: string): string | null {
  for (const loader of [require, cwdRequire]) {
    try {
      const value = loader(name) as string | { path?: string };
      if (typeof value === "string") return value;
      if (value && typeof value.path === "string") return value.path;
    } catch {
      /* package missing or failed to load; try the next resolver */
    }
  }
  return null;
}

export function resolveBinary(
  envVar: string,
  bundledPath: string | null,
  exeName: string,
  options: {
    env?: Record<string, string | undefined>;
    exists?: (file: string) => boolean;
    pathEnv?: string;
    platform?: NodeJS.Platform;
    delimiter?: string;
  } = {},
): string | null {
  const env = options.env ?? process.env;
  const exists = options.exists ?? existsSync;
  const platform = options.platform ?? process.platform;
  if (env[envVar]) return env[envVar]!;
  if (bundledPath && exists(bundledPath)) return bundledPath;
  const searchPath =
    options.pathEnv !== undefined
      ? options.pathEnv
      : platform === "win32"
        ? env.Path ?? env.PATH ?? ""
        : env.PATH ?? "";
  const delimiter = options.delimiter ?? path.delimiter;
  const exts = platform === "win32" ? [".exe", ".cmd", ""] : [""];
  const join = platform === "win32" ? path.win32.join : path.posix.join;
  for (const dir of searchPath.split(delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const candidate = join(dir, exeName + ext);
      if (exists(candidate)) return candidate;
    }
  }
  return null;
}

const bundledFfmpeg = bundled("ffmpeg-static");
const bundledFfprobe = bundled("ffprobe-static");

export const FFMPEG: string =
  resolveBinary("FFMPEG_PATH", bundledFfmpeg, "ffmpeg") ?? bundledFfmpeg ?? "ffmpeg";
export const FFPROBE: string =
  resolveBinary("FFPROBE_PATH", bundledFfprobe, "ffprobe") ?? bundledFfprobe ?? "ffprobe";

function missingBinaryError(bin: string): Error {
  return new Error(
    `ffmpeg/ffprobe not found (${bin}). Run "npm install-scripts approve --all" then "npm rebuild ffmpeg-static" in the project folder, or install ffmpeg and set FFMPEG_PATH/FFPROBE_PATH.`,
  );
}

export interface ProbeResult {
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  fps: number;
}

export function run(
  bin: string,
  args: string[],
  options: { cwd?: string; onStderr?: (chunk: string) => void } = {},
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { cwd: options.cwd, windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => {
      const text = d.toString();
      stderr += text;
      options.onStderr?.(text);
      if (stderr.length > 400_000) stderr = stderr.slice(-200_000);
    });
    child.on("error", (err: NodeJS.ErrnoException) =>
      reject(err.code === "ENOENT" ? missingBinaryError(bin) : err),
    );
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${bin} exited with ${code}\n${stderr.slice(-4000)}`));
    });
  });
}

export async function probe(file: string): Promise<ProbeResult> {
  const { stdout } = await run(FFPROBE, [
    "-v",
    "error",
    "-print_format",
    "json",
    "-show_format",
    "-show_streams",
    file,
  ]);
  const data = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      width?: number;
      height?: number;
      avg_frame_rate?: string;
      r_frame_rate?: string;
      duration?: string;
    }>;
  };
  const streams = data.streams || [];
  const video = streams.find((s) => s.codec_type === "video");
  const audio = streams.find((s) => s.codec_type === "audio");
  const rate = video?.avg_frame_rate || video?.r_frame_rate || "30/1";
  const [num, den] = rate.split("/").map(Number);
  const fps = den ? num / den : 30;
  const duration = Number(data.format?.duration || video?.duration || audio?.duration || 0);
  return {
    duration: Number.isFinite(duration) ? duration : 0,
    width: video?.width || 0,
    height: video?.height || 0,
    hasAudio: Boolean(audio),
    fps: Number.isFinite(fps) && fps > 0 ? Math.round(fps * 100) / 100 : 30,
  };
}

export interface RunProgress {
  onProgress?: (ratio: number, seconds: number) => void;
  totalDuration?: number;
}

/** Run ffmpeg with `-progress pipe:1` and report progress as a 0..1 ratio. */
export async function runWithProgress(
  args: string[],
  options: RunProgress & { cwd?: string } = {},
): Promise<void> {
  const full = ["-nostdin", "-hide_banner", "-y", "-progress", "pipe:1", "-nostats", ...args];
  await new Promise<void>((resolve, reject) => {
    const child = spawn(FFMPEG, full, { cwd: options.cwd, windowsHide: true });
    let stderr = "";
    let stdoutBuffer = "";
    child.stdout.on("data", (data) => {
      stdoutBuffer += data.toString();
      const lines = stdoutBuffer.split("\n");
      stdoutBuffer = lines.pop() || "";
      for (const line of lines) {
        const [key, value] = line.split("=");
        if (key === "out_time_us" && options.totalDuration && options.onProgress) {
          const seconds = Number(value) / 1_000_000;
          if (Number.isFinite(seconds)) {
            options.onProgress(
              Math.min(0.99, Math.max(0, seconds / options.totalDuration)),
              seconds,
            );
          }
        }
      }
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString();
      if (stderr.length > 300_000) stderr = stderr.slice(-150_000);
    });
    child.on("error", (err: NodeJS.ErrnoException) =>
      reject(err.code === "ENOENT" ? missingBinaryError(FFMPEG) : err),
    );
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with ${code}\n${stderr.slice(-3000)}`));
    });
  });
}

export function escapeFilterPath(path: string): string {
  return path.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

