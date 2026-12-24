import "@openkakutou/web-ui-kit";
import { describe, expect, it, vi } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { INITIAL_VISIBILITY } from "../viewer/layer-visibility.ts";
import type { BGElement } from "../wasm/types.ts";
import { renderLayerPanel } from "./layer-panel.ts";

await initAppI18n();

function element(name: string, overrides: Partial<BGElement> = {}): BGElement {
  return {
    name,
    type: "normal",
    sprite: { group: 0, image: 0 },
    actionNumber: 0,
    layerNo: 0,
    startX: 0,
    startY: 0,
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
    ...overrides,
  };
}

const NAMES = ["Sky", "Floor", "Fog", "Wall", "Lamp"];

function setup(selection: number[] = []) {
  const root = document.createElement("div");
  document.body.append(root);
  const calls = {
    onSelectionChange: vi.fn(),
    onToggleHidden: vi.fn(),
    onToggleAlone: vi.fn(),
    onAdd: vi.fn(),
    onRemove: vi.fn(),
  };
  const handle = renderLayerPanel(root, {
    elements: NAMES.map((name) => element(name)),
    selection,
    visibility: INITIAL_VISIBILITY,
    ...calls,
  });
  const rows = [...root.querySelectorAll<HTMLElement>("wuik-list-row")];
  const inner = (row: HTMLElement): HTMLButtonElement =>
    row.shadowRoot?.querySelector("button") as HTMLButtonElement;
  const click = (index: number, init: MouseEventInit = {}): void => {
    rows[index]?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, composed: true, ...init }),
    );
  };
  const key = (name: string, init: KeyboardEventInit = {}): void => {
    // The key goes to the row the keyboard is on, as the browser sends it.
    const stop = rows.find((row) => inner(row).tabIndex === 0) ?? rows[0];
    inner(stop as HTMLElement).dispatchEvent(
      new KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        composed: true,
        ...init,
      }),
    );
  };
  const action = (name: string): HTMLElement =>
    root.querySelector(`[data-action="${name}"]`) as HTMLElement;
  const lastSelection = (): number[] =>
    calls.onSelectionChange.mock.calls.at(-1)?.[0];
  return {
    root,
    handle,
    rows,
    inner,
    click,
    key,
    action,
    lastSelection,
    ...calls,
  };
}

describe("renderLayerPanel, the rows", () => {
  it("lists one row per element with its name", () => {
    const { rows } = setup();

    expect(rows).toHaveLength(5);
    expect(rows[1]?.textContent).toContain("Floor");
  });

  it("marks every selected row", () => {
    const { rows } = setup([1, 3]);

    expect(rows.map((row) => row.hasAttribute("selected"))).toEqual([
      false,
      true,
      false,
      true,
      false,
    ]);
  });

  it("says so when there is no element", () => {
    const root = document.createElement("div");

    renderLayerPanel(root, {
      elements: [],
      selection: [],
      visibility: INITIAL_VISIBILITY,
      onSelectionChange: vi.fn(),
      onToggleHidden: vi.fn(),
      onToggleAlone: vi.fn(),
      onAdd: vi.fn(),
      onRemove: vi.fn(),
    });

    expect(root.querySelector(".layer-panel__empty")).not.toBeNull();
  });
});

describe("renderLayerPanel, selecting with the pointer", () => {
  it("selects only the clicked row", () => {
    const { click, lastSelection } = setup([0, 1]);

    click(3);

    expect(lastSelection()).toEqual([3]);
  });

  it("Ctrl+click adds a row to the selection and Ctrl+click again takes it out", () => {
    const { click, lastSelection } = setup();
    click(1);

    click(3, { ctrlKey: true });
    expect(lastSelection()).toEqual([1, 3]);
    click(1, { ctrlKey: true });
    expect(lastSelection()).toEqual([3]);
  });

  it("Cmd+click does the same as Ctrl+click", () => {
    const { click, lastSelection } = setup();
    click(0);

    click(2, { metaKey: true });

    expect(lastSelection()).toEqual([0, 2]);
  });

  it("Shift+click selects the range from the last row clicked on, whichever way it goes", () => {
    const { click, lastSelection } = setup();
    click(1);

    click(3, { shiftKey: true });
    expect(lastSelection()).toEqual([1, 2, 3]);
    click(0, { shiftKey: true });
    expect(lastSelection()).toEqual([0, 1]);
  });

  it("Shift+click with no row clicked before selects just that row", () => {
    const { click, lastSelection } = setup();

    click(2, { shiftKey: true });

    expect(lastSelection()).toEqual([2]);
  });
});

