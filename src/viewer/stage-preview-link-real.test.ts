// The link and the window of a layer in the preview, against the real stage
// module (backlog item 029): the preview gives the module the stage as edited
// and draws the places it answers, so `positionlink` and `maskwindow` show as
// soon as the editor writes them into the stage.
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadStage, resetWasmBridgeForTests } from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import type { StageData } from "../wasm/types.ts";
import type { DrawCommand } from "./background-composition.ts";
import { renderStagePreview } from "./stage-preview.ts";

const publicWasmDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
);
const bridgeOptions: WasmBridgeOptions = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(publicWasmDir, "stage.wasm"))),
};
const SFF = new Uint8Array(
  readFileSync(
    path.resolve(import.meta.dirname, "..", "wasm", "testdata", "v1-basic.sff"),
  ),
);

const DEF = `[Info]
name = Link

[BGDef]
spr = stage0.sff

[StageInfo]
localcoord = 320,240
zoffset = 220

[Camera]
boundleft = -180
boundright = 180

[BG sky]
type = normal
spriteno = 0,0
start = 100,40

[BG cloud]
type = normal
spriteno = 0,0
start = 10,5
`;

beforeEach(() => {
  resetWasmBridgeForTests();
});

async function mount(): Promise<{
  stage: StageData;
  plan: () => DrawCommand[];
  redraw: () => Promise<void>;
}> {
  const loaded = await loadStage(
    new Uint8Array(Buffer.from(DEF)),
    bridgeOptions,
  );
  if (!loaded.ok) throw new Error(loaded.error);
  const drawComposition = vi.fn();
  const preview = renderStagePreview(
    document.createElement("div"),
    loaded.stage,
    SFF,
    { bridgeOptions, drawComposition },
  );
  await preview.idle();
  return {
    stage: loaded.stage,
    plan: () => drawComposition.mock.calls.at(-1)?.[1] as DrawCommand[],
    redraw: async () => {
      preview.refresh();
      await preview.idle();
    },
  };
}

function boxOf(plan: DrawCommand[], elementIndex: number): DrawCommand {
  const command = plan.find((entry) => entry.elementIndex === elementIndex);
  if (command === undefined) throw new Error(`layer ${elementIndex} not drawn`);
  return command;
}

describe("the stage preview, against the real module — positionlink and maskwindow (backlog item 029)", () => {
  it("counts the start of a linked layer from the layer it follows, and puts it back when the link is taken off", async () => {
    const { stage, plan, redraw } = await mount();
    const apart = boxOf(plan(), 1).x - boxOf(plan(), 0).x;

    const cloud = (stage.elements ?? [])[1];
    if (cloud === undefined) throw new Error("no cloud layer");
    cloud.positionLink = true;
    await redraw();
    const linked = boxOf(plan(), 1).x - boxOf(plan(), 0).x;

    // `start` 10 from the sky's 100: 90 units left of it when free, 10 right of it when linked.
    expect(apart).toBeLessThan(0);
    expect(linked).toBeGreaterThan(0);
    expect(linked / 10).toBeCloseTo(apart / -90, 5);

    cloud.positionLink = false;
    await redraw();
    expect(boxOf(plan(), 1).x - boxOf(plan(), 0).x).toBeCloseTo(apart, 5);
  });

  it("cuts a layer to its mask window, x counted from the middle of the view, and lifts the cut when the window is taken away", async () => {
    const { stage, plan, redraw } = await mount();
    const whole = boxOf(plan(), 0);
    if (whole.kind !== "sprite") throw new Error("expected a sprite");
    const factor = whole.factor;
    expect(whole.placement.clipW).toBe(320 * factor);

    const sky = (stage.elements ?? [])[0];
    if (sky === undefined) throw new Error("no sky layer");
    sky.maskWindow = [-50, 10, 50, 110];
    await redraw();
    const cut = boxOf(plan(), 0);
    if (cut.kind !== "sprite") throw new Error("expected a sprite");

    expect(cut.placement.clipX).toBe(110 * factor);
    expect(cut.placement.clipY).toBe(10 * factor);
    expect(cut.placement.clipW).toBe(100 * factor);
    expect(cut.placement.clipH).toBe(100 * factor);

    sky.maskWindow = null;
    await redraw();
    const lifted = boxOf(plan(), 0);
    if (lifted.kind !== "sprite") throw new Error("expected a sprite");
    expect(lifted.placement.clipW).toBe(320 * factor);
  });
});
