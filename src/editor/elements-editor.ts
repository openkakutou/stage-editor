// BG element/layer editor (backlog item 003): add, edit, and remove a
// stage's BG elements. The second of this item's two editing screens (the
// other being characteristics-editor.ts).
//
// Edits mutate the given `StageData`'s `elements` array in place, the same
// "caller-owned document" shape characteristics-editor.ts and
// `lifebar-editor`'s own elements-editor.ts already established.
//
// A row is collapsed by default, one summary line per element, expandable
// individually — several rows can be open at once, and adding a new
// element auto-expands only that new row, per plan consultation (never
// collapse the user's existing place in a multi-element list). `expandedRows`
// is owned by the caller and passed back in on every re-render (same shape
// lifebar-editor's `elements-editor.ts` uses for its own `expandedSections`)
// so it survives across the full-list rebuilds a structural change (type
// switch, add, remove) triggers.
//
// A field irrelevant to an element's current type (the sprite reference for
// "anim", the action number for "normal"/"parallax", the parallax delta for
// anything but "parallax") is hidden, never shown-but-disabled — switching
// away from a type never clears that field's underlying value, only stops
// rendering/using it, so toggling back restores it unchanged. This matches
// `stage`'s own Serialize behavior, which already writes `Sprite` only for
// "normal"/"parallax" and `ActionNumber` only for "anim" regardless of what
// else is sitting in the struct — see that repo's `docs/data-model.md`.
//
// Removing an element with any edited field requires an inline confirm step
// (not a native `confirm()`); a freshly-added, still-untouched element is
// removed with a single click. "Touched" is tracked per element object by
// reference (`touchedElements`, a `WeakSet`) rather than by comparing
// current values to their defaults — a value-equality heuristic a user
// could accidentally satisfy (per plan consultation).
//
// Only structural changes (type switch, add, remove) rebuild the whole
// list; a plain field's own commit (always on `blur`, so focus has already
// moved on) updates just that element and its own row's summary text in
// place — rebuilding the whole list on every blur would risk interfering
// with the browser's own focus-move sequencing mid-Tab.
//
// Batch multi-select editing (backlog item 007): each row gets a checkbox,
// selected by object reference (`ElementsEditorOptions.selectedElements`,
// not index — see that field's own doc comment and
// .vibe/decisions/005-bg-element-batch-selection-model-and-scope.md). A
// batch toolbar (`renderBatchToolbar`, below) appears only once the
// selection is non-empty, showing which elements are affected and letting
// the user apply a shared position offset or sprite reassignment to all of
// them at once via `bg-element-batch-edit.ts`'s pure functions. Toggling
// selection updates just the affected rows' own visual state (never a full
// rebuild — this matters at the "hundreds of BG elements" scale the
// feature exists for); applying a batch action does trigger a full
// `rerender()`, same as any other structural change, since it can touch
// many rows' displayed values at once.
import type { Command } from "@openkakutou/web-ui-kit";
import { t } from "../i18n/i18n.ts";
import type {
  BGElement,
  BGElementType,
  Sprite,
  SpriteGroup,
  SpriteRef,
  StageData,
} from "../wasm/types.ts";
import { buildAnimationEditor } from "./animation-editor.ts";
import {
  applyPositionOffset,
  applySpriteReassignment,
} from "./bg-element-batch-edit.ts";
import type { ControllerPlace } from "./bgctrl-model.ts";
import { controllersNamingElements } from "./bgctrl-references.ts";
import { labelledSelect } from "./compact-fields.ts";
import { fieldCommand } from "./field-command.ts";
import { foldedSection } from "./folded-section.ts";
import { buildMotionFields } from "./motion-fields.ts";
import {
  buildMaskWindowFields,
  buildPositionLinkField,
} from "./placement-fields.ts";
import type { SpritePicker } from "./sprite-picker.ts";
import {
  hasNoStart,
  notePlaced,
  placedNote,
  startToSeeSprite,
} from "./sprite-placement.ts";

export interface ElementsEditorHandle {
  /**
   * Adds an element and selects it, undoably. The layer list's "Add" button,
   * the Add keyboard shortcut and this editor's own callers all run this one
   * function (backlog item 009).
   */
  triggerAddElement: () => void;
  /**
   * The selected element's start was changed from outside (a drag, an arrow
   * key, an undo): shows it in the fields that are there, which building the
   * editor again (about ten kit inputs) does not need; builds it again when
   * the fields are not there.
   */
  refreshPosition: () => void;
  /**
   * Deletes the selected elements in one undoable step. A no-op (nothing to
   * delete, no `onChange`/rerender) when the selection is empty. See
   * `.vibe/decisions/007-remappable-shortcuts-actions-and-batch-delete-design.md`.
   */
  triggerDeleteSelection: () => void;
}

export interface ElementsEditorOptions {
  /**
   * Which elements are selected, by object reference rather than index (a
   * removal never needs to reindex it). The layer list owns the selecting
   * (click, Ctrl, Shift, arrow keys); this editor shows the fields of the one
   * selected element, or the batch fields when several are. The caller passes
   * the same Set across re-renders. See
   * `.vibe/decisions/005-bg-element-batch-selection-model-and-scope.md`.
   */
  selectedElements?: Set<BGElement>;
  /** Chooses a sprite among thumbnails (an element's sprite, an animation frame's); without it the sprite is a list of numbers. */
  spritePicker?: SpritePicker;
  /** The frame of the chosen anim element's animation whose fields are shown (chosen in the strip under the stage). */
  animationFrame?: number;
  /** An animation was edited, undone or redone: draw everything that shows it again (the editor alone rebuilds itself when absent). */
  onAnimationChange?: () => void;
  /** Called after this editor changed the selection itself (add, delete, Clear selection), so the layer list can follow. */
  onSelectionChange?: () => void;
  /**
   * A one-slot mutable box holding the status text shown after a batch
   * delete (backlog item 009, e.g. "Deleted 3 elements. Use Undo to
   * restore.") so it survives the `rerender()` a delete itself triggers —
   * same "caller passes the same instance across re-renders" convention
   * `selectedElements` uses above. `text: null`
   * renders nothing. A fresh box is used if omitted (meaning the message
   * cannot survive a caller-triggered re-render — fine for a one-off call,
   * not for a caller that re-renders this editor from elsewhere, e.g.
   * `main.ts`).
   */
  deletionStatus?: { text: string | null };
  /** Called with an undo/redo Command after any committed edit — add, remove, a field change, a type switch, or a batch apply (backlog item 008). */
  onChange?: (command: Command) => void;
  /** The BG controllers that act on an element (their place and the row text), listed under its fields (backlog item 014). */
  controllersOf?: (
    element: BGElement,
  ) => readonly { place: ControllerPlace; label: string }[];
  /** The user chose one of those controllers. */
  onOpenController?: (place: ControllerPlace) => void;
}

