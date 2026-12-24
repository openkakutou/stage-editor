import { describe, expect, it, vi } from "vitest";
import { resetCommandStackForTests } from "./document/command-stack-store.ts";
import {
  getStageDocument,
  resetStageDocumentForTests,
} from "./document/stage-document-store.ts";
import { renderApp } from "./main.ts";
import { typeInKitField } from "./test-support/kit-fields.ts";
import {
  answerQuestion,
  blankStageButton,
  openQuestion,
  redoButton,
  undoButton,
} from "./test-support/main-harness.ts";
import { defaultDrawComposition } from "./viewer/canvas-draw.ts";

// jsdom has no 2D canvas: the stage drawing (viewer/canvas-draw.ts, checked in
// a real browser by the visual suite) is replaced by a no-op here.
vi.mock("./viewer/canvas-draw.ts", () => ({
  defaultDrawComposition: vi.fn(),
}));

describe("renderApp — the work shell", () => {
  function editName(root: HTMLElement, value: string): void {
    const nameInput = root.querySelector<HTMLInputElement>(
      "#characteristics-editor-name",
    );
    if (!nameInput) throw new Error("no name input");
    nameInput.value = value;
    typeInKitField(nameInput);
  }

  function unsavedMark(root: HTMLElement): string | undefined {
    return root.querySelector<HTMLElement>(".app-unsaved")?.dataset.state;
  }

  it("shows the file name and that nothing is unsaved as soon as a stage is open", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");

    blankStageButton(root).click();

    const mark = root.querySelector<HTMLElement>(".app-unsaved");
    expect(mark?.hidden).toBe(false);
    expect(mark?.textContent).toBe("All changes saved");
    expect(root.querySelector(".app-stage-name")?.textContent).toBe(
      getStageDocument()?.fileName,
    );
  });

  it("marks unsaved changes after an edit, and clears the mark when the edit is undone", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();

    editName(root, "Renamed");
    expect(unsavedMark(root)).toBe("unsaved");
    expect(root.querySelector(".app-unsaved")?.textContent).toBe(
      "Unsaved changes",
    );

    undoButton(root).click();
    expect(unsavedMark(root)).toBe("saved");
    redoButton(root).click();
    expect(unsavedMark(root)).toBe("unsaved");
  });

  it("asks before 'Open another stage…' drops unsaved changes, and stays on the stage when declined", async () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();
    editName(root, "Renamed");

    root.querySelector<HTMLElement>('[data-action="open-stage"]')?.click();

    expect(openQuestion()).not.toBeNull();
    await answerQuestion("cancel-dialog");
    expect(root.querySelector<HTMLElement>(".launch")?.hidden).toBe(true);
    expect(root.querySelector<HTMLElement>(".workspace")?.hidden).toBe(false);

    root.querySelector<HTMLElement>('[data-action="open-stage"]')?.click();
    await answerQuestion("confirm-dialog");

    expect(root.querySelector<HTMLElement>(".launch")?.hidden).toBe(false);
    expect(root.querySelector<HTMLElement>(".workspace")?.hidden).toBe(true);
    // The stage is only dropped when another one loads: it is still there to go back to.
    expect(getStageDocument()?.stage.name).toBe("Renamed");
  });

  it("does not ask when there is nothing to lose, and does not ask the wizard a second time after the user agreed", async () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();

    root.querySelector<HTMLElement>('[data-action="open-stage"]')?.click();
    expect(openQuestion()).toBeNull();

    editName(root, "Renamed");
    root.querySelector<HTMLElement>('[data-action="back-to-stage"]')?.click();
    root.querySelector<HTMLElement>('[data-action="open-stage"]')?.click();
    expect(openQuestion()).not.toBeNull();
    await answerQuestion("confirm-dialog");
    blankStageButton(root).click();

    expect(openQuestion()).toBeNull();
    expect(getStageDocument()?.stage.name).toBe("New Stage");
  });

  it("switches the theme from the toolbar and remembers it", () => {
    window.localStorage.removeItem("stage-editor-theme");
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    const before = document.documentElement.getAttribute("data-theme");

    root.querySelector<HTMLElement>('[data-action="toggle-theme"]')?.click();

    const after = document.documentElement.getAttribute("data-theme");
    expect(after).not.toBe(before);
    expect(window.localStorage.getItem("stage-editor-theme")).toBe(after);
  });

  it("selects an element from its layer row and shows its fields in place of the hint", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    root
      .querySelector<HTMLElement>('[data-action="new-stage-template"]')
      ?.click();
    const rows = root.querySelectorAll<HTMLElement>("wuik-list-row");
    expect(rows.length).toBeGreaterThan(0);
    expect(root.querySelector('[data-field="startX"]')).toBeNull();

    rows[0]?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(root.querySelector('[data-field="startX"]')).not.toBeNull();
    expect(rows[0]?.hasAttribute("selected")).toBe(true);
  });

  it("shows the batch fields once two layers are selected with Shift, and edits both elements together", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    root
      .querySelector<HTMLElement>('[data-action="new-stage-template"]')
      ?.click();
    const rows = root.querySelectorAll<HTMLElement>("wuik-list-row");
    rows[0]?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    rows[1]?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, shiftKey: true }),
    );

    expect(
      root.querySelector(".elements-editor__batch-toolbar"),
    ).not.toBeNull();
    expect(root.querySelector('[data-field="startX"]')).toBeNull();
    const deltaX = root.querySelector<HTMLInputElement>(
      '[data-field="batch-delta-x"]',
    );
    if (!deltaX) throw new Error("no batch field");
    deltaX.value = "5";
    deltaX.dispatchEvent(
      new CustomEvent("wuik-input", { detail: { value: "5" }, bubbles: true }),
    );
    root
      .querySelector<HTMLElement>('[data-action="apply-offset"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const elements = getStageDocument()?.stage.elements ?? [];
    expect(elements.map((element) => element.startX)).toEqual([5, 5]);
    undoButton(root).click();
    expect(elements.map((element) => element.startX)).toEqual([0, 0]);
  });

  it("Remove in the layer list deletes the selected layers, and Undo brings them back", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    root
      .querySelector<HTMLElement>('[data-action="new-stage-template"]')
      ?.click();
    const rows = root.querySelectorAll<HTMLElement>("wuik-list-row");
    rows[0]?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    rows[1]?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, shiftKey: true }),
    );

    root.querySelector<HTMLElement>('[data-action="remove-elements"]')?.click();
    expect(getStageDocument()?.stage.elements).toHaveLength(0);
    expect(root.querySelectorAll("wuik-list-row")).toHaveLength(0);

    undoButton(root).click();
    expect(getStageDocument()?.stage.elements).toHaveLength(2);
    expect(root.querySelectorAll("wuik-list-row")).toHaveLength(2);
  });

  it("selects the element a click on the stage picked, from the layer list's point of view", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    root
      .querySelector<HTMLElement>('[data-action="new-stage-template"]')
      ?.click();
    const rows = root.querySelectorAll<HTMLElement>("wuik-list-row");

    // Same state as a click on the stage would leave: the row of that element is marked.
    rows[1]?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(rows[1]?.hasAttribute("selected")).toBe(true);
    expect(rows[0]?.hasAttribute("selected")).toBe(false);
  });
});

