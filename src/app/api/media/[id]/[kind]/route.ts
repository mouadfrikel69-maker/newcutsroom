import path from "node:path";
import { assetFilePath, readStoredAsset } from "@/lib/assets";
import { MEDIA_DIR } from "@/lib/storage";
import { serveFile } from "@/lib/serve";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string; kind: string }> },
) {
  const { id, kind } = await params;
  const stored = await readStoredAsset(id);
  if (!stored) return new Response("Not found", { status: 404 });

  if (kind === "file") {
    const file = await assetFilePath(id);
    if (!file) return new Response("Not found", { status: 404 });
    return serveFile(request, file, stored.mime);
  }
  if (kind === "thumb") {
    return serveFile(request, path.join(MEDIA_DIR, `${id}.jpg`), "image/jpeg");
  }
  if (kind === "wave") {
    return serveFile(request, path.join(MEDIA_DIR, `${id}-wave.png`), "image/png");
  }
  return new Response("Not found", { status: 404 });
}
