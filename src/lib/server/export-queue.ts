import { promises as fs } from "node:fs";
import path from "node:path";
import { readStoredAsset } from "@/lib/assets";
import { EXPORT_DIR } from "@/lib/storage";
import { defaultCaptionStyle, uid, type CaptionSegment, type CaptionStyle } from "@/lib/types";
import { quotaStatus, reserveQuota, utcDay, type QuotaStatus, type UsageRecord } from "@/lib/usage";
import { getEffectiveLimits } from "./billing";
import type { ReframeMode } from "@/lib/short-render";
import { dataPath, readJson, withLock, writeJson } from "./store";
import { renderClip, resolveBackground } from "./render-clip";

const JOBS_FILE = dataPath("exports", "jobs.json");
const USAGE_DIR = dataPath("usage");

export type ExportStatus = "queued" | "running" | "done" | "error";

export interface ExportJob {
  id: string;
  userId: string;
  projectId?: string;
  clipIndex: number;
  assetId: string;
  start: number;
  duration: number;
  score: number;
  reframe: ReframeMode;
  focusX: number;
  width: number;
  height: number;
  fps: number;
  burnCaptions: boolean;
  captions: CaptionSegment[];
  captionStyle: CaptionStyle;
  background?: { mode?: "color" | "image"; color?: string; assetId?: string };
  status: ExportStatus;
  progress: number;
  message: string;
  file?: string;
  url?: string;
  error?: string;
  seconds: number;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
}

export interface EnqueueInput {
  projectId?: string;
  clipIndex?: number;
  assetId?: string;
  window: { start: number; duration: number; score?: number; burnCaptions?: boolean };
  reframe?: ReframeMode;
  focusX?: number;
  width?: number;
  height?: number;
  fps?: number;
  captions?: CaptionSegment[];
  captionStyle?: CaptionStyle;
  background?: { mode?: "color" | "image"; color?: string; assetId?: string };
}

export type EnqueueResult =
  | { ok: true; job: ExportJob; quota: QuotaStatus; queuedAhead: number }
  | { ok: false; status: number; code: string; message: string; quota?: QuotaStatus };

function usageFile(userId: string): string {
  return path.join(USAGE_DIR, `${userId}.json`);
}

export async function getUsageRecord(userId: string): Promise<UsageRecord | null> {
  return readJson<UsageRecord | null>(usageFile(userId), null);
}

export async function getUserQuota(userId: string, now = Date.now()): Promise<QuotaStatus> {
  const record = await getUsageRecord(userId);
  const { limits } = await getEffectiveLimits(userId);
  return quotaStatus(record ?? { day: utcDay(now), exports: 0, seconds: 0 }, limits, now);
}

export async function enqueueExport(userId: string, input: EnqueueInput): Promise<EnqueueResult> {
  if (!input?.assetId || !input.window || typeof input.window.start !== "number") {
    return { ok: false, status: 400, code: "invalid", message: "assetId and window are required." };
  }
  const stored = await readStoredAsset(input.assetId);
  if (!stored) return { ok: false, status: 404, code: "missing-asset", message: "Asset not found." };

  const start = Math.max(0, input.window.start);
  const duration = Math.max(
    0.5,
    Math.min(input.window.duration || 0, stored.duration - start || input.window.duration || 0),
  );
  if (!Number.isFinite(duration) || duration <= 0) {
    return { ok: false, status: 400, code: "invalid", message: "The clip has no length." };
  }

  const { limits } = await getEffectiveLimits(userId);
  return withLock(USAGE_DIR, async () => {
    const now = Date.now();
    const record = await readJson<UsageRecord | null>(usageFile(userId), null);
    const decision = reserveQuota(record, limits, { seconds: duration }, now);
    if (!decision.ok) {
      return { ok: false as const, status: 429, code: decision.code, message: decision.message, quota: decision.status };
    }
    const jobs = await readJson<ExportJob[]>(JOBS_FILE, []);
    const queuedAhead = jobs.filter((job) => job.status === "queued").length;
    const burn = input.window.burnCaptions !== false;
    const captions = Array.isArray(input.captions) ? input.captions : [];
    const job: ExportJob = {
      id: uid("exp"),
      userId,
      projectId: input.projectId,
      clipIndex: typeof input.clipIndex === "number" ? input.clipIndex : 1,
      assetId: stored.id,
      start: Math.round(start * 100) / 100,
      duration: Math.round(duration * 100) / 100,
      score: input.window.score ?? 0,
      reframe: input.reframe || "blur",
      focusX: typeof input.focusX === "number" ? input.focusX : 0.5,
      width: input.width || 1080,
      height: input.height || 1920,
      fps: input.fps || 30,
      burnCaptions: burn,
      captions: burn ? captions : [],
      captionStyle: { ...defaultCaptionStyle(), ...(input.captionStyle || {}) },
      background: input.background,
      status: "queued",
      progress: 0,
      message: queuedAhead === 0 ? "Waiting for the worker" : `Queued behind ${queuedAhead} export${queuedAhead === 1 ? "" : "s"}`,
      seconds: Math.round(duration * 10) / 10,
      createdAt: now,
    };
    jobs.push(job);
    await writeJson(JOBS_FILE, jobs);
    await writeJson(usageFile(userId), decision.usage);
    // Start the worker only after the job is persisted.
    queueMicrotask(() => kickWorker());
    return { ok: true as const, job, quota: decision.status, queuedAhead };
  });
}