// A stable per-element id for undo/redo coalesce keys only (backlog item
// 008) -- never used for identity/lookup elsewhere in this file, which
// already tracks elements by object reference. Without this, two different
// elements' same-named field (e.g. both rows' "startX") would share the
// bare field name as a coalesce key, and a quick edit-A-then-edit-B could
// wrongly merge into a single history entry that silently drops one of the
// two edits (caught during plan consultation). Assigned lazily so an
// element never touched by a coalescing field never needs one.
const elementIds = new WeakMap<BGElement, number>();
let nextElementId = 0;
function elementCoalesceScope(el: BGElement): number {
  let id = elementIds.get(el);
  if (id === undefined) {
    id = nextElementId++;
    elementIds.set(el, id);
  }
  return id;
}

function displayName(el: BGElement): string {
  return el.name || t("elements.unnamed", "(unnamed)");
}

const UNSET_SPRITE: SpriteRef = Object.freeze({ group: -1, image: -1 });

/** An element's sprite reference with whether it was read without one, as one undoable value. */
interface ElementSprite {
  sprite: SpriteRef;
  noSprite: boolean | undefined;
  /** Where the layer starts, when the choice of the sprite placed it. */
  startX?: number;
  startY?: number;
}

function spriteOf(el: BGElement): ElementSprite {
  return {
    sprite: { ...el.sprite },
    noSprite: el.noSprite,
    startX: el.startX,
    startY: el.startY,
  };
}

function restoreSprite(el: BGElement, value: ElementSprite): void {
  el.sprite = { ...value.sprite };
  el.noSprite = value.noSprite;
  if (value.startX !== undefined) el.startX = value.startX;
  if (value.startY !== undefined) el.startY = value.startY;
}

/**
 * The sprite chosen for a layer, with the start the layer gets when it was
 * never given one (0, 0): the sprite centred across the view and its lower edge
 * at the bottom of it, so that it is seen. A start already given stays.
 */
function chosenSprite(
  el: BGElement,
  chosen: SpriteRef,
  stage: StageData,
  spriteGroups: SpriteGroup[] | null,
): ElementSprite {
  const value: ElementSprite = { sprite: chosen, noSprite: false };
  if (!hasNoStart(el)) return value;
  const status = resolveSpriteRefStatus(chosen, spriteGroups);
  if (status.kind !== "valid") return value;
  const view =
    stage.bgDef.localCoordHeight > 0 ? stage.bgDef.localCoordHeight : 240;
  const spot = startToSeeSprite(status.sprite, view);
  value.startX = spot.x;
  value.startY = spot.y;
  return value;
}

/** An element's type with the sprite reference that goes with it, switched and undone together. */
interface ElementKind extends ElementSprite {
  type: BGElementType;
}

function elementKind(el: BGElement): ElementKind {
  return { type: el.type, ...spriteOf(el) };
}

function isUnset(sprite: SpriteRef): boolean {
  return (
    sprite.group === UNSET_SPRITE.group && sprite.image === UNSET_SPRITE.image
  );
}

/**
 * What switching the type does to the sprite reference. An "anim" element has
 * no `spriteno`: the library reads it back as sprite 0,0 read without one, and
 * refuses to save a "not assigned" (-1,-1) sprite it would read back so (the
 * saved text must read back as the element says). So "not assigned" becomes
 * what the library reads for an anim, and back to "not assigned" when the
 * element becomes a normal or parallax one again.
 */
function kindAfterSwitch(from: ElementKind, type: BGElementType): ElementKind {
  if (type === "anim" && isUnset(from.sprite)) {
    return { type, sprite: { group: 0, image: 0 }, noSprite: true };
  }
  const readAsAnim =
    from.type === "anim" &&
    from.noSprite === true &&
    from.sprite.group === 0 &&
    from.sprite.image === 0;
  if (type !== "anim" && readAsAnim) {
    return { type, sprite: { ...UNSET_SPRITE }, noSprite: undefined };
  }
  return { ...from, type };
}

export function blankElement(): BGElement {
  return {
    name: "",
    type: "normal",
    sprite: { ...UNSET_SPRITE },
    actionNumber: 0,
    layerNo: 0,
    startX: 0,
    startY: 0,
    // As the library reads a layer that gives none of these keys (the stage
    // library v0.34 refuses to save an element whose text would read back
    // otherwise: `noAction` is what it reads when there is no `actionno`).
    noAction: true,
    deltaX: 1,
    deltaY: 1,
    tileX: 0,
    tileY: 0,
    tileSpacingX: 0,
    tileSpacingY: 0,
    scaleStartX: 1,
    scaleStartY: 1,
    xScaleTop: 1,
    xScaleBottom: 1,
  };
}

type SpriteRefStatus =
  | { kind: "unset" }
  | { kind: "loading" }
  | { kind: "valid"; sprite: Sprite }
  | { kind: "invalid" };

function resolveSpriteRefStatus(
  ref: SpriteRef,
  spriteGroups: SpriteGroup[] | null,
): SpriteRefStatus {
  if (ref.group === -1 && ref.image === -1) return { kind: "unset" };
  if (spriteGroups === null) return { kind: "loading" };
  for (const group of spriteGroups) {
    for (const sprite of group.sprites) {
      if (sprite.group === ref.group && sprite.image === ref.image) {
        return { kind: "valid", sprite };
      }
    }
  }
  return { kind: "invalid" };
}

