// 3D Model And Stage Settings editor (backlog item 006): assign/remove a
// stage's 3D model and `.hdr` lighting file, edit its placement/scale, the
// 3D camera and perspective-scaling settings, and each player's starting
// depth. See .vibe/decisions/004 for the design reasoning behind most of the
// choices below.
//
// Since backlog item 019 this screen holds the fields only: the model is
// drawn in the middle of the editor, by the stage preview, from the
// `ModelSession` this screen is given (it owns the model and lighting bytes
// and the one renderer). Here a commit changes the stage and tells the
// session, which moves the drawn model at once; a plain field's commit never
// rebuilds this screen's DOM nor the renderer (decision 004, point 1).
//
// Every commit is one undoable step on the shared history (`onChange` gets
// its `Command`): a field's, or the assignment or removal of a file. Undo
// and redo put back the stage, the session and the fields shown. A step is
// applied before it is handed to `onChange`, and again by the history's own
// `do()`: both are written to be a no-op for a state already in effect.
//
// Per decision 004: Offset/Scale/Environment Intensity are hidden entirely
// until a model is assigned; Camera/Scaling/PlayerStartZ are offered only on a
// stage that names a model (decision 017, which replaces the second half of
// point 3: the library does not write them for a stage with no model);
// removing a file clears only its own reference, never
// the placement/scale fields (point 3); YShift is edited but never applied to
// the preview (point 6); Scaling and PlayerStartZ never trigger a preview
// update (point 7). Point 2 (the files re-selected every session) no longer
// holds for a stage opened from a folder: the folder's own files are read
// (decision 015).
import type { Command } from "@openkakutou/web-ui-kit";
import { t } from "../i18n/i18n.ts";
import { readFileAsBytes as defaultReadFileBytes } from "../input/stage-file-input.ts";
import type {
  BGdef,
  PlayerStartZ,
  Scaling,
  StageData,
  Written3DKeys,
} from "../wasm/types.ts";
import { fieldCommand } from "./field-command.ts";
import {
  type ModelBounds,
  defaultMeasureModel,
  placementFromBounds,
} from "./model-placement.ts";
import type { ModelSession } from "./model-session.ts";

export interface ModelEditorOptions {
  /** Called with the undo/redo step of every committed edit — assign/replace/remove a file, or a field change — after it was applied. */
  onChange?: (command: Command) => void;
  /** Reads a picked File's bytes. Defaults to the shared file-input reader; injectable for testing. */
  readFileBytes?: (file: File) => Promise<Uint8Array>;
  /** The bounds of a model's bytes, `null` when they cannot be had. Defaults to reading the glTF; injectable for testing. */
  measureModel?: (bytes: Uint8Array) => Promise<ModelBounds | null>;
}

export function renderModelEditor(
  root: HTMLElement,
  stage: StageData,
  session: ModelSession,
  options: ModelEditorOptions = {},
): void {
  const onChange = options.onChange ?? (() => {});
  const readFileBytes = options.readFileBytes ?? defaultReadFileBytes;
  const measureModel = options.measureModel ?? defaultMeasureModel;

  function rerender(): void {
    renderModelEditor(root, stage, session, options);
  }

  const callbacks: PanelCallbacks = {
    session,
    onChange,
    readFileBytes,
    measureModel,
    rerender,
    isShown: (element) => root.contains(element),
  };

  root.replaceChildren();
  const container = document.createElement("div");
  container.className = "model-editor";

  container.appendChild(buildModelPanel(stage, callbacks));
  container.appendChild(buildEnvironmentPanel(stage, callbacks));
  if (stage.bgDef.modelFile === "") {
    container.appendChild(buildNeedsModelHint());
  } else {
    container.appendChild(
      buildCameraPanel(stage.bgDef, stage.written3D, callbacks),
    );
    container.appendChild(buildScalingPanel(stage.scaling, callbacks));
    container.appendChild(
      buildPlayerStartZPanel(stage.playerStartZ, callbacks),
    );
  }

  root.appendChild(container);
}

/**
 * The 3D camera, the perspective scaling and the players' depth are written
 * for a model stage only: the stage library leaves them out of a stage with no
 * model, and refuses to save an edit of them. One line says how to get them.
 */
