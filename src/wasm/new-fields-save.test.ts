// What the library reads of [Info], [BGdef] and a layer since stage v0.41
// (backlog item 029), through the app's bridge: displayname, the versions, the
// clear colour, debugbg, positionlink and maskwindow are given by `load`, and an
// edit of one changes its own line and no other.
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { loadStage, resetWasmBridgeForTests, saveStage } from "./bridge.ts";
import type { WasmBridgeOptions } from "./bridge.ts";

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

const DEF = `; kept
[Info]
name = Fields
displayname = Shown
author = Me
mugenversion = 1.1
ikemenversion = 0.99

[BGDef]
spr = stage0.sff
bgclearcolor = 1, 2, 44
debugbg = 1

[BG sky]
type = normal
spriteno = 0,0
start = 0,0

[BG cloud]
type = normal
spriteno = 0,0
start = 10,5
positionlink = 1
maskwindow = -50, 10, 50, 110
`;

const bytesOf = (text: string) => new Uint8Array(Buffer.from(text));

beforeEach(() => {
  resetWasmBridgeForTests();
});

async function load() {
  const loaded = await loadStage(bytesOf(DEF), options);
  if (!loaded.ok) throw new Error(loaded.error);
  return loaded.stage;
}

async function saved(edit: (stage: Awaited<ReturnType<typeof load>>) => void) {
  const stage = await load();
  edit(stage);
  const result = await saveStage(bytesOf(DEF), stage, options);
  if (!result.ok) throw new Error(result.error);
  return Buffer.from(result.bytes).toString("utf-8");
}

function changedLines(text: string): string[] {
  const before = DEF.split("\n");
  const after = text.split("\n");
  return after.filter((line, index) => line !== before[index]);
}

describe("the fields of stage v0.41 through the bridge", () => {
  it("gives what the file writes", async () => {
    const stage = await load();
    const cloud = (stage.elements ?? [])[1];

    expect(stage.displayName).toBe("Shown");
    expect(stage.mugenVersion).toBe("1.1");
    expect(stage.ikemenVersion).toBe("0.99");
    expect(stage.bgDef.clearColor).toEqual({ r: 1, g: 2, b: 44 });
    expect(stage.bgDef.debugBG).toBe(true);
    expect(cloud?.positionLink).toBe(true);
    expect(cloud?.maskWindow).toEqual([-50, 10, 50, 110]);
    expect((stage.elements ?? [])[0]?.maskWindow).toBeNull();
  });

  it("saves the stage untouched byte for byte", async () => {
    expect(await saved(() => {})).toBe(DEF);
  });

  it("changes the line of displayname and no other", async () => {
    const text = await saved((stage) => {
      stage.displayName = "Another";
    });

    expect(changedLines(text)).toEqual(["displayname = Another"]);
  });

  it("changes the lines of the clear colour and debugbg and no other", async () => {
    const text = await saved((stage) => {
      stage.bgDef.clearColor = { r: 9, g: 8, b: 7 };
      stage.bgDef.debugBG = false;
    });

    const lines = text.split("\n");
    expect(lines.some((line) => line.startsWith("bgclearcolor"))).toBe(true);
    expect(text).toMatch(/bgclearcolor\s*=\s*9,\s*8,\s*7/);
    expect(text).not.toMatch(/debugbg\s*=\s*1/);
    expect(text).toContain("; kept");
  });

  it("writes the link and the window of a layer that had none, and reads them back", async () => {
    const stage = await load();
    const sky = (stage.elements ?? [])[0];
    if (sky === undefined) throw new Error("no sky layer");
    sky.positionLink = true;
    sky.maskWindow = [-160, 0, 160, 240];

    const result = await saveStage(bytesOf(DEF), stage, options);
    if (!result.ok) throw new Error(result.error);
    const reloaded = await loadStage(result.bytes, options);
    if (!reloaded.ok) throw new Error(reloaded.error);

    const back = (reloaded.stage.elements ?? [])[0];
    expect(back?.positionLink).toBe(true);
    expect(back?.maskWindow).toEqual([-160, 0, 160, 240]);
  });

  it("takes a window away from a layer that had one", async () => {
    const text = await saved((stage) => {
      const cloud = (stage.elements ?? [])[1];
      if (cloud === undefined) throw new Error("no cloud layer");
      cloud.maskWindow = null;
      cloud.positionLink = false;
    });

    expect(text).not.toMatch(/maskwindow/);
    expect(text).not.toMatch(/positionlink/);
  });
});