export function renderElementsEditor(
  root: HTMLElement,
  stage: StageData | null,
  spriteGroups: SpriteGroup[] | null,
  options: ElementsEditorOptions = {},
): ElementsEditorHandle | undefined {
  root.replaceChildren();
  if (stage === null) return undefined;
  // Captured as its own binding (not just narrowed) so nested closures below
  // keep the non-null type — TS narrowing from the early return above
  // doesn't survive into a closure over the wider-typed parameter.
  const loadedStage = stage;

  const selectedElements = options.selectedElements ?? new Set<BGElement>();
  const deletionStatus = options.deletionStatus ?? { text: null };
  const onChange = options.onChange ?? (() => {});
  const onSelectionChange = options.onSelectionChange ?? (() => {});

  const panel = document.createElement("wuik-panel");
  panel.className = "elements-editor";

  function elements(): BGElement[] {
    if (loadedStage.elements === null) loadedStage.elements = [];
    return loadedStage.elements;
  }

  function rerender(): void {
    // Everything the caller gave, but the three it fills in itself.
    renderElementsEditor(root, stage, spriteGroups, {
      ...options,
      selectedElements,
      onSelectionChange,
      deletionStatus,
      onChange,
    });
  }

  const selected = elements().filter((el) => selectedElements.has(el));

  const heading = document.createElement("h2");
  if (selected.length === 1) {
    heading.textContent = t("elements.fieldsHeading", "Element");
  } else if (selected.length === 0) {
    heading.textContent = t("elements.fieldsHeading", "Element");
  } else {
    heading.textContent = t(
      "elements.batchHeading",
      "{{count}} elements selected",
      { count: String(selected.length) },
    );
  }
  // The title and, for one element, its summary share one line.
  const head = document.createElement("div");
  head.className = "elements-editor__head";
  head.appendChild(heading);
  panel.appendChild(head);

  const deletionStatusEl = document.createElement("p");
  deletionStatusEl.className = "elements-editor__deletion-status";
  deletionStatusEl.setAttribute("role", "status");
  deletionStatusEl.setAttribute("aria-live", "polite");
  deletionStatusEl.textContent = deletionStatus.text ?? "";
  panel.appendChild(deletionStatusEl);

  const toolbarContainer = document.createElement("div");

  function refreshBatchToolbar(): void {
    renderBatchToolbar(toolbarContainer, {
      elements: elements(),
      spriteGroups,
      selectedElements,
      onClearSelection: () => {
        selectedElements.clear();
        onSelectionChange();
        rerender();
      },
      onDeleteSelection: performDeleteSelection,
      onApplyOffset: (deltaX, deltaY) => {
        deletionStatus.text = null;
        // A single undo step for the whole batch (backlog item 008,
        // acceptance criteria). `do()`/`undo()` replay from each affected
        // element's own snapshotted *original* position to a precomputed
        // absolute target, rather than re-adding/re-subtracting the delta
        // each time -- `CommandStack.push` always invokes `do()` once
        // immediately in addition to the explicit apply below, so `do()`
        // must be safe to call more than once without double-applying the
        // offset (caught by real-browser runtime verification: an additive
        // replay doubled every position on the very first apply).
        const indices = selectedElementIndices(elements(), selectedElements);
        const original = new Map<
          BGElement,
          { startX: number; startY: number }
        >();
        for (const index of indices) {
          const target = elements()[index];
          if (target) {
            original.set(target, {
              startX: target.startX,
              startY: target.startY,
            });
          }
        }
        applyPositionOffset(elements(), indices, deltaX, deltaY);
        rerender();
        onChange({
          do: () => {
            for (const [target, pos] of original) {
              target.startX = pos.startX + deltaX;
              target.startY = pos.startY + deltaY;
            }
            rerender();
          },
          undo: () => {
            for (const [target, pos] of original) {
              target.startX = pos.startX;
              target.startY = pos.startY;
            }
            rerender();
          },
        });
      },
      onApplySprite: (sprite) => {
        deletionStatus.text = null;
        // A single undo step for the whole batch. Unlike the offset above,
        // a sprite reassignment overwrites uniformly, so each affected
        // element's own *previous* sprite (not necessarily the same as any
        // other's) is snapshotted up front to restore correctly on undo.
        const indices = selectedElementIndices(elements(), selectedElements);
        const previousSprites = new Map<BGElement, ElementSprite>();
        for (const index of indices) {
          const target = elements()[index];
          if (target) previousSprites.set(target, spriteOf(target));
        }
        const applyNew = () => {
          applySpriteReassignment(elements(), indices, sprite);
          rerender();
        };
        const applyOld = () => {
          for (const [target, previous] of previousSprites) {
            restoreSprite(target, previous);
          }
          rerender();
        };
        applyNew();
        onChange({ do: applyNew, undo: applyOld });
      },
    });
  }

  /**
   * Deletes every selected element in one step, with a single undo/redo
   * Command for the whole batch — deliberately no confirm step of its own,
   * per `.vibe/decisions/007-remappable-shortcuts-actions-and-batch-delete-design.md`
   * (Undo is the safety net). A no-op when the selection is empty, so the
   * keyboard shortcut dispatcher can call it unconditionally.
   *
   * Each removed element's original index is snapshotted up front so undo
   * restores it where it was; `meta` is sorted ascending by index so
   * restoring (splicing each element back at its own index, in that order)
   * always lands correctly. The BG controllers that still name a removed
   * element's `id` are counted and told to the user, not edited (decision 014).
   */
  function performDeleteSelection(): void {
    const indices = selectedElementIndices(elements(), selectedElements);
    if (indices.size === 0) return;

    const meta = Array.from(indices)
      .sort((a, b) => a - b)
      .map((index) => ({ index, element: elements()[index] }))
      .filter(
        (
          m,
        ): m is typeof m & {
          element: BGElement;
        } => m.element !== undefined,
      );

    const apply = (present: boolean) => {
      if (present) {
        for (const m of meta) {
          if (!elements().includes(m.element)) {
            elements().splice(m.index, 0, m.element);
          }
          selectedElements.add(m.element);
        }
        deletionStatus.text = null;
      } else {
        for (const m of meta) {
          const currentIndex = elements().indexOf(m.element);
          if (currentIndex !== -1) elements().splice(currentIndex, 1);
          selectedElements.delete(m.element);
        }
        deletionStatus.text = deletedMessage(
          meta.map((m) => m.element),
          loadedStage,
        );
      }
      onSelectionChange();
      rerender();
    };

    apply(false);
    onChange({ do: () => apply(false), undo: () => apply(true) });
  }

  panel.appendChild(toolbarContainer);

  if (selected.length === 0) {
    const hint = document.createElement("p");
    hint.className = "elements-editor__hint";
    hint.textContent = t(
      "elements.selectHint",
      "Select an element in the list, or click it on the stage, to edit its fields. Select several to edit them together.",
    );
    panel.appendChild(hint);
  } else if (selected.length === 1) {
    const el = selected[0] as BGElement;
    const summary = document.createElement("p");
    summary.className = "elements-editor__summary";
    updateSummaryText(summary, el, spriteGroups);
    const body = document.createElement("div");
    body.className = "elements-editor__body";
    buildBody(
      body,
      el,
      spriteGroups,
      summary,
      rerender,
      onChange,
      loadedStage,
      options.spritePicker,
      options.animationFrame ?? 0,
      options.onAnimationChange,
    );
    summary.title = summary.textContent ?? "";
    head.append(summary);
    panel.append(body);
    const controllers = buildControllersList(el, options);
    if (controllers !== null) panel.appendChild(controllers);
  } else {
    refreshBatchToolbar();
  }

  /**
   * Adds an element at the end and selects it only; undo removes it and
   * brings back the selection there was. Also what the Add shortcut and the
   * list's Add button run.
   */
  function triggerAddElement(): void {
    deletionStatus.text = null;
    const el = blankElement();
    const insertIndex = elements().length;
    const previousSelection = [...selectedElements];
    const apply = (present: boolean) => {
      if (present) {
        if (!elements().includes(el)) elements().splice(insertIndex, 0, el);
        selectedElements.clear();
        selectedElements.add(el);
      } else {
        const currentIndex = elements().indexOf(el);
        if (currentIndex !== -1) elements().splice(currentIndex, 1);
        selectedElements.clear();
        for (const previous of previousSelection)
          selectedElements.add(previous);
      }
      onSelectionChange();
      rerender();
    };
    apply(true);
    onChange({ do: () => apply(true), undo: () => apply(false) });
  }

  root.appendChild(panel);

  function refreshPosition(): void {
    const only = elements().filter((el) => selectedElements.has(el));
    const x = root.querySelector<HTMLInputElement>('[data-field="startX"]');
    const y = root.querySelector<HTMLInputElement>('[data-field="startY"]');
    const summary = root.querySelector<HTMLElement>(
      ".elements-editor__summary",
    );
    if (only.length !== 1 || !x || !y || !summary) {
      rerender();
      return;
    }
    const el = only[0];
    x.value = String(el.startX);
    y.value = String(el.startY);
    updateSummaryText(summary, el, spriteGroups);
    root.querySelector(".sprite-field__placed")?.remove();
  }

  return {
    triggerAddElement,
    triggerDeleteSelection: performDeleteSelection,
    refreshPosition,
  };
}

