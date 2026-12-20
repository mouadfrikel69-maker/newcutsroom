"use client";

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  Captions,
  Check,
  ChevronDown,
  CircleCheck,
  Download,
  FileVideo,
  Film,
  FolderOpen,
  Info,
  Layers,
  LayoutDashboard,
  LoaderCircle,
  Lock,
  LogOut,
  MailCheck,
  Menu,
  Minus,
  Monitor,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Square,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { track } from "@/lib/analytics";
import { resendVerification, signOut, type Session } from "@/lib/auth";
import { postJob, waitJob } from "@/lib/client-api";
import { summarizeClipSchedules, type ClipLibraryItem, type ScheduleRecord } from "@/lib/publish";
import {
  defaultCaptionStyle,
  uid,
  type Asset,
  type CaptionSegment,
  type CaptionStyle,
  type JobProgress,
} from "@/lib/types";
import type { ProjectRecord } from "@/lib/server/projects";
import type { QuotaStatus } from "@/lib/usage";

export interface StudioExportJob {
  id: string;
  projectId?: string;
  clipIndex: number;
  start: number;
  duration: number;
  status: "queued" | "running" | "done" | "error";
  progress: number;
  message: string;
  url?: string;
  file?: string;
  error?: string;
  createdAt: number;
  finishedAt?: number;
}

interface StudioClientProps {
  user: Session;
  initialProjects: ProjectRecord[];
  notice?: string;
  initialLibrary?: ClipLibraryItem[];
  initialSchedules?: Pick<ScheduleRecord, "clipId" | "status" | "scheduledFor">[];
}

const CAPTION_PRESETS: Array<{ id: CaptionStyle["preset"]; label: string }> = [
  { id: "bold", label: "Bold" },
  { id: "box", label: "Box" },
  { id: "minimal", label: "Minimal" },
  { id: "outline", label: "Outline" },
];
const CAPTION_POSITIONS: Array<{ id: CaptionStyle["position"]; label: string }> = [
  { id: "top", label: "Top" },
  { id: "middle", label: "Middle" },
  { id: "bottom", label: "Bottom" },
];
const CAPTION_COLORS = ["#ffffff", "#ffe066", "#7cf2c4", "#ffb3c7"];

const LENGTHS = [10, 15, 20, 30] as const;
const MAX_FILE_BYTES = 4 * 1024 * 1024 * 1024;
const ACCEPTED_EXTENSIONS = /\.(mp4|mov|webm|mkv|m4v)$/i;

type StudioPhase = "idle" | "uploading" | "ready" | "planning" | "rendering" | "done" | "error";
type ReframeMode = "blur" | "crop";

interface StudioClip {
  index: number;
  start: number;
  duration: number;
  score: number;
  url: string;
  file: string;
}

interface PlanResult {
  windows: Array<{ start: number; duration: number; score: number; index?: number }>;
}

interface RenderResult {
  items: StudioClip[];
  width: number;
  height: number;
}

interface RunSettings {
  windowLength: number;
  count: number;
  reframe: ReframeMode;
}

function formatDuration(seconds: number) {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return minutes > 0 ? `${minutes}m ${rest}s` : `${rest}s`;
}

