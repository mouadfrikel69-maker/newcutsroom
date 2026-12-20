import type { JobProgress } from "./types";

export async function postJob(url: string, body: unknown): Promise<JobProgress> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as { job?: JobProgress; error?: string };
  if (!response.ok || !data.job) throw new Error(data.error || "Request failed");
  return data.job;
}

export async function waitJob(
  id: string,
  onUpdate?: (job: JobProgress) => void,
): Promise<JobProgress> {
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 700));
    const response = await fetch(`/api/jobs/${id}`, { cache: "no-store" });
    if (!response.ok) continue;
    const data = (await response.json()) as { job: JobProgress };
    onUpdate?.(data.job);
    if (data.job.status === "done") return data.job;
    if (data.job.status === "error") throw new Error(data.job.error || "Job failed");
  }
}
