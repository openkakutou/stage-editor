// A new stage as the real module writes it, read the way Ikemen GO reads it
// (stage.go loadStage and readBackGround @ 54d4148a): found by opening a stage
// made in the app in the real program, where it showed no fighter. Ikemen GO
// gives players 1 and 2 no facing unless the file says so, and a fighter with
// no facing is not drawn.
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { GAME_VIEW } from "../viewer/game-view.ts";
import {
  drawStage,
  loadSpriteSheet,
  loadStage,
  openStage,
  resetWasmBridgeForTests,
  saveStage,
  setStageSprites,
} from "../wasm/bridge.ts";
import type { BGElement, StageData } from "../wasm/types.ts";
import { STAGE_TEMPLATES, createBlankStage } from "./new-stage-defaults.ts";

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

beforeEach(() => resetWasmBridgeForTests());

async function textOf(stage: Parameters<typeof saveStage>[1]): Promise<string> {
  const saved = await saveStage(new Uint8Array(0), stage, options);
  if (!saved.ok) throw new Error(saved.error);
  return new TextDecoder().decode(saved.bytes);
}

describe("a new stage, saved, as Ikemen GO reads it", () => {
  it("faces the two fighters at each other: p1facing 1 and p2facing -1 are written", async () => {
    const text = await textOf(createBlankStage());

    expect(text).toMatch(/^p1facing = 1$/m);
    expect(text).toMatch(/^p2facing = -1$/m);
  });

  it("leaves the stage's scale at 1 and writes no start of a fighter that Ikemen GO's default already gives", async () => {
    const text = await textOf(createBlankStage());

    expect(text).toMatch(/^xscale = 1$/m);
    expect(text).toMatch(/^yscale = 1$/m);
    expect(text).not.toMatch(/^p1startx/m);
    expect(text).not.toMatch(/^p3facing/m);
  });

  it("does the same for each starter template", async () => {
    for (const template of STAGE_TEMPLATES) {
      const text = await textOf(template.build());
      expect(text, template.id).toMatch(/^p1facing = 1$/m);
    }
  });
});

describe("a new stage drawn before it is saved and after it is read again (the game reads the file)", () => {
  it("places a layer where the saved file places it: the preview of a stage that was never saved did not know its ground line", async () => {
    const sheet = await loadSpriteSheet(
      new Uint8Array(
        readFileSync(
          path.resolve(
            import.meta.dirname,
            "..",
            "wasm",
            "testdata",
            "v1-basic.sff",
          ),
        ),
      ),
      options,
    );
    if (!sheet.ok) throw new Error(sheet.error);
    const sprites = sheet.spriteGroups.flatMap((group) => group.sprites);
    const stage = createBlankStage();
    stage.bgDef.spriteFile = "v1-basic.sff";
    stage.elements = [
      {
        ...(createBlankStage().elements?.[0] ?? ({} as BGElement)),
        name: "wall",
        type: "normal",
        sprite: { group: 0, image: 0 },
        noSprite: false,
        startX: 0,
        startY: 0,
      } as BGElement,
    ];

    const saved = await saveStage(new Uint8Array(0), stage, options);
    if (!saved.ok) throw new Error(saved.error);
    const reread = await loadStage(saved.bytes, options);
    if (!reread.ok) throw new Error(reread.error);

    const yOf = async (data: StageData): Promise<number> => {
      const opened = await openStage(data, options);
      if (!opened.ok) throw new Error(opened.error);
      await setStageSprites(opened.handle, sprites, options);
      const drawn = await drawStage(
        opened.handle,
        0,
        { x: 0, y: 0, zoom: 1 },
        GAME_VIEW,
        options,
      );
      if (!drawn.ok) throw new Error(drawn.error);
      return (drawn.layers ?? [])[0]?.placement.y ?? Number.NaN;
    };
    expect(await yOf(stage)).toBeCloseTo(await yOf(reread.stage), 6);
  });
});

describe("a new stage and the camera rounding of the game", () => {
  it("is saved with a version that keeps its layers unfloored, as it was previewed", async () => {
    const saved = await saveStage(
      new Uint8Array(0),
      createBlankStage(),
      options,
    );
    if (!saved.ok) throw new Error(saved.error);
    const text = new TextDecoder().decode(saved.bytes);
    const reread = await loadStage(saved.bytes, options);
    if (!reread.ok) throw new Error(reread.error);

    expect(text).toContain("mugenversion = 1.1");
    expect(reread.stage.bgDef.roundPos).toBe(false);
  });
});
