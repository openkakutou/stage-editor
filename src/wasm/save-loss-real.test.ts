// The real stage cvs2london (copy in testdata/real-stages): with the library
// at v0.34 one camera bound changed is one changed line, and findLostContent
// has nothing to report (with v0.33 the file was rewritten and it listed
// [Begin Action 9000], [Music] and 31 comment lines).
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { findLostContent } from "../editor/save-loss.ts";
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

beforeEach(() => {
  resetWasmBridgeForTests();
});

describe("findLostContent on a real stage saved after one change", () => {
  it("reports nothing lost, and one changed line, for an untouched save and for a camera change", async () => {
    const original = new Uint8Array(
      readFileSync(
        path.join(
          import.meta.dirname,
          "testdata",
          "real-stages",
          "cvs2london.def",
        ),
      ),
    );
    const loaded = await loadStage(original, options);
    if (!loaded.ok) throw new Error(loaded.error);

    const untouched = await saveStage(original, loaded.stage, options);
    if (!untouched.ok) throw new Error(untouched.error);
    expect(findLostContent(original, untouched.bytes)).toEqual({
      comments: 0,
      sections: [],
      keys: 0,
    });

    const edited = structuredClone(loaded.stage);
    edited.cameraBounds.left -= 1;
    const saved = await saveStage(original, edited, options);
    if (!saved.ok) throw new Error(saved.error);

    // With the library at v0.34 an edit changes its own line only: nothing is
    // lost, and one line of the file differs.
    expect(findLostContent(original, saved.bytes)).toEqual({
      comments: 0,
      sections: [],
      keys: 0,
    });
    const before = new TextDecoder("latin1").decode(original).split("\n");
    const after = new TextDecoder("latin1").decode(saved.bytes).split("\n");
    expect(after).toHaveLength(before.length);
    const changed = before.flatMap((line, index) =>
      line === after[index] ? [] : [[line, after[index]]],
    );
    expect(changed).toHaveLength(1);
    expect(changed[0]?.[0]).toMatch(/^boundleft\s*=\s*-?\d+/i);
    expect(changed[0]?.[1]).toMatch(/^boundleft\s*=\s*-?\d+/i);
  });
});
