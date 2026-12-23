// An element read without `spriteno` carries `noSprite: true`; the `stage`
// library writes its sprite only when `noSprite` is cleared or the sprite is
// not 0,0 (backlog item 016). These tests go through the real WASM module:
// read a file, choose a sprite in the editor, save, read the result again.
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  loadStage,
  resetWasmBridgeForTests,
  saveStage,
} from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import type { SpriteGroup, StageData } from "../wasm/types.ts";
import { renderElementsEditor } from "./elements-editor.ts";

const publicWasmDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
);
const testOptions: WasmBridgeOptions = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(publicWasmDir, "stage.wasm"))),
};

const SPRITELESS_DEF = new Uint8Array(
  new TextEncoder().encode(
    "[BGDef]\nspr = a.sff\n\n[BG x]\ntype = normal\nstart = 3,4\n",
  ),
);

const spriteGroups: SpriteGroup[] = [
  {
    index: 0,
    sprites: [
      {
        group: 0,
        image: 0,
        width: 1,
        height: 1,
        axisX: 0,
        axisY: 0,
        palette: 0,
      },
      {
        group: 1,
        image: 0,
        width: 1,
        height: 1,
        axisX: 0,
        axisY: 0,
        palette: 0,
      },
    ],
  },
];

async function load(): Promise<StageData> {
  const result = await loadStage(SPRITELESS_DEF, testOptions);
  if (!result.ok) throw new Error(result.error);
  return result.stage;
}

async function saveAndReload(stage: StageData) {
  const saved = await saveStage(SPRITELESS_DEF, stage, testOptions);
  if (!saved.ok) throw new Error(saved.error);
  const reloaded = await loadStage(saved.bytes, testOptions);
  if (!reloaded.ok) throw new Error(reloaded.error);
  return reloaded.stage.elements?.[0];
}

function chooseInRow(stage: StageData, value: string): void {
  const root = document.createElement("div");
  renderElementsEditor(root, stage, spriteGroups, {
    selectedElements: new Set(stage.elements ?? []),
  });
  const select = root.querySelector<HTMLSelectElement>('[data-field="sprite"]');
  if (!select) throw new Error("no sprite select");
  select.value = value;
  select.dispatchEvent(new Event("change"));
}

beforeEach(() => {
  resetWasmBridgeForTests();
});

describe("a sprite chosen for an element read without spriteno", () => {
  it("is saved when it is 0,0", async () => {
    const stage = await load();
    expect(stage.elements?.[0]).toMatchObject({ noSprite: true });

    chooseInRow(stage, "0,0");

    const reloaded = await saveAndReload(stage);
    expect(reloaded).toMatchObject({
      noSprite: false,
      sprite: { group: 0, image: 0 },
    });
  });

  it("is saved when it is another sprite", async () => {
    const stage = await load();

    chooseInRow(stage, "1,0");

    const reloaded = await saveAndReload(stage);
    expect(reloaded).toMatchObject({
      noSprite: false,
      sprite: { group: 1, image: 0 },
    });
  });

  it("is saved when it comes from the batch sprite reassignment", async () => {
    const stage = await load();
    const root = document.createElement("div");
    // The batch fields show from two selected elements on.
    const first = stage.elements?.[0];
    if (!first) throw new Error("no element");
    stage.elements = [first, structuredClone(first)];
    renderElementsEditor(root, stage, spriteGroups, {
      selectedElements: new Set(stage.elements),
    });
    const batch = root.querySelector<HTMLSelectElement>(
      '[data-field="batch-sprite"]',
    );
    if (!batch) throw new Error("no batch sprite field");
    batch.value = "0,0";
    batch.dispatchEvent(new Event("change"));
    root
      .querySelector('[data-action="apply-sprite"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    const reloaded = await saveAndReload(stage);
    expect(reloaded).toMatchObject({
      noSprite: false,
      sprite: { group: 0, image: 0 },
    });
  });

  it("is dropped again when the choice is undone", async () => {
    const stage = await load();
    const root = document.createElement("div");
    const commands: { undo: () => void }[] = [];
    renderElementsEditor(root, stage, spriteGroups, {
      selectedElements: new Set(stage.elements ?? []),
      onChange: (command) => commands.push(command),
    });
    const select = root.querySelector<HTMLSelectElement>(
      '[data-field="sprite"]',
    );
    if (!select) throw new Error("no sprite select");
    select.value = "0,0";
    select.dispatchEvent(new Event("change"));

    commands[0].undo();

    const reloaded = await saveAndReload(stage);
    expect(reloaded).toMatchObject({ noSprite: true });
  });

  it("leaves noSprite as read when the element's sprite is not touched", async () => {
    const stage = await load();
    const element = stage.elements?.[0];
    if (!element) throw new Error("no element");
    element.startX = 9;

    const reloaded = await saveAndReload(stage);
    expect(reloaded).toMatchObject({ noSprite: true, startX: 9 });
  });
});
