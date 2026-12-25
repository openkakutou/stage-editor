import { CommandStack } from "@openkakutou/web-ui-kit";
import "@openkakutou/web-ui-kit";
import { describe, expect, it, vi } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import { commitKitField } from "../test-support/kit-fields.ts";
import { openSection } from "../test-support/sections.ts";
import type { BGElement, SpriteGroup, StageData } from "../wasm/types.ts";
import {
  defaultReflection,
  defaultShadow,
} from "../wizard/new-stage-defaults.ts";
import { renderElementsEditor } from "./elements-editor.ts";

/** The selection the layer list would hold: these elements of the stage, by position. */
function pick(stage: StageData, ...indices: number[]): Set<BGElement> {
  const elements = stage.elements ?? [];
  return new Set(indices.map((index) => elements[index] as BGElement));
}

function click(root: HTMLElement, selector: string): void {
  root
    .querySelector<HTMLElement>(selector)
    ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
}

function typeInto(
  root: HTMLElement,
  field: string,
  value: string,
  event = "input",
): void {
  const input = root.querySelector<HTMLInputElement | HTMLSelectElement>(
    `[data-field="${field}"]`,
  );
  if (!input) throw new Error(`no ${field} field`);
  input.value = value;
  if (input.localName === "wuik-select") {
    input.dispatchEvent(
      new CustomEvent("wuik-change", { detail: { value }, bubbles: true }),
    );
    return;
  }
  if (input.localName === "wuik-text-input") {
    // A kit field says what happens to it with its own events: typing is
    // `wuik-input`, leaving the field is `wuik-change`.
    const detail = { value };
    input.dispatchEvent(
      new CustomEvent("wuik-input", { detail, bubbles: true }),
    );
    if (event !== "input") {
      input.dispatchEvent(
        new CustomEvent("wuik-change", { detail, bubbles: true }),
      );
    }
    return;
  }
  input.dispatchEvent(new Event(event));
}

function element(overrides: Partial<BGElement> = {}): BGElement {
  return {
    name: "sky",
    type: "normal",
    sprite: { group: 0, image: 0 },
    actionNumber: 0,
    layerNo: 0,
    startX: 0,
    startY: 0,
    deltaX: 0,
    deltaY: 0,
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

function stageWith(elements: BGElement[] | null): StageData {
  return {
    name: "Training Room",
    author: "",
    bgDef: {
      spriteFile: "stage0.sff",
      localCoordWidth: 320,
      localCoordHeight: 240,
      zOffset: 0,
      zoomOut: 0,
      zoomIn: 0,
      modelFile: "",
      near: 0,
      far: 0,
      fov: 0,
      yShift: 0,
      tension: 50,
    },
    elements,
    cameraBounds: { left: 0, right: 0, high: 0, low: 0 },
    stageBoundaries: { left: 0, right: 0, topBound: 0, bottomBound: 0 },
    model: {
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      scaleX: 0,
      scaleY: 0,
      scaleZ: 0,
      environment: "",
      environmentIntensity: 0,
    },
    written3D: {
      modelSection: false,
      modelOffset: false,
      modelScale: false,
      near: false,
      far: false,
      fov: false,
      yShift: false,
    },
    scaling: {
      depthToScreen: 0,
      topZ: 0,
      bottomZ: 0,
      topScale: 0,
      bottomScale: 0,
    },
    playerStartZ: { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0, p7: 0, p8: 0 },
    shadow: defaultShadow(),
    reflection: defaultReflection(),
  };
}

const oneSpriteGroup: SpriteGroup[] = [
  {
    index: 0,
    sprites: [
      {
        group: 0,
        image: 0,
        width: 57,
        height: 103,
        axisX: 25,
        axisY: 99,
        palette: 0,
      },
    ],
  },
];

describe("renderElementsEditor — one selected element", () => {
  it("renders nothing when no stage is loaded", () => {
    const root = document.createElement("div");
    root.textContent = "placeholder";

    renderElementsEditor(root, null, null, {});

    expect(root.textContent).toBe("");
  });

  it("asks to select an element when none is, with no list of its own and no fields", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "sky" }),
      element({ name: "cloud" }),
    ]);

    renderElementsEditor(root, stage, oneSpriteGroup, {});

    expect(root.querySelector(".elements-editor__hint")).not.toBeNull();
    expect(root.querySelector(".elements-editor__row")).toBeNull();
    expect(root.querySelector('[data-field="startX"]')).toBeNull();
    expect(root.querySelector('[data-action="add-element"]')).toBeNull();
  });

  it("shows the editable fields of the one selected element, and only its", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "sky" }),
      element({ name: "cloud" }),
    ]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 1),
    });

    expect(root.querySelectorAll('[data-field="startX"]')).toHaveLength(1);
    expect(
      root.querySelector<HTMLInputElement>('[data-field="name"]')?.value,
    ).toBe("cloud");
  });

  it("shows the sprite reference field for a normal element, not the action number field", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ type: "normal" })]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
    });

    expect(root.querySelector('[data-field="sprite"]')).not.toBeNull();
    expect(root.querySelector('[data-field="actionNumber"]')).toBeNull();
    expect(root.querySelector('[data-field="deltaX"]')).toBeNull();
  });

  it("shows delta fields for a parallax element", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ type: "parallax" })]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
    });

    expect(root.querySelector('[data-field="sprite"]')).not.toBeNull();
    expect(root.querySelector('[data-field="deltaX"]')).not.toBeNull();
  });

  it("shows the action number field for an anim element, not the sprite reference field", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ type: "anim", actionNumber: 42 })]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
    });

    expect(root.querySelector('[data-field="actionNumber"]')).not.toBeNull();
    expect(root.querySelector('[data-field="sprite"]')).toBeNull();
  });

  it("switching type preserves the previously entered action number in memory", () => {
    const root = document.createElement("div");
    const el = element({ type: "anim", actionNumber: 42 });
    const stage = stageWith([el]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
    });
    typeInto(root, "type", "normal", "change");

    expect(el.type).toBe("normal");
    expect(el.actionNumber).toBe(42); // preserved, just not shown/used

    // Switch back to anim: the field reappears with the value intact.
    typeInto(root, "type", "anim", "change");

    expect(
      root.querySelector<HTMLInputElement>('[data-field="actionNumber"]')
        ?.value,
    ).toBe("42");
  });

  it("commits a plain numeric field edit on blur, to that element only", () => {
    const root = document.createElement("div");
    const el = element();
    const other = element({ name: "cloud" });
    const stage = stageWith([el, other]);
    const onChange = vi.fn();

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      onChange,
    });
    typeInto(root, "startX", "50", "blur");

    expect(el.startX).toBe(50);
    expect(other.startX).toBe(0);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("flags a sprite reference absent from the loaded sheet as invalid", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ sprite: { group: 9, image: 9 } })]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
    });

    const select = root.querySelector<HTMLSelectElement>(
      '[data-field="sprite"]',
    );
    expect(select?.classList.contains("is-invalid")).toBe(true);
    expect(
      root.querySelector(".elements-editor__summary")?.textContent,
    ).toMatch(/invalid/i);
  });

  it("treats the unset (-1,-1) sprite reference as not-yet-assigned, not invalid", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ sprite: { group: -1, image: -1 } })]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
    });

    const select = root.querySelector<HTMLSelectElement>(
      '[data-field="sprite"]',
    );
    expect(select?.classList.contains("is-invalid")).toBe(false);
  });
});

