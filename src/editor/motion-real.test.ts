// The movement fields against the real stage module (backlog item 026): an
// element given a velocity through the editor's own field is drawn further on
// at a later tick, by the velocity times the ticks, and a sine moves it back
// and forth.
import "@openkakutou/web-ui-kit";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { openSection } from "../test-support/sections.ts";
import { GAME_VIEW } from "../viewer/game-view.ts";
import { viewPixelsPerUnit } from "../viewer/stage-drag.ts";
import {
  drawStage,
  loadSpriteSheet,
  loadStage,
  openStage,
  resetWasmBridgeForTests,
  setStageSprites,
} from "../wasm/bridge.ts";
import type { BGElement, StageData } from "../wasm/types.ts";
import { renderElementsEditor } from "./elements-editor.ts";

await initAppI18n();

const publicWasmDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
);
const options = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(publicWasmDir, "stage.wasm"))),
};
const testdata = path.resolve(import.meta.dirname, "..", "wasm", "testdata");
const SAMPLE = readFileSync(path.join(testdata, "sample.def"), "utf-8");
const SFF = new Uint8Array(readFileSync(path.join(testdata, "v1-basic.sff")));

beforeEach(() => resetWasmBridgeForTests());

async function xAt(stage: StageData, tick: number): Promise<number> {
  const sheet = await loadSpriteSheet(SFF, options);
  if (!sheet.ok) throw new Error(sheet.error);
  const opened = await openStage(stage, options);
  if (!opened.ok) throw new Error(opened.error);
  await setStageSprites(
    opened.handle,
    sheet.spriteGroups.flatMap((g) => g.sprites),
    options,
  );
  const drawn = await drawStage(
    opened.handle,
    tick,
    { x: 0, y: 0, zoom: 1 },
    GAME_VIEW,
    options,
  );
  if (!drawn.ok) throw new Error(drawn.error);
  const layer = (drawn.layers ?? []).find((candidate) => candidate.index === 0);
  if (!layer) throw new Error("the element is not drawn");
  return layer.placement.x;
}

async function editedStage(
  field: string,
  first: string,
  second: string,
): Promise<StageData> {
  const loaded = await loadStage(new Uint8Array(Buffer.from(SAMPLE)), options);
  if (!loaded.ok) throw new Error(loaded.error);
  const stage = loaded.stage;
  const root = document.createElement("div");
  renderElementsEditor(root, stage, null, {
    selectedElements: new Set<BGElement>([
      (stage.elements ?? [])[0] as BGElement,
    ]),
    onChange: (command) => command.do(),
  });
  openSection(root, "motion");
  root.querySelector(`[data-field="${field}"]`)?.dispatchEvent(
    new CustomEvent("wuik-change", {
      detail: { first, second },
      bubbles: true,
    }),
  );
  return stage;
}

describe("the movement fields, played by the real module", () => {
  it("a velocity of 2 on X moves the element by 2 view units a tick, 10 ticks on", async () => {
    const stage = await editedStage("velocity", "2", "0");
    const perUnit = viewPixelsPerUnit(
      stage,
      (stage.elements ?? [])[0] as BGElement,
      1,
    ).x;

    const shift = (await xAt(stage, 10)) - (await xAt(stage, 0));

    expect(shift).toBeCloseTo(2 * 10 * perUnit, 3);
  });

  it("a sine of radius 20 over 100 ticks is at its crest a quarter of the way round and back at the start after the loop", async () => {
    const stage = await editedStage("sin.x", "20", "100");
    const perUnit = viewPixelsPerUnit(
      stage,
      (stage.elements ?? [])[0] as BGElement,
      1,
    ).x;

    const start = await xAt(stage, 0);
    const crest = await xAt(stage, 25);
    const back = await xAt(stage, 100);

    expect(crest - start).toBeCloseTo(20 * perUnit, 1);
    expect(back).toBeCloseTo(start, 3);
  });
});
