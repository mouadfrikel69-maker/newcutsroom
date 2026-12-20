import { NextResponse } from "next/server";
import { listAssets, saveAsset } from "@/lib/assets";

export const runtime = "nodejs";
export const maxDuration = 300;

export async function GET() {
  const assets = await listAssets();
  return NextResponse.json({ assets });
}

export async function POST(request: Request) {
  try {
    const form = await request.formData();
    const files = form.getAll("file").filter((item): item is File => item instanceof File);
    if (!files.length) {
      return NextResponse.json({ error: "No file uploaded" }, { status: 400 });
    }
    const saved = [];
    for (const file of files) {
      saved.push(await saveAsset(file));
    }
    return NextResponse.json({ assets: saved });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Upload failed" },
      { status: 500 },
    );
  }
}