describe("renderLayerPanel, the keyboard", () => {
  it("is one tab stop: only the row the keyboard is on, else the first selected, else the first", () => {
    const first = setup();
    expect(first.rows.map((row) => first.inner(row).tabIndex)).toEqual([
      0, -1, -1, -1, -1,
    ]);

    const second = setup([3]);
    expect(second.rows.map((row) => second.inner(row).tabIndex)).toEqual([
      -1, -1, -1, 0, -1,
    ]);
  });

  it("moves the selection with the arrow keys, Home and End, and stops at the ends", () => {
    const { key, lastSelection } = setup([1]);

    key("ArrowDown");
    expect(lastSelection()).toEqual([2]);
    key("Home");
    expect(lastSelection()).toEqual([0]);
    key("ArrowUp");
    expect(lastSelection()).toEqual([0]);
    key("End");
    expect(lastSelection()).toEqual([4]);
    key("ArrowDown");
    expect(lastSelection()).toEqual([4]);
  });

  it("Shift with the arrow keys extends the selection from where it began, and shrinks it going back", () => {
    const { click, key, lastSelection } = setup();
    click(1);

    key("ArrowDown", { shiftKey: true });
    key("ArrowDown", { shiftKey: true });
    expect(lastSelection()).toEqual([1, 2, 3]);
    key("ArrowUp", { shiftKey: true });
    expect(lastSelection()).toEqual([1, 2]);
  });

  it("Ctrl+A selects every row", () => {
    const { key, lastSelection } = setup([2]);

    key("a", { ctrlKey: true });

    expect(lastSelection()).toEqual([0, 1, 2, 3, 4]);
  });

  it("moves the tab stop with the keyboard", () => {
    const { key, rows, inner } = setup([0]);

    key("ArrowDown");
    key("ArrowDown");

    expect(rows.map((row) => inner(row).tabIndex)).toEqual([-1, -1, 0, -1, -1]);
  });
});

describe("renderLayerPanel, the actions", () => {
  it("has Remove, Hide and Show alone off with nothing selected, and Add always on", () => {
    const { action } = setup();

    expect(action("remove-elements").hasAttribute("disabled")).toBe(true);
    expect(action("layer-hide").hasAttribute("disabled")).toBe(true);
    expect(action("layer-alone").hasAttribute("disabled")).toBe(true);
    expect(action("add-element").hasAttribute("disabled")).toBe(false);
  });

  it("runs Add and Remove", () => {
    const { action, onAdd, onRemove } = setup([1, 2]);

    action("add-element").click();
    action("remove-elements").click();

    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  it("hides every selected layer at once", () => {
    const { action, onToggleHidden } = setup([1, 3]);

    action("layer-hide").click();

    expect(onToggleHidden).toHaveBeenCalledWith([1, 3]);
  });

  it("Show alone works on a single selected layer only", () => {
    const several = setup([1, 3]);
    expect(several.action("layer-alone").hasAttribute("disabled")).toBe(true);

    const one = setup([2]);
    one.action("layer-alone").click();
    expect(one.onToggleAlone).toHaveBeenCalledWith(2);
  });

  it("shows which layers are hidden and which one is alone", () => {
    const { root, handle, action } = setup([0]);

    handle.setVisibility({ hidden: new Set([1]), alone: null });
    const rows = [...root.querySelectorAll("wuik-list-row")];
    expect(rows[1]?.textContent).toMatch(/hidden/i);
    expect(rows[0]?.textContent).not.toMatch(/hidden/i);
    expect(action("layer-hide").getAttribute("aria-pressed")).toBe("false");

    handle.setVisibility({ hidden: new Set(), alone: 0 });
    expect(action("layer-alone").getAttribute("aria-pressed")).toBe("true");
    expect(rows[2]?.textContent).toMatch(/hidden/i);
  });

  it("offers Show instead of Hide once all the selected layers are hidden", () => {
    const { handle, action } = setup([1, 2]);

    handle.setVisibility({ hidden: new Set([1, 2]), alone: null });

    expect(action("layer-hide").textContent).toBe("Show");
    expect(action("layer-hide").getAttribute("aria-pressed")).toBe("true");
  });
});

describe("renderLayerPanel, a list edited in place", () => {
  it("builds its rows again when the editors added or removed an element in the array it holds", () => {
    const root = document.createElement("div");
    const elements = NAMES.map((name) => element(name));
    const handle = renderLayerPanel(root, {
      elements,
      selection: [],
      visibility: INITIAL_VISIBILITY,
      onSelectionChange: vi.fn(),
      onToggleHidden: vi.fn(),
      onToggleAlone: vi.fn(),
      onAdd: vi.fn(),
      onRemove: vi.fn(),
    });

    elements.splice(1, 2);
    expect(() => handle.setSelection([0])).not.toThrow();

    expect(root.querySelectorAll("wuik-list-row")).toHaveLength(3);
    elements.push(element("New"));
    handle.setVisibility(INITIAL_VISIBILITY);
    expect(root.querySelectorAll("wuik-list-row")).toHaveLength(4);
  });
});
