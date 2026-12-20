import { uid } from "@/lib/types";
import type { ClipLibraryItem } from "@/lib/publish";
import { dataPath, readJson, withLock, writeJson } from "./store";

const LIBRARY_FILE = dataPath("publish", "library.json");

export type LibraryResult =
  | { ok: true; item: ClipLibraryItem }
  | { ok: false; status: number; code: string; message: string };

export async function listLibrary(userId: string): Promise<ClipLibraryItem[]> {
  const items = await readJson<ClipLibraryItem[]>(LIBRARY_FILE, []);
  return items.filter((item) => item.userId === userId).sort((a, b) => b.createdAt - a.createdAt);
}

export async function getLibraryItem(userId: string, id: string): Promise<ClipLibraryItem | null> {
  const items = await readJson<ClipLibraryItem[]>(LIBRARY_FILE, []);
  return items.find((item) => item.id === id && item.userId === userId) || null;
}

export async function addLibraryItem(
  userId: string,
  input: { title: string; hook?: string; file: string; url: string; duration: number; projectId?: string; clipIndex?: number; source?: ClipLibraryItem["source"] },
  maxClips: number,
): Promise<LibraryResult> {
  const title = (input.title || "").trim().slice(0, 100);
  if (!title) return { ok: false, status: 400, code: "invalid", message: "Give the clip a title." };
  if (!input.file || !input.url) return { ok: false, status: 400, code: "invalid", message: "The exported clip file is missing." };
  return withLock(LIBRARY_FILE, async () => {
    const items = await readJson<ClipLibraryItem[]>(LIBRARY_FILE, []);
    const duplicate = items.find((item) => item.userId === userId && item.file === input.file);
    if (duplicate) return { ok: true, item: duplicate };
    const mine = items.filter((item) => item.userId === userId);
    if (mine.length >= maxClips) {
      return {
        ok: false,
        status: 403,
        code: "plan-limit",
        message: `Your plan keeps ${maxClips} clips in the library. Remove a clip or upgrade to Pro for more.`,
      };
    }
    const now = Date.now();
    const item: ClipLibraryItem = {
      id: uid("clip"),
      userId,
      projectId: input.projectId,
      clipIndex: input.clipIndex,
      title,
      hook: (input.hook || "").trim().slice(0, 280),
      file: input.file,
      url: input.url,
      duration: Math.max(0, Math.round((input.duration || 0) * 10) / 10),
      source: input.source || "render",
      createdAt: now,
      updatedAt: now,
    };
    items.push(item);
    await writeJson(LIBRARY_FILE, items);
    return { ok: true, item };
  });
}

export async function updateLibraryItem(
  userId: string,
  id: string,
  patch: { title?: string; hook?: string },
): Promise<LibraryResult> {
  const nextTitle = typeof patch.title === "string" ? patch.title.trim().slice(0, 100) : undefined;
  if (nextTitle !== undefined && !nextTitle) {
    return { ok: false, status: 400, code: "invalid", message: "The title cannot be empty." };
  }
  return withLock(LIBRARY_FILE, async () => {
    const items = await readJson<ClipLibraryItem[]>(LIBRARY_FILE, []);
    const index = items.findIndex((item) => item.id === id && item.userId === userId);
    if (index < 0) return { ok: false, status: 404, code: "missing", message: "Clip not found in your library." };
    items[index] = {
      ...items[index],
      title: nextTitle ?? items[index].title,
      hook: typeof patch.hook === "string" ? patch.hook.trim().slice(0, 280) : items[index].hook,
      updatedAt: Date.now(),
    };
    await writeJson(LIBRARY_FILE, items);
    return { ok: true, item: items[index] };
  });
}

export async function deleteLibraryItem(userId: string, id: string): Promise<{ ok: boolean; message?: string }> {
  return withLock(LIBRARY_FILE, async () => {
    const items = await readJson<ClipLibraryItem[]>(LIBRARY_FILE, []);
    const target = items.find((item) => item.id === id && item.userId === userId);
    if (!target) return { ok: false, message: "Clip not found in your library." };
    await writeJson(
      LIBRARY_FILE,
      items.filter((item) => item.id !== id),
    );
    return { ok: true };
  });
}
