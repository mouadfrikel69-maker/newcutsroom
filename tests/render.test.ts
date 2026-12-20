import test from "node:test";
import assert from "node:assert/strict";
import { buildRenderPlan, type RenderAsset } from "../src/lib/render.ts";
import { buildShortPlan } from "../src/lib/short-render.ts";
import { defaultAudio, defaultTransform, defaultCaptionStyle, type Project } from "../src/lib/types.ts";

const media: Record<string, RenderAsset> = {
  vid: { path: "/tmp/a.mp4", width: 1280, height: 720, hasAudio: true },
  song: { path: "/tmp/b.mp3", width: 0, height: 0, hasAudio: true },
  pic: { path: "/tmp/c.png", width: 800, height: 800, hasAudio: false },
};
const lookup = (id: string) => media[id];

const project: Project = {
  id: "p",
  name: "t",
  width: 1920,
  height: 1080,
  fps: 30,
  background: "#101010",
  tracks: [
    {
      id: "v",
      kind: "video",
      name: "Video",
      muted: false,
      hidden: false,
      clips: [
        {
          id: "c1",
          kind: "video",
          name: "a",
          assetId: "vid",
          start: 0,
          duration: 4,
          trimStart: 2,
          transform: defaultTransform(),
          audio: { ...defaultAudio(), volume: 0.5, fadeIn: 0.4 },
        },
        {
          id: "c2",
          kind: "image",
          name: "c",
          assetId: "pic",
          start: 4,
          duration: 3,
          trimStart: 0,
          transform: { ...defaultTransform(), scale: 0.5, rotation: 90 },
          audio: defaultAudio(),
        },
        {
          id: "c3",
          kind: "text",
          name: "Text",
          start: 1,
          duration: 2,
          trimStart: 0,
          transform: { ...defaultTransform(), y: 200 },
          audio: defaultAudio(),
          text: {
            content: "Title",
            fontSize: 64,
            color: "#ffffff",
            background: "transparent",
            bold: true,
            align: "center",
          },
        },
      ],
    },
    {
      id: "a",
      kind: "audio",
      name: "Audio",
      muted: false,
      hidden: false,
      clips: [
        {
          id: "c4",
          kind: "audio",
          name: "b",
          assetId: "song",
          start: 1,
          duration: 5,
          trimStart: 10,
          transform: defaultTransform(),
          audio: { ...defaultAudio(), volume: 0.3, fadeOut: 1 },
        },
      ],
    },
  ],
  captions: [{ id: "cap", start: 0.5, end: 3, text: "Hello" }],
  captionStyle: defaultCaptionStyle(),
  updatedAt: 0,
};

test("buildRenderPlan assembles overlay, audio and caption chains", () => {
  const plan = buildRenderPlan(project, lookup, { outputPath: "/tmp/out.mp4" });
  const filter = plan.args[plan.args.indexOf("-filter_complex") + 1];

  assert.ok(plan.args.includes("/tmp/out.mp4"));
  assert.equal(plan.duration, 7);
  assert.ok(plan.args.includes("color=c=0x101010:s=1920x1080:r=30"));
  assert.match(filter, /overlay=x=0:y=0:eof_action=pass:shortest=0:enable='between\(t,0,4\)'/);
  assert.match(filter, /enable='between\(t,4,7\)'/);
  assert.match(filter, /rotate=90\*PI\/180/);
  assert.match(filter, /volume=0\.5/);
  assert.match(filter, /afade=t=in:st=0:d=0\.4/);
  assert.match(filter, /adelay=1000:all=1/);
  assert.match(filter, /amix=inputs=2/);
  assert.match(filter, /ass=subs\.ass:fontsdir=fonts\[outv\]/);
  assert.match(plan.assContent || "", /Hello/);
  assert.ok(plan.args.includes("-map"));
  assert.ok(plan.args.includes("libx264"));
});

test("buildRenderPlan inserts a silent track when nothing has audio", () => {
  const silent: Project = {
    ...project,
    tracks: project.tracks.map((track) => ({
      ...track,
      clips: track.clips.filter((clip) => clip.kind === "image"),
    })),
    captions: [],
  };
  const plan = buildRenderPlan(silent, lookup, { outputPath: "out.mp4" });
  assert.ok(plan.args.some((arg) => arg.includes("anullsrc")));
  assert.equal(plan.assContent, undefined);
});

test("buildShortPlan crops and burns sliced captions", () => {
  const plan = buildShortPlan({
    inputPath: "/tmp/a.mp4",
    start: 10,
    duration: 15,
    width: 1080,
    height: 1920,
    fps: 30,
    reframe: "crop",
    focusX: 0.25,
    hasAudio: true,
    captions: [{ id: "x", start: 0.5, end: 3, text: "caption here" }],
    captionStyle: defaultCaptionStyle(),
    outputPath: "/tmp/short.mp4",
  });
  const filter = plan.args[plan.args.indexOf("-filter_complex") + 1];
  assert.match(filter, /crop=1080:1920:\(iw-1080\)\*0\.25/);
  assert.match(filter, /ass=subs\.ass/);
  assert.match(plan.assContent || "", /caption here/);
  assert.ok(plan.args.includes("-ss"));
  assert.equal(plan.args[plan.args.indexOf("-ss") + 1], "10");
  assert.equal(plan.args[plan.args.indexOf("-t") + 1], "15");
});

test("buildShortPlan blur mode composites a blurred background", () => {
  const plan = buildShortPlan({
    inputPath: "/tmp/a.mp4",
    start: 0,
    duration: 10,
    width: 1080,
    height: 1920,
    fps: 30,
    reframe: "blur",
    focusX: 0.5,
    hasAudio: false,
    outputPath: "/tmp/short.mp4",
  });
  const filter = plan.args[plan.args.indexOf("-filter_complex") + 1];
  assert.match(filter, /split=2/);
  assert.match(filter, /gblur=sigma=36/);
  assert.match(filter, /overlay=\(W-w\)\/2:\(H-h\)\/2/);
  assert.ok(plan.args.includes("-an"));
});
