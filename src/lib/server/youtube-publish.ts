import { createReadStream, promises as fs } from "node:fs";
import path from "node:path";
import { EXPORT_DIR } from "@/lib/storage";

export interface YouTubeToken {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
}

export interface YouTubePublishInput {
  token: YouTubeToken;
  clipFile: string;
  title: string;
  description: string;
  privacy: "public" | "unlisted" | "private";
}

export interface YouTubePublishResult {
  videoId: string;
  postUrl: string;
  token?: YouTubeToken;
}

function tokenExpired(token: YouTubeToken): boolean {
  return Boolean(token.expiresAt && token.expiresAt <= Date.now() + 60_000);
}

export async function refreshYouTubeToken(token: YouTubeToken): Promise<YouTubeToken> {
  if (!tokenExpired(token)) return token;
  if (!token.refreshToken) throw new Error("The YouTube connection expired. Reconnect the channel.");
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
  if (!clientId || !clientSecret) throw new Error("Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to refresh YouTube access.");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: token.refreshToken,
      grant_type: "refresh_token",
    }).toString(),
  });
  const data = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
  };
  if (!response.ok || !data.access_token) {
    throw new Error(data.error_description || "YouTube access could not be refreshed. Reconnect the channel.");
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || token.refreshToken,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  };
}

/**
 * Uploads a finished vertical clip to the connected YouTube channel with the
 * resumable upload API. YouTube classifies short vertical videos as Shorts automatically.
 */
export async function publishYouTubeShort(input: YouTubePublishInput): Promise<YouTubePublishResult> {
  if (!/^[a-zA-Z0-9_-]+\.(mp4|mov|webm)$/i.test(input.clipFile)) {
    throw new Error("The clip file name is not a video this server can upload.");
  }
  const filePath = path.join(EXPORT_DIR, input.clipFile);
  const stat = await fs.stat(filePath).catch(() => null);
  if (!stat) throw new Error("The exported clip file is no longer on disk. Export it again.");
  const token = await refreshYouTubeToken(input.token);
  const metadata = {
    snippet: {
      title: input.title.slice(0, 100),
      description: input.description.slice(0, 5000),
      categoryId: "22",
    },
    status: {
      privacyStatus: input.privacy,
      selfDeclaredMadeForKids: false,
    },
  };
  const start = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token.accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(stat.size),
      "X-Upload-Content-Type": "video/mp4",
    },
    body: JSON.stringify(metadata),
  });
  if (!start.ok) {
    const error = (await start.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(error.error?.message || `YouTube refused the upload (${start.status}).`);
  }
  const location = start.headers.get("location");
  if (!location) throw new Error("YouTube did not return an upload URL.");
  const upload = await fetch(location, {
    method: "PUT",
    headers: { "Content-Type": "video/mp4", "Content-Length": String(stat.size) },
    body: createReadStream(filePath) as unknown as BodyInit,
    duplex: "half",
  } as RequestInit & { duplex: "half" });
  const uploaded = (await upload.json().catch(() => ({}))) as { id?: string; error?: { message?: string } };
  if (!upload.ok || !uploaded.id) {
    throw new Error(uploaded.error?.message || `YouTube upload failed (${upload.status}).`);
  }
  return {
    videoId: uploaded.id,
    postUrl: `https://www.youtube.com/shorts/${uploaded.id}`,
    token,
  };
}