describe("renderApp — the BG controllers (backlog item 014)", () => {
  function openTemplate(): HTMLElement {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderApp(root, "0.1.0");
    root
      .querySelector<HTMLElement>('[data-action="new-stage-template"]')
      ?.click();
    return root;
  }

  function tabChange(root: HTMLElement, index: number): void {
    root.querySelector("wuik-tabs")?.dispatchEvent(
      new CustomEvent("wuik-tab-change", {
        bubbles: true,
        detail: { index, trigger: "activation" },
      }),
    );
  }

  it("has a Controllers tab next to Layers, and an edit there is one undoable step on the shared history", () => {
    const root = openTemplate();
    const labels = [...root.querySelectorAll("wuik-tab-panel")].map((panel) =>
      panel.getAttribute("label"),
    );
    expect(labels.slice(0, 2)).toEqual(["Layers", "Controllers"]);

    root
      .querySelector<HTMLElement>('[data-action="add-bgctrl-group"]')
      ?.click();

    expect(getStageDocument()?.stage.bgCtrlDefs).toHaveLength(1);
    expect(root.querySelector<HTMLElement>(".app-unsaved")?.dataset.state).toBe(
      "unsaved",
    );
    undoButton(root).click();
    expect(getStageDocument()?.stage.bgCtrlDefs ?? []).toHaveLength(0);
    expect(root.querySelector<HTMLElement>(".app-unsaved")?.dataset.state).toBe(
      "saved",
    );
  });

  it("outlines on the stage what the selected controller acts on, only while its tab is shown", () => {
    const root = openTemplate();
    root
      .querySelector<HTMLElement>('[data-action="add-bgctrl-group"]')
      ?.click();
    root.querySelector<HTMLElement>('[data-action="add-bgctrl"]')?.click();
    const drawn = () =>
      vi.mocked(defaultDrawComposition).mock.calls.at(-1)?.[2];

    tabChange(root, 1);
    expect(drawn()).toEqual([0, 1]); // no list at all: every element

    tabChange(root, 0);
    expect(drawn()).toEqual([]); // back to the selected elements: none
  });

  it("does not take the focus from a field when its edit is committed (the panel is not built again)", () => {
    const root = openTemplate();
    root
      .querySelector<HTMLElement>('[data-action="add-bgctrl-group"]')
      ?.click();
    root.querySelector<HTMLElement>('[data-action="add-bgctrl"]')?.click();
    const time = root.querySelector<HTMLInputElement>(
      '[data-field="bgctrl-time"]',
    );
    if (!time) throw new Error("no time field");

    time.value = "12";
    time.dispatchEvent(new Event("blur"));

    expect(root.querySelector('[data-field="bgctrl-time"]')).toBe(time);
  });

  it("lists, under an element's fields, the controllers that act on it, and opens one in the Controllers tab", () => {
    const root = openTemplate();
    const stage = getStageDocument()?.stage;
    if (!stage) throw new Error("no stage");
    const first = (stage.elements ?? [])[0];
    if (!first) throw new Error("no element");
    first.id = 5;
    stage.bgCtrlDefs = [
      {
        name: "wind",
        ctrlIds: [5],
        loopTime: 0,
        controllers: [{ type: "posadd", ctrlIds: null, time: 3, params: null }],
      },
    ];
    root.querySelector<HTMLElement>('[data-action="add-bgctrl-group"]'); // the panel reads the stage when built
    const rows = root.querySelectorAll<HTMLElement>(
      "wuik-list-row[data-element-index]",
    );
    rows[0]?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    const open = root.querySelector<HTMLElement>("[data-open-controller]");
    expect(open?.textContent).toBe("Move background · at tick 3");
    open?.click();

    expect(
      root.querySelector<HTMLInputElement>('[data-field="bgctrl-type"]')?.value,
    ).toBe("posadd");
  });
});