export async function listExports(userId: string, limit = 30): Promise<ExportJob[]> {
  const jobs = await readJson<ExportJob[]>(JOBS_FILE, []);
  return jobs
    .filter((job) => job.userId === userId)
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit);
}

export async function getExportsForUser(userId: string, ids: string[]): Promise<ExportJob[]> {
  const jobs = await readJson<ExportJob[]>(JOBS_FILE, []);
  return jobs.filter((job) => job.userId === userId && ids.includes(job.id));
}

const workerState = globalThis as unknown as { __cutsroomWorkerRunning?: boolean };

async function patchJob(id: string, patch: Partial<ExportJob>): Promise<void> {
  await withLock(JOBS_FILE, async () => {
    const jobs = await readJson<ExportJob[]>(JOBS_FILE, []);
    const index = jobs.findIndex((job) => job.id === id);
    if (index >= 0) {
      jobs[index] = { ...jobs[index], ...patch };
      await writeJson(JOBS_FILE, jobs);
    }
  });
}

export function kickWorker(): void {
  if (workerState.__cutsroomWorkerRunning) return;
  workerState.__cutsroomWorkerRunning = true;
  void runWorker().finally(() => {
    workerState.__cutsroomWorkerRunning = false;
  });
}

async function runWorker(): Promise<void> {
  for (;;) {
    const next = await withLock(JOBS_FILE, async () => {
      const jobs = await readJson<ExportJob[]>(JOBS_FILE, []);
      const index = jobs.findIndex((job) => job.status === "queued");
      if (index < 0) return null;
      jobs[index] = {
        ...jobs[index],
        status: "running",
        startedAt: Date.now(),
        progress: 0.02,
        message: "Starting ffmpeg",
      };
      await writeJson(JOBS_FILE, jobs);
      return jobs[index];
    });
    if (!next) return;
    await processJob(next);
  }
}

async function processJob(job: ExportJob): Promise<void> {
  try {
    const stored = await readStoredAsset(job.assetId);
    if (!stored) throw new Error("The source file for this export is no longer in the library.");
    const background = await resolveBackground(job.background);
    const result = await renderClip({
      stored,
      start: job.start,
      duration: job.duration,
      reframe: job.reframe,
      focusX: job.focusX,
      width: job.width,
      height: job.height,
      fps: job.fps,
      burnCaptions: job.burnCaptions,
      captions: job.captions,
      captionStyle: job.captionStyle,
      background,
      filePrefix: `short_${job.id}`,
      onProgress: (ratio) => {
        void patchJob(job.id, {
          progress: Math.max(0.02, Math.min(0.99, ratio)),
          message: `Rendering clip ${job.clipIndex}`,
        });
      },
    });
    await patchJob(job.id, {
      status: "done",
      progress: 1,
      message: "Ready to download",
      file: result.file,
      url: result.url,
      finishedAt: Date.now(),
    });
  } catch (error) {
    await patchJob(job.id, {
      status: "error",
      message: "Export failed",
      error: error instanceof Error ? error.message : "The export failed.",
      finishedAt: Date.now(),
    });
  }
}

export async function deleteExportJob(userId: string, id: string): Promise<boolean> {
  let removed: ExportJob | undefined;
  await withLock(JOBS_FILE, async () => {
    const jobs = await readJson<ExportJob[]>(JOBS_FILE, []);
    removed = jobs.find((job) => job.id === id && job.userId === userId);
    if (!removed) return;
    await writeJson(
      JOBS_FILE,
      jobs.filter((job) => job.id !== id),
    );
  });
  if (removed?.file) {
    await fs.rm(path.join(EXPORT_DIR, removed.file), { force: true }).catch(() => undefined);
  }
  return Boolean(removed);
}

// A server process that restarts with queued jobs picks them up on the next API call.
export async function resumeQueueIfNeeded(): Promise<void> {
  await withLock(JOBS_FILE, async () => {
    const jobs = await readJson<ExportJob[]>(JOBS_FILE, []);
    let changed = false;
    if (!workerState.__cutsroomWorkerRunning) {
      // No worker is running in this process, so anything still marked running was orphaned by a restart.
      for (const job of jobs) {
        if (job.status === "running") {
          job.status = "queued";
          job.progress = 0;
          job.message = "Waiting for the worker";
          job.startedAt = undefined;
          changed = true;
        }
      }
    }
    if (changed) await writeJson(JOBS_FILE, jobs);
  });
  const jobs = await readJson<ExportJob[]>(JOBS_FILE, []);
  if (jobs.some((job) => job.status === "queued")) kickWorker();
}
