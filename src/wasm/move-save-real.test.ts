// Moving an element on the stage changes its `start`: the saved file differs
// from the original by that element's `start` line only, on real stages of the
// ikemen-quick-versus corpus (skipped where the corpus is not checked out).
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { loadStage, resetWasmBridgeForTests, saveStage } from "./bridge.ts";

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
const corpus = path.join(
  os.homedir(),
  "workspace",
  "ikemen-quick-versus",
  "stages",
);

const STAGES = [
  ["Training", "Training/Training.def"],
  ["EXShadowPokemonGym", "EXShadowPokemonGym/EXShadowPokemonGym.def"],
  ["Church Beach", "Church Beach/Church Beach.def"],
] as const;

beforeEach(() => {
  resetWasmBridgeForTests();
});

describe("a moved element saved on a real stage", () => {
  for (const [name, relative] of STAGES) {
    const file = path.join(corpus, relative);
    it.skipIf(!existsSync(file))(
      `${name}: only the element's start line differs`,
      async () => {
        const original = new Uint8Array(readFileSync(file));
        const loaded = await loadStage(original, options);
        if (!loaded.ok) throw new Error(loaded.error);
        const edited = structuredClone(loaded.stage);
        const element = (edited.elements ?? [])[0];
        if (!element) throw new Error("no element");
        element.startX += 7;
        element.startY -= 3;

        const saved = await saveStage(original, edited, options);
        if (!saved.ok) throw new Error(saved.error);

        const before = Buffer.from(original).toString("utf-8").split(/\r?\n/);
        const after = Buffer.from(saved.bytes).toString("utf-8").split(/\r?\n/);
        const removed = before.filter((line) => !after.includes(line));
        const added = after.filter((line) => !before.includes(line));
        expect(added).toHaveLength(1);
        expect(added[0]).toMatch(/^\s*start\s*=/i);
        expect(removed.length).toBeLessThanOrEqual(1);
        for (const line of removed) expect(line).toMatch(/^\s*start\s*=/i);
      },
    );
  }
});
