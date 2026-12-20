import { promises as fs } from "node:fs";
import path from "node:path";
import { JOB_DIR, ensureDir } from "./storage";
import { uid, type JobProgress } from "./types";

const jobs = new Map<string, JobProgress>();

async function persist(job: JobProgress) {
  await ensureDir(JOB_DIR);
  await fs.writeFile(path.join(JOB_DIR, `${job.id}.json`), JSON.stringify(job)).catch(() => undefined);
}

export function createJob(type: string, message = "Queued"): JobProgress {
  const job: JobProgress = {
    id: uid("job"),
    type,
    status: "queued",
    progress: 0,
    message,
    createdAt: Date.now(),
  };
  jobs.set(job.id, job);
  void persist(job);
  return job;
}

export async function readJob(id: string): Promise<JobProgress | null> {
  const local = jobs.get(id);
  if (local) return local;
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return null;
  try {
    const raw = await fs.readFile(path.join(JOB_DIR, `${id}.json`), "utf8");
    return JSON.parse(raw) as JobProgress;
  } catch {
    return null;
  }
}

export function updateJob(
  id: string,
  patch: Partial<Pick<JobProgress, "status" | "progress" | "message" | "result" | "error">>,
) {
  const job = jobs.get(id);
  if (!job) return;
  Object.assign(job, patch);
  void persist(job);
}

/** Runs a long task in the background of the server process. */
export function startJob(
  type: string,
  message: string,
  task: (update: (patch: Partial<JobProgress>) => void) => Promise<unknown>,
): JobProgress {
  const job = createJob(type, message);
  updateJob(job.id, { status: "running" });
  void (async () => {
    try {
      const result = await task((patch) => updateJob(job.id, patch));
      updateJob(job.id, { status: "done", progress: 1, message: "Done", result });
    } catch (error) {
      updateJob(job.id, {
        status: "error",
        message: "Failed",
        error: error instanceof Error ? error.message : String(error),
      });
    }
  })();
  return job;
}

export function activeJobCount(): number {
  let count = 0;
  for (const job of jobs.values()) {
    if (job.status === "running" || job.status === "queued") count += 1;
  }
  return count;
}
