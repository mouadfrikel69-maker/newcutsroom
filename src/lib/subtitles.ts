import type { CaptionSegment, CaptionStyle, Clip, Project } from "./types";

export const CAPTION_FONT = "Noto Sans SC";

function assTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds * 100));
  const h = Math.floor(total / 360000);
  const m = Math.floor((total % 360000) / 6000);
  const s = Math.floor((total % 6000) / 100);
  const cs = total % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

export function hexToAss(hex: string, alpha = 0): string {
  const clean = hex.replace("#", "").trim();
  const digits = /^[0-9a-f]+$/i.test(clean) ? clean : "";
  const expanded =
    digits.length === 3 || digits.length === 4
      ? digits.split("").map((c) => c + c).join("")
      : digits.length === 6 || digits.length === 8
        ? digits
        : "";
  const full = expanded.padEnd(6, "0").slice(0, 6);
  const r = full.slice(0, 2);
  const g = full.slice(2, 4);
  const b = full.slice(4, 6);
  const alphaByte = expanded.length === 8 ? parseInt(expanded.slice(6, 8), 16) : null;
  const effectiveAlpha = alpha === 0 && alphaByte !== null ? 255 - alphaByte : alpha;
  const a = Math.round(Math.min(255, Math.max(0, effectiveAlpha)))
    .toString(16)
    .padStart(2, "0");
  return `&H${a}${b}${g}${r}&`.toUpperCase();
}

function escapeAssText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\{/g, "\\{")
    .replace(/\}/g, "\\}")
    .replace(/\r/g, "")
    .replace(/\n/g, "\\N");
}

interface CaptionStyleSpec {
  name: string;
  fontSize: number;
  primary: string;
  outline: string;
  back: string;
  bold: boolean;
  borderStyle: number;
  outlineWidth: number;
  shadow: number;
  alignment: number;
  marginV: number;
  marginL: number;
  marginR: number;
}

function captionStyleSpec(
  style: CaptionStyle,
  width: number,
  height: number,
): CaptionStyleSpec {
  const scale = Math.max(0.5, Math.min(2.2, height / 1080));
  const fontSize = Math.round(style.fontSize * scale);
  const vertical = height > width;
  const alignment = style.position === "top" ? 8 : style.position === "middle" ? 5 : 2;
  const marginV =
    style.position === "middle" ? 0 : Math.round(height * (vertical ? 0.16 : 0.08));
  const marginL = Math.round(width * 0.07);
  const marginR = marginL;

  const base = {
    name: "Cap",
    fontSize,
    primary: hexToAss(style.color, 0),
    outline: hexToAss("#000000", 0),
    back: hexToAss("#000000", 110),
    marginV,
    marginL,
    marginR,
    alignment,
  };

  switch (style.preset) {
    case "box":
      return {
        ...base,
        bold: true,
        borderStyle: 3,
        outlineWidth: Math.max(6, Math.round(fontSize * 0.34)),
        shadow: 0,
        back: hexToAss("#000000", 90),
      };
    case "minimal":
      return {
        ...base,
        bold: false,
        borderStyle: 1,
        outlineWidth: 1,
        shadow: Math.max(1, Math.round(fontSize * 0.04)),
      };
    case "outline":
      return {
        ...base,
        bold: true,
        borderStyle: 1,
        outlineWidth: Math.max(3, Math.round(fontSize * 0.1)),
        shadow: 0,
      };
    case "bold":
    default:
      return {
        ...base,
        bold: true,
        borderStyle: 1,
        outlineWidth: Math.max(3, Math.round(fontSize * 0.075)),
        shadow: 0,
      };
  }
}

export interface AssOptions {
  project: Pick<Project, "width" | "height" | "captions" | "captionStyle" | "tracks">;
  /** Overrides project captions, e.g. the slice burned into a short. */
  captions?: CaptionSegment[];
  fontName?: string;
}

