// The `stage` library reads some keys with a default other than 0 or null
// (Ikemen GO's own: a layer's scale is 1, the camera tension 50...). A stage or
// a layer the editor builds itself must carry the same values, or the library
// writes the zero it was given (`scalestart = 0,0`: a layer drawn with no
// size, backlog item 017). These tests read the defaults from the library, so
// one it gains later and the editor does not know fails here.
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { blankElement } from "../editor/elements-editor.ts";
import {
  STAGE_TEMPLATES,
  createBlankStage,
} from "../wizard/new-stage-defaults.ts";
import { loadStage, resetWasmBridgeForTests, saveStage } from "./bridge.ts";
import type { WasmBridgeOptions } from "./bridge.ts";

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

function textBytes(text: string): Uint8Array {
  return new Uint8Array(new TextEncoder().encode(text));
}

beforeEach(() => {
  resetWasmBridgeForTests();
});

/** Every leaf of `value`, by dotted path, that is not 0, null, false, "" or an empty list. */
function nonZeroLeaves(value: unknown, prefix = ""): Map<string, unknown> {
  const leaves = new Map<string, unknown>();
  const isEmpty =
    value === 0 ||
    value === null ||
    value === false ||
    value === "" ||
    (Array.isArray(value) && value.length === 0);
  if (isEmpty) return leaves;
  if (typeof value === "object") {
    for (const [key, child] of Object.entries(value as object)) {
      const path = prefix === "" ? key : `${prefix}.${key}`;
      for (const [leafPath, leaf] of nonZeroLeaves(child, path)) {
        leaves.set(leafPath, leaf);
      }
    }
    return leaves;
  }
  leaves.set(prefix, value);
  return leaves;
}

function leafAt(value: unknown, dotted: string): unknown {
  let current = value;
  for (const key of dotted.split(".")) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

async function loadMinimal(def: string): Promise<Record<string, unknown>> {
  const result = await loadStage(textBytes(def), testOptions);
  if (!result.ok) throw new Error(result.error);
  return result.stage as unknown as Record<string, unknown>;
}

const MINIMAL_STAGE = "[BGDef]\nspr = a.sff\n";
const MINIMAL_ELEMENT = `${MINIMAL_STAGE}\n[BG x]\ntype = normal\nspriteno = 0,0\n`;

// What the library reads differently from a value built in code, and why.
const ELEMENT_EXCEPTIONS: Record<string, string> = {
  roundPos:
    "a file with no version floors the camera in Ikemen GO; a new stage is saved with mugenversion 1.1 and is previewed unfloored",
  name: "the user's own text",
  noSprite:
    "true when a read element had no spriteno; an element built in code has one (stage serializer.go:703)",
  noAction:
    "true when a read element had no actionno; an element built in code has one (stage serializer.go:723)",
};
const STAGE_EXCEPTIONS: Record<string, string> = {
  "bgDef.roundPos":
    "a file with no version floors the camera in Ikemen GO; a new stage is saved with mugenversion 1.1 and is previewed unfloored",
  "bgDef.spriteFile": "the user's own text",
  "playerStarts.partnerSpacing":
    "an all-zero playerStarts keeps Ikemen GO's defaults (stage serializer.go:503-507)",
  "playerStarts.players.0.x": "same: playerStarts is left whole as zero",
  "playerStarts.players.1.x": "same: playerStarts is left whole as zero",
};

describe("what the library reads with a default other than 0 or null", () => {
  it("is carried by a new stage for every stage-level key", async () => {
    const loaded = await loadMinimal(MINIMAL_STAGE);
    const blank = createBlankStage();

    const missing: string[] = [];
    for (const [dotted, value] of nonZeroLeaves(loaded)) {
      if (dotted in STAGE_EXCEPTIONS) continue;
      if (dotted.startsWith("elements")) continue;
      if (leafAt(blank, dotted) !== value) {
        missing.push(`${dotted} = ${JSON.stringify(value)}`);
      }
    }

    expect(missing).toEqual([]);
  });

  it("is carried by a layer added in the editor for every layer key", async () => {
    const loaded = await loadMinimal(MINIMAL_ELEMENT);
    const element = (loaded.elements as unknown[])[0];
    const added = blankElement();

    const missing: string[] = [];
    for (const [dotted, value] of nonZeroLeaves(element)) {
      if (dotted in ELEMENT_EXCEPTIONS) continue;
      if (leafAt(added, dotted) !== value) {
        missing.push(`${dotted} = ${JSON.stringify(value)}`);
      }
    }

    expect(missing).toEqual([]);
  });

  it("is carried by the layers of every wizard template, but for the values the template sets", async () => {
    const loaded = await loadMinimal(MINIMAL_ELEMENT);
    const element = (loaded.elements as unknown[])[0];
    const setByTemplate = ["deltaX", "deltaY", "type", "layerNo"];

    const missing: string[] = [];
    for (const template of STAGE_TEMPLATES) {
      for (const layer of template.build().elements ?? []) {
        for (const [dotted, value] of nonZeroLeaves(element)) {
          if (dotted in ELEMENT_EXCEPTIONS) continue;
          if (setByTemplate.includes(dotted)) continue;
          if (leafAt(layer, dotted) !== value) {
            missing.push(`${template.id} ${layer.name}: ${dotted}`);
          }
        }
      }
    }

    expect(missing).toEqual([]);
  });
});

describe("a stage saved with a layer added in the editor", () => {
  it("reads back with the layer's scale at 1 and not 0, so Ikemen GO draws it", async () => {
    const stage = createBlankStage();
    stage.bgDef.spriteFile = "a.sff";
    stage.elements = [
      { ...blankElement(), name: "added", sprite: { group: 0, image: 0 } },
    ];

    const saved = await saveStage(new Uint8Array(), stage, testOptions);
    if (!saved.ok) throw new Error(saved.error);
    const text = new TextDecoder().decode(saved.bytes);

    expect(text).not.toContain("scalestart = 0,0");
    expect(text).not.toMatch(/^xscale = 0,0$/m);
    const reloaded = await loadStage(saved.bytes, testOptions);
    if (!reloaded.ok) throw new Error(reloaded.error);
    expect(reloaded.stage.elements?.[0]).toMatchObject({
      name: "added",
      scaleStartX: 1,
      scaleStartY: 1,
      xScaleTop: 1,
      xScaleBottom: 1,
    });
  });
});

describe("a new stage saved as it is", () => {
  it("has neither a [Shadow] nor a [Reflection] section, as it sets neither", async () => {
    const stage = createBlankStage();
    stage.bgDef.spriteFile = "a.sff";

    const saved = await saveStage(new Uint8Array(), stage, testOptions);
    if (!saved.ok) throw new Error(saved.error);
    const text = new TextDecoder().decode(saved.bytes);

    expect(text).not.toMatch(/\[Shadow\]/i);
    expect(text).not.toMatch(/\[Reflection\]/i);
  });
});