function buildNeedsModelHint(): HTMLElement {
  const hint = document.createElement("p");
  hint.className = "model-editor__needs-model";
  hint.textContent = t(
    "model.needsModelHint",
    "The 3D camera, perspective scaling and player depth belong to a 3D stage. Add a model above to make this one a 3D stage.",
  );
  return hint;
}

interface PanelCallbacks {
  session: ModelSession;
  onChange: (command: Command) => void;
  readFileBytes: (file: File) => Promise<Uint8Array>;
  measureModel: (bytes: Uint8Array) => Promise<ModelBounds | null>;
  /** Builds the screen again: the fields shown follow what the stage and the session hold. */
  rerender: () => void;
  /** Whether `element` is still part of the screen (it is not once a rebuild replaced it). */
  isShown: (element: HTMLElement) => boolean;
}

/** One file of the stage (the model, or its lighting): the name the `.def` holds and the bytes drawn. */
interface AssetState {
  name: string;
  bytes: Uint8Array | null;
  /** The numbers a model assigned to a blank stage takes from Ikemen GO's defaults, or the stage's own. */
  numbers?: ModelNumbers;
}

/** What a stage that has a model reads when its file gives none: scale 1, fov 40, near 0.1, far 10000 (the library's `Parse`, `model_defaults_test.go`). */
interface ModelNumbers {
  offset: [number, number, number];
  scale: [number, number, number];
  fov: number;
  near: number;
  far: number;
  /** Whether the file says the [Model] section, and its offset and scale: only a written [Model] makes Ikemen GO work the ground line out from the model. */
  written: { section: boolean; offset: boolean; scale: boolean };
}

const IKEMEN_MODEL_NUMBERS: ModelNumbers = {
  offset: [0, 0, 0],
  scale: [1, 1, 1],
  fov: 40,
  near: 0.1,
  far: 10000,
  written: { section: false, offset: false, scale: false },
};

function readNumbers(stage: StageData): ModelNumbers {
  return {
    offset: [stage.model.offsetX, stage.model.offsetY, stage.model.offsetZ],
    scale: [stage.model.scaleX, stage.model.scaleY, stage.model.scaleZ],
    fov: stage.bgDef.fov,
    near: stage.bgDef.near,
    far: stage.bgDef.far,
    written: {
      section: stage.written3D.modelSection,
      offset: stage.written3D.modelOffset,
      scale: stage.written3D.modelScale,
    },
  };
}

export function writeNumbers(stage: StageData, numbers: ModelNumbers): void {
  [stage.model.offsetX, stage.model.offsetY, stage.model.offsetZ] =
    numbers.offset;
  [stage.model.scaleX, stage.model.scaleY, stage.model.scaleZ] = numbers.scale;
  stage.bgDef.fov = numbers.fov;
  stage.bgDef.near = numbers.near;
  stage.bgDef.far = numbers.far;
  stage.written3D.modelSection = numbers.written.section;
  stage.written3D.modelOffset = numbers.written.offset;
  stage.written3D.modelScale = numbers.written.scale;
}

/** Ikemen GO's numbers for a model, with the placement worked out from the model's bounds when they are known. */
export function numbersFor(
  stage: StageData,
  bounds: ModelBounds | null,
): ModelNumbers {
  if (bounds === null) return IKEMEN_MODEL_NUMBERS;
  const view = {
    localWidth: stage.bgDef.localCoordWidth || 320,
    localHeight: stage.bgDef.localCoordHeight || 240,
    fov: IKEMEN_MODEL_NUMBERS.fov,
    cameraTravel: Math.abs(stage.cameraBounds.right - stage.cameraBounds.left),
  };
  const placed = placementFromBounds(bounds, view);
  return {
    ...IKEMEN_MODEL_NUMBERS,
    offset: placed.offset,
    scale: placed.scale,
    written: { section: true, offset: true, scale: true },
  };
}

/** A blank stage: no 3D value set, none written to a file. A model assigned to it would be scaled to nothing. */
function hasNoModelNumbers(stage: StageData): boolean {
  const written = stage.written3D;
  const { scale, fov, near, far } = readNumbers(stage);
  return (
    scale.every((value) => value === 0) &&
    fov === 0 &&
    near === 0 &&
    far === 0 &&
    !written.modelScale &&
    !written.fov &&
    !written.near &&
    !written.far
  );
}

