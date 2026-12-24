import { CommandStack } from "@openkakutou/web-ui-kit";
import type { Command } from "@openkakutou/web-ui-kit";
import { describe, expect, it, vi } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { commitKitField } from "../test-support/kit-fields.ts";
import type { BGdef, Model, StageData } from "../wasm/types.ts";
import {
  defaultReflection,
  defaultShadow,
} from "../wizard/new-stage-defaults.ts";
import { type ModelEditorOptions, renderModelEditor } from "./model-editor.ts";
import type { ModelPreviewHandle } from "./model-preview.ts";
import { type ModelAssets, createModelSession } from "./model-session.ts";

function bgDef(overrides: Partial<BGdef> = {}): BGdef {
  return {
    spriteFile: "stage0.sff",
    localCoordWidth: 320,
    localCoordHeight: 240,
    zOffset: 0,
    zoomOut: 1,
    zoomIn: 1,
    modelFile: "",
    near: 0,
    far: 0,
    fov: 0,
    yShift: 0,
    tension: 50,
    ...overrides,
  };
}

function model(overrides: Partial<Model> = {}): Model {
  return {
    offsetX: 0,
    offsetY: 0,
    offsetZ: 0,
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    environment: "",
    environmentIntensity: 1,
    ...overrides,
  };
}

function stage(overrides: Partial<StageData> = {}): StageData {
  return {
    name: "",
    author: "",
    bgDef: bgDef(),
    elements: null,
    cameraBounds: { left: 0, right: 0, high: 0, low: 0 },
    stageBoundaries: { left: 0, right: 0, topBound: 0, bottomBound: 0 },
    model: model(),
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
      depthToScreen: 1,
      topZ: 0,
      bottomZ: 0,
      topScale: 1,
      bottomScale: 1,
    },
    playerStartZ: { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0, p7: 0, p8: 0 },
    shadow: defaultShadow(),
    reflection: defaultReflection(),
    ...overrides,
  };
}

function fakeHandle(): ModelPreviewHandle {
  return { updateTransform: vi.fn(), updateCamera: vi.fn() };
}

/** The match's preview is not under test here: a stub that draws nothing. */
const noMatchPreview = () => undefined;

/** Injects a fake orbit preview so these tests never touch real three.js/WebGL. */
function fakeRenderPreview() {
  const handles: ModelPreviewHandle[] = [];
  const calls: unknown[] = [];
  const fn = vi.fn((_root, input, transform, camera) => {
    calls.push({ input, transform, camera });
    const handle = fakeHandle();
    handles.push(handle);
    return handle;
  });
  return { fn, handles, calls };
}

const NO_ASSETS: ModelAssets = { modelBytes: null, environmentBytes: null };

/** Renders the editor over a session whose preview is a fake; edits go to a real history, as in the app. */
function mount(
  data: StageData,
  assets: ModelAssets = NO_ASSETS,
  options: ModelEditorOptions = {},
) {
  const root = document.createElement("div");
  const preview = fakeRenderPreview();
  const session = createModelSession(data, assets, {
    freePreview: preview.fn,
    matchPreview: noMatchPreview,
    mode: "free",
  });
  const history = new CommandStack();
  const pushed: Command[] = [];
  renderModelEditor(root, data, session, {
    onChange: (command) => {
      pushed.push(command);
      history.push(command);
    },
    ...options,
  });
  return { root, preview, session, history, pushed };
}

function selectFile(dropZone: Element, file: File): void {
  dropZone.dispatchEvent(
    new CustomEvent("wuik-files-selected", { detail: { files: [file] } }),
  );
}

function blur(input: HTMLInputElement, value: string): void {
  commitKitField(input, value);
}

const MODEL = new Uint8Array([1, 2]);
const SKY = new Uint8Array([3]);

