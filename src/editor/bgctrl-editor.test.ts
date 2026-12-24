import "@openkakutou/web-ui-kit";
import { CommandStack } from "@openkakutou/web-ui-kit";
import { describe, expect, it } from "vitest";
import type { BGCtrlDef, BGElement, StageData } from "../wasm/types.ts";
import { renderBgCtrlEditor } from "./bgctrl-editor.ts";

function element(id: number | undefined, name: string): BGElement {
  return { name, id } as BGElement;
}

function stageWith(
  defs: BGCtrlDef[] | null,
  elements: BGElement[] = [],
): StageData {
  return { elements, bgCtrlDefs: defs } as unknown as StageData;
}

function twoGroups(): BGCtrlDef[] {
  return [
    {
      name: "wind",
      ctrlIds: [3],
      loopTime: 100,
      controllers: [
        {
          type: "posadd",
          ctrlIds: null,
          time: 5,
          params: [{ key: "x", value: "1" }],
        },
        { type: "visible", ctrlIds: [7], time: 0, params: null },
      ],
    },
    { name: "", ctrlIds: null, loopTime: 0, controllers: null },
  ];
}

function mount(stage: StageData) {
  const root = document.createElement("div");
  document.body.appendChild(root);
  const history = new CommandStack();
  const targets: number[][] = [];
  const handle = renderBgCtrlEditor(root, root, stage, {
    onChange: (command) => history.push(command),
    onTargetsChange: (indices) => targets.push(indices),
  });
  return { root, history, targets, handle };
}

function rowTexts(root: HTMLElement): string[] {
  return [...root.querySelectorAll("wuik-list-row")].map(
    (row) => row.textContent ?? "",
  );
}

function click(root: HTMLElement, action: string): void {
  root.querySelector<HTMLElement>(`[data-action="${action}"]`)?.click();
}

function selectRow(
  root: HTMLElement,
  group: number,
  controller?: number,
): void {
  const selector =
    controller === undefined
      ? `wuik-list-row[data-bgctrl-group="${group}"]:not([data-bgctrl-controller])`
      : `wuik-list-row[data-bgctrl-group="${group}"][data-bgctrl-controller="${controller}"]`;
  root.querySelector<HTMLElement>(selector)?.click();
}

function field(root: HTMLElement, id: string): HTMLInputElement {
  const input = root.querySelector<HTMLInputElement>(`[data-field="${id}"]`);
  if (!input) throw new Error(`no field ${id}`);
  return input;
}

function blur(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("blur"));
}

describe("renderBgCtrlEditor — the list", () => {
  it("lists the groups and, under each, its controllers, each row saying what it does and on what", () => {
    const { root } = mount(
      stageWith(twoGroups(), [element(3, "wall"), element(7, "floor")]),
    );

    expect(rowTexts(root)).toEqual([
      "wind · loops every 100 · 2 controllers",
      "Move wall · at tick 5",
      "Hide floor · at tick 0",
      "Group 2 · 0 controllers",
    ]);
  });

  it("writes the whole sentence, with every name, in a row the kit cuts with an ellipsis and a tooltip", () => {
    const many = [
      ...Array.from({ length: 3 }, () => element(3, "wall")),
      element(3, "tree"),
      element(9, "sky"),
    ];
    const { root } = mount(stageWith(twoGroups(), many));

    const row = root.querySelector<HTMLElement>(
      'wuik-list-row[data-bgctrl-group="0"][data-bgctrl-controller="0"]',
    );
    expect(row?.textContent).toBe("Move wall ×3, tree · at tick 5");
    expect(row?.hasAttribute("truncate")).toBe(true);
    expect(row?.title).toBe("");
  });

  it("says so when there is no group yet", () => {
    const { root } = mount(stageWith(null));

    expect(
      root.querySelector<HTMLElement>(".bgctrl-editor__empty")?.hidden,
    ).toBe(false);
    expect(rowTexts(root)).toEqual([]);
  });

  it("selects a row by a click and shows its fields", () => {
    const { root } = mount(stageWith(twoGroups()));

    selectRow(root, 0, 0);

    expect(field(root, "bgctrl-type").value).toBe("posadd");
    expect(field(root, "bgctrl-time").value).toBe("5");
    expect(field(root, "bgctrl-param-x").value).toBe("1");
  });

  it("moves the selection with the arrow keys, Home and End, and makes one Tab stop", async () => {
    const { root } = mount(stageWith(twoGroups()));
    await Promise.resolve();
    selectRow(root, 0);
    const press = (key: string) => {
      const stop = [...root.querySelectorAll("wuik-list-row")]
        .map((row) => row.shadowRoot?.querySelector("button"))
        .find((button) => button?.tabIndex === 0);
      stop?.dispatchEvent(
        new KeyboardEvent("keydown", { key, bubbles: true, composed: true }),
      );
    };

    press("ArrowDown");
    expect(field(root, "bgctrl-type").value).toBe("posadd");
    press("End");
    expect(root.querySelector("wuik-list-row[selected]")?.textContent).toBe(
      "Group 2 · 0 controllers",
    );
    press("Home");
    press("ArrowDown");
    press("ArrowUp");

    expect(root.querySelector("wuik-list-row[selected]")?.textContent).toBe(
      "wind · loops every 100 · 2 controllers",
    );
    const stops = [...root.querySelectorAll("wuik-list-row")].filter(
      (row) => row.shadowRoot?.querySelector("button")?.tabIndex === 0,
    );
    expect(stops).toHaveLength(1);
  });
});

