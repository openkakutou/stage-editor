// The stage drawn large, framed as in a match, and kept in step with every
// edit. Where the drawing comes from: `stage-viewer-web` v0.15.0 draws a stage
// by asking the `stage` module for the layers of one tick (`drawStage`) and
// painting them with `background-camera.ts`, `background-composition.ts`,
// `blend-draw.ts`, `canvas-draw.ts`, `camera-state.ts` and
// `layer-visibility.ts`: those six files are copied from it as they are (their
// tests with them, one fixture line apart, see .ux/decisions/001), so the
// drawing here is the viewer's drawing. This file is this app's own, adapted
// from the viewer's `background-preview.ts`: it draws once (tick 0, no
// playback, no camera drag), draws again after every edit, picks an element
// by a click, and outlines the selected one.
//
// shortcut: a 3D stage's model is not drawn here (its own live preview is in
// the 3D section) and animation does not play; upgrade when the editor needs
// to judge timing or a model against the 2D layers.
import { onLocaleChange, t } from "../i18n/i18n.ts";
import {
  type WasmBridgeOptions,
  closeStage as defaultCloseStage,
  drawStage as defaultDrawStage,
  loadSpriteSheet as defaultLoadSpriteSheet,
  openStage as defaultOpenStage,
  resolveSpritePixels as defaultResolveSpritePixels,
  setStageSprites as defaultSetStageSprites,
} from "../wasm/bridge.ts";
import type { DrawnLayer, Sprite, StageData } from "../wasm/types.ts";
import { GAME_VIEW, canvasFactor } from "./background-camera.ts";
import {
  type DrawCommand,
  type ResolvedSpritePixels,
  buildDrawPlan,
  collectSpriteRequests,
  resolveLocalCoordSize,
  spriteRequestKey,
} from "./background-composition.ts";
import { moduleCamera } from "./camera-state.ts";
import { defaultDrawComposition } from "./canvas-draw.ts";
import {
  INITIAL_VISIBILITY,
  type LayerVisibility,
  isLayerVisible,
} from "./layer-visibility.ts";
import { canvasPointFromClient, pickElementAt } from "./stage-hit.ts";

export interface StagePreviewOptions {
  loadSpriteSheet?: typeof defaultLoadSpriteSheet;
  resolveSpritePixels?: typeof defaultResolveSpritePixels;
  openStage?: typeof defaultOpenStage;
  setStageSprites?: typeof defaultSetStageSprites;
  drawStage?: typeof defaultDrawStage;
  closeStage?: typeof defaultCloseStage;
  /** Forwarded to every WASM bridge call; injectable for testing. */
  bridgeOptions?: WasmBridgeOptions;
  /** Paints a plan on the canvas. Defaults to the viewer's canvas draw; injectable for testing. */
  drawComposition?: (
    canvas: HTMLCanvasElement,
    plan: DrawCommand[],
    selectedElementIndex: number | null,
    hasModelLayer: boolean,
  ) => void;
  /** Called with the element index when the user clicks an element on the stage. */
  onSelect?: (index: number) => void;
  /** Opens the section where a 3D stage's model is shown (its live preview lives there). */
  onOpenModelSection?: () => void;
}

export interface StagePreviewHandle {
  /** Draws again from the stage as it is now (call after every edit). */
  refresh(): void;
  setSelected(index: number | null): void;
  setVisibility(visibility: LayerVisibility): void;
  /** Resolves when every draw asked for so far is on the canvas. */
  idle(): Promise<void>;
  dispose(): void;
}

