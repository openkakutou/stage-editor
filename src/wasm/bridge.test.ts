import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  defaultReflection,
  defaultShadow,
} from "../wizard/new-stage-defaults.ts";
import {
  loadSpriteSheet,
  loadStage,
  resetWasmBridgeForTests,
  saveStage,
} from "./bridge.ts";
import type { WasmBridgeOptions } from "./bridge.ts";
import type { StageData } from "./types.ts";

// The real WASM assets (public/wasm/, gitignored) are fetched via
// `npm run wasm:download -- <version>` before tests run in this
// environment. There is no running dev server under jsdom, so the fetch
// effects are injected as Node-backed stubs instead — see
// character-viewer-web's .vibe/decisions/002-wasm-bridge-loading-and-result-shape.md,
// whose loading strategy this bridge mirrors (via `stage-viewer-web`'s own
// read-only bridge).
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

const testdataDir = path.resolve(import.meta.dirname, "testdata");
function fixture(name: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(testdataDir, name)));
}

const defBytes = fixture("sample.def");
const sffBytes = fixture("v1-basic.sff");

// Wrapped in `new Uint8Array(...)`: under Vitest's jsdom environment,
// TextEncoder is a Node-realm polyfill, so its output otherwise fails
// jsdom-realm `instanceof Uint8Array` checks (including the WASM module's
// own argument validation) despite being a genuine byte buffer.
function textBytes(text: string): Uint8Array {
  return new Uint8Array(new TextEncoder().encode(text));
}

/** Makes one export of the loaded module answer `null`, as Go does after a recovered panic. */
function makeExportReturnNothing(name: string): void {
  const module = (
    globalThis as unknown as {
      OpenKakutouStage: Record<string, (...args: unknown[]) => unknown>;
    }
  ).OpenKakutouStage;
  vi.spyOn(module, name).mockReturnValue(null);
}

beforeEach(() => {
  resetWasmBridgeForTests();
});

