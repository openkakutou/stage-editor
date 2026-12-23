// An element added in the editor must save: since the stage library v0.34 an
// edit is written as its own lines and refused, with the field named, when the
// saved text would not read back as the element says. Run on the real module
// against a real stage (Training, copy in testdata/real-stages is not
// needed: sample.def is the smallest real file the other bridge tests use).
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  loadStage,
  resetWasmBridgeForTests,
  saveStage,
} from "../wasm/bridge.ts";
import type { BGElement, StageData } from "../wasm/types.ts";
import {
  STAGE_TEMPLATES,
  createBlankStage,
} from "../wizard/new-stage-defaults.ts";
import { blankElement, renderElementsEditor } from "./elements-editor.ts";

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
const original = new Uint8Array(
  readFileSync(
    path.join(
      import.meta.dirname,
      "..",
      "wasm",
      "testdata",
      "real-stages",
      "dengeki-subway.def",
    ),
  ),
);

beforeEach(() => {
  resetWasmBridgeForTests();
});

async function loaded(): Promise<StageData> {
  const result = await loadStage(original, options);
  if (!result.ok) throw new Error(result.error);
  return result.stage;
}

async function saveError(stage: StageData): Promise<string | null> {
  const result = await saveStage(original, stage, options);
  return result.ok ? null : result.error;
}

describe("an element added in the editor", () => {
  it("saves as a normal element", async () => {
    const stage = await loaded();
    stage.elements = [...(stage.elements ?? []), blankElement()];

    expect(await saveError(stage)).toBeNull();
  });

  it("saves after its type is switched to anim, and after switching back", async () => {
    const stage = await loaded();
    const added = blankElement();
    stage.elements = [...(stage.elements ?? []), added];
    const root = document.createElement("div");
    const select = (type: string): void => {
      renderElementsEditor(root, stage, [], {
        selectedElements: new Set([added]),
      });
      const typeSelect = root.querySelector<HTMLSelectElement>(
        '[data-field="type"]',
      );
      if (!typeSelect) throw new Error("no type select");
      typeSelect.value = type;
      typeSelect.dispatchEvent(new Event("change"));
    };

    select("anim");
    expect(await saveError(stage)).toBeNull();

    select("normal");
    expect(await saveError(stage)).toBeNull();
    // Back to a normal element, its sprite is still "not assigned", not a sprite 0,0 it never had.
    expect(added.sprite).toEqual({ group: -1, image: -1 });
  });

  it("goes back to what it was when the type switch is undone", async () => {
    const stage = await loaded();
    const added: BGElement = blankElement();
    stage.elements = [...(stage.elements ?? []), added];
    const commands: { undo(): void; do(): void }[] = [];
    const root = document.createElement("div");
    renderElementsEditor(root, stage, [], {
      selectedElements: new Set([added]),
      onChange: (command) => commands.push(command),
    });
    const typeSelect = root.querySelector<HTMLSelectElement>(
      '[data-field="type"]',
    );
    if (!typeSelect) throw new Error("no type select");
    typeSelect.value = "anim";
    typeSelect.dispatchEvent(new Event("change"));

    commands[0]?.undo();

    expect(added.type).toBe("normal");
    expect(added.sprite).toEqual({ group: -1, image: -1 });
    expect(added.noSprite).toBeUndefined();
  });
});

describe("a stage made by the New Stage Wizard", () => {
  it("saves, blank and from each template, with no original file", async () => {
    const stages = [
      createBlankStage(),
      ...STAGE_TEMPLATES.map((template) => template.build()),
    ];
    for (const stage of stages) {
      const result = await saveStage(new Uint8Array(), stage, options);
      expect(result.ok).toBe(true);
    }
  });
});
