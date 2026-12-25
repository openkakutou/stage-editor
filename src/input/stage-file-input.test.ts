import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { resetWasmBridgeForTests } from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import type { GatheredFile } from "./folder-entries.ts";
import {
  loadStageFromChosenEntry,
  loadStageFromFolderFiles,
  resolveCandidates,
} from "./stage-file-input.ts";

const publicWasmDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
);
const testBridgeOptions: WasmBridgeOptions = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(publicWasmDir, "stage.wasm"))),
};

const testdataDir = path.resolve(import.meta.dirname, "..", "wasm", "testdata");
const sampleDefBytes = new Uint8Array(
  readFileSync(path.join(testdataDir, "sample.def")),
);

function gathered(
  name: string,
  relativePath: string,
  bytes: Uint8Array,
): GatheredFile {
  return {
    file: new File([bytes as BufferSource], name),
    relativePath,
  };
}

function defFile(name: string, relativePath = name): GatheredFile {
  return gathered(name, relativePath, sampleDefBytes);
}

function sffFile(name: string, relativePath = name): GatheredFile {
  // sample.def's [BGDef] "spr" references "stage0.sff" — content is never
  // decoded by this item (that's a later WASM capability), so arbitrary
  // bytes are enough to exercise name resolution and byte pass-through.
  return gathered(name, relativePath, new Uint8Array([1, 2, 3, 4]));
}

beforeEach(() => {
  resetWasmBridgeForTests();
});

describe("resolveCandidates", () => {
  it("reports no-files for an empty folder", () => {
    expect(resolveCandidates([])).toEqual({ status: "no-files" });
  });

  it("reports no-candidate when nothing looks like a .def file", () => {
    const result = resolveCandidates([sffFile("stage0.sff")]);
    expect(result).toEqual({ status: "no-candidate" });
  });

  it("auto-resolves the single .def candidate", () => {
    const entry = defFile("stage.def");
    const result = resolveCandidates([entry, sffFile("stage0.sff")]);
    expect(result).toEqual({ status: "success", entry });
  });

  it("asks the user to pick when several .def files are present", () => {
    const a = defFile("stage.def");
    const b = defFile("alt.def");
    const result = resolveCandidates([a, b]);
    expect(result).toEqual({
      status: "needs-selection",
      candidates: [a, b],
    });
  });
});

