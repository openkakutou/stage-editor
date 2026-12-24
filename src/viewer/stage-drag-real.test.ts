// A unit of `start` against what the real stage module draws: moving an
// element's `start` by 10 moves its drawn box by 10 times `viewPixelsPerUnit`,
// for the cases dragging has to get right: another localcoord, the camera's
// zoom, an element that follows only part of it (zoomdelta), a hires stage,
// a stage with its own xscale, a tiled element, an element a controller moves,
// and a parallax layer (`delta` scales the camera's term, not `start`).
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  drawStage,
  loadSpriteSheet,
  loadStage,
  openStage,
  resetWasmBridgeForTests,
  setStageSprites,
} from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import type { BGCamera } from "../wasm/types.ts";
import { GAME_VIEW } from "./game-view.ts";
import { viewPixelsPerUnit } from "./stage-drag.ts";

const publicWasmDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
);
const options: WasmBridgeOptions = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(publicWasmDir, "stage.wasm"))),
};
const testdata = path.resolve(import.meta.dirname, "..", "wasm", "testdata");
const SAMPLE = readFileSync(path.join(testdata, "sample.def"), "utf-8");
const SFF = new Uint8Array(readFileSync(path.join(testdata, "v1-basic.sff")));

beforeEach(() => {
  resetWasmBridgeForTests();
});

/** Where the element is drawn (its box's corner, view pixels) with `startX` and `startY` as they are. */
async function placeOf(
  text: string,
  index: number,
  camera: BGCamera,
  move: { dx: number; dy: number },
) {
  const loaded = await loadStage(new Uint8Array(Buffer.from(text)), options);
  if (!loaded.ok) throw new Error(loaded.error);
  const sheet = await loadSpriteSheet(SFF, options);
  if (!sheet.ok) throw new Error(sheet.error);
  const sprites = sheet.spriteGroups.flatMap((group) => group.sprites);
  const stage = loaded.stage;
  const element = (stage.elements ?? [])[index];
  if (!element) throw new Error("no element");
  async function drawn(): Promise<{ x: number; y: number }> {
    const opened = await openStage(stage, options);
    if (!opened.ok) throw new Error(opened.error);
    await setStageSprites(opened.handle, sprites, options);
    const result = await drawStage(
      opened.handle,
      0,
      camera,
      GAME_VIEW,
      options,
    );
    if (!result.ok) throw new Error(result.error);
    const layer = (result.layers ?? []).find(
      (candidate) => candidate.index === index,
    );
    if (!layer) throw new Error("the element is not drawn");
    return { x: layer.placement.x, y: layer.placement.y };
  }
  const before = await drawn();
  element.startX += move.dx;
  element.startY += move.dy;
  const after = await drawn();
  return {
    shift: { x: after.x - before.x, y: after.y - before.y },
    perUnit: viewPixelsPerUnit(stage, element, camera.zoom),
  };
}

function withKey(section: string, extra: string): string {
  return SAMPLE.replace(`[${section}]\n`, `[${section}]\n${extra}\n`);
}

const CASES: { name: string; text: string; index: number; zoom: number }[] = [
  { name: "a plain layer", text: SAMPLE, index: 0, zoom: 1 },
  {
    name: "a parallax layer (its delta scales the camera's term)",
    text: SAMPLE,
    index: 1,
    zoom: 1,
  },
  {
    name: "a layer under the camera's zoom",
    text: SAMPLE,
    index: 0,
    zoom: 0.8,
  },
  {
    name: "a layer of a 640 by 480 stage",
    text: SAMPLE.replace(
      "localcoord = 320,240",
      "localcoord = 640,480",
    ).replace("zoffset = 220", "zoffset = 440"),
    index: 0,
    zoom: 1,
  },
  {
    name: "a layer that follows half of the zoom",
    text: withKey("BG sky", "zoomdelta = 0.5,0.5"),
    index: 0,
    zoom: 0.8,
  },
  {
    name: "a layer that follows none of the zoom",
    text: withKey("BG sky", "zoomdelta = 0,0"),
    index: 0,
    zoom: 0.8,
  },
  {
    name: "a layer of a hires stage",
    text: SAMPLE.replace("[StageInfo]\n", "[StageInfo]\nhires = 1\n"),
    index: 0,
    zoom: 1,
  },
  {
    name: "a layer of a stage with its own xscale and yscale",
    text: SAMPLE.replace(
      "[StageInfo]\n",
      "[StageInfo]\nxscale = 0.5\nyscale = 0.5\n",
    ),
    index: 0,
    zoom: 1,
  },
  {
    name: "a tiled layer",
    text: withKey("BG sky", "tile = 1,1\ntilespacing = 5,5"),
    index: 0,
    zoom: 1,
  },
  {
    name: "a layer a controller moves (posset adds to its start)",
    text: `${withKey("BG sky", "id = 3")}\n[BGCtrlDef move]\nctrlID = 3\n\n[BGCtrl 1]\ntype = posset\ntime = 0\nx = 15\ny = -8\n`,
    index: 0,
    zoom: 1,
  },
];

