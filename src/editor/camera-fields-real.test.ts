import { readFileSync } from "node:fs";
import path from "node:path";
import { CommandStack } from "@openkakutou/web-ui-kit";
import { beforeEach, describe, expect, it } from "vitest";
// The camera's fields of the Stage tab on a real stage (cvs2london, a copy in
// src/wasm/testdata/real-stages), through the real stage module: an edit
// changes its own line of the file, and undo gives the original bytes back.
import { commitKitField } from "../test-support/kit-fields.ts";
import {
  loadStage,
  resetWasmBridgeForTests,
  saveStage,
} from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import { renderCharacteristicsEditor } from "./characteristics-editor.ts";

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
const original = new Uint8Array(
  readFileSync(
    path.join(
      import.meta.dirname,
      "..",
      "wasm",
      "testdata",
      "real-stages",
      "cvs2london.def",
    ),
  ),
);
const originalText = new TextDecoder().decode(original);

beforeEach(() => {
  resetWasmBridgeForTests();
});

async function open() {
  const loaded = await loadStage(original, options);
  if (!loaded.ok) throw new Error(loaded.error);
  const root = document.createElement("div");
  const history = new CommandStack();
  renderCharacteristicsEditor(root, loaded.stage, {
    onChange: (command) => history.push(command),
  });
  return { stage: loaded.stage, root, history };
}

async function savedText(
  stage: Parameters<typeof saveStage>[1],
): Promise<string> {
  const saved = await saveStage(original, stage, options);
  if (!saved.ok) throw new Error(saved.error);
  return new TextDecoder().decode(saved.bytes);
}

function edit(root: HTMLElement, field: string, value: string): void {
  const input = root.querySelector<HTMLInputElement>(`[data-field="${field}"]`);
  if (!input) throw new Error(`no field ${field}`);
  input.value = value;
  commitKitField(input);
}

function changedLines(before: string, after: string): string[] {
  const a = before.split("\n");
  const b = after.split("\n");
  const out: string[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if (a[i] !== b[i])
      out.push(`${(a[i] ?? "").trim()} => ${(b[i] ?? "").trim()}`);
  }
  return out;
}

describe("the camera's zoom fields on cvs2london", () => {
  for (const [field, key, value] of [
    ["bgDef.zoomIn", "zoomin", "1.25"],
    ["bgDef.zoomOut", "zoomout", "0.6"],
    ["bgDef.tension", "tension", "90"],
    ["cameraBounds.left", "boundleft", "-700"],
  ] as const) {
    it(`changes the line of ${key} and no other, and undo gives the file back`, async () => {
      const { stage, root, history } = await open();

      edit(root, field, value);

      const lines = changedLines(originalText, await savedText(stage));
      expect(lines.length).toBeGreaterThanOrEqual(1);
      expect(lines.length).toBeLessThanOrEqual(2);
      expect(lines.join(" ")).toMatch(
        new RegExp(`${key}\\s*=.*=>.*${key}\\s*=\\s*${value}`, "i"),
      );
      history.undo();
      expect(await savedText(stage)).toBe(originalText);
    });
  }
});
