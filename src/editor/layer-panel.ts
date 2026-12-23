// The one list of the stage's layers (BG elements) beside the stage. It
// selects (a click, Ctrl or Cmd to add or remove one, Shift for a range, the
// arrow keys, Home and End, Shift with them to extend), hides and shows alone,
// adds and removes. The selected element's fields (or the batch fields when
// several are selected) are in the elements editor, next to the stage: this
// list repeats nothing of them. After `stage-viewer-web`'s `layer-list.ts`
// (same rows, same Hide and Show alone) with the differences that the actions
// act on the selection and the list is one tab stop (the row last used, else
// the first selected, else the first).
import { onLocaleChange, t } from "../i18n/i18n.ts";
import {
  type LayerVisibility,
  isLayerVisible,
} from "../viewer/layer-visibility.ts";
import type { BGElement } from "../wasm/types.ts";

export interface LayerPanelOptions {
  elements: readonly BGElement[];
  /** Indices of the selected elements. */
  selection: readonly number[];
  visibility: LayerVisibility;
  /** The user changed the selection; indices ascending. */
  onSelectionChange: (indices: number[]) => void;
  /** Hide the given layers, or show them again when they all are hidden. */
  onToggleHidden: (indices: number[]) => void;
  onToggleAlone: (index: number) => void;
  onAdd: () => void;
  onRemove: () => void;
}

export interface LayerPanelHandle {
  /** Rebuilds the rows for a changed list of elements (added, removed, renamed). */
  setElements(elements: readonly BGElement[]): void;
  setSelection(indices: readonly number[]): void;
  setVisibility(visibility: LayerVisibility): void;
  dispose(): void;
}

function rowText(element: BGElement, off: boolean): string {
  const name = element.name || t("layers.unnamed", "(unnamed)");
  const summary = t("layers.rowSummary", "{{name}} · {{type}}", {
    name,
    type: element.type,
  });
  if (!off) return summary;
  return `${summary} · ${t("layers.hiddenMark", "hidden")}`;
}

function innerButton(row: HTMLElement): HTMLButtonElement | null {
  return row.shadowRoot?.querySelector("button") ?? null;
}

function actionButton(
  action: string,
  variant: "secondary" | "danger",
): HTMLElement {
  const button = document.createElement("wuik-button");
  button.setAttribute("variant", variant);
  button.dataset.action = action;
  return button;
}