describe("renderBgCtrlEditor — add, duplicate, remove and move, each one undoable step", () => {
  it("adds a group after the selected one, and undo removes it", () => {
    const stage = stageWith(twoGroups());
    const { root, history } = mount(stage);
    selectRow(root, 0);

    click(root, "add-bgctrl-group");

    expect(stage.bgCtrlDefs).toHaveLength(3);
    expect(stage.bgCtrlDefs?.[1]?.controllers ?? []).toHaveLength(0);
    history.undo();
    expect(stage.bgCtrlDefs?.map((group) => group.name)).toEqual(["wind", ""]);
    expect(history.canUndo).toBe(false);
    history.redo();
    expect(stage.bgCtrlDefs).toHaveLength(3);
  });

  it("adds a group to a stage that has none", () => {
    const stage = stageWith(null);
    const { root, history } = mount(stage);

    click(root, "add-bgctrl-group");

    expect(stage.bgCtrlDefs).toHaveLength(1);
    history.undo();
    expect(stage.bgCtrlDefs ?? []).toHaveLength(0);
  });

  it("adds a controller to the selected group, and selects it", () => {
    const stage = stageWith(twoGroups());
    const { root, history } = mount(stage);
    selectRow(root, 1);

    click(root, "add-bgctrl");

    expect(stage.bgCtrlDefs?.[1]?.controllers).toEqual([
      { type: "visible", ctrlIds: null, time: 0, params: null },
    ]);
    expect(field(root, "bgctrl-type").value).toBe("visible");
    history.undo();
    expect((stage.bgCtrlDefs?.[1]?.controllers ?? []).length).toBe(0);
  });

  it("duplicates a controller right after itself, and a group with its controllers", () => {
    const stage = stageWith(twoGroups());
    const { root, history } = mount(stage);
    selectRow(root, 0, 0);
    click(root, "duplicate-bgctrl");
    expect(stage.bgCtrlDefs?.[0]?.controllers?.map((c) => c.type)).toEqual([
      "posadd",
      "posadd",
      "visible",
    ]);
    history.undo();
    expect(stage.bgCtrlDefs?.[0]?.controllers).toHaveLength(2);

    selectRow(root, 0);
    click(root, "duplicate-bgctrl");
    expect(stage.bgCtrlDefs?.map((group) => group.name)).toEqual([
      "wind",
      "wind",
      "",
    ]);
    expect(stage.bgCtrlDefs?.[1]?.controllers).toHaveLength(2);
  });

  it("removes the selected controller or group, and undo brings it back where it was", () => {
    const stage = stageWith(twoGroups());
    const { root, history } = mount(stage);
    selectRow(root, 0, 0);
    click(root, "remove-bgctrl");
    expect(stage.bgCtrlDefs?.[0]?.controllers?.map((c) => c.type)).toEqual([
      "visible",
    ]);
    history.undo();
    expect(stage.bgCtrlDefs?.[0]?.controllers?.map((c) => c.type)).toEqual([
      "posadd",
      "visible",
    ]);

    selectRow(root, 0);
    click(root, "remove-bgctrl");
    expect(stage.bgCtrlDefs?.map((group) => group.name)).toEqual([""]);
    history.undo();
    expect(stage.bgCtrlDefs?.map((group) => group.name)).toEqual(["wind", ""]);
    expect(stage.bgCtrlDefs?.[0]?.controllers).toHaveLength(2);
  });

  it("moves a controller within its group and a group among the groups", () => {
    const stage = stageWith(twoGroups());
    const { root, history } = mount(stage);
    selectRow(root, 0, 0);
    click(root, "move-bgctrl-down");
    expect(stage.bgCtrlDefs?.[0]?.controllers?.map((c) => c.type)).toEqual([
      "visible",
      "posadd",
    ]);
    history.undo();
    expect(stage.bgCtrlDefs?.[0]?.controllers?.map((c) => c.type)).toEqual([
      "posadd",
      "visible",
    ]);

    selectRow(root, 1);
    click(root, "move-bgctrl-up");
    expect(stage.bgCtrlDefs?.map((group) => group.name)).toEqual(["", "wind"]);
  });

  it("disables Move up on the first, Move down on the last, and the actions with nothing selected", () => {
    const { root } = mount(stageWith(twoGroups()));
    expect(
      root
        .querySelector('[data-action="remove-bgctrl"]')
        ?.hasAttribute("disabled"),
    ).toBe(true);
    expect(
      root
        .querySelector('[data-action="add-bgctrl"]')
        ?.hasAttribute("disabled"),
    ).toBe(true);

    selectRow(root, 0);
    expect(
      root
        .querySelector('[data-action="move-bgctrl-up"]')
        ?.hasAttribute("disabled"),
    ).toBe(true);
    expect(
      root
        .querySelector('[data-action="move-bgctrl-down"]')
        ?.hasAttribute("disabled"),
    ).toBe(false);
    selectRow(root, 1);
    expect(
      root
        .querySelector('[data-action="move-bgctrl-down"]')
        ?.hasAttribute("disabled"),
    ).toBe(true);
  });
});

