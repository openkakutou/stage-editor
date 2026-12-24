import { describe, expect, it, vi } from "vitest";
import type { ModelAssetsResolution } from "../input/model-assets.ts";
import type { ModelPreviewControl } from "../viewer/model-preview.ts";
import type { BGCamera, BGdef, Model, StageData } from "../wasm/types.ts";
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
    tension: 50,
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
      environment: "sky.hdr",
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

/** The two renderers a session can mount, doubles that record what they are asked. */
function fakePreviews() {
  const freeMounts: { root: HTMLElement; input: ModelPreviewInput | null }[] =
    [];
  const freeHandles: ModelPreviewHandle[] = [];
  const free = vi.fn(
    (
      root: HTMLElement,
      input: ModelPreviewInput | null,
      _transform: ModelTransform,
      _camera: CameraParams,
      _options?: ModelPreviewOptions,
    ) => {
      freeMounts.push({ root, input });
      const handle = { updateTransform: vi.fn(), updateCamera: vi.fn() };
      freeHandles.push(handle);
      return handle;
    },
  );
  const matchMounts: { root: HTMLElement; assets: ModelAssetsResolution }[] =
    [];
  const controls: ModelPreviewControl[] = [];
  const match = vi.fn(
    (
      root: HTMLElement,
      _stage: StageData | null,
      assets: ModelAssetsResolution,
    ) => {
      matchMounts.push({ root, assets });
      const control = {
        setPlaying: vi.fn(),
        step: vi.fn(),
        reset: vi.fn(),
        setCamera: vi.fn(),
        setVisible: vi.fn(),
        refresh: vi.fn(),
      };
      controls.push(control);
      return control;
    },
  );
  return { free, match, freeMounts, freeHandles, matchMounts, controls };
}

const MODEL = new Uint8Array([1, 2, 3]);
const SKY = new Uint8Array([9]);
const CAMERA: BGCamera = { x: 10, y: -4, zoom: 0.8 };

function open(
  previews: ReturnType<typeof fakePreviews>,
  data: StageData = stage(),
  assets = {
    modelBytes: MODEL as Uint8Array | null,
    environmentBytes: SKY as Uint8Array | null,
  },
) {
  return createModelSession(data, assets, {
    freePreview: previews.free,
    matchPreview: previews.match,
  });
}

describe("createModelSession — the match's frame, the free camera one click away", () => {
  it("opens in the frame of a match: the viewer's preview gets the stage and the files it holds", () => {
    const previews = fakePreviews();
    const data = stage();

    const session = open(previews, data);

    expect(session.mode()).toBe("match");
    expect(previews.matchMounts).toHaveLength(1);
    expect(previews.matchMounts[0]?.root).toBe(session.element);
    expect(previews.match.mock.calls[0]?.[1]).toBe(data);
    expect(previews.matchMounts[0]?.assets).toEqual({
      status: "success",
      modelBytes: MODEL,
      modelFileName: "city.glb",
      environmentBytes: SKY,
      environmentFileName: "sky.hdr",
    });
    // The free camera's preview is only told to leave nothing behind.
    expect(previews.freeMounts.every((mount) => mount.input === null)).toBe(
      true,
    );
  });

  it("gives the viewer's preview no lighting file when the stage holds none", () => {
    const previews = fakePreviews();

    open(previews, stage({ environment: "" }), {
      modelBytes: MODEL,
      environmentBytes: null,
    });

    expect(previews.matchMounts[0]?.assets).toMatchObject({
      environmentBytes: null,
      environmentFileName: null,
    });
  });

  it("mounts nothing for a stage whose model was not given", () => {
    const previews = fakePreviews();

    const session = open(previews, stage(), {
      modelBytes: null,
      environmentBytes: null,
    });

    expect(previews.matchMounts[0]?.assets).toEqual({ status: "none" });
    expect(previews.freeMounts.at(-1)?.input).toBeNull();
    expect(session.modelBytes).toBeNull();
  });

  it("switches to the free camera: the same files in the orbit preview, the match's one let go", () => {
    const previews = fakePreviews();
    const session = open(previews);

    session.setMode("free");

    expect(session.mode()).toBe("free");
    expect(previews.freeMounts.at(-1)).toEqual({
      root: session.element,
      input: { modelBytes: MODEL, environmentBytes: SKY },
    });
    expect(previews.matchMounts.at(-1)?.assets).toEqual({ status: "none" });
  });

  it("goes back to the match's frame, and keeps asking for nothing it already has", () => {
    const previews = fakePreviews();
    const session = open(previews);
    session.setMode("free");

    session.setMode("match");
    const mounts = previews.matchMounts.length;
    session.setMode("match");

    expect(previews.matchMounts.at(-1)?.assets).toMatchObject({
      status: "success",
    });
    expect(previews.matchMounts).toHaveLength(mounts);
    expect(previews.freeMounts.at(-1)?.input).toBeNull();
  });

  it("gives the camera it is told to the match's preview, and again after the preview was made again", () => {
    const previews = fakePreviews();
    const session = open(previews);

    session.setCamera(CAMERA);
    session.setModelBytes(new Uint8Array([7]));

    expect(previews.controls[0]?.setCamera).toHaveBeenCalledWith(CAMERA);
    expect(previews.controls[1]?.setCamera).toHaveBeenCalledWith(CAMERA);
  });

  it("gives the playback it is told to the match's preview, and after a new one too", () => {
    const previews = fakePreviews();
    const session = open(previews);

    session.setPlaying(true);
    session.step();
    session.reset();
    session.setModelBytes(new Uint8Array([7]));

    expect(previews.controls[0]?.setPlaying).toHaveBeenCalledWith(true);
    expect(previews.controls[0]?.step).toHaveBeenCalledTimes(1);
    expect(previews.controls[0]?.reset).toHaveBeenCalledTimes(1);
    expect(previews.controls[1]?.setPlaying).toHaveBeenCalledWith(true);
  });

  it("makes the match's preview read the stage again when the camera or the placement changed, without mounting again", () => {
    const previews = fakePreviews();
    const session = open(previews);

    session.updateCamera();
    session.updateTransform();
    session.refresh();

    expect(previews.controls[0]?.refresh).toHaveBeenCalledTimes(3);
    expect(previews.matchMounts).toHaveLength(1);
  });

  it("pushes the placement and the camera into the orbit preview as the stage has them now, in the free mode", () => {
    const previews = fakePreviews();
    const data = stage();
    const session = open(previews, data);
    session.setMode("free");

    data.model.offsetX = 40;
    data.bgDef.fov = 30;
    session.updateTransform();
    session.updateCamera();

    const handle = previews.freeHandles.at(-1);
    expect(handle?.updateTransform).toHaveBeenCalledWith({
      position: [40, 2, 3],
      scale: [4, 5, 6],
    });
    expect(handle?.updateCamera).toHaveBeenCalledWith({
      fov: 30,
      near: 1,
      far: 5000,
    });
    expect(previews.controls[0]?.refresh).not.toHaveBeenCalled();
  });
});