/** The status after a delete: how many, how to undo, and which BG controllers still name a removed id. */
function deletedMessage(removed: BGElement[], stage: StageData): string {
  const base = t(
    "elements.deletedStatus",
    "Deleted {{count}} element{{suffix}}. Use Undo to restore.",
    {
      count: String(removed.length),
      suffix: removed.length === 1 ? "" : "s",
    },
  );
  const naming = controllersNamingElements(stage.bgCtrlDefs, removed);
  if (naming.count === 0) return base;
  const note = t(
    "elements.deletedControllersNote",
    "{{count}} BG controller entries still name the removed id {{ids}}; they now name no element, and a BG element added later with this id is controlled by them again.",
    { count: String(naming.count), ids: naming.ids.join(", ") },
  );
  return `${base} ${note}`;
}

/** Resolves the selection's current array indices, freshly, against `elements` -- never stale, since selection is tracked by object reference. */
function selectedElementIndices(
  elements: BGElement[],
  selectedElements: ReadonlySet<BGElement>,
): Set<number> {
  const indices = new Set<number>();
  for (const el of selectedElements) {
    const index = elements.indexOf(el);
    if (index !== -1) indices.add(index);
  }
  return indices;
}

function updateSummaryText(
  summary: HTMLElement,
  el: BGElement,
  spriteGroups: SpriteGroup[] | null,
): void {
  const parts = [
    displayName(el),
    el.type,
    t("elements.summaryLayer", "layer {{layerNo}}", {
      layerNo: String(el.layerNo),
    }),
    t("elements.summaryPosition", "({{startX}}, {{startY}})", {
      startX: String(el.startX),
      startY: String(el.startY),
    }),
  ];
  if (el.type === "normal" || el.type === "parallax") {
    const status = resolveSpriteRefStatus(el.sprite, spriteGroups);
    parts.push(
      status.kind === "invalid"
        ? t("elements.summaryInvalidSprite", "invalid sprite reference")
        : status.kind === "unset"
          ? t("elements.summaryNoSprite", "no sprite assigned")
          : t("elements.summarySprite", "sprite {{group}},{{image}}", {
              group: String(el.sprite.group),
              image: String(el.sprite.image),
            }),
    );
  }
  summary.textContent = parts.join(" · ");
}

/** A folded section of the element's fields, added to `body`; returns where its fields go. */
function foldedBodySection(
  body: HTMLElement,
  key: string,
  title: string,
  openByDefault: boolean,
): HTMLElement {
  const section = foldedSection(key, title, openByDefault);
  body.appendChild(section.details);
  return section.body;
}

/**
 * Fills a section when it is first open: a closed section's fields (about half
 * of the form's kit inputs, each costing a shadow tree) are not built until the
 * section is opened.
 */
function fillWhenOpen(body: HTMLElement, fill: () => void): void {
  const details = body.parentElement as HTMLDetailsElement | null;
  if (details === null || details.open) {
    fill();
    return;
  }
  details.addEventListener("toggle", fill, { once: true });
}

/** Puts the two fields of a pair (X and Y) on one row, in place of the first. */
function pairFields(
  container: HTMLElement,
  first: string,
  second: string,
): void {
  const a = container
    .querySelector<HTMLElement>(`[data-field="${first}"]`)
    ?.closest(".elements-editor__field");
  const b = container
    .querySelector<HTMLElement>(`[data-field="${second}"]`)
    ?.closest(".elements-editor__field");
  if (!a || !b) return;
  const row = document.createElement("div");
  row.className = "elements-editor__pair";
  a.replaceWith(row);
  row.append(a, b);
}

