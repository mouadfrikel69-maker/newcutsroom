import type { SceneAnalysis } from "./shorts";
import { FFMPEG, run } from "./ffmpeg";

const SCENE_THRESHOLD = 0.28;

/** Finds shot changes and per-frame loudness, used to rank candidate moments. */
export async function analyseVideo(file: string, duration: number): Promise<SceneAnalysis> {
  const scenes: number[] = [];
  const audio: Array<{ time: number; level: number }> = [];

  try {
    const { stderr } = await run(FFMPEG, [
      "-hide_banner",
      "-loglevel",
      "info",
      "-i",
      file,
      "-an",
      "-vf",
      `select='gt(scene,${SCENE_THRESHOLD})',metadata=print`,
      "-f",
      "null",
      "-",
    ]);
    for (const line of stderr.split("\n")) {
      const match = line.match(/pts_time:\s*([\d.]+)/);
      if (match) scenes.push(Number(match[1]));
    }
  } catch {
    // scene detection is best effort
  }

  try {
    const { stderr } = await run(FFMPEG, [
      "-hide_banner",
      "-loglevel",
      "info",
      "-i",
      file,
      "-vn",
      "-af",
      "astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level",
      "-f",
      "null",
      "-",
    ]);
    let currentTime = 0;
    for (const line of stderr.split("\n")) {
      const timeMatch = line.match(/pts_time:\s*([\d.]+)/);
      if (timeMatch) currentTime = Number(timeMatch[1]);
      const levelMatch = line.match(/RMS_level=(-?[\d.]+|-inf)/);
      if (levelMatch) {
        const level = levelMatch[1] === "-inf" ? -80 : Number(levelMatch[1]);
        if (Number.isFinite(level)) audio.push({ time: currentTime, level });
      }
    }
  } catch {
    // audio analysis is best effort
  }

  return { scenes, audio, duration };
}