describe("renderElementsEditor — adding and removing", () => {
  it("adds a new element with unset sprite reference, appended, selected and its fields shown", () => {
    const root = document.createElement("div");
    const stage = stageWith([element()]);
    const onChange = vi.fn();
    const selectedElements = new Set<BGElement>();
    const onSelectionChange = vi.fn();

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {
      onChange,
      selectedElements,
      onSelectionChange,
    });
    handle?.triggerAddElement();

    expect(stage.elements).toHaveLength(2);
    expect(stage.elements?.[1]?.sprite).toEqual({ group: -1, image: -1 });
    expect([...selectedElements]).toEqual([stage.elements?.[1]]);
    expect(root.querySelector('[data-field="startX"]')).not.toBeNull();
    expect(onSelectionChange).toHaveBeenCalled();
    expect(onChange).toHaveBeenCalled();
  });

  it("adds the first element even when elements starts out null", () => {
    const root = document.createElement("div");
    const stage = stageWith(null);

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {});
    handle?.triggerAddElement();

    expect(stage.elements).toHaveLength(1);
  });

  it("removes the selected element, edited or not, in one undoable step with no confirm", () => {
    const root = document.createElement("div");
    const el = element();
    const stage = stageWith([el]);
    const commands: TestCommand[] = [];
    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      onChange: (command) => commands.push(command),
    });
    typeInto(root, "startX", "10", "blur");

    handle?.triggerDeleteSelection();

    expect(stage.elements).toHaveLength(0);
    expect(
      root.querySelector('[data-action="confirm-remove-element"]'),
    ).toBeNull();
    commands.at(-1)?.undo();
    expect(stage.elements).toEqual([el]);
    expect(el.startX).toBe(10);
  });
});

function twoSelected(stage: StageData) {
  return pick(stage, 0, 2);
}

