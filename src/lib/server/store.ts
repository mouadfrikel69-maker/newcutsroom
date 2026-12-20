import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

export const DATA_DIR = process.env.CUTROOM_DATA_DIR || path.join(process.cwd(), ".data");

export function dataPath(...parts: string[]): string {
  return path.join(DATA_DIR, ...parts);
}

const locks = globalThis as unknown as { __cutsroomLocks?: Map<string, Promise<unknown>> };

export function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  if (!locks.__cutsroomLocks) locks.__cutsroomLocks = new Map();
  const map = locks.__cutsroomLocks;
  const previous = map.get(key) || Promise.resolve();
  const run = previous.catch(() => undefined).then(fn);
  map.set(key, run);
  run.finally(() => {
    if (map.get(key) === run) map.delete(key);
  });
  return run;
}

export async function readJson<T>(file: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function writeJson(file: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temp, JSON.stringify(value, null, 2));
  await fs.rename(temp, file);
}

export function safeId(value: string): boolean {
  return /^[a-zA-Z0-9_-]{3,80}$/.test(value);
}

export function tempRoot(): string {
  return path.join(os.tmpdir(), "cutsroom");
}