function buildBody(
  body: HTMLElement,
  el: BGElement,
  spriteGroups: SpriteGroup[] | null,
  summary: HTMLElement,
  rerender: () => void,
  onChange: (command: Command) => void,
  stage: StageData,
  spritePicker: SpritePicker | undefined,
  animationFrame: number,
  onAnimationChange: (() => void) | undefined,
): void {
  // Scoped to this exact element (never just the bare field name) so a
  // quick edit to the same field on a *different* element never coalesces
  // into this one's history entry -- see `elementCoalesceScope`'s own doc
  // comment.
  const scope = elementCoalesceScope(el);
  function coalesceKey(field: string): string {
    return `elements.${scope}.${field}`;
  }

  // The fields in folded sections, so that the animation's and the position are
  // in sight without scrolling; a section keeps the state the user gave it.
  const general = foldedBodySection(
    body,
    "general",
    t("elements.sectionGeneral", "General"),
    el.type !== "anim",
  );
  const animation =
    el.type === "anim"
      ? foldedBodySection(
          body,
          "animation",
          t("elements.sectionAnimation", "Animation"),
          true,
        )
      : null;
  const position = foldedBodySection(
    body,
    "position",
    t("elements.sectionPosition", "Position"),
    true,
  );
  const motion = foldedBodySection(
    body,
    "motion",
    t("elements.sectionMotion", "Motion"),
    false,
  );
  const drawing = foldedBodySection(
    body,
    "drawing",
    t("elements.sectionDrawing", "Drawing"),
    false,
  );

  general.appendChild(
    buildTextField(
      "name",
      t("elements.nameLabel", "Name"),
      el.name,
      (value) => {
        el.name = value;
        updateSummaryText(summary, el, spriteGroups);
      },
      onChange,
      coalesceKey("name"),
    ),
  );

  // The element's `type` enum values ("normal"/"parallax"/"anim") are raw
  // stage data (this format's own vocabulary), never translated -- same
  // rule as every other raw domain value in this app.
  general.appendChild(
    labelledSelect({
      field: "type",
      label: t("elements.typeLabel", "Type"),
      value: el.type,
      choices: (["normal", "parallax", "anim"] as BGElementType[]).map(
        (value) => [value, value] as const,
      ),
      onCommit: (value) => {
        const newType = value as BGElementType;
        if (newType === el.type) return;
        const oldValue = elementKind(el);
        const newValue = kindAfterSwitch(oldValue, newType);
        const apply = (kind: ElementKind) => {
          el.type = kind.type;
          restoreSprite(el, kind);
          rerender();
        };
        apply(newValue);
        onChange(fieldCommand({ oldValue, newValue, apply }));
      },
    }),
  );

  if (el.type === "normal" || el.type === "parallax") {
    general.appendChild(
      buildSpritePicker(
        el,
        spriteGroups,
        summary,
        onChange,
        spritePicker,
        stage,
        rerender,
      ),
    );
  }
  if (el.type === "anim") {
    general.appendChild(
      buildNumericField(
        "actionNumber",
        t("elements.actionNumberLabel", "Action number"),
        el.actionNumber,
        (v) => {
          el.actionNumber = v;
          // The animation section and the strip are those of the new number.
          (onAnimationChange ?? rerender)();
        },
        onChange,
        coalesceKey("actionNumber"),
      ),
    );
    (animation ?? general).appendChild(
      buildAnimationEditor({
        stage,
        element: el,
        frame: animationFrame,
        picker: spritePicker,
        spriteGroups,
        onChange,
        rerender: onAnimationChange ?? rerender,
      }),
    );
  }

  const layerSelect = labelledSelect({
    field: "layerNo",
    label: t("elements.layerLabel", "Layer"),
    value: String(el.layerNo),
    choices: [
      ["0", t("elements.layerBehind", "Behind characters")],
      ["1", t("elements.layerFront", "In front of characters")],
    ],
    onCommit: (chosen) => {
      const oldValue = el.layerNo;
      const newValue = Number(chosen);
      if (newValue === oldValue) return;
      const apply = (value: number) => {
        el.layerNo = value;
        updateSummaryText(summary, el, spriteGroups);
        layerSelect.value = String(value);
      };
      apply(newValue);
      onChange(fieldCommand({ oldValue, newValue, apply }));
    },
  });
  general.appendChild(layerSelect);

  general.appendChild(
    buildNumericField(
      "id",
      t("elements.idLabel", "ID"),
      el.id ?? 0,
      (v) => {
        el.id = v;
      },
      onChange,
      coalesceKey("id"),
    ),
  );

  position.appendChild(
    buildNumericField(
      "startX",
      t("elements.startXLabel", "Start X"),
      el.startX,
      (v) => {
        el.startX = v;
        updateSummaryText(summary, el, spriteGroups);
      },
      onChange,
      coalesceKey("startX"),
    ),
  );
  position.appendChild(
    buildNumericField(
      "startY",
      t("elements.startYLabel", "Start Y"),
      el.startY,
      (v) => {
        el.startY = v;
        updateSummaryText(summary, el, spriteGroups);
      },
      onChange,
      coalesceKey("startY"),
    ),
  );

  if (el.type === "parallax") {
    position.appendChild(
      buildNumericField(
        "deltaX",
        t("elements.parallaxDeltaXLabel", "Parallax delta X"),
        el.deltaX,
        (v) => {
          el.deltaX = v;
        },
        onChange,
        coalesceKey("deltaX"),
      ),
    );
    position.appendChild(
      buildNumericField(
        "deltaY",
        t("elements.parallaxDeltaYLabel", "Parallax delta Y"),
        el.deltaY,
        (v) => {
          el.deltaY = v;
        },
        onChange,
        coalesceKey("deltaY"),
      ),
    );
  }

  fillWhenOpen(drawing, () => {
    drawing.appendChild(
      buildNumericField(
        "tileX",
        t("elements.tileXLabel", "Tile X count"),
        el.tileX,
        (v) => {
          el.tileX = v;
        },
        onChange,
        coalesceKey("tileX"),
      ),
    );
    drawing.appendChild(
      buildNumericField(
        "tileY",
        t("elements.tileYLabel", "Tile Y count"),
        el.tileY,
        (v) => {
          el.tileY = v;
        },
        onChange,
        coalesceKey("tileY"),
      ),
    );
    drawing.appendChild(
      buildNumericField(
        "tileSpacingX",
        t("elements.tileSpacingXLabel", "Tile spacing X"),
        el.tileSpacingX,
        (v) => {
          el.tileSpacingX = v;
        },
        onChange,
        coalesceKey("tileSpacingX"),
      ),
    );
    drawing.appendChild(
      buildNumericField(
        "tileSpacingY",
        t("elements.tileSpacingYLabel", "Tile spacing Y"),
        el.tileSpacingY,
        (v) => {
          el.tileSpacingY = v;
        },
        onChange,
        coalesceKey("tileSpacingY"),
      ),
    );
    pairFields(drawing, "tileX", "tileY");
    pairFields(drawing, "tileSpacingX", "tileSpacingY");
    for (const field of buildMaskWindowFields(
      el,
      stage.bgDef,
      onChange,
      coalesceKey,
    )) {
      drawing.appendChild(field);
    }
  });
  fillWhenOpen(motion, () => {
    for (const field of buildMotionFields(el, onChange, coalesceKey)) {
      motion.appendChild(field);
    }
  });
  position.appendChild(buildPositionLinkField(el, onChange));
  pairFields(position, "startX", "startY");
  pairFields(position, "deltaX", "deltaY");
}