/**
 * The step that puts an asset in `after` from `before`: both set the stage's
 * name and the session's bytes, then rebuild the screen. A state already in
 * effect is left alone, so the history's `do()` right after the commit does
 * not draw the model a second time.
 */
function assetCommand(options: {
  before: AssetState;
  after: AssetState;
  read: () => AssetState;
  write: (state: AssetState) => void;
  rerender: () => void;
}): { apply: (state: AssetState) => void; command: Command } {
  function apply(state: AssetState): void {
    const current = options.read();
    if (current.name === state.name && current.bytes === state.bytes) return;
    options.write(state);
    options.rerender();
  }
  const command = fieldCommand({
    oldValue: options.before,
    newValue: options.after,
    apply,
  });
  return { apply, command };
}

function buildModelPanel(
  stage: StageData,
  callbacks: PanelCallbacks,
): HTMLElement {
  const { session } = callbacks;
  const panel = document.createElement("wuik-panel");
  panel.className = "model-editor__panel model-editor__model";
  const title = document.createElement("h2");
  title.textContent = t("model.modelPlacementHeading", "3D Model Placement");
  panel.appendChild(title);

  function changeModel(after: AssetState, bounds: ModelBounds | null): void {
    const takesDefaults = after.name !== "" && hasNoModelNumbers(stage);
    const defaults = numbersFor(stage, bounds);
    const { apply, command } = assetCommand({
      before: {
        name: stage.bgDef.modelFile,
        bytes: session.modelBytes,
        numbers: readNumbers(stage),
      },
      after: {
        ...after,
        numbers: takesDefaults ? defaults : readNumbers(stage),
      },
      read: () => ({ name: stage.bgDef.modelFile, bytes: session.modelBytes }),
      write: (state) => {
        stage.bgDef.modelFile = state.name;
        if (state.numbers) writeNumbers(stage, state.numbers);
        session.setModelBytes(state.bytes);
      },
      rerender: callbacks.rerender,
    });
    apply(takesDefaults ? { ...after, numbers: defaults } : after);
    callbacks.onChange(command);
  }

  panel.appendChild(
    buildAssetField({
      kindLabel: "model",
      kind: "model",
      accept: ".gltf,.glb",
      referencedName: stage.bgDef.modelFile,
      loaded: session.modelBytes !== null,
      onAssign: async (file) => {
        const bytes = await callbacks.readFileBytes(file);
        changeModel(
          { name: file.name, bytes },
          await callbacks.measureModel(bytes),
        );
      },
      onRemove: () => changeModel({ name: "", bytes: null }, null),
    }),
  );

  if (stage.bgDef.modelFile === "") {
    const hint = document.createElement("p");
    hint.className = "model-editor__hint";
    hint.textContent = t(
      "model.assignHint",
      "Assign a model file to edit its placement — any previously tuned values are kept.",
    );
    panel.appendChild(hint);
  }

  if (session.modelBytes !== null) {
    const fields = document.createElement("div");
    fields.className = "model-editor__field-grid";
    const offsets = modelOffsetFields().map((entry) => ({
      ...entry,
      keys: ["modelSection", "modelOffset"] as const,
    }));
    const scales = modelScaleFields().map((entry) => ({
      ...entry,
      keys: ["modelSection", "modelScale"] as const,
    }));
    for (const { field, label, keys } of [...offsets, ...scales]) {
      fields.appendChild(
        buildNumericField({
          field: `model.${field}`,
          label,
          read: () => stage.model[field],
          write: (value) => {
            stage.model[field] = value;
            session.updateTransform();
          },
          flags: { written3D: stage.written3D, keys },
          callbacks,
        }),
      );
    }
    panel.appendChild(buildSizeSlider(stage, session, callbacks));
    fields.appendChild(
      buildNumericField({
        field: "model.environmentIntensity",
        label: t("model.environmentIntensityLabel", "Environment Intensity"),
        read: () => stage.model.environmentIntensity,
        write: (value) => {
          stage.model.environmentIntensity = value;
        },
        callbacks,
      }),
    );
    panel.appendChild(fields);
  }

  return panel;
}

