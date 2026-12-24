import { describe, expect, it, vi } from "vitest";
import type { BGdef, Model, StageData } from "../wasm/types.ts";
import {
  defaultReflection,
  defaultShadow,
} from "../wizard/new-stage-defaults.ts";
import type { CameraParams, ModelTransform } from "./model-camera.ts";
import type {
  ModelPreviewHandle,
  ModelPreviewInput,
  ModelPreviewOptions,
} from "./model-preview.ts";
import { createModelSession } from "./model-session.ts";

function stage(modelOverrides: Partial<Model> = {}): StageData {
  const bgDef: BGdef = {
    spriteFile: "a.sff",
    localCoordWidth: 320,
    localCoordHeight: 240,
    zOffset: 0,
    zoomOut: 1,
    zoomIn: 1,
    modelFile: "city.glb",
    near: 1,
    far: 5000,
    fov: 60,
    yShift: 0,
    tension: 0,
  };
  return {
    name: "",
    author: "",
    bgDef,
    elements: null,
    cameraBounds: { left: 0, right: 0, high: 0, low: 0 },
    stageBoundaries: { left: 0, right: 0, topBound: 0, bottomBound: 0 },
    model: {
      offsetX: 1,
      offsetY: 2,
      offsetZ: 3,
      scaleX: 4,
      scaleY: 5,
      scaleZ: 6,
      environment: "",
      environmentIntensity: 1,
      ...modelOverrides,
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
      depthToScreen: 1,
      topZ: 0,
      bottomZ: 0,
      topScale: 1,
      bottomScale: 1,
    },
    playerStartZ: { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0, p7: 0, p8: 0 },
    shadow: defaultShadow(),
    reflection: defaultReflection(),
  };
}

function fakePreview() {
  const mounts: { root: HTMLElement; input: ModelPreviewInput | null }[] = [];
  const handles: ModelPreviewHandle[] = [];
  const renderPreview = vi.fn(
    (
      root: HTMLElement,
      input: ModelPreviewInput | null,
      _transform: ModelTransform,
      _camera: CameraParams,
      _options?: ModelPreviewOptions,
    ) => {
      mounts.push({ root, input });
      const handle = { updateTransform: vi.fn(), updateCamera: vi.fn() };
      handles.push(handle);
      return handle;
    },
  );
  return { renderPreview, mounts, handles };
}

const MODEL = new Uint8Array([1, 2, 3]);
const SKY = new Uint8Array([9]);

describe("createModelSession", () => {
  it("mounts the model it is given into its own element, with the lighting", () => {
    const preview = fakePreview();

    const session = createModelSession(
      stage(),
      { modelBytes: MODEL, environmentBytes: SKY },
      { renderPreview: preview.renderPreview },
    );

    expect(preview.mounts).toHaveLength(1);
    expect(preview.mounts[0]?.root).toBe(session.element);
    expect(preview.mounts[0]?.input).toEqual({
      modelBytes: MODEL,
      environmentBytes: SKY,
    });
    expect(session.modelBytes).toBe(MODEL);
    expect(session.environmentBytes).toBe(SKY);
  });

  it("mounts nothing for a stage whose model was not given", () => {
    const preview = fakePreview();

    const session = createModelSession(
      stage(),
      { modelBytes: null, environmentBytes: null },
      { renderPreview: preview.renderPreview },
    );

    expect(preview.mounts[0]?.input).toBeNull();
    expect(session.modelBytes).toBeNull();
  });

  it("starts the preview with the placement and the camera the stage has", () => {
    const preview = fakePreview();

    createModelSession(
      stage(),
      { modelBytes: MODEL, environmentBytes: null },
      { renderPreview: preview.renderPreview },
    );

    const call = preview.renderPreview.mock.calls[0];
    expect(call?.[2]).toEqual({ position: [1, 2, 3], scale: [4, 5, 6] });
    expect(call?.[3]).toEqual({ fov: 60, near: 1, far: 5000 });
  });

  it("mounts again when the model is replaced, keeping the lighting, and takes the model away with null", () => {
    const preview = fakePreview();
    const session = createModelSession(
      stage(),
      { modelBytes: MODEL, environmentBytes: SKY },
      { renderPreview: preview.renderPreview },
    );
    const other = new Uint8Array([7]);

    session.setModelBytes(other);
    session.setModelBytes(null);

    expect(preview.mounts.map((mount) => mount.input)).toEqual([
      { modelBytes: MODEL, environmentBytes: SKY },
      { modelBytes: other, environmentBytes: SKY },
      null,
    ]);
    expect(session.modelBytes).toBeNull();
    expect(session.environmentBytes).toBe(SKY);
  });

  it("mounts again when the lighting changes, keeping the model", () => {
    const preview = fakePreview();
    const session = createModelSession(
      stage(),
      { modelBytes: MODEL, environmentBytes: null },
      { renderPreview: preview.renderPreview },
    );

    session.setEnvironmentBytes(SKY);

    expect(preview.mounts.at(-1)?.input).toEqual({
      modelBytes: MODEL,
      environmentBytes: SKY,
    });
  });

  it("pushes the placement and the camera as the stage has them now, without mounting again", () => {
    const preview = fakePreview();
    const data = stage();
    const session = createModelSession(
      data,
      { modelBytes: MODEL, environmentBytes: null },
      { renderPreview: preview.renderPreview },
    );

    data.model.offsetX = 40;
    data.bgDef.fov = 30;
    session.updateTransform();
    session.updateCamera();

    const handle = preview.handles[0];
    expect(handle?.updateTransform).toHaveBeenCalledWith({
      position: [40, 2, 3],
      scale: [4, 5, 6],
    });
    expect(handle?.updateCamera).toHaveBeenCalledWith({
      fov: 30,
      near: 1,
      far: 5000,
    });
    expect(preview.mounts).toHaveLength(1);
  });

  it("pushes into the newest mount after the model was replaced", () => {
    const preview = fakePreview();
    const session = createModelSession(
      stage(),
      { modelBytes: MODEL, environmentBytes: null },
      { renderPreview: preview.renderPreview },
    );
    session.setModelBytes(new Uint8Array([7]));

    session.updateTransform();

    expect(preview.handles[0]?.updateTransform).not.toHaveBeenCalled();
    expect(preview.handles[1]?.updateTransform).toHaveBeenCalledTimes(1);
  });

  it("frees the renderer on dispose, and then ignores every call", () => {
    const preview = fakePreview();
    const session = createModelSession(
      stage(),
      { modelBytes: MODEL, environmentBytes: null },
      { renderPreview: preview.renderPreview },
    );

    session.dispose();
    session.setModelBytes(new Uint8Array([7]));
    session.updateTransform();

    expect(preview.mounts.map((mount) => mount.input)).toEqual([
      { modelBytes: MODEL, environmentBytes: null },
      null,
    ]);
    expect(preview.handles[0]?.updateTransform).not.toHaveBeenCalled();
  });
});
