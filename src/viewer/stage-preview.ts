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
// by a click, and outlines every selected one. A 3D stage's model is drawn
// behind the canvas, from the `ModelLayer` it is given (the 3D tab changes
// what that holds); the canvas then paints the 2D layers over it.
//
// shortcut: animation does not play; upgrade when the editor needs to judge
// timing against the 2D layers.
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
import type { BGCamera, DrawnLayer, Sprite, StageData } from "../wasm/types.ts";
import { GAME_VIEW, canvasFactor } from "./background-camera.ts";
import {
  INITIAL_PLAYBACK_STATE,
  type PlaybackState,
  advancePlayback,
  stepPlayback,
} from "./background-composition.ts";
import {
  type DrawCommand,
  type ResolvedSpritePixels,
  buildDrawPlan,
  collectSpriteRequests,
  resolveLocalCoordSize,
  spriteRequestKey,
} from "./background-composition.ts";
import {
  type CameraController,
  bindCameraInput,
  createCameraController,
} from "./camera-controller.ts";
import { cameraRange } from "./camera-state.ts";
import { defaultDrawComposition } from "./canvas-draw.ts";
import { clearFill } from "./clear-color.ts";
import {
  INITIAL_VISIBILITY,
  type LayerVisibility,
  MODEL_LAYER,
  isLayerVisible,
} from "./layer-visibility.ts";
import { START_DISTANCE, maxFightersDistance } from "./match-zoom.ts";
import {
  DISTANCE_STEPS,
  buildDistanceControl,
  buildTransportControls,
  buildViewModeSelect,
} from "./preview-controls.ts";
import { unitsOfView, viewPixelsPerUnit } from "./stage-drag.ts";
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
    selectedElementIndices: readonly number[],
    hasModelLayer: boolean,
    fill: string | null,
  ) => void;
  /** The 3D model drawn behind the canvas, for a stage that has one. */
  model?: ModelLayer;
  /** Schedules the next playback frame. Defaults to the real global; injectable for deterministic testing. */
  requestAnimationFrame?: (callback: FrameRequestCallback) => number;
  /** Cancels a scheduled playback frame. Defaults to the real global; injectable for deterministic testing. */
  cancelAnimationFrame?: (handle: number) => void;
  /** What a drag of the selected elements, or an arrow key, does to the document. */
  elementDrag?: ElementDragHost;
  /** Called with the element index when the user clicks an element on the stage. */
  onSelect?: (index: number) => void;
  /** Called with the tick the preview is on, after each change of it (playing, a step, a reset, a seek). */
  onTick?: (tick: number) => void;
  /** Opens the section where a 3D stage's model file is chosen, when the folder did not give it. */
  onOpenModelSection?: () => void;
}

/** What the stage preview needs of a 3D model: where it is drawn, and whether there is one to draw (read at every draw, the 3D tab may give or take the model away). */
export interface ModelLayer {
  readonly element: HTMLElement;
  readonly modelBytes: Uint8Array | null;
  /** How the model is looked at: in the match's frame (the camera of this preview moves it) or by a free orbit camera. */
  mode(): "match" | "free";
  setMode(mode: "match" | "free"): void;
  /** Where the camera looks from, as the layers are placed. */
  setCamera(camera: BGCamera): void;
  setPlaying(playing: boolean): void;
  /** Shows or hides the model (its row of the layers list). */
  setVisible(visible: boolean): void;
  step(): void;
  reset(): void;
  /** The stage's camera fields or the model's placement were edited. */
  refresh(): void;
}

/** What a drag of elements does to the document (`main.ts`). */
export interface ElementMove {
  index: number;
  /** Whole units of `start`. */
  dx: number;
  dy: number;
}

export interface ElementDragSession {
  /** The elements are this far from where they were when the drag began. */
  move(moves: readonly ElementMove[]): void;
  commit(): void;
  cancel(): void;
}