describe("renderElementsEditor — batch multi-select editing (item 007)", () => {
  it("renders no batch toolbar while nothing or one element is selected", () => {
    const root = document.createElement("div");
    const stage = stageWith([element(), element()]);

    renderElementsEditor(root, stage, oneSpriteGroup, {});
    expect(root.querySelector(".elements-editor__batch-toolbar")).toBeNull();

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
    });
    expect(root.querySelector(".elements-editor__batch-toolbar")).toBeNull();
  });

  it("shows the batch toolbar with a count and the names, and no per-element fields, once several are selected", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "sky" }),
      element({ name: "cloud" }),
      element({ name: "moon" }),
    ]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: twoSelected(stage),
    });

    const toolbar = root.querySelector(".elements-editor__batch-toolbar");
    expect(toolbar?.textContent).toContain("2 selected");
    expect(toolbar?.textContent).toContain("sky");
    expect(toolbar?.textContent).toContain("moon");
    expect(toolbar?.textContent).not.toContain("cloud");
    expect(root.querySelector("h2")?.textContent).toBe("2 elements selected");
    expect(root.querySelector('[data-field="startX"]')).toBeNull();
  });

  it("Clear selection empties the selection and tells the caller", () => {
    const root = document.createElement("div");
    const stage = stageWith([element(), element()]);
    const selectedElements = pick(stage, 0, 1);
    const onSelectionChange = vi.fn();

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements,
      onSelectionChange,
    });
    click(root, '[data-action="clear-selection"]');

    expect(selectedElements.size).toBe(0);
    expect(onSelectionChange).toHaveBeenCalled();
    expect(root.querySelector(".elements-editor__batch-toolbar")).toBeNull();
  });

  it("Apply offset is disabled until a non-zero delta is entered, then moves every selected element", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "a", startX: 10, startY: 10 }),
      element({ name: "b", startX: 50, startY: 50 }),
      element({ name: "c", startX: 90, startY: 90 }),
    ]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: twoSelected(stage),
    });

    const applyOffset = root.querySelector<HTMLButtonElement>(
      '[data-action="apply-offset"]',
    );
    expect(applyOffset?.hasAttribute("disabled")).toBe(true);

    typeInto(root, "batch-delta-x", "5");

    expect(applyOffset?.hasAttribute("disabled")).toBe(false);
    applyOffset?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(stage.elements?.[0].startX).toBe(15);
    expect(stage.elements?.[2].startX).toBe(95);
    // Untouched: not part of the selection.
    expect(stage.elements?.[1].startX).toBe(50);
  });

  it("applying a batch offset calls onChange", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ startX: 0 }), element({ startX: 0 })]);
    const onChange = vi.fn();

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0, 1),
      onChange,
    });
    typeInto(root, "batch-delta-x", "1");
    click(root, '[data-action="apply-offset"]');

    expect(onChange).toHaveBeenCalled();
  });

  it("Apply sprite is disabled until a sprite is chosen, then reassigns every selected element", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "a", sprite: { group: -1, image: -1 } }),
      element({ name: "b", sprite: { group: -1, image: -1 } }),
    ]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0, 1),
    });

    const applySprite = root.querySelector<HTMLButtonElement>(
      '[data-action="apply-sprite"]',
    );
    expect(applySprite?.hasAttribute("disabled")).toBe(true);

    typeInto(root, "batch-sprite", "0,0", "change");

    expect(applySprite?.hasAttribute("disabled")).toBe(false);
    applySprite?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(stage.elements?.[0].sprite).toEqual({ group: 0, image: 0 });
    expect(stage.elements?.[1].sprite).toEqual({ group: 0, image: 0 });
  });

  it("applying a batch change with nothing selected is impossible from the UI (no toolbar, nothing to apply)", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ startX: 0 })]);

    renderElementsEditor(root, stage, oneSpriteGroup, {});

    expect(root.querySelector('[data-action="apply-offset"]')).toBeNull();
    expect(root.querySelector('[data-action="apply-sprite"]')).toBeNull();
    expect(stage.elements?.[0].startX).toBe(0);
  });

  it("removing a selected element drops it from the selection without corrupting the rest", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "a" }),
      element({ name: "b" }),
      element({ name: "c" }),
    ]);
    const selectedElements = pick(stage, 0, 1, 2);

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements,
    });
    handle?.triggerDeleteSelection();

    expect(stage.elements).toHaveLength(0);
    expect(selectedElements.size).toBe(0);
  });

  it("a selection made before adding a new element is replaced by the new element, so a batch never reaches it by surprise", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "a", startX: 0 }),
      element({ name: "b", startX: 0 }),
    ]);
    const selectedElements = pick(stage, 0, 1);

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements,
    });
    handle?.triggerAddElement();

    expect([...selectedElements]).toEqual([stage.elements?.[2]]);
    expect(root.querySelector('[data-action="apply-offset"]')).toBeNull();
  });
});

describe("renderElementsEditor — batch delete selected (item 009)", () => {
  it("shows a Delete N selected button, labeled with the current count, once several are selected", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "a" }),
      element({ name: "b" }),
      element({ name: "c" }),
    ]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0, 1),
    });

    const deleteButton = root.querySelector<HTMLButtonElement>(
      '[data-action="delete-selection"]',
    );
    expect(deleteButton).not.toBeNull();
    expect(deleteButton?.textContent).toContain("2");
  });

  it("clicking Delete selected removes every selected element and hides the toolbar", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "a" }),
      element({ name: "b" }),
      element({ name: "c" }),
    ]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: twoSelected(stage),
    });
    click(root, '[data-action="delete-selection"]');

    expect(stage.elements).toHaveLength(1);
    expect(stage.elements?.[0].name).toBe("b");
    expect(root.querySelector(".elements-editor__batch-toolbar")).toBeNull();
  });

  it("does not require any confirm step — deletion is immediate", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "a" }), element({ name: "b" })]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0, 1),
    });
    click(root, '[data-action="delete-selection"]');

    expect(
      root.querySelector('[data-action="confirm-delete-selection"]'),
    ).toBeNull();
    expect(stage.elements).toHaveLength(0);
  });

  it("shows a status message naming how many elements were deleted, mentioning Undo", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "a" }), element({ name: "b" })]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0, 1),
    });
    click(root, '[data-action="delete-selection"]');

    const status = root.querySelector(".elements-editor__deletion-status");
    expect(status?.textContent).toContain("2");
    expect(status?.textContent).toMatch(/undo/i);
  });

  it("pushes a single undo/redo Command that restores every removed element together, in original order, on undo", () => {
    const root = document.createElement("div");
    const el0 = element({ name: "a" });
    const el1 = element({ name: "b" });
    const el2 = element({ name: "c" });
    const stage = stageWith([el0, el1, el2]);
    let pushed: { do(): void; undo(): void } | undefined;

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: twoSelected(stage),
      onChange: (command) => {
        pushed = command;
      },
    });
    click(root, '[data-action="delete-selection"]');

    expect(stage.elements).toEqual([el1]);

    pushed?.undo();
    expect(stage.elements).toEqual([el0, el1, el2]);

    pushed?.do();
    expect(stage.elements).toEqual([el1]);
  });

  it("clicking Delete selected calls onChange", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "a" }), element({ name: "b" })]);
    const onChange = vi.fn();

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0, 1),
      onChange,
    });
    click(root, '[data-action="delete-selection"]');

    expect(onChange).toHaveBeenCalled();
  });

  it("tells the caller the selection changed, so the list can follow", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "a" }), element({ name: "b" })]);
    const onSelectionChange = vi.fn();

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      onSelectionChange,
    });
    handle?.triggerDeleteSelection();

    expect(onSelectionChange).toHaveBeenCalled();
  });
});

