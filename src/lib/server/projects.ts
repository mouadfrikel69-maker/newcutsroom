import { promises as fs } from "node:fs";
import path from "node:path";
import { defaultCaptionStyle, uid, type CaptionSegment, type CaptionStyle } from "@/lib/types";
import type { ReframeMode } from "@/lib/short-render";
import { dataPath, safeId, withLock, writeJson } from "./store";

export interface ProjectSettings {
  windowLength: number;
  count: number;
  reframe: ReframeMode;
  focusX: number;
  captionsEnabled: boolean;
}

export interface ProjectClip {
  index: number;
  start: number;
  duration: number;
  score: number;
  url: string;
  file: string;
}

export interface ProjectRecord {
  id: string;
  userId: string;
  name: string;
  assetId: string;
  assetName: string;
  sourceDuration: number;
  settings: ProjectSettings;
  captions: CaptionSegment[];
  captionStyle: CaptionStyle;
  clips: ProjectClip[];
  createdAt: number;
  updatedAt: number;
}

export interface ProjectPatch {
  name?: string;
  assetId?: string;
  assetName?: string;
  sourceDuration?: number;
  settings?: Partial<ProjectSettings>;
  captions?: CaptionSegment[];
  captionStyle?: Partial<CaptionStyle>;
  clips?: ProjectClip[];
}

function projectsDir(userId: string): string {
  return dataPath("projects", userId);
}

function projectFile(userId: string, id: string): string {
  return path.join(projectsDir(userId), `${id}.json`);
}

export function defaultSettings(): ProjectSettings {
  return { windowLength: 15, count: 3, reframe: "blur", focusX: 0.5, captionsEnabled: true };
}

export function defaultProjectName(assetName: string, now = new Date()): string {
  const base = assetName.trim() || "Untitled footage";
  const date = now.toISOString().slice(0, 10);
  return `${base} · ${date}`;
}

export function sanitizeSettings(input: Partial<ProjectSettings> | undefined, base: ProjectSettings): ProjectSettings {
  const next = { ...base };
  if (input && typeof input === "object") {
    if (typeof input.windowLength === "number" && Number.isFinite(input.windowLength)) {
      next.windowLength = Math.min(120, Math.max(3, Math.round(input.windowLength)));
    }
    if (typeof input.count === "number" && Number.isFinite(input.count)) {
      next.count = Math.min(8, Math.max(1, Math.round(input.count)));
    }
    if (input.reframe === "crop" || input.reframe === "blur" || input.reframe === "fit") {
      next.reframe = input.reframe;
    }
    if (typeof input.focusX === "number" && Number.isFinite(input.focusX)) {
      next.focusX = Math.min(1, Math.max(0, Math.round(input.focusX * 100) / 100));
    }
    if (typeof input.captionsEnabled === "boolean") next.captionsEnabled = input.captionsEnabled;
  }
  return next;
}

export function sanitizeCaptions(input: unknown): CaptionSegment[] {
  if (!Array.isArray(input)) return [];
  const result: CaptionSegment[] = [];
  for (const raw of input.slice(0, 2000)) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Partial<CaptionSegment>;
    const start = Number(item.start);
    const end = Number(item.end);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    result.push({
      id: typeof item.id === "string" && item.id ? item.id.slice(0, 60) : uid("cap"),
      start: Math.max(0, Math.round(start * 100) / 100),
      end: Math.max(0, Math.round(Math.max(start + 0.1, end) * 100) / 100),
      text: typeof item.text === "string" ? item.text.slice(0, 500) : "",
    });
  }
  return result.sort((a, b) => a.start - b.start);
}

const PRESETS = new Set(["bold", "box", "minimal", "outline"]);
const POSITIONS = new Set(["bottom", "middle", "top"]);

