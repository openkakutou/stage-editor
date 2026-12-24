// The 3D model of the open stage as the editor holds it: the bytes of the model
// and of its lighting file, and the one live preview (a WebGL renderer) drawn
// from them. Made once for each stage that is opened (`main.ts`) and shared by
// the two screens that need it: the stage in the middle draws its `element`,
// and the 3D tab changes what is in it (the files, the placement, the camera).
// Whoever opens another stage calls `dispose`, which frees the renderer.
//
// Two ways of looking at the model, one renderer at a time in the one element:
// - "match": the frame of a match, as `stage-viewer-web` draws it (the game's
//   camera, the model's own animation, the textures as Ikemen GO draws them),
//   moved by the camera of the stage drawing (`setCamera`);
// - "free": an orbit camera around the model, drag, pan and zoom, to see it
//   from outside while placing it.
import type { ModelAssetsResolution } from "../input/model-assets.ts";
import {
  type ModelPreviewOptions as MatchPreviewOptions,
  type ModelPreviewControl,
  renderModelPreview as defaultMatchPreview,
} from "../viewer/model-preview.ts";
import type { BGCamera, StageData } from "../wasm/types.ts";
import { resolveCameraParams, resolveModelTransform } from "./model-camera.ts";
import {
  type ModelPreviewOptions as FreePreviewOptions,
  type ModelPreviewHandle,
  type ModelPreviewInput,
  renderModelPreview as defaultFreePreview,
} from "./model-preview.ts";

export interface ModelAssets {
  readonly modelBytes: Uint8Array | null;
  readonly environmentBytes: Uint8Array | null;
}

export type CameraMode = "match" | "free";

export interface ModelSessionOptions {
  /** Mounts the orbit preview. Defaults to the real one; injectable so tests never touch three.js. */
  freePreview?: typeof defaultFreePreview;
  /** Mounts the match's preview (the viewer's). Defaults to the real one; injectable for testing. */
  matchPreview?: typeof defaultMatchPreview;
  /** How the model is looked at first. Defaults to the frame of a match. */
  mode?: CameraMode;
  /** Forwarded to both previews' own loader and renderer options; injectable for testing. */
  previewOptions?: FreePreviewOptions & MatchPreviewOptions;
}

export interface ModelSession {
  /** Where the model is drawn: created once, never replaced, so it can be placed in the page once. */
  readonly element: HTMLElement;
  readonly modelBytes: Uint8Array | null;
  readonly environmentBytes: Uint8Array | null;
  /** How the model is looked at: in the frame of a match (the default) or by a free orbit camera. */
  mode(): CameraMode;
  setMode(mode: CameraMode): void;
  /** The camera of the stage drawing, which the match's frame follows: where it looks from, in view pixels. */
  setCamera(camera: BGCamera): void;
  /** Shows the model or hides it (its row of the layers list): a hidden model is not drawn, its animations go on. */
  setVisible(visible: boolean): void;
  /** Plays the model's animations, or stops them (the match's frame only). */
  setPlaying(playing: boolean): void;
  /** One 1/60 s step of the animations. */
  step(): void;
  /** The animations back to their first step. */
  reset(): void;
  /** Replaces the model (null takes it away) and mounts a fresh preview. */
  setModelBytes(bytes: Uint8Array | null): void;
  /** Replaces the lighting file (null takes it away) and mounts a fresh preview. */
  setEnvironmentBytes(bytes: Uint8Array | null): void;
  /** The stage's camera fields (bounds, zoom, near, far, field of view...) or the model's placement changed: draws again. */
  refresh(): void;
  /** Moves and scales the drawn model as the stage's `[Model]` says now. */
  updateTransform(): void;
  /** Gives the drawn camera the stage's near, far and field of view as they are now. */
  updateCamera(): void;
  /** Frees the renderer. Every later call does nothing. */
  dispose(): void;
}

export function createModelSession(
  stage: StageData,
  assets: ModelAssets,
  options: ModelSessionOptions = {},
): ModelSession {
  const freePreview = options.freePreview ?? defaultFreePreview;
  const matchPreview = options.matchPreview ?? defaultMatchPreview;
  const element = document.createElement("div");
  element.className = "stage-preview__model";

  let modelBytes = assets.modelBytes;
  let environmentBytes = assets.environmentBytes;
  let mode: CameraMode = options.mode ?? "match";
  let freeHandle: ModelPreviewHandle | null = null;
  let control: ModelPreviewControl | undefined;
  let lastCamera: BGCamera | null = null;
  let playing = false;
  let visible = true;
  let disposed = false;

  function releaseFree(): void {
    freePreview(
      element,
      null,
      resolveModelTransform(stage.model),
      resolveCameraParams(stage.bgDef),
      options.previewOptions,
    );
    freeHandle = null;
  }

  function releaseMatch(): void {
    matchPreview(element, null, { status: "none" }, options.previewOptions);
    control = undefined;
  }

  function matchAssets(bytes: Uint8Array): ModelAssetsResolution {
    const environmentName = stage.model.environment;
    return {
      status: "success",
      modelBytes: bytes,
      modelFileName: stage.bgDef.modelFile,
      environmentBytes,
      environmentFileName:
        environmentBytes === null || environmentName === ""
          ? null
          : environmentName,
    };
  }

  function mount(): void {
    if (modelBytes === null) {
      releaseFree();
      releaseMatch();
      return;
    }
    if (mode === "match") {
      releaseFree();
      control = matchPreview(
        element,
        stage,
        matchAssets(modelBytes),
        options.previewOptions,
      );
      if (lastCamera !== null) control?.setCamera(lastCamera);
      if (playing) control?.setPlaying(true);
      if (!visible) control?.setVisible(false);
      return;
    }
    releaseMatch();
    const input: ModelPreviewInput = { modelBytes, environmentBytes };
    freeHandle = freePreview(
      element,
      input,
      resolveModelTransform(stage.model),
      resolveCameraParams(stage.bgDef),
      options.previewOptions,
    );
  }

  mount();

  return {
    element,
    get modelBytes() {
      return modelBytes;
    },
    get environmentBytes() {
      return environmentBytes;
    },
    mode: () => mode,
    setMode(next) {
      if (disposed || next === mode) return;
      mode = next;
      mount();
    },
    setCamera(camera) {
      lastCamera = camera;
      if (disposed) return;
      control?.setCamera(camera);
    },
    setVisible(next) {
      visible = next;
      if (disposed) return;
      control?.setVisible(next);
      element.style.visibility = next ? "" : "hidden";
    },
    setPlaying(next) {
      playing = next;
      if (disposed) return;
      control?.setPlaying(next);
    },
    step() {
      if (disposed) return;
      control?.step();
    },
    reset() {
      if (disposed) return;
      control?.reset();
    },
    setModelBytes(bytes) {
      if (disposed) return;
      modelBytes = bytes;
      mount();
    },
    setEnvironmentBytes(bytes) {
      if (disposed) return;
      environmentBytes = bytes;
      mount();
    },
    refresh() {
      if (disposed) return;
      control?.refresh();
    },
    updateTransform() {
      if (disposed) return;
      control?.refresh();
      freeHandle?.updateTransform(resolveModelTransform(stage.model));
    },
    updateCamera() {
      if (disposed) return;
      control?.refresh();
      freeHandle?.updateCamera(resolveCameraParams(stage.bgDef));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      releaseFree();
      releaseMatch();
    },
  };
}
