export type Provider = "youtube" | "tiktok" | "instagram";

export interface ProviderInfo {
  id: Provider;
  label: string;
  handleHint: string;
  direct: boolean;
}

export const PROVIDERS: ProviderInfo[] = [
  { id: "youtube", label: "YouTube", handleHint: "@yourchannel", direct: true },
  { id: "tiktok", label: "TikTok", handleHint: "@yourhandle", direct: false },
  { id: "instagram", label: "Instagram", handleHint: "@yourhandle", direct: false },
];

export function isProvider(value: unknown): value is Provider {
  return value === "youtube" || value === "tiktok" || value === "instagram";
}

export function providerLabel(provider: Provider): string {
  return PROVIDERS.find((item) => item.id === provider)?.label || provider;
}

/** connected = OAuth token stored, can post directly; manual = prepared for manual posting. */
export type AccountStatus = "connected" | "manual";

export interface ConnectedAccount {
  id: string;
  userId: string;
  provider: Provider;
  handle: string;
  displayName: string;
  status: AccountStatus;
  externalId?: string;
  createdAt: number;
}

export interface ClipLibraryItem {
  id: string;
  userId: string;
  projectId?: string;
  clipIndex?: number;
  title: string;
  hook: string;
  file: string;
  url: string;
  duration: number;
  source: "render" | "youtube" | "upload";
  createdAt: number;
  updatedAt: number;
}

export type ResultStatus = "published" | "ready" | "failed";

export interface AccountResult {
  accountId: string;
  provider: Provider;
  status: ResultStatus;
  postUrl?: string;
  message?: string;
  updatedAt: number;
}

export type ScheduleStatus =
  | "scheduled"
  | "processing"
  | "published"
  | "partial"
  | "ready"
  | "failed"
  | "cancelled";

export type Privacy = "public" | "unlisted" | "private";

export interface ScheduleRecord {
  id: string;
  userId: string;
  clipId: string;
  clipTitle: string;
  clipUrl: string;
  clipFile: string;
  title: string;
  description: string;
  privacy: Privacy;
  scheduledFor: number;
  accountIds: string[];
  status: ScheduleStatus;
  results: AccountResult[];
  createdAt: number;
  updatedAt: number;
}

export interface ScheduleInput {
  clipId?: unknown;
  title?: unknown;
  description?: unknown;
  privacy?: unknown;
  scheduledFor?: unknown;
  accountIds?: unknown;
}

export interface ValidSchedule {
  clipId: string;
  title: string;
  description: string;
  privacy: Privacy;
  scheduledFor: number;
  accountIds: string[];
}

export type ScheduleValidation = { ok: true; value: ValidSchedule } | { ok: false; error: string };

export const TITLE_MAX = 100;
export const DESCRIPTION_MAX = 5000;
export const PAST_GRACE_MS = 60_000;

export function validateScheduleInput(input: ScheduleInput, now: number): ScheduleValidation {
  const clipId = typeof input.clipId === "string" ? input.clipId.trim() : "";
  if (!clipId) return { ok: false, error: "Choose a clip from your library to schedule." };
  const title = typeof input.title === "string" ? input.title.trim().replace(/\s+/g, " ") : "";
  if (!title) return { ok: false, error: "Give the post a title." };
  if (title.length > TITLE_MAX) return { ok: false, error: `Keep the title to ${TITLE_MAX} characters or fewer.` };
  const description = typeof input.description === "string" ? input.description.trim() : "";
  if (description.length > DESCRIPTION_MAX) {
    return { ok: false, error: `Keep the description to ${DESCRIPTION_MAX} characters or fewer.` };
  }
  const privacy = input.privacy === "public" || input.privacy === "unlisted" || input.privacy === "private"
    ? input.privacy
    : "public";
  const scheduledFor = typeof input.scheduledFor === "number" ? input.scheduledFor : Number(input.scheduledFor);
  if (!Number.isFinite(scheduledFor)) return { ok: false, error: "Pick a date and time for this post." };
  if (scheduledFor < now - PAST_GRACE_MS) return { ok: false, error: "Pick a time in the future." };
  if (scheduledFor > now + 365 * 86400_000) return { ok: false, error: "Schedule posts within the next 12 months." };
  const accountIds = Array.isArray(input.accountIds)
    ? Array.from(new Set(input.accountIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0)))
    : [];
  if (!accountIds.length) return { ok: false, error: "Choose at least one connected account." };
  if (accountIds.length > 10) return { ok: false, error: "Schedule a post to 10 accounts at most." };
  return { ok: true, value: { clipId, title, description, privacy, scheduledFor: Math.round(scheduledFor), accountIds } };
}

