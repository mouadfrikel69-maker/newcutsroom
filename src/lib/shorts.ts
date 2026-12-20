export function even(value: number): number {
  return Math.max(2, Math.round(value / 2) * 2);
}

export interface SceneAnalysis {
  scenes: number[];
  audio: Array<{ time: number; level: number }>;
  duration: number;
}

export interface ShortWindow {
  start: number;
  duration: number;
  score: number;
}

export interface WindowOptions {
  duration: number;
  windowLength: number;
  count: number;
  scenes: number[];
  audio: Array<{ time: number; level: number }>;
  stride?: number;
}

function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

/**
 * Scores sliding windows by audio energy and shot-change density, then takes
 * the best non-overlapping ones. Pure so it can be unit tested.
 */
export function pickWindows(options: WindowOptions): ShortWindow[] {
  const { duration, windowLength, count, scenes, audio } = options;
  const stride = options.stride ?? 1;
  const length = Math.min(windowLength, duration);
  if (duration <= 0 || length <= 0 || count <= 0) return [];

  const maxStart = Math.max(0, duration - length);
  const buckets: ShortWindow[] = [];
  const step = Math.max(0.25, Math.min(stride, length / 2 || 0.25));

  for (let start = 0; start <= maxStart + 0.001; start += step) {
    const end = start + length;

    const inWindow = audio.filter((a) => a.time >= start && a.time < end);
    let energy = 0;
    if (inWindow.length) {
      const voiced = inWindow.map((a) => clamp((a.level + 55) / 45));
      energy = voiced.reduce((sum, v) => sum + v, 0) / voiced.length;
    }

    const sceneCount = scenes.filter((s) => s > start + 0.2 && s < end - 0.2).length;
    const sceneScore = clamp(sceneCount / Math.max(2, length / 3));

    const edgePenalty = start < 0.5 ? 0.25 : end > duration - 0.5 ? 0.15 : 0;

    const score = clamp(energy * 0.68 + sceneScore * 0.32 - edgePenalty);

    buckets.push({
      start: Math.round(start * 100) / 100,
      duration: Math.round(length * 100) / 100,
      score: Math.round(score * 1000) / 1000,
    });
  }

  buckets.sort((a, b) => b.score - a.score);
  const picked: ShortWindow[] = [];
  for (const candidate of buckets) {
    if (picked.length >= count) break;
    const overlaps = picked.some(
      (p) => candidate.start < p.start + p.duration + 0.5 && candidate.start + candidate.duration > p.start - 0.5,
    );
    if (!overlaps) picked.push(candidate);
  }

  return picked.sort((a, b) => a.start - b.start);
}

export function evenlySpaced(base: Omit<WindowOptions, "scenes" | "audio">): ShortWindow[] {
  const { duration, windowLength, count } = base;
  const length = Math.min(windowLength, duration);
  if (length <= 0 || count <= 0) return [];
  if (count === 1) return [{ start: 0, duration: length, score: 0 }];
  const usable = Math.max(0, duration - length);
  const slots = Math.min(count, Math.floor(duration / Math.max(1, length)));
  const total = Math.max(1, slots);
  const results: ShortWindow[] = [];
  for (let i = 0; i < total; i += 1) {
    const start = total === 1 ? 0 : (usable * i) / (total - 1);
    results.push({
      start: Math.round(start * 100) / 100,
      duration: Math.round(length * 100) / 100,
      score: 0,
    });
  }
  return results;
}