describe("renderElementsEditor — deleting an element a BG controller names", () => {
  function stageWithController(): StageData {
    const stage = stageWith([
      element({ name: "a", id: 12 }),
      element({ name: "b", id: 30 }),
    ]);
    stage.bgCtrlDefs = [
      {
        name: "1",
        ctrlIds: [12],
        loopTime: 0,
        controllers: [{ type: "visible", ctrlIds: [12, 30], time: 0 }],
      },
    ];
    return stage;
  }

  it("says how many controller entries still name the removed id, and leaves them as they are", () => {
    const root = document.createElement("div");
    const stage = stageWithController();

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
    });
    handle?.triggerDeleteSelection();

    const status = root.querySelector(
      ".elements-editor__deletion-status",
    )?.textContent;
    expect(status).toContain("2 BG controller entries");
    expect(status).toContain("id 12");
    // The consequence in the game: an element given this id later is acted on again.
    expect(status).toContain("a BG element added later with this id");
    expect(stage.bgCtrlDefs?.[0]?.ctrlIds).toEqual([12]);
    expect(stage.bgCtrlDefs?.[0]?.controllers?.[0]?.ctrlIds).toEqual([12, 30]);
  });

  it("says nothing about controllers when the removed element is not named by any", () => {
    const root = document.createElement("div");
    const stage = stageWithController();
    (stage.elements as BGElement[])[0] = element({ name: "free", id: 77 });

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
    });
    handle?.triggerDeleteSelection();

    expect(
      root.querySelector(".elements-editor__deletion-status")?.textContent,
    ).not.toMatch(/controller/i);
  });
});

describe("renderElementsEditor — trigger handle for the keyboard shortcut dispatcher (item 009)", () => {
  it("returns a handle whose triggerAddElement() adds an element", () => {
    const root = document.createElement("div");
    const stage = stageWith([]);

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {});
    handle?.triggerAddElement();

    expect(stage.elements).toHaveLength(1);
  });

  it("returns a handle whose triggerDeleteSelection() does the exact same thing as clicking Delete selected", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "a" }), element({ name: "b" })]);

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
    });
    handle?.triggerDeleteSelection();

    expect(stage.elements).toHaveLength(1);
    expect(stage.elements?.[0].name).toBe("b");
  });

  it("triggerDeleteSelection() is a no-op when nothing is selected", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "a" })]);

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {});
    expect(() => handle?.triggerDeleteSelection()).not.toThrow();

    expect(stage.elements).toHaveLength(1);
  });

  it("returns undefined when no stage is loaded, so a caller can safely no-op via optional chaining", () => {
    const root = document.createElement("div");

    const handle = renderElementsEditor(root, null, null, {});

    expect(handle).toBeUndefined();
  });
});

type TestCommand = { do(): void; undo(): void; coalesceKey?: string };