function buildEnvironmentPanel(
  stage: StageData,
  callbacks: PanelCallbacks,
): HTMLElement {
  const { session } = callbacks;
  const panel = document.createElement("wuik-panel");
  panel.className = "model-editor__panel model-editor__environment";
  const title = document.createElement("h2");
  title.textContent = t("model.lightingHeading", "3D Lighting");
  panel.appendChild(title);

  function changeEnvironment(after: AssetState): void {
    const { apply, command } = assetCommand({
      before: {
        name: stage.model.environment,
        bytes: session.environmentBytes,
      },
      after,
      read: () => ({
        name: stage.model.environment,
        bytes: session.environmentBytes,
      }),
      write: (state) => {
        stage.model.environment = state.name;
        session.setEnvironmentBytes(state.bytes);
      },
      rerender: callbacks.rerender,
    });
    apply(after);
    callbacks.onChange(command);
  }

  panel.appendChild(
    buildAssetField({
      kindLabel: "lighting file",
      kind: "environment",
      accept: ".hdr",
      referencedName: stage.model.environment,
      loaded: session.environmentBytes !== null,
      onAssign: async (file) => {
        const bytes = await callbacks.readFileBytes(file);
        changeEnvironment({ name: file.name, bytes });
      },
      onRemove: () => changeEnvironment({ name: "", bytes: null }),
    }),
  );

  return panel;
}

interface AssetFieldOptions {
  /** Used only to derive this field's `data-action` slug (e.g. `"remove-model"`, `"remove-lighting-file"`) -- never shown to the user. */
  kindLabel: string;
  /** Selects which translated remove-confirm prompt to show (there is no live-retranslation hook for composing it from `kindLabel` itself). */
  kind: "model" | "environment";
  accept: string;
  referencedName: string;
  /** Whether the file's bytes are held (the model is drawn): the reference then reads "Assigned". */
  loaded: boolean;
  onAssign: (file: File) => void;
  onRemove: () => void;
}

function buildAssetField(options: AssetFieldOptions): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "model-editor__asset-field";

  if (options.referencedName !== "") {
    const reference = document.createElement("p");
    reference.className = "model-editor__asset-reference";
    reference.textContent = options.loaded
      ? t("model.assignedLabel", "Assigned: {{name}}", {
          name: options.referencedName,
        })
      : t(
          "model.referencedLabel",
          "Referenced: {{name}} — select the file below to preview or edit it.",
          { name: options.referencedName },
        );
    wrapper.appendChild(reference);
  }

  const dropZone = document.createElement("wuik-file-drop-zone");
  dropZone.setAttribute("accept", options.accept);
  dropZone.className = "model-editor__drop-zone";
  dropZone.addEventListener("wuik-files-selected", (event) => {
    const detail = (event as CustomEvent<{ files: File[] }>).detail;
    const file = detail.files[0];
    if (file) options.onAssign(file);
  });
  wrapper.appendChild(dropZone);

  if (options.referencedName !== "") {
    wrapper.appendChild(
      buildRemoveControl(options.kindLabel, options.kind, options.onRemove),
    );
  }

  return wrapper;
}

function buildRemoveControl(
  kindLabel: string,
  kind: "model" | "environment",
  remove: () => void,
): HTMLElement {
  const container = document.createElement("div");
  container.className = "model-editor__remove-area";

  function renderIdle(): void {
    container.replaceChildren();
    const removeButton = document.createElement("wuik-button");
    removeButton.setAttribute("variant", "secondary");
    removeButton.dataset.action = `remove-${kindLabel.replace(/\s+/g, "-")}`;
    removeButton.textContent = t("model.removeButton", "Remove");
    removeButton.addEventListener("click", renderConfirm);
    container.appendChild(removeButton);
  }

  function renderConfirm(): void {
    container.replaceChildren();
    const prompt = document.createElement("span");
    prompt.className = "model-editor__remove-confirm-prompt";
    prompt.textContent =
      kind === "model"
        ? t("model.removeConfirmPromptModel", "Remove this model?")
        : t(
            "model.removeConfirmPromptEnvironment",
            "Remove this lighting file?",
          );
    const confirmButton = document.createElement("wuik-button");
    confirmButton.setAttribute("variant", "danger");
    confirmButton.dataset.action = `confirm-remove-${kindLabel.replace(/\s+/g, "-")}`;
    confirmButton.textContent = t(
      "model.confirmRemoveButton",
      "Confirm remove",
    );
    confirmButton.addEventListener("click", remove);
    const cancelButton = document.createElement("wuik-button");
    cancelButton.setAttribute("variant", "secondary");
    cancelButton.dataset.action = `cancel-remove-${kindLabel.replace(/\s+/g, "-")}`;
    cancelButton.textContent = t("model.cancelButton", "Cancel");
    cancelButton.addEventListener("click", renderIdle);
    container.append(prompt, confirmButton, cancelButton);
  }

  renderIdle();
  return container;
}

