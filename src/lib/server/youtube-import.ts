import { oembedUrl } from "@/lib/youtube-import";
import { dataPath, readJson, withLock, writeJson } from "./store";

export interface YouTubeMeta {
  videoId: string;
  title: string;
  channelTitle: string;
  channelUrl?: string;
}

export interface YouTubeImportRecord {
  id: string;
  videoId: string;
  userId: string;
  title: string;
  channelTitle: string;
  sourceUrl: string;
  attestationText: string;
  jobId?: string;
  createdAt: number;
}

const IMPORTS_FILE = dataPath("youtube-imports.json");

export async function lookupYouTubeMeta(videoId: string, fetchImpl: typeof fetch = fetch): Promise<YouTubeMeta | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const response = await fetchImpl(oembedUrl(videoId), { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) return null;
    const data = (await response.json()) as { title?: string; author_name?: string; author_url?: string };
    if (!data.title || !data.author_name) return null;
    return {
      videoId,
      title: data.title,
      channelTitle: data.author_name,
      channelUrl: data.author_url,
    };
  } catch {
    return null;
  }
}

export async function listImports(): Promise<YouTubeImportRecord[]> {
  return readJson<YouTubeImportRecord[]>(IMPORTS_FILE, []);
}

export async function findImportByVideo(videoId: string): Promise<YouTubeImportRecord | null> {
  const imports = await listImports();
  return imports.find((item) => item.videoId === videoId) || null;
}

/**
 * Records who claimed a YouTube video before download starts. A video can belong to one
 * Cutsroom account at a time; another account's claim blocks the import.
 */
export async function claimYouTubeImport(
  input: Omit<YouTubeImportRecord, "id" | "createdAt">,
): Promise<{ ok: true; record: YouTubeImportRecord } | { ok: false; message: string; conflict: boolean }> {
  return withLock(IMPORTS_FILE, async () => {
    const imports = await readJson<YouTubeImportRecord[]>(IMPORTS_FILE, []);
    const existing = imports.find((item) => item.videoId === input.videoId);
    if (existing && existing.userId !== input.userId) {
      return {
        ok: false as const,
        conflict: true,
        message: "This video is already claimed by another Cutsroom account. If it is yours, sign in to that account or contact support.",
      };
    }
    const record: YouTubeImportRecord = { ...input, id: `imp_${Date.now().toString(36)}`, createdAt: Date.now() };
    if (existing) {
      imports.splice(imports.indexOf(existing), 1, record);
    } else {
      imports.push(record);
    }
    await writeJson(IMPORTS_FILE, imports);
    return { ok: true as const, record };
  });
}

export async function updateImportJob(id: string, jobId: string): Promise<void> {
  await withLock(IMPORTS_FILE, async () => {
    const imports = await readJson<YouTubeImportRecord[]>(IMPORTS_FILE, []);
    const index = imports.findIndex((item) => item.id === id);
    if (index >= 0) {
      imports[index] = { ...imports[index], jobId };
      await writeJson(IMPORTS_FILE, imports);
    }
  });
}
