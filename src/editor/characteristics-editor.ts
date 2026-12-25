import type { Command } from "@openkakutou/web-ui-kit";
import { t } from "../i18n/i18n.ts";
import type { FighterImage, RGB, StageData } from "../wasm/types.ts";
import { helpHint, labelledCheckbox } from "./compact-fields.ts";
import { fieldCommand } from "./field-command.ts";
import { foldedSection } from "./folded-section.ts";
// Characteristics editor (backlog item 003): a form for a loaded stage's
// top-level metadata — name, author, camera bounds, stage boundaries. The
// first of this item's two editing screens (the other being the BG element
// editor, elements-editor.ts).
//
// Edits mutate the given `StageData` object in place — the same object
// reference the document store holds — rather than returning a patch, the
// same shape `lifebar-editor`'s own `elements-editor.ts` established for
// the identical "caller-owned document, no re-parse round trip" reason. An
// optional `onChange` observer exists only for callers/tests that want to
// react to a committed edit, not for persistence itself.
//
// Text fields commit live (on `input`), matching `character-editor`'s own
// characteristics-editor.ts precedent for free text. Numeric fields commit
// on `blur` instead: validating on every keystroke would flag a legitimate
// in-progress value (e.g. typing "-180" reads as invalid at the
// intermediate "-") — matches the commit-on-blur convention
// `lifebar-editor`'s own elements-editor.ts already uses for its text
// fields, applied here to numbers for the equivalent reason.
//
// Camera Bounds and Stage Boundaries share the same left/right-shaped
// field structure but are distinct concepts (see
// .vibe/glossary.md) — each gets its own visually separate panel, and
// every field's own label repeats its section ("Camera Left", never a bare
// "Left") so the two can't be conflated when scanned or tabbed through.
//
// Undo/redo (backlog item 008): every commit builds a `fieldCommand`
// (do/undo pair) and hands it to `onChange` instead of the plain
// notify-only callback this editor used before — the caller pushes it onto
// the shared `web-ui-kit` `CommandStack`. Each field's own `apply` closes
// over its own `input` element, so `do()`/`undo()` can refresh just that
// one field's display without a full editor rerender — safe to call
// synchronously from `CommandStack.push` (see field-command.ts). A commit
// equal to the value already in effect (blurring/typing back to the same
// value) never pushes anything, per plan consultation — an undo step with
// no visible effect would be confusing. Each field gets its own
// `coalesceKey` so rapid edits to one field (typing a name, repeated
// blur-edits of one number) merge into a single history entry without
// ever merging across two different fields.
import { type MusicPlayer, createMusicPlayer } from "./music-player.ts";

/** The camera bounds the stage can show a line for while their field is edited. */
export type CameraBoundSide = "left" | "right" | "high" | "low";

export interface CharacteristicsEditorOptions {
  /** Called with the camera bound whose field takes the focus, and with `null` when it leaves it (backlog item 020). */
  onBoundFocus?: (side: CameraBoundSide | null) => void;
  /** Called with an undo/redo Command after any field's edit is committed into `stage`. */
  onChange?: (command: Command) => void;
  /** The sprite sheet (.sff) the user chose for the stage; without it the row is not offered. */
  onSpriteSheet?: (file: File) => void;
  /** A music file the user chose: the stage names it, and the app keeps its bytes; without it the row is not offered. */
  onMusic?: (file: File) => void;
  /** The bytes the app holds for the stage's music, `null` when it holds none (a name typed, a file not found). */
  musicBytes?: () => Uint8Array | null;
  /** Plays the music; defaults to the browser's. */
  musicPlayer?: MusicPlayer;
}

type TextField =
  | "name"
  | "displayName"
  | "author"
  | "mugenVersion"
  | "ikemenVersion"
  | "musicFile";

