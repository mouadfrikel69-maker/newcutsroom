import { defaultCaptionStyle, type CaptionSegment, type CaptionStyle, type Project } from "./types.ts";
import { buildAss } from "./subtitles.ts";

export type ReframeMode = "crop" | "blur" | "fit";

export type ShortBackground =
  | { mode: "color"; color: string }
  | { mode: "image"; imagePath: string };

export interface ShortRenderOptions {
  inputPath: string;
  start: number;
  duration: number;
  width: number;
  height: number;
  fps: number;
  reframe: ReframeMode;
  focusX: number;
  hasAudio: boolean;
  captions?: CaptionSegment[];
  /** Required only when captions are burned; a caption-less plan uses the default style. */
  captionStyle?: CaptionStyle;
  /** Colour or image behind the fitted video (like the clips-studio background fill). */
  background?: ShortBackground;
  outputPath: string;
}

function ffmpegColor(value: string): string {
  const hex = value.trim().replace(/^#/, "");
  return /^[0-9a-fA-F]{6}$/.test(hex) ? `0x${hex}` : "0x101014";
}

export interface ShortRenderPlan {
  args: string[];
  duration: number;
  assContent?: string;
}

/**
 * Crops/repositions a landscape source into a vertical short and burns captions.
 * `focusX` (0..1) picks which part of the frame survives the crop.
 */
export function buildShortPlan(options: ShortRenderOptions): ShortRenderPlan {
  const { width: W, height: H, reframe, focusX } = options;
  const duration = Math.max(0.2, options.duration);
  const start = Math.max(0, options.start);
  const filters: string[] = [];
  let label = "[0:v]";

  if (options.background?.mode === "image") {
    filters.push(
      `[1:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,eq=brightness=-0.12:saturation=0.9[bg]`,
      `${label}scale=${W}:${H}:force_original_aspect_ratio=decrease,setsar=1[fg]`,
      `[bg][fg]overlay=(W-w)/2:(H-h)/2[v0]`,
    );
    label = "[v0]";
  } else if (options.background?.mode === "color") {
    filters.push(
      `${label}scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=${ffmpegColor(options.background.color)},setsar=1[v0]`,
    );
    label = "[v0]";
  } else if (reframe === "crop") {
    filters.push(
      `${label}scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H}:(iw-${W})*${Math.min(1, Math.max(0, focusX))}:(ih-${H})/2,setsar=1[v0]`,
    );
    label = "[v0]";
  } else if (reframe === "fit") {
    filters.push(
      `${label}scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x000000,setsar=1[v0]`,
    );
    label = "[v0]";
  } else {
    filters.push(
      `${label}split=2[bg][fg]`,
      `[bg]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},gblur=sigma=36,eq=brightness=-0.06:saturation=0.85[bg2]`,
      `[fg]scale=${W}:${H}:force_original_aspect_ratio=decrease[fg2]`,
      `[bg2][fg2]overlay=(W-w)/2:(H-h)/2,setsar=1[v0]`,
    );
    label = "[v0]";
  }

  const captions = options.captions ?? [];
  const assContent =
    captions.length > 0
      ? buildAss({
          project: {
            width: W,
            height: H,
            captions,
            captionStyle: options.captionStyle ?? defaultCaptionStyle(),
            tracks: [],
          } as Pick<Project, "width" | "height" | "captions" | "captionStyle" | "tracks">,
        })
      : undefined;

  if (assContent) {
    filters.push(`${label}ass=subs.ass:fontsdir=fonts[vout]`);
  } else {
    filters.push(`${label}format=yuv420p[vout]`);
  }

  const audioArgs: string[] = [];
  let audioMap: string[] = [];
  if (options.hasAudio) {
    audioArgs.push(
      "-af",
      `afade=t=in:st=0:d=0.15,afade=t=out:st=${Math.max(0, duration - 0.25)}:d=0.25,aresample=48000`,
    );
    audioMap = ["-map", "0:a:0?"];
  }

  const inputArgs = [
    "-ss",
    String(Math.round(start * 100) / 100),
    "-t",
    String(Math.round(duration * 100) / 100),
    "-i",
    options.inputPath,
  ];
  if (options.background?.mode === "image") {
    inputArgs.push("-loop", "1", "-i", options.background.imagePath);
  }

  const args = [
    ...inputArgs,
    "-filter_complex",
    filters.join(";"),
    "-map",
    "[vout]",
    ...audioMap,
    ...audioArgs,
    "-t",
    String(Math.round(duration * 100) / 100),
    "-r",
    String(options.fps),
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "20",
    "-pix_fmt",
    "yuv420p",
    ...(options.hasAudio ? ["-c:a", "aac", "-b:a", "160k", "-ar", "48000"] : ["-an"]),
    "-movflags",
    "+faststart",
    options.outputPath,
  ];

  return { args, duration, assContent };
}