describe("renderElementsEditor — undo/redo commands (item 008)", () => {
  it("passes a Command whose undo() reverts a plain field edit and whose do() re-applies it", () => {
    const root = document.createElement("div");
    const el = element({ startX: 0 });
    const stage = stageWith([el]);
    let pushed: TestCommand | undefined;

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      onChange: (command) => {
        pushed = command;
      },
    });
    typeInto(root, "startX", "50", "blur");

    expect(el.startX).toBe(50);
    pushed?.undo();
    expect(el.startX).toBe(0);
    pushed?.do();
    expect(el.startX).toBe(50);
  });

  it("does not push a command when a field is blurred with its existing value unchanged", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ startX: 0 })]);
    const onChange = vi.fn();

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      onChange,
    });
    typeInto(root, "startX", "0", "blur");

    expect(onChange).not.toHaveBeenCalled();
  });

  it("gives the same field on two different elements distinct coalesce keys, so rapid edits never merge across elements", () => {
    const stage = stageWith([element({ name: "a" }), element({ name: "b" })]);
    const commands: TestCommand[] = [];

    for (const index of [0, 1]) {
      const root = document.createElement("div");
      renderElementsEditor(root, stage, oneSpriteGroup, {
        selectedElements: pick(stage, index),
        onChange: (command) => commands.push(command),
      });
      typeInto(root, "startX", String(10 * (index + 1)), "blur");
    }

    expect(commands).toHaveLength(2);
    expect(commands[0]?.coalesceKey).toBeDefined();
    expect(commands[0]?.coalesceKey).not.toBe(commands[1]?.coalesceKey);
  });

  it("passes a Command for adding an element whose undo() removes it and whose do() re-adds it", () => {
    const root = document.createElement("div");
    const stage = stageWith([]);
    let pushed: TestCommand | undefined;

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {
      onChange: (command) => {
        pushed = command;
      },
    });
    handle?.triggerAddElement();

    expect(stage.elements).toHaveLength(1);
    pushed?.undo();
    expect(stage.elements).toHaveLength(0);
    pushed?.do();
    expect(stage.elements).toHaveLength(1);
  });

  it("undoing an add brings back the selection there was before it", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "a" }), element({ name: "b" })]);
    const selectedElements = pick(stage, 0, 1);
    let pushed: TestCommand | undefined;

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements,
      onChange: (command) => {
        pushed = command;
      },
    });
    handle?.triggerAddElement();
    pushed?.undo();

    expect([...selectedElements]).toEqual(stage.elements);
  });

  it("passes a Command for removing an element whose undo() restores it at its original position", () => {
    const root = document.createElement("div");
    const first = element({ name: "a" });
    const second = element({ name: "b" });
    const stage = stageWith([first, second]);
    let pushed: TestCommand | undefined;

    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      onChange: (command) => {
        pushed = command;
      },
    });
    handle?.triggerDeleteSelection();

    expect(stage.elements).toHaveLength(1);
    expect(stage.elements?.[0].name).toBe("b");

    pushed?.undo();
    expect(stage.elements).toHaveLength(2);
    expect(stage.elements?.[0].name).toBe("a");
    expect(stage.elements?.[1].name).toBe("b");

    pushed?.do();
    expect(stage.elements).toHaveLength(1);
    expect(stage.elements?.[0].name).toBe("b");
  });

  it("passes a Command for a type switch whose undo() restores the previous type", () => {
    const root = document.createElement("div");
    const el = element({ type: "normal" });
    const stage = stageWith([el]);
    let pushed: TestCommand | undefined;

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      onChange: (command) => {
        pushed = command;
      },
    });
    typeInto(root, "type", "anim", "change");

    expect(el.type).toBe("anim");
    pushed?.undo();
    expect(el.type).toBe("normal");
    pushed?.do();
    expect(el.type).toBe("anim");
  });

  it("passes a Command for a sprite reference change whose undo() restores the previous reference", () => {
    const root = document.createElement("div");
    const el = element({ sprite: { group: -1, image: -1 } });
    const stage = stageWith([el]);
    let pushed: TestCommand | undefined;

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      onChange: (command) => {
        pushed = command;
      },
    });
    typeInto(root, "sprite", "0,0", "change");

    expect(el.sprite).toEqual({ group: 0, image: 0 });
    pushed?.undo();
    expect(el.sprite).toEqual({ group: -1, image: -1 });
    pushed?.do();
    expect(el.sprite).toEqual({ group: 0, image: 0 });
  });

  it("a batch offset apply pushes exactly one Command that reverts every affected element at once", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "a", startX: 10, startY: 10 }),
      element({ name: "b", startX: 50, startY: 50 }),
      element({ name: "c", startX: 90, startY: 90 }),
    ]);
    const commands: TestCommand[] = [];

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: twoSelected(stage),
      onChange: (command) => commands.push(command),
    });
    typeInto(root, "batch-delta-x", "5");
    click(root, '[data-action="apply-offset"]');

    expect(commands).toHaveLength(1);
    expect(stage.elements?.[0].startX).toBe(15);
    expect(stage.elements?.[2].startX).toBe(95);

    commands[0]?.undo();
    expect(stage.elements?.[0].startX).toBe(10);
    expect(stage.elements?.[2].startX).toBe(90);
    // Untouched throughout: not part of the selection.
    expect(stage.elements?.[1].startX).toBe(50);

    commands[0]?.do();
    expect(stage.elements?.[0].startX).toBe(15);
    expect(stage.elements?.[2].startX).toBe(95);
  });

  it("calling a batch offset Command's do() a second time in a row does not double-apply the offset (regression: CommandStack.push already calls do() once itself)", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "a", startX: 0 }),
      element({ name: "b", startX: 0 }),
    ]);
    const commands: TestCommand[] = [];

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0, 1),
      onChange: (command) => commands.push(command),
    });
    typeInto(root, "batch-delta-x", "10");
    click(root, '[data-action="apply-offset"]');

    // The click above already applied the offset once; a real
    // `CommandStack.push` would immediately call `do()` on top of that.
    // The result must stay at the single-application value, not double it.
    commands[0]?.do();
    expect(stage.elements?.[0].startX).toBe(10);
  });

  it("pushing a batch offset Command through the real shared CommandStack leaves the offset applied exactly once", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "a", startX: 0 }),
      element({ name: "b", startX: 0 }),
    ]);
    const stack = new CommandStack();

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0, 1),
      onChange: (command) => stack.push(command),
    });
    typeInto(root, "batch-delta-x", "10");
    click(root, '[data-action="apply-offset"]');

    expect(stage.elements?.[0].startX).toBe(10);
    stack.undo();
    expect(stage.elements?.[0].startX).toBe(0);
  });

  it("a batch sprite reassignment pushes one Command that restores each element's own previous sprite, not a shared one", () => {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "a", sprite: { group: -1, image: -1 } }),
      element({ name: "b", sprite: { group: 9, image: 9 } }),
    ]);
    const commands: TestCommand[] = [];

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0, 1),
      onChange: (command) => commands.push(command),
    });
    typeInto(root, "batch-sprite", "0,0", "change");
    click(root, '[data-action="apply-sprite"]');

    expect(commands).toHaveLength(1);
    expect(stage.elements?.[0].sprite).toEqual({ group: 0, image: 0 });
    expect(stage.elements?.[1].sprite).toEqual({ group: 0, image: 0 });

    commands[0]?.undo();
    // Each element's own distinct prior sprite is restored, not a single shared value.
    expect(stage.elements?.[0].sprite).toEqual({ group: -1, image: -1 });
    expect(stage.elements?.[1].sprite).toEqual({ group: 9, image: 9 });
  });
});