function textFields(): readonly {
  field: TextField;
  label: string;
  help?: string;
}[] {
  return [
    { field: "name", label: t("characteristics.nameLabel", "Name") },
    {
      field: "displayName",
      label: t(
        "characteristics.displayNameLabel",
        "Name on the stage select screen",
      ),
      help: t(
        "characteristics.displayNameHelp",
        "The name the stage select screen shows. Leave it empty to show the name above.",
      ),
    },
    { field: "author", label: t("characteristics.authorLabel", "Author") },
    {
      field: "mugenVersion",
      label: t("characteristics.mugenVersionLabel", "MUGEN version"),
      help: t(
        "characteristics.mugenVersionHelp",
        "The MUGEN version the stage was made for, such as 1.1. A stage that gives no Ikemen GO version and a MUGEN version other than 1.0 or 1.1 (or none) has its layers moved to whole pixels by the game; with 1.0 or 1.1 they move smoothly.",
      ),
    },
    {
      field: "ikemenVersion",
      label: t("characteristics.ikemenVersionLabel", "Ikemen GO version"),
      help: t(
        "characteristics.ikemenVersionHelp",
        "The Ikemen GO version the stage was made for, such as 0.99 or 1.0. With no version, or a 0.x one, the game may move the layers to whole pixels (see the MUGEN version); from 1.0 on it does not.",
      ),
    },
    {
      field: "musicFile",
      label: t("characteristics.musicLabel", "Music file (next to the .def)"),
    },
  ];
}

type CameraField = "left" | "right" | "high" | "low";
type BoundaryField = "left" | "right" | "topBound" | "bottomBound";

function cameraFields(): readonly { field: CameraField; label: string }[] {
  return [
    { field: "left", label: t("characteristics.cameraLeft", "Camera Left") },
    { field: "right", label: t("characteristics.cameraRight", "Camera Right") },
    { field: "high", label: t("characteristics.cameraHigh", "Camera High") },
    { field: "low", label: t("characteristics.cameraLow", "Camera Low") },
  ];
}

function boundaryFields(): readonly { field: BoundaryField; label: string }[] {
  return [
    {
      field: "left",
      label: t("characteristics.boundaryLeft", "Boundary Left"),
    },
    {
      field: "right",
      label: t("characteristics.boundaryRight", "Boundary Right"),
    },
    {
      field: "topBound",
      label: t("characteristics.boundaryTop", "Boundary Top"),
    },
    {
      field: "bottomBound",
      label: t("characteristics.boundaryBottom", "Boundary Bottom"),
    },
  ];
}

/**
 * Renders the characteristics editor into `root`, replacing its previous
 * content, pre-filled from `stage`.
 */