/** Builds an .ass subtitle file with captions and on-canvas text clips. */
export function buildAss(options: AssOptions): string {
  const { project } = options;
  const width = project.width;
  const height = project.height;
  const captions = options.captions ?? project.captions;
  const style = captionStyleSpec(project.captionStyle, width, height);
  const font = options.fontName || CAPTION_FONT;
  const textScale = height / 1080;

  const textClips: Clip[] = project.tracks
    .filter((t) => t.kind === "video" && !t.hidden)
    .flatMap((t) => t.clips.filter((c) => c.kind === "text"));

  const styles: string[] = [
    `Style: ${style.name},${font},${style.fontSize},${style.primary},${style.primary},${style.outline},${style.back},${style.bold ? -1 : 0},0,0,0,100,100,0,0,${style.borderStyle},${style.outlineWidth},${style.shadow},${style.alignment},${style.marginL},${style.marginR},${style.marginV},1`,
  ];

  const events: string[] = [];

  if (project.captionStyle.active) {
    for (const caption of captions) {
      const raw = project.captionStyle.uppercase ? caption.text.toUpperCase() : caption.text;
      const text = raw.trim();
      if (!text || caption.end <= caption.start) continue;
      const fade = project.captionStyle.preset === "minimal" ? 60 : 90;
      events.push(
        `Dialogue: 0,${assTime(caption.start)},${assTime(caption.end)},${style.name},,0,0,0,,{\\fad(${fade},${fade})}${escapeAssText(text)}`,
      );
    }
  }

  textClips.forEach((clip, index) => {
    const text = clip.text;
    if (!text || !text.content.trim()) return;
    const name = `Text${index}`;
    const fontSize = Math.round(text.fontSize * textScale);
    const hasBackground = text.background && text.background !== "transparent" && text.background !== "none";
    styles.push(
      `Style: ${name},${font},${fontSize},${hexToAss(text.color, 0)},${hexToAss(text.color, 0)},${hexToAss("#000000", 0)},${hexToAss(hasBackground ? text.background : "#000000", 80)},${text.bold ? -1 : 0},0,0,0,100,100,0,0,${hasBackground ? 3 : 1},${hasBackground ? Math.round(fontSize * 0.3) : Math.max(2, Math.round(fontSize * 0.06))},0,5,0,0,0,1`,
    );
    const cx = Math.round(width / 2 + clip.transform.x);
    const cy = Math.round(height / 2 + clip.transform.y);
    const content = (clip.text?.content || "")
      .split("\n")
      .map((line) => escapeAssText(line))
      .join("\\N");
    const alpha = Math.round((1 - clip.transform.opacity) * 255);
    const override = `{\\an5\\pos(${cx},${cy})\\alpha&H${alpha
      .toString(16)
      .padStart(2, "0")
      .toUpperCase()}&\\fad(80,80)}`;
    events.push(
      `Dialogue: 0,${assTime(clip.start)},${assTime(clip.start + clip.duration)},${name},,0,0,0,,${override}${content}`,
    );
  });

  return [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "YCbCr Matrix: TV.709",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    ...styles,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...events,
    "",
  ].join("\n");
}

export function hasBurnableText(project: Pick<Project, "captions" | "captionStyle" | "tracks">): boolean {
  const hasTextClips = project.tracks.some((t) =>
    t.clips.some((c) => c.kind === "text" && (c.text?.content || "").trim().length > 0),
  );
  const hasCaptions = project.captionStyle.active && project.captions.length > 0;
  return hasTextClips || hasCaptions;
}

export function sliceCaptions(
  captions: CaptionSegment[],
  start: number,
  end: number,
): CaptionSegment[] {
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const result: CaptionSegment[] = [];
  for (const caption of captions) {
    if (caption.end <= start || caption.start >= end) continue;
    const from = round(Math.max(caption.start, start) - start);
    const to = round(Math.min(caption.end, end) - start);
    if (to - from < 0.15) continue;
    result.push({ ...caption, start: from, end: to });
  }
  return result;
}

export function toSrt(captions: CaptionSegment[]): string {
  const srtTime = (seconds: number) => {
    const total = Math.max(0, Math.round(seconds * 1000));
    const h = Math.floor(total / 3600000);
    const m = Math.floor((total % 3600000) / 60000);
    const s = Math.floor((total % 60000) / 1000);
    const ms = total % 1000;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
  };
  return captions
    .map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text.trim()}\n`)
    .join("\n");
}

/** Parses SRT or WebVTT text into caption segments. */
export function parseSubtitles(text: string, makeId: () => string): CaptionSegment[] {
  const normalized = text.replace(/\r\n/g, "\n").replace(/^WEBVTT[^\n]*\n/i, "");
  const blocks = normalized.split(/\n{2,}/);
  const parseTime = (value: string): number | null => {
    const match = value.match(/(\d{1,2}):(\d{2}):(\d{2})[.,](\d{1,3})/);
    if (!match) return null;
    return (
      Number(match[1]) * 3600 +
      Number(match[2]) * 60 +
      Number(match[3]) +
      Number(match[4].padEnd(3, "0")) / 1000
    );
  };
  const segments: CaptionSegment[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").filter((line) => line.trim().length > 0);
    if (!lines.length) continue;
    const timeLineIndex = lines.findIndex((line) => line.includes("-->"));
    if (timeLineIndex === -1) continue;
    const [fromRaw, toRaw] = lines[timeLineIndex].split("-->");
    const start = parseTime(fromRaw);
    const end = parseTime(toRaw);
    if (start === null || end === null || end <= start) continue;
    const content = lines
      .slice(timeLineIndex + 1)
      .join("\n")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (!content) continue;
    segments.push({ id: makeId(), start, end, text: content });
  }
  return segments;
}