type ModelOffsetField = "offsetX" | "offsetY" | "offsetZ";
type ModelScaleField = "scaleX" | "scaleY" | "scaleZ";

function modelOffsetFields(): readonly {
  field: ModelOffsetField;
  label: string;
}[] {
  return [
    { field: "offsetX", label: t("model.offsetXLabel", "Offset X") },
    { field: "offsetY", label: t("model.offsetYLabel", "Offset Y") },
    { field: "offsetZ", label: t("model.offsetZLabel", "Offset Z") },
  ];
}

function modelScaleFields(): readonly {
  field: ModelScaleField;
  label: string;
}[] {
  return [
    { field: "scaleX", label: t("model.scaleXLabel", "Scale X") },
    { field: "scaleY", label: t("model.scaleYLabel", "Scale Y") },
    { field: "scaleZ", label: t("model.scaleZLabel", "Scale Z") },
  ];
}

type CameraField = "near" | "far" | "fov" | "yShift";

function cameraFields(): readonly {
  field: CameraField;
  label: string;
  livePreview: boolean;
}[] {
  return [
    {
      field: "near",
      label: t("model.cameraNearLabel", "Camera Near"),
      livePreview: true,
    },
    {
      field: "far",
      label: t("model.cameraFarLabel", "Camera Far"),
      livePreview: true,
    },
    {
      field: "fov",
      label: t("model.cameraFovLabel", "Camera Field Of View"),
      livePreview: true,
    },
    // yShift is edited but never applied to the preview — see .vibe/decisions/004, point 6.
    {
      field: "yShift",
      label: t("model.cameraYShiftLabel", "Camera Y Shift"),
      livePreview: false,
    },
  ];
}

function buildCameraPanel(
  bgDef: BGdef,
  written3D: Written3DKeys,
  callbacks: PanelCallbacks,
): HTMLElement {
  const { session } = callbacks;
  const panel = document.createElement("wuik-panel");
  panel.className = "model-editor__panel model-editor__camera";
  const title = document.createElement("h2");
  title.textContent = t("model.cameraHeading", "3D Camera");
  panel.appendChild(title);

  const fields = document.createElement("div");
  fields.className = "model-editor__field-grid";
  for (const { field, label, livePreview } of cameraFields()) {
    fields.appendChild(
      buildNumericField({
        field: `bgDef.${field}`,
        label,
        read: () => bgDef[field],
        write: (value) => {
          bgDef[field] = value;
          if (livePreview) session.updateCamera();
        },
        flags: { written3D, keys: [field] },
        callbacks,
      }),
    );
  }
  panel.appendChild(fields);
  return panel;
}

type ScalingField =
  | "depthToScreen"
  | "topZ"
  | "bottomZ"
  | "topScale"
  | "bottomScale";

function scalingFields(): readonly { field: ScalingField; label: string }[] {
  return [
    {
      field: "depthToScreen",
      label: t("model.scalingDepthToScreenLabel", "Depth To Screen"),
    },
    { field: "topZ", label: t("model.scalingTopZLabel", "Top Z") },
    { field: "bottomZ", label: t("model.scalingBottomZLabel", "Bottom Z") },
    {
      field: "topScale",
      label: t("model.scalingTopScaleLabel", "Top Scale"),
    },
    {
      field: "bottomScale",
      label: t("model.scalingBottomScaleLabel", "Bottom Scale"),
    },
  ];
}