export function renderCharacteristicsEditor(
  root: HTMLElement,
  stage: StageData,
  options: CharacteristicsEditorOptions = {},
): void {
  root.replaceChildren();
  const onChange = options.onChange ?? (() => {});

  const container = document.createElement("div");
  container.className = "characteristics-editor";

  const identity = document.createElement("div");
  identity.className =
    "characteristics-editor__panel characteristics-editor__identity";
  const identityTitle = document.createElement("h2");
  identityTitle.textContent = t("characteristics.identityHeading", "Identity");
  identity.appendChild(identityTitle);
  for (const { field, label, help } of textFields()) {
    identity.appendChild(buildTextField(field, label, stage, onChange, help));
  }

  if (options.onSpriteSheet !== undefined) {
    identity.appendChild(buildSpriteSheetRow(stage, options.onSpriteSheet));
  }
  if (options.onMusic !== undefined) {
    identity.appendChild(
      buildMusicRow(
        options.onMusic,
        options.musicBytes ?? (() => null),
        options.musicPlayer ?? sharedMusicPlayer,
      ),
    );
  }

  const camera = document.createElement("div");
  camera.className =
    "characteristics-editor__panel characteristics-editor__camera-bounds";
  const cameraTitle = document.createElement("h2");
  cameraTitle.textContent = t(
    "characteristics.cameraBoundsHeading",
    "Camera Bounds",
  );
  camera.appendChild(cameraTitle);
  for (const { field, label } of cameraFields()) {
    camera.appendChild(
      buildNumericField(
        `cameraBounds.${field}`,
        label,
        stage.cameraBounds[field],
        (value) => {
          stage.cameraBounds[field] = value;
        },
        onChange,
      ),
    );
  }

  // The camera's zoom range and the room it keeps either side of the fighters
  // (`zoomin`, `zoomout`, `tension`): the stage's frame follows them at once.
  const zoom = document.createElement("div");
  zoom.className =
    "characteristics-editor__panel characteristics-editor__camera-zoom";
  const zoomTitle = document.createElement("h2");
  zoomTitle.textContent = t("characteristics.cameraZoomHeading", "Camera Zoom");
  zoom.appendChild(zoomTitle);
  const zoomFields: {
    field: "zoomIn" | "zoomOut" | "tension";
    label: string;
    validate: (value: number) => string | null;
  }[] = [
    {
      field: "zoomIn",
      label: t("characteristics.zoomInLabel", "Zoom In"),
      validate: aboveZero(t("characteristics.zoomInLabel", "Zoom In")),
    },
    {
      field: "zoomOut",
      label: t("characteristics.zoomOutLabel", "Zoom Out"),
      validate: aboveZero(t("characteristics.zoomOutLabel", "Zoom Out")),
    },
    {
      field: "tension",
      label: t("characteristics.tensionLabel", "Tension"),
      validate: notNegative(t("characteristics.tensionLabel", "Tension")),
    },
  ];
  for (const { field, label, validate } of zoomFields) {
    zoom.appendChild(
      buildNumericField(
        `bgDef.${field}`,
        label,
        stage.bgDef[field],
        (value) => {
          stage.bgDef[field] = value;
        },
        onChange,
        { validate },
      ),
    );
  }

  const boundaries = document.createElement("div");
  boundaries.className =
    "characteristics-editor__panel characteristics-editor__stage-boundaries";
  const boundariesTitle = document.createElement("h2");
  boundariesTitle.textContent = t(
    "characteristics.stageBoundariesHeading",
    "Stage Boundaries",
  );
  boundaries.appendChild(boundariesTitle);
  for (const { field, label } of boundaryFields()) {
    boundaries.appendChild(
      buildNumericField(
        `stageBoundaries.${field}`,
        label,
        stage.stageBoundaries[field],
        (value) => {
          stage.stageBoundaries[field] = value;
        },
        onChange,
      ),
    );
  }

  const background = buildBackgroundPanel(stage, onChange);
  const shadow = buildImagePanel("shadow", stage.shadow, onChange);
  const reflection = buildImagePanel("reflection", stage.reflection, onChange);

  // Folded sections, as the Element panel's: what a creator edits most (name,
  // camera bounds and zoom) is open, the rest is one click away.
  container.append(
    foldPanel(identity, "stage-identity", true),
    foldPanel(camera, "stage-camera", true),
    foldPanel(zoom, "stage-zoom", true),
    foldPanel(boundaries, "stage-boundaries", false),
    foldPanel(background, "stage-background", false),
    foldPanel(shadow, "stage-shadow", false),
    foldPanel(reflection, "stage-reflection", false),
  );
  // The stage shows a line for the camera bound whose field is edited.
  const sideOf = (event: Event): CameraBoundSide | null => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return null;
    const field = target.dataset.field ?? "";
    if (!field.startsWith("cameraBounds.")) return null;
    return field.slice("cameraBounds.".length) as CameraBoundSide;
  };
  container.addEventListener("focusin", (event) => {
    const side = sideOf(event);
    if (side !== null) options.onBoundFocus?.(side);
  });
  container.addEventListener("focusout", (event) => {
    if (sideOf(event) !== null) options.onBoundFocus?.(null);
  });

  root.appendChild(container);
}