/** The BG controllers that act on the element, one button each; `null` when none does. */
function buildControllersList(
  el: BGElement,
  options: ElementsEditorOptions,
): HTMLElement | null {
  const found = options.controllersOf?.(el) ?? [];
  if (found.length === 0) return null;
  const section = document.createElement("div");
  section.className = "elements-editor__controllers";
  const heading = document.createElement("h3");
  heading.className = "elements-editor__controllers-heading";
  heading.textContent = t("elements.controllersHeading", "Controllers");
  section.appendChild(heading);
  for (const { place, label } of found) {
    const button = document.createElement("wuik-button");
    button.setAttribute("variant", "secondary");
    button.dataset.openController = `${place.group}.${place.controller}`;
    button.textContent = label;
    button.addEventListener("click", () => options.onOpenController?.(place));
    section.appendChild(button);
  }
  return section;
}

function wrapField(label: string, control: HTMLElement): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "elements-editor__field";
  const labelEl = document.createElement("label");
  labelEl.className = "elements-editor__label";
  labelEl.textContent = label;
  labelEl.appendChild(control);
  wrapper.appendChild(labelEl);
  return wrapper;
}

/**
 * `commit` applies the field-specific domain mutation (and any own summary
 * text refresh) for a given value; this function wraps it with the
 * `fieldCommand` do/undo pair and keeps `input`'s own displayed value in
 * sync on either side (see field-command.ts's own doc comment for why that
 * happens here, not in `commit`).
 */
function buildTextField(
  field: string,
  label: string,
  initialValue: string,
  commit: (value: string) => void,
  onChange: (command: Command) => void,
  coalesceKey?: string,
): HTMLElement {
  const input = document.createElement("wuik-text-input") as HTMLElement & {
    value: string;
  };
  input.setAttribute("label", label);
  input.setAttribute("value", initialValue);
  input.dataset.field = field;

  let currentValue = initialValue;

  input.addEventListener("wuik-input", (event) => {
    const oldValue = currentValue;
    const newValue = (event as CustomEvent<{ value: string }>).detail.value;
    if (newValue === oldValue) return;
    const apply = (value: string) => {
      commit(value);
      currentValue = value;
      if (input.value !== value) input.value = value;
    };
    apply(newValue);
    onChange(fieldCommand({ oldValue, newValue, apply, coalesceKey }));
  });

  return input;
}

function buildNumericField(
  field: string,
  label: string,
  initialValue: number,
  commit: (value: number) => void,
  onChange: (command: Command) => void,
  coalesceKey?: string,
): HTMLElement {
  // The kit's compact number box, named by its aria-label; a text that is not a
  // number is an error on the field itself (the kit says it) and changes nothing.
  const host = document.createElement("wuik-text-input") as HTMLElement & {
    value: string;
  };
  host.setAttribute("type", "number");
  host.setAttribute("compact", "");
  host.setAttribute("step", "any");
  host.setAttribute("aria-label", label);
  host.setAttribute("value", String(initialValue));
  host.dataset.field = field;

  let currentValue = initialValue;

  host.addEventListener("wuik-change", (event) => {
    const text = (event as CustomEvent<{ value: string }>).detail.value;
    const value = Number(text);
    if (text.trim() === "" || Number.isNaN(value)) {
      host.setAttribute(
        "error",
        t("common.numberRequired", "{{label}} must be a number.", { label }),
      );
      return;
    }
    host.removeAttribute("error");
    const oldValue = currentValue;
    const newValue = value;
    if (newValue === oldValue) return;
    const apply = (v: number) => {
      commit(v);
      currentValue = v;
      host.value = String(v);
      host.removeAttribute("error");
    };
    apply(newValue);
    onChange(fieldCommand({ oldValue, newValue, apply, coalesceKey }));
  });

  return wrapField(label, host);
}

/** The element's sprite as a thumbnail, its numbers and a button that opens the picker. */
function buildSpriteField(
  el: BGElement,
  spriteGroups: SpriteGroup[] | null,
  summary: HTMLElement,
  onChange: (command: Command) => void,
  picker: SpritePicker,
  stage: StageData,
  rerender: () => void,
): HTMLElement {
  const row = document.createElement("div");
  row.className = "sprite-field__row";
  row.dataset.field = "sprite";
  const thumbnail = document.createElement("canvas");
  thumbnail.className = "sprite-field__thumb";
  const value = document.createElement("span");
  value.className = "sprite-field__value";
  const choose = document.createElement("wuik-button");
  choose.setAttribute("variant", "secondary");
  choose.dataset.action = "choose-sprite";
  choose.textContent = t("picker.choose", "Choose…");
  choose.setAttribute(
    "aria-label",
    t("picker.chooseFor", "Choose a sprite for {{key}}", {
      key: t("elements.spriteReferenceLabel", "Sprite reference"),
    }),
  );
  row.append(thumbnail, value, choose);

  const show = (): void => {
    const status = resolveSpriteRefStatus(el.sprite, spriteGroups);
    if (status.kind === "valid") {
      value.textContent = `${status.sprite.group}, ${status.sprite.image}`;
      picker.drawThumbnail(thumbnail, status.sprite.group, status.sprite.image);
    } else if (status.kind === "invalid") {
      value.textContent = t(
        "elements.invalidReferenceOption",
        "Invalid reference: {{value}}",
        { value: `${el.sprite.group},${el.sprite.image}` },
      );
    } else if (status.kind === "loading") {
      value.textContent = t(
        "elements.loadingSpriteSheet",
        "Loading sprite sheet…",
      );
    } else {
      value.textContent = t("elements.noneOption", "— none —");
    }
    thumbnail.setAttribute("width", status.kind === "valid" ? "1" : "0");
    choose.toggleAttribute("disabled", status.kind === "loading");
  };
  show();

  choose.addEventListener("click", () => {
    const status = resolveSpriteRefStatus(el.sprite, spriteGroups);
    picker.open({
      key: t("elements.spriteReferenceLabel", "Sprite reference"),
      current:
        status.kind === "valid"
          ? { group: status.sprite.group, image: status.sprite.image }
          : null,
      onPick: (choice) => {
        const oldValue = spriteOf(el);
        const chosen: SpriteRef =
          choice === null ? { ...UNSET_SPRITE } : { ...choice };
        // A chosen sprite is saved, 0,0 included, even for an element read without one.
        const newValue = chosenSprite(el, chosen, stage, spriteGroups);
        const apply = (next: ElementSprite): void => {
          restoreSprite(el, next);
          show();
          updateSummaryText(summary, el, spriteGroups);
          rerender();
        };
        if (newValue.startX !== undefined && newValue.startY !== undefined) {
          notePlaced(el, { x: newValue.startX, y: newValue.startY });
        }
        onChange(fieldCommand({ oldValue, newValue, apply }));
      },
    });
  });

  const field = wrapField(
    t("elements.spriteReferenceLabel", "Sprite reference"),
    row,
  );
  const note = placedNote(el);
  if (note !== null) field.appendChild(note);
  return field;
}

