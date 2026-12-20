import type { Clip, Project, Track } from "./types";

export function projectDuration(project: Project): number {
  let max = 0;
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      max = Math.max(max, clip.start + clip.duration);
    }
  }
  for (const caption of project.captions) {
    max = Math.max(max, caption.end);
  }
  return max;
}

export function clipEnd(clip: Clip): number {
  return clip.start + clip.duration;
}

export function trackClips(track: Track): Clip[] {
  return [...track.clips].sort((a, b) => a.start - b.start);
}

export function clipAt(track: Track, time: number): Clip | null {
  for (const clip of track.clips) {
    if (time >= clip.start && time < clip.start + clip.duration) return clip;
  }
  return null;
}

/** End of the last clip in a track, used to append new clips in sequence. */
export function trackEnd(track: Track): number {
  return track.clips.reduce((end, clip) => Math.max(end, clipEnd(clip)), 0);
}

export interface Geometry {
  width: number;
  height: number;
  left: number;
  top: number;
}

/**
 * Where a clip's picture sits inside the project frame, in project pixels.
 * scale 1 means "fit inside the frame" (contain), larger values zoom in.
 * Kept in one place so the browser preview and the ffmpeg export agree.
 */
export function clipGeometry(
  clip: Clip,
  media: { width: number; height: number } | null,
  project: { width: number; height: number },
): Geometry {
  const mediaW = media?.width || project.width;
  const mediaH = media?.height || project.height;
  const mediaAspect = mediaW / mediaH;
  const frameAspect = project.width / project.height;

  let baseW: number;
  let baseH: number;
  if (mediaAspect > frameAspect) {
    baseW = project.width;
    baseH = project.width / mediaAspect;
  } else {
    baseH = project.height;
    baseW = project.height * mediaAspect;
  }

  const width = Math.max(2, Math.round(baseW * clip.transform.scale));
  const height = Math.max(2, Math.round(baseH * clip.transform.scale));
  const left = Math.round((project.width - width) / 2 + clip.transform.x);
  const top = Math.round((project.height - height) / 2 + clip.transform.y);
  return { width, height, left, top };
}

/** Axis-aligned box a rotated clip occupies, used by the overlay filter. */
export function rotatedBox(width: number, height: number, rotation: number) {
  if (!rotation) return { width, height };
  const rad = (Math.abs(rotation) * Math.PI) / 180;
  return {
    width: Math.ceil(Math.abs(width * Math.cos(rad)) + Math.abs(height * Math.sin(rad))),
    height: Math.ceil(Math.abs(width * Math.sin(rad)) + Math.abs(height * Math.cos(rad))),
  };
}

/** First free gap of `duration` seconds on a track starting at `from`. */
export function findFreeSlot(track: Track, from: number, duration: number): number {
  const clips = trackClips(track);
  let start = Math.max(0, from);
  let moved = true;
  while (moved) {
    moved = false;
    for (const clip of clips) {
      const overlaps = start < clipEnd(clip) - 0.001 && start + duration > clip.start + 0.001;
      if (overlaps) {
        start = clipEnd(clip);
        moved = true;
      }
    }
  }
  return Math.round(start * 1000) / 1000;
}

export function splitClip(clip: Clip, at: number, idA: string, idB: string): [Clip, Clip] | null {
  if (at <= clip.start + 0.05 || at >= clipEnd(clip) - 0.05) return null;
  const offset = at - clip.start;
  const left: Clip = { ...clip, id: idA, duration: round(offset) };
  const right: Clip = {
    ...clip,
    id: idB,
    start: round(at),
    trimStart: round(clip.trimStart + offset),
    duration: round(clip.duration - offset),
    audio: { ...clip.audio },
    transform: { ...clip.transform },
    text: clip.text ? { ...clip.text } : undefined,
  };
  return [left, right];
}

export function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Move a clip, keeping it on the timeline and off its neighbours. */
export function moveClip(clip: Clip, start: number, duration: number): Clip {
  return { ...clip, start: round(Math.max(0, start)), duration: round(Math.max(0.1, duration)) };
}

export function formatTime(seconds: number, withFrames = false, fps = 30): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const f = Math.floor((safe % 1) * fps);
  const base = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return withFrames ? `${base}:${String(f).padStart(2, "0")}` : base;
}

/** Shortest distance from `time` to any clip edge on the given tracks. */
export function snapTime(
  time: number,
  tracks: Track[],
  threshold: number,
  extra: number[] = [],
): number {
  let best = time;
  let bestDistance = threshold;
  const candidates = [...extra];
  for (const track of tracks) {
    for (const clip of track.clips) {
      candidates.push(clip.start, clipEnd(clip));
    }
  }
  for (const candidate of candidates) {
    const distance = Math.abs(candidate - time);
    if (distance < bestDistance) {
      best = candidate;
      bestDistance = distance;
    }
  }
  return round(best);
}

/** Rounds to the nearest even number, required by yuv420p video filters. */
export function even(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2);
}