const BLACK: RGB = { r: 0, g: 0, b: 0 };

/** The colour the game fills the view with before the layers (`bgclearcolor`), and the switch that makes it magenta (`debugbg`). */
function buildBackgroundPanel(
  stage: StageData,
  onChange: (command: Command) => void,
): HTMLElement {
  const panel = document.createElement("div");
  panel.className =
    "characteristics-editor__panel characteristics-editor__background";
  const title = document.createElement("h2");
  title.textContent = t("characteristics.backgroundHeading", "Background");
  panel.appendChild(title);

  const colourLabel = t(
    "characteristics.clearColorLabel",
    "Colour behind the layers",
  );
  panel.appendChild(
    buildColorField(
      "bgDef.clearColor",
      colourLabel,
      stage.bgDef.clearColor ?? BLACK,
      (color) => {
        stage.bgDef.clearColor = color;
      },
      onChange,
      t(
        "characteristics.clearColorHelp",
        "The colour the game fills the screen with before it draws the layers. It shows wherever no layer covers the screen. Black when the stage gives none.",
      ),
    ),
  );

  const debugLabel = t("characteristics.debugBgLabel", "Debug colour");
  const debugBox = labelledCheckbox({
    field: "bgDef.debugBG",
    label: debugLabel,
    checked: stage.bgDef.debugBG ?? false,
    onCommit: (checked) => {
      const oldValue = stage.bgDef.debugBG ?? false;
      if (checked === oldValue) return;
      const apply = (value: boolean) => {
        stage.bgDef.debugBG = value;
        debugBox.toggleAttribute("checked", value);
      };
      apply(checked);
      onChange(fieldCommand({ oldValue, newValue: checked, apply }));
    },
  });
  const debugRow = document.createElement("div");
  debugRow.className =
    "characteristics-editor__field characteristics-editor__checkbox-row";
  debugRow.append(
    debugBox,
    helpHint(
      t("characteristics.debugBgHelpLabel", "Help: debug colour"),
      t(
        "characteristics.debugBgHelp",
        "The game fills the screen with magenta instead of the colour above, so that any place no layer covers stands out. Meant for testing a stage; switch it off before sharing it.",
      ),
    ),
  );
  panel.appendChild(debugRow);
  return panel;
}

type ImageKind = "shadow" | "reflection";

function imageTexts(kind: ImageKind) {
  if (kind === "shadow") {
    return {
      heading: t("characteristics.shadowHeading", "Shadow"),
      color: t("characteristics.shadowColor", "Shadow Color"),
      intensity: t("characteristics.shadowIntensity", "Shadow Intensity"),
      intensityHelp: t(
        "characteristics.shadowIntensityHelp",
        "From 0 (invisible) to 255 (fully opaque). Whole numbers only.",
      ),
      height: t("characteristics.shadowHeight", "Shadow Height"),
      heightHelp: t(
        "characteristics.shadowHeightHelp",
        "Vertical size of the shadow: 1 is the fighter's size, 0.4 is the default. A negative value flips it.",
      ),
    };
  }
  return {
    heading: t("characteristics.reflectionHeading", "Reflection"),
    color: t("characteristics.reflectionColor", "Reflection Color"),
    intensity: t("characteristics.reflectionIntensity", "Reflection Intensity"),
    intensityHelp: t(
      "characteristics.reflectionIntensityHelp",
      "From 0 to 255, whole numbers only. 0 turns the reflection off.",
    ),
    height: t("characteristics.reflectionHeight", "Reflection Height"),
    heightHelp: t(
      "characteristics.reflectionHeightHelp",
      "Vertical size of the reflection: 1 is the fighter's size. A negative value flips it.",
    ),
  };
}

function aboveZero(label: string): (value: number) => string | null {
  return (value) => {
    if (value > 0) return null;
    return t(
      "characteristics.aboveZeroRequired",
      "{{label}} must be above 0.",
      { label },
    );
  };
}