describe("loadStageFromFolderFiles — nominal path", () => {
  it("loads the stage and resolves the referenced sprite sheet by exact name", async () => {
    const def = defFile("stage.def");
    const sff = sffFile("stage0.sff");

    const result = await loadStageFromFolderFiles([def, sff], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.fileName).toBe("stage.def");
    expect(result.stage.bgDef.spriteFile).toBe("stage0.sff");
    expect(result.sffFileName).toBe("stage0.sff");
    expect(result.sffBytes).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  it("resolves the referenced sprite sheet from a nested subfolder", async () => {
    const def = defFile("stage.def");
    const sff = sffFile("stage0.sff", "sprites/stage0.sff");

    const result = await loadStageFromFolderFiles([def, sff], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.sffRelativePath).toBe("sprites/stage0.sff");
  });

  it("falls back to a case-insensitive match when no exact name matches", async () => {
    const def = defFile("stage.def");
    const sff = sffFile("STAGE0.SFF");

    const result = await loadStageFromFolderFiles([def, sff], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.sffFileName).toBe("STAGE0.SFF");
  });

  it("prefers an exact-case match over a differently-cased one when both exist", async () => {
    const def = defFile("stage.def");
    const exact = sffFile("stage0.sff", "a/stage0.sff");
    const differentCase = sffFile("STAGE0.SFF", "b/STAGE0.SFF");

    const result = await loadStageFromFolderFiles([def, differentCase, exact], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.sffRelativePath).toBe("a/stage0.sff");
  });
});

describe("loadStageFromFolderFiles — candidate resolution passthrough", () => {
  it("returns no-files for an empty folder", async () => {
    const result = await loadStageFromFolderFiles([], {
      bridgeOptions: testBridgeOptions,
    });
    expect(result).toEqual({ status: "no-files" });
  });

  it("returns no-candidate when no .def file is present", async () => {
    const result = await loadStageFromFolderFiles([sffFile("stage0.sff")], {
      bridgeOptions: testBridgeOptions,
    });
    expect(result).toEqual({ status: "no-candidate" });
  });

  it("returns needs-selection without reading anything when several .def files are present", async () => {
    const a = defFile("stage.def");
    const b = defFile("alt.def");
    const result = await loadStageFromFolderFiles([a, b], {
      bridgeOptions: testBridgeOptions,
    });
    expect(result).toEqual({ status: "needs-selection", candidates: [a, b] });
  });
});

describe("loadStageFromChosenEntry — error paths", () => {
  it("reads a .def whose header does not close as a stage with no sprite sheet, as the library does", async () => {
    const unclosed = gathered(
      "stage.def",
      "stage.def",
      new Uint8Array(new TextEncoder().encode("[BGDef\nspr = x\n")),
    );

    const result = await loadStageFromChosenEntry(unclosed, [unclosed], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result).toEqual({
      status: "sprite-not-found",
      fileName: "stage.def",
      referencedName: "",
    });
  });

  it("returns a typed parse-error when the module refuses what it is given, not a thrown exception", async () => {
    const def = defFile("stage.def");

    const result = await loadStageFromChosenEntry(def, [def], {
      bridgeOptions: testBridgeOptions,
      readFileBytes: async () => "[BGDef]" as unknown as Uint8Array,
    });

    expect(result.status).toBe("parse-error");
    if (result.status !== "parse-error")
      throw new Error("expected parse-error");
    expect(result.message.length).toBeGreaterThan(0);
  });

  it("returns a typed read-error when the .def bytes can't be read", async () => {
    const def = defFile("stage.def");

    const result = await loadStageFromChosenEntry(def, [def], {
      bridgeOptions: testBridgeOptions,
      readFileBytes: async () => {
        throw new Error("disk error");
      },
    });

    expect(result).toEqual({
      status: "read-error",
      fileName: "stage.def",
      message: "disk error",
    });
  });

  it("reports the exact referenced name when the sprite sheet is nowhere in the folder", async () => {
    const def = defFile("stage.def");

    const result = await loadStageFromChosenEntry(def, [def], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result).toEqual({
      status: "sprite-not-found",
      fileName: "stage.def",
      referencedName: "stage0.sff",
    });
  });

  it("reports a named (empty) reference when the stage has no sprite sheet key at all", async () => {
    // A zero-value Stage is valid per `stage`'s own docs — a `.def` with no
    // [BGDef] "spr" key parses successfully with an empty spriteFile,
    // rather than erroring. Nothing was actually referenced to resolve.
    const bare = gathered(
      "stage.def",
      "stage.def",
      new Uint8Array(new TextEncoder().encode("[Info]\nname = Bare Stage\n")),
    );

    const result = await loadStageFromChosenEntry(bare, [bare], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result).toEqual({
      status: "sprite-not-found",
      fileName: "stage.def",
      referencedName: "",
    });
  });

  it("reports ambiguity when more than one file matches the referenced name", async () => {
    const def = defFile("stage.def");
    const first = sffFile("stage0.sff", "a/stage0.sff");
    const second = sffFile("stage0.sff", "b/stage0.sff");

    const result = await loadStageFromChosenEntry(def, [def, first, second], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result).toEqual({
      status: "sprite-ambiguous",
      fileName: "stage.def",
      referencedName: "stage0.sff",
      candidates: [first, second],
    });
  });

  it("returns a typed sprite-read-error when the resolved sprite file's bytes can't be read", async () => {
    const def = defFile("stage.def");
    const sff = sffFile("stage0.sff");

    const result = await loadStageFromChosenEntry(def, [def, sff], {
      bridgeOptions: testBridgeOptions,
      readFileBytes: async (file) => {
        if (file.name === "stage0.sff") throw new Error("disk error");
        return sampleDefBytes;
      },
    });

    expect(result).toEqual({
      status: "sprite-read-error",
      fileName: "stage.def",
      sffFileName: "stage0.sff",
      message: "disk error",
    });
  });
});

describe("loadStageFromChosenEntry — the 3D model and its lighting file", () => {
  const modelDefBytes = new Uint8Array(
    readFileSync(path.join(testdataDir, "real-stages", "cvs2london.def")),
  );
  const lightingDefBytes = new TextEncoder().encode(
    "[BGdef]\nspr = stage0.sff\nmodel = city.glb\n\n[Model]\nenvironment = sky/Dusk.hdr\n",
  );

  it("reads the model the stage names, and nothing for a lighting file it does not name", async () => {
    const def = gathered("cvs2london.def", "cvs2london.def", modelDefBytes);
    const sff = gathered(
      "cvs2london.sff",
      "cvs2london.sff",
      new Uint8Array([1]),
    );
    const glb = gathered(
      "cvs2london.glb",
      "models/cvs2london.glb",
      new Uint8Array([7, 8, 9]),
    );

    const result = await loadStageFromChosenEntry(def, [def, sff, glb], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.modelBytes).toEqual(new Uint8Array([7, 8, 9]));
    expect(result.environmentBytes).toBeNull();
  });

  it("reads the lighting file by its base name, whatever folder the .def names, and finds a differently cased file", async () => {
    const def = gathered("stage.def", "stage.def", lightingDefBytes);
    const sff = sffFile("stage0.sff");
    const glb = gathered("City.GLB", "City.GLB", new Uint8Array([5]));
    const hdr = gathered("dusk.hdr", "env/dusk.hdr", new Uint8Array([6, 6]));

    const result = await loadStageFromChosenEntry(def, [def, sff, glb, hdr], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.modelBytes).toEqual(new Uint8Array([5]));
    expect(result.environmentBytes).toEqual(new Uint8Array([6, 6]));
  });

  it("still opens the stage when the model file is not in the folder", async () => {
    const def = gathered("cvs2london.def", "cvs2london.def", modelDefBytes);
    const sff = gathered(
      "cvs2london.sff",
      "cvs2london.sff",
      new Uint8Array([1]),
    );

    const result = await loadStageFromChosenEntry(def, [def, sff], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.modelBytes).toBeNull();
  });

  it("still opens the stage when the model file is named by two files, or cannot be read", async () => {
    const def = gathered("cvs2london.def", "cvs2london.def", modelDefBytes);
    const sff = gathered(
      "cvs2london.sff",
      "cvs2london.sff",
      new Uint8Array([1]),
    );
    const first = gathered(
      "cvs2london.glb",
      "a/cvs2london.glb",
      new Uint8Array([1]),
    );
    const second = gathered(
      "cvs2london.glb",
      "b/cvs2london.glb",
      new Uint8Array([2]),
    );

    const ambiguous = await loadStageFromChosenEntry(
      def,
      [def, sff, first, second],
      { bridgeOptions: testBridgeOptions },
    );
    const unreadable = await loadStageFromChosenEntry(def, [def, sff, first], {
      bridgeOptions: testBridgeOptions,
      readFileBytes: async (file) => {
        if (file.name.endsWith(".glb")) throw new Error("disk error");
        return file.name.endsWith(".def") ? modelDefBytes : new Uint8Array([1]);
      },
    });

    for (const result of [ambiguous, unreadable]) {
      expect(result.status).toBe("success");
      if (result.status !== "success") throw new Error("expected success");
      expect(result.modelBytes).toBeNull();
    }
  });

  it("reads no model for a 2D stage, even when the folder holds a .glb", async () => {
    const def = defFile("stage.def");
    const sff = sffFile("stage0.sff");
    const glb = gathered("other.glb", "other.glb", new Uint8Array([1]));

    const result = await loadStageFromChosenEntry(def, [def, sff, glb], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.modelBytes).toBeNull();
    expect(result.environmentBytes).toBeNull();
  });
});

describe("loadStageFromChosenEntry — the music", () => {
  const musicDef = new TextEncoder().encode(
    "[BGdef]\nspr = stage0.sff\n\n[Music]\nbgmusic = sound/fight.ogg\n",
  );

  it("reads the music the stage names, found by its base name in the folder", async () => {
    const def = gathered("stage.def", "stage.def", musicDef);
    const sff = sffFile("stage0.sff");
    const ogg = gathered(
      "Fight.OGG",
      "music/Fight.OGG",
      new Uint8Array([4, 2]),
    );

    const result = await loadStageFromChosenEntry(def, [def, sff, ogg], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.musicBytes).toEqual(new Uint8Array([4, 2]));
  });

  it("opens the stage with no music bytes when the file is not there", async () => {
    const def = gathered("stage.def", "stage.def", musicDef);
    const sff = sffFile("stage0.sff");

    const result = await loadStageFromChosenEntry(def, [def, sff], {
      bridgeOptions: testBridgeOptions,
    });

    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error("expected success");
    expect(result.musicBytes).toBeNull();
  });
});