export interface ElementDragHost {
  /** The indices of the selected elements: a press inside the box of one of them drags them all, the arrow keys move them. */
  selected(): number[];
  /** Starts moving them (with `offset`, a press with Alt: the offset of the chosen animation frame, not the element's start), `null` when they cannot be moved. */
  begin(indices: readonly number[], offset: boolean): ElementDragSession | null;
  /** Moves them by `moves` in one step (an arrow key). */
  nudge(moves: readonly ElementMove[]): void;
}

/** The sides of the camera's bounds whose line the preview can show. */
export type BoundSide = "left" | "right" | "high" | "low";

export interface StagePreviewHandle {
  /** Draws again from the stage as it is now (call after every edit). */
  refresh(): void;
  /** The elements to outline, by index. */
  setSelected(indices: readonly number[]): void;
  /** Shows the line of a camera bound (the camera goes to it) while its field is edited; `null` takes it away. */
  showBound(side: BoundSide | null): void;
  setVisibility(visibility: LayerVisibility): void;
  /** Goes to a tick and draws it (a playing preview pauses): where the chosen frame of an animation is. */
  seek(tick: number): void;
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

  const note = document.createElement("wuik-empty-state");
  note.className = "stage-preview__empty";
  const noteText = document.createElement("span");
  const modelButton = document.createElement("wuik-button");
  modelButton.setAttribute("variant", "secondary");
  modelButton.dataset.action = "open-model-section";
  modelButton.hidden = true;
  modelButton.slot = "actions";
  modelButton.addEventListener("click", () => options.onOpenModelSection?.());
  note.append(noteText, modelButton);
  // The box the stage is drawn in, of the canvas's own shape: the 3D model's
  // layer behind, the canvas over it.
  const stack = document.createElement("div");
  stack.className = "stage-preview__stack";
  const canvas = document.createElement("canvas");
  canvas.className = "stage-preview__canvas";
  canvas.setAttribute("role", "img");
  if (options.model) stack.append(options.model.element);
  stack.append(canvas);
  const controls = document.createElement("div");
  controls.className = "stage-preview__controls";
  const tickLabel = document.createElement("span");
  tickLabel.className = "stage-preview__tick";
  const localeRefreshers: Array<() => void> = [];
  // The stage box and its note share the room the controls leave.
  const area = document.createElement("div");
  area.className = "stage-preview__area";
  area.append(stack, note);
  root.append(area, controls);

  let spriteMeta = new Map<string, Sprite>();
  const pixels = new Map<string, ResolvedSpritePixels>();
  let layers: readonly DrawnLayer[] = [];
  let plan: DrawCommand[] = [];
  let selected: readonly number[] = [];
  let visibility: LayerVisibility = INITIAL_VISIBILITY;
  let handle: number | null = null;
  /** Where the playback is: never part of the stage, so playing leaves the document as it is. */
  let playback: PlaybackState = INITIAL_PLAYBACK_STATE;
  let playing = false;
  let lastFrameTimestamp: number | null = null;
  let frameHandle: number | null = null;
  const requestFrame =
    options.requestAnimationFrame ??
    globalThis.requestAnimationFrame.bind(globalThis);
  const cancelFrame =
    options.cancelAnimationFrame ??
    globalThis.cancelAnimationFrame.bind(globalThis);
  let disposed = false;
  let sheetLoaded = sffBytes === null;

  /** Whether a 3D model is drawn now: the stage names one and its file is held. */
  function hasModelLayer(): boolean {
    return options.model !== undefined && options.model.modelBytes !== null;
  }

  /** Whether the free orbit camera is on: the model is looked at from outside and the layers are not drawn. */
  function freeCameraOn(): boolean {
    return options.model?.mode() === "free" && hasModelLayer();
  }