describe("renderModelEditor — always-visible fields", () => {
  it("renders Camera/Scaling/PlayerStartZ fields pre-filled from the stage, on a stage with a model", () => {
    const { root } = mount(
      stage({
        bgDef: bgDef({
          modelFile: "city.glb",
          near: 1,
          far: 5000,
          fov: 60,
          yShift: 3,
        }),
        scaling: {
          depthToScreen: 2,
          topZ: 10,
          bottomZ: -10,
          topScale: 1.5,
          bottomScale: 0.5,
        },
        playerStartZ: {
          p1: 1,
          p2: 2,
          p3: 3,
          p4: 4,
          p5: 5,
          p6: 6,
          p7: 7,
          p8: 8,
        },
      }),
    );

    const near = root.querySelector<HTMLInputElement>(
      '[data-field="bgDef.near"]',
    );
    expect(near?.value).toBe("1");
    const topScale = root.querySelector<HTMLInputElement>(
      '[data-field="scaling.topScale"]',
    );
    expect(topScale?.value).toBe("1.5");
    const p5 = root.querySelector<HTMLInputElement>(
      '[data-field="playerStartZ.p5"]',
    );
    expect(p5?.value).toBe("5");

    // Model-only fields (Offset/Scale/Environment Intensity) are hidden
    // while no model is assigned.
    expect(root.querySelector('[data-field="model.offsetX"]')).toBeNull();
  });

  it("does not draw the model itself: the 3D tab holds the fields only", () => {
    const { root, session } = mount(stage(), {
      modelBytes: MODEL,
      environmentBytes: null,
    });

    expect(root.contains(session.element)).toBe(false);
    expect(root.querySelector("wuik-viewport-3d, canvas")).toBeNull();
  });

  it("commits a Camera Near edit on blur and updates the stage", () => {
    const loadedStage = stage({ bgDef: bgDef({ modelFile: "city.glb" }) });
    const { root, pushed } = mount(loadedStage);

    const near = root.querySelector<HTMLInputElement>(
      '[data-field="bgDef.near"]',
    );
    expect(near).not.toBeNull();
    blur(near as HTMLInputElement, "2.5");

    expect(loadedStage.bgDef.near).toBe(2.5);
    expect(pushed).toHaveLength(1);
  });

  it("pushes nothing when a field is blurred with the value it already has", () => {
    const loadedStage = stage({
      bgDef: bgDef({ modelFile: "city.glb", near: 1 }),
    });
    const { root, pushed } = mount(loadedStage);

    blur(
      root.querySelector<HTMLInputElement>(
        '[data-field="bgDef.near"]',
      ) as HTMLInputElement,
      "1",
    );

    expect(pushed).toHaveLength(0);
  });

  it("shows an invalid state and does not commit when a numeric field is blurred with a non-numeric value", () => {
    const loadedStage = stage({
      bgDef: bgDef({ modelFile: "city.glb", near: 1 }),
    });
    const { root, pushed } = mount(loadedStage);

    const near = root.querySelector<HTMLInputElement>(
      '[data-field="bgDef.near"]',
    );
    blur(near as HTMLInputElement, "not-a-number");

    expect(loadedStage.bgDef.near).toBe(1);
    expect(near?.hasAttribute("error")).toBe(true);
    expect(pushed).toHaveLength(0);
  });

  it("commits a Camera Near/Far/fov edit into the live preview's updateCamera, without remounting", () => {
    const loadedStage = stage({
      bgDef: bgDef({ modelFile: "stage.glb", near: 1, far: 5000, fov: 60 }),
    });
    const { root, preview } = mount(loadedStage, {
      modelBytes: MODEL,
      environmentBytes: null,
    });
    expect(preview.fn).toHaveBeenCalledTimes(1);
    const handle = preview.handles[0];

    const near = root.querySelector<HTMLInputElement>(
      '[data-field="bgDef.near"]',
    );
    blur(near as HTMLInputElement, "2");

    expect(handle?.updateCamera).toHaveBeenCalledWith({
      fov: 60,
      near: 2,
      far: 5000,
    });
    expect(preview.fn).toHaveBeenCalledTimes(1); // no remount
  });

  it("commits a Camera Y Shift edit without touching the preview", () => {
    const loadedStage = stage({ bgDef: bgDef({ modelFile: "stage.glb" }) });
    const { root, preview } = mount(loadedStage, {
      modelBytes: MODEL,
      environmentBytes: null,
    });
    const handle = preview.handles[0];

    const yShift = root.querySelector<HTMLInputElement>(
      '[data-field="bgDef.yShift"]',
    );
    blur(yShift as HTMLInputElement, "7");

    expect(loadedStage.bgDef.yShift).toBe(7);
    expect(handle?.updateCamera).not.toHaveBeenCalled();
  });

  it("commits a Scaling or PlayerStartZ edit without touching the preview", () => {
    const loadedStage = stage({ bgDef: bgDef({ modelFile: "stage.glb" }) });
    const { root, preview } = mount(loadedStage, {
      modelBytes: MODEL,
      environmentBytes: null,
    });
    const handle = preview.handles[0];

    const topZ = root.querySelector<HTMLInputElement>(
      '[data-field="scaling.topZ"]',
    );
    blur(topZ as HTMLInputElement, "42");
    const p3 = root.querySelector<HTMLInputElement>(
      '[data-field="playerStartZ.p3"]',
    );
    blur(p3 as HTMLInputElement, "9");

    expect(loadedStage.scaling.topZ).toBe(42);
    expect(loadedStage.playerStartZ.p3).toBe(9);
    expect(handle?.updateTransform).not.toHaveBeenCalled();
    expect(handle?.updateCamera).not.toHaveBeenCalled();
  });
});