function buildScalingPanel(
  scaling: Scaling,
  callbacks: PanelCallbacks,
): HTMLElement {
  const panel = document.createElement("wuik-panel");
  panel.className = "model-editor__panel model-editor__scaling";
  const title = document.createElement("h2");
  title.textContent = t("model.scalingHeading", "Perspective Scaling");
  panel.appendChild(title);

  const fields = document.createElement("div");
  fields.className = "model-editor__field-grid";
  // Scaling never has a visual effect in this model-only preview — no
  // player sprites are rendered there — so no field here triggers a
  // preview update (.vibe/decisions/004, point 7).
  for (const { field, label } of scalingFields()) {
    fields.appendChild(
      buildNumericField({
        field: `scaling.${field}`,
        label,
        read: () => scaling[field],
        write: (value) => {
          scaling[field] = value;
        },
        callbacks,
      }),
    );
  }
  panel.appendChild(fields);
  return panel;
}

type PlayerStartZField = keyof PlayerStartZ;

function playerStartZFields(): readonly {
  field: PlayerStartZField;
  label: string;
}[] {
  return (["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"] as const).map(
    (field, index) => ({
      field,
      label: t("model.playerStartZLabel", "Player {{n}} Start Z", {
        n: String(index + 1),
      }),
    }),
  );
}

function buildPlayerStartZPanel(
  playerStartZ: PlayerStartZ,
  callbacks: PanelCallbacks,
): HTMLElement {
  const panel = document.createElement("wuik-panel");
  panel.className = "model-editor__panel model-editor__player-start-z";
  const title = document.createElement("h2");
  title.textContent = t("model.playerStartDepthHeading", "Player Start Depth");
  panel.appendChild(title);

  const fields = document.createElement("div");
  fields.className =
    "model-editor__field-grid model-editor__field-grid--players";
  for (const { field, label } of playerStartZFields()) {
    fields.appendChild(
      buildNumericField({
        field: `playerStartZ.${field}`,
        label,
        read: () => playerStartZ[field],
        write: (value) => {
          playerStartZ[field] = value;
        },
        callbacks,
      }),
    );
  }
  panel.appendChild(fields);
  return panel;
}

interface NumericFieldOptions {
  /** The field's `data-field` name, e.g. `model.offsetX`. */
  field: string;
  label: string;
  /** The value the stage holds now. */
  read: () => number;
  /** Puts `value` in the stage (and in whatever draws it). Called by the commit, by undo and by redo. */
  write: (value: number) => void;
  /** The presence flags the stage library keeps for this key: set with the value, put back by undo. */
  flags?: { written3D: Written3DKeys; keys: readonly (keyof Written3DKeys)[] };
  callbacks: PanelCallbacks;
}

/** A field as undo and redo put it back: the value and the flags it sets. */
interface FieldState {
  value: number;
  flags: boolean[];
}

/**
 * Same commit-on-blur numeric field shape `characteristics-editor.ts`
 * already established: validating on every keystroke would flag a
 * legitimate in-progress value. A commit equal to the value in effect pushes
 * nothing; any other is one undoable step. `write` is where a field has its
 * live-preview effect (Offset/Scale/Camera Near/Far/fov, decision 004).
 */
