export interface YouTubeTarget {
  videoId: string;
  canonicalUrl: string;
  kind: "video" | "short";
}

const VIDEO_ID = /^[A-Za-z0-9_-]{6,20}$/;

export function parseYouTubeUrl(input: string): YouTubeTarget | null {
  const raw = (input || "").trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\./i, "").toLowerCase();
  let videoId = "";
  let kind: YouTubeTarget["kind"] = "video";
  if (host === "youtu.be") {
    videoId = url.pathname.replace(/^\/+|\/+$/g, "").split("/")[0] || "";
  } else if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
    if (url.pathname === "/watch") {
      videoId = url.searchParams.get("v") || "";
    } else {
      const match = url.pathname.match(/^\/(shorts|live|embed|v)\/([^/?#]+)/);
      if (match) {
        videoId = match[2];
        if (match[1] === "shorts") kind = "short";
      }
    }
  } else {
    return null;
  }
  if (!VIDEO_ID.test(videoId)) return null;
  return {
    videoId,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    kind,
  };
}

export function normalizeChannelName(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface OwnershipAttestation {
  confirmOwnership: boolean;
  confirmPermission: boolean;
  channelName: string;
}

export interface OwnershipCheck {
  ok: boolean;
  error?: string;
}

/**
 * Import is allowed only when the signed-in user attests they own the video or have
 * the owner's permission, and types the source channel's name so the claim can be
 * checked against the video's public metadata.
 */
export function validateOwnership(
  attestation: OwnershipAttestation,
  sourceChannelName: string | null | undefined,
): OwnershipCheck {
  if (!attestation.confirmOwnership) {
    return { ok: false, error: "Confirm that this video is yours or that you have the owner's permission to reuse it." };
  }
  if (!attestation.confirmPermission) {
    return { ok: false, error: "Confirm that you are allowed to edit and repost this video." };
  }
  const expected = normalizeChannelName(sourceChannelName || "");
  if (!expected) {
    return {
      ok: false,
      error: "We could not read this video's channel from YouTube, so ownership cannot be verified. Try again in a moment.",
    };
  }
  const entered = normalizeChannelName(attestation.channelName);
  if (!entered) {
    return { ok: false, error: "Type the name of the YouTube channel that published this video." };
  }
  if (entered !== expected) {
    return {
      ok: false,
      error: "The channel name you typed does not match the video's channel. Only the video's owner or an authorised channel can import it.",
    };
  }
  return { ok: true };
}

export function oembedUrl(videoId: string): string {
  return `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`;
}
