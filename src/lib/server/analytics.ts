import { promises as fs } from "node:fs";
import path from "node:path";
import { dataPath } from "./store";

export const FUNNEL_EVENTS = [
  "landing_viewed",
  "signup_started",
  "signup_completed",
  "signin_completed",
  "studio_opened",
  "youtube_import_started",
  "youtube_import_blocked",
  "youtube_import_completed",
  "clip_exported",
  "clip_approved",
  "clip_downloaded",
  "account_connected",
  "schedule_created",
  "checkout_started",
  "subscription_activated",
] as const;

export type FunnelEvent = (typeof FUNNEL_EVENTS)[number];

export interface AnalyticsEvent {
  event: string;
  userId: string | null;
  sessionId: string | null;
  properties: Record<string, unknown>;
  source: "client" | "server";
  at: number;
}

const EVENTS_FILE = dataPath("analytics", "events.jsonl");

export function isFunnelEvent(value: string): value is FunnelEvent {
  return (FUNNEL_EVENTS as readonly string[]).includes(value);
}

async function forwardToPostHog(event: AnalyticsEvent): Promise<void> {
  const key = process.env.POSTHOG_API_KEY || process.env.NEXT_PUBLIC_POSTHOG_KEY || "";
  if (!key) return;
  const host = (process.env.POSTHOG_HOST || process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com").replace(/\/$/, "");
  try {
    await fetch(`${host}/capture/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: key,
        event: event.event,
        distinct_id: event.userId || event.sessionId || "anonymous",
        properties: { ...event.properties, session_id: event.sessionId, source: event.source },
        timestamp: new Date(event.at).toISOString(),
      }),
    });
  } catch {
    // Forwarding is best-effort; the first-party log still has the event.
  }
}

export async function recordEvent(input: {
  event: string;
  userId?: string | null;
  sessionId?: string | null;
  properties?: Record<string, unknown>;
  source?: "client" | "server";
}): Promise<AnalyticsEvent> {
  const event: AnalyticsEvent = {
    event: String(input.event || "").slice(0, 80),
    userId: input.userId || null,
    sessionId: input.sessionId || null,
    properties: sanitizeProperties(input.properties || {}),
    source: input.source || "client",
    at: Date.now(),
  };
  await fs.mkdir(path.dirname(EVENTS_FILE), { recursive: true });
  await fs.appendFile(EVENTS_FILE, `${JSON.stringify(event)}\n`);
  void forwardToPostHog(event);
  return event;
}

function sanitizeProperties(input: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input).slice(0, 20)) {
    if (/email|password|token|secret|key/i.test(key)) continue;
    if (typeof value === "string") clean[key] = value.slice(0, 200);
    else if (typeof value === "number" || typeof value === "boolean" || value === null) clean[key] = value;
  }
  return clean;
}

export async function readEvents(limit = 200): Promise<AnalyticsEvent[]> {
  try {
    const raw = await fs.readFile(EVENTS_FILE, "utf8");
    const lines = raw.trim().split("\n").filter(Boolean);
    return lines
      .slice(-limit)
      .map((line) => {
        try {
          return JSON.parse(line) as AnalyticsEvent;
        } catch {
          return null;
        }
      })
      .filter((item): item is AnalyticsEvent => Boolean(item));
  } catch {
    return [];
  }
}