function notNegative(label: string): (value: number) => string | null {
  return (value) => {
    if (value >= 0) return null;
    return t(
      "characteristics.notNegativeRequired",
      "{{label}} must be 0 or more.",
      { label },
    );
  };
}

function wholeNumber(label: string): (value: number) => string | null {
  return (value) => {
    if (Number.isInteger(value)) return null;
    return t(
      "characteristics.wholeNumberRequired",
      "{{label}} must be a whole number.",
      { label },
    );
  };
}

function intensityInRange(label: string): (value: number) => string | null {
  return (value) => {
    if (Number.isInteger(value) && value >= 0 && value <= 255) return null;
    return t(
      "characteristics.intensityRange",
      "{{label}} must be a whole number from 0 to 255.",
      { label },
    );
  };
}

function buildImagePanel(
  kind: ImageKind,
  image: FighterImage,
  onChange: (command: Command) => void,
): HTMLElement {
  const texts = imageTexts(kind);
  const panel = document.createElement("div");
  panel.className = `characteristics-editor__panel characteristics-editor__image characteristics-editor__${kind}`;
  const title = document.createElement("h2");
  title.textContent = texts.heading;
  panel.appendChild(title);

  panel.appendChild(
    buildColorField(
      `${kind}.color`,
      texts.color,
      image.color,
      (color) => {
        image.color = color;
      },
      onChange,
    ),
  );
  panel.appendChild(
    buildNumericField(
      `${kind}.intensity`,
      texts.intensity,
      image.intensity,
      (value) => {
        image.intensity = value;
      },
      onChange,
      {
        validate: intensityInRange(texts.intensity),
        help: texts.intensityHelp,
      },
    ),
  );
  panel.appendChild(
    buildNumericField(
      `${kind}.yScale`,
      texts.height,
      image.yScale,
      (value) => {
        image.yScale = value;
      },
      onChange,
      { help: texts.heightHelp },
    ),
  );

  if (kind === "shadow") {
    const startLabel = t(
      "characteristics.shadowFadeStart",
      "Shadow Fade Start Height",
    );
    const endLabel = t(
      "characteristics.shadowFadeEnd",
      "Shadow Fade End Height",
    );
    panel.appendChild(
      buildNumericField(
        "shadow.fadeBegin",
        startLabel,
        image.fadeBegin,
        (value) => {
          image.fadeBegin = value;
        },
        onChange,
        {
          validate: wholeNumber(startLabel),
          help: t(
            "characteristics.shadowFadeStartHelp",
            "Height of the fighter above the ground where the shadow starts to fade, in stage units. Heights are negative above the ground: -100 is higher than -50.",
          ),
        },
      ),
    );
    panel.appendChild(
      buildNumericField(
        "shadow.fadeEnd",
        endLabel,
        image.fadeEnd,
        (value) => {
          image.fadeEnd = value;
        },
        onChange,
        {
          validate: wholeNumber(endLabel),
          help: t(
            "characteristics.shadowFadeEndHelp",
            "Height where the shadow is fully faded and no longer drawn, e.g. -400. Heights are negative above the ground. There is no fade unless the start height is greater than this one (-100 is greater than -400).",
          ),
        },
      ),
    );
  }
  return panel;
}