describe("renderModelEditor — model file assignment", () => {
  it("shows a neutral re-select notice when the stage references a model that was not found", () => {
    const { root } = mount(
      stage({ bgDef: bgDef({ modelFile: "hero-stage.glb" }) }),
    );

    const reference = root.querySelector(".model-editor__asset-reference");
    expect(reference?.textContent).toContain("hero-stage.glb");
    expect(reference?.textContent?.toLowerCase()).toContain("select");
    expect(reference?.textContent?.toLowerCase()).not.toContain("error");
  });

  it("shows the placement fields at once for a model the folder gave", () => {
    const { root } = mount(
      stage({ bgDef: bgDef({ modelFile: "hero-stage.glb" }) }),
      { modelBytes: MODEL, environmentBytes: null },
    );

    expect(root.querySelector('[data-field="model.offsetX"]')).not.toBeNull();
    expect(
      root.querySelector(".model-editor__asset-reference")?.textContent,
    ).toContain("Assigned: hero-stage.glb");
  });

  it("assigning a model file reads its bytes, sets the reference, mounts it in the session, and reveals placement fields", async () => {
    const loadedStage = stage();
    const readFileBytes = vi.fn().mockResolvedValue(new Uint8Array([1, 2]));
    const { root, preview, session, pushed } = mount(loadedStage, NO_ASSETS, {
      readFileBytes,
      measureModel: async () => null,
    });

    const dropZone = root.querySelector(
      ".model-editor__model .model-editor__drop-zone",
    ) as Element;
    const file = new File(["x"], "hero-stage.glb");
    selectFile(dropZone, file);
    await vi.waitFor(() => {
      expect(readFileBytes).toHaveBeenCalledWith(file);
      expect(loadedStage.bgDef.modelFile).toBe("hero-stage.glb");
    });

    expect(pushed).toHaveLength(1);
    expect(session.modelBytes).toEqual(new Uint8Array([1, 2]));
    // Mounted once with the session (no model), once with the new bytes: no third time for the same edit.
    expect(preview.fn).toHaveBeenCalledTimes(2);
    expect(preview.calls[1]).toMatchObject({
      input: { modelBytes: new Uint8Array([1, 2]), environmentBytes: null },
    });
    expect(root.querySelector('[data-field="model.offsetX"]')).not.toBeNull();
  });

  it("gives a blank stage Ikemen GO's model defaults when a model is assigned, so that the model is not scaled to nothing, and undo takes them back", async () => {
    const blank = stage({ model: model({ scaleX: 0, scaleY: 0, scaleZ: 0 }) });
    const readFileBytes = vi.fn().mockResolvedValue(new Uint8Array([1, 2]));
    const { root, history } = mount(blank, NO_ASSETS, {
      readFileBytes,
      measureModel: async () => null,
    });

    selectFile(
      root.querySelector(
        ".model-editor__model .model-editor__drop-zone",
      ) as Element,
      new File(["x"], "city.glb"),
    );
    await vi.waitFor(() => expect(blank.bgDef.modelFile).toBe("city.glb"));

    expect([
      blank.model.scaleX,
      blank.model.scaleY,
      blank.model.scaleZ,
    ]).toEqual([1, 1, 1]);
    expect([blank.bgDef.fov, blank.bgDef.near, blank.bgDef.far]).toEqual([
      40, 0.1, 10000,
    ]);
    expect(blank.written3D.modelScale).toBe(false);

    history.undo();
    expect([
      blank.model.scaleX,
      blank.bgDef.fov,
      blank.bgDef.near,
      blank.bgDef.far,
    ]).toEqual([0, 0, 0, 0]);
  });

  it("places a model given to a blank stage from its own bounds: the [Model] section is written, with the offset and scale that show it at once", async () => {
    const blank = stage({
      model: model({ scaleX: 0, scaleY: 0, scaleZ: 0 }),
      cameraBounds: { left: -160, right: 160, high: -100, low: 0 },
    });
    blank.bgDef.localCoordWidth = 320;
    blank.bgDef.localCoordHeight = 240;
    const readFileBytes = vi.fn().mockResolvedValue(new Uint8Array([1, 2]));
    const measureModel = vi
      .fn()
      .mockResolvedValue({ min: [-10, 0, -4], max: [30, 12, 4] });
    const { root, history } = mount(blank, NO_ASSETS, {
      readFileBytes,
      measureModel,
    });

    selectFile(
      root.querySelector(
        ".model-editor__model .model-editor__drop-zone",
      ) as Element,
      new File(["x"], "city.glb"),
    );
    await vi.waitFor(() => expect(blank.bgDef.modelFile).toBe("city.glb"));

    const posMul = Math.tan((20 * Math.PI) / 180) / 120;
    const scale = (640 * posMul) / 40;
    expect(blank.model.scaleX).toBeCloseTo(scale, 5);
    expect(blank.model.offsetX).toBeCloseTo(-10 * scale, 5);
    expect(blank.model.offsetY).toBeCloseTo(-96 * posMul, 5);
    expect(blank.model.offsetZ).toBe(-1);
    expect(blank.written3D).toMatchObject({
      modelSection: true,
      modelOffset: true,
      modelScale: true,
    });

    history.undo();
    expect(blank.model.scaleX).toBe(0);
    expect(blank.model.offsetZ).toBe(0);
    expect(blank.written3D.modelSection).toBe(false);
  });

  it("leaves a stage that has its own 3D values as they are when a model is assigned", async () => {
    const tuned = stage({
      bgDef: bgDef({ near: 2, far: 500, fov: 30 }),
      model: model({ scaleX: 3, scaleY: 3, scaleZ: 3 }),
    });
    const readFileBytes = vi.fn().mockResolvedValue(new Uint8Array([1, 2]));
    const { root } = mount(tuned, NO_ASSETS, { readFileBytes });

    selectFile(
      root.querySelector(
        ".model-editor__model .model-editor__drop-zone",
      ) as Element,
      new File(["x"], "city.glb"),
    );
    await vi.waitFor(() => expect(tuned.bgDef.modelFile).toBe("city.glb"));

    expect([
      tuned.model.scaleX,
      tuned.bgDef.fov,
      tuned.bgDef.near,
      tuned.bgDef.far,
    ]).toEqual([3, 30, 2, 500]);
  });

  it("committing an Offset/Scale edit pushes into the live preview's updateTransform, without remounting", () => {
    const loadedStage = stage();
    const { root, preview } = mount(loadedStage, {
      modelBytes: MODEL,
      environmentBytes: null,
    });
    const handle = preview.handles[0];

    const offsetX = root.querySelector<HTMLInputElement>(
      '[data-field="model.offsetX"]',
    );
    blur(offsetX as HTMLInputElement, "5");

    expect(loadedStage.model.offsetX).toBe(5);
    expect(handle?.updateTransform).toHaveBeenCalledWith({
      position: [5, 0, 0],
      scale: [1, 1, 1],
    });
    expect(preview.fn).toHaveBeenCalledTimes(1); // no remount
  });

  it("removing an assigned model requires an inline confirm step, then clears only the reference", () => {
    const loadedStage = stage({
      bgDef: bgDef({ modelFile: "hero-stage.glb" }),
      model: model({ offsetX: 9 }),
    });
    const { root, session } = mount(loadedStage, {
      modelBytes: MODEL,
      environmentBytes: null,
    });

    const removeButton = root.querySelector<HTMLElement>(
      '.model-editor__model [data-action="remove-model"]',
    );
    expect(removeButton).not.toBeNull();
    removeButton?.dispatchEvent(new MouseEvent("click"));

    const confirmPrompt = root.querySelector(
      ".model-editor__remove-confirm-prompt",
    );
    expect(confirmPrompt?.textContent).toContain("Remove this model?");
    // Not removed yet — requires the explicit confirm click.
    expect(loadedStage.bgDef.modelFile).toBe("hero-stage.glb");

    const confirmButton = root.querySelector<HTMLElement>(
      '.model-editor__model [data-action="confirm-remove-model"]',
    );
    confirmButton?.dispatchEvent(new MouseEvent("click"));

    expect(loadedStage.bgDef.modelFile).toBe("");
    expect(session.modelBytes).toBeNull();
    // Placement values are preserved, per .vibe/decisions/004 point 3.
    expect(loadedStage.model.offsetX).toBe(9);
  });

  it("cancelling a remove leaves the reference untouched", () => {
    const loadedStage = stage({
      bgDef: bgDef({ modelFile: "hero-stage.glb" }),
    });
    const { root, pushed } = mount(loadedStage);

    const removeButton = root.querySelector<HTMLElement>(
      '.model-editor__model [data-action="remove-model"]',
    );
    removeButton?.dispatchEvent(new MouseEvent("click"));
    const cancelButton = root.querySelector<HTMLElement>(
      '.model-editor__model [data-action="cancel-remove-model"]',
    );
    cancelButton?.dispatchEvent(new MouseEvent("click"));

    expect(loadedStage.bgDef.modelFile).toBe("hero-stage.glb");
    expect(pushed).toHaveLength(0);
    expect(
      root.querySelector('.model-editor__model [data-action="remove-model"]'),
    ).not.toBeNull();
  });
});

