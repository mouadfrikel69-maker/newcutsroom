export type AssetKind = "video" | "audio" | "image";

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  mime: string;
  size: number;
  duration: number;
  width: number;
  height: number;
  hasAudio: boolean;
  createdAt: number;
  url: string;
  thumbUrl?: string;
  waveformUrl?: string;
}

export type ClipKind = "video" | "image" | "audio" | "text";

export interface ClipTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}

export interface ClipAudio {
  volume: number;
  fadeIn: number;
  fadeOut: number;
  muted: boolean;
}

export interface ClipText {
  content: string;
  fontSize: number;
  color: string;
  background: string;
  bold: boolean;
  align: "left" | "center" | "right";
}

export interface Clip {
  id: string;
  kind: ClipKind;
  name: string;
  assetId?: string;
  start: number;
  duration: number;
  trimStart: number;
  transform: ClipTransform;
  audio: ClipAudio;
  text?: ClipText;
}

export type TrackKind = "video" | "audio";

export interface Track {
  id: string;
  kind: TrackKind;
  name: string;
  clips: Clip[];
  muted: boolean;
  hidden: boolean;
}

export interface CaptionSegment {
  id: string;
  start: number;
  end: number;
  text: string;
}

export type CaptionPreset = "bold" | "box" | "minimal" | "outline";

export interface CaptionStyle {
  preset: CaptionPreset;
  fontSize: number;
  position: "bottom" | "middle" | "top";
  uppercase: boolean;
  color: string;
  active: boolean;
}

export interface Project {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  background: string;
  tracks: Track[];
  captions: CaptionSegment[];
  captionStyle: CaptionStyle;
  updatedAt: number;
}

export interface JobProgress {
  id: string;
  type: string;
  status: "queued" | "running" | "done" | "error";
  progress: number;
  message: string;
  result?: unknown;
  error?: string;
  createdAt: number;
}

export const ASPECT_PRESETS = [
  { id: "16:9", label: "Landscape", width: 1920, height: 1080 },
  { id: "9:16", label: "Vertical", width: 1080, height: 1920 },
  { id: "1:1", label: "Square", width: 1080, height: 1080 },
  { id: "4:5", label: "Portrait", width: 1080, height: 1350 },
] as const;

export const SHORT_LENGTHS = [10, 15, 20, 30, 60] as const;

export function uid(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now()
    .toString(36)
    .slice(-4)}`;
}

export function defaultTransform(): ClipTransform {
  return { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
}

export function defaultAudio(): ClipAudio {
  return { volume: 1, fadeIn: 0, fadeOut: 0, muted: false };
}

export function defaultCaptionStyle(): CaptionStyle {
  return {
    preset: "bold",
    fontSize: 46,
    position: "bottom",
    uppercase: false,
    color: "#ffffff",
    active: true,
  };
}

export function newProject(name = "Untitled project"): Project {
  return {
    id: uid("prj"),
    name,
    width: 1920,
    height: 1080,
    fps: 30,
    background: "#000000",
    tracks: [
      {
        id: uid("trk"),
        kind: "video",
        name: "Video",
        clips: [],
        muted: false,
        hidden: false,
      },
      {
        id: uid("trk"),
        kind: "audio",
        name: "Audio",
        clips: [],
        muted: false,
        hidden: false,
      },
    ],
    captions: [],
    captionStyle: defaultCaptionStyle(),
    updatedAt: Date.now(),
  };
}
