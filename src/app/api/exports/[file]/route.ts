import path from "node:path";
import { EXPORT_DIR } from "@/lib/storage";
import { serveFile } from "@/lib/serve";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ file: string }> },
) {
  const { file } = await params;
  if (!/^[a-zA-Z0-9_-]+\.(mp4|srt|vtt)$/.test(file)) {
    return new Response("Not found", { status: 404 });
  }
  return serveFile(request, path.join(EXPORT_DIR, file));
}