describe("renderModelEditor — lighting (.hdr) assignment", () => {
  it("assigning a lighting file sets the reference and remounts the preview with the environment bytes", async () => {
    const loadedStage = stage({
      bgDef: bgDef({ modelFile: "hero-stage.glb" }),
    });
    const readFileBytes = vi.fn().mockResolvedValueOnce(new Uint8Array([2]));
    const { root, preview } = mount(
      loadedStage,
      { modelBytes: new Uint8Array([1]), environmentBytes: null },
      { readFileBytes },
    );

    const envDropZone = root.querySelector(
      ".model-editor__environment .model-editor__drop-zone",
    ) as Element;
    selectFile(envDropZone, new File(["y"], "sunset.hdr"));
    await vi.waitFor(() => {
      expect(loadedStage.model.environment).toBe("sunset.hdr");
    });

    expect(preview.fn).toHaveBeenCalledTimes(2);
    expect(preview.calls[1]).toMatchObject({
      input: {
        modelBytes: new Uint8Array([1]),
        environmentBytes: new Uint8Array([2]),
      },
    });
  });

  it("removing a lighting file requires an inline confirm step, then clears only its reference", () => {
    const loadedStage = stage({
      bgDef: bgDef({ modelFile: "hero-stage.glb" }),
      model: model({ environment: "sunset.hdr" }),
    });
    const { root, session } = mount(loadedStage, {
      modelBytes: MODEL,
      environmentBytes: SKY,
    });

    const removeButton = root.querySelector<HTMLElement>(
      '.model-editor__environment [data-action="remove-lighting-file"]',
    );
    removeButton?.dispatchEvent(new MouseEvent("click"));
    const confirmButton = root.querySelector<HTMLElement>(
      '.model-editor__environment [data-action="confirm-remove-lighting-file"]',
    );
    confirmButton?.dispatchEvent(new MouseEvent("click"));

    expect(loadedStage.model.environment).toBe("");
    expect(session.environmentBytes).toBeNull();
    expect(session.modelBytes).toBe(MODEL);
  });
});

