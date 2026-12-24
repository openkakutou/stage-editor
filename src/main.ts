import "@openkakutou/web-ui-kit/tokens.css";
import { fieldCommand } from "./editor/field-command.ts";
import { readFileAsBytes } from "./input/stage-file-input.ts";
import "@openkakutou/web-ui-kit";
import "./style.css";
import {
  type Command,
  type WuikLocaleSwitcherElement,
  type WuikShortcutsPanelElement,
  createThemeController,
} from "@openkakutou/web-ui-kit";
import { commandStack } from "./document/command-stack-store.ts";
import type { StageDocument } from "./document/stage-document-store.ts";
import {
  getStageDocument,
  hasUnsavedStageChanges,
  markStageDocumentSaved,
  setStageDocument,
} from "./document/stage-document-store.ts";
import {
  animationOf,
  frameAtTick,
  startTickOfFrame,
} from "./editor/animation-edits.ts";
import {
  type BgCtrlEditorHandle,
  controllerLabel,
  renderBgCtrlEditor,
} from "./editor/bgctrl-editor.ts";
import { controllersTargeting } from "./editor/bgctrl-model.ts";
import { renderCharacteristicsEditor } from "./editor/characteristics-editor.ts";
import type { ElementsEditorHandle } from "./editor/elements-editor.ts";
import { renderElementsEditor } from "./editor/elements-editor.ts";
import { buildFrameStrip } from "./editor/frame-strip.ts";
import type { FrameStrip } from "./editor/frame-strip.ts";
import { renderLayerPanel } from "./editor/layer-panel.ts";
import type { LayerPanelHandle } from "./editor/layer-panel.ts";
import { renderModelEditor } from "./editor/model-editor.ts";
import type { ModelPreviewOptions } from "./editor/model-preview.ts";
import {
  type ModelSession,
  createModelSession,
} from "./editor/model-session.ts";
import type { SaveExportHandle } from "./editor/save-export.ts";
import { renderSaveExport } from "./editor/save-export.ts";
import { forgetFolder } from "./editor/save-folder.ts";
import { createSpritePicker } from "./editor/sprite-picker.ts";
import type { SpritePicker } from "./editor/sprite-picker.ts";
import { renderUndoRedoControls } from "./editor/undo-redo-controls.ts";
import { getI18n, initAppI18n, onLocaleChange, t } from "./i18n/i18n.ts";
import { renderStageFileInput } from "./input/stage-file-input-view.ts";
import type { StageFolderInputOptions } from "./input/stage-file-input.ts";
import { askConfirmation } from "./shell/confirm-dialog.ts";

import { appShortcutManager } from "./shortcuts/app-shortcut-manager.ts";
import { handleAppShortcutKeydown } from "./shortcuts/app-shortcuts.ts";
import {
  bindShortcutLabel,
  formatShortcutTitle,
} from "./shortcuts/shortcut-label.ts";
import { renderShortcutsPanelSection } from "./shortcuts/shortcuts-panel-section.ts";
import { appVersion } from "./version.ts";
import {
  INITIAL_VISIBILITY,
  type LayerVisibility,
  MODEL_LAYER,
  toggleHidden,
  toggleShowAlone,
} from "./viewer/layer-visibility.ts";
import { renderStagePreview } from "./viewer/stage-preview.ts";
import type {
  ElementDragSession,
  StagePreviewHandle,
} from "./viewer/stage-preview.ts";
import { loadSpriteSheet } from "./wasm/bridge.ts";
import type {
  BGCtrl,
  BGCtrlDef,
  BGElement,
  SpriteGroup,
  StageData,
} from "./wasm/types.ts";
import { renderNewStageWizard } from "./wizard/new-stage-wizard.ts";

// The app's own brand name -- a proper noun, deliberately never translated,
// same convention as every sibling OpenKakutou app. See
// .vibe/decisions/008-i18n-integration-approach.md.
const THEME_STORAGE_KEY = "stage-editor-theme";
const APP_TITLE = "Stage Editor";

export interface RenderAppOptions {
  /** Forwarded to the file input's and the sprite sheet's WASM bridge calls; injectable for testing. */
  bridgeOptions?: StageFolderInputOptions["bridgeOptions"];
  /** Forwarded to the 3D model's renderer and loaders; injectable for testing. */
  modelPreviewOptions?: ModelPreviewOptions;
}

/**
 * Keyboard shortcut wiring (backlog item 009) module-level state, mirroring
 * `lifebar-editor`'s own identical shape: `appShortcutManager` is a
 * long-lived singleton outliving any one `renderApp` call, so a repeated
 * call (a real reload never does this, but tests calling it many times
 * against the same jsdom `window` do) must tear down what a *previous* call
 * attached before attaching its own, the same "replace, not append"
 * contract `renderApp` already gives its own DOM content.
 */
let currentShortcutKeydownListener:
  | ((event: KeyboardEvent) => void)
  | undefined;
/** Undo/Redo's own label bindings -- stable for a whole `renderApp` call (their buttons are created once, not recreated per document load). */
let currentToolbarShortcutLabelUnbinds: Array<() => void> = [];
/** Save/Export's button is recreated on every `mountDocument` call (a new file loaded, or the wizard used again) -- rebound each time, unlike the toolbar bindings above. */
let unbindSaveExportLabel: (() => void) | undefined;
/** Add BG Element's button is recreated on every structural change to the elements editor (even more often than Save/Export's) -- rebound after every such rerender. */
let unbindAddElementLabel: (() => void) | undefined;
let currentShortcutsPanelElement: WuikShortcutsPanelElement | undefined;
/**
 * Save/Export's own internal locale-change subscription (backlog item 010)
 * -- unlike `unbindSaveExportLabel` above (a shortcut-hint binding this file
 * owns directly), this one lives inside `save-export.ts` itself and must be
 * stopped the same "replace, don't accumulate" way before every fresh
 * `renderSaveExport` call, or a repeated document load/reload keeps piling
 * up listeners pointed at detached DOM. See .vibe/decisions/008.
 */