describe("renderElementsEditor — localized rendering (backlog item 010)", () => {
  it("renders the heading and the selected element's field labels in French", async () => {
    const i18n = await initAppI18n();
    await i18n.changeLanguage("fr");
    const root = document.createElement("div");
    const onlyElement = element({ name: "sky" });
    const stage = stageWith([onlyElement]);

    renderElementsEditor(root, stage, [], { selectedElements: pick(stage, 0) });

    expect(root.querySelector("h2")?.textContent).toBe("Élément");
    expect(root.querySelector('[data-field="name"]')).not.toBeNull();

    await i18n.changeLanguage("en");
  });
});

describe("renderElementsEditor — the element's id and its controllers (backlog item 014)", () => {
  it("edits the id BG controllers name the element by, one undoable step", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "sky" })]);
    const history = new CommandStack();
    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      onChange: (command) => history.push(command),
    });
    const input = root.querySelector<HTMLInputElement>('[data-field="id"]');
    expect(input?.value).toBe("0");

    typeInto(root, "id", "7", "blur");

    expect(stage.elements?.[0]?.id).toBe(7);
    history.undo();
    expect(stage.elements?.[0]?.id ?? 0).toBe(0);
    expect(input?.value).toBe("0");
  });

  it("lists the controllers that act on the element and opens one on a click", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "sky" })]);
    const opened: unknown[] = [];
    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      controllersOf: () => [
        { place: { group: 1, controller: 2 }, label: "posadd · time 5" },
        { place: { group: 0, controller: 0 }, label: "visible" },
      ],
      onOpenController: (place) => opened.push(place),
    });

    const buttons = [
      ...root.querySelectorAll<HTMLElement>("[data-open-controller]"),
    ];
    expect(buttons.map((button) => button.textContent)).toEqual([
      "posadd · time 5",
      "visible",
    ]);
    buttons[0]?.click();

    expect(opened).toEqual([{ group: 1, controller: 2 }]);
  });

  it("shows no list when no controller acts on the element", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "sky" })]);

    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      controllersOf: () => [],
      onOpenController: () => {},
    });

    expect(root.querySelector(".elements-editor__controllers")).toBeNull();
  });
});

describe("renderElementsEditor — the movement of an element (backlog item 026)", () => {
  function mountMotion(overrides: Partial<BGElement> = {}) {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "sky", ...overrides })]);
    const history = new CommandStack();
    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      onChange: (command) => history.push(command),
    });
    const pair = (field: string) =>
      root.querySelector(`[data-field="${field}"]`) as HTMLElement;
    openSection(root, "motion");
    const change = (field: string, first: string, second: string) =>
      pair(field).dispatchEvent(
        new CustomEvent("wuik-change", {
          detail: { first, second },
          bubbles: true,
        }),
      );
    return { root, stage, history, pair, change };
  }

  it("has a Motion section, folded, holding the velocity and one sine per axis", () => {
    const closed = document.createElement("div");
    const closedStage = stageWith([element({ name: "sky" })]);
    renderElementsEditor(closed, closedStage, oneSpriteGroup, {
      selectedElements: pick(closedStage, 0),
    });
    expect(
      closed.querySelector<HTMLDetailsElement>('[data-section="motion"]')?.open,
    ).toBe(false);
    // Built when the section is first opened, not before.
    expect(closed.querySelector('[data-field="velocity"]')).toBeNull();

    const { pair } = mountMotion();
    expect(pair("velocity").getAttribute("label")).toBe("Velocity per tick");
    expect(pair("sin.x")).not.toBeNull();
    expect(pair("sin.y")).not.toBeNull();
  });

  it("edits the velocity as one undo step", () => {
    const { stage, history, change } = mountMotion({
      velocityX: 1,
      velocityY: 0,
    });

    change("velocity", "2.5", "-1");

    expect(stage.elements?.[0]).toMatchObject({
      velocityX: 2.5,
      velocityY: -1,
    });
    history.undo();
    expect(stage.elements?.[0]).toMatchObject({ velocityX: 1, velocityY: 0 });
  });

  it("edits a sine's radius and ticks, and its phase, and takes the sine away when all three are zero", () => {
    const { root, stage, history, change } = mountMotion();

    change("sin.x", "12", "120");
    expect(stage.elements?.[0]?.sinX).toEqual({
      radius: 12,
      loopTime: 120,
      phase: 0,
    });
    const phase = root.querySelector(
      '[data-field="sin.x.phase"]',
    ) as HTMLElement;
    commitKitField(phase, "90");
    expect(stage.elements?.[0]?.sinX).toEqual({
      radius: 12,
      loopTime: 120,
      phase: 90,
    });
    commitKitField(phase, "0");
    change("sin.x", "0", "0");
    expect(stage.elements?.[0]?.sinX).toBeNull();

    // Edits of one field in quick succession are one history step.
    history.undo();
    expect(stage.elements?.[0]?.sinX).toBeNull();
  });

  it("says a value that is not a number and changes nothing", () => {
    const { stage, history, pair, change } = mountMotion();

    change("velocity", "abc", "1");

    expect(pair("velocity").getAttribute("error")).toMatch(/number/i);
    expect(stage.elements?.[0]?.velocityX ?? 0).toBe(0);
    expect(history.canUndo).toBe(false);
  });
});

