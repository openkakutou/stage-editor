import { readFileSync } from "node:fs";
import path from "node:path";
import { CommandStack } from "@openkakutou/web-ui-kit";
import { beforeEach, describe, expect, it, vi } from "vitest";
// The stage library keeps whether a 3D key was written (stage decision 019):
// an edit of a key the file lacks must set that flag with the value, or Save
// is refused ("Written3D.Near = true, not false"). Run through the real module.
import { commitKitField } from "../test-support/kit-fields.ts";
import {
  loadStage,
  resetWasmBridgeForTests,
  saveStage,
} from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import type { StageData } from "../wasm/types.ts";
import { renderModelEditor } from "./model-editor.ts";
import { createModelSession } from "./model-session.ts";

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

function bytesOf(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(text));
}

/** A 3D stage that writes none of the 3D keys: no [Model], no near, far, fov or yshift. */
const BARE_3D_STAGE = bytesOf(
  "[Info]\nname = Bare\n\n[BGdef]\nspr = a.sff\nmodel = a.glb\n\n[Camera]\nboundleft = -100\n",
);

beforeEach(() => {
  resetWasmBridgeForTests();
});

/** The match's preview is not under test here: a stub that draws nothing. */
const noMatchPreview = () => undefined;

async function mountOn(stage: StageData) {
  const root = document.createElement("div");
  const history = new CommandStack();
  const session = createModelSession(
    stage,
    { modelBytes: new Uint8Array([1]), environmentBytes: null },
    {
      freePreview: vi.fn(() => ({
        updateTransform: vi.fn(),
        updateCamera: vi.fn(),
      })),
      matchPreview: noMatchPreview,
      mode: "free",
    },
  );
  renderModelEditor(root, stage, session, {
    onChange: (command) => history.push(command),
  });
  return { root, history };
}

function edit(root: HTMLElement, field: string, value: string): void {
  const input = root.querySelector<HTMLInputElement>(`[data-field="${field}"]`);
  if (!input) throw new Error(`no field ${field}`);
  input.value = value;
  commitKitField(input);
}

describe("model editor — the presence flags of the 3D keys", () => {
  const cases: {
    field: string;
    flags: string[];
    read: (s: StageData) => number;
  }[] = [
    { field: "bgDef.near", flags: ["near"], read: (s) => s.bgDef.near },
    { field: "bgDef.far", flags: ["far"], read: (s) => s.bgDef.far },
    { field: "bgDef.fov", flags: ["fov"], read: (s) => s.bgDef.fov },
    { field: "bgDef.yShift", flags: ["yShift"], read: (s) => s.bgDef.yShift },
    {
      field: "model.offsetX",
      flags: ["modelSection", "modelOffset"],
      read: (s) => s.model.offsetX,
    },
    {
      field: "model.offsetY",
      flags: ["modelSection", "modelOffset"],
      read: (s) => s.model.offsetY,
    },
    {
      field: "model.offsetZ",
      flags: ["modelSection", "modelOffset"],
      read: (s) => s.model.offsetZ,
    },
    {
      field: "model.scaleX",
      flags: ["modelSection", "modelScale"],
      read: (s) => s.model.scaleX,
    },
    {
      field: "model.scaleY",
      flags: ["modelSection", "modelScale"],
      read: (s) => s.model.scaleY,
    },
    {
      field: "model.scaleZ",
      flags: ["modelSection", "modelScale"],
      read: (s) => s.model.scaleZ,
    },
  ];

  for (const { field, flags, read } of cases) {
    it(`saves an edit of ${field} on a file that lacks the key, and undo clears the flag`, async () => {
      const loaded = await loadStage(BARE_3D_STAGE, options);
      if (!loaded.ok) throw new Error(loaded.error);
      const stage = loaded.stage;
      const { root, history } = await mountOn(stage);
      const written = stage.written3D as unknown as Record<string, boolean>;
      for (const flag of flags) expect(written[flag]).toBe(false);

      edit(root, field, "7.5");

      for (const flag of flags) expect(written[flag]).toBe(true);
      const saved = await saveStage(BARE_3D_STAGE, stage, options);
      if (!saved.ok) throw new Error(saved.error);
      const again = await loadStage(saved.bytes, options);
      if (!again.ok) throw new Error(again.error);
      expect(read(again.stage)).toBe(7.5);

      history.undo();
      for (const flag of flags) expect(written[flag]).toBe(false);
      const undone = await saveStage(BARE_3D_STAGE, stage, options);
      if (!undone.ok) throw new Error(undone.error);
      expect(Buffer.from(undone.bytes).equals(Buffer.from(BARE_3D_STAGE))).toBe(
        true,
      );

      history.redo();
      for (const flag of flags) expect(written[flag]).toBe(true);
    });
  }

  it("leaves the flag a file already has set when a written value is edited and undone", async () => {
    const def = bytesOf(
      "[Info]\nname = X\n\n[BGdef]\nspr = a.sff\nmodel = a.glb\n\n[Camera]\nnear = 2\n",
    );
    const loaded = await loadStage(def, options);
    if (!loaded.ok) throw new Error(loaded.error);
    const { root, history } = await mountOn(loaded.stage);

    edit(root, "bgDef.near", "4");
    history.undo();

    expect(loaded.stage.written3D.near).toBe(true);
    expect(loaded.stage.bgDef.near).toBe(2);
  });
});
