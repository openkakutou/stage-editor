// A new stage's file holds what the author chose and what the format demands;
// every other key it writes must be what Ikemen GO reads when the key is absent
// (src/stage.go and src/camera.go @ 54d4148a, the lines are named below), so
// that no zero stands where the game's default is not zero. A stage given a
// model, made black in the real program by `[Scaling]` zeros, is the case this
// was written for.

import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { numbersFor, writeNumbers } from "../editor/model-editor.ts";
import { resetWasmBridgeForTests, saveStage } from "../wasm/bridge.ts";
import { createBlankStage } from "./new-stage-defaults.ts";

const dir = path.resolve(import.meta.dirname, "..", "..", "public", "wasm");
const options = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(dir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(dir, "stage.wasm"))),
};

/** What Ikemen GO reads for an absent key, and where. */
const ABSENT: Record<string, string> = {
  "stageinfo.localcoord": "320,240", // camera.go:79
  "stageinfo.xscale": "1", // stage.go:1299
  "stageinfo.yscale": "1", // stage.go:1304
  "camera.startx": "0", // camera.go (zero value)
  "camera.starty": "0",
  "camera.tension": "50", // camera.go:85
  "camera.zoomout": "1", // camera.go:88
  "camera.zoomin": "1", // camera.go:88
  "camera.near": "0.1", // camera.go:91
  "camera.far": "10000", // camera.go:91
  "camera.fov": "40", // camera.go:91
  "camera.yshift": "0", // camera.go:91
  "playerinfo.leftbound": "-1000", // stage.go:1147
  "playerinfo.rightbound": "1000", // stage.go:1148
  "playerinfo.topbound": "0", // stage.go:1135 (zero value)
  "playerinfo.botbound": "0",
  "scaling.depthtoscreen": "1", // camera.go:90
  "scaling.topz": "0",
  "scaling.botz": "0",
  "scaling.topscale": "1",
  "scaling.botscale": "1",
};
for (let n = 1; n <= 8; n++) ABSENT[`playerinfo.p${n}startz`] = "0"; // stage.go:1362

/** What the author chose, or the format demands: not defaults, and why. */
const CHOSEN: Record<string, string> = {
  "info.name": "the author's name for the stage",
  "info.mugenversion":
    "the version the stage was previewed as (a file with none floors the camera)",
  "bgdef.spr": "the sprite sheet the author chose",
  "bgdef.model": "the model the author chose",
  "model.offset": "worked out from the model's bounds",
  "model.scale": "worked out from the model's bounds",
  "stageinfo.zoffset": "the ground line of the 320x240 view",
  "camera.boundleft": "a stage with no camera bounds cannot scroll",
  "camera.boundright": "same",
  "camera.boundhigh": "same",
  "camera.boundlow": "same",
  "playerinfo.p1facing":
    "Ikemen GO reads none for players 1 and 2 as 0, which is not drawn (stage.go:1173)",
  "playerinfo.p2facing": "same",
};

/** Written, but with no effect while the stage does not use the thing it belongs to. */
const IGNORED: Record<string, string> = {
  "model.environmentintensity":
    "read only inside the loader of the environment file (stage.go:1546); there is none",
};

function keysOf(text: string): Map<string, string> {
  const keys = new Map<string, string>();
  let section = "";
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const header = /^\[(.+)\]$/.exec(line);
    if (header) {
      section = (header[1] ?? "").toLowerCase();
      continue;
    }
    const pair = /^([^=;]+)=(.*)$/.exec(line);
    if (pair) {
      keys.set(
        `${section}.${(pair[1] ?? "").trim().toLowerCase()}`,
        (pair[2] ?? "").replace(/\s+/g, "").trim(),
      );
    }
  }
  return keys;
}

async function written(stage: ReturnType<typeof createBlankStage>) {
  const saved = await saveStage(new Uint8Array(0), stage, options);
  if (!saved.ok) throw new Error(saved.error);
  return keysOf(new TextDecoder().decode(saved.bytes));
}

function strangers(keys: Map<string, string>): string[] {
  const out: string[] = [];
  for (const [key, value] of keys) {
    if (key in CHOSEN || key in IGNORED) continue;
    const absent = ABSENT[key];
    if (absent === undefined) {
      out.push(`${key} = ${value}: not a default and not chosen`);
    } else if (Number(absent) !== Number(value) && absent !== value) {
      out.push(`${key} = ${value}: Ikemen GO reads ${absent} when absent`);
    }
  }
  return out;
}

describe("what a new stage writes, against Ikemen GO's defaults", () => {
  beforeEach(() => resetWasmBridgeForTests());

  it("a stage from nothing holds only what the author chose and values equal to the game's own", async () => {
    const stage = createBlankStage();
    stage.bgDef.spriteFile = "a.sff";

    expect(strangers(await written(stage))).toEqual([]);
  });

  it("a stage given a model holds none of the zeros that are not the game's defaults, and no [Scaling]", async () => {
    const stage = createBlankStage();
    stage.bgDef.spriteFile = "a.sff";
    stage.bgDef.modelFile = "m.glb";
    writeNumbers(
      stage,
      numbersFor(stage, { min: [-10, 0, -4], max: [30, 12, 4] }),
    );

    const keys = await written(stage);

    expect(strangers(keys)).toEqual([]);
    expect([...keys.keys()].some((key) => key.startsWith("scaling."))).toBe(
      false,
    );
    expect(keys.get("model.scale")).not.toBeUndefined();
    expect(keys.get("model.offset")).not.toBeUndefined();
  });
});