describe("renderElementsEditor — what a structural rebuild keeps (found making a stage by hand)", () => {
  it("keeps the thumbnail sprite field and the frame of the animation after the editor builds itself again (a type switch)", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "sky", type: "normal" })]);
    const picker = { open: vi.fn(), drawThumbnail: vi.fn() };
    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      spritePicker: picker,
      animationFrame: 2,
      onChange: (command) => command.do(),
    });
    expect(root.querySelector('[data-action="choose-sprite"]')).not.toBeNull();

    typeInto(root, "type", "parallax", "change");

    // Still the thumbnail and the picker, not the plain list of numbers.
    expect(root.querySelector('[data-action="choose-sprite"]')).not.toBeNull();
    expect(root.querySelector('select[data-field="sprite"]')).toBeNull();
  });
});

describe("renderElementsEditor — a layer is seen as soon as its sprite is chosen (found making a stage by hand)", () => {
  function mountChoosing(start: { startX: number; startY: number }) {
    const root = document.createElement("div");
    const stage = stageWith([
      element({
        name: "wall",
        type: "normal",
        sprite: { group: -1, image: -1 },
        ...start,
      }),
    ]);
    let onPick: (choice: { group: number; image: number } | null) => void =
      () => {};
    const picker = {
      open: vi.fn((request: { onPick: typeof onPick }) => {
        onPick = request.onPick;
      }),
      drawThumbnail: vi.fn(),
    };
    const history = new CommandStack();
    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      spritePicker: picker,
      onChange: (command) => history.push(command),
    });
    (
      root.querySelector('[data-action="choose-sprite"]') as HTMLElement
    ).click();
    return {
      root,
      stage,
      history,
      choose: (g: number, i: number) => onPick({ group: g, image: i }),
    };
  }

  it("places a layer whose start was never touched: centred across, its lower edge at the bottom of the view, and says so", () => {
    const { root, stage, choose } = mountChoosing({ startX: 0, startY: 0 });

    choose(0, 0);

    // 57 x 103 with its axis at the sprite's own axis; view 320 x 240.
    const sprite = oneSpriteGroup[0]?.sprites[0];
    const el = stage.elements?.[0];
    expect(el?.startX).toBe(Math.round((sprite?.axisX ?? 0) - 57 / 2));
    expect(el?.startY).toBe(240 - 103 + (sprite?.axisY ?? 0));
    expect(root.querySelector(".sprite-field__placed")?.textContent).toContain(
      `${el?.startX}, ${el?.startY}`,
    );
  });

  it("is one undo step with the sprite's choice", () => {
    const { stage, history, choose } = mountChoosing({ startX: 0, startY: 0 });

    choose(0, 0);
    history.undo();

    const el = stage.elements?.[0];
    expect([el?.startX, el?.startY]).toEqual([0, 0]);
    expect(el?.sprite).toEqual({ group: -1, image: -1 });
    expect(history.canUndo).toBe(false);
  });

  it("never moves a start the user gave", () => {
    const { stage, choose } = mountChoosing({ startX: 5, startY: 0 });

    choose(0, 0);

    expect([stage.elements?.[0]?.startX, stage.elements?.[0]?.startY]).toEqual([
      5, 0,
    ]);
  });
});

describe("renderElementsEditor — a start moved elsewhere is shown without building the editor again (the editor was felt slow)", () => {
  it("shows the new start in the same fields and the summary, and keeps the fields it had", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "sky", type: "normal" })]);
    const handle = renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
    });
    const startX = root.querySelector('[data-field="startX"]');
    const rebuilt = vi.spyOn(root, "replaceChildren");

    const sky = stage.elements?.[0];
    if (sky === undefined) throw new Error("no element");
    sky.startX = 12;
    sky.startY = -7;
    handle?.refreshPosition();

    expect(root.querySelector('[data-field="startX"]')).toBe(startX);
    expect((startX as HTMLInputElement).value).toBe("12");
    expect(
      (root.querySelector('[data-field="startY"]') as HTMLInputElement).value,
    ).toBe("-7");
    expect(
      root.querySelector(".elements-editor__summary")?.textContent,
    ).toContain("(12, -7)");
    expect(rebuilt).not.toHaveBeenCalled();
  });
});

