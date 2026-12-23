// The 3D model of the open stage as the editor holds it: the bytes of the model
// and of its lighting file, and the one live preview (a WebGL renderer) drawn
// from them. Made once for each stage that is opened (`main.ts`) and shared by
// the two screens that need it: the stage in the middle draws its `element`,
// and the 3D tab changes what is in it (the files, the placement, the camera).
// Whoever opens another stage calls `dispose`, which frees the renderer.
import type { StageData } from "../wasm/types.ts";
import { resolveCameraParams, resolveModelTransform } from "./model-camera.ts";
import {
  type ModelPreviewHandle,
  type ModelPreviewInput,
  type ModelPreviewOptions,
  renderModelPreview as defaultRenderPreview,
} from "./model-preview.ts";

export interface ModelAssets {
  readonly modelBytes: Uint8Array | null;
  readonly environmentBytes: Uint8Array | null;
}

export interface ModelSessionOptions {
  /** Mounts the live preview. Defaults to the real `renderModelPreview`; injectable so tests never touch three.js. */
  renderPreview?: typeof defaultRenderPreview;
  /** Forwarded to `renderModelPreview`'s own loader and renderer options; injectable for testing. */
  previewOptions?: ModelPreviewOptions;
}

export interface ModelSession {
  /** Where the model is drawn: created once, never replaced, so it can be placed in the page once. */
  readonly element: HTMLElement;
  readonly modelBytes: Uint8Array | null;
  readonly environmentBytes: Uint8Array | null;
  /** Replaces the model (null takes it away) and mounts a fresh preview. */
  setModelBytes(bytes: Uint8Array | null): void;
  /** Replaces the lighting file (null takes it away) and mounts a fresh preview. */
  setEnvironmentBytes(bytes: Uint8Array | null): void;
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
  const renderPreview = options.renderPreview ?? defaultRenderPreview;
  const element = document.createElement("div");
  element.className = "stage-preview__model";

  let modelBytes = assets.modelBytes;
  let environmentBytes = assets.environmentBytes;
  let handle: ModelPreviewHandle | null = null;
  let disposed = false;

  function mount(): void {
    let input: ModelPreviewInput | null = null;
    if (modelBytes !== null) {
      input = { modelBytes, environmentBytes };
    }
    handle = renderPreview(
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
    updateTransform() {
      handle?.updateTransform(resolveModelTransform(stage.model));
    },
    updateCamera() {
      handle?.updateCamera(resolveCameraParams(stage.bgDef));
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      renderPreview(
        element,
        null,
        resolveModelTransform(stage.model),
        resolveCameraParams(stage.bgDef),
        options.previewOptions,
      );
      handle = null;
    },
  };
}