describe("renderModelEditor — undo and redo (backlog item 019)", () => {
  it("undoes and redoes a placement edit in one step: the stage, the field and the drawn model", () => {
    const loadedStage = stage({ model: model({ offsetX: 2 }) });
    const { root, preview, history } = mount(loadedStage, {
      modelBytes: MODEL,
      environmentBytes: null,
    });
    const handle = preview.handles[0];
    const offsetX = () =>
      root.querySelector<HTMLInputElement>('[data-field="model.offsetX"]');
    blur(offsetX() as HTMLInputElement, "8");

    history.undo();

    expect(loadedStage.model.offsetX).toBe(2);
    expect(offsetX()?.value).toBe("2");
    expect(handle?.updateTransform).toHaveBeenLastCalledWith({
      position: [2, 0, 0],
      scale: [1, 1, 1],
    });
    expect(history.canUndo).toBe(false);

    history.redo();

    expect(loadedStage.model.offsetX).toBe(8);
    expect(offsetX()?.value).toBe("8");
    expect(handle?.updateTransform).toHaveBeenLastCalledWith({
      position: [8, 0, 0],
      scale: [1, 1, 1],
    });
  });

  it("undoes and redoes a camera edit in one step, and the drawn camera follows", () => {
    const loadedStage = stage({
      bgDef: bgDef({ modelFile: "city.glb", near: 1, far: 5000, fov: 60 }),
    });
    const { root, preview, history } = mount(loadedStage, {
      modelBytes: MODEL,
      environmentBytes: null,
    });
    const handle = preview.handles[0];
    blur(
      root.querySelector<HTMLInputElement>(
        '[data-field="bgDef.fov"]',
      ) as HTMLInputElement,
      "90",
    );

    history.undo();

    expect(loadedStage.bgDef.fov).toBe(60);
    expect(handle?.updateCamera).toHaveBeenLastCalledWith({
      fov: 60,
      near: 1,
      far: 5000,
    });
    history.redo();
    expect(loadedStage.bgDef.fov).toBe(90);
  });

  it("undoes a scaling edit and a player's start depth, each as its own step", () => {
    const loadedStage = stage({ bgDef: bgDef({ modelFile: "city.glb" }) });
    const { root, history } = mount(loadedStage);
    blur(
      root.querySelector<HTMLInputElement>(
        '[data-field="scaling.topZ"]',
      ) as HTMLInputElement,
      "42",
    );
    blur(
      root.querySelector<HTMLInputElement>(
        '[data-field="playerStartZ.p3"]',
      ) as HTMLInputElement,
      "9",
    );

    history.undo();
    expect(loadedStage.playerStartZ.p3).toBe(0);
    expect(loadedStage.scaling.topZ).toBe(42);
    history.undo();
    expect(loadedStage.scaling.topZ).toBe(0);
  });

  it("keeps two different fields as two steps", () => {
    const loadedStage = stage({
      bgDef: bgDef({ modelFile: "city.glb", near: 1, far: 5000 }),
    });
    const { root, history } = mount(loadedStage);
    blur(
      root.querySelector<HTMLInputElement>(
        '[data-field="bgDef.near"]',
      ) as HTMLInputElement,
      "2",
    );
    blur(
      root.querySelector<HTMLInputElement>(
        '[data-field="bgDef.far"]',
      ) as HTMLInputElement,
      "9000",
    );

    history.undo();

    expect(loadedStage.bgDef.far).toBe(5000);
    expect(loadedStage.bgDef.near).toBe(2);
  });

  it("undoes the assignment of a model in one step: the reference, the drawn model and the fields go back", async () => {
    const loadedStage = stage();
    const readFileBytes = vi.fn().mockResolvedValue(new Uint8Array([1, 2]));
    const { root, session, history } = mount(loadedStage, NO_ASSETS, {
      readFileBytes,
    });
    selectFile(
      root.querySelector(
        ".model-editor__model .model-editor__drop-zone",
      ) as Element,
      new File(["x"], "hero-stage.glb"),
    );
    await vi.waitFor(() => {
      expect(session.modelBytes).not.toBeNull();
    });

    history.undo();

    expect(loadedStage.bgDef.modelFile).toBe("");
    expect(session.modelBytes).toBeNull();
    expect(root.querySelector('[data-field="model.offsetX"]')).toBeNull();
    expect(history.canUndo).toBe(false);

    history.redo();

    expect(loadedStage.bgDef.modelFile).toBe("hero-stage.glb");
    expect(session.modelBytes).toEqual(new Uint8Array([1, 2]));
    expect(root.querySelector('[data-field="model.offsetX"]')).not.toBeNull();
  });

  it("undoes the removal of a model, with the file it had", () => {
    const loadedStage = stage({
      bgDef: bgDef({ modelFile: "hero-stage.glb" }),
    });
    const { root, session, history } = mount(loadedStage, {
      modelBytes: MODEL,
      environmentBytes: null,
    });
    root
      .querySelector<HTMLElement>(
        '.model-editor__model [data-action="remove-model"]',
      )
      ?.dispatchEvent(new MouseEvent("click"));
    root
      .querySelector<HTMLElement>(
        '.model-editor__model [data-action="confirm-remove-model"]',
      )
      ?.dispatchEvent(new MouseEvent("click"));
    expect(session.modelBytes).toBeNull();

    history.undo();

    expect(loadedStage.bgDef.modelFile).toBe("hero-stage.glb");
    expect(session.modelBytes).toBe(MODEL);
    expect(root.querySelector('[data-field="model.offsetX"]')).not.toBeNull();
  });

  it("undoes the assignment and the removal of a lighting file", async () => {
    const loadedStage = stage({
      bgDef: bgDef({ modelFile: "hero-stage.glb" }),
    });
    const readFileBytes = vi.fn().mockResolvedValue(SKY);
    const { root, session, history } = mount(
      loadedStage,
      { modelBytes: MODEL, environmentBytes: null },
      { readFileBytes },
    );
    selectFile(
      root.querySelector(
        ".model-editor__environment .model-editor__drop-zone",
      ) as Element,
      new File(["y"], "sunset.hdr"),
    );
    await vi.waitFor(() => {
      expect(session.environmentBytes).toBe(SKY);
    });
    root
      .querySelector<HTMLElement>(
        '.model-editor__environment [data-action="remove-lighting-file"]',
      )
      ?.dispatchEvent(new MouseEvent("click"));
    root
      .querySelector<HTMLElement>(
        '.model-editor__environment [data-action="confirm-remove-lighting-file"]',
      )
      ?.dispatchEvent(new MouseEvent("click"));
    expect(loadedStage.model.environment).toBe("");

    history.undo();
    expect(loadedStage.model.environment).toBe("sunset.hdr");
    expect(session.environmentBytes).toBe(SKY);

    history.undo();
    expect(loadedStage.model.environment).toBe("");
    expect(session.environmentBytes).toBeNull();
  });

  it("shows the undone value in the field that is on the screen when the panel was rebuilt in between", async () => {
    const loadedStage = stage({
      bgDef: bgDef({ modelFile: "hero-stage.glb" }),
      model: model({ offsetX: 2 }),
    });
    const { root, history } = mount(loadedStage, {
      modelBytes: MODEL,
      environmentBytes: null,
    });
    blur(
      root.querySelector<HTMLInputElement>(
        '[data-field="model.offsetX"]',
      ) as HTMLInputElement,
      "8",
    );
    root
      .querySelector<HTMLElement>(
        '.model-editor__model [data-action="remove-model"]',
      )
      ?.dispatchEvent(new MouseEvent("click"));
    root
      .querySelector<HTMLElement>(
        '.model-editor__model [data-action="confirm-remove-model"]',
      )
      ?.dispatchEvent(new MouseEvent("click"));

    history.undo(); // the model is back, the panel was rebuilt
    history.undo(); // the offset goes back to 2

    const offsetX = root.querySelector<HTMLInputElement>(
      '[data-field="model.offsetX"]',
    );
    expect(offsetX?.value).toBe("2");
  });
});