const UNSET_OPTION_VALUE = "-1,-1";

function spriteRefToOptionValue(ref: SpriteRef): string {
  return ref.group === -1 && ref.image === -1
    ? UNSET_OPTION_VALUE
    : `${ref.group},${ref.image}`;
}

function buildSpritePicker(
  el: BGElement,
  spriteGroups: SpriteGroup[] | null,
  summary: HTMLElement,
  onChange: (command: Command) => void,
  picker: SpritePicker | undefined,
  stage: StageData,
  rerender: () => void,
): HTMLElement {
  if (picker !== undefined) {
    return buildSpriteField(
      el,
      spriteGroups,
      summary,
      onChange,
      picker,
      stage,
      rerender,
    );
  }
  const select = document.createElement("select");
  select.className = "elements-editor__input";
  select.dataset.field = "sprite";

  const status = resolveSpriteRefStatus(el.sprite, spriteGroups);

  if (status.kind === "loading") {
    select.disabled = true;
    const option = document.createElement("option");
    option.textContent = t(
      "elements.loadingSpriteSheet",
      "Loading sprite sheet…",
    );
    select.appendChild(option);
    return wrapField(
      t("elements.spriteReferenceLabel", "Sprite reference"),
      select,
    );
  }

  const placeholder = document.createElement("option");
  placeholder.value = UNSET_OPTION_VALUE;
  placeholder.textContent =
    status.kind === "invalid"
      ? t("elements.invalidReferenceOption", "Invalid reference: {{value}}", {
          value: `${el.sprite.group},${el.sprite.image}`,
        })
      : t("elements.noneOption", "— none —");
  select.appendChild(placeholder);

  for (const group of spriteGroups ?? []) {
    for (const sprite of group.sprites) {
      const option = document.createElement("option");
      const optionValue = `${sprite.group},${sprite.image}`;
      option.value = optionValue;
      option.textContent = t(
        "elements.spriteOptionLabel",
        "{{group}}, {{image}} ({{width}}×{{height}})",
        {
          group: String(sprite.group),
          image: String(sprite.image),
          width: String(sprite.width),
          height: String(sprite.height),
        },
      );
      select.appendChild(option);
    }
  }

  select.value =
    status.kind === "valid"
      ? `${status.sprite.group},${status.sprite.image}`
      : status.kind === "unset"
        ? UNSET_OPTION_VALUE
        : UNSET_OPTION_VALUE;

  if (status.kind === "invalid") {
    select.classList.add("is-invalid");
    select.setAttribute("aria-invalid", "true");
  }

  const errorEl = document.createElement("span");
  errorEl.className = "elements-editor__field-error";
  errorEl.hidden = status.kind !== "invalid";
  if (status.kind === "invalid") {
    errorEl.textContent = t(
      "elements.spriteMismatch",
      '"{{value}}" does not match any sprite in the loaded sheet.',
      { value: `${el.sprite.group},${el.sprite.image}` },
    );
  }

  select.addEventListener("change", () => {
    const oldValue = spriteOf(el);
    const chosen: SpriteRef = { ...UNSET_SPRITE };
    if (select.value !== UNSET_OPTION_VALUE) {
      const [group, image] = select.value.split(",").map(Number);
      chosen.group = group;
      chosen.image = image;
    }
    // A chosen sprite is saved, 0,0 included, even for an element read without one.
    const newValue: ElementSprite = { sprite: chosen, noSprite: false };
    const apply = (value: ElementSprite) => {
      restoreSprite(el, value);
      select.value = spriteRefToOptionValue(value.sprite);
      select.classList.remove("is-invalid");
      select.removeAttribute("aria-invalid");
      errorEl.hidden = true;
      updateSummaryText(summary, el, spriteGroups);
    };
    apply(newValue);
    onChange(fieldCommand({ oldValue, newValue, apply }));
  });

  const wrapper = wrapField(
    t("elements.spriteReferenceLabel", "Sprite reference"),
    select,
  );
  wrapper.appendChild(errorEl);
  return wrapper;
}

/** The batch sprite `<select>`'s own "nothing chosen yet" sentinel -- distinct from `UNSET_OPTION_VALUE` ("-1,-1"), which is itself a meaningful, applyable choice here (clear every selected element's sprite in one action). */
const BATCH_SPRITE_NOT_CHOSEN = "";

interface BatchToolbarOptions {
  elements: BGElement[];
  spriteGroups: SpriteGroup[] | null;
  selectedElements: ReadonlySet<BGElement>;
  onClearSelection: () => void;
  onDeleteSelection: () => void;
  onApplyOffset: (deltaX: number, deltaY: number) => void;
  onApplySprite: (sprite: SpriteRef) => void;
}

/**
 * Renders the batch toolbar into `root`, replacing its previous content —
 * nothing at all while `selectedElements` is empty, per the acceptance
 * criteria (applying a batch change to an empty selection is a no-op, so
 * there is nothing to apply in the first place; the toolbar simply doesn't
 * offer the action).
 */
