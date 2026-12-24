import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { resetCommandStackForTests } from "./document/command-stack-store.ts";
import {
  getStageDocument,
  resetStageDocumentForTests,
} from "./document/stage-document-store.ts";
import { renderApp } from "./main.ts";
import {
  blankStageButton,
  testBridgeOptions,
  undoButton,
} from "./test-support/main-harness.ts";
import { resetWasmBridgeForTests } from "./wasm/bridge.ts";

// jsdom has no 2D canvas: the stage drawing (viewer/canvas-draw.ts, checked in
// a real browser by the visual suite) is replaced by a no-op here.
vi.mock("./viewer/canvas-draw.ts", () => ({
  defaultDrawComposition: vi.fn(),
}));

describe("renderApp — moving the selected elements on the stage (backlog item 022)", () => {
  /**
   * A stage made from nothing with one layer, selected: the moves are wired in
   * the app (the stage's keys, the history, the unsaved mark), not in a folder
   * read, so no stage is opened from disk (that took 2.5 s a test).
   */
  function blankStageSelectingOneLayer() {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderApp(root, "0.1.0", { bridgeOptions: testBridgeOptions });
    blankStageButton(root).click();
    root.querySelector<HTMLElement>('[data-action="add-element"]')?.click();
    const row = root.querySelector<HTMLElement>(
      "wuik-list-row[data-element-index]",
    );
    row?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, composed: true }),
    );
    const stack = root.querySelector<HTMLElement>(".stage-preview__stack");
    if (!stack) throw new Error("no stage");
    return { root, stack };
  }

  const first = () => getStageDocument()?.stage.elements?.[0];

  it("moves the selected element by 1 unit with an arrow key and by 10 with Shift", () => {
    const { stack } = blankStageSelectingOneLayer();
    const startX = first()?.startX ?? 0;
    const startY = first()?.startY ?? 0;

    stack.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    expect(first()?.startX).toBe(startX + 1);
    stack.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        shiftKey: true,
        bubbles: true,
      }),
    );

    expect(first()?.startY).toBe(startY + 10);
  });

  it("makes each move one undo step, and undo puts the element back", () => {
    const { root, stack } = blankStageSelectingOneLayer();
    const startX = first()?.startX ?? 0;
    const startY = first()?.startY ?? 0;
    stack.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }),
    );
    stack.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "ArrowDown",
        shiftKey: true,
        bubbles: true,
      }),
    );

    undoButton(root).click();
    expect(first()?.startY).toBe(startY);
    expect(first()?.startX).toBe(startX + 1);
    undoButton(root).click();
    expect(first()?.startX).toBe(startX);
  });
});

describe("renderApp — a sprite sheet chosen for a new stage (backlog item 026)", () => {
  const SFF = readFileSync(
    path.resolve(import.meta.dirname, "wasm", "testdata", "v1-basic.sff"),
  );

  async function blankStage() {
    resetWasmBridgeForTests();
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderApp(root, "0.1.0", { bridgeOptions: testBridgeOptions });
    blankStageButton(root).click();
    return root;
  }

  const choose = (root: HTMLElement, name = "beach.sff") =>
    root.querySelector('[data-action="choose-sprite-sheet"]')?.dispatchEvent(
      new CustomEvent("wuik-files-selected", {
        detail: { files: [new File([SFF], name)], rejected: [] },
        bubbles: true,
      }),
    );

  it("names the sheet in the stage, so that a new stage has sprites to give its elements, and undo takes it away", async () => {
    const root = await blankStage();
    expect(
      root.querySelector('[data-field="spriteSheetName"]')?.textContent,
    ).toBe("none yet");

    choose(root);

    await vi.waitFor(() => {
      expect(getStageDocument()?.stage.bgDef.spriteFile).toBe("beach.sff");
    });
    expect(
      root.querySelector('[data-field="spriteSheetName"]')?.textContent,
    ).toBe("beach.sff");
    undoButton(root).click();
    expect(getStageDocument()?.stage.bgDef.spriteFile).toBe("");
    expect(
      root.querySelector('[data-field="spriteSheetName"]')?.textContent,
    ).toBe("none yet");
  });

  it("is a step of the history: the unsaved mark follows", async () => {
    const root = await blankStage();

    choose(root);

    await vi.waitFor(() => {
      expect(
        root.querySelector<HTMLElement>(".app-unsaved")?.dataset.state,
      ).toBe("unsaved");
    });
  });
});

describe("renderApp — creating the animation of a new anim element (found making a stage by hand)", () => {
  it("makes the animation and shows its strip, from the button the missing-action notice offers", async () => {
    resetWasmBridgeForTests();
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderApp(root, "0.1.0", { bridgeOptions: testBridgeOptions });
    blankStageButton(root).click();
    root.querySelector<HTMLElement>('[data-action="add-element"]')?.click();
    const type = root.querySelector('[data-field="type"]') as HTMLElement & {
      value: string;
    };
    type.value = "anim";
    type.dispatchEvent(
      new CustomEvent("wuik-change", {
        detail: { value: "anim" },
        bubbles: true,
      }),
    );

    root
      .querySelector<HTMLElement>('[data-action="create-animation"]')
      ?.click();

    expect(
      Object.keys(getStageDocument()?.stage.animations ?? {}),
    ).toHaveLength(1);
    expect(root.querySelector(".frame-strip")).not.toBeNull();
    root.remove();
  });
});