export function renderLayerPanel(
  root: HTMLElement,
  options: LayerPanelOptions,
): LayerPanelHandle {
  root.replaceChildren();
  let elements = options.elements;
  let selected = new Set<number>(options.selection);
  let visibility = options.visibility;
  /** Where a Shift click or Shift arrow measures its range from. */
  let anchor: number | null = null;
  /** The row the keyboard is on: the Tab stop and where an arrow key starts. */
  let cursor: number | null = null;

  const actions = document.createElement("div");
  actions.className = "layer-panel__actions";
  const add = actionButton("add-element", "secondary");
  const remove = actionButton("remove-elements", "secondary");
  const hide = actionButton("layer-hide", "secondary");
  const alone = actionButton("layer-alone", "secondary");
  actions.append(add, remove, hide, alone);

  const list = document.createElement("div");
  list.className = "layer-panel__list";
  list.setAttribute("role", "group");
  list.setAttribute("aria-multiselectable", "true");
  const empty = document.createElement("p");
  empty.className = "layer-panel__empty";
  root.append(actions, list, empty);

  let rows: HTMLElement[] = [];

  function sorted(): number[] {
    return [...selected].sort((a, b) => a - b);
  }

  function tabStop(): number {
    if (cursor !== null) return cursor;
    const first = sorted()[0];
    if (first !== undefined) return first;
    return 0;
  }

  function paintRows(): void {
    rows.forEach((row, index) => {
      const element = elements[index] as BGElement;
      const off = !isLayerVisible(visibility, index);
      row.textContent = rowText(element, off);
      row.toggleAttribute("selected", selected.has(index));
      row.classList.toggle("layer-panel__row--off", off);
      const button = innerButton(row);
      if (button) button.tabIndex = index === tabStop() ? 0 : -1;
    });
  }

  function paintActions(): void {
    const indices = sorted();
    const none = indices.length === 0;
    const hiddenByUser =
      !none && indices.every((index) => visibility.hidden.has(index));
    const isAlone = indices.length === 1 && visibility.alone === indices[0];
    add.textContent = t("layers.add", "Add");
    remove.textContent = t("layers.remove", "Remove");
    hide.textContent = hiddenByUser
      ? t("layers.show", "Show")
      : t("layers.hide", "Hide");
    alone.textContent = t("layers.showAlone", "Show alone");
    remove.toggleAttribute("disabled", none);
    hide.toggleAttribute("disabled", none);
    alone.toggleAttribute("disabled", indices.length !== 1);
    hide.setAttribute("aria-pressed", String(hiddenByUser));
    alone.setAttribute("aria-pressed", String(isAlone));
    empty.hidden = elements.length > 0;
    empty.textContent = t(
      "layers.empty",
      "No layer yet: use Add to create the first BG element.",
    );
  }

  function paint(): void {
    // The list of elements is edited in place by the editors: when its length
    // no longer matches the rows, the rows are built again first.
    if (rows.length !== elements.length) {
      buildRows();
      return;
    }
    paintRows();
    paintActions();
  }

  function focusRow(index: number): void {
    const row = rows[index];
    const button = row ? innerButton(row) : null;
    button?.focus();
  }

  function range(from: number, to: number): Set<number> {
    const [start, end] = from < to ? [from, to] : [to, from];
    const indices = new Set<number>();
    for (let index = start; index <= end; index += 1) indices.add(index);
    return indices;
  }

  /** Applies a selection the user made, moves the cursor and tells the caller. */
  function choose(next: Set<number>, newCursor: number): void {
    selected = next;
    cursor = newCursor;
    paint();
    focusRow(newCursor);
    options.onSelectionChange(sorted());
  }

  function click(index: number, event: MouseEvent): void {
    if (event.shiftKey && anchor !== null) {
      choose(range(anchor, index), index);
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      const next = new Set(selected);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      anchor = index;
      choose(next, index);
      return;
    }
    anchor = index;
    choose(new Set([index]), index);
  }

  function buildRows(): void {
    list.replaceChildren();
    rows = elements.map((_, index) => {
      const row = document.createElement("wuik-list-row");
      row.dataset.elementIndex = String(index);
      row.addEventListener("click", (event) => click(index, event));
      list.appendChild(row);
      return row;
    });
    if (cursor !== null && cursor >= elements.length) cursor = null;
    if (anchor !== null && anchor >= elements.length) anchor = null;
    paintRows();
    paintActions();
  }

  add.addEventListener("click", () => options.onAdd());
  remove.addEventListener("click", () => options.onRemove());
  hide.addEventListener("click", () => options.onToggleHidden(sorted()));
  alone.addEventListener("click", () => {
    const [only] = sorted();
    if (sorted().length === 1 && only !== undefined)
      options.onToggleAlone(only);
  });

  list.addEventListener("keydown", (event) => {
    if (elements.length === 0) return;
    const last = elements.length - 1;
    const from = cursor ?? sorted()[0] ?? 0;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") {
      event.preventDefault();
      choose(range(0, last), from);
      return;
    }
    let next: number;
    if (event.key === "ArrowDown") next = Math.min(from + 1, last);
    else if (event.key === "ArrowUp") next = Math.max(from - 1, 0);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else return;
    event.preventDefault();
    if (event.shiftKey) {
      if (anchor === null) anchor = from;
      choose(range(anchor, next), next);
      return;
    }
    anchor = next;
    if (next === from && selected.size === 1 && selected.has(next)) return;
    choose(new Set([next]), next);
  });

  buildRows();
  // The kit's rows build their inner button when connected: put the tab stop
  // on once the panel is in the page.
  queueMicrotask(paintRows);
  const unsubscribeLocale = onLocaleChange(paint);

  return {
    setElements(next) {
      elements = next;
      buildRows();
    },
    setSelection(indices) {
      selected = new Set(indices);
      paint();
    },
    setVisibility(next) {
      visibility = next;
      paint();
    },
    dispose: unsubscribeLocale,
  };
}