describe("renderBgCtrlEditor — the fields", () => {
  it("edits a typed parameter, one undoable step, and takes the key away when emptied", () => {
    const stage = stageWith(twoGroups());
    const { root, history } = mount(stage);
    selectRow(root, 0, 0);

    blur(field(root, "bgctrl-param-x"), "2.5");
    expect(stage.bgCtrlDefs?.[0]?.controllers?.[0]?.params).toEqual([
      { key: "x", value: "2.5" },
    ]);
    history.undo();
    expect(stage.bgCtrlDefs?.[0]?.controllers?.[0]?.params).toEqual([
      { key: "x", value: "1" },
    ]);
    expect(field(root, "bgctrl-param-x").value).toBe("1");
    history.redo();
    expect(field(root, "bgctrl-param-x").value).toBe("2.5");

    blur(field(root, "bgctrl-param-x"), "");
    expect(stage.bgCtrlDefs?.[0]?.controllers?.[0]?.params ?? null).toBeNull();
  });

  it("shows an error beside the field and changes nothing for a value Ikemen GO would read as another", () => {
    const stage = stageWith(twoGroups());
    const { root, history } = mount(stage);
    selectRow(root, 0, 0);

    const input = field(root, "bgctrl-param-x");
    blur(input, "abc");

    const error = input.parentElement?.querySelector<HTMLElement>(
      ".bgctrl-editor__field-error",
    );
    expect(error?.hidden).toBe(false);
    expect(error?.textContent).toMatch(/number/i);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(stage.bgCtrlDefs?.[0]?.controllers?.[0]?.params).toEqual([
      { key: "x", value: "1" },
    ]);
    expect(history.canUndo).toBe(false);

    blur(input, "3");
    expect(error?.hidden).toBe(true);
    expect(history.canUndo).toBe(true);
  });

  it("checks a list against its count, with the count in the message", () => {
    const stage = stageWith([
      {
        name: "",
        ctrlIds: null,
        loopTime: 0,
        controllers: [{ type: "palfx", ctrlIds: null, time: 0, params: null }],
      },
    ]);
    const { root } = mount(stage);
    selectRow(root, 0, 0);

    const add = field(root, "bgctrl-param-add");
    blur(add, "1, 2, 3, 4");

    expect(
      add.parentElement?.querySelector(".bgctrl-editor__field-error")
        ?.textContent,
    ).toMatch(/at most 3/i);
  });

  it("edits time as one number or a list, and the row follows", () => {
    const stage = stageWith(twoGroups());
    const { root, history } = mount(stage);
    selectRow(root, 0, 0);

    blur(field(root, "bgctrl-time"), "9, 20, 100");

    expect(stage.bgCtrlDefs?.[0]?.controllers?.[0]?.time).toBe(0);
    expect(rowTexts(root)[1]).toBe("Move no element · ticks 9-20, every 100");
    history.undo();
    expect(stage.bgCtrlDefs?.[0]?.controllers?.[0]?.time).toBe(5);
    expect(field(root, "bgctrl-time").value).toBe("5");
  });

  it("changes the type, which shows that type's parameters", () => {
    const stage = stageWith(twoGroups());
    const { root, history } = mount(stage);
    selectRow(root, 0, 1);
    expect(
      root.querySelector('[data-field="bgctrl-param-value"]'),
    ).not.toBeNull();

    const type = field(root, "bgctrl-type");
    type.value = "remappal";
    type.dispatchEvent(new Event("change"));

    expect(stage.bgCtrlDefs?.[0]?.controllers?.[1]?.type).toBe("remappal");
    expect(
      root.querySelector('[data-field="bgctrl-param-source"]'),
    ).not.toBeNull();
    expect(root.querySelector('[data-field="bgctrl-param-value"]')).toBeNull();
    history.undo();
    expect(field(root, "bgctrl-type").value).toBe("visible");
  });

  it("keeps a type it does not know in the select, and its keys as raw text", () => {
    const stage = stageWith([
      {
        name: "",
        ctrlIds: null,
        loopTime: 0,
        controllers: [
          {
            type: "wobble",
            ctrlIds: null,
            time: 0,
            params: [{ key: "amount", value: "4" }],
          },
        ],
      },
    ]);
    const { root } = mount(stage);
    selectRow(root, 0, 0);

    expect(field(root, "bgctrl-type").value).toBe("wobble");
    expect(field(root, "bgctrl-param-amount").value).toBe("4");
  });

  it("edits a group's name and loop time, a written 0 apart from an empty one", () => {
    const stage = stageWith(twoGroups());
    const { root, history } = mount(stage);
    selectRow(root, 0);

    blur(field(root, "bgctrl-name"), "storm");
    blur(field(root, "bgctrl-looptime"), "0");

    expect(stage.bgCtrlDefs?.[0]).toMatchObject({
      name: "storm",
      loopTime: 0,
      zeroLoopTime: true,
    });
    expect(rowTexts(root)[0]).toBe("storm · never fires · 2 controllers");
    history.undo();
    expect(stage.bgCtrlDefs?.[0]).toMatchObject({ loopTime: 100 });
    const loop = field(root, "bgctrl-looptime");
    blur(loop, "-4");
    expect(
      loop.parentElement?.querySelector(".bgctrl-editor__field-error")
        ?.textContent,
    ).toMatch(/whole number/i);
  });

  it("sets position link and the controller id as the file's own params", () => {
    const stage = stageWith(twoGroups());
    const { root } = mount(stage);
    selectRow(root, 0, 0);

    const link = field(root, "bgctrl-positionlink");
    link.checked = true;
    link.dispatchEvent(new Event("change"));
    blur(field(root, "bgctrl-param-sctrlid"), "4");

    expect(stage.bgCtrlDefs?.[0]?.controllers?.[0]?.params).toEqual([
      { key: "x", value: "1" },
      { key: "positionlink", value: "1" },
      { key: "sctrlid", value: "4" },
    ]);
  });
});