  function showNote(): void {
    const noElements = (stage.elements ?? []).length === 0;
    const has3dModel = stage.bgDef.modelFile !== "";
    const modelShown = hasModelLayer();
    const nothingToShow = noElements && !modelShown;
    if (options.model) options.model.element.hidden = !modelShown;
    stack.hidden = nothingToShow;
    controls.hidden = nothingToShow;
    canvas.hidden = noElements || freeCameraOn();
    note.hidden = !nothingToShow;
    modelButton.hidden = !(has3dModel && options.onOpenModelSection);
    modelButton.textContent = t("stagePreview.openModel", "Open the 3D model");
    if (!nothingToShow) return;
    noteText.textContent = has3dModel
      ? t(
          "stagePreview.model",
          "This stage is a 3D model, and its file was not in the folder. Choose its file in the 3D model row to see it here.",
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

  /** The camera the module places the layers for: a 3D stage's 2D layers stay on the origin, its model has a camera of its own (as in the viewer). */
  function layersCamera(): BGCamera {
    return camera.camera();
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
    await drawCurrentTick(opened.handle);
  }

  /** Asks the opened stage for the layers of the tick the playback is on. */
  async function drawCurrentTick(opened: number): Promise<void> {
    const drawn = await drawStage(
      opened,
      Math.floor(playback.elapsedTicksExact),
      layersCamera(),
      GAME_VIEW,
      options.bridgeOptions,
    );
    // The module answers `null` for a tick with no layer to draw.
    if (drawn.ok) layers = drawn.layers ?? [];
  }

  function showNothingDrawn(): void {
    if ((stage.elements ?? []).length === 0) return;
    // A model drawn behind the canvas is something to see, whatever the 2D layers place.
    const nothing = plan.length === 0 && !hasModelLayer();
    note.hidden = !nothing;
    stack.hidden = nothing;
    controls.hidden = nothing;
    canvas.hidden = nothing || freeCameraOn();
    if (nothing) {
      modelButton.hidden = true;
      modelButton.slot = "actions";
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
    drawComposition(
      canvas,
      plan,
      selected,
      hasModelLayer(),
      clearFill(stage.bgDef),
    );
    showNothingDrawn();
  }

  /** `reopen`: the stage may have changed, give it to the module again; a frame of the playback only asks for the next tick. */
  async function redraw(reopen: boolean): Promise<void> {
    showNote();
    if (disposed || (stage.elements ?? []).length === 0) return;
    try {
      await decodeMissingSprites();
      if (reopen || handle === null) await placeLayers();
      else await drawCurrentTick(handle);
    } catch {
      // The module could not answer: the last layers stay on the canvas.
    }
    if (!disposed) paint();
  }

  // One draw at a time, the newest request wins: an edit made while a draw is
  // running asks for one more draw after it, never for one per keystroke.
  let running: Promise<void> | null = null;
  let again = false;
  let reopenAgain = false;
  function schedule(reopen = true): void {
    if (running !== null) {
      again = true;
      reopenAgain = reopenAgain || reopen;
      return;
    }
    running = (async () => {
      let reopenNow = reopen;
      do {
        again = false;
        await redraw(reopenNow);
        reopenNow = reopenAgain;
        reopenAgain = false;
      } while (again);
      running = null;
    })();
  }

  function showTick(): void {
    const tick = Math.floor(playback.elapsedTicksExact);
    tickLabel.textContent = t("stagePreview.tick", "Tick {{tick}}", {
      tick: String(tick),
    });
    options.onTick?.(tick);
  }

  function onFrame(timestamp: number): void {
    frameHandle = null;
    if (!playing || disposed) return;
    const gap =
      lastFrameTimestamp === null ? 0 : timestamp - lastFrameTimestamp;
    lastFrameTimestamp = timestamp;
    playback = advancePlayback(playback, gap);
    showTick();
    schedule(false);
    frameHandle = requestFrame(onFrame);
  }

  // The camera of the preview, one for the layers and the model, as in the
  // viewer: the game window moves inside the bounds, at the zoom of the
  // fighters' distance; the overview is fixed.
  function onCameraChange(): void {
    options.model?.setCamera(camera.camera());
    syncCameraControls();
    placeBound();
    schedule(false);
  }
  const camera: CameraController = createCameraController(
    stage,
    onCameraChange,
  );
  options.model?.setCamera(camera.camera());

  function togglePlay(): void {
    playing = !playing;
    options.model?.setPlaying(playing);
    transport.showPlaying(playing);
    if (playing) {
      // A resume never counts the time spent paused.
      lastFrameTimestamp = null;
      frameHandle = requestFrame(onFrame);
    } else if (frameHandle !== null) {
      cancelFrame(frameHandle);
      frameHandle = null;
    }
  }

  const transport = buildTransportControls(
    {
      onTogglePlay: togglePlay,
      onStep: () => {
        playback = stepPlayback(playback);
        options.model?.step();
        showTick();
        schedule(false);
      },
      onReset: () => {
        playback = INITIAL_PLAYBACK_STATE;
        lastFrameTimestamp = null;
        options.model?.reset();
        showTick();
        // Puts the camera back at the round start too, which draws again.
        camera.reset();
        schedule(false);
      },
    },
    localeRefreshers,
  );
  controls.append(transport.element, tickLabel);
  showTick();

  // The view choice, the fighters' distance (for a stage that zooms) and the
  // free camera (for a stage with a model): the camera's own controls.
  const farthest = maxFightersDistance(stage);
  function stepOfDistance(distance: number): number {
    if (farthest <= 0) return 0;
    return Math.round(Math.min(1, distance / farthest) * DISTANCE_STEPS);
  }
  const viewModeSelect = buildViewModeSelect(
    camera.viewMode(),
    (next) => {
      if (next !== camera.viewMode()) camera.setViewMode(next);
    },
    localeRefreshers,
  );
  const distanceOfStep = (step: number): number =>
    (farthest * step) / DISTANCE_STEPS;
  const distance = buildDistanceControl(
    stepOfDistance(START_DISTANCE),
    distanceOfStep,
    (step) => camera.setFightersDistance(distanceOfStep(step)),
    localeRefreshers,
  );
  const hasDistance = camera.zoomEnabled() && farthest > 0;
  const freeButton = document.createElement("wuik-button");
  freeButton.setAttribute("variant", "secondary");
  freeButton.dataset.action = "toggle-free-camera";
  freeButton.addEventListener("click", () => {
    const model = options.model;
    if (!model) return;
    model.setMode(model.mode() === "free" ? "match" : "free");
    showNote();
    syncCameraControls();
  });
  // One row where the stage's column is wide, two where it is not.
  controls.append(viewModeSelect);
  if (hasDistance) controls.append(distance.element);
  controls.append(freeButton);

  function syncCameraControls(): void {
    const free = freeCameraOn();
    const at = camera.fightersDistance() ?? START_DISTANCE;
    distance.setStep(stepOfDistance(at));
    distance.setVisible(camera.viewMode() === "game-window" && !free);
    viewModeSelect.setAttribute("value", camera.viewMode());
    viewModeSelect.toggleAttribute("disabled", free);
    freeButton.hidden = !hasModelLayer();
    const model = options.model;
    if (model?.mode() === "free") {
      freeButton.textContent = t("stagePreview.matchCamera", "Match camera");
    } else {
      freeButton.textContent = t("stagePreview.freeCamera", "Free camera");
    }
  }
  syncCameraControls();
  localeRefreshers.push(syncCameraControls);

  // The camera is moved by dragging the stage or with the arrow keys while it
  // has the focus, in the game window; not while the free camera is on, which
  // takes the drag for itself.
  const movable: CameraController = {
    ...camera,
    movable: () => camera.movable() && !freeCameraOn(),
  };
  localeRefreshers.push(
    bindCameraInput(
      stack,
      stack,
      movable,
      resolveLocalCoordSize(stage.bgDef).width,
    ),
  );

  // The line of a camera bound, at the edge the bound is, while its field is
  // edited. The camera goes to that bound so the line is where the picture ends.
  let boundSide: BoundSide | null = null;
  const boundLine = document.createElement("div");
  boundLine.className = "stage-preview__bound";
  boundLine.hidden = true;
  stack.append(boundLine);
  function boundValue(side: BoundSide): number {
    return stage.cameraBounds[side];
  }
  function placeBound(): void {
    if (boundSide === null) {
      boundLine.hidden = true;
      return;
    }
    boundLine.hidden = false;
    boundLine.dataset.side = boundSide;
    const names: Record<BoundSide, string> = {
      left: t("stagePreview.boundLeft", "Left bound"),
      right: t("stagePreview.boundRight", "Right bound"),
      high: t("stagePreview.boundHigh", "Top bound"),
      low: t("stagePreview.boundLow", "Bottom bound"),
    };
    boundLine.textContent = `${names[boundSide]} ${boundValue(boundSide)}`;
  }
  function goToBound(side: BoundSide): void {
    if (camera.viewMode() !== "game-window") camera.setViewMode("game-window");
    const range = cameraRange(stage, camera.camera().zoom);
    const at = camera.position();
    if (side === "left") camera.moveTo({ x: range.left, y: at.y });
    if (side === "right") camera.moveTo({ x: range.right, y: at.y });
    if (side === "high") camera.moveTo({ x: at.x, y: range.high });
    if (side === "low") camera.moveTo({ x: at.x, y: range.low });
  }

  // A click anywhere in the box picks the element under it (the canvas may
  // let the pointer through to the model behind it, which turns on a drag):
  // the click that ends a drag moves the model and picks nothing.
  const DRAG_DISTANCE = 4;
  let pressedAt: { x: number; y: number } | null = null;
  stack.addEventListener("pointerdown", (event) => {
    pressedAt = { x: event.clientX, y: event.clientY };
  });
  stack.addEventListener("click", (event) => {
    const start = pressedAt;
    pressedAt = null;
    if (start !== null) {
      const moved = Math.hypot(
        event.clientX - start.x,
        event.clientY - start.y,
      );
      if (moved > DRAG_DISTANCE) return;
    }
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

  // Dragging the selected elements, and moving them with the arrow keys: what
  // a press inside the box of a selected element does, where a press anywhere
  // else moves the camera. In capture, so that the camera's handlers (on the
  // same box) do not see the press.
  const DRAG_START_PIXELS = 4;
  const drag = options.elementDrag;
  interface Press {
    x: number;
    y: number;
    /** The canvas's width on the page when the press began. */
    width: number;
    indices: number[];
    session: ElementDragSession | null;
    cancelled: boolean;
    /** The press held Alt: it moves the animation frame's offset. */
    offset: boolean;
    last: string;
  }
  let press: Press | null = null;
  let swallowClick = false;

  function movesFor(
    deltaViewX: number,
    deltaViewY: number,
    indices: readonly number[],
  ): ElementMove[] {
    const zoom = camera.camera().zoom;
    const elements = stage.elements ?? [];
    return indices.map((index) => {
      const element = elements[index];
      if (!element) return { index, dx: 0, dy: 0 };
      const perUnit = viewPixelsPerUnit(stage, element, zoom);
      return {
        index,
        dx: unitsOfView(deltaViewX, perUnit.x),
        dy: unitsOfView(deltaViewY, perUnit.y),
      };
    });
  }

  function endPress(): void {
    press = null;
    window.removeEventListener("pointermove", onDragMove);
    window.removeEventListener("pointerup", onDragUp);
    window.removeEventListener("pointercancel", onDragCancel);
    window.removeEventListener("keydown", onDragKey, true);
  }

  function onDragMove(event: PointerEvent): void {
    const current = press;
    if (current === null || current.cancelled) return;
    const pixelsX = event.clientX - current.x;
    const pixelsY = event.clientY - current.y;
    if (current.session === null) {
      if (Math.hypot(pixelsX, pixelsY) < DRAG_START_PIXELS) return;
      current.session = drag?.begin(current.indices, current.offset) ?? null;
      if (current.session === null) {
        endPress();
        return;
      }
    }
    const toView = GAME_VIEW.width / current.width;
    const moves = movesFor(pixelsX * toView, pixelsY * toView, current.indices);
    const key = JSON.stringify(moves);
    if (key === current.last) return;
    current.last = key;
    current.session.move(moves);
  }

  function onDragUp(): void {
    const current = press;
    if (current === null) return;
    const dragged = current.session !== null || current.cancelled;
    if (current.session !== null && !current.cancelled)
      current.session.commit();
    if (dragged) {
      swallowClick = true;
      // No click follows a release outside the box: do not eat the next one.
      setTimeout(() => {
        swallowClick = false;
      }, 0);
    }
    endPress();
  }

  function onDragCancel(): void {
    const current = press;
    if (current === null) return;
    if (current.session !== null && !current.cancelled)
      current.session.cancel();
    endPress();
  }

  function onDragKey(event: KeyboardEvent): void {
    const current = press;
    if (event.key !== "Escape" || current === null || current.session === null)
      return;
    event.preventDefault();
    event.stopPropagation();
    current.session.cancel();
    current.cancelled = true;
  }

  /** The selected elements whose box holds the point, as the plan drew them. */
  function selectedHolding(clientX: number, clientY: number): number[] {
    const selectedNow = drag?.selected() ?? [];
    if (selectedNow.length === 0) return [];
    const point = canvasPointFromClient(
      canvas.getBoundingClientRect(),
      canvas.width,
      canvas.height,
      clientX,
      clientY,
    );
    if (point === null) return [];
    const holds = plan.some(
      (command) =>
        selectedNow.includes(command.elementIndex) &&
        point.x >= command.x &&
        point.x < command.x + command.width &&
        point.y >= command.y &&
        point.y < command.y + command.height,
    );
    return holds ? selectedNow : [];
  }

  if (drag) {
    stack.addEventListener(
      "pointerdown",
      (event) => {
        if (event.button !== 0 || freeCameraOn() || canvas.hidden) return;
        const indices = selectedHolding(event.clientX, event.clientY);
        if (indices.length === 0) return;
        event.stopImmediatePropagation();
        press = {
          x: event.clientX,
          y: event.clientY,
          width: canvas.getBoundingClientRect().width,
          indices,
          session: null,
          cancelled: false,
          offset: event.altKey,
          last: "",
        };
        window.addEventListener("pointermove", onDragMove);
        window.addEventListener("pointerup", onDragUp);
        window.addEventListener("pointercancel", onDragCancel);
        window.addEventListener("keydown", onDragKey, true);
      },
      true,
    );
    stack.addEventListener(
      "click",
      (event) => {
        if (!swallowClick) return;
        swallowClick = false;
        event.stopImmediatePropagation();
      },
      true,
    );
    stack.addEventListener(
      "keydown",
      (event) => {
        const step = event.shiftKey ? 10 : 1;
        const arrows: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, -step],
          ArrowDown: [0, step],
        };
        const delta = arrows[event.key];
        const indices = drag.selected();
        if (!delta || indices.length === 0 || freeCameraOn()) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        drag.nudge(
          indices.map((index) => ({ index, dx: delta[0], dy: delta[1] })),
        );
      },
      true,
    );
  }

  describe();
  showNote();
  const unsubscribeLocale = onLocaleChange(() => {
    describe();
    showNote();
    showTick();
    for (const refresh of localeRefreshers) refresh();
  });
  schedule();

  return {
    refresh: () => {
      // The camera's fields may have been edited: hold the camera inside
      // the new bounds at the new zoom, and give the model the new values.
      camera.moveTo(camera.position());
      options.model?.setCamera(camera.camera());
      options.model?.refresh();
      if (boundSide !== null) goToBound(boundSide);
      syncCameraControls();
      placeBound();
      schedule(true);
    },
    showBound(side) {
      boundSide = side;
      if (side !== null) goToBound(side);
      placeBound();
    },
    setSelected(index) {
      selected = index;
      if (!disposed)
        drawComposition(
          canvas,
          plan,
          selected,
          hasModelLayer(),
          clearFill(stage.bgDef),
        );
    },
    seek(tick) {
      if (disposed) return;
      if (playing) togglePlay();
      playback = { elapsedTicksExact: Math.max(0, tick) };
      showTick();
      schedule(false);
    },
    setVisibility(next) {
      visibility = next;
      options.model?.setVisible(isLayerVisible(next, MODEL_LAYER));
      paint();
    },
    async idle() {
      while (running !== null) await running;
    },
    dispose() {
      disposed = true;
      playing = false;
      endPress();
      if (frameHandle !== null) cancelFrame(frameHandle);
      frameHandle = null;
      unsubscribeLocale();
      if (handle !== null) {
        void closeStage(handle, options.bridgeOptions);
        handle = null;
      }
    },
  };
}