describe("renderElementsEditor — the link and the mask window of a layer (backlog item 029)", () => {
  function mountLayer(overrides: Partial<BGElement> = {}) {
    const root = document.createElement("div");
    const stage = stageWith([
      element({ name: "sky" }),
      element({ name: "cloud", ...overrides }),
    ]);
    const history = new CommandStack();
    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 1),
      onChange: (command) => history.push(command),
    });
    openSection(root, "drawing");
    const field = (name: string) =>
      root.querySelector(`[data-field="${name}"]`) as HTMLElement;
    const layer = () => (stage.elements ?? [])[1] as BGElement;
    return { root, stage, history, field, layer };
  }

  const tick = (box: HTMLElement, checked: boolean) =>
    box.dispatchEvent(
      new CustomEvent("wuik-change", { detail: { checked }, bubbles: true }),
    );
  const change = (box: HTMLElement, first: string, second: string) =>
    box.dispatchEvent(
      new CustomEvent("wuik-change", {
        detail: { first, second },
        bubbles: true,
      }),
    );

  it("puts the link in the Position section, unticked for a layer that writes no positionlink", () => {
    const { root, field } = mountLayer();

    const position = root.querySelector('[data-section="position"]');
    expect(position?.contains(field("positionLink"))).toBe(true);
    expect(field("positionLink").hasAttribute("checked")).toBe(false);
    expect(field("positionLink").getAttribute("label")).toBe(
      "Follows the layer before it",
    );
  });

  it("shows a link the stage writes ticked", () => {
    const { field } = mountLayer({ positionLink: true });

    expect(field("positionLink").hasAttribute("checked")).toBe(true);
  });

  it("ticks and unticks the link, one undo step each, and undo and redo put the box back", () => {
    const { history, field, layer } = mountLayer();

    tick(field("positionLink"), true);
    expect(layer().positionLink).toBe(true);
    tick(field("positionLink"), false);
    expect(layer().positionLink).toBe(false);

    history.undo();
    expect(layer().positionLink).toBe(true);
    expect(field("positionLink").hasAttribute("checked")).toBe(true);
    history.undo();
    expect(layer().positionLink).toBe(false);
    expect(field("positionLink").hasAttribute("checked")).toBe(false);
    history.redo();
    expect(layer().positionLink).toBe(true);
  });

  it("says in plain words what following the layer before does", () => {
    const { root } = mountLayer();

    const help = root.querySelector('[data-section="position"] wuik-help-hint');
    expect(help?.textContent).toMatch(/start/i);
    expect(help?.textContent).toMatch(/scrolls/i);
  });

  it("offers no window to a layer that writes no maskwindow, and fields once it is ticked", () => {
    const { field, layer } = mountLayer();

    expect(field("maskWindowOn").hasAttribute("checked")).toBe(false);
    expect(field("maskWindow.topLeft").hidden).toBe(true);

    tick(field("maskWindowOn"), true);

    expect(layer().maskWindow).toEqual([-160, 0, 160, 240]);
    expect(field("maskWindow.topLeft").hidden).toBe(false);
    expect(field("maskWindow.topLeft").getAttribute("first")).toBe("-160");
    expect(field("maskWindow.bottomRight").getAttribute("second")).toBe("240");
  });

  it("shows the window a layer writes, its two corners", () => {
    const { field } = mountLayer({ maskWindow: [-100, 10, 100, 200] });

    expect(field("maskWindowOn").hasAttribute("checked")).toBe(true);
    expect(field("maskWindow.topLeft").getAttribute("first")).toBe("-100");
    expect(field("maskWindow.topLeft").getAttribute("second")).toBe("10");
    expect(field("maskWindow.bottomRight").getAttribute("first")).toBe("100");
    expect(field("maskWindow.bottomRight").getAttribute("second")).toBe("200");
  });

  it("edits a corner as one undo step, and undo puts the old corner back", () => {
    const { history, field, layer } = mountLayer({
      maskWindow: [-100, 10, 100, 200],
    });

    change(field("maskWindow.topLeft"), "-50", "20");

    expect(layer().maskWindow).toEqual([-50, 20, 100, 200]);
    history.undo();
    expect(layer().maskWindow).toEqual([-100, 10, 100, 200]);
    expect(field("maskWindow.topLeft").getAttribute("first")).toBe("-100");
    history.redo();
    expect(layer().maskWindow).toEqual([-50, 20, 100, 200]);
  });

  it("takes the window away with its box, in one undo step that brings the same window back", () => {
    const { history, field, layer } = mountLayer({
      maskWindow: [-100, 10, 100, 200],
    });

    tick(field("maskWindowOn"), false);

    expect(layer().maskWindow).toBeNull();
    expect(field("maskWindow.topLeft").hidden).toBe(true);
    history.undo();
    expect(layer().maskWindow).toEqual([-100, 10, 100, 200]);
    expect(field("maskWindowOn").hasAttribute("checked")).toBe(true);
    expect(field("maskWindow.topLeft").hidden).toBe(false);
  });

  it("says a corner that is not a number and changes nothing", () => {
    const { history, field, layer } = mountLayer({
      maskWindow: [-100, 10, 100, 200],
    });

    change(field("maskWindow.topLeft"), "abc", "20");

    expect(field("maskWindow.topLeft").getAttribute("error")).toMatch(
      /number/i,
    );
    expect(layer().maskWindow).toEqual([-100, 10, 100, 200]);
    expect(history.canUndo).toBe(false);
  });

  it("starts a window the size of the stage's own view", () => {
    const root = document.createElement("div");
    const stage = stageWith([element({ name: "sky" })]);
    stage.bgDef.localCoordWidth = 640;
    stage.bgDef.localCoordHeight = 480;
    renderElementsEditor(root, stage, oneSpriteGroup, {
      selectedElements: pick(stage, 0),
      onChange: () => {},
    });
    openSection(root, "drawing");

    tick(
      root.querySelector('[data-field="maskWindowOn"]') as HTMLElement,
      true,
    );

    expect(stage.elements?.[0]?.maskWindow).toEqual([-320, 0, 320, 480]);
  });

  it("renders the labels and help in French", async () => {
    const i18n = await initAppI18n();
    await i18n.changeLanguage("fr");
    const { root, field } = mountLayer({ maskWindow: [-100, 10, 100, 200] });

    expect(field("positionLink").getAttribute("label")).toBe(
      "Suit la couche d'avant",
    );
    expect(field("maskWindowOn").getAttribute("label")).toBe(
      "Découper la couche dans une fenêtre",
    );
    expect(field("maskWindow.topLeft").getAttribute("label")).toBe(
      "Coin haut gauche (x, y)",
    );
    expect(
      root.querySelector('[data-section="position"] wuik-help-hint')
        ?.textContent,
    ).toMatch(/départ/);

    await i18n.changeLanguage("en");
  });
});