describe("renderBgCtrlEditor — the elements a controller acts on", () => {
  const elements = [
    element(undefined, "sky"),
    element(3, "wall"),
    element(3, "wall2"),
    element(7, "floor"),
  ];

  it("offers each id by the names of its elements, and writes the ids ticked", () => {
    const stage = stageWith(twoGroups(), elements);
    const { root, history } = mount(stage);
    selectRow(root, 0, 0);

    const labels = [...root.querySelectorAll(".bgctrl-editor__target")].map(
      (row) => row.textContent,
    );
    expect(labels).toEqual([
      "sky (id 0)",
      "wall, wall2 (id 3)",
      "floor (id 7)",
    ]);

    const seven = root.querySelector<HTMLInputElement>(
      'input[data-ctrl-id="7"]',
    ) as HTMLInputElement;
    seven.checked = true;
    seven.dispatchEvent(new Event("change"));

    expect(stage.bgCtrlDefs?.[0]?.controllers?.[0]?.ctrlIds).toEqual([7]);
    history.undo();
    expect(stage.bgCtrlDefs?.[0]?.controllers?.[0]?.ctrlIds ?? null).toBeNull();
  });

  it("keeps an id no element has, named as such", () => {
    const stage = stageWith(twoGroups(), elements);
    stage.bgCtrlDefs = [
      { name: "", ctrlIds: [99], loopTime: 0, controllers: null },
    ];
    const { root } = mount(stage);
    selectRow(root, 0);

    const labels = [...root.querySelectorAll(".bgctrl-editor__target")].map(
      (row) => row.textContent,
    );
    expect(labels).toContain("no element (id 99)");
    expect(
      root.querySelector<HTMLInputElement>('input[data-ctrl-id="99"]')?.checked,
    ).toBe(true);
  });

  it("tells which elements the selection acts on, so the stage outlines them", () => {
    const stage = stageWith(twoGroups(), elements);
    const { root, targets } = mount(stage);

    selectRow(root, 0, 0); // own list empty: the group's [3]
    expect(targets.at(-1)).toEqual([1, 2]);
    selectRow(root, 0, 1); // own [7]
    expect(targets.at(-1)).toEqual([3]);
    selectRow(root, 1); // no list at all: every element
    expect(targets.at(-1)).toEqual([0, 1, 2, 3]);
  });

  it("follows a change of the ids ticked", () => {
    const stage = stageWith(twoGroups(), elements);
    const { root, targets } = mount(stage);
    selectRow(root, 0, 0);

    const seven = root.querySelector<HTMLInputElement>(
      'input[data-ctrl-id="7"]',
    ) as HTMLInputElement;
    seven.checked = true;
    seven.dispatchEvent(new Event("change"));

    expect(targets.at(-1)).toEqual([3]);
  });

  it("selects a controller on request (from an element's own list of them)", () => {
    const stage = stageWith(twoGroups(), elements);
    const { root, handle } = mount(stage);

    handle.select({ group: 0, controller: 1 });

    expect(field(root, "bgctrl-type").value).toBe("visible");
  });

  it("is built again from the stage on refresh, dropping a selection that is gone", () => {
    const stage = stageWith(twoGroups(), elements);
    const { root, handle } = mount(stage);
    selectRow(root, 0, 1);

    stage.bgCtrlDefs = [];
    handle.refresh();

    expect(rowTexts(root)).toEqual([]);
    expect(root.querySelector('[data-field="bgctrl-type"]')).toBeNull();
  });

  it("names the commonest elements that share an id and counts the others, the whole list being the title", () => {
    const many = Array.from({ length: 7 }, (_, index) =>
      element(2, `leaf${index}`),
    );
    const stage = stageWith(twoGroups(), many);
    const { root } = mount(stage);
    selectRow(root, 1);

    const labels = [...root.querySelectorAll(".bgctrl-editor__target")].map(
      (row) => row.textContent,
    );

    expect(labels).toContain("leaf0, leaf1 and 5 more (id 2)");
    const row = root
      .querySelector<HTMLElement>('input[data-ctrl-id="2"]')
      ?.closest("label");
    expect(row?.title).toBe("leaf0, leaf1, leaf2, leaf3, leaf4, leaf5, leaf6");
  });
});