describe("renderModelEditor — localized rendering (backlog item 010)", () => {
  it("re-invoking on a locale change renders every heading/label in French without remounting the live preview", async () => {
    const i18n = await initAppI18n();
    await i18n.changeLanguage("fr");
    const theStage = stage({ bgDef: bgDef({ modelFile: "city.glb" }) });
    const { root, preview, session } = mount(theStage);
    expect(preview.fn).toHaveBeenCalledTimes(1);

    // Same root, same session: the caller's own onLocaleChange subscription
    // just re-invokes this call, mirroring every other full-list-rebuild
    // trigger (see .vibe/decisions/008). The live preview must survive
    // untouched -- only the static panels rebuild.
    renderModelEditor(root, theStage, session);

    const headings = Array.from(root.querySelectorAll("h2")).map(
      (h) => h.textContent,
    );
    expect(headings).toEqual([
      "Placement du modèle 3D",
      "Éclairage 3D",
      "Caméra 3D",
      "Mise à l'échelle en perspective",
      "Profondeur de départ des joueurs",
    ]);
    expect(preview.fn).toHaveBeenCalledTimes(1);

    await i18n.changeLanguage("en");
  });
});

describe("renderModelEditor — the 3D fields belong to a stage with a model (decision 017)", () => {
  const CAMERA = '[data-field="bgDef.near"]';

  it("offers no 3D camera, scaling or player depth on a stage with no model, and says how to get them", () => {
    const { root } = mount(stage());

    expect(root.querySelector(CAMERA)).toBeNull();
    expect(root.querySelector('[data-field="scaling.topZ"]')).toBeNull();
    expect(root.querySelector('[data-field="playerStartZ.p1"]')).toBeNull();
    expect(
      root.querySelector(".model-editor__needs-model")?.textContent,
    ).toMatch(/add a model/i);
    // The model and the lighting stay: that is how a stage gets one.
    expect(root.querySelector(".model-editor__model")).not.toBeNull();
    expect(root.querySelector(".model-editor__environment")).not.toBeNull();
  });

  it("offers them, and no hint, once the stage names a model", () => {
    const { root } = mount(stage({ bgDef: bgDef({ modelFile: "city.glb" }) }));

    expect(root.querySelector(CAMERA)).not.toBeNull();
    expect(root.querySelector('[data-field="scaling.topZ"]')).not.toBeNull();
    expect(root.querySelector('[data-field="playerStartZ.p8"]')).not.toBeNull();
    expect(root.querySelector(".model-editor__needs-model")).toBeNull();
  });

  it("shows them when a model is assigned and takes them away when that is undone", async () => {
    const readFileBytes = vi.fn().mockResolvedValue(new Uint8Array([1]));
    const { root, history } = mount(stage(), NO_ASSETS, { readFileBytes });

    selectFile(
      root.querySelector(
        ".model-editor__model .model-editor__drop-zone",
      ) as Element,
      new File(["x"], "city.glb"),
    );
    await vi.waitFor(() => {
      expect(root.querySelector(CAMERA)).not.toBeNull();
    });
    history.undo();

    expect(root.querySelector(CAMERA)).toBeNull();
    expect(root.querySelector(".model-editor__needs-model")).not.toBeNull();
  });
});