describe("loadStage", () => {
  it("loads and instantiates the WASM module and returns a typed stage for valid input", async () => {
    const result = await loadStage(defBytes, testOptions);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok result");

    expect(result.stage.bgDef.spriteFile).toBe("stage0.sff");
    expect(result.stage.bgDef.zOffset).toBe(220);
    expect(result.stage.elements).toHaveLength(2);
  });

  it("maps the stage's name, and reports a missing author as an empty string", async () => {
    const result = await loadStage(defBytes, testOptions);
    if (!result.ok) throw new Error("expected ok result");

    expect(result.stage.name).toBe("Training Room");
    expect(result.stage.author).toBe("");
  });

  it("reads a header that does not close without an error, as Ikemen GO skips it", async () => {
    const result = await loadStage(textBytes("[BGDef\nspr = x\n"), testOptions);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok result");
    expect(result.stage.bgDef.spriteFile).toBe("");
  });

  it("returns a typed error, not a thrown exception, for an argument that is not bytes", async () => {
    const result = await loadStage(
      "[BGDef]" as unknown as Uint8Array,
      testOptions,
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected error result");
    expect(result.error.length).toBeGreaterThan(0);
  });
});

describe("saveStage", () => {
  it("round-trips an unedited stage byte-exact to the original", async () => {
    const loaded = await loadStage(defBytes, testOptions);
    if (!loaded.ok) throw new Error("expected ok result");

    const result = await saveStage(defBytes, loaded.stage, testOptions);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok result");
    expect(new TextDecoder().decode(result.bytes)).toBe(
      new TextDecoder().decode(defBytes),
    );
  });

  it("reflects an edit in the produced .def bytes", async () => {
    const loaded = await loadStage(defBytes, testOptions);
    if (!loaded.ok) throw new Error("expected ok result");

    const edited = {
      ...loaded.stage,
      bgDef: { ...loaded.stage.bgDef, zOffset: 999 },
    };
    const result = await saveStage(defBytes, edited, testOptions);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok result");
    expect(new TextDecoder().decode(result.bytes)).toContain("zoffset = 999");
  });

  it("reflects an edited name and author in the produced .def bytes", async () => {
    const loaded = await loadStage(defBytes, testOptions);
    if (!loaded.ok) throw new Error("expected ok result");

    const edited = {
      ...loaded.stage,
      name: "Renamed Room",
      author: "New Author",
    };
    const result = await saveStage(defBytes, edited, testOptions);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok result");
    const text = new TextDecoder().decode(result.bytes);
    // The library (v0.34) changes the line of a value as the file writes it (name has no quotes in this file) and adds a missing key.
    expect(text).toContain("name = Renamed Room");
    expect(text).toContain('author = "New Author"');
  });

  it("produces output for a brand new stage with no original bytes", async () => {
    const newStage = {
      name: "",
      author: "",
      bgDef: {
        spriteFile: "new.sff",
        localCoordWidth: 320,
        localCoordHeight: 240,
        zOffset: 0,
        zoomOut: 0,
        zoomIn: 0,
        modelFile: "",
        near: 0,
        far: 0,
        fov: 0,
        yShift: 0,
        tension: 50,
      },
      elements: [],
      cameraBounds: { left: 0, right: 0, high: 0, low: 0 },
      stageBoundaries: { left: 0, right: 0, topBound: 0, bottomBound: 0 },
      model: {
        offsetX: 0,
        offsetY: 0,
        offsetZ: 0,
        scaleX: 0,
        scaleY: 0,
        scaleZ: 0,
        environment: "",
        environmentIntensity: 0,
      },
      written3D: {
        modelSection: false,
        modelOffset: false,
        modelScale: false,
        near: false,
        far: false,
        fov: false,
        yShift: false,
      },
      scaling: {
        depthToScreen: 0,
        topZ: 0,
        bottomZ: 0,
        topScale: 0,
        bottomScale: 0,
      },
      playerStartZ: { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0, p7: 0, p8: 0 },
      shadow: defaultShadow(),
      reflection: defaultReflection(),
    };

    const result = await saveStage(new Uint8Array(0), newStage, testOptions);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok result");
    expect(new TextDecoder().decode(result.bytes)).toContain("new.sff");
  });

  it("saves over an original whose header does not close, as the library reads it", async () => {
    const original = textBytes("[BGDef\nspr = x\n");
    const loaded = await loadStage(defBytes, testOptions);
    if (!loaded.ok) throw new Error("expected ok result");

    const result = await saveStage(original, loaded.stage, testOptions);

    expect(result.ok).toBe(true);
  });

  it("returns a typed error, not a thrown exception, for an edited stage that is not JSON", async () => {
    const result = await saveStage(
      defBytes,
      undefined as unknown as StageData,
      testOptions,
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected error result");
    expect(result.error.length).toBeGreaterThan(0);
  });

  it("still works on a later call after a prior save call errored", async () => {
    const loaded = await loadStage(defBytes, testOptions);
    if (!loaded.ok) throw new Error("expected ok result");

    const errorResult = await saveStage(
      defBytes,
      undefined as unknown as StageData,
      testOptions,
    );
    expect(errorResult.ok).toBe(false);

    const okResult = await saveStage(defBytes, loaded.stage, testOptions);
    expect(okResult.ok).toBe(true);
  });
});

describe("loadSpriteSheet", () => {
  it("returns typed sprite groups with each sprite's size and axis for a valid sheet", async () => {
    const result = await loadSpriteSheet(sffBytes, testOptions);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("expected ok result");
    expect(result.spriteGroups).toEqual([
      {
        index: 0,
        sprites: [
          {
            group: 0,
            image: 0,
            width: 57,
            height: 103,
            axisX: 25,
            axisY: 99,
            palette: 0,
          },
        ],
      },
    ]);
  });

  it("returns a typed error instead of throwing when the bytes are malformed", async () => {
    const result = await loadSpriteSheet(
      textBytes("this is not a valid .sff file"),
      testOptions,
    );

    expect(result.ok).toBe(false);
    if (result.ok) throw new Error("expected an error result");
    expect(result.error.length).toBeGreaterThan(0);
  });
});

describe("a module export that answers null after an internal error", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("makes loadStage return a typed error", async () => {
    await loadStage(defBytes, testOptions);
    makeExportReturnNothing("load");

    const result = await loadStage(defBytes, testOptions);

    expect(result.ok).toBe(false);
  });

  it("makes saveStage return a typed error", async () => {
    const loaded = await loadStage(defBytes, testOptions);
    if (!loaded.ok) throw new Error("expected ok result");
    makeExportReturnNothing("save");

    const result = await saveStage(defBytes, loaded.stage, testOptions);

    expect(result.ok).toBe(false);
  });

  it("makes loadSpriteSheet return a typed error", async () => {
    await loadStage(defBytes, testOptions);
    makeExportReturnNothing("loadSpriteSheet");

    const result = await loadSpriteSheet(sffBytes, testOptions);

    expect(result.ok).toBe(false);
  });
});