function renderBatchToolbar(
  root: HTMLElement,
  options: BatchToolbarOptions,
): void {
  root.replaceChildren();
  if (options.selectedElements.size === 0) return;

  const { elements, spriteGroups, selectedElements } = options;

  const toolbar = document.createElement("div");
  toolbar.className = "elements-editor__batch-toolbar";

  const status = document.createElement("p");
  status.className = "elements-editor__batch-count";
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  status.textContent = describeSelection(elements, selectedElements);
  toolbar.appendChild(status);

  const clearButton = document.createElement("wuik-button");
  clearButton.setAttribute("variant", "secondary");
  clearButton.dataset.action = "clear-selection";
  clearButton.textContent = t(
    "elements.batch.clearSelectionButton",
    "Clear selection",
  );
  clearButton.addEventListener("click", options.onClearSelection);
  toolbar.appendChild(clearButton);

  toolbar.appendChild(buildBatchOffsetControl(options.onApplyOffset));
  toolbar.appendChild(
    buildBatchSpriteControl(spriteGroups, options.onApplySprite),
  );

  // Visually separated (pushed to the end, with a divider) from the three
  // non-destructive actions above per plan consultation and
  // .vibe/decisions/007-remappable-shortcuts-actions-and-batch-delete-design.md
  // -- a `danger`-variant button with no confirm step of its own shouldn't
  // read as just another equally-safe batch action.
  const deleteWrapper = document.createElement("div");
  deleteWrapper.className = "elements-editor__batch-danger";
  const deleteButton = document.createElement("wuik-button");
  deleteButton.setAttribute("variant", "danger");
  deleteButton.dataset.action = "delete-selection";
  deleteButton.textContent = t(
    "elements.batch.deleteSelectedButton",
    "Delete {{count}} selected",
    { count: String(selectedElements.size) },
  );
  deleteButton.addEventListener("click", options.onDeleteSelection);
  deleteWrapper.appendChild(deleteButton);
  toolbar.appendChild(deleteWrapper);

  root.appendChild(toolbar);
}

/** "N selected: name, name, name, +N more" — sorted by current row order, not Set insertion order, so it reads like the list above it. */
function describeSelection(
  elements: BGElement[],
  selectedElements: ReadonlySet<BGElement>,
): string {
  const MAX_NAMES_SHOWN = 5;
  const ordered = elements.filter((el) => selectedElements.has(el));
  const names = ordered.map((el) => displayName(el));
  const shown = names.slice(0, MAX_NAMES_SHOWN);
  const remaining = names.length - shown.length;
  const suffix =
    remaining > 0
      ? t("elements.batch.moreSuffix", ", +{{count}} more", {
          count: String(remaining),
        })
      : "";
  return t(
    "elements.batch.selectionSummary",
    "{{count}} selected: {{names}}{{suffix}}",
    { count: String(ordered.length), names: shown.join(", "), suffix },
  );
}

function buildBatchOffsetControl(
  onApplyOffset: (deltaX: number, deltaY: number) => void,
): HTMLElement {
  const container = document.createElement("div");
  container.className = "elements-editor__batch-control";

  const deltaXInput = batchNumberBox(
    "batch-delta-x",
    t("elements.batch.offsetXLabel", "Position offset X"),
  );
  const deltaYInput = batchNumberBox(
    "batch-delta-y",
    t("elements.batch.offsetYLabel", "Position offset Y"),
  );

  const applyButton = document.createElement("wuik-button");
  applyButton.setAttribute("variant", "secondary");
  applyButton.dataset.action = "apply-offset";
  applyButton.textContent = t(
    "elements.batch.applyOffsetButton",
    "Apply offset",
  );

  function refreshApplyDisabled(): void {
    const deltaX = Number(deltaXInput.value);
    const deltaY = Number(deltaYInput.value);
    const hasRealValue =
      !Number.isNaN(deltaX) &&
      !Number.isNaN(deltaY) &&
      (deltaX !== 0 || deltaY !== 0);
    applyButton.toggleAttribute("disabled", !hasRealValue);
  }
  deltaXInput.addEventListener("wuik-input", refreshApplyDisabled);
  deltaYInput.addEventListener("wuik-input", refreshApplyDisabled);
  refreshApplyDisabled();

  applyButton.addEventListener("click", () => {
    onApplyOffset(Number(deltaXInput.value), Number(deltaYInput.value));
  });

  container.append(
    wrapField(
      t("elements.batch.offsetXLabel", "Position offset X"),
      deltaXInput,
    ),
    wrapField(
      t("elements.batch.offsetYLabel", "Position offset Y"),
      deltaYInput,
    ),
    applyButton,
  );
  return container;
}

/** A compact number box of the batch toolbar (value 0), named by its aria-label. */
function batchNumberBox(
  field: string,
  label: string,
): HTMLElement & { value: string } {
  const host = document.createElement("wuik-text-input") as HTMLElement & {
    value: string;
  };
  host.setAttribute("type", "number");
  host.setAttribute("compact", "");
  host.setAttribute("step", "any");
  host.setAttribute("aria-label", label);
  host.setAttribute("value", "0");
  host.dataset.field = field;
  return host;
}

function buildBatchSpriteControl(
  spriteGroups: SpriteGroup[] | null,
  onApplySprite: (sprite: SpriteRef) => void,
): HTMLElement {
  const container = document.createElement("div");
  container.className = "elements-editor__batch-control";

  const choices: Array<readonly [string, string]> = [
    [
      BATCH_SPRITE_NOT_CHOSEN,
      t("elements.batch.chooseSpriteOption", "Choose a sprite to apply…"),
    ],
    [
      UNSET_OPTION_VALUE,
      t("elements.batch.clearSpriteOption", "— none (clear sprite) —"),
    ],
  ];
  for (const group of spriteGroups ?? []) {
    for (const sprite of group.sprites) {
      choices.push([
        `${sprite.group},${sprite.image}`,
        t(
          "elements.spriteOptionLabel",
          "{{group}}, {{image}} ({{width}}×{{height}})",
          {
            group: String(sprite.group),
            image: String(sprite.image),
            width: String(sprite.width),
            height: String(sprite.height),
          },
        ),
      ]);
    }
  }
  const select = labelledSelect({
    field: "batch-sprite",
    label: t("elements.batch.spriteReferenceLabel", "Sprite reference"),
    value: BATCH_SPRITE_NOT_CHOSEN,
    choices,
    onCommit: () => {},
  });

  const applyButton = document.createElement("wuik-button");
  applyButton.setAttribute("variant", "secondary");
  applyButton.dataset.action = "apply-sprite";
  applyButton.toggleAttribute("disabled", true);

  applyButton.textContent = t(
    "elements.batch.applySpriteButton",
    "Apply sprite",
  );

  select.addEventListener("wuik-change", () => {
    applyButton.toggleAttribute(
      "disabled",
      select.value === BATCH_SPRITE_NOT_CHOSEN,
    );
  });

  applyButton.addEventListener("click", () => {
    if (select.value === BATCH_SPRITE_NOT_CHOSEN) return;
    const [group, image] = select.value.split(",").map(Number);
    onApplySprite({ group, image });
  });

  container.append(select, applyButton);
  return container;
}