let unsubscribeSaveExportLocale: (() => void) | undefined;
/** This whole render's own top-level locale-change subscription (backlog item 010), covering everything this file retranslates directly. */
let currentUnsubscribeLocaleChange: (() => void) | undefined;

/**
 * Builds the app's root frame — a `web-ui-kit` `<wuik-app-shell>` with the
 * app title (plus version) in the toolbar, the stage file input (backlog
 * item 002), the New Stage Wizard (backlog item 005) as an alternative
 * entry point, the characteristics + BG element editors (backlog item
 * 003), the 3D model And stage settings editor (backlog item 006), and the
 * Save/Export button (backlog item 004) as `<main>` content, appearing
 * automatically once a stage loads or is created. Mirrors
 * `stage-viewer-web`'s own scaffold adoption: no sidebar/tabs yet, default
 * light theme only.
 */
export function renderApp(
  root: HTMLElement,
  version: string,
  options: RenderAppOptions = {},
): void {
  root.replaceChildren();

  if (currentShortcutKeydownListener !== undefined) {
    window.removeEventListener("keydown", currentShortcutKeydownListener);
    currentShortcutKeydownListener = undefined;
  }
  for (const unbind of currentToolbarShortcutLabelUnbinds) {
    unbind();
  }
  currentToolbarShortcutLabelUnbinds = [];
  unbindSaveExportLabel?.();
  unbindSaveExportLabel = undefined;
  unsubscribeSaveExportLocale?.();
  unsubscribeSaveExportLocale = undefined;
  unbindAddElementLabel?.();
  unbindAddElementLabel = undefined;
  if (currentShortcutsPanelElement !== undefined) {
    currentShortcutsPanelElement.manager = undefined;
    currentShortcutsPanelElement = undefined;
  }
  currentUnsubscribeLocaleChange?.();
  currentUnsubscribeLocaleChange = undefined;

  // The open stage and what is shown of it, read by `documentChanged` below
  // (called by the undo/redo controls as soon as they exist, so declared first).
  let previewHandle: StagePreviewHandle | undefined;
  let layerPanelHandle: LayerPanelHandle | undefined;
  /** The 3D model's row is the chosen one: its fields are in the right column in place of an element's. */
  let modelSelected = false;
  let currentSpritePicker: SpritePicker | undefined;
  /** The frame of the chosen anim element's animation whose fields are on the right, the strip's folding, the strip built. */
  let chosenFrame = 0;
  let framesFolded = false;
  let frameStrip: FrameStrip | null = null;
  let frameStripElement: BGElement | null = null;
  let frameStripFocusPending = false;
  /** The panel of the BG controllers; its own edits do not build it again (a rebuild on a blur would take the focus away). */
  let bgCtrlHandle: BgCtrlEditorHandle | undefined;
  let bgCtrlEditing = false;
  /** Whether the Controllers tab is the one shown: the stage then outlines what the selected controller acts on. */
  let controllersTabActive = false;
  let controllerTargets: number[] = [];
  /** The open stage's 3D model and its one renderer: drawn in the middle, edited in the 3D tab, freed when another stage is opened. */
  let modelSession: ModelSession | undefined;
  let visibility: LayerVisibility = INITIAL_VISIBILITY;
  /** The selected elements, by reference; the layer list changes it, the fields editor reads it. */
  let selectedElements = new Set<BGElement>();
  /** Set once the user agreed to drop the unsaved changes ("Open another stage…"), so the New Stage Wizard does not ask a second time. */
  let discardConfirmed = false;
  /** Set by `mountDocument`: the selection changed from the list or the stage; shows it in the fields, the list and the drawing. */
  let selectionChanged: (() => void) | undefined;

  const shell = document.createElement("wuik-app-shell");

  const toolbar = document.createElement("wuik-toolbar");
  toolbar.slot = "toolbar";
  toolbar.setAttribute("role", "banner");
  const toolbarRow = document.createElement("div");
  toolbarRow.className = "app-toolbar";

  const title = document.createElement("span");
  title.className = "app-title";
  title.textContent = APP_TITLE;
  const versionLabel = document.createElement("span");
  versionLabel.className = "app-version";
  versionLabel.textContent = `v${version}`;
  const brand = document.createElement("div");
  brand.className = "app-brand";
  brand.append(title, versionLabel);

  // What is open, and whether it has changes the file does not: always shown
  // once a stage is open, never only after a first edit.
  const stageName = document.createElement("span");
  stageName.className = "app-stage-name";
  const unsavedTag = document.createElement("wuik-tag");
  unsavedTag.className = "app-unsaved";
  unsavedTag.setAttribute("role", "status");
  const stageState = document.createElement("div");
  stageState.className = "app-stage-state";
  stageState.append(stageName, unsavedTag);

  // Undo/Redo (backlog item 008): the explicit toolbar-control reachability
  // path, plus (item 009) a rebindable keyboard shortcut via the shared
  // shortcut manager wired at the bottom of this function.
  const undoRedoSection = document.createElement("div");
  undoRedoSection.className = "app-undo-redo";
  undoRedoSection.hidden = true;
  const undoRedoControls = renderUndoRedoControls(undoRedoSection, {
    onChange: () => documentChanged(),
  });
  currentToolbarShortcutLabelUnbinds.push(
    bindShortcutLabel(
      undoRedoControls.undoButton,
      appShortcutManager,
      "undo",
      t("actions.undo", "Undo"),
    ),
    bindShortcutLabel(
      undoRedoControls.redoButton,
      appShortcutManager,
      "redo",
      t("actions.redo", "Redo"),
    ),
  );

  const saveExportContainer = document.createElement("div");
  saveExportContainer.className = "app-save";

  const openButton = document.createElement("wuik-button");
  openButton.setAttribute("variant", "secondary");
  openButton.dataset.action = "open-stage";
  openButton.textContent = t("shell.openStage", "Open another stage…");
  openButton.hidden = true;

  const themeController = createThemeController(THEME_STORAGE_KEY);
  themeController.start();
  const themeButton = document.createElement("wuik-button");
  themeButton.setAttribute("variant", "ghost");
  themeButton.dataset.action = "toggle-theme";
  function showThemeButton(): void {
    themeButton.textContent =
      themeController.current() === "dark"
        ? t("shell.themeLight", "Light theme")
        : t("shell.themeDark", "Dark theme");
  }
  showThemeButton();
  themeButton.addEventListener("click", () => {
    themeController.toggle();
    showThemeButton();
  });

  // Language switcher (backlog item 010): last in the toolbar, mirroring
  // every sibling OpenKakutou app's own placement.
  const localeSwitcher = document.createElement(
    "wuik-locale-switcher",
  ) as unknown as WuikLocaleSwitcherElement;
  localeSwitcher.className = "locale-switcher";
  localeSwitcher.setAttribute("label", t("app.languageLabel", "Language"));
  localeSwitcher.i18n = getI18n();

  const toolbarActions = document.createElement("div");
  toolbarActions.className = "app-toolbar__actions";
  toolbarActions.append(
    undoRedoSection,
    saveExportContainer,
    openButton,
    themeButton,
    localeSwitcher,
  );
  toolbarRow.append(brand, stageState, toolbarActions);
  toolbar.appendChild(toolbarRow);
  shell.appendChild(toolbar);

  const main = document.createElement("main");
  main.className = "app-main";
  const launchContainer = document.createElement("div");
  launchContainer.className = "launch";
  const fileInputContainer = document.createElement("div");
  const newStageWizardContainer = document.createElement("div");
  const backToStageButton = document.createElement("wuik-button");
  backToStageButton.setAttribute("variant", "secondary");
  backToStageButton.dataset.action = "back-to-stage";
  backToStageButton.hidden = true;
  const workspace = document.createElement("div");
  workspace.className = "workspace";
  workspace.hidden = true;
  const layersContainer = document.createElement("div");
  const bgCtrlContainer = document.createElement("div");
  /** The form of the selected controller or group: in the right column, where an element's fields are, while the Controllers tab is shown. */
  const bgCtrlFormContainer = document.createElement("div");
  bgCtrlFormContainer.hidden = true;
  const previewContainer = document.createElement("div");
  previewContainer.className = "workspace__stage";
  // The frames of the chosen anim element's animation, under the stage.
  const frameStripContainer = document.createElement("div");
  frameStripContainer.className = "workspace__frames";
  frameStripContainer.hidden = true;
  const stageColumn = document.createElement("div");
  stageColumn.className = "workspace__stage-column";
  stageColumn.append(previewContainer, frameStripContainer);
  const characteristicsContainer = document.createElement("div");
  const elementsContainer = document.createElement("div");
  const modelEditorContainer = document.createElement("div");
  const shortcutsPanelSectionContainer = document.createElement("div");

  // Reassigned by `mountDocument`/`rerenderElements` below, and read by the
  // keydown dispatcher and the locale-change subscription at the bottom of
  // this function -- `undefined` until a document is actually
  // loaded/created, so either safely no-ops via optional chaining rather
  // than throwing.
  let saveExportHandle: SaveExportHandle | undefined;
  let elementsHandle: ElementsEditorHandle | undefined;
  /** Set by `mountDocument`, re-invoked by the locale-change subscription below -- the exact same full-list-rebuild path a sprite-sheet decode already triggers, so a language switch preserves the current selection/expansion the same way. */
  let rerenderElements: (() => void) | undefined;

  function showUnsavedState(): void {
    const doc = getStageDocument();
    if (doc === null) {
      unsavedTag.hidden = true;
      stageName.textContent = "";
      return;
    }
    const unsaved = hasUnsavedStageChanges();
    unsavedTag.hidden = false;
    unsavedTag.dataset.state = unsaved ? "unsaved" : "saved";
    unsavedTag.textContent = unsaved
      ? t("shell.unsaved", "Unsaved changes")
      : t("shell.allSaved", "All changes saved");
    stageName.textContent = doc.fileName;
    stageName.title = doc.fileName;
  }

  function selectedIndices(elements: readonly BGElement[]): number[] {
    const indices: number[] = [];
    elements.forEach((element, index) => {
      if (selectedElements.has(element)) indices.push(index);
    });
    return indices;
  }

  /**
   * Moves elements by changing their `start`: each position the drag passes
   * is shown at once (without a step of the history), the release makes one
   * step, and a cancelled drag puts the values back and records nothing.
   */
  function beginElementMove(
    stageData: StageData,
    indices: readonly number[],
  ): ElementDragSession | null {
    const elements = stageData.elements ?? [];
    const originals = indices.flatMap((index) => {
      const element = elements[index];
      if (!element) return [];
      return [{ element, x: element.startX, y: element.startY }];
    });
    if (originals.length === 0) return null;
    type Moves = { dx: number; dy: number }[];
    const none = (): Moves => originals.map(() => ({ dx: 0, dy: 0 }));
    /** Puts every element at its original `start` plus its move. */
    function place(moves: Moves): void {
      originals.forEach((original, position) => {
        const move = moves[position] ?? { dx: 0, dy: 0 };
        original.element.startX = original.x + move.dx;
        original.element.startY = original.y + move.dy;
      });
    }
    let moved = none();
    return {
      move(moves) {
        moved = originals.map((_, position) => ({
          dx: moves[position]?.dx ?? 0,
          dy: moves[position]?.dy ?? 0,
        }));
        place(moved);
        showUnsavedState();
        elementsHandle?.refreshPosition();
        previewHandle?.refresh();
      },
      commit() {
        const finalMoves = moved;
        if (finalMoves.every((move) => move.dx === 0 && move.dy === 0)) return;
        const apply = (moves: Moves): void => {
          place(moves);
          elementsHandle?.refreshPosition();
        };
        handleEditCommand({
          do: () => apply(finalMoves),
          undo: () => apply(none()),
        });
      },
      cancel() {
        place(none());
        showUnsavedState();
        elementsHandle?.refreshPosition();
        previewHandle?.refresh();
      },
    };
  }

  /** The anim element the strip shows: the only one chosen, outside the Controllers tab and the model. */
  function stripElement(): BGElement | null {
    if (controllersTabActive || modelSelected) return null;
    if (selectedElements.size !== 1) return null;
    const [only] = [...selectedElements];
    if (only === undefined || only.type !== "anim") return null;
    return only;
  }

  /** Builds the strip again for the chosen element (or takes it away). */
  function renderStrip(): void {
    const doc = getStageDocument();
    const element = stripElement();
    // A strip built again in the same task (a choice, then an edit) keeps the focus it had.
    const hadFocus =
      frameStripFocusPending ||
      frameStripContainer.contains(document.activeElement);
    frameStripFocusPending = hadFocus;
    if (hadFocus) {
      queueMicrotask(() => {
        frameStripFocusPending = false;
      });
    }
    frameStrip = null;
    frameStripElement = element;
    if (doc === null || element === null) {
      frameStripContainer.replaceChildren();
      frameStripContainer.hidden = true;
      return;
    }
    const animation = animationOf(doc.stage, element.actionNumber);
    if (animation !== undefined) {
      chosenFrame = Math.min(chosenFrame, animation.frames.length - 1);
      chosenFrame = Math.max(chosenFrame, 0);
    }
    frameStrip = buildFrameStrip({
      stage: doc.stage,
      element,
      picker: currentSpritePicker,
      chosen: chosenFrame,
      folded: framesFolded,
      restoreFocus: hadFocus,
      onChoose: chooseFrame,
      onFold: (folded) => {
        framesFolded = folded;
        renderStrip();
      },
      onChange: handleEditCommand,
      changed: animationChanged,
    });
    frameStripContainer.replaceChildren(
      ...(frameStrip ? [frameStrip.element] : []),
    );
    frameStripContainer.hidden = frameStrip === null;
    showCurrentFrame(lastTick);
  }

  let lastTick = 0;

  /** Marks, in the strip, the frame the stage shows at `tick`. */
  function showCurrentFrame(tick: number): void {
    lastTick = tick;
    const doc = getStageDocument();
    if (doc === null || frameStripElement === null || frameStrip === null)
      return;
    const animation = animationOf(doc.stage, frameStripElement.actionNumber);
    frameStrip.setCurrent(
      animation === undefined ? null : frameAtTick(animation, tick),
    );
  }

  /** The user chose a frame: its fields show, and the stage goes to the tick the frame starts at. */
  function chooseFrame(index: number): void {
    const doc = getStageDocument();
    const element = stripElement();
    chosenFrame = index;
    if (doc !== null && element !== null) {
      const animation = animationOf(doc.stage, element.actionNumber);
      if (animation !== undefined) {
        previewHandle?.seek(startTickOfFrame(animation, index));
      }
    }
    renderStrip();
    rerenderElements?.();
  }

  /** An animation was edited, undone or redone: everything that shows it follows. */
  function animationChanged(): void {
    documentChanged();
    renderStrip();
    rerenderElements?.();
  }

  /**
   * Moves the offset of the chosen frame of the chosen anim element's
   * animation (a drag with Alt on the stage), as `beginElementMove` moves a
   * start: shown at once, one step on release, none when cancelled.
   */
  function beginFrameOffset(
    stageData: StageData,
    indices: readonly number[],
  ): ElementDragSession | null {
    const element = stripElement();
    const [index] = indices;
    if (element === null || indices.length !== 1 || index === undefined) {
      return null;
    }
    if ((stageData.elements ?? [])[index] !== element) return null;
    const animation = animationOf(stageData, element.actionNumber);
    const frame = animation?.frames[chosenFrame];
    if (frame === undefined) return null;
    const startX = frame.offsetX ?? 0;
    const startY = frame.offsetY ?? 0;
    let dx = 0;
    let dy = 0;
    const place = (moveX: number, moveY: number): void => {
      frame.offsetX = startX + moveX;
      frame.offsetY = startY + moveY;
    };
    return {
      move(moves) {
        dx = moves[0]?.dx ?? 0;
        dy = moves[0]?.dy ?? 0;
        place(dx, dy);
        showUnsavedState();
        rerenderElements?.();
        previewHandle?.refresh();
      },
      commit() {
        const finalX = dx;
        const finalY = dy;
        if (finalX === 0 && finalY === 0) return;
        handleEditCommand({
          do: () => {
            place(finalX, finalY);
            animationChanged();
          },
          undo: () => {
            place(0, 0);
            animationChanged();
          },
        });
      },
      cancel() {
        place(0, 0);
        showUnsavedState();
        rerenderElements?.();
        previewHandle?.refresh();
      },
    };
  }

  /** What the layers list marks as chosen: the model's row alone, or the elements. */
  function layerSelection(elements: readonly BGElement[]): number[] {
    if (modelSelected) return [MODEL_LAYER];
    return selectedIndices(elements);
  }

  /** The right column holds the controller's form while the Controllers tab is shown, else the model's fields when its row is chosen, else the element's. */
  function showFields(): void {
    bgCtrlFormContainer.hidden = !controllersTabActive;
    modelEditorContainer.hidden = controllersTabActive || !modelSelected;
    elementsContainer.hidden = controllersTabActive || modelSelected;
  }

  /** The model's row chosen (by the list, the stage's note, or "Add 3D model"). */
  function selectModel(): void {
    modelSelected = true;
    selectedElements.clear();
    selectionChanged?.();
  }

  /** The stage outlines the selected elements, or what the selected controller acts on while the Controllers tab is shown. */
  function showOutlines(): void {
    const elements = getStageDocument()?.stage.elements ?? [];
    previewHandle?.setSelected(
      controllersTabActive ? controllerTargets : selectedIndices(elements),
    );
  }

  /** Whatever shows the document follows an edit, an undo or a redo: the unsaved mark, the layers, the drawing. */
  function documentChanged(): void {
    showUnsavedState();
    const doc = getStageDocument();
    if (doc === null) return;
    const elements = doc.stage.elements ?? [];
    // An undo or a delete may have taken selected elements out of the list.
    for (const selected of selectedElements) {
      if (!elements.includes(selected)) selectedElements.delete(selected);
    }
    layerPanelHandle?.setElements(elements);
    layerPanelHandle?.setModel(doc.stage.bgDef.modelFile || null);
    layerPanelHandle?.setSelection(layerSelection(elements));
    if (!bgCtrlEditing) bgCtrlHandle?.refresh();
    showOutlines();
    previewHandle?.refresh();
  }

  /** One committed edit's undo/redo Command, pushed by the characteristics or the 3D editor -- hoisted so both the initial mount and a locale-triggered re-render use the exact same callback. */
  function handleEditCommand(command: Command): void {
    commandStack.push(command);
    undoRedoControls.refresh();
  }

  /**
   * Wires a stage document (from a real file load, or freshly built by the
   * New Stage Wizard) into the document store and the editor screens.
   * `spriteSheetBytes: null` skips listing the sprite sheet entirely — the wizard
   * path has no real sprite sheet to decode, so every BG element reference
   * simply reads as unverifiable rather than the editor waiting on a
   * decode that will never resolve. `focusCharacteristics` moves focus into
   * the characteristics editor once mounted — the wizard commits
   * immediately with no second confirm screen, so this is the only
   * positive confirmation a keyboard/screen-reader user gets that creation
   * actually landed.
   */
  function mountDocument(
    doc: StageDocument,
    spriteSheetBytes: Uint8Array | null,
    focusCharacteristics: boolean,
  ): void {
    forgetFolder();
    // Undo/redo only ever applies to the currently loaded document — an
    // undo step from a document that's about to be replaced would corrupt
    // the new one (see .vibe/decisions/006). Cleared before the swap so no
    // stale history survives it.
    commandStack.clear();
    undoRedoControls.refresh();

    setStageDocument(doc);
    discardConfirmed = false;
    visibility = INITIAL_VISIBILITY;
    selectedElements = new Set<BGElement>();
    modelSelected = false;
    // The sprite sheet (.sff) the stage draws from: the one it came with, or the
    // one the user chooses (a new stage has none).
    let sheetBytes = spriteSheetBytes;
    const showCharacteristics = (): void =>
      renderCharacteristicsEditor(characteristicsContainer, doc.stage, {
        onChange: handleEditCommand,
        onBoundFocus: (side) => previewHandle?.showBound(side),
        onSpriteSheet: (file) => void attachSpriteSheet(file),
        onMusic: (file) => void attachMusic(file),
        musicBytes: () => doc.musicBytes ?? null,
      });
    showCharacteristics();
    // The previous stage's renderer is freed before the new one is made.
    modelSession?.dispose();
    modelSession = createModelSession(
      doc.stage,
      {
        modelBytes: doc.modelBytes,
        environmentBytes: doc.environmentBytes,
      },
      { previewOptions: options.modelPreviewOptions },
    );
    renderModelEditor(modelEditorContainer, doc.stage, modelSession, {
      onChange: handleEditCommand,
    });
    unbindSaveExportLabel?.();
    unsubscribeSaveExportLocale?.();
    saveExportHandle = renderSaveExport(saveExportContainer, {
      // The model and its lighting file are held by the model session (the user
      // may have chosen them since the stage opened): a save writes those.
      getStageDocument: () => {
        const saved = getStageDocument();
        if (saved === null) return null;
        return {
          ...saved,
          modelBytes: modelSession?.modelBytes ?? saved.modelBytes,
          environmentBytes:
            modelSession?.environmentBytes ?? saved.environmentBytes,
        };
      },
      markStageDocumentSaved: () => {
        markStageDocumentSaved();
        showUnsavedState();
      },
    });
    unsubscribeSaveExportLocale = saveExportHandle.unsubscribeLocale;
    unbindSaveExportLabel = bindShortcutLabel(
      saveExportHandle.button,
      appShortcutManager,
      "save-export",
      t("actions.saveExport", "Save"),
    );

    // Sprite reference validation needs the sheet's metadata, decoded via
    // a second, independent WASM module (see
    // .vibe/decisions/001-sff-wasm-bridged-directly-for-sprite-reference-validation.md).
    // Render once immediately (spriteGroups: null → every reference shows
    // as still loading), then again once decoded. A decode failure never
    // reaches the user as a crash — it's the same failure shape as an
    // absent sheet as far as this editor is concerned: no verifiable
    // sprite list, so every reference falls back to unverifiable/invalid
    // rather than the editor hanging on "loading" forever.
    let spriteGroups: SpriteGroup[] | null = sheetBytes === null ? [] : null;

    // Sprites are chosen among thumbnails, with the sheet this stage came with.
    const spritePicker = createSpritePicker({
      getSheet: () => {
        if (sheetBytes === null || spriteGroups === null) return null;
        return { sffBytes: sheetBytes, spriteGroups };
      },
    });

    currentSpritePicker = spritePicker;

    rerenderElements = () => {
      elementsHandle = renderElementsEditor(
        elementsContainer,
        doc.stage,
        spriteGroups,
        {
          selectedElements,
          spritePicker,
          animationFrame: chosenFrame,
          onAnimationChange: animationChanged,
          onSelectionChange: () => {
            layerPanelHandle?.setSelection(
              layerSelection(doc.stage.elements ?? []),
            );
            showOutlines();
          },
          controllersOf: (element) => {
            const stageData = doc.stage;
            const index = (stageData.elements ?? []).indexOf(element);
            const groups = stageData.bgCtrlDefs ?? [];
            return controllersTargeting(
              stageData.elements ?? [],
              groups,
              index,
            ).map((place) => ({
              place,
              label: controllerLabel(
                (groups[place.group]?.controllers ?? [])[
                  place.controller
                ] as BGCtrl,
                groups[place.group] as BGCtrlDef,
                stageData.elements ?? [],
              ),
            }));
          },
          onOpenController: (place) => {
            openSection("controllers");
            bgCtrlHandle?.select(place);
          },
          onChange: (command) => {
            commandStack.push(command);
            undoRedoControls.refresh();
          },
        },
      );
    };
    rerenderElements();

    selectionChanged = () => {
      layerPanelHandle?.setSelection(layerSelection(doc.stage.elements ?? []));
      chosenFrame = 0;
      renderStrip();
      showFields();
      showOutlines();
      rerenderElements?.();
    };

    bgCtrlHandle?.dispose();
    bgCtrlHandle = renderBgCtrlEditor(
      bgCtrlContainer,
      bgCtrlFormContainer,
      doc.stage,
      {
        onChange: (command) => {
          bgCtrlEditing = true;
          handleEditCommand(command);
          bgCtrlEditing = false;
        },
        onTargetsChange: (indices) => {
          controllerTargets = indices;
          showOutlines();
        },
      },
    );

    const mountPreview = (): void => {
      previewHandle?.dispose();
      previewHandle = renderStagePreview(
        previewContainer,
        doc.stage,
        sheetBytes,
        {
          bridgeOptions: options.bridgeOptions,
          model: modelSession,
          elementDrag: {
            selected: () => selectedIndices(doc.stage.elements ?? []),
            begin: (indices, offset) => {
              if (offset) return beginFrameOffset(doc.stage, indices);
              return beginElementMove(doc.stage, indices);
            },
            nudge: (moves) => {
              const session = beginElementMove(
                doc.stage,
                moves.map((move) => move.index),
              );
              session?.move(moves);
              session?.commit();
            },
          },
          onTick: showCurrentFrame,
          onOpenModelSection: selectModel,
          onSelect: (index) => {
            modelSelected = false;
            selectedElements.clear();
            const picked = (doc.stage.elements ?? [])[index];
            if (picked) selectedElements.add(picked);
            selectionChanged?.();
          },
        },
      );
    };
    mountPreview();
    layerPanelHandle?.dispose();
    layerPanelHandle = renderLayerPanel(layersContainer, {
      elements: doc.stage.elements ?? [],
      selection: [],
      visibility,
      model: doc.stage.bgDef.modelFile
        ? { label: doc.stage.bgDef.modelFile }
        : null,
      onAddModel: selectModel,
      onSelectionChange: (indices) => {
        const elements = doc.stage.elements ?? [];
        modelSelected = indices.includes(MODEL_LAYER);
        selectedElements.clear();
        for (const index of indices) {
          const picked = elements[index];
          if (picked) selectedElements.add(picked);
        }
        selectionChanged?.();
      },
      onToggleHidden: (indices) => {
        const allHidden = indices.every((index) =>
          visibility.hidden.has(index),
        );
        for (const index of indices) {
          if (allHidden === visibility.hidden.has(index)) {
            visibility = toggleHidden(visibility, index);
          }
        }
        layerPanelHandle?.setVisibility(visibility);
        previewHandle?.setVisibility(visibility);
      },
      onToggleAlone: (index) => {
        visibility = toggleShowAlone(visibility, index);
        layerPanelHandle?.setVisibility(visibility);
        previewHandle?.setVisibility(visibility);
      },
      onAdd: () => elementsHandle?.triggerAddElement(),
      onRemove: () => elementsHandle?.triggerDeleteSelection(),
    });
    // The list's Add button carries the Add shortcut's hint; it is built once
    // per document, so the hint is bound once too.
    unbindAddElementLabel?.();
    const addElementButton = layersContainer.querySelector<HTMLElement>(
      '[data-action="add-element"]',
    );
    if (addElementButton) {
      unbindAddElementLabel = bindShortcutLabel(
        addElementButton,
        appShortcutManager,
        "add-element",
        t("actions.addElement", "Add BG Element"),
      );
    }
    showWorkspace();
    showFields();
    documentChanged();

    const decodeSheet = (): void => {
      if (sheetBytes === null) {
        spriteGroups = [];
        rerenderElements?.();
        return;
      }
      spriteGroups = null;
      const decoding = sheetBytes;
      loadSpriteSheet(decoding, options.bridgeOptions)
        .then((sheetResult) => {
          if (decoding !== sheetBytes) return;
          spriteGroups = sheetResult.ok ? sheetResult.spriteGroups : [];
        })
        .catch(() => {
          if (decoding === sheetBytes) spriteGroups = [];
        })
        .finally(() => {
          if (decoding === sheetBytes) rerenderElements?.();
        });
    };
    if (sheetBytes !== null) decodeSheet();

    /** A sprite sheet chosen from the disk: the stage names it, draws from it and offers its sprites; undo puts the old one (or none) back. */
    async function attachSpriteSheet(file: File): Promise<void> {
      const bytes = await readFileAsBytes(file);
      const before = {
        name: doc.stage.bgDef.spriteFile,
        bytes: sheetBytes,
        fileName: doc.sffFileName,
        saved: doc.sffBytes,
      };
      const after = {
        name: file.name,
        bytes: bytes as Uint8Array | null,
        fileName: file.name,
        saved: bytes,
      };
      const apply = (state: typeof before): void => {
        doc.stage.bgDef.spriteFile = state.name;
        sheetBytes = state.bytes;
        // What a save writes beside the .def.
        doc.sffFileName = state.fileName;
        doc.sffBytes = state.saved;
        decodeSheet();
        mountPreview();
        showCharacteristics();
      };
      apply(after);
      handleEditCommand(
        fieldCommand({ oldValue: before, newValue: after, apply }),
      );
    }

    /** A music file chosen from the disk: the stage names it and the app keeps its bytes, to play them and to save them beside the .def; undo puts the old one back. */
    async function attachMusic(file: File): Promise<void> {
      const bytes = await readFileAsBytes(file);
      const before = {
        name: doc.stage.musicFile ?? "",
        bytes: doc.musicBytes ?? null,
      };
      const after = { name: file.name, bytes: bytes as Uint8Array | null };
      const apply = (state: typeof before): void => {
        doc.stage.musicFile = state.name;
        doc.musicBytes = state.bytes;
        showCharacteristics();
      };
      apply(after);
      handleEditCommand(
        fieldCommand({ oldValue: before, newValue: after, apply }),
      );
    }

    if (focusCharacteristics) {
      // The first field: the kit's text field gives the focus to its native input.
      characteristicsContainer
        .querySelector<HTMLElement>("wuik-text-input, input")
        ?.focus();
    }
  }

  renderStageFileInput(fileInputContainer, {
    onLoaded: (result) => mountDocument(result, result.sffBytes, false),
    bridgeOptions: options.bridgeOptions,
  });

  // No locale-sensitive state of its own -- re-invoked wholesale by the
  // locale-change subscription below, same as `rerenderElements` above.
  function refreshWizard(): void {
    renderNewStageWizard(newStageWizardContainer, {
      onCreated: (doc) => mountDocument(doc, null, true),
      hasUnsavedChanges: () => !discardConfirmed && hasUnsavedStageChanges(),
    });
  }
  refreshWizard();

  // Keyboard Shortcuts panel (backlog item 009): the only discovery path
  // for this brand-new capability, so it starts expanded and sits at the
  // bottom of the main content -- after Save/Export, not above it, so it
  // doesn't push more load-bearing content down the page on first paint.
  // See .vibe/decisions/007-remappable-shortcuts-actions-and-batch-delete-design.md.
  // Retranslates its own header label internally on a locale change (see
  // shortcuts-panel-section.ts) -- nothing for this file to wire up.
  currentShortcutsPanelElement = renderShortcutsPanelSection(
    shortcutsPanelSectionContainer,
    appShortcutManager,
  );

  // First screen: what the app does, then the two ways in. With a stage open,
  // "Open another stage…" brings it back (after asking, when there are unsaved
  // changes) and "Back to the stage" leaves it again.
  const launchHeading = document.createElement("h1");
  launchHeading.className = "launch__title";
  const launchLead = document.createElement("p");
  launchLead.className = "launch__lead";
  const launchOr = document.createElement("p");
  launchOr.className = "launch__or";
  function showLaunchTexts(): void {
    launchHeading.textContent = t("launch.heading", "Edit a stage");
    launchLead.textContent = t(
      "launch.lead",
      "Open a stage folder to change its camera, its layers and its shadow, and save it without breaking it. Or start a new stage.",
    );
    launchOr.textContent = t("launch.or", "Or start from scratch");
    backToStageButton.textContent = t("shell.backToStage", "Back to the stage");
  }
  showLaunchTexts();
  launchContainer.append(
    launchHeading,
    launchLead,
    fileInputContainer,
    launchOr,
    newStageWizardContainer,
    backToStageButton,
  );

  function showWorkspace(): void {
    launchContainer.hidden = true;
    workspace.hidden = false;
    openButton.hidden = false;
    undoRedoSection.hidden = false;
    showUnsavedState();
  }

  function showLaunch(): void {
    const hasDocument = getStageDocument() !== null;
    launchContainer.hidden = false;
    workspace.hidden = true;
    undoRedoSection.hidden = true;
    backToStageButton.hidden = !hasDocument;
  }

  openButton.addEventListener("click", () => {
    if (!hasUnsavedStageChanges()) {
      discardConfirmed = true;
      showLaunch();
      return;
    }
    void askConfirmation({
      heading: t("shell.discardHeading", "Discard changes?"),
      message: t(
        "shell.discardConfirm",
        "You have unsaved changes to this stage. Opening another stage will discard them.",
      ),
      confirmLabel: t("shell.discardConfirmLabel", "Discard and open"),
      cancelLabel: t("shell.discardKeep", "Keep editing"),
    }).then((discard) => {
      if (!discard) return;
      discardConfirmed = true;
      showLaunch();
    });
  });
  backToStageButton.addEventListener("click", () => {
    discardConfirmed = false;
    showWorkspace();
  });

  // The workspace: layers and settings to the left, the stage large in the
  // middle, the selected element's fields to the right.
  const sections = [
    {
      key: "layers",
      label: ["workspace.layers", "Layers"],
      container: layersContainer,
    },
    {
      key: "controllers",
      label: ["workspace.controllers", "Controllers"],
      container: bgCtrlContainer,
    },
    {
      key: "stage",
      label: ["workspace.stage", "Stage"],
      container: characteristicsContainer,
    },
    {
      key: "keys",
      label: ["workspace.keys", "Keys"],
      container: shortcutsPanelSectionContainer,
    },
  ] as const;
  const tabs = document.createElement("wuik-tabs");
  tabs.className = "workspace__tabs";
  const tabPanels = sections.map((section) => {
    const panel = document.createElement("wuik-tab-panel");
    panel.setAttribute("label", t(section.label[0], section.label[1]));
    panel.dataset.section = section.key;
    panel.appendChild(section.container);
    tabs.appendChild(panel);
    return panel;
  });
  const side = document.createElement("div");
  side.className = "workspace__side";
  side.appendChild(tabs);
  const fieldsColumn = document.createElement("div");
  fieldsColumn.className = "workspace__fields";
  fieldsColumn.append(
    elementsContainer,
    modelEditorContainer,
    bgCtrlFormContainer,
  );
  modelEditorContainer.hidden = true;
  workspace.append(side, stageColumn, fieldsColumn);
  main.append(launchContainer, workspace);
  shell.appendChild(main);

  /** Selects a tab from the app's own code (the kit's `select`, no focus move). */
  function openSection(key: (typeof sections)[number]["key"]): void {
    const index = sections.findIndex((section) => section.key === key);
    tabs.select(index);
  }

  tabs.addEventListener("wuik-tab-change", (event) => {
    const { index } = (event as CustomEvent<{ index: number }>).detail;
    controllersTabActive = sections[index]?.key === "controllers";
    renderStrip();
    showFields();
    showOutlines();
  });

  /** `<wuik-tabs>` has no relabel API: the panel and its rendered tab button are rewritten in place. */
  function retranslateTabs(): void {
    const buttons =
      tabs.shadowRoot?.querySelectorAll<HTMLButtonElement>('[role="tab"]');
    sections.forEach((section, index) => {
      const label = t(section.label[0], section.label[1]);
      tabPanels[index]?.setAttribute("label", label);
      const button = buttons?.[index];
      if (button) button.textContent = label;
    });
  }

  root.appendChild(shell);

  currentShortcutKeydownListener = (event: KeyboardEvent) => {
    handleAppShortcutKeydown(event, appShortcutManager, {
      onSaveExport: () => saveExportHandle?.triggerSaveExport(),
      onUndo: () => undoRedoControls.undo(),
      onRedo: () => undoRedoControls.redo(),
      onAddElement: () => elementsHandle?.triggerAddElement(),
      onDeleteSelection: () => elementsHandle?.triggerDeleteSelection(),
    });
  };
  window.addEventListener("keydown", currentShortcutKeydownListener);

  /**
   * Recomputes `element`'s shortcut-hint `title`/`aria-keyshortcuts` from
   * the manager's current live binding and a freshly translated base label
   * -- called directly here (backlog item 010) rather than by re-calling
   * `bindShortcutLabel`, which would attach a second, permanent `"change"`
   * listener onto the shared, long-lived `appShortcutManager` on every
   * language switch. See .vibe/decisions/008-i18n-integration-approach.md.
   */
  function applyShortcutHint(
    element: HTMLElement,
    actionId: string,
    key: string,
    defaultLabel: string,
  ): void {
    const binding = appShortcutManager.getBinding(actionId);
    element.title = formatShortcutTitle(t(key, defaultLabel), binding);
  }

  // Live locale switching (backlog item 010): re-translates every piece of
  // "chrome" this file owns directly -- the switcher's own label, the
  // Undo/Redo buttons' text and shortcut-hint title/aria-keyshortcuts, and
  // Save/Export's own shortcut-hint title (its visible text/status
  // retranslates itself, from its own internal subscription) -- and
  // re-invokes the characteristics/model/elements editors' and the
  // wizard's own existing render calls, which preserve every bit of
  // in-progress state each one already threads through (selection,
  // expansion, the model editor's live preview session). The stage file
  // input, the 3D live preview's own failure banner, and the Keyboard
  // Shortcuts panel each retranslate themselves internally. See
  // .vibe/decisions/008-i18n-integration-approach.md.
  currentUnsubscribeLocaleChange = onLocaleChange(() => {
    localeSwitcher.setAttribute("label", t("app.languageLabel", "Language"));
    openButton.textContent = t("shell.openStage", "Open another stage…");
    showThemeButton();
    showLaunchTexts();
    retranslateTabs();
    showUnsavedState();
    undoRedoControls.undoButton.textContent = t("actions.undo", "Undo");
    undoRedoControls.redoButton.textContent = t("actions.redo", "Redo");
    applyShortcutHint(
      undoRedoControls.undoButton,
      "undo",
      "actions.undo",
      "Undo",
    );
    applyShortcutHint(
      undoRedoControls.redoButton,
      "redo",
      "actions.redo",
      "Redo",
    );
    const addButton = layersContainer.querySelector<HTMLElement>(
      '[data-action="add-element"]',
    );
    if (addButton) {
      applyShortcutHint(
        addButton,
        "add-element",
        "actions.addElement",
        "Add BG Element",
      );
    }
    if (saveExportHandle) {
      applyShortcutHint(
        saveExportHandle.button,
        "save-export",
        "actions.saveExport",
        "Save",
      );
    }

    const loadedStage = getStageDocument()?.stage;
    if (loadedStage) {
      renderCharacteristicsEditor(characteristicsContainer, loadedStage, {
        onChange: handleEditCommand,
        onBoundFocus: (side) => previewHandle?.showBound(side),
      });
      if (modelSession) {
        renderModelEditor(modelEditorContainer, loadedStage, modelSession, {
          onChange: handleEditCommand,
        });
      }
      rerenderElements?.();
    }
    refreshWizard();
  });
}

async function mount(): Promise<void> {
  await initAppI18n();
  const app = document.querySelector<HTMLDivElement>("#app");
  if (app) {
    renderApp(app, appVersion);
  }
}

if (document.readyState === "complete") {
  void mount();
} else {
  window.addEventListener("load", () => void mount(), { once: true });
}
