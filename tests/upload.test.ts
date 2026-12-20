import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  MAX_UPLOAD_BYTES,
  UploadTooLargeError,
  formatBytes,
  saveAsset,
  saveAssetStream,
} from "../src/lib/assets.ts";

function streamOf(...chunks: Uint8Array[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });
}

test("formatBytes shows GB for large videos and MB/KB for smaller files", () => {
  assert.equal(formatBytes(2724.1 * 1024 * 1024), "2.7 GB");
  assert.equal(formatBytes(4 * 1024 * 1024 * 1024), "4.0 GB");
  assert.equal(formatBytes(250 * 1024 * 1024), "250.0 MB");
  assert.equal(formatBytes(2048), "2 KB");
});

test("upload limit is 4 GB", () => {
  assert.equal(MAX_UPLOAD_BYTES, 4 * 1024 * 1024 * 1024);
});

test("saveAsset rejects a file above the 4 GB limit with a 413 error", async () => {
  const huge = {
    name: "huge.mp4",
    size: MAX_UPLOAD_BYTES + 1,
    type: "video/mp4",
  } as File;
  await assert.rejects(
    () => saveAsset(huge),
    (error: unknown) => {
      assert.ok(error instanceof UploadTooLargeError);
      assert.equal(error.status, 413);
      assert.match(error.message, /4\.0 GB/);
      assert.match(error.message, /4 GB/);
      return true;
    },
  );
});

test("saveAssetStream rejects on an oversized content-length before writing", async () => {
  const request = new Request("http://localhost/api/media", {
    method: "POST",
    headers: {
      "content-type": "video/mp4",
      "x-file-name": encodeURIComponent("big video.mp4"),
      "content-length": String(MAX_UPLOAD_BYTES + 1),
    },
    body: streamOf(new Uint8Array([1, 2, 3])),
    // @ts-expect-error Node's fetch requires duplex for streaming bodies
    duplex: "half",
  });
  await assert.rejects(
    () => saveAssetStream(request),
    (error: unknown) => {
      assert.ok(error instanceof UploadTooLargeError);
      assert.equal(error.status, 413);
      return true;
    },
  );
});

test("saveAssetStream aborts and removes the partial file once the stream passes the limit", async () => {
  const mediaDir = path.join(process.cwd(), ".data", "media");
  const before = new Set(await fs.readdir(mediaDir).catch(() => [] as string[]));
  const request = new Request("http://localhost/api/media", {
    method: "POST",
    headers: {
      "content-type": "video/mp4",
      "x-file-name": encodeURIComponent("../../lane/stream.mp4"),
    },
    body: streamOf(new Uint8Array(4), new Uint8Array(4), new Uint8Array(4)),
    // @ts-expect-error Node's fetch requires duplex for streaming bodies
    duplex: "half",
  });
  await assert.rejects(() => saveAssetStream(request, { maxBytes: 10 }), UploadTooLargeError);
  const after = await fs.readdir(mediaDir).catch(() => [] as string[]);
  const added = after.filter((name) => !before.has(name));
  assert.deepEqual(added, []);
});