describe("renderModelEditor — the size of the model (when the rule that placed it is wrong)", () => {
  function withModel() {
    const data = stage({
      model: model({ scaleX: 0.02, scaleY: 0.02, scaleZ: 0.02 }),
    });
    const mounted = mount(data, {
      modelBytes: new Uint8Array([1]),
      environmentBytes: null,
    });
    return { data, ...mounted };
  }
  const slider = (root: HTMLElement) =>
    root.querySelector('[data-field="model.size"]') as HTMLElement;
  const send = (root: HTMLElement, type: string, value: number) =>
    slider(root).dispatchEvent(
      new CustomEvent(type, { detail: { value }, bubbles: true }),
    );

  it("scales the three axes together as it moves, 10 steps to double or halve it, and is one undo step once let go", () => {
    const { root, data, history } = withModel();

    send(root, "wuik-input", 5);
    send(root, "wuik-input", 10);
    expect(history.canUndo).toBe(false);
    send(root, "wuik-change", 10);

    expect([data.model.scaleX, data.model.scaleY, data.model.scaleZ]).toEqual([
      0.04, 0.04, 0.04,
    ]);
    expect(data.written3D.modelScale).toBe(true);
    history.undo();
    expect(data.model.scaleX).toBe(0.02);
    expect(history.canUndo).toBe(false);
  });
});