function toHex(color: RGB): string {
  const channel = (n: number) => n.toString(16).padStart(2, "0");
  return `#${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
}

function fromHex(hex: string): RGB {
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  };
}

function buildColorField(
  field: string,
  label: string,
  initialValue: RGB,
  commit: (value: RGB) => void,
  onChange: (command: Command) => void,
  help?: string,
): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "characteristics-editor__field";

  const labelEl = document.createElement("span");
  labelEl.className = "characteristics-editor__label";
  labelEl.dataset.labelFor = field;
  labelEl.textContent = label;
  wrapper.appendChild(labelEl);

  const picker = document.createElement("wuik-color-picker");
  picker.dataset.field = field;
  picker.setAttribute("label", label);
  picker.setAttribute("value", toHex(initialValue));
  wrapper.appendChild(picker);
  if (help !== undefined) {
    wrapper.appendChild(
      helpHint(
        t("characteristics.helpLabel", "Help: {{label}}", { label }),
        help,
      ),
    );
  }

  let currentValue = initialValue;

  picker.addEventListener("wuik-change", (event) => {
    const newValue = fromHex(
      (event as CustomEvent<{ value: string }>).detail.value,
    );
    const oldValue = currentValue;
    if (toHex(newValue) === toHex(oldValue)) return;
    const apply = (value: RGB) => {
      commit(value);
      currentValue = value;
      picker.setAttribute("value", toHex(value));
    };
    apply(newValue);
    onChange(fieldCommand({ oldValue, newValue, apply, coalesceKey: field }));
  });

  return wrapper;
}

function buildTextField(
  field: TextField,
  label: string,
  stage: StageData,
  onChange: (command: Command) => void,
  help?: string,
): HTMLElement {
  // The kit's text field, with its label.
  const input = document.createElement("wuik-text-input") as HTMLElement & {
    value: string;
  };
  input.setAttribute("label", label);
  input.id = `characteristics-editor-${field}`;
  input.className = "characteristics-editor__input";
  input.dataset.field = field;
  input.setAttribute("value", stage[field] ?? "");
  if (help !== undefined) input.setAttribute("hint", help);

  input.addEventListener("wuik-input", (event) => {
    const oldValue = stage[field] ?? "";
    const newValue = (event as CustomEvent<{ value: string }>).detail.value;
    if (newValue === oldValue) return;
    const apply = (value: string) => {
      stage[field] = value;
      if (input.value !== value) input.value = value;
    };
    apply(newValue);
    onChange(fieldCommand({ oldValue, newValue, apply, coalesceKey: field }));
  });

  return input;
}

/** The stage's sprite sheet: its file name, and a button that takes another from the user's disk. */
function buildSpriteSheetRow(
  stage: StageData,
  onChoose: (file: File) => void,
): HTMLElement {
  const row = document.createElement("div");
  row.className = "characteristics-editor__sheet";
  const caption = document.createElement("span");
  caption.className = "characteristics-editor__label";
  caption.textContent = t("characteristics.spriteSheetLabel", "Sprite sheet");
  const name = document.createElement("span");
  name.className = "characteristics-editor__sheet-name";
  name.dataset.field = "spriteSheetName";
  name.textContent =
    stage.bgDef.spriteFile === ""
      ? t("characteristics.noSpriteSheet", "none yet")
      : stage.bgDef.spriteFile;
  const choose = document.createElement("wuik-file-button");
  choose.setAttribute("accept", ".sff");
  choose.dataset.action = "choose-sprite-sheet";
  choose.textContent = t(
    "characteristics.chooseSpriteSheet",
    "Choose a sprite sheet…",
  );
  choose.addEventListener("wuik-files-selected", (event) => {
    const [file] = (event as CustomEvent<{ files: File[] }>).detail.files;
    if (file) onChoose(file);
  });
  row.append(caption, name, choose);
  return row;
}

/** One player for the page: a sound that plays goes on while the editor is built again, and stops when another plays. */
const sharedMusicPlayer: MusicPlayer = createMusicPlayer();

/** The stage's music: a button that takes a file from the disk, and a play and a stop once the app holds its bytes. */
function buildMusicRow(
  onChoose: (file: File) => void,
  musicBytes: () => Uint8Array | null,
  player: MusicPlayer,
): HTMLElement {
  const row = document.createElement("div");
  row.className = "characteristics-editor__sheet";
  const choose = document.createElement("wuik-file-button");
  choose.setAttribute("accept", "audio/*,.mp3,.ogg,.wav,.flac,.mod,.xm,.it");
  choose.dataset.action = "choose-music";
  choose.textContent = t("characteristics.chooseMusic", "Choose a music file…");
  choose.addEventListener("wuik-files-selected", (event) => {
    const [file] = (event as CustomEvent<{ files: File[] }>).detail.files;
    if (file) onChoose(file);
  });
  row.append(choose);
  const bytes = musicBytes();
  if (bytes !== null) {
    const play = document.createElement("wuik-button");
    play.setAttribute("variant", "secondary");
    play.dataset.action = "play-music";
    play.textContent = t("characteristics.playMusic", "Play");
    play.addEventListener("click", () => player.play(bytes));
    const stop = document.createElement("wuik-button");
    stop.setAttribute("variant", "secondary");
    stop.dataset.action = "stop-music";
    stop.textContent = t("characteristics.stopMusic", "Stop");
    stop.addEventListener("click", () => player.stop());
    row.append(play, stop);
  }
  return row;
}

/** A panel as a folded section: its title (the first `h2`) is the summary, the rest its fields. */
function foldPanel(
  panel: HTMLElement,
  key: string,
  openByDefault: boolean,
): HTMLElement {
  const title = panel.querySelector("h2");
  const section = foldedSection(
    key,
    title?.textContent ?? key,
    openByDefault,
    "characteristics-editor__section",
  );
  title?.remove();
  section.details.classList.add(...panel.className.split(" ").filter(Boolean));
  section.body.append(...panel.childNodes);
  return section.details;
}

interface NumericFieldOptions {
  /** A message when the number is not acceptable, else null. */
  validate?: (value: number) => string | null;
  /** Help text shown under the input. */
  help?: string;
}

function buildNumericField(
  field: string,
  label: string,
  initialValue: number,
  commit: (value: number) => void,
  onChange: (command: Command) => void,
  options: NumericFieldOptions = {},
): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "characteristics-editor__field";

  const inputId = `characteristics-editor-${field}`;

  const labelEl = document.createElement("label");
  labelEl.className = "characteristics-editor__label";
  labelEl.htmlFor = inputId;
  labelEl.setAttribute("aria-hidden", "true");
  labelEl.textContent = label;
  wrapper.appendChild(labelEl);

  // The kit's compact number box, named by its aria-label; the label above it
  // is the visible text.
  const input = document.createElement("wuik-text-input") as HTMLElement & {
    value: string;
  };
  input.setAttribute("type", "number");
  input.setAttribute("compact", "");
  input.setAttribute("step", "any");
  input.setAttribute("aria-label", label);
  input.id = inputId;
  input.className = "characteristics-editor__input";
  input.dataset.field = field;
  input.setAttribute("value", String(initialValue));
  wrapper.appendChild(input);

  if (options.help !== undefined) {
    // The kit shows the hint under the field and describes the field by it.
    input.setAttribute("hint", options.help);
  }

  const errorEl = document.createElement("span");
  errorEl.className = "characteristics-editor__field-error";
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

  let currentValue = initialValue;

  input.addEventListener("wuik-change", () => {
    const value = Number(input.value);
    if (input.value.trim() === "" || Number.isNaN(value)) {
      setInvalid(
        t("common.numberRequired", "{{label}} must be a number.", { label }),
      );
      return;
    }
    const problem = options.validate?.(value) ?? null;
    if (problem !== null) {
      setInvalid(problem);
      return;
    }
    setInvalid(null);
    const oldValue = currentValue;
    const newValue = value;
    if (newValue === oldValue) return;
    const apply = (v: number) => {
      commit(v);
      currentValue = v;
      input.value = String(v);
      setInvalid(null);
    };
    apply(newValue);
    onChange(fieldCommand({ oldValue, newValue, apply, coalesceKey: field }));
  });

  return wrapper;
}
