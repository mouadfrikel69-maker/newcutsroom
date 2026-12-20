export type FunnelEventName =
  | "landing_viewed"
  | "signup_started"
  | "signup_completed"
  | "signin_completed"
  | "studio_opened"
  | "youtube_import_started"
  | "youtube_import_blocked"
  | "youtube_import_completed"
  | "clip_exported"
  | "clip_approved"
  | "clip_downloaded"
  | "account_connected"
  | "schedule_created"
  | "checkout_started"
  | "subscription_activated";

type Props = Record<string, string | number | boolean | null | undefined>;

const SESSION_KEY = "cutsroom_analytics_session";
const USER_KEY = "cutsroom_analytics_user";

function readStorage(key: string): string | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(key, value);
  } catch {
    // Private mode can block storage; analytics still works per page.
  }
}

export function getSessionId(): string {
  let id = readStorage(SESSION_KEY);
  if (!id) {
    id = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    writeStorage(SESSION_KEY, id);
  }
  return id;
}

export function identifyUser(userId: string | null): void {
  if (userId) writeStorage(USER_KEY, userId);
  else {
    try {
      window.localStorage.removeItem(USER_KEY);
    } catch {
      // ignore
    }
  }
}

export function track(event: FunnelEventName, properties: Props = {}): void {
  if (typeof window === "undefined") return;
  const clean: Props = {};
  for (const [key, value] of Object.entries(properties)) {
    if (value !== undefined) clean[key] = value;
  }
  const body = JSON.stringify({
    event,
    sessionId: getSessionId(),
    properties: { ...clean, userId: readStorage(USER_KEY) || undefined },
  });
  try {
    void fetch("/api/analytics/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Never let analytics break the UI.
  }
}