export function sanitizeStyle(input: Partial<CaptionStyle> | undefined, base: CaptionStyle): CaptionStyle {
  const next = { ...base };
  if (input && typeof input === "object") {
    if (typeof input.preset === "string" && PRESETS.has(input.preset)) next.preset = input.preset as CaptionStyle["preset"];
    if (typeof input.fontSize === "number" && Number.isFinite(input.fontSize)) {
      next.fontSize = Math.min(110, Math.max(20, Math.round(input.fontSize)));
    }
    if (typeof input.position === "string" && POSITIONS.has(input.position)) {
      next.position = input.position as CaptionStyle["position"];
    }
    if (typeof input.uppercase === "boolean") next.uppercase = input.uppercase;
    if (typeof input.color === "string" && /^#[0-9a-fA-F]{6}$/.test(input.color)) next.color = input.color.toLowerCase();
    if (typeof input.active === "boolean") next.active = input.active;
  }
  return next;
}

export function sanitizeClips(input: unknown): ProjectClip[] {
  if (!Array.isArray(input)) return [];
  const result: ProjectClip[] = [];
  for (const raw of input.slice(0, 50)) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Partial<ProjectClip>;
    if (typeof item.file !== "string" || typeof item.url !== "string") continue;
    if (!/^[a-zA-Z0-9_.-]+\.mp4$/.test(item.file)) continue;
    result.push({
      index: Number(item.index) || result.length + 1,
      start: Number(item.start) || 0,
      duration: Number(item.duration) || 0,
      score: Number(item.score) || 0,
      url: item.url.startsWith("/api/exports/") ? item.url : `/api/exports/${item.file}`,
      file: item.file,
    });
  }
  return result;
}

export async function listProjects(userId: string): Promise<ProjectRecord[]> {
  const dir = projectsDir(userId);
  let files: string[] = [];
  try {
    files = await fs.readdir(dir);
  } catch {
    return [];
  }
  const projects: ProjectRecord[] = [];
  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    try {
      projects.push(JSON.parse(await fs.readFile(path.join(dir, file), "utf8")) as ProjectRecord);
    } catch {
      // Skip unreadable project files.
    }
  }
  return projects.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(userId: string, id: string): Promise<ProjectRecord | null> {
  if (!safeId(id)) return null;
  try {
    return JSON.parse(await fs.readFile(projectFile(userId, id), "utf8")) as ProjectRecord;
  } catch {
    return null;
  }
}

export async function createProject(userId: string, patch: ProjectPatch): Promise<ProjectRecord> {
  const now = Date.now();
  const id = uid("prj");
  const project: ProjectRecord = {
    id,
    userId,
    name: (patch.name || "").trim().slice(0, 80) || defaultProjectName(patch.assetName || "Untitled footage"),
    assetId: patch.assetId || "",
    assetName: (patch.assetName || "").slice(0, 200),
    sourceDuration: Number(patch.sourceDuration) || 0,
    settings: sanitizeSettings(patch.settings, defaultSettings()),
    captions: sanitizeCaptions(patch.captions),
    captionStyle: sanitizeStyle(patch.captionStyle, defaultCaptionStyle()),
    clips: sanitizeClips(patch.clips),
    createdAt: now,
    updatedAt: now,
  };
  await withLock(projectFile(userId, id), () => writeJson(projectFile(userId, id), project));
  return project;
}

export async function updateProject(
  userId: string,
  id: string,
  patch: ProjectPatch,
): Promise<ProjectRecord | null> {
  if (!safeId(id)) return null;
  return withLock(projectFile(userId, id), async () => {
    const existing = await getProject(userId, id);
    if (!existing) return null;
    const updated: ProjectRecord = {
      ...existing,
      name: typeof patch.name === "string" ? patch.name.trim().slice(0, 80) || existing.name : existing.name,
      assetId: typeof patch.assetId === "string" && patch.assetId ? patch.assetId.slice(0, 80) : existing.assetId,
      assetName: typeof patch.assetName === "string" ? patch.assetName.slice(0, 200) : existing.assetName,
      sourceDuration:
        typeof patch.sourceDuration === "number" && Number.isFinite(patch.sourceDuration)
          ? patch.sourceDuration
          : existing.sourceDuration,
      settings: sanitizeSettings(patch.settings, existing.settings),
      captions: patch.captions !== undefined ? sanitizeCaptions(patch.captions) : existing.captions,
      captionStyle: sanitizeStyle(patch.captionStyle, existing.captionStyle),
      clips: patch.clips !== undefined ? sanitizeClips(patch.clips) : existing.clips,
      updatedAt: Date.now(),
    };
    await writeJson(projectFile(userId, id), updated);
    return updated;
  });
}

export async function deleteProject(userId: string, id: string): Promise<boolean> {
  if (!safeId(id)) return false;
  return withLock(projectFile(userId, id), async () => {
    try {
      await fs.rm(projectFile(userId, id), { force: true });
      return true;
    } catch {
      return false;
    }
  });
}