describe("createModelSession — the files", () => {
  it("mounts again when the model is replaced or taken away, keeping the lighting", () => {
    const previews = fakePreviews();
    const session = open(previews);
    const other = new Uint8Array([7]);

    session.setModelBytes(other);
    expect(previews.matchMounts.at(-1)?.assets).toMatchObject({
      modelBytes: other,
      environmentBytes: SKY,
    });
    session.setModelBytes(null);

    expect(previews.matchMounts.at(-1)?.assets).toEqual({ status: "none" });
    expect(session.modelBytes).toBeNull();
    expect(session.environmentBytes).toBe(SKY);
  });

  it("mounts again when the lighting changes, keeping the model", () => {
    const previews = fakePreviews();
    const session = open(previews, stage(), {
      modelBytes: MODEL,
      environmentBytes: null,
    });

    session.setEnvironmentBytes(SKY);

    expect(previews.matchMounts.at(-1)?.assets).toMatchObject({
      modelBytes: MODEL,
      environmentBytes: SKY,
    });
  });

  it("frees both renderers on dispose, and then ignores every call", () => {
    const previews = fakePreviews();
    const session = open(previews);

    session.dispose();
    const mounts = previews.matchMounts.length;
    session.setModelBytes(new Uint8Array([7]));
    session.setMode("free");
    session.updateCamera();

    expect(previews.matchMounts.at(-1)?.assets).toEqual({ status: "none" });
    expect(previews.freeMounts.at(-1)?.input).toBeNull();
    expect(previews.matchMounts).toHaveLength(mounts);
    expect(previews.controls[0]?.refresh).not.toHaveBeenCalled();
  });
});

describe("createModelSession — hidden and shown (backlog item 022)", () => {
  it("tells the match's preview, and again after it was made again", () => {
    const previews = fakePreviews();
    const session = open(previews);

    session.setVisible(false);
    session.setModelBytes(new Uint8Array([7]));

    expect(previews.controls[0]?.setVisible).toHaveBeenCalledWith(false);
    expect(previews.controls[1]?.setVisible).toHaveBeenCalledWith(false);
  });

  it("hides the element itself under the free camera, and shows it again", () => {
    const previews = fakePreviews();
    const session = open(previews);
    session.setMode("free");

    session.setVisible(false);
    expect(session.element.style.visibility).toBe("hidden");
    session.setVisible(true);

    expect(session.element.style.visibility).toBe("");
  });
});
