// A stage's [Shadow] and [Reflection] on two real stages of the collection
// (copies in testdata/real-stages, CRLF line ends and comments included): saved
// untouched the file is byte for byte the one read, and one value changed
// patches its own line and nothing else (backlog item 018). cvs2london says it
// is under the MIT licence; dengeki-subway is the file the stage repo's own
// tests use.
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { loadStage, resetWasmBridgeForTests, saveStage } from "./bridge.ts";
import type { WasmBridgeOptions } from "./bridge.ts";
import type { StageData } from "./types.ts";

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

beforeEach(() => {
  resetWasmBridgeForTests();
});

/** 1-based line numbers, read by eye in each copy, of the keys the editor sets. */
interface RealStage {
  file: string;
  shadowIntensity: number;
  shadowColor: number;
  shadowHeight: number;
  shadowFade: number;
  reflectionIntensity: number;
  shadowHeightWas: string;
}

const REAL_STAGES: RealStage[] = [
  {
    file: "cvs2london.def",
    shadowIntensity: 87,
    shadowColor: 88,
    shadowHeight: 89,
    shadowFade: 90,
    reflectionIntensity: 94,
    shadowHeightWas: "yscale = .3",
  },
  {
    file: "dengeki-subway.def",
    shadowIntensity: 87,
    shadowColor: 94,
    shadowHeight: 100,
    shadowFade: 111,
    reflectionIntensity: 117,
    shadowHeightWas: "yscale = .1",
  },
];

function readCopy(file: string): Uint8Array {
  const bytes = readFileSync(
    path.join(import.meta.dirname, "testdata", "real-stages", file),
  );
  return new Uint8Array(bytes);
}

async function load(bytes: Uint8Array): Promise<StageData> {
  const result = await loadStage(bytes, testOptions);
  if (!result.ok) throw new Error(result.error);
  return result.stage;
}

async function save(original: Uint8Array, stage: StageData): Promise<string> {
  const result = await saveStage(original, stage, testOptions);
  if (!result.ok) throw new Error(result.error);
  return new TextDecoder().decode(result.bytes);
}

describe.each(REAL_STAGES)("$file", (real) => {
  it("is saved byte for byte when nothing was changed", async () => {
    const original = readCopy(real.file);
    const stage = await load(original);

    const saved = await save(original, stage);

    expect(saved).toBe(new TextDecoder().decode(original));
  });

  it("patches only the lines of the values changed", async () => {
    const original = readCopy(real.file);
    const stage = await load(original);
    expect(stage.shadow.intensity).toBe(96);
    expect(stage.reflection.intensity).toBe(0);

    stage.shadow.intensity = 100;
    stage.shadow.color = { r: 16, g: 32, b: 48 };
    stage.shadow.yScale = 0.5;
    stage.shadow.fadeEnd = -400;
    stage.shadow.fadeBegin = -100;
    stage.reflection.intensity = 80;
    const saved = await save(original, stage);

    const expected = new TextDecoder().decode(original).split("\r\n");
    expected[real.shadowIntensity - 1] = "intensity = 100";
    expected[real.shadowColor - 1] = "color = 16,32,48";
    expected[real.shadowHeight - 1] = "yscale = 0.5";
    expected[real.shadowFade - 1] = "fade.range = -400,-100";
    expected[real.reflectionIntensity - 1] = "intensity = 80";
    expect(saved.split("\r\n")).toEqual(expected);
  });

  it("patches one line when one value is changed", async () => {
    const original = readCopy(real.file);
    const stage = await load(original);
    stage.shadow.yScale = 0.5;

    const saved = await save(original, stage);

    const expected = new TextDecoder().decode(original).split("\r\n");
    expect(expected[real.shadowHeight - 1]).toBe(real.shadowHeightWas);
    expected[real.shadowHeight - 1] = "yscale = 0.5";
    expect(saved.split("\r\n")).toEqual(expected);
  });
});