export function aggregateScheduleStatus(results: AccountResult[]): ScheduleStatus {
  if (!results.length) return "scheduled";
  const published = results.filter((item) => item.status === "published").length;
  const ready = results.filter((item) => item.status === "ready").length;
  const failed = results.filter((item) => item.status === "failed").length;
  if (published === results.length) return "published";
  if (published > 0 && ready + failed > 0) return "partial";
  if (failed === results.length) return "failed";
  if (failed > 0) return "partial";
  if (ready === results.length) return "ready";
  return "partial";
}

export function isFinalSchedule(status: ScheduleStatus): boolean {
  return status === "published" || status === "partial" || status === "ready" || status === "failed" || status === "cancelled";
}

export interface ClipStatusSummary {
  status: "none" | "scheduled" | "published" | "ready" | "failed";
  count: number;
  nextFor: number | null;
  label: string;
}

export function summarizeClipSchedules(
  schedules: Pick<ScheduleRecord, "clipId" | "status" | "scheduledFor">[],
  clipId: string,
): ClipStatusSummary {
  const mine = schedules.filter((item) => item.clipId === clipId && item.status !== "cancelled");
  if (!mine.length) return { status: "none", count: 0, nextFor: null, label: "" };
  const upcoming = mine
    .filter((item) => item.status === "scheduled" || item.status === "processing")
    .sort((a, b) => a.scheduledFor - b.scheduledFor);
  if (upcoming.length) {
    return {
      status: "scheduled",
      count: mine.length,
      nextFor: upcoming[0].scheduledFor,
      label: `Scheduled · ${mine.length} ${mine.length === 1 ? "post" : "posts"}`,
    };
  }
  const published = mine.filter((item) => item.status === "published" || item.status === "partial");
  if (published.length) {
    return { status: "published", count: mine.length, nextFor: null, label: "Published" };
  }
  if (mine.some((item) => item.status === "failed")) {
    return { status: "failed", count: mine.length, nextFor: null, label: "Needs attention" };
  }
  return { status: "ready", count: mine.length, nextFor: null, label: "Ready to post" };
}

export interface CalendarDay {
  date: string;
  items: ScheduleRecord[];
}

export function dayKey(timestamp: number): string {
  return new Date(timestamp).toISOString().slice(0, 10);
}

export function groupByDay(schedules: ScheduleRecord[]): CalendarDay[] {
  const map = new Map<string, ScheduleRecord[]>();
  for (const schedule of schedules.slice().sort((a, b) => a.scheduledFor - b.scheduledFor)) {
    const key = dayKey(schedule.scheduledFor);
    const list = map.get(key) || [];
    list.push(schedule);
    map.set(key, list);
  }
  return Array.from(map.entries()).map(([date, items]) => ({ date, items }));
}

export interface MonthCell {
  date: string;
  day: number;
  inMonth: boolean;
}

/** Monday-first month grid in UTC, six rows of seven days. */
export function monthGrid(year: number, monthIndex: number): MonthCell[] {
  const first = Date.UTC(year, monthIndex, 1);
  const weekday = (new Date(first).getUTCDay() + 6) % 7;
  const start = first - weekday * 86400_000;
  const cells: MonthCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const ts = start + i * 86400_000;
    const d = new Date(ts);
    cells.push({
      date: d.toISOString().slice(0, 10),
      day: d.getUTCDate(),
      inMonth: d.getUTCMonth() === monthIndex && d.getUTCFullYear() === year,
    });
  }
  return cells;
}

export function scheduleStatusLabel(status: ScheduleStatus): string {
  switch (status) {
    case "scheduled":
      return "Scheduled";
    case "processing":
      return "Publishing…";
    case "published":
      return "Published";
    case "partial":
      return "Partly published";
    case "ready":
      return "Ready to post";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
  }
}
