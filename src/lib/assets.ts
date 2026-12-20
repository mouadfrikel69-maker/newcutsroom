import { promises as fs } from "node:fs";
import path from "node:path";
import { MEDIA_DIR, ensureDataDirs, safeName } from "./storage";
import { FFMPEG, probe, run } from "./ffmpeg";
import { uid, type Asset, type AssetKind } from "./types";

export interface StoredAsset extends Omit<Asset, "url" | "thumbUrl" | "waveformUrl"> {
  file: string;
  hasThumb: boolean;
  hasWave: boolean;
}

function kindFromMime(mime: string, fallbackName: string): AssetKind {
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("image/")) return "image";
  const ext = path.extname(fallbackName).toLowerCase();
  if ([".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v"].includes(ext)) return "video";
  if ([".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"].includes(ext)) return "audio";
  return "image";
}

function toAsset(stored: StoredAsset): Asset {
  const base = `/api/media/${stored.id}`;
  return {
    ...stored,
    url: `${base}/file`,
    thumbUrl: stored.hasThumb ? `${base}/thumb` : undefined,
    waveformUrl: stored.hasWave ? `${base}/wave` : undefined,
  };
}

function storedToPublic(stored: StoredAsset): StoredAsset {
  return stored;
}

export async function listAssets(): Promise<Asset[]> {
  await ensureDataDirs();
  const files = await fs.readdir(MEDIA_DIR);
  const metas = files.filter((f) => f.endsWith(".json"));
  const assets: Asset[] = [];
  for (const meta of metas) {
    try {
      const raw = await fs.readFile(path.join(MEDIA_DIR, meta), "utf8");
      assets.push(toAsset(JSON.parse(raw) as StoredAsset));
    } catch {
      // skip unreadable metadata
    }
  }
  return assets.sort((a, b) => b.createdAt - a.createdAt);
}

export async function readStoredAsset(id: string): Promise<StoredAsset | null> {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) return null;
  try {
    const raw = await fs.readFile(path.join(MEDIA_DIR, `${id}.json`), "utf8");
    return JSON.parse(raw) as StoredAsset;
  } catch {
    return null;
  }
}

export async function getAsset(id: string): Promise<Asset | null> {
  const stored = await readStoredAsset(id);
  return stored ? toAsset(stored) : null;
}

export async function assetFilePath(id: string): Promise<string | null> {
  const stored = await readStoredAsset(id);
  if (!stored) return null;
  return path.join(MEDIA_DIR, stored.file);
}

async function registerMediaFile(
  target: string,
  id: string,
  fileName: string,
  name: string,
  mime: string,
  size: number,
): Promise<Asset> {
  const kind = kindFromMime(mime, name);
  let info = { duration: 0, width: 0, height: 0, hasAudio: false, fps: 30 };
  try {
    info = await probe(target);
  } catch {
    info = { duration: 0, width: 0, height: 0, hasAudio: false, fps: 30 };
  }

  if (kind === "image" && !info.duration) info.duration = 5;

  let hasThumb = false;
  let hasWave = false;
  const thumbPath = path.join(MEDIA_DIR, `${id}.jpg`);
  const wavePath = path.join(MEDIA_DIR, `${id}-wave.png`);
  try {
    const seek = kind === "video" ? Math.min(1, Math.max(0.1, info.duration / 2)) : 0;
    const args =
      kind === "image"
        ? ["-i", target, "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "4", thumbPath]
        : kind === "audio"
          ? ["-i", target, "-frames:v", "1", "-filter_complex", "color=c=0x0f1117:s=480x270", "-q:v", "6", thumbPath]
          : ["-ss", String(seek), "-i", target, "-frames:v", "1", "-vf", "scale=480:-2", "-q:v", "4", thumbPath];
    await run(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", ...args]);
    hasThumb = true;
  } catch {
    hasThumb = false;
  }

  if (kind !== "image" && info.hasAudio) {
    try {
      await run(FFMPEG, [
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-i",
        target,
        "-filter_complex",
        "showwavespic=s=1400x200:colors=0x67e8f9",
        "-frames:v",
        "1",
        wavePath,
      ]);
      hasWave = true;
    } catch {
      hasWave = false;
    }
  }

  const stored: StoredAsset = {
    id,
    name: name.replace(/\.[^.]+$/, "") || name,
    kind,
    mime: mime || "application/octet-stream",
    size,
    duration: Math.round(info.duration * 100) / 100,
    width: info.width,
    height: info.height,
    hasAudio: info.hasAudio,
    createdAt: Date.now(),
    file: fileName,
    hasThumb,
    hasWave,
  };
  await fs.writeFile(path.join(MEDIA_DIR, `${id}.json`), JSON.stringify(stored, null, 2));
  return toAsset(stored);
}

export async function saveAsset(file: File): Promise<Asset> {
  await ensureDataDirs();
  const id = uid("ast");
  const ext = (path.extname(file.name) || "").toLowerCase().slice(0, 8) || ".bin";
  const fileName = `${id}-${safeName(path.basename(file.name, path.extname(file.name)))}${ext}`;
  const target = path.join(MEDIA_DIR, fileName);
  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(target, buffer);
  return registerMediaFile(target, id, fileName, file.name, file.type, buffer.length);
}

/** Registers a file already on disk (a YouTube download, a render) as a library asset. */
export async function saveAssetFromPath(
  sourcePath: string,
  name: string,
  mime = "video/mp4",
): Promise<Asset> {
  await ensureDataDirs();
  const id = uid("ast");
  const ext = (path.extname(sourcePath) || ".mp4").toLowerCase();
  const fileName = `${id}-${safeName(path.basename(name, path.extname(name)))}${ext}`;
  const target = path.join(MEDIA_DIR, fileName);
  try {
    await fs.rename(sourcePath, target);
  } catch {
    await fs.copyFile(sourcePath, target);
    await fs.rm(sourcePath, { force: true });
  }
  const stat = await fs.stat(target);
  return registerMediaFile(target, id, fileName, name, mime, stat.size);
}

export async function deleteAsset(id: string): Promise<boolean> {
  const stored = await readStoredAsset(id);
  if (!stored) return false;
  await Promise.all([
    fs.rm(path.join(MEDIA_DIR, stored.file), { force: true }),
    fs.rm(path.join(MEDIA_DIR, `${id}.json`), { force: true }),
    fs.rm(path.join(MEDIA_DIR, `${id}.jpg`), { force: true }),
    fs.rm(path.join(MEDIA_DIR, `${id}-wave.png`), { force: true }),
  ]);
  return true;
}