describe("one unit of start against the real module's drawing", () => {
  for (const { name, text, index, zoom } of CASES) {
    it(`moves ${name} by units times viewPixelsPerUnit, in x and in y`, async () => {
      const camera: BGCamera = { x: 0, y: 0, zoom };

      const moved = await placeOf(text, index, camera, { dx: 10, dy: 7 });

      expect(moved.shift.x).toBeCloseTo(10 * moved.perUnit.x, 3);
      expect(moved.shift.y).toBeCloseTo(7 * moved.perUnit.y, 3);
      expect(Math.abs(moved.shift.x)).toBeGreaterThan(0);
    });
  }
});

/** The frame offset of an animation: moving it by 10 moves the drawn box by 10 units of `start`, so the stage's drag of the offset uses the same conversion. */
describe("one unit of a frame's offset against the real module's drawing", () => {
  const ANIM = `${SAMPLE}\n[BG fire]\ntype = anim\nactionno = 1\nlayerno = 0\nstart = 0,0\n\n[Begin Action 1]\n0,0, 0,0, 10\n`;
  const cases = [
    ["a 320 stage at zoom 1", ANIM, 1],
    [
      "a 640 stage",
      ANIM.replace("localcoord = 320,240", "localcoord = 640,480").replace(
        "zoffset = 220",
        "zoffset = 440",
      ),
      1,
    ],
    ["the zoom 0.8", ANIM, 0.8],
    [
      "a hires stage",
      ANIM.replace("[StageInfo]\n", "[StageInfo]\nhires = 1\n"),
      1,
    ],
  ] as const;
  for (const [name, text, zoom] of cases) {
    it(`moves the box on ${name} by units times viewPixelsPerUnit`, async () => {
      const loaded = await loadStage(
        new Uint8Array(Buffer.from(text)),
        options,
      );
      if (!loaded.ok) throw new Error(loaded.error);
      const sheet = await loadSpriteSheet(SFF, options);
      if (!sheet.ok) throw new Error(sheet.error);
      const sprites = sheet.spriteGroups.flatMap((group) => group.sprites);
      const stage = loaded.stage;
      const index = (stage.elements ?? []).findIndex(
        (el) => el.name === "fire",
      );
      const camera: BGCamera = { x: 0, y: 0, zoom };
      async function drawn(): Promise<{ x: number; y: number }> {
        const opened = await openStage(stage, options);
        if (!opened.ok) throw new Error(opened.error);
        await setStageSprites(opened.handle, sprites, options);
        const result = await drawStage(
          opened.handle,
          0,
          camera,
          GAME_VIEW,
          options,
        );
        if (!result.ok) throw new Error(result.error);
        const layer = (result.layers ?? []).find(
          (candidate) => candidate.index === index,
        );
        if (!layer) throw new Error("the element is not drawn");
        return { x: layer.placement.x, y: layer.placement.y };
      }
      const before = await drawn();
      const frame = stage.animations?.["1"]?.frames[0];
      if (!frame) throw new Error("no frame");
      frame.offsetX = (frame.offsetX ?? 0) + 10;
      frame.offsetY = (frame.offsetY ?? 0) + 7;
      const after = await drawn();
      const element = (stage.elements ?? [])[index];
      const perUnit = viewPixelsPerUnit(stage, element, zoom);

      expect(after.x - before.x).toBeCloseTo(10 * perUnit.x, 3);
      expect(after.y - before.y).toBeCloseTo(7 * perUnit.y, 3);
    });
  }
});