function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function formatBytes(bytes: number) {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function scorePercent(score: number) {
  return Math.round(Math.min(1, Math.max(0, score)) * 100);
}

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clipRange(clip: StudioClip) {
  return `${formatTime(clip.start)}–${formatTime(clip.start + clip.duration)}`;
}

export function StudioClient({
  user,
  initialProjects,
  notice: initialNotice,
  initialLibrary = [],
  initialSchedules = [],
}: StudioClientProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const statusHeadingRef = useRef<HTMLHeadingElement>(null);

  const [library, setLibrary] = useState<ClipLibraryItem[]>(initialLibrary);
  const [scheduleSummary] = useState(initialSchedules);
  const [approvingClip, setApprovingClip] = useState<number | null>(null);
  const [approveError, setApproveError] = useState("");
  const [ytUrl, setYtUrl] = useState("");
  const [ytChannel, setYtChannel] = useState("");
  const [ytOwn, setYtOwn] = useState(false);
  const [ytPermit, setYtPermit] = useState(false);
  const [ytBusy, setYtBusy] = useState(false);
  const [ytError, setYtError] = useState("");

  const [userName] = useState(user.name || "Creator");
  const [emailVerified, setEmailVerified] = useState(user.emailVerified);
  const [verifyLink, setVerifyLink] = useState("");
  const [verifyNote, setVerifyNote] = useState("");
  const [notice, setNotice] = useState(initialNotice || "");
  const [projects, setProjects] = useState<ProjectRecord[]>(initialProjects);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState("");
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const saveTimer = useRef<number | null>(null);
  const lastSavedSnapshot = useRef("");
  const pendingSave = useRef<{ url: string; body: string; snapshot: string } | null>(null);
  const [captions, setCaptions] = useState<CaptionSegment[]>([]);
  const [captionStyle, setCaptionStyle] = useState<CaptionStyle>(() => defaultCaptionStyle());
  const [captionsEnabled, setCaptionsEnabled] = useState(true);
  const [transcribing, setTranscribing] = useState(false);
  const [transcribeMsg, setTranscribeMsg] = useState("");
  const [captionError, setCaptionError] = useState("");
  const [exportJobs, setExportJobs] = useState<StudioExportJob[]>([]);
  const [quota, setQuota] = useState<QuotaStatus | null>(null);
  const [phase, setPhase] = useState<StudioPhase>("idle");
  const [asset, setAsset] = useState<Asset | null>(null);
  const [clips, setClips] = useState<StudioClip[]>([]);
  const [selectedFile, setSelectedFile] = useState("");
  const [windowLength, setWindowLength] = useState<number>(15);
  const [count, setCount] = useState(3);
  const [reframe, setReframe] = useState<ReframeMode>("blur");
  const [lastRun, setLastRun] = useState<RunSettings | null>(null);
  const [progress, setProgress] = useState(0);
  const [progressMsg, setProgressMsg] = useState("");
  const [pipelineError, setPipelineError] = useState("");
  const [sourceError, setSourceError] = useState("");
  const [uploadingLabel, setUploadingLabel] = useState("");
  const [lastFile, setLastFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadingFile, setDownloadingFile] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState("");
  const [downloaded, setDownloaded] = useState(false);

  const busy = phase === "uploading" || phase === "planning" || phase === "rendering";
  const isPlanning = phase === "planning";
  const isRendering = phase === "rendering";

  const refreshExports = async () => {
    try {
      const response = await fetch("/api/exports", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as { jobs?: StudioExportJob[]; quota?: QuotaStatus };
      if (data.jobs) setExportJobs(data.jobs);
      if (data.quota) setQuota(data.quota);
    } catch {
      // The studio still works without the history panel.
    }
  };

  useEffect(() => {
    void refreshExports();
  }, []);

  useEffect(() => {
    track("studio_opened");
  }, []);

  const importFromYouTube = async (event: React.FormEvent) => {
    event.preventDefault();
    if (ytBusy || busy) return;
    setYtError("");
    if (!ytUrl.trim()) {
      setYtError("Paste the YouTube link you want to import.");
      return;
    }
    if (!ytOwn || !ytPermit || !ytChannel.trim()) {
      track("youtube_import_blocked", { reason: "attestation" });
      setYtError("Confirm both ownership statements and type the source channel name before importing.");
      return;
    }
    track("youtube_import_started");
    setYtBusy(true);
    setPhase("uploading");
    setUploadingLabel("Importing from YouTube…");
    try {
      const job = await postJob("/api/shorts/youtube", {
        url: ytUrl,
        channelName: ytChannel,
        confirmOwnership: ytOwn,
        confirmPermission: ytPermit,
      });
      const finished = await waitJob(job.id, (update: JobProgress) => {
        if (update.message) setUploadingLabel(update.message);
      });
      const result = finished.result as { asset?: Asset; title?: string } | undefined;
      if (!result?.asset) throw new Error("YouTube did not return a usable video file.");
      setAsset(result.asset);
      setProjectId(null);
      setProjectName(result.title || result.asset.name);
      setClips([]);
      setSelectedFile("");
      setCaptionError("");
      setPipelineError("");
      setDownloadError("");
      setDownloaded(false);
      setPhase("ready");
      pendingAutoRun.current = true;
      setStep("clips");
      setYtUrl("");
      setYtChannel("");
      setYtOwn(false);
      setYtPermit(false);
      setNotice(`Imported "${result.title || result.asset.name}" from YouTube. Run Find my clips next.`);
      track("youtube_import_completed");
    } catch (error) {
      const message = errorMessage(error, "The YouTube video could not be imported.");
      setYtError(message);
      setPhase(asset ? "ready" : "idle");
      track("youtube_import_blocked", { reason: "error" });
    } finally {
      setYtBusy(false);
    }
  };

  const approveClip = async (clip: StudioClip) => {
    if (approvingClip !== null) return;
    setApproveError("");
    const job = exportJobs.find((item) => item.status === "done" && item.file === clip.file);
    if (!job) {
      setApproveError("Wait for this clip's export to finish, then approve it again.");
      return;
    }
    setApprovingClip(clip.index);
    try {
      const response = await fetch("/api/publish/library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exportId: job.id,
          title: `${projectName || asset?.name || "Clip"} · Clip ${String(clip.index).padStart(2, "0")}`,
          projectId: projectId || undefined,
          clipIndex: clip.index,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { clip?: ClipLibraryItem; error?: string };
      if (!response.ok || !data.clip) throw new Error(data.error || "The clip could not be approved.");
      setLibrary((current) => [data.clip as ClipLibraryItem, ...current.filter((item) => item.id !== data.clip?.id)]);
      setNotice(`Clip ${String(clip.index).padStart(2, "0")} is in your library. Open Publish to schedule it.`);
      track("clip_approved", { clipIndex: clip.index, clipId: data.clip.id });
    } catch (error) {
      setApproveError(errorMessage(error, "The clip could not be approved."));
    } finally {
      setApprovingClip(null);
    }
  };

  useEffect(() => {
    if (initialNotice) setNotice(initialNotice);
  }, [initialNotice]);

  const hasActiveExports = exportJobs.some((job) => job.status === "queued" || job.status === "running");
  useEffect(() => {
    if (!hasActiveExports) return;
    const timer = window.setInterval(() => void refreshExports(), 1500);
    return () => window.clearInterval(timer);
  }, [hasActiveExports]);

  const snapshot = JSON.stringify({
    projectId,
    projectName,
    assetId: asset?.id ?? "",
    windowLength,
    count,
    reframe,
    captions,
    captionStyle,
    captionsEnabled,
    clips: clips.map((clip) => clip.file),
  });

  useEffect(() => {
    if (!projectId || !asset) {
      pendingSave.current = null;
      return;
    }
    if (snapshot === lastSavedSnapshot.current) {
      pendingSave.current = null;
      return;
    }
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    const url = `/api/projects/${projectId}`;
    const body = JSON.stringify({
      name: projectName,
      assetId: asset.id,
      assetName: asset.name,
      sourceDuration: asset.duration,
      settings: { windowLength, count, reframe, focusX: 0.5, captionsEnabled },
      captions,
      captionStyle,
      clips,
    });
    pendingSave.current = { url, body, snapshot };
    saveTimer.current = window.setTimeout(async () => {
      pendingSave.current = null;
      setSaveState("saving");
      try {
        const response = await fetch(url, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body,
        });
        if (!response.ok) throw new Error("save failed");
        const data = (await response.json()) as { project?: ProjectRecord };
        if (data.project) {
          setProjects((current) => [data.project as ProjectRecord, ...current.filter((p) => p.id !== data.project!.id)]);
        }
        lastSavedSnapshot.current = snapshot;
        setSaveState("saved");
      } catch {
        setSaveState("error");
      }
    }, 700);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
    // snapshot captures every field the save depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot]);

  useEffect(
    () => () => {
      const pending = pendingSave.current;
      if (!pending) return;
      pendingSave.current = null;
      void fetch(pending.url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: pending.body,
        keepalive: true,
      }).catch(() => {});
    },
    [],
  );

  useEffect(() => {
    if (phase === "done" && captions.length) {
      lastSavedSnapshot.current = "";
    }
  }, [phase, captions.length]);

  useEffect(() => {
    if (phase === "done" || phase === "error") {
      statusHeadingRef.current?.focus({ preventScroll: true });
    }
  }, [phase]);

  const selectedClip = clips.find((clip) => clip.file === selectedFile) ?? clips[0] ?? null;

  const settingsDirty =
    phase === "done" &&
    lastRun !== null &&
    (lastRun.windowLength !== windowLength || lastRun.count !== count || lastRun.reframe !== reframe);

  const uploadFile = async (file: File, label?: string) => {
    setLastFile(file);
    setSourceError("");
    setPipelineError("");
    setPhase("uploading");
    setUploadingLabel(label ?? `Uploading ${file.name}…`);

    try {
      const response = await fetch("/api/media", {
        method: "POST",
        body: file,
        headers: {
          "content-type": file.type || "application/octet-stream",
          "x-file-name": encodeURIComponent(file.name),
        },
      });
      const data = (await response.json().catch(() => ({}))) as { assets?: Asset[]; error?: string };
      const saved = data.assets?.[0];
      if (!response.ok || !saved) throw new Error(data.error || "The upload did not finish.");
      if (!saved.duration || saved.duration <= 0) throw new Error("Cutsroom could not read a video track from that file.");

      setAsset(saved);
      setClips([]);
      setSelectedFile("");
      setLastRun(null);
      setDownloaded(false);
      setDownloadError("");
      setProgress(0);
      setProgressMsg("");
      setCaptions([]);
      setCaptionStyle(defaultCaptionStyle());
      setCaptionsEnabled(true);
      setCaptionError("");
      setNotice("");

      const usable = LENGTHS.filter((length) => length <= saved.duration);
      const nextLength = usable.includes(windowLength as (typeof LENGTHS)[number])
        ? windowLength
        : (usable[usable.length - 1] ?? 10);
      setWindowLength(nextLength);

      // A fresh upload starts a saved project for this account.
      try {
        const created = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            assetId: saved.id,
            assetName: saved.name,
            sourceDuration: saved.duration,
            settings: { windowLength: nextLength, count, reframe, focusX: 0.5, captionsEnabled: true },
            captionStyle: defaultCaptionStyle(),
          }),
        });
        if (created.ok) {
          const data = (await created.json()) as { project?: ProjectRecord };
          if (data.project) {
            setProjectId(data.project.id);
            setProjectName(data.project.name);
            setProjects((current) => [data.project as ProjectRecord, ...current]);
            setSaveState("saved");
          }
        }
      } catch {
        // Saving is retried by the autosave effect once a project id exists.
      }
      setPhase("ready");
      pendingAutoRun.current = true;
      setStep("clips");
    } catch (error) {
      setSourceError(errorMessage(error, "The upload failed. Check your connection and try again."));
      setPhase(asset ? "ready" : "idle");
    }
  };

  const handleFile = async (file: File) => {
    if (busy) return;
    const looksLikeVideo = file.type.startsWith("video/") || ACCEPTED_EXTENSIONS.test(file.name);
    if (!looksLikeVideo) {
      setSourceError("That file is not a supported video. Choose an MP4, MOV, WebM or MKV file.");
      return;
    }
    if (file.size === 0) {
      setSourceError("That file is empty. Choose a video with picture and sound.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setSourceError(`That file is ${formatBytes(file.size)}. The studio accepts videos up to 4 GB.`);
      return;
    }
    await uploadFile(file);
  };

  const handleFileInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void handleFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const loadSample = async () => {
    if (busy) return;
    setSourceError("");
    setPhase("uploading");
    setUploadingLabel("Loading the sample reel…");
    try {
      const response = await fetch("/demo/sample-reel.mp4");
      if (!response.ok) throw new Error("The sample reel could not be loaded from this server.");
      const blob = await response.blob();
      const file = new File([blob], "sample-reel.mp4", { type: "video/mp4" });
      await uploadFile(file, "Uploading the sample reel…");
    } catch (error) {
      setSourceError(errorMessage(error, "The sample reel could not be loaded. Try uploading a video instead."));
      setPhase(asset ? "ready" : "idle");
    }
  };

  const resetSource = () => {
    if (busy) return;
    pendingAutoRun.current = false;
    setStep("footage");
    setNavOpen(false);
    setPreviewClip(null);
    setSelectedFiles([]);
    setPrefixTouched(false);
    setFilePrefix("");
    setYtOpen(false);
    setAsset(null);
    setClips([]);
    setSelectedFile("");
    setLastRun(null);
    setPipelineError("");
    setSourceError("");
    setDownloadError("");
    setDownloaded(false);
    setProgress(0);
    setProgressMsg("");
    setUploadingLabel("");
    setLastFile(null);
    setCaptions([]);
    setCaptionStyle(defaultCaptionStyle());
    setCaptionsEnabled(true);
    setCaptionError("");
    setProjectId(null);
    setProjectName("");
    setSaveState("idle");
    lastSavedSnapshot.current = "";
    setPhase("idle");
  };

  const openProject = async (project: ProjectRecord, closeDrawer = true) => {
    if (busy) return;
    setSourceError("");
    setPipelineError("");
    setDownloadError("");
    try {
      const response = await fetch("/api/media", { cache: "no-store" });
      const data = (await response.json().catch(() => ({}))) as { assets?: Asset[] };
      const found = (data.assets ?? []).find((item) => item.id === project.assetId);
      if (!found) {
        setSourceError("The footage for this project is no longer in the media library. Upload it again to continue.");
        return;
      }
      setAsset(found);
      setProjectId(project.id);
      setProjectName(project.name);
      setWindowLength(project.settings.windowLength);
      setCount(project.settings.count);
      setReframe(project.settings.reframe === "crop" ? "crop" : "blur");
      setCaptions(project.captions);
      setCaptionStyle({ ...defaultCaptionStyle(), ...project.captionStyle });
      setCaptionsEnabled(project.settings.captionsEnabled);
      setCaptionError("");
      setClips(project.clips);
      setSelectedFile(project.clips[0]?.file ?? "");
      setLastRun(
        project.clips.length
          ? {
              windowLength: project.settings.windowLength,
              count: project.settings.count,
              reframe: project.settings.reframe === "crop" ? "crop" : "blur",
            }
          : null,
      );
      setDownloaded(false);
      setProgress(0);
      setProgressMsg("");
      setPhase(project.clips.length ? "done" : "ready");
      pendingAutoRun.current = false;
      setStep(project.clips.length ? "clips" : "footage");
      setPrefixTouched(false);
      setFilePrefix("");
      setYtOpen(false);
      lastSavedSnapshot.current = JSON.stringify({
        projectId: project.id,
        projectName: project.name,
        assetId: found.id,
        windowLength: project.settings.windowLength,
        count: project.settings.count,
        reframe: project.settings.reframe === "crop" ? "crop" : "blur",
        captions: project.captions,
        captionStyle: { ...defaultCaptionStyle(), ...project.captionStyle },
        captionsEnabled: project.settings.captionsEnabled,
        clips: project.clips.map((clip) => clip.file),
      });
      setSaveState("saved");
      if (closeDrawer) setProjectsOpen(false);
    } catch {
      setSourceError("That project could not be opened. Check your connection and try again.");
    }
  };

  const restoredProject = useRef(false);
  useEffect(() => {
    if (restoredProject.current || !initialProjects.length) return;
    restoredProject.current = true;
    void openProject(initialProjects[0], false);
    // Restore the most recent saved project once when the studio loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const newProject = () => {
    if (busy) return;
    resetSource();
    setProjectsOpen(false);
  };

  const removeProject = async (project: ProjectRecord) => {
    if (busy) return;
    try {
      const response = await fetch(`/api/projects/${project.id}`, { method: "DELETE" });
      if (!response.ok) throw new Error("delete failed");
      setProjects((current) => current.filter((item) => item.id !== project.id));
      if (projectId === project.id) resetSource();
    } catch {
      setNotice("That project could not be deleted. Try again.");
    }
  };

  const generateCaptions = async () => {
    if (!asset || transcribing || busy) return;
    setTranscribing(true);
    setCaptionError("");
    setTranscribeMsg("Preparing audio");
    try {
      const job = await postJob("/api/captions/transcribe", { assetId: asset.id });
      const finished = await waitJob(job.id, (update: JobProgress) => {
        if (update.message) setTranscribeMsg(update.message);
      });
      const result = finished.result as { captions?: CaptionSegment[]; language?: string | null } | undefined;
      const found = result?.captions ?? [];
      if (!found.length) {
        setCaptionError("Whisper heard no speech in this footage. You can still add caption lines by hand below.");
        setCaptions((current) => (current.length ? current : []));
      } else {
        setCaptions(found);
        setCaptionsEnabled(true);
      }
    } catch (error) {
      setCaptionError(errorMessage(error, "Transcription did not finish. Check that faster-whisper is installed and try again."));
    } finally {
      setTranscribing(false);
      setTranscribeMsg("");
    }
  };

  const updateCaption = (id: string, patch: Partial<CaptionSegment>) => {
    setCaptions((current) => current.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const addCaption = () => {
    const last = captions[captions.length - 1];
    const start = last ? Math.min(last.end, Math.max(0, (asset?.duration ?? 60) - 1)) : 0;
    setCaptions((current) => [
      ...current,
      { id: uid("cap"), start: Math.round(start * 100) / 100, end: Math.round((start + 2) * 100) / 100, text: "" },
    ]);
  };

  const removeCaption = (id: string) => {
    setCaptions((current) => current.filter((item) => item.id !== id));
  };

  const handleResendVerification = async () => {
    setVerifyNote("");
    setVerifyLink("");
    try {
      const result = await resendVerification(user.email);
      if (result.token) {
        setVerifyLink(`/verify-email?token=${encodeURIComponent(result.token)}`);
        setVerifyNote("No email provider is connected here, so use this direct link:");
      } else {
        setVerifyNote("Check your inbox for a fresh verification link.");
      }
    } catch (error) {
      setVerifyNote(errorMessage(error, "Could not send the verification link. Try again."));
    }
  };

  const runPipeline = async (override?: Asset) => {
    const source = override ?? asset;
    if (!source || busy) return;
    const settings: RunSettings = { windowLength, count, reframe };

    setLastRun(settings);
    setPhase("planning");
    setPipelineError("");
    setDownloadError("");
    setDownloaded(false);
    setClips([]);
    setSelectedFile("");
    setProgress(0.04);
    setProgressMsg("Scanning footage");

    try {
      const planJob = await postJob("/api/shorts/plan", {
        assetId: source.id,
        windowLength: settings.windowLength,
        count: settings.count,
        mode: "auto",
      });
      const finishedPlan = await waitJob(planJob.id, (job: JobProgress) => {
        setProgress((current) => Math.max(current, Math.min(0.24, job.progress * 0.24)));
        if (job.message) setProgressMsg(job.message);
      });
      const plan = finishedPlan.result as PlanResult | undefined;
      const windows = plan?.windows ?? [];
      if (!windows.length) throw new Error("No moments could be planned from this footage. Try a longer clip or different footage.");

      setPhase("rendering");
      setProgress(0.25);
      setProgressMsg(`Queued clip 1 of ${windows.length}`);
      setExportJobs([]);

      const burn = captionsEnabled && captions.length > 0;
      const ids: string[] = [];
      for (let index = 0; index < windows.length; index += 1) {
        const window = windows[index];
        const response = await fetch("/api/exports", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            projectId: projectId || undefined,
            clipIndex: index + 1,
            assetId: source.id,
            window: {
              start: window.start,
              duration: window.duration,
              score: window.score ?? 0,
              burnCaptions: burn,
            },
            reframe: settings.reframe,
            focusX: 0.5,
            width: 1080,
            height: 1920,
            fps: 30,
            captions: burn ? captions : [],
            captionStyle,
          }),
        });
        const data = (await response.json().catch(() => ({}))) as {
          job?: StudioExportJob;
          error?: string;
          quota?: QuotaStatus;
        };
        if (data.quota) setQuota(data.quota);
        if (!response.ok || !data.job) {
          const queuedNote = ids.length ? ` (${ids.length} clip${ids.length === 1 ? "" : "s"} were already queued and will still finish)` : "";
          throw new Error(`${data.error || "The export could not be queued."}${queuedNote}`);
        }
        ids.push(data.job.id);
        if (ids.length < windows.length) setProgressMsg(`Queued clip ${ids.length} of ${windows.length}`);
      }
      void refreshExports();

      let items: StudioClip[] = [];
      const deadline = Date.now() + 30 * 60 * 1000;
      for (;;) {
        await sleep(800);
        const response = await fetch(`/api/exports?ids=${ids.join(",")}`, { cache: "no-store" });
        if (!response.ok) continue;
        const data = (await response.json()) as { jobs?: StudioExportJob[]; quota?: QuotaStatus };
        if (data.quota) setQuota(data.quota);
        const jobs = (data.jobs ?? []).slice().sort((a, b) => a.clipIndex - b.clipIndex);
        if (jobs.length === ids.length) setExportJobs(jobs);
        const average = jobs.length
          ? jobs.reduce((sum, job) => sum + (job.status === "done" ? 1 : job.progress), 0) / jobs.length
          : 0;
        setProgress((current) => Math.max(current, 0.25 + Math.min(1, average) * 0.75));
        const active = jobs.find((job) => job.status === "running" || job.status === "queued");
        if (active) {
          setProgressMsg(`Clip ${active.clipIndex} of ${jobs.length}: ${active.message}`);
        }
        const failed = jobs.find((job) => job.status === "error");
        if (failed) throw new Error(failed.error || "One of the clips failed to render.");
        if (jobs.length === ids.length && jobs.every((job) => job.status === "done")) {
          items = jobs.map((job) => ({
            index: job.clipIndex,
            start: job.start,
            duration: job.duration,
            score: 0,
            url: job.url || `/api/exports/${job.file}`,
            file: job.file || "",
          }));
          break;
        }
        if (Date.now() > deadline) throw new Error("The export queue is taking too long. Check the exports list in a moment.");
      }
      if (!items.length) throw new Error("The render finished without producing a clip. Try again.");

      setClips(items);
      setSelectedFile(items[0].file);
      setProgress(1);
      setProgressMsg(`${items.length} ${items.length === 1 ? "clip" : "clips"} ready`);
      setPhase("done");
      void refreshExports();
    } catch (error) {
      setPipelineError(errorMessage(error, "The cut did not finish. Check the footage and try again."));
      setPhase("error");
    }
  };

  const saveClipFile = async (clip: StudioClip) => {
    const response = await fetch(clip.url);
    if (!response.ok) throw new Error("The rendered file could not be downloaded.");
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const base = namingPrefix;
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = `${base}-${String(clip.index).padStart(2, "0")}.mp4`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  };

  const downloadSingle = async (clip: StudioClip) => {
    if (downloading || downloadingFile) return;
    setDownloadError("");
    setDownloaded(false);
    setDownloadingFile(clip.file);
    try {
      await saveClipFile(clip);
      track("clip_downloaded", { clipIndex: clip.index, count: 1 });
    } catch (error) {
      setDownloadError(errorMessage(error, `Clip ${clip.index} could not be downloaded. Try again.`));
    } finally {
      setDownloadingFile(null);
    }
  };

  const downloadAll = async (list: StudioClip[] = clips) => {
    if (downloading || downloadingFile || !list.length) return;
    setDownloadError("");
    setDownloaded(false);
    setDownloading(true);
    try {
      for (const clip of list) {
        await saveClipFile(clip);
        await sleep(350);
      }
      setDownloaded(true);
    } catch (error) {
      setDownloadError(errorMessage(error, "One of the clips could not be downloaded. Try the download button on that clip."));
    } finally {
      setDownloading(false);
    }
  };

  const handleSignOut = async () => {
    await signOut();
    router.push("/");
    router.refresh();
  };

  const statusLabel =
    phase === "idle"
      ? "Waiting for footage"
      : phase === "uploading"
        ? "Uploading"
        : phase === "ready"
          ? "Footage ready"
          : phase === "planning"
            ? "Scanning"
            : phase === "rendering"
              ? "Rendering"
              : phase === "done"
                ? "Clips ready"
                : "Needs attention";

  const ctaLabel =
    phase === "error"
      ? "Try again"
      : phase === "done"
        ? settingsDirty
          ? "Re-cut with new settings"
          : "Cut again"
        : "Find my clips";

  const progressSteps = [
    { label: "Scan, rank and shortlist moments", active: isPlanning, done: isRendering || phase === "done" },
    { label: "Render vertical MP4 clips", active: isRendering, done: phase === "done" },
  ];

  const [step, setStep] = useState<"footage" | "clips" | "export">("footage");
  const [navOpen, setNavOpen] = useState(false);
  const [captionsOpen, setCaptionsOpen] = useState(false);
  const [ytOpen, setYtOpen] = useState(false);
  const [focusSettings, setFocusSettings] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<"best" | "short" | "long">("best");
  const [previewClip, setPreviewClip] = useState<StudioClip | null>(null);
  const [filePrefix, setFilePrefix] = useState("");
  const [prefixTouched, setPrefixTouched] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const pendingAutoRun = useRef(false);

  useEffect(() => {
    if (step !== "clips" || phase !== "ready" || !asset || !pendingAutoRun.current) return;
    pendingAutoRun.current = false;
    void runPipeline();
  }, [step, phase, asset, runPipeline]);

  useEffect(() => {
    if (phase !== "done" || clips.length === 0) return;
    setSelectedFiles(clips.map((clip) => clip.file));
    setSelectedFile((current) => (clips.some((clip) => clip.file === current) ? current : clips[0].file));
  }, [clips, phase]);

  useEffect(() => {
    if (!navOpen && !captionsOpen && !projectsOpen && previewClip === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setNavOpen(false);
      setCaptionsOpen(false);
      setProjectsOpen(false);
      setPreviewClip(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navOpen, captionsOpen, projectsOpen, previewClip]);

  const sourceBase =
    (asset?.name ?? projectName ?? "cutsroom")
      .replace(/\.[^.]+$/, "")
      .replace(/[^a-z0-9_-]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .toLowerCase()
      .slice(0, 28) || "cutsroom";
  const namingPrefix =
    (prefixTouched ? filePrefix : `${sourceBase}-clip`)
      .replace(/[^a-z0-9_-]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "cutsroom-clip";

  const sortedClips = [...clips].sort((a, b) => {
    if (sortBy === "short") return a.duration - b.duration;
    if (sortBy === "long") return b.duration - a.duration;
    return a.index - b.index;
  });
  const selectedClips = sortedClips.filter((clip) => selectedFiles.includes(clip.file));
  const previewClipActive =
    selectedClips.find((clip) => clip.file === selectedFile) ?? selectedClips[0] ?? selectedClip;
  const previewClipIndex = previewClipActive
    ? selectedClips.findIndex((clip) => clip.file === previewClipActive.file)
    : -1;
  const selectedDuration = selectedClips.reduce((sum, clip) => sum + clip.duration, 0);
  const estimateMb = (seconds: number) => Math.max(1, Math.round(seconds * 0.72));
  const totalEstimateMb = estimateMb(selectedDuration);
  const exportCaptionPresets: Array<{ id: CaptionStyle["preset"]; label: string }> = [
    { id: "minimal", label: "Clean" },
    { id: "outline", label: "Dynamic" },
    { id: "bold", label: "Bold" },
  ];
  const clipTitle = (clip: StudioClip) => {
    const line = captions.find(
      (item) => item.end > clip.start + 0.05 && item.start < clip.start + clip.duration - 0.05 && item.text.trim(),
    );
    const text = line?.text.trim();
    if (text) return text.length > 44 ? `${text.slice(0, 43).trimEnd()}…` : text;
    return `Clip ${String(clip.index).padStart(2, "0")}`;
  };
  const toggleClipFile = (file: string) => {
    setSelectedFiles((current) => {
      if (current.includes(file)) {
        if (current.length === 1) return current;
        return current.filter((item) => item !== file);
      }
      return [...current, file];
    });
  };
  const goToStep = (next: "footage" | "clips" | "export") => {
    setStep(next);
    setFocusSettings(false);
    setNavOpen(false);
  };
  const openSettings = () => {
    setStep("footage");
    setFocusSettings(true);
    setNavOpen(false);
    window.requestAnimationFrame(() => {
      document.getElementById("wz-settings")?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };
  const enterExport = () => {
    setStep("export");
    setFocusSettings(false);
    setNavOpen(false);
    if (previewClipActive) setSelectedFile(previewClipActive.file);
  };
  const saveLabelText =
    saveState === "saving" ? "Saving project…" : saveState === "saved" ? "Project saved" : "Could not save — retrying on next change";

  return (
    <div className="wz">
      <div className="wz__shell">
        {navOpen && (
          <button type="button" className="wz__scrim" aria-label="Close menu" onClick={() => setNavOpen(false)} />
        )}
        <aside className={navOpen ? "wz__side is-open" : "wz__side"} id="wz-side" aria-label="Workspace">
          <div className="wz__brand">
            <Logo />
            <button type="button" className="wz__close" onClick={() => setNavOpen(false)} aria-label="Close menu">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <nav className="wz__nav" aria-label="Studio steps">
            <button
              type="button"
              className={step === "footage" && !focusSettings && !captionsOpen ? "wz-nav is-active" : "wz-nav"}
              aria-current={step === "footage" && !focusSettings ? "page" : undefined}
              onClick={() => goToStep("footage")}
            >
              <LayoutDashboard size={18} aria-hidden="true" />
              Dashboard
              {step === "footage" && !captionsOpen && <span className="wz-nav__dot" aria-hidden="true" />}
            </button>
            <button
              type="button"
              className={step === "clips" && !captionsOpen ? "wz-nav is-active" : "wz-nav"}
              aria-current={step === "clips" ? "page" : undefined}
              onClick={() => goToStep("clips")}
            >
              <Film size={18} aria-hidden="true" />
              My clips
              {step === "clips" && !captionsOpen && <span className="wz-nav__dot" aria-hidden="true" />}
            </button>
            <button
              type="button"
              className={captionsOpen ? "wz-nav is-active" : "wz-nav"}
              onClick={() => {
                setCaptionsOpen(true);
                setNavOpen(false);
              }}
              aria-haspopup="dialog"
              aria-expanded={captionsOpen}
            >
              <Captions size={18} aria-hidden="true" />
              Captions
            </button>
            <button
              type="button"
              className={step === "export" && !captionsOpen ? "wz-nav is-active" : "wz-nav"}
              aria-current={step === "export" ? "page" : undefined}
              onClick={enterExport}
            >
              <Layers size={18} aria-hidden="true" />
              Exports
              {step === "export" && !captionsOpen && <span className="wz-nav__dot" aria-hidden="true" />}
            </button>
            <button
              type="button"
              className={step === "footage" && focusSettings && !captionsOpen ? "wz-nav is-active" : "wz-nav"}
              onClick={openSettings}
            >
              <Settings size={18} aria-hidden="true" />
              Settings
            </button>

            <span className="wz__nav-rule" aria-hidden="true" />

            <Link className="wz-nav wz-nav--quiet" href="/dashboard/publish">
              <CalendarDays size={17} aria-hidden="true" />
              Publish
              {scheduleSummary.length > 0 && <span className="wz-nav__count tabular">{scheduleSummary.length}</span>}
            </Link>
            <button
              type="button"
              className={projectsOpen ? "wz-nav wz-nav--quiet is-active" : "wz-nav wz-nav--quiet"}
              onClick={() => {
                setProjectsOpen((open) => !open);
                setNavOpen(false);
              }}
              aria-expanded={projectsOpen}
              aria-haspopup="dialog"
            >
              <FolderOpen size={17} aria-hidden="true" />
              Projects
              {projects.length > 0 && <span className="wz-nav__count tabular">{projects.length}</span>}
            </button>
          </nav>

          <div className="wz__side-spacer" />
          <div className="wz__workspace">
            <Building2 size={18} aria-hidden="true" />
            <span>
              {projectId && projectName ? projectName : "User workspace"}
              <small>{projectId ? "Saved to your account" : "Local studio session"}</small>
            </span>
          </div>
          <div className="wz__user">
            <span className="wz__avatar" aria-hidden="true">
              {userName.trim().charAt(0).toUpperCase() || "C"}
            </span>
            <span className="wz__who" title={userName}>
              <strong>{userName}</strong>
              <span>{user.email}</span>
            </span>
            <button type="button" className="wz__signout" onClick={handleSignOut} aria-label="Sign out" title="Sign out">
              <LogOut size={18} aria-hidden="true" />
            </button>
          </div>
        </aside>

        <main className="wz__main" id="studio-top">
          <div className="wz__mobilebar">
            <button
              type="button"
              className="wz__menu"
              onClick={() => setNavOpen(true)}
              aria-label="Open menu"
              aria-controls="wz-side"
              aria-expanded={navOpen}
            >
              <Menu size={22} aria-hidden="true" />
            </button>
            <Logo />
            {projectId && saveState !== "idle" && (
              <span className={saveState === "error" ? "wz-save is-error" : "wz-save"} role="status">
                {saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : "Not saved"}
              </span>
            )}
          </div>

          <div className="wz__content">
            <header className="wz-head">
              <div className="wz-head__row">
                <div>
                  <h1>
                    {step === "footage" ? "Add your footage" : step === "clips" ? "Choose your clips" : "Export your clips"}
                  </h1>
                  <p>
                    {step === "footage"
                      ? asset
                        ? "Footage loaded. Adjust the cut settings or swap the video."
                        : "Start with a video to find your best moments."
                      : step === "clips"
                        ? "We found the standout moments in your footage."
                        : "Choose a format and save your videos, ready to share."}
                  </p>
                </div>
                {projectId && saveState !== "idle" && (
                  <span
                    className={saveState === "error" ? "wz-save is-error" : "wz-save"}
                    role="status"
                    aria-live="polite"
                  >
                    {saveLabelText}
                  </span>
                )}
              </div>
            </header>

            <ol className="wz-rail" aria-label="Progress">
              <li>
                <button
                  type="button"
                  className={`wz-rail__step${step === "footage" ? " is-current" : asset ? " is-done" : ""}`}
                  aria-label="1. Add footage"
                  aria-current={step === "footage" ? "step" : undefined}
                  onClick={() => goToStep("footage")}
                >
                  <span className="wz-rail__num tabular" aria-hidden="true">
                    {asset && step !== "footage" ? <Check size={15} strokeWidth={3} /> : "1"}
                  </span>
                  <span className="wz-rail__label">Add footage</span>
                  <span className="sr-only">{asset && step !== "footage" ? " — complete" : ""}</span>
                </button>
              </li>
              <li className={`wz-rail__line${step === "export" && clips.length > 0 ? " is-done" : ""}`} aria-hidden="true" />
              <li>
                <button
                  type="button"
                  className={`wz-rail__step${step === "clips" ? " is-current" : clips.length > 0 && step === "export" ? " is-done" : ""}`}
                  aria-label="2. Choose clips"
                  aria-current={step === "clips" ? "step" : undefined}
                  onClick={() => goToStep("clips")}
                >
                  <span className="wz-rail__num tabular" aria-hidden="true">
                    {clips.length > 0 && step === "export" ? <Check size={15} strokeWidth={3} /> : "2"}
                  </span>
                  <span className="wz-rail__label">2. Choose clips</span>
                  <span className="sr-only">{clips.length > 0 && step === "export" ? " — complete" : ""}</span>
                </button>
              </li>
              <li className={`wz-rail__line${step === "export" && clips.length > 0 ? " is-done" : ""}`} aria-hidden="true" />
              <li>
                <button
                  type="button"
                  className={`wz-rail__step${step === "export" ? " is-current" : ""}`}
                  aria-label="3. Export"
                  aria-current={step === "export" ? "step" : undefined}
                  onClick={enterExport}
                  disabled={clips.length === 0 && step !== "export"}
                >
                  <span className="wz-rail__num tabular" aria-hidden="true">3</span>
                  <span className="wz-rail__label">3. Export</span>
                </button>
              </li>
            </ol>

            {notice && (
              <div className="wz-banner wz-banner--success" role="status">
                <CircleCheck size={18} aria-hidden="true" />
                <div className="wz-banner__body">
                  <p>{notice}</p>
                </div>
                <button type="button" className="wz-sheet__close" onClick={() => setNotice("")} aria-label="Dismiss notice">
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            )}

            {!emailVerified && (
              <div className="wz-banner" role="status">
                <ShieldCheck size={18} aria-hidden="true" />
                <div className="wz-banner__body">
                  <strong>Verify your email address</strong>
                  <p>
                    We sent a confirmation link to {user.email}. Verify it to secure your account and password resets.
                  </p>
                  {verifyNote && <p>{verifyNote}</p>}
                </div>
                {verifyLink ? (
                  <a className="wz-banner__action" href={verifyLink}>
                    <MailCheck size={14} aria-hidden="true" />
                    Verify now
                  </a>
                ) : (
                  <button type="button" className="wz-banner__action" onClick={() => void handleResendVerification()}>
                    <MailCheck size={14} aria-hidden="true" />
                    Resend link
                  </button>
                )}
              </div>
            )}

            <p className="sr-only" role="status" aria-live="polite">
              {phase === "uploading"
                ? uploadingLabel
                : phase === "planning" || phase === "rendering"
                  ? `${progressMsg}. ${Math.round(progress * 100)} percent.`
                  : phase === "done"
                    ? `${clips.length} ${clips.length === 1 ? "clip" : "clips"} ready to choose and export.`
                    : phase === "error"
                      ? `The cut did not finish. ${pipelineError}`
                      : phase === "ready" && asset
                        ? `${asset.name} is ready.`
                        : ""}
            </p>

            {step === "footage" && (
              <>
                {!asset && sourceError && (
                  <div className="wz-banner wz-banner--error" role="alert">
                    <AlertCircle size={18} aria-hidden="true" />
                    <div className="wz-banner__body">
                      <p>{sourceError}</p>
                    </div>
                    {lastFile && (
                      <button
                        type="button"
                        className="wz-banner__action"
                        onClick={() => void handleFile(lastFile)}
                        disabled={busy}
                      >
                        <RefreshCw size={14} aria-hidden="true" />
                        Try again
                      </button>
                    )}
                  </div>
                )}
                {!asset ? (
                  <>
                    <div className="wz-footage">
                      <section className="wz-card wz-upload" aria-labelledby="wz-upload-title">
                        <h2 className="wz-card__title" id="wz-upload-title">
                          Upload your video file
                        </h2>
                        <input
                          ref={fileInputRef}
                          id="wz-file"
                          className="sr-only"
                          type="file"
                          accept="video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-m4v,.mp4,.mov,.webm,.mkv,.m4v"
                          onChange={handleFileInput}
                          tabIndex={-1}
                        />
                        <div
                          className={isDragging ? "wz-drop is-drag" : "wz-drop"}
                          onDragEnter={(event) => {
                            event.preventDefault();
                            setIsDragging(true);
                          }}
                          onDragOver={(event) => event.preventDefault()}
                          onDragLeave={() => setIsDragging(false)}
                          onDrop={handleDrop}
                        >
                          {phase === "uploading" ? (
                            <>
                              <span className="wz-drop__icon" aria-hidden="true">
                                <LoaderCircle size={26} className="wz-spin" />
                              </span>
                              <p className="wz-drop__title">Uploading your footage</p>
                              <p className="wz-drop__meta">
                                {uploadingLabel || "Reading the file and preparing a thumbnail."}
                              </p>
                              <div className="wz-drop__busy">
                                <div className="wz-bar is-indeterminate" role="progressbar" aria-label="Upload in progress">
                                  <span />
                                </div>
                              </div>
                            </>
                          ) : (
                            <>
                              <span className="wz-drop__icon" aria-hidden="true">
                                <FileVideo size={26} />
                              </span>
                              <h3 className="wz-drop__title">Upload your video</h3>
                              <p className="wz-drop__meta">MP4, MOV or WebM · up to 4 GB</p>
                              <div className="wz-drop__actions">
                                <button
                                  type="button"
                                  className="wz-btn wz-btn--primary"
                                  onClick={() => fileInputRef.current?.click()}
                                  disabled={busy}
                                >
                                  Choose a video
                                </button>
                                <button
                                  type="button"
                                  className="wz-btn wz-btn--ghost"
                                  onClick={() => setYtOpen((open) => !open)}
                                  aria-expanded={ytOpen}
                                  aria-controls="wz-yt-form"
                                >
                                  Import from YouTube
                                </button>
                              </div>
                              <p className="wz-drop__or">
                                Or{" "}
                                <button
                                  type="button"
                                  className="wz-btn wz-btn--link wz-btn--sm"
                                  onClick={() => void loadSample()}
                                  disabled={busy}
                                >
                                  try sample footage
                                </button>
                              </p>
                              <p className="wz-drop__privacy">
                                <Lock size={14} aria-hidden="true" />
                                Your original video stays private.
                              </p>
                            </>
                          )}
                        </div>

                        {ytOpen && (
                          <form
                            className="wz-yt"
                            id="wz-yt-form"
                            onSubmit={(event) => void importFromYouTube(event)}
                            aria-labelledby="wz-yt-title"
                          >
                            <p className="wz-subhead" id="wz-yt-title">
                              Import from YouTube
                            </p>
                            <p className="wz-panel__sub">
                              Bring in a video from your own channel. Cutsroom checks the channel name before
                              downloading.
                            </p>
                            <div className="wz-yt__grid">
                              <label className="wz-field">
                                <span>YouTube link</span>
                                <input
                                  className="wz-input"
                                  type="url"
                                  value={ytUrl}
                                  onChange={(event) => setYtUrl(event.target.value)}
                                  placeholder="https://www.youtube.com/watch?v=…"
                                  disabled={ytBusy || busy}
                                  required
                                />
                              </label>
                              <label className="wz-field">
                                <span>Channel name that published it</span>
                                <input
                                  className="wz-input"
                                  type="text"
                                  value={ytChannel}
                                  onChange={(event) => setYtChannel(event.target.value)}
                                  placeholder="Exact channel name"
                                  disabled={ytBusy || busy}
                                  required
                                />
                              </label>
                            </div>
                            <label className="wz-check">
                              <input
                                type="checkbox"
                                checked={ytOwn}
                                onChange={(event) => setYtOwn(event.target.checked)}
                                disabled={ytBusy || busy}
                              />
                              <span>This video is mine, or I have the owner&apos;s permission to reuse it.</span>
                            </label>
                            <label className="wz-check">
                              <input
                                type="checkbox"
                                checked={ytPermit}
                                onChange={(event) => setYtPermit(event.target.checked)}
                                disabled={ytBusy || busy}
                              />
                              <span>I am allowed to edit and repost this video.</span>
                            </label>
                            {ytError && (
                              <div className="wz-banner wz-banner--error wz-banner--tight" role="alert">
                                <AlertCircle size={18} aria-hidden="true" />
                                <div className="wz-banner__body">
                                  <p>{ytError}</p>
                                </div>
                              </div>
                            )}
                            <div className="wz-yt__actions">
                              <button
                                type="submit"
                                className="wz-btn wz-btn--primary wz-btn--sm"
                                disabled={ytBusy || busy}
                              >
                                {ytBusy ? (
                                  <>
                                    <LoaderCircle size={15} className="wz-spin" aria-hidden="true" />
                                    Checking ownership…
                                  </>
                                ) : (
                                  <>
                                    <ShieldCheck size={15} aria-hidden="true" />
                                    Verify &amp; import
                                  </>
                                )}
                              </button>
                              <button
                                type="button"
                                className="wz-btn wz-btn--secondary wz-btn--sm"
                                onClick={() => setYtOpen(false)}
                                disabled={ytBusy}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        )}
                      </section>

                      <aside className="wz-card wz-help" aria-labelledby="wz-help-title">
                        <Film size={22} className="wz-help__icon" aria-hidden="true" />
                        <h2 className="wz-card__title" id="wz-help-title">
                          Need a hand?
                        </h2>
                        <p className="wz-help__sub">Press play to run the sample reel through all three steps.</p>
                        <button
                          type="button"
                          className="wz-help__art"
                          onClick={() => void loadSample()}
                          disabled={busy}
                          aria-label="Try the sample reel and see how Cutsroom works"
                        >
                          <svg viewBox="0 0 240 150" aria-hidden="true">
                            <rect x="16" y="18" width="208" height="114" rx="10" fill="#ffffff" stroke="#dcd7ce" />
                            <circle cx="30" cy="33" r="3" fill="#ee5236" />
                            <circle cx="40" cy="33" r="3" fill="#f0b153" />
                            <circle cx="50" cy="33" r="3" fill="#8fbf9a" />
                            <rect x="28" y="48" width="92" height="10" rx="5" fill="#e9e5dd" />
                            <rect x="28" y="66" width="72" height="8" rx="4" fill="#efece6" />
                            <rect x="28" y="90" width="58" height="20" rx="6" fill="#ee5236" />
                            <rect x="138" y="48" width="72" height="70" rx="8" fill="#f6f4f0" />
                            <rect x="148" y="58" width="52" height="7" rx="3" fill="#e2ded6" />
                            <rect x="148" y="72" width="34" height="7" rx="3" fill="#e2ded6" />
                            <rect x="148" y="92" width="28" height="16" rx="5" fill="#cfe6d8" />
                          </svg>
                          <span className="wz-help__play" aria-hidden="true">
                            <Play size={16} fill="currentColor" />
                          </span>
                        </button>
                      </aside>
                    </div>

                    <p className="wz-note">
                      <Info size={15} aria-hidden="true" />
                      Supported formats include MP4, MOV and WebM, up to 4 GB and 2 hours long.
                    </p>
                  </>
                ) : (
                  <div className="wz-settings-flow" id="wz-settings">
                    <div className="wz-card wz-filebar">
                      <span className="wz-filebar__thumb">
                        {asset.thumbUrl ? (
                          <img src={asset.thumbUrl} alt="" width={104} height={68} />
                        ) : (
                          <FileVideo size={22} aria-hidden="true" />
                        )}
                      </span>
                      <div className="wz-filebar__meta">
                        <p className="wz-filebar__name" title={asset.name}>
                          {asset.name}
                        </p>
                        <p className="wz-filebar__sub">
                          {formatDuration(asset.duration)} · {asset.width}×{asset.height} · {formatBytes(asset.size)}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="wz-btn wz-btn--secondary wz-btn--sm"
                        onClick={resetSource}
                        disabled={busy}
                      >
                        Change video
                      </button>
                    </div>

                    {sourceError && (
                      <div className="wz-banner wz-banner--error" role="alert">
                        <AlertCircle size={18} aria-hidden="true" />
                        <div className="wz-banner__body">
                          <p>{sourceError}</p>
                        </div>
                      </div>
                    )}

                    <section className="wz-card wz-panel" aria-labelledby="wz-cut-title">
                      <div className="wz-card__head">
                        <div>
                          <h2 className="wz-card__title" id="wz-cut-title">
                            Clip settings
                          </h2>
                          <p className="wz-panel__sub">How Cutsroom cuts your footage into vertical clips.</p>
                        </div>
                        <span className="wz-pill">
                          {count} {count === 1 ? "clip" : "clips"} · {windowLength}s each
                        </span>
                      </div>

                      <div className="wz-settings">
                        <div className="wz-setting">
                          <div className="wz-setting__row">
                            <span className="wz-label" id="wz-length-label">
                              Clip length
                            </span>
                            <span className="wz-setting__hint tabular">{windowLength}s</span>
                          </div>
                          <div className="wz-seg wz-seg--fill" role="group" aria-labelledby="wz-length-label">
                            {LENGTHS.map((length) => {
                              const tooLong = Boolean(asset && asset.duration < length);
                              return (
                                <button
                                  key={length}
                                  type="button"
                                  className={windowLength === length ? "wz-seg__btn is-active tabular" : "wz-seg__btn tabular"}
                                  aria-pressed={windowLength === length}
                                  disabled={busy || tooLong}
                                  title={
                                    tooLong ? `This video is only ${formatDuration(asset?.duration ?? 0)} long` : undefined
                                  }
                                  onClick={() => setWindowLength(length)}
                                >
                                  {length}s
                                </button>
                              );
                            })}
                          </div>
                          <p className="wz-setting__hint">How long each finished clip should run.</p>
                        </div>

                        <div className="wz-setting">
                          <div className="wz-setting__row">
                            <span className="wz-label" id="wz-count-label">
                              Clips to find
                            </span>
                            <span className="wz-setting__hint tabular" aria-live="polite">
                              {count} of 5
                            </span>
                          </div>
                          <div className="wz-counter" role="group" aria-labelledby="wz-count-label">
                            <button
                              type="button"
                              className="wz-counter__btn"
                              onClick={() => {
                                setCount((value) => Math.max(1, value - 1));
                                setDownloaded(false);
                              }}
                              disabled={busy || count <= 1}
                              aria-label="One fewer clip"
                            >
                              <Minus size={16} aria-hidden="true" />
                            </button>
                            <div className="wz-counter__track" aria-hidden="true">
                              {[1, 2, 3, 4, 5].map((slot) => (
                                <span key={slot} className={slot <= count ? "is-on" : ""} />
                              ))}
                            </div>
                            <button
                              type="button"
                              className="wz-counter__btn"
                              onClick={() => {
                                setCount((value) => Math.min(5, value + 1));
                                setDownloaded(false);
                              }}
                              disabled={busy || count >= 5}
                              aria-label="One more clip"
                            >
                              <Plus size={16} aria-hidden="true" />
                            </button>
                          </div>
                          <p className="wz-setting__hint">From 1 to 5, ranked by signal strength.</p>
                        </div>

                        <div className="wz-setting">
                          <span className="wz-label" id="wz-framing-label">
                            Framing
                          </span>
                          <div className="wz-choice-row" role="group" aria-labelledby="wz-framing-label">
                            <button
                              type="button"
                              className={reframe === "blur" ? "wz-choice is-active" : "wz-choice"}
                              aria-pressed={reframe === "blur"}
                              disabled={busy}
                              onClick={() => {
                                setReframe("blur");
                                setDownloaded(false);
                              }}
                            >
                              <Layers size={18} aria-hidden="true" />
                              <span>
                                <strong>Blur fill</strong>
                                <em>Whole frame stays visible</em>
                              </span>
                            </button>
                            <button
                              type="button"
                              className={reframe === "crop" ? "wz-choice is-active" : "wz-choice"}
                              aria-pressed={reframe === "crop"}
                              disabled={busy}
                              onClick={() => {
                                setReframe("crop");
                                setDownloaded(false);
                              }}
                            >
                              <Smartphone size={18} aria-hidden="true" />
                              <span>
                                <strong>Centre crop</strong>
                                <em>Fills the frame edge to edge</em>
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>

                      {settingsDirty && (
                        <p className="wz-captions-note" role="status">
                          Settings changed. Re-cut to apply them to your next set of clips.
                        </p>
                      )}
                      {pipelineError && phase === "error" && (
                        <div className="wz-banner wz-banner--error wz-banner--tight" role="alert">
                          <AlertCircle size={18} aria-hidden="true" />
                          <div className="wz-banner__body">
                            <p>{pipelineError}</p>
                          </div>
                        </div>
                      )}

                      <div className="wz-panel__actions">
                        <button
                          type="button"
                          className="wz-btn wz-btn--primary wz-btn--lg"
                          onClick={() => {
                            goToStep("clips");
                            if (phase === "ready") {
                              pendingAutoRun.current = true;
                            } else if (phase !== "done" || settingsDirty) {
                              void runPipeline();
                            }
                          }}
                          disabled={busy}
                        >
                          {phase === "done" && !settingsDirty ? (
                            <>
                              <Film size={18} aria-hidden="true" />
                              Open my clips
                            </>
                          ) : (
                            <>
                              <Scissors size={18} aria-hidden="true" />
                              {ctaLabel}
                            </>
                          )}
                        </button>
                        <p className="wz-setting__hint">
                          Renders as H.264 MP4 · 1080 × 1920 · 30 fps. Keep this tab open while clips render.
                        </p>
                      </div>
                    </section>
                  </div>
                )}
              </>
            )}

            {step === "clips" && (
              <>
                {!asset ? (
                  <section className="wz-card" aria-labelledby="wz-clips-empty-title">
                    <div className="wz-status">
                      <span className="wz-status__icon" aria-hidden="true">
                        <Film size={24} />
                      </span>
                      <h2 id="wz-clips-empty-title">No footage yet</h2>
                      <p>Add a video first and Cutsroom will scan it for the moments worth posting.</p>
                      <div className="wz-status__actions">
                        <button type="button" className="wz-btn wz-btn--primary" onClick={() => goToStep("footage")}>
                          Add footage
                        </button>
                      </div>
                    </div>
                  </section>
                ) : (
                  <>
                    <div className="wz-card wz-filebar">
                      <span className="wz-filebar__thumb">
                        {asset.thumbUrl ? (
                          <img src={asset.thumbUrl} alt="" width={104} height={68} />
                        ) : (
                          <FileVideo size={22} aria-hidden="true" />
                        )}
                      </span>
                      <div className="wz-filebar__meta">
                        <p className="wz-filebar__name" title={asset.name}>
                          {asset.name}
                        </p>
                        <p className="wz-filebar__sub">
                          {formatDuration(asset.duration)} source
                          {clips.length > 0 ? ` · ${count} ${count === 1 ? "clip" : "clips"} at ${windowLength}s` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="wz-btn wz-btn--secondary wz-btn--sm"
                        onClick={resetSource}
                        disabled={busy}
                      >
                        Change video
                      </button>
                    </div>

                    <div className="wz-moments">
                      <h2>
                        {phase === "done" && clips.length > 0
                          ? `${clips.length} ${clips.length === 1 ? "moment" : "moments"} found`
                          : phase === "error"
                            ? "The cut did not finish"
                            : isRendering
                              ? "Cutting your vertical clips…"
                              : "Finding the standout moments…"}
                      </h2>
                      {phase === "done" && clips.length > 1 && (
                        <span className="wz-sort">
                          <select
                            aria-label="Sort moments"
                            value={sortBy}
                            onChange={(event) => setSortBy(event.target.value as "best" | "short" | "long")}
                          >
                            <option value="best">Sort: Best moments</option>
                            <option value="short">Sort: Shortest first</option>
                            <option value="long">Sort: Longest first</option>
                          </select>
                          <ChevronDown size={16} aria-hidden="true" />
                        </span>
                      )}
                    </div>

                    {approveError && (
                      <div className="wz-banner wz-banner--error" role="alert">
                        <AlertCircle size={18} aria-hidden="true" />
                        <div className="wz-banner__body">
                          <p>{approveError}</p>
                        </div>
                      </div>
                    )}

                    {phase === "error" ? (
                      <section className="wz-card">
                        <div className="wz-status wz-status--error" role="alert">
                          <span className="wz-status__icon" aria-hidden="true">
                            <AlertCircle size={26} />
                          </span>
                          <h3 className="sr-only">The cut did not finish</h3>
                          <p>
                            {pipelineError ||
                              "Something interrupted the render. Your footage is still loaded, so you can try again."}
                          </p>
                          <div className="wz-status__actions">
                            <button type="button" className="wz-btn wz-btn--primary" onClick={() => void runPipeline()}>
                              <RefreshCw size={17} aria-hidden="true" />
                              Try again
                            </button>
                            <button type="button" className="wz-btn wz-btn--secondary" onClick={resetSource}>
                              Use different footage
                            </button>
                          </div>
                        </div>
                      </section>
                    ) : phase === "done" && clips.length > 0 ? (
                      <>
                        <ul className="wz-clips" aria-label="Found moments">
                          {sortedClips.map((clip, position) => {
                            const isSelected = selectedFiles.includes(clip.file);
                            const approved = library.find((item) => item.file === clip.file);
                            const title = clipTitle(clip);
                            const lastSelected = isSelected && selectedFiles.length === 1;
                            return (
                              <li
                                key={clip.file}
                                className={isSelected ? "wz-clip is-selected" : "wz-clip"}
                                style={{ animationDelay: `${position * 60}ms` }}
                              >
                                <div className="wz-clip__top">
                                  <span className="wz-clip__range">{clipRange(clip)}</span>
                                  <span className="wz-clip__dur">{formatTime(clip.duration)}</span>
                                </div>
                                <div className="wz-clip__thumb">
                                  {asset.thumbUrl && (
                                    <img src={asset.thumbUrl} alt="" width={320} height={200} loading="lazy" />
                                  )}
                                  <button
                                    type="button"
                                    className="wz-clip__play"
                                    onClick={() => setPreviewClip(clip)}
                                    aria-label={`Preview ${title}, ${clipRange(clip)}`}
                                  >
                                    <Play size={20} fill="currentColor" aria-hidden="true" />
                                  </button>
                                </div>
                                <h3 className="wz-clip__title" title={title}>
                                  {title}
                                </h3>
                                <p className="wz-clip__meta">
                                  {clip.score > 0 ? `${scorePercent(clip.score)}% signal · ` : ""}Vertical · 9:16 · 1080p
                                </p>
                                <div className="wz-clip__foot">
                                  <button
                                    type="button"
                                    className={isSelected ? "wz-pick is-on" : "wz-pick"}
                                    aria-pressed={isSelected}
                                    onClick={() => toggleClipFile(clip.file)}
                                    title={
                                      lastSelected ? "At least one clip stays selected for export" : undefined
                                    }
                                  >
                                    <span className="wz-pick__ring" aria-hidden="true">
                                      <Check size={13} strokeWidth={3} />
                                    </span>
                                    {isSelected ? "Selected" : "Select clip"}
                                  </button>
                                  {approved ? (
                                    <Link
                                      href={`/dashboard/publish?clip=${approved.id}`}
                                      className="wz-clip__icon"
                                      aria-label={`Open ${title} in Publish`}
                                      title="Open in Publish"
                                    >
                                      <CalendarDays size={17} aria-hidden="true" />
                                    </Link>
                                  ) : (
                                    <button
                                      type="button"
                                      className="wz-clip__icon"
                                      onClick={() => void approveClip(clip)}
                                      disabled={approvingClip !== null}
                                      aria-label={`Approve ${title} and add it to the clip library`}
                                      title="Approve & schedule"
                                    >
                                      {approvingClip === clip.index ? (
                                        <LoaderCircle size={17} className="wz-spin" aria-hidden="true" />
                                      ) : (
                                        <ShieldCheck size={17} aria-hidden="true" />
                                      )}
                                    </button>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ul>

                        <div className="wz-footbar wz-footbar--inline">
                          <button
                            type="button"
                            className="wz-btn wz-btn--secondary"
                            onClick={() => goToStep("footage")}
                          >
                            Back to footage
                          </button>
                          <div className="wz-footbar__right">
                            <span className="wz-footbar__hint">
                              {selectedClips.length === 1
                                ? "1 clip selected · fine-tune clips anytime."
                                : `${selectedClips.length} of ${clips.length} clips selected · fine-tune clips anytime.`}
                            </span>
                            <button
                              type="button"
                              className="wz-btn wz-btn--primary wz-btn--lg"
                              onClick={enterExport}
                              disabled={selectedClips.length === 0}
                            >
                              Continue to export
                              <ArrowRight size={18} aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <section className="wz-card" aria-live="polite">
                          <div className="wz-status">
                            <span className="wz-status__icon" aria-hidden="true">
                              <LoaderCircle size={24} className="wz-spin" />
                            </span>
                            <h3>{isPlanning || phase === "ready" ? "Reading the footage…" : "Cutting your vertical clips…"}</h3>
                            <p>{progressMsg || "Working on it"}</p>
                            <div
                              className="wz-bar"
                              role="progressbar"
                              aria-label="Clip generation progress"
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-valuenow={Math.round(progress * 100)}
                            >
                              <span style={{ width: `${Math.max(6, Math.round(progress * 100))}%` }} />
                            </div>
                          </div>
                        </section>
                        <div className="wz-clips wz-clips--skeleton" aria-hidden="true">
                          {Array.from({ length: count }, (_, index) => (
                            <div key={index} className="wz-skel">
                              <div className="wz-skel__block" style={{ height: 18, width: "55%", marginBottom: 12 }} />
                              <div className="wz-skel__block" style={{ aspectRatio: "16 / 10" }} />
                              <div className="wz-skel__block" style={{ height: 16, width: "70%", marginTop: 14 }} />
                              <div
                                className="wz-skel__block"
                                style={{ height: 34, width: 112, borderRadius: 999, marginTop: 12 }}
                              />
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </>
                )}
              </>
            )}

            {step === "export" && (
              <>
                {clips.length === 0 ? (
                  <section className="wz-card" aria-labelledby="wz-export-empty-title">
                    <div className="wz-status">
                      <span className="wz-status__icon" aria-hidden="true">
                        <Layers size={24} />
                      </span>
                      <h2 id="wz-export-empty-title">Nothing to export yet</h2>
                      <p>Choose at least one clip and it will appear here, ready to save.</p>
                      <div className="wz-status__actions">
                        <button
                          type="button"
                          className="wz-btn wz-btn--primary"
                          onClick={() => goToStep(asset ? "clips" : "footage")}
                        >
                          {asset ? "Choose clips" : "Add footage"}
                        </button>
                      </div>
                    </div>
                  </section>
                ) : (
                  <>
                    <div className="wz-export">
                      <section className="wz-card wz-export__settings" aria-labelledby="wz-export-settings-title">
                        <h2 className="wz-card__title" id="wz-export-settings-title">
                          Export settings
                        </h2>

                        <div className="wz-group">
                          <p className="wz-subhead" id="wz-format-label">
                            Video format
                          </p>
                          <div className="wz-format" role="group" aria-labelledby="wz-format-label">
                            <button type="button" className="wz-format__opt is-active" aria-pressed="true">
                              <Smartphone size={20} aria-hidden="true" />
                              <span>
                                <strong>Vertical</strong>
                                <em>9:16</em>
                              </span>
                            </button>
                            <button
                              type="button"
                              className="wz-format__opt"
                              disabled
                              aria-disabled="true"
                              title="Square clips are coming soon — Cutsroom renders vertical 9:16 today."
                            >
                              <Square size={18} aria-hidden="true" />
                              <span>
                                <strong>Square</strong>
                                <em>1:1</em>
                              </span>
                              <span className="wz-format__soon">Soon</span>
                            </button>
                            <button
                              type="button"
                              className="wz-format__opt"
                              disabled
                              aria-disabled="true"
                              title="Landscape clips are coming soon — Cutsroom renders vertical 9:16 today."
                            >
                              <Monitor size={20} aria-hidden="true" />
                              <span>
                                <strong>Landscape</strong>
                                <em>16:9</em>
                              </span>
                              <span className="wz-format__soon">Soon</span>
                            </button>
                          </div>
                        </div>

                        <div className="wz-group">
                          <p className="wz-subhead">Quality</p>
                          <div className="wz-quality" role="group" aria-label="Quality: 1080p Full HD, recommended">
                            <span>1080p (Full HD, recommended)</span>
                            <small>Resolution</small>
                          </div>
                        </div>

                        <div className="wz-group">
                          <p className="wz-subhead">Subtitles &amp; Captions</p>
                          <div className="wz-caption-row">
                            <label className={captions.length === 0 ? "wz-switch is-disabled" : "wz-switch"}>
                              <input
                                type="checkbox"
                                checked={captionsEnabled}
                                onChange={(event) => setCaptionsEnabled(event.target.checked)}
                                disabled={captions.length === 0 || busy}
                              />
                              <span className="wz-switch__track" aria-hidden="true" />
                              Add captions
                            </label>
                            <div className="wz-seg" role="group" aria-label="Caption style">
                              {exportCaptionPresets.map((preset) => (
                                <button
                                  key={preset.id}
                                  type="button"
                                  className={captionStyle.preset === preset.id ? "wz-seg__btn is-active" : "wz-seg__btn"}
                                  aria-pressed={captionStyle.preset === preset.id}
                                  disabled={captions.length === 0 || !captionsEnabled}
                                  onClick={() => setCaptionStyle((style) => ({ ...style, preset: preset.id }))}
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <p className="wz-captions-note">
                            {captions.length > 0 ? (
                              <>
                                {captions.length} caption {captions.length === 1 ? "line" : "lines"} ready
                                {captionsEnabled ? " · burned into clips on the next cut" : " · turned off"}.
                                <button
                                  type="button"
                                  className="wz-btn wz-btn--link wz-btn--sm"
                                  onClick={() => setCaptionsOpen(true)}
                                >
                                  Edit captions
                                </button>
                              </>
                            ) : transcribing ? (
                              <>
                                <LoaderCircle size={14} className="wz-spin" aria-hidden="true" />
                                {transcribeMsg || "Transcribing…"}
                              </>
                            ) : (
                              <>
                                No captions yet.
                                <button
                                  type="button"
                                  className="wz-btn wz-btn--link wz-btn--sm"
                                  onClick={() => void generateCaptions()}
                                  disabled={!asset || busy}
                                >
                                  <Sparkles size={14} aria-hidden="true" />
                                  Generate with Whisper
                                </button>
                              </>
                            )}
                          </p>
                          {captionError && (
                            <div className="wz-banner wz-banner--error wz-banner--tight" role="alert">
                              <AlertCircle size={18} aria-hidden="true" />
                              <div className="wz-banner__body">
                                <p>{captionError}</p>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="wz-group">
                          <label className="wz-subhead" htmlFor="wz-prefix">
                            File naming
                          </label>
                          <div className="wz-name">
                            <span className="wz-name__field">
                              <input
                                id="wz-prefix"
                                ref={nameInputRef}
                                value={prefixTouched ? filePrefix : `${sourceBase}-clip`}
                                onChange={(event) => {
                                  setPrefixTouched(true);
                                  setFilePrefix(event.target.value);
                                }}
                                maxLength={48}
                                placeholder="clip-prefix"
                                spellCheck={false}
                              />
                              <span className="wz-name__ext">-01.mp4</span>
                            </span>
                            <button
                              type="button"
                              className="wz-btn wz-btn--secondary"
                              onClick={() => {
                                setPrefixTouched(true);
                                setFilePrefix(`${sourceBase}-clip`);
                                nameInputRef.current?.focus();
                                nameInputRef.current?.select();
                              }}
                            >
                              Custom prefix…
                            </button>
                          </div>
                          <p className="wz-captions-note">
                            Saved as {namingPrefix}-01.mp4, {namingPrefix}-02.mp4, and so on.
                          </p>
                        </div>
                      </section>

                      <section className="wz-card wz-preview" aria-labelledby="wz-preview-title">
                        <div className="wz-card__head">
                          <h2 className="wz-card__title" id="wz-preview-title">
                            Clip preview
                          </h2>
                          <span className="wz-pill">
                            {previewClipActive
                              ? `Clip ${Math.max(1, previewClipIndex + 1)} of ${selectedClips.length}`
                              : "No clip selected"}
                          </span>
                        </div>
                        {previewClipActive ? (
                          <>
                            <div className="wz-preview__stage">
                              <div className="wz-phone">
                                <video
                                  key={previewClipActive.url}
                                  src={previewClipActive.url}
                                  poster={asset?.thumbUrl}
                                  controls
                                  playsInline
                                  preload="none"
                                  aria-label={`Preview of ${clipTitle(previewClipActive)}, ${clipRange(previewClipActive)}`}
                                />
                                <span className="wz-phone__badge">9:16 · 1080p</span>
                              </div>
                            </div>
                            <div className="wz-preview__meta">
                              <strong>{clipTitle(previewClipActive)}</strong>
                              <span>
                                {clipRange(previewClipActive)} · {formatTime(previewClipActive.duration)}
                              </span>
                            </div>
                          </>
                        ) : (
                          <div className="wz-status">
                            <p>No clip selected. Go back to Choose clips and pick at least one.</p>
                          </div>
                        )}
                      </section>
                    </div>

                    <section className="wz-card wz-ready" aria-labelledby="wz-ready-title">
                      <div className="wz-ready__head">
                        <h2 className="wz-card__title" id="wz-ready-title">
                          Ready to export ({selectedClips.length} {selectedClips.length === 1 ? "clip" : "clips"} selected)
                        </h2>
                        {selectedClips.length > 0 && (
                          <span className="wz-pill">
                            {selectedClips.length} {selectedClips.length === 1 ? "clip" : "clips"} ·{" "}
                            {formatDuration(selectedDuration)} · ~{totalEstimateMb} MB
                          </span>
                        )}
                      </div>
                      {selectedClips.length > 0 ? (
                        <ul className="wz-ready__rows">
                          {selectedClips.map((clip) => {
                            const active = previewClipActive?.file === clip.file;
                            return (
                              <li key={clip.file}>
                                <button
                                  type="button"
                                  className={active ? "wz-ready__row is-active" : "wz-ready__row"}
                                  onClick={() => setSelectedFile(clip.file)}
                                  aria-pressed={active}
                                  aria-label={`Preview ${clipTitle(clip)} in the clip preview`}
                                >
                                  <Film size={18} aria-hidden="true" />
                                  <span className="wz-ready__name">{clipTitle(clip)}</span>
                                  <span className="wz-ready__cell">{formatTime(clip.duration)}</span>
                                  <span className="wz-ready__cell wz-ready__cell--fmt">9:16 · 1080p</span>
                                  <span className="wz-ready__cell">~{estimateMb(clip.duration)} MB</span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : (
                        <p className="wz-ready__empty">No clips selected. Go back to Choose clips and pick at least one.</p>
                      )}
                    </section>

                    {downloadError && (
                      <div className="wz-banner wz-banner--error wz-banner--space" role="alert">
                        <AlertCircle size={18} aria-hidden="true" />
                        <div className="wz-banner__body">
                          <p>{downloadError}</p>
                        </div>
                        <button
                          type="button"
                          className="wz-banner__action"
                          onClick={() => void downloadAll(selectedClips)}
                          disabled={downloading}
                        >
                          <RefreshCw size={14} aria-hidden="true" />
                          Retry export
                        </button>
                      </div>
                    )}
                    {downloaded && (
                      <div className="wz-banner wz-banner--success wz-banner--space" role="status">
                        <CircleCheck size={18} aria-hidden="true" />
                        <div className="wz-banner__body">
                          <strong>Downloads started.</strong>
                          <p>Check your downloads folder. If your browser blocked a file, use download on that clip.</p>
                        </div>
                      </div>
                    )}

                    {(exportJobs.length > 0 || quota) && (
                      <section className="wz-card wz-queue" aria-labelledby="wz-queue-title">
                        <div className="wz-card__head">
                          <h2 className="wz-card__title" id="wz-queue-title">
                            Export queue &amp; usage
                          </h2>
                          {quota && (
                            <span className="wz-pill">
                              {quota.remainingExports} of {quota.limitExports} exports left today
                            </span>
                          )}
                        </div>
                        {exportJobs.length > 0 ? (
                          <ul className="wz-queue__list">
                            {exportJobs.slice(0, 6).map((job) => (
                              <li key={job.id} className="wz-queue__row">
                                <span className="wz-ready__name">
                                  Clip {job.clipIndex} · {formatTime(job.start)}–{formatTime(job.start + job.duration)}
                                </span>
                                {job.status === "done" && job.url ? (
                                  <a href={job.url} download>
                                    <Download size={15} aria-hidden="true" />
                                    Download
                                  </a>
                                ) : job.status === "error" ? (
                                  <span className="wz-queue__err" role="alert">
                                    {job.error || job.message}
                                  </span>
                                ) : (
                                  <span className="wz-queue__status">
                                    <LoaderCircle size={14} className="wz-spin" aria-hidden="true" />
                                    {job.message || job.status} · {Math.round(job.progress * 100)}%
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="wz-panel__sub">
                            Exports you run appear here with their progress and download links.
                          </p>
                        )}
                      </section>
                    )}

                    <div className="wz-footbar wz-footbar--inline">
                      <div className="wz-footbar__group">
                        <button
                          type="button"
                          className="wz-btn wz-btn--primary wz-btn--lg"
                          onClick={() => void downloadAll(selectedClips)}
                          disabled={downloading || downloadingFile !== null || selectedClips.length === 0}
                        >
                          {downloading ? (
                            <>
                              <LoaderCircle size={18} className="wz-spin" aria-hidden="true" />
                              Preparing downloads…
                            </>
                          ) : (
                            <>
                              <Download size={18} aria-hidden="true" />
                              Export {selectedClips.length} {selectedClips.length === 1 ? "clip" : "clips"}
                            </>
                          )}
                        </button>
                        <button type="button" className="wz-btn wz-btn--secondary" onClick={() => goToStep("clips")}>
                          Back to clips
                        </button>
                      </div>
                      <span className="wz-footbar__hint">You can find your videos in Exports.</span>
                    </div>
                  </>
                )}
              </>
            )}

            {captionsOpen && (
              <div className="wz-sheet" role="dialog" aria-modal="true" aria-labelledby="wz-captions-title">
                <button
                  type="button"
                  className="wz-sheet__scrim"
                  aria-label="Close captions"
                  onClick={() => setCaptionsOpen(false)}
                />
                <div className="wz-sheet__panel">
                  <div className="wz-sheet__head">
                    <h2 id="wz-captions-title">Captions</h2>
                    <button
                      type="button"
                      className="wz-sheet__close"
                      onClick={() => setCaptionsOpen(false)}
                      aria-label="Close captions"
                    >
                      <X size={20} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="wz-sheet__body">
                    {!asset ? (
                      <div className="wz-status">
                        <span className="wz-status__icon" aria-hidden="true">
                          <Captions size={24} />
                        </span>
                        <h3>No footage yet</h3>
                        <p>
                          Add footage first. Cutsroom can then transcribe the speech with Whisper and burn the captions
                          into your vertical clips.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="wz-sheet__section">
                          <label className="wz-switch">
                            <input
                              type="checkbox"
                              checked={captionsEnabled}
                              onChange={(event) => setCaptionsEnabled(event.target.checked)}
                            />
                            <span className="wz-switch__track" aria-hidden="true" />
                            Burn captions into clips
                          </label>
                          <div className="wz-sheet__actions">
                            <button
                              type="button"
                              className="wz-btn wz-btn--primary wz-btn--sm"
                              onClick={() => void generateCaptions()}
                              disabled={transcribing || busy}
                            >
                              {transcribing ? (
                                <>
                                  <LoaderCircle size={15} className="wz-spin" aria-hidden="true" />
                                  {transcribeMsg || "Transcribing…"}
                                </>
                              ) : (
                                <>
                                  <Sparkles size={15} aria-hidden="true" />
                                  {captions.length ? "Re-transcribe with Whisper" : "Generate captions with Whisper"}
                                </>
                              )}
                            </button>
                            {captions.length > 0 && (
                              <button
                                type="button"
                                className="wz-btn wz-btn--secondary wz-btn--sm"
                                onClick={() => setCaptions([])}
                                disabled={transcribing || busy}
                              >
                                <Trash2 size={15} aria-hidden="true" />
                                Clear captions
                              </button>
                            )}
                          </div>
                          {captionError && (
                            <div className="wz-banner wz-banner--error wz-banner--tight" role="alert">
                              <AlertCircle size={18} aria-hidden="true" />
                              <div className="wz-banner__body">
                                <p>{captionError}</p>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="wz-sheet__section">
                          <p className="wz-subhead" id="wz-cap-style">
                            Style
                          </p>
                          <div className="wz-seg" role="group" aria-labelledby="wz-cap-style">
                            {CAPTION_PRESETS.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                className={captionStyle.preset === preset.id ? "wz-seg__btn is-active" : "wz-seg__btn"}
                                aria-pressed={captionStyle.preset === preset.id}
                                onClick={() => setCaptionStyle((style) => ({ ...style, preset: preset.id }))}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                          <div className="wz-cap-grid">
                            <div className="wz-field">
                              <span id="wz-cap-pos">Position</span>
                              <div className="wz-seg wz-seg--fill" role="group" aria-labelledby="wz-cap-pos">
                                {CAPTION_POSITIONS.map((position) => (
                                  <button
                                    key={position.id}
                                    type="button"
                                    className={
                                      captionStyle.position === position.id ? "wz-seg__btn is-active" : "wz-seg__btn"
                                    }
                                    aria-pressed={captionStyle.position === position.id}
                                    onClick={() => setCaptionStyle((style) => ({ ...style, position: position.id }))}
                                  >
                                    {position.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                            <div className="wz-field">
                              <span id="wz-cap-color">Colour</span>
                              <div className="wz-swatches" role="group" aria-labelledby="wz-cap-color">
                                {CAPTION_COLORS.map((color) => (
                                  <button
                                    key={color}
                                    type="button"
                                    className={captionStyle.color === color ? "wz-swatch is-active" : "wz-swatch"}
                                    style={{ background: color }}
                                    aria-label={`Caption colour ${color}`}
                                    aria-pressed={captionStyle.color === color}
                                    onClick={() => setCaptionStyle((style) => ({ ...style, color }))}
                                  />
                                ))}
                              </div>
                            </div>
                            <div className="wz-field">
                              <label htmlFor="wz-cap-size">
                                Size <span className="tabular">{captionStyle.fontSize}px</span>
                              </label>
                              <input
                                id="wz-cap-size"
                                className="wz-range"
                                type="range"
                                min={28}
                                max={96}
                                step={2}
                                value={captionStyle.fontSize}
                                onChange={(event) =>
                                  setCaptionStyle((style) => ({ ...style, fontSize: Number(event.target.value) }))
                                }
                              />
                            </div>
                            <div className="wz-field">
                              <label className="wz-check">
                                <input
                                  type="checkbox"
                                  checked={captionStyle.uppercase}
                                  onChange={(event) =>
                                    setCaptionStyle((style) => ({ ...style, uppercase: event.target.checked }))
                                  }
                                />
                                <span>UPPERCASE</span>
                              </label>
                            </div>
                          </div>
                        </div>

                        <div className="wz-sheet__section">
                          <p className="wz-subhead">Caption lines</p>
                          {captions.length > 0 ? (
                            <ul className="wz-cap-list">
                              {captions.map((line, index) => (
                                <li key={line.id} className="wz-cap-row">
                                  <span className="wz-cap-row__num" aria-hidden="true">
                                    {index + 1}
                                  </span>
                                  <input
                                    type="number"
                                    min={0}
                                    step={0.1}
                                    value={line.start}
                                    aria-label={`Caption ${index + 1} start time in seconds`}
                                    onChange={(event) =>
                                      updateCaption(line.id, { start: Math.max(0, Number(event.target.value) || 0) })
                                    }
                                  />
                                  <span aria-hidden="true">–</span>
                                  <input
                                    type="number"
                                    min={0}
                                    step={0.1}
                                    value={line.end}
                                    aria-label={`Caption ${index + 1} end time in seconds`}
                                    onChange={(event) =>
                                      updateCaption(line.id, { end: Math.max(0, Number(event.target.value) || 0) })
                                    }
                                  />
                                  <input
                                    type="text"
                                    value={line.text}
                                    maxLength={500}
                                    aria-label={`Caption ${index + 1} text`}
                                    onChange={(event) => updateCaption(line.id, { text: event.target.value })}
                                  />
                                  <button
                                    type="button"
                                    className="wz-cap-row__del"
                                    onClick={() => removeCaption(line.id)}
                                    aria-label={`Delete caption line ${index + 1}`}
                                  >
                                    <Trash2 size={15} aria-hidden="true" />
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="wz-panel__sub">
                              No captions yet. Generate them from the audio with Whisper, or add lines by hand.
                            </p>
                          )}
                          <div className="wz-sheet__actions">
                            <button
                              type="button"
                              className="wz-btn wz-btn--secondary wz-btn--sm"
                              onClick={addCaption}
                              disabled={busy}
                            >
                              <Plus size={15} aria-hidden="true" />
                              Add a caption line
                            </button>
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            )}

            {projectsOpen && (
              <div className="wz-sheet" role="dialog" aria-modal="true" aria-labelledby="wz-projects-title">
                <button
                  type="button"
                  className="wz-sheet__scrim"
                  aria-label="Close projects"
                  onClick={() => setProjectsOpen(false)}
                />
                <div className="wz-sheet__panel">
                  <div className="wz-sheet__head">
                    <h2 id="wz-projects-title">Your saved projects</h2>
                    <button
                      type="button"
                      className="wz-sheet__close"
                      onClick={() => setProjectsOpen(false)}
                      aria-label="Close projects"
                    >
                      <X size={20} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="wz-sheet__body">
                    <button
                      type="button"
                      className="wz-btn wz-btn--secondary wz-btn--sm wz-btn--block"
                      onClick={() => {
                        newProject();
                        setProjectsOpen(false);
                      }}
                      disabled={busy}
                    >
                      <Plus size={15} aria-hidden="true" />
                      New project
                    </button>
                    <div className="wz-sheet__section">
                      {projects.length > 0 ? (
                        projects.map((project) => (
                          <div key={project.id} className="wz-project">
                            <button
                              type="button"
                              className="wz-project__open"
                              onClick={() => {
                                void openProject(project);
                                setProjectsOpen(false);
                              }}
                              disabled={busy}
                            >
                              <span className="wz-project__meta">
                                <strong>{project.name}</strong>
                                <span>
                                  {project.clips.length
                                    ? `${project.clips.length} ${project.clips.length === 1 ? "clip" : "clips"}`
                                    : "Not cut yet"}
                                  {" · "}
                                  {project.captions.length
                                    ? `${project.captions.length} caption ${project.captions.length === 1 ? "line" : "lines"}`
                                    : "No captions"}
                                  {" · "}
                                  {new Date(project.updatedAt).toLocaleDateString()}
                                </span>
                              </span>
                            </button>
                            <button
                              type="button"
                              className="wz-project__del"
                              onClick={() => void removeProject(project)}
                              disabled={busy}
                              aria-label={`Delete project ${project.name}`}
                            >
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          </div>
                        ))
                      ) : (
                        <p className="wz-panel__sub">
                          Projects you save are kept on your account. Upload footage to start your first one.
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {previewClip && (
              <div
                className="wz-sheet wz-sheet--center"
                role="dialog"
                aria-modal="true"
                aria-labelledby="wz-preview-modal-title"
              >
                <button
                  type="button"
                  className="wz-sheet__scrim"
                  aria-label="Close preview"
                  onClick={() => setPreviewClip(null)}
                />
                <div className="wz-sheet__panel">
                  <div className="wz-sheet__head">
                    <h2 id="wz-preview-modal-title">{clipTitle(previewClip)}</h2>
                    <button
                      type="button"
                      className="wz-sheet__close"
                      onClick={() => setPreviewClip(null)}
                      aria-label="Close preview"
                    >
                      <X size={20} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="wz-sheet__body">
                    <video
                      key={previewClip.url}
                      className="wz-dialog__video"
                      src={previewClip.url}
                      poster={asset?.thumbUrl}
                      controls
                      autoPlay
                      playsInline
                      aria-label={`Preview of ${clipTitle(previewClip)}`}
                    />
                    <div className="wz-dialog__meta">
                      <span>
                        {clipRange(previewClip)} · {formatTime(previewClip.duration)} · 9:16 · 1080p
                        {previewClip.score > 0 ? ` · ${scorePercent(previewClip.score)}% signal` : ""}
                      </span>
                    </div>
                    {approveError && (
                      <div className="wz-banner wz-banner--error wz-banner--tight" role="alert">
                        <AlertCircle size={18} aria-hidden="true" />
                        <div className="wz-banner__body">
                          <p>{approveError}</p>
                        </div>
                      </div>
                    )}
                    <div className="wz-dialog__actions">
                      <button
                        type="button"
                        className="wz-btn wz-btn--primary"
                        onClick={() => void downloadSingle(previewClip)}
                        disabled={downloading || downloadingFile !== null}
                      >
                        {downloadingFile === previewClip.file ? (
                          <LoaderCircle size={17} className="wz-spin" aria-hidden="true" />
                        ) : (
                          <Download size={17} aria-hidden="true" />
                        )}
                        Download clip
                      </button>
                      {(() => {
                        const approved = library.find((item) => item.file === previewClip.file);
                        const publishState = approved ? summarizeClipSchedules(scheduleSummary, approved.id) : null;
                        return approved ? (
                          <Link href={`/dashboard/publish?clip=${approved.id}`} className="wz-btn wz-btn--secondary">
                            <CalendarDays size={17} aria-hidden="true" />
                            {publishState?.label || "Open in Publish"}
                          </Link>
                        ) : (
                          <button
                            type="button"
                            className="wz-btn wz-btn--secondary"
                            onClick={() => void approveClip(previewClip)}
                            disabled={approvingClip !== null}
                          >
                            {approvingClip === previewClip.index ? (
                              <LoaderCircle size={17} className="wz-spin" aria-hidden="true" />
                            ) : (
                              <ShieldCheck size={17} aria-hidden="true" />
                            )}
                            Approve &amp; schedule
                          </button>
                        );
                      })()}
                      <button type="button" className="wz-btn wz-btn--secondary" onClick={() => setPreviewClip(null)}>
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}


