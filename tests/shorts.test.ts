import test from "node:test";
import assert from "node:assert/strict";
import { evenlySpaced, pickWindows } from "../src/lib/shorts.ts";

const loudAudio = [
  ...Array.from({ length: 50 }, (_, index) => ({ time: index, level: -55 })),
  ...Array.from({ length: 40 }, (_, index) => ({ time: 50 + index, level: -12 })),
];

test("pickWindows returns the requested count without overlaps", () => {
  const windows = pickWindows({
    duration: 120,
    windowLength: 15,
    count: 3,
    scenes: [10, 12, 55, 58, 61],
    audio: loudAudio,
  });
  assert.equal(windows.length, 3);
  for (const window of windows) {
    assert.ok(window.start >= 0);
    assert.ok(window.start + window.duration <= 120.01);
  }
  for (let i = 1; i < windows.length; i += 1) {
    assert.ok(windows[i].start >= windows[i - 1].start + windows[i - 1].duration - 0.1);
  }
});

test("pickWindows prefers the loud, eventful section", () => {
  const windows = pickWindows({
    duration: 90,
    windowLength: 10,
    count: 1,
    scenes: [52, 54, 56, 58],
    audio: loudAudio,
  });
  assert.equal(windows.length, 1);
  const found = windows[0];
  assert.ok(found.start + found.duration > 50, `picked ${found.start}`);
  assert.ok(found.start < 90);
});

test("pickWindows handles a window longer than the video", () => {
  const windows = pickWindows({
    duration: 8,
    windowLength: 30,
    count: 2,
    scenes: [],
    audio: [],
  });
  assert.equal(windows.length, 1);
  assert.equal(windows[0].start, 0);
  assert.equal(windows[0].duration, 8);
});

test("pickWindows returns nothing for an empty video", () => {
  assert.deepEqual(
    pickWindows({ duration: 0, windowLength: 10, count: 3, scenes: [], audio: [] }),
    [],
  );
});

test("evenlySpaced spreads the requested number of shorts", () => {
  const windows = evenlySpaced({ duration: 100, windowLength: 20, count: 3 });
  assert.equal(windows.length, 3);
  assert.equal(windows[0].start, 0);
  assert.equal(windows[2].start, 80);

  const single = evenlySpaced({ duration: 100, windowLength: 20, count: 1 });
  assert.deepEqual(single, [{ start: 0, duration: 20, score: 0 }]);
});
