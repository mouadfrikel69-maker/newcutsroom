import type { CaptionSegment, Clip, Project } from "./types";
import { clipGeometry, even, projectDuration, rotatedBox } from "./timeline.ts";
import { buildAss, hasBurnableText } from "./subtitles.ts";

export interface RenderAsset {
  path: string;
  width: number;
  height: number;
  hasAudio: boolean;
}

export type AssetLookup = (assetId: string) => RenderAsset | undefined;

export interface RenderPlan {
  args: string[];
  duration: number;
  assContent?: string;
}

const num = (value: number, digits = 3) => Number(value.toFixed(digits));

function colorValue(hex: string): string {
  return `0x${hex.replace("#", "").padEnd(6, "0")}`;
}

/**
 * Turns a project timeline into a single ffmpeg invocation: stills and video
 * clips are scaled, rotated and overlaid in track order; audio is trimmed,
 * faded, delayed and mixed; captions and text clips are burned with libass.
 */
export function buildRenderPlan(
  project: Project,
  lookup: AssetLookup,
  options: { captions?: CaptionSegment[]; outputPath: string; assName?: string } = {
    outputPath: "out.mp4",
  },
): RenderPlan {
  const duration = Math.max(0.5, num(projectDuration(project)));
  const inputs: string[][] = [];
  const filters: string[] = [];
  const inputIndexByClip = new Map<string, number>();
  let inputCount = 0;

  const addInput = (args: string[]): number => {
    inputs.push(args);
    return inputCount++;
  };

  // 0: the project background canvas.
  addInput([
    "-f",
    "lavfi",
    "-i",
    `color=c=${colorValue(project.background)}:s=${project.width}x${project.height}:r=${project.fps}`,
  ]);

  let chain = "[0:v]";
  let overlayCount = 0;

  const visualTracks = project.tracks.filter((t) => t.kind === "video" && !t.hidden);
  for (const track of visualTracks) {
    const clips = [...track.clips].sort((a, b) => a.start - b.start);
    for (const clip of clips) {
      if (clip.kind === "text") continue;
      const asset = clip.assetId ? lookup(clip.assetId) : undefined;
      if (!asset) continue;

      const start = Math.max(0, clip.start);
      const length = Math.max(0.1, num(clip.duration));

      let inputArgs: string[];
      if (clip.kind === "image") {
        inputArgs = ["-loop", "1", "-framerate", String(project.fps), "-t", String(length), "-i", asset.path];
      } else {
        const trim = Math.max(0, clip.trimStart);
        inputArgs = ["-ss", String(num(trim)), "-t", String(length), "-i", asset.path];
      }
      const index = addInput(inputArgs);
      inputIndexByClip.set(clip.id, index);

      const geometry = clipGeometry(clip, { width: asset.width, height: asset.height }, project);
      const box = rotatedBox(geometry.width, geometry.height, clip.transform.rotation);
      const opacity = Math.min(1, Math.max(0, clip.transform.opacity));
      const offset = num(start);
      const label = `c${overlayCount}`;

      const steps = [
        `[${index}:v]scale=${even(geometry.width)}:${even(geometry.height)}`,
        "setsar=1",
        "format=rgba",
        `colorchannelmixer=aa=${num(opacity)}`,
      ];
      if (clip.transform.rotation) {
        steps.push(
          `rotate=${num(clip.transform.rotation)}*PI/180:ow=${even(box.width)}:oh=${even(box.height)}:c=none`,
        );
      }
      steps.push(`setpts=PTS-STARTPTS+${offset}/TB`);
      filters.push(`${steps.join(",")}[${label}]`);

      const centerX = project.width / 2 + clip.transform.x;
      const centerY = project.height / 2 + clip.transform.y;
      const x = Math.round(centerX - even(box.width) / 2);
      const y = Math.round(centerY - even(box.height) / 2);

      const next = `[v${overlayCount}]`;
      filters.push(
        `${chain}[${label}]overlay=x=${x}:y=${y}:eof_action=pass:shortest=0:enable='between(t,${offset},${num(start + length)})'${next}`,
      );
      chain = next;
      overlayCount += 1;
    }
  }

  let outVideo = chain;

  const assContent = hasBurnableText(project)
    ? buildAss({ project, captions: options.captions })
    : undefined;

  if (assContent) {
    const assName = (options.assName || "subs.ass").replace(/[^a-zA-Z0-9._-]/g, "_");
    filters.push(`${chain}ass=${assName}:fontsdir=fonts[outv]`);
    outVideo = "[outv]";
  } else if (chain === "[0:v]") {
    filters.push("[0:v]format=yuv420p[outv]");
    outVideo = "[outv]";
  }

  // Audio: video clips carry their own sound, audio tracks are mixed in.
  const audioLabels: string[] = [];
  let audioIdx = 0;
  const clipAudio = (clip: Clip, sourceIndex: number) => {
    const asset = clip.assetId ? lookup(clip.assetId) : undefined;
    if (!asset || !asset.hasAudio || clip.kind === "image") return;
    if (clip.audio.muted) return;
    const volume = Math.max(0, Math.min(4, clip.audio.volume));
    if (volume === 0) return;
    const length = num(Math.max(0.1, clip.duration));
    const steps = [
      `[${sourceIndex}:a]atrim=0:${length}`,
      "asetpts=PTS-STARTPTS",
      `volume=${num(volume)}`,
    ];
    if (clip.audio.fadeIn > 0) {
      steps.push(`afade=t=in:st=0:d=${num(Math.min(clip.audio.fadeIn, length))}`);
    }
    if (clip.audio.fadeOut > 0) {
      const fade = Math.min(clip.audio.fadeOut, length);
      steps.push(`afade=t=out:st=${num(length - fade)}:d=${num(fade)}`);
    }
    steps.push(`adelay=${Math.round(Math.max(0, clip.start) * 1000)}:all=1`);
    const label = `am${audioIdx++}`;
    filters.push(`${steps.join(",")}[${label}]`);
    audioLabels.push(`[${label}]`);
  };

  for (const track of visualTracks) {
    if (track.muted) continue;
    for (const clip of [...track.clips].sort((a, b) => a.start - b.start)) {
      const sourceIndex = inputIndexByClip.get(clip.id);
      if (sourceIndex === undefined) continue;
      clipAudio(clip, sourceIndex);
    }
  }

  for (const track of project.tracks.filter((t) => t.kind === "audio" && !t.muted)) {
    for (const clip of [...track.clips].sort((a, b) => a.start - b.start)) {
      const asset = clip.assetId ? lookup(clip.assetId) : undefined;
      if (!asset) continue;
      const length = num(Math.max(0.1, clip.duration));
      const index = addInput([
        "-ss",
        String(num(Math.max(0, clip.trimStart))),
        "-t",
        String(length),
        "-i",
        asset.path,
      ]);
      clipAudio(clip, index);
    }
  }

  let outAudio: string;
  if (audioLabels.length === 0) {
    const silentIndex = addInput([
      "-f",
      "lavfi",
      "-t",
      String(duration),
      "-i",
      "anullsrc=channel_layout=stereo:sample_rate=48000",
    ]);
    outAudio = `${silentIndex}:a`;
  } else if (audioLabels.length === 1) {
    filters.push(`${audioLabels[0]}apad,atrim=0:${duration},aresample=48000[aout]`);
    outAudio = "[aout]";
  } else {
    filters.push(
      `${audioLabels.join("")}amix=inputs=${audioLabels.length}:normalize=0:dropout_transition=0,apad,atrim=0:${duration},aresample=48000[aout]`,
    );
    outAudio = "[aout]";
  }

  const args = [
    ...inputs.flat(),
    "-filter_complex",
    filters.join(";"),
    "-map",
    outVideo,
    "-map",
    outAudio,
    "-t",
    String(duration),
    "-r",
    String(project.fps),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "20",
    "-pix_fmt",
    "yuv420p",
    "-c:a",
    "aac",
    "-b:a",
    "192k",
    "-ar",
    "48000",
    "-movflags",
    "+faststart",
    options.outputPath,
  ];

  return { args, duration, assContent };
}