export function renderStagePreview(
  root: HTMLElement,
  stage: StageData,
  sffBytes: Uint8Array | null,
  options: StagePreviewOptions = {},
): StagePreviewHandle {
  root.replaceChildren();

  const loadSpriteSheet = options.loadSpriteSheet ?? defaultLoadSpriteSheet;
  const resolveSpritePixels =
    options.resolveSpritePixels ?? defaultResolveSpritePixels;
  const openStage = options.openStage ?? defaultOpenStage;
  const setStageSprites = options.setStageSprites ?? defaultSetStageSprites;
  const drawStage = options.drawStage ?? defaultDrawStage;
  const closeStage = options.closeStage ?? defaultCloseStage;
  const drawComposition = options.drawComposition ?? defaultDrawComposition;

  const note = document.createElement("div");
  note.className = "stage-preview__empty";
  const noteText = document.createElement("p");
  const modelButton = document.createElement("wuik-button");
  modelButton.setAttribute("variant", "secondary");
  modelButton.dataset.action = "open-model-section";
  modelButton.hidden = true;
  modelButton.addEventListener("click", () => options.onOpenModelSection?.());
  note.append(noteText, modelButton);
  const canvas = document.createElement("canvas");
  canvas.className = "stage-preview__canvas";
  canvas.setAttribute("role", "img");
  root.append(canvas, note);

  let spriteMeta = new Map<string, Sprite>();
  const pixels = new Map<string, ResolvedSpritePixels>();
  let layers: readonly DrawnLayer[] = [];
  let plan: DrawCommand[] = [];
  let selected: number | null = null;
  let visibility: LayerVisibility = INITIAL_VISIBILITY;
  let handle: number | null = null;
  let disposed = false;
  let sheetLoaded = sffBytes === null;

  function showNote(): void {
    const noElements = (stage.elements ?? []).length === 0;
    const has3dModel = stage.bgDef.modelFile !== "";
    canvas.hidden = noElements;
    note.hidden = !noElements;
    modelButton.hidden = !(has3dModel && options.onOpenModelSection);
    modelButton.textContent = t(
      "stagePreview.openModel",
      "Open the 3D section",
    );
    if (!noElements) return;
    noteText.textContent = has3dModel
      ? t(
          "stagePreview.model",
          "This stage is a 3D model: see it in the 3D section. It has no 2D layer to draw here.",
        )
      : t(
          "stagePreview.empty",
          "No BG element yet. Add one to see the stage here.",
        );
  }

  function describe(): void {
    canvas.setAttribute(
      "aria-label",
      t(
        "stagePreview.label",
        "The stage as a match shows it. Click an element to select it.",
      ),
    );
  }

  async function decodeMissingSprites(): Promise<void> {
    if (sffBytes === null) return;
    if (!sheetLoaded) {
      const sheet = await loadSpriteSheet(sffBytes, options.bridgeOptions);
      spriteMeta = new Map<string, Sprite>();
      if (sheet.ok) {
        for (const group of sheet.spriteGroups) {
          for (const sprite of group.sprites) {
            spriteMeta.set(
              spriteRequestKey(sprite.group, sprite.image),
              sprite,
            );
          }
        }
      }
      sheetLoaded = true;
    }
    const hasAnimationControllers = (stage.bgCtrlDefs ?? []).some((group) =>
      (group.controllers ?? []).some((c) => c.type === "anim"),
    );
    const wanted = collectSpriteRequests(
      stage.elements ?? [],
      stage.animations ?? null,
      hasAnimationControllers,
    );
    const missing = wanted.filter(
      ([group, image]) => !pixels.has(spriteRequestKey(group, image)),
    );
    if (missing.length === 0) return;
    const results = await resolveSpritePixels(
      sffBytes,
      missing,
      null,
      options.bridgeOptions,
    );
    missing.forEach(([group, image], index) => {
      const result = results[index];
      if (result?.ok) {
        pixels.set(spriteRequestKey(group, image), {
          pixels: result.pixels,
          width: result.width,
          height: result.height,
        });
      }
    });
  }

  /** Gives the module the stage as it is now; frees the previous one only once the new one answers. */
  async function placeLayers(): Promise<void> {
    const opened = await openStage(stage, options.bridgeOptions);
    if (!opened.ok) return;
    const table = await setStageSprites(
      opened.handle,
      [...spriteMeta.values()],
      options.bridgeOptions,
    );
    if (!table.ok) {
      await closeStage(opened.handle, options.bridgeOptions);
      return;
    }
    const previous = handle;
    handle = opened.handle;
    if (previous !== null) await closeStage(previous, options.bridgeOptions);
    const drawn = await drawStage(
      opened.handle,
      0,
      moduleCamera(stage, { x: 0, y: 0 }),
      GAME_VIEW,
      options.bridgeOptions,
    );
    // The module answers `null` for a tick with no layer to draw.
    if (drawn.ok) layers = drawn.layers ?? [];
  }

  function showNothingDrawn(): void {
    if ((stage.elements ?? []).length === 0) return;
    const nothing = plan.length === 0;
    note.hidden = !nothing;
    canvas.hidden = nothing;
    if (nothing) {
      modelButton.hidden = true;
      noteText.textContent = t(
        "stagePreview.nothing",
        "Nothing to draw yet: give an element a sprite, or show a hidden layer.",
      );
    }
  }

  function paint(): void {
    const localCoord = resolveLocalCoordSize(stage.bgDef);
    const factor = canvasFactor(localCoord.width);
    const shown = layers.filter((layer) =>
      isLayerVisible(visibility, layer.index),
    );
    plan = buildDrawPlan(shown, pixels, factor);
    const width = GAME_VIEW.width * factor;
    const height = GAME_VIEW.height * factor;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    drawComposition(canvas, plan, selected, false);
    showNothingDrawn();
  }

  async function redraw(): Promise<void> {
    showNote();
    if (disposed || (stage.elements ?? []).length === 0) return;
    try {
      await decodeMissingSprites();
      await placeLayers();
    } catch {
      // The module could not answer: the last layers stay on the canvas.
    }
    if (!disposed) paint();
  }

  // One draw at a time, the newest request wins: an edit made while a draw is
  // running asks for one more draw after it, never for one per keystroke.
  let running: Promise<void> | null = null;
  let again = false;
  function schedule(): void {
    if (running !== null) {
      again = true;
      return;
    }
    running = (async () => {
      do {
        again = false;
        await redraw();
      } while (again);
      running = null;
    })();
  }

  canvas.addEventListener("click", (event) => {
    const point = canvasPointFromClient(
      canvas.getBoundingClientRect(),
      canvas.width,
      canvas.height,
      event.clientX,
      event.clientY,
    );
    if (point === null) return;
    const index = pickElementAt(plan, point.x, point.y);
    if (index !== null) options.onSelect?.(index);
  });

  describe();
  showNote();
  const unsubscribeLocale = onLocaleChange(() => {
    describe();
    showNote();
  });
  schedule();

  return {
    refresh: schedule,
    setSelected(index) {
      selected = index;
      if (!disposed) drawComposition(canvas, plan, selected, false);
    },
    setVisibility(next) {
      visibility = next;
      paint();
    },
    async idle() {
      while (running !== null) await running;
    },
    dispose() {
      disposed = true;
      unsubscribeLocale();
      if (handle !== null) {
        void closeStage(handle, options.bridgeOptions);
        handle = null;
      }
    },
  };
}
