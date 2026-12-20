import test from "node:test";
import assert from "node:assert/strict";
import { buildAss, hexToAss, parseSubtitles, sliceCaptions, toSrt } from "../src/lib/subtitles.ts";
import type { CaptionSegment, Project } from "../src/lib/types.ts";

const project: Project = {
  id: "p",
  name: "t",
  width: 1080,
  height: 1920,
  fps: 30,
  background: "#000000",
  tracks: [
    {
      id: "v",
      kind: "video",
      name: "Video",
      clips: [
        {
          id: "text",
          kind: "text",
          name: "Text",
          start: 1,
          duration: 2,
          trimStart: 0,
          transform: { x: 0, y: 300, scale: 1, rotation: 0, opacity: 1 },
          audio: { volume: 0, fadeIn: 0, fadeOut: 0, muted: true },
          text: {
            content: "标题\nline two",
            fontSize: 72,
            color: "#ffcc00",
            background: "#000000",
            bold: true,
            align: "center",
          },
        },
      ],
      muted: false,
      hidden: false,
    },
  ],
  captions: [{ id: "c1", start: 0.5, end: 2.25, text: "Hello {world}" }],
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

test("hexToAss converts to ASS BGR ordering", () => {
  assert.equal(hexToAss("#ffffff"), "&H00FFFFFF&");
  assert.equal(hexToAss("#ff0000"), "&H000000FF&");
  assert.equal(hexToAss("#00ff00"), "&H0000FF00&");
  assert.equal(hexToAss("#0000ff", 128), "&H80FF0000&");
});

test("buildAss writes caption and text events with the right resolution", () => {
  const ass = buildAss({ project });
  assert.match(ass, /PlayResX: 1080/);
  assert.match(ass, /PlayResY: 1920/);
  assert.match(ass, /0:00:00\.50,0:00:02\.25/);
  assert.match(ass, /Hello \\\{world\\\}/);
  assert.match(ass, /\\pos\(540,1260\)/);
  assert.match(ass, /\\N/);
});

test("buildAss can be disabled or sliced", () => {
  const off = buildAss({ project: { ...project, captionStyle: { ...project.captionStyle, active: false } } });
  assert.ok(!off.includes("Hello"));

  const sliced = buildAss({
    project,
    captions: [{ id: "x", start: 0, end: 1, text: "cut" }],
  });
  assert.match(sliced, /0:00:00\.00,0:00:01\.00/);
  assert.ok(!sliced.includes("Hello"));
});

test("sliceCaptions clips to the window and rebases times", () => {
  const captions: CaptionSegment[] = [
    { id: "a", start: 0, end: 2, text: "before" },
    { id: "b", start: 2, end: 5, text: "inside" },
    { id: "c", start: 9, end: 12, text: "after" },
    { id: "d", start: 4.9, end: 6.2, text: "straddle" },
  ];
  const sliced = sliceCaptions(captions, 3, 6);
  assert.deepEqual(
    sliced.map((segment) => [segment.text, segment.start, segment.end]),
    [
      ["inside", 0, 2],
      ["straddle", 1.9, 3],
    ],
  );
});

test("parseSubtitles reads SRT and VTT", () => {
  const srt = `1
00:00:01,000 --> 00:00:02,500
First line

2
00:00:03,000 --> 00:00:04,000
Second
line`;

  const parsedSrt = parseSubtitles(srt, () => "id");
  assert.equal(parsedSrt.length, 2);
  assert.equal(parsedSrt[0].start, 1);
  assert.equal(parsedSrt[0].end, 2.5);
  assert.equal(parsedSrt[1].text, "Second\nline");

  const vtt = `WEBVTT

00:00:00.100 --> 00:00:01.250
<v Speaker>Hi</v>`;
  const parsedVtt = parseSubtitles(vtt, () => "id");
  assert.equal(parsedVtt.length, 1);
  assert.equal(parsedVtt[0].start, 0.1);
  assert.equal(parsedVtt[0].text, "Hi");
});

test("sub-second rounding carries into the next second", () => {
  const ass = buildAss({
    project,
    captions: [{ id: "r", start: 0, end: 1.999, text: "round" }],
  });
  assert.match(ass, /0:00:00\.00,0:00:02\.00,Cap/);
  const srt = toSrt([{ id: "r", start: 1.9995, end: 2.0004, text: "round" }]);
  assert.equal(srt.trim(), "1\n00:00:02,000 --> 00:00:02,000\nround");
});

test("toSrt emits numbered cues", () => {
  const srt = toSrt([{ id: "a", start: 1.5, end: 2.25, text: "Hi" }]);
  assert.equal(srt.trim(), "1\n00:00:01,500 --> 00:00:02,250\nHi");
});