describe("renderBgCtrlEditor — many groups: folded, and a filter", () => {
  function manyGroups(count: number): BGCtrlDef[] {
    return Array.from({ length: count }, (_, index) => ({
      name: `g${index}`,
      ctrlIds: [index + 1],
      loopTime: 0,
      controllers: [
        {
          type: index % 2 === 0 ? "visible" : "posadd",
          ctrlIds: null,
          time: index,
          params: null,
        },
      ],
    }));
  }
  const named = Array.from({ length: 12 }, (_, index) =>
    element(index + 1, `layer${index}`),
  );

  it("folds the groups when there are more than eight, and opens the one a selection is in", () => {
    const { root, handle } = mount(stageWith(manyGroups(12), named));

    const bodies = [
      ...root.querySelectorAll<HTMLElement>(".bgctrl-editor__group"),
    ];
    expect(bodies.every((body) => body.hidden)).toBe(true);

    handle.select({ group: 3, controller: 0 });

    expect(bodies[3]?.hidden).toBe(false);
    expect(bodies[2]?.hidden).toBe(true);
  });

  it("opens and folds a group with its header", () => {
    const { root } = mount(stageWith(manyGroups(12), named));
    const header = root.querySelector<HTMLElement>(
      'wuik-list-row[data-bgctrl-group="1"]:not([data-bgctrl-controller])',
    ) as HTMLElement;

    header.dispatchEvent(
      new CustomEvent("wuik-toggle", {
        bubbles: true,
        detail: { expanded: true },
      }),
    );

    expect(
      root.querySelectorAll<HTMLElement>(".bgctrl-editor__group")[1]?.hidden,
    ).toBe(false);
  });

  it("keeps all the groups open for a few", () => {
    const { root } = mount(stageWith(manyGroups(3), named));
    expect(
      [...root.querySelectorAll<HTMLElement>(".bgctrl-editor__group")].every(
        (body) => !body.hidden,
      ),
    ).toBe(true);
  });

  function filterBy(root: HTMLElement, text: string): void {
    const input = root.querySelector<HTMLElement>(
      '[data-field="bgctrl-filter"]',
    );
    input?.dispatchEvent(
      new CustomEvent("wuik-input", { detail: { value: text } }),
    );
  }

  function visibleRows(root: HTMLElement): string[] {
    return [...root.querySelectorAll<HTMLElement>("wuik-list-row")]
      .filter(
        (row) =>
          !row.hidden &&
          !row.closest<HTMLElement>(".bgctrl-editor__group[hidden]"),
      )
      .map((row) => row.textContent ?? "");
  }

  it("filters by the name of an element, opening what matches and hiding the rest", () => {
    const { root } = mount(stageWith(manyGroups(12), named));

    filterBy(root, "layer7");

    expect(visibleRows(root)).toEqual([
      "g7 · 1 controller",
      "Move layer7 · at tick 7",
    ]);
  });

  it("filters by type, with the raw type as well as the sentence", () => {
    const { root } = mount(stageWith(manyGroups(12), named));

    filterBy(root, "posadd");

    expect(visibleRows(root)).toHaveLength(12);
    expect(
      visibleRows(root).filter((text) => text.startsWith("Move")),
    ).toHaveLength(6);
  });

  it("says nothing matches, and gives the folds back when the filter is cleared", () => {
    const { root } = mount(stageWith(manyGroups(12), named));

    filterBy(root, "zzz");
    expect(visibleRows(root)).toEqual([]);
    expect(
      [...root.querySelectorAll<HTMLElement>(".bgctrl-editor__empty")].some(
        (note) =>
          !note.hidden &&
          /no controller matches/i.test(note.getAttribute("heading") ?? ""),
      ),
    ).toBe(true);

    filterBy(root, "");
    expect(visibleRows(root)).toHaveLength(12);
  });
});
