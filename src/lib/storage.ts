import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

export const DATA_DIR = process.env.CUTROOM_DATA_DIR || path.join(process.cwd(), ".data");
export const MEDIA_DIR = path.join(DATA_DIR, "media");
export const EXPORT_DIR = path.join(DATA_DIR, "exports");
export const JOB_DIR = path.join(DATA_DIR, "jobs");
export const TMP_DIR = path.join(DATA_DIR, "tmp");
export const MODELS_DIR = process.env.CUTROOM_MODELS_DIR || path.join(os.homedir(), ".cache");

export async function ensureDir(dir: string) {
  await fs.mkdir(dir, { recursive: true });
}

export async function ensureDataDirs() {
  await Promise.all([MEDIA_DIR, EXPORT_DIR, JOB_DIR, TMP_DIR].map(ensureDir));
}

export function safeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 60);
}

export async function makeTempDir(prefix = "job"): Promise<string> {
  await ensureDir(TMP_DIR);
  return fs.mkdtemp(path.join(TMP_DIR, `${prefix}-`));
}

export async function removeQuietly(target: string) {
  await fs.rm(target, { recursive: true, force: true }).catch(() => undefined);
}