function buildNumericField(options: NumericFieldOptions): HTMLElement {
  const { field, label, read, write, flags, callbacks } = options;
  const wrapper = document.createElement("div");
  wrapper.className = "model-editor__field";

  const inputId = `model-editor-${field}`;

  const labelEl = document.createElement("label");
  labelEl.className = "model-editor__label";
  labelEl.htmlFor = inputId;
  labelEl.setAttribute("aria-hidden", "true");
  labelEl.textContent = label;
  wrapper.appendChild(labelEl);

  // The kit's compact number box, named by its aria-label.
  const input = document.createElement("wuik-text-input") as HTMLElement & {
    value: string;
  };
  input.setAttribute("type", "number");
  input.setAttribute("compact", "");
  input.setAttribute("step", "any");
  input.setAttribute("aria-label", label);
  input.id = inputId;
  input.className = "model-editor__input";
  input.dataset.field = field;
  input.setAttribute("value", String(read()));
  wrapper.appendChild(input);

  const errorEl = document.createElement("span");
  errorEl.className = "model-editor__field-error";
  errorEl.hidden = true;
  wrapper.appendChild(errorEl);

  function setInvalid(message: string | null): void {
    if (message === null) {
      input.removeAttribute("error");
      input.removeAttribute("aria-invalid");
      errorEl.hidden = true;
      errorEl.textContent = "";
      return;
    }
    input.setAttribute("error", message);
    input.setAttribute("aria-invalid", "true");
    errorEl.hidden = false;
    errorEl.textContent = message;
  }

  function readFlags(): boolean[] {
    if (!flags) return [];
    return flags.keys.map((key) => flags.written3D[key]);
  }

  // Undo and redo may reach this field after a rebuild of the screen put
  // another input in its place: then the screen is built again from the stage.
  function apply(state: FieldState): void {
    write(state.value);
    if (flags) {
      flags.keys.forEach((key, index) => {
        flags.written3D[key] = state.flags[index] ?? false;
      });
    }
    if (!callbacks.isShown(input)) {
      callbacks.rerender();
      return;
    }
    input.value = String(state.value);
    setInvalid(null);
  }

  input.addEventListener("wuik-change", () => {
    const value = Number(input.value);
    if (input.value.trim() === "" || Number.isNaN(value)) {
      setInvalid(
        t("common.numberRequired", "{{label}} must be a number.", { label }),
      );
      return;
    }
    setInvalid(null);
    const oldValue = read();
    if (value === oldValue) return;
    const oldState: FieldState = { value: oldValue, flags: readFlags() };
    const newState: FieldState = {
      value,
      flags: (flags?.keys ?? []).map(() => true),
    };
    apply(newState);
    callbacks.onChange(
      fieldCommand({
        oldValue: oldState,
        newValue: newState,
        apply,
        coalesceKey: field,
      }),
    );
  });

  return wrapper;
}

/** Steps of the size slider to double or halve the model's size. */
const SIZE_STEPS_PER_DOUBLE = 10;

/**
 * The model's size as one slider, the three scales together, for a model whose
 * size the rule that placed it got wrong: it moves the picture as it moves, and
 * is one undo step once let go.
 */
function buildSizeSlider(
  stage: StageData,
  session: ModelSession,
  callbacks: PanelCallbacks,
): HTMLElement {
  const slider = document.createElement("wuik-slider");
  slider.dataset.field = "model.size";
  slider.className = "model-editor__size";
  slider.setAttribute("label", t("model.sizeLabel", "Size"));
  slider.setAttribute("min", String(-2 * SIZE_STEPS_PER_DOUBLE));
  slider.setAttribute("max", String(2 * SIZE_STEPS_PER_DOUBLE));
  slider.setAttribute("step", "1");
  slider.setAttribute("value", "0");
  const read = (): ModelNumbers => readNumbers(stage);
  let before: ModelNumbers | null = null;
  const sizeAt = (step: number): ModelNumbers => {
    const start = before ?? read();
    const factor = 2 ** (step / SIZE_STEPS_PER_DOUBLE);
    const scale = start.scale.map((value) => round6(value * factor));
    return {
      ...start,
      scale: scale as [number, number, number],
      written: { ...start.written, section: true, scale: true },
    };
  };
  slider.addEventListener("wuik-input", (event) => {
    before ??= read();
    const step = Number((event as CustomEvent<{ value: number }>).detail.value);
    writeNumbers(stage, sizeAt(step));
    session.updateTransform();
  });
  slider.addEventListener("wuik-change", (event) => {
    const start = before;
    if (start === null) return;
    const step = Number((event as CustomEvent<{ value: number }>).detail.value);
    const after = sizeAt(step);
    before = null;
    const apply = (numbers: ModelNumbers): void => {
      writeNumbers(stage, numbers);
      session.updateTransform();
      callbacks.rerender();
    };
    apply(after);
    callbacks.onChange(
      fieldCommand({ oldValue: start, newValue: after, apply }),
    );
  });
  return slider;
}

function round6(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}
