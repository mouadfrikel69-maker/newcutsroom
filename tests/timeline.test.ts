import test from "node:test";
import assert from "node:assert/strict";
import {
  clipGeometry,
  findFreeSlot,
  projectDuration,
  snapTime,
  splitClip,
} from "../src/lib/timeline.ts";
import { defaultAudio, defaultTransform, type Clip, type Project } from "../src/lib/types.ts";

function makeClip(overrides: Partial<Clip>): Clip {
  return {
    id: "clip",
    kind: "video",
    name: "clip",
    assetId: "asset",
    start: 0,
    duration: 5,
    trimStart: 0,
    transform: defaultTransform(),
    audio: defaultAudio(),
    ...overrides,
  };
}

const project: Project = {
  id: "p",
  name: "test",
  width: 1920,
  height: 1080,
  fps: 30,
  background: "#000000",
  tracks: [
    {
      id: "t1",
      kind: "video",
      name: "Video",
      clips: [makeClip({ id: "a", start: 0, duration: 4 }), makeClip({ id: "b", start: 6, duration: 3 })],
      muted: false,
      hidden: false,
    },
  ],
  captions: [{ id: "c", start: 2, end: 9, text: "hi" }],
  captionStyle: {
    preset: "bold",
    fontSize: 46,
    position: "bottom",
    uppercase: false,
    color: "#ffffff",
    active: true,
  },
  updatedAt: 0,
};

test("projectDuration uses the last clip end and caption end", () => {
  assert.equal(projectDuration(project), 9);
});

test("clipGeometry centres a contained clip in the frame", () => {
  const geometry = clipGeometry(makeClip({}), { width: 1280, height: 720 }, project);
  assert.deepEqual(geometry, { width: 1920, height: 1080, left: 0, top: 0 });

  const portrait = clipGeometry(makeClip({}), { width: 1080, height: 1920 }, project);
  assert.equal(portrait.height, 1080);
  assert.equal(portrait.width, Math.round((1080 / 1920) * 1080));
  assert.equal(portrait.left, Math.round((1920 - portrait.width) / 2));
});

test("clipGeometry scales around the frame centre and applies offsets", () => {
  const geometry = clipGeometry(
    makeClip({ transform: { ...defaultTransform(), scale: 0.5, x: 100, y: -40 } }),
    { width: 1920, height: 1080 },
    project,
  );
  assert.equal(geometry.width, 960);
  assert.equal(geometry.height, 540);
  assert.equal(geometry.left, 480 + 100);
  assert.equal(geometry.top, 270 - 40);
});

test("splitClip splits media at the playhead and rebases the source", () => {
  const clip = makeClip({ start: 3, duration: 6, trimStart: 2 });
  const parts = splitClip(clip, 5, "left", "right");
  assert.ok(parts);
  const [left, right] = parts!;
  assert.equal(left.start, 3);
  assert.equal(left.duration, 2);
  assert.equal(left.trimStart, 2);
  assert.equal(right.start, 5);
  assert.equal(right.duration, 4);
  assert.equal(right.trimStart, 4);
});

test("splitClip refuses cuts outside the clip", () => {
  assert.equal(splitClip(makeClip({ start: 2, duration: 2 }), 4.5, "a", "b"), null);
  assert.equal(splitClip(makeClip({ start: 2, duration: 2 }), 2.02, "a", "b"), null);
});

test("findFreeSlot skips occupied ranges", () => {
  const track = project.tracks[0];
  assert.equal(findFreeSlot(track, 1, 2), 4);
  assert.equal(findFreeSlot(track, 0, 1), 4);
  assert.equal(findFreeSlot(track, 9, 2), 9);
});

test("snapTime snaps to nearby clip edges only inside the threshold", () => {
  const snapped = snapTime(4.1, project.tracks, 0.25);
  assert.equal(snapped, 4);
  assert.equal(snapTime(5, project.tracks, 0.25), 5);
});

import { pythonCandidates } from "../src/lib/python.ts";

test("pythonCandidates prefers python and py -3 on Windows over the Store python3 stub", () => {
  const win = pythonCandidates("win32", {});
  assert.deepEqual(
    win.map((c) => [c.command, ...c.prefix]),
    [["python"], ["py", "-3"], ["python3"]],
  );
  const custom = pythonCandidates("win32", { PYTHON_BIN: "C:/py/python.exe" });
  assert.equal(custom[0].command, "C:/py/python.exe");
  const linux = pythonCandidates("linux", {});
  assert.deepEqual(
    linux.map((c) => c.command),
    ["python3", "python"],
  );
});

import { resolveBinary } from "../src/lib/ffmpeg.ts";

test("resolveBinary skips a missing bundled binary and falls back to PATH", () => {
  const missingBundled = "C:\\app\\node_modules\\ffmpeg-static\\ffmpeg.exe";
  const files = new Set([
    "C:\\ffmpeg\\bin\\ffmpeg.exe",
    "C:\\Windows\\ffprobe.cmd",
  ]);
  const exists = (file: string) => files.has(file);
  assert.equal(
    resolveBinary("FFMPEG_PATH", missingBundled, "ffmpeg", {
      env: { Path: "C:\\empty;C:\\ffmpeg\\bin" },
      exists,
      platform: "win32",
      delimiter: ";",
    }),
    "C:\\ffmpeg\\bin\\ffmpeg.exe",
  );
  assert.equal(
    resolveBinary("FFMPEG_PATH", "C:\\other\\ffmpeg.exe", "ffmpeg", {
      env: { FFMPEG_PATH: "C:\\custom\\ffmpeg.exe" },
      exists,
      platform: "win32",
      delimiter: ";",
    }),
    "C:\\custom\\ffmpeg.exe",
  );
  assert.equal(
    resolveBinary("FFPROBE_PATH", null, "ffprobe", {
      env: { Path: "C:\\Windows" },
      exists,
      platform: "win32",
      delimiter: ";",
    }),
    "C:\\Windows\\ffprobe.cmd",
  );
  assert.equal(
    resolveBinary("FFMPEG_PATH", missingBundled, "ffmpeg", {
      env: { PATH: "/usr/local/bin" },
      exists,
      platform: "linux",
      delimiter: ":",
    }),
    null,
  );
});
