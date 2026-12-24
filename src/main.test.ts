import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  commandStack,
  resetCommandStackForTests,
} from "./document/command-stack-store.ts";
import {
  getStageDocument,
  hasUnsavedStageChanges,
  resetStageDocumentForTests,
} from "./document/stage-document-store.ts";
import type { LoadedModel } from "./editor/model-preview.ts";
import { initAppI18n } from "./i18n/i18n.ts";
import { renderApp } from "./main.ts";
import { appShortcutManager } from "./shortcuts/app-shortcut-manager.ts";
import { commitKitField, typeInKitField } from "./test-support/kit-fields.ts";
import { defaultDrawComposition } from "./viewer/canvas-draw.ts";
import { resetWasmBridgeForTests } from "./wasm/bridge.ts";
import type { WasmBridgeOptions } from "./wasm/bridge.ts";

// jsdom has no 2D canvas: the stage drawing (viewer/canvas-draw.ts, checked in
// a real browser by the visual suite) is replaced by a no-op here.
vi.mock("./viewer/canvas-draw.ts", () => ({
  defaultDrawComposition: vi.fn(),
}));

const publicWasmDir = path.resolve(import.meta.dirname, "..", "public", "wasm");
// The stage drawing asks the real WASM module through the bridge's default
// fetch: serve its two files from public/wasm as a browser would.
vi.stubGlobal("fetch", async (url: string) => {
  const bytes = readFileSync(path.join(publicWasmDir, path.basename(url)));
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    text: async () => bytes.toString("utf-8"),
    arrayBuffer: async () =>
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
});

const testBridgeOptions: WasmBridgeOptions = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(publicWasmDir, "stage.wasm"))),
};
const sampleDefText = readFileSync(
  path.resolve(import.meta.dirname, "wasm", "testdata", "sample.def"),
  "utf-8",
);

function withRelativePath(file: File, relativePath: string): File {
  Object.defineProperty(file, "webkitRelativePath", { value: relativePath });
  return file;
}

async function selectFolder(root: HTMLElement, files: File[]): Promise<void> {
  const zone = root.querySelector("wuik-file-drop-zone") as HTMLElement;
  zone.dispatchEvent(
    new CustomEvent("wuik-files-selected", {
      bubbles: true,
      detail: {
        files,
        paths: files.map((file) => file.webkitRelativePath || file.name),
      },
    }),
  );
  // The first load of a run starts the WASM module: slower than vitest's 1 s default when the machine is busy.
  await vi.waitFor(
    () => {
      const status = root.querySelector('.stage-file-input [role="status"]');
      if (status?.textContent?.includes("Reading"))
        throw new Error("still loading");
    },
    { timeout: 10000 },
  );
}

describe("renderApp", () => {
  it("mounts a wuik-app-shell root frame with a toolbar title including the version", () => {
    const root = document.createElement("div");

    renderApp(root, "0.1.0");

    const shell = root.querySelector("wuik-app-shell");
    expect(shell).not.toBeNull();

    const toolbar = shell?.querySelector('[slot="toolbar"]');
    expect(toolbar?.tagName.toLowerCase()).toBe("wuik-toolbar");
    expect(toolbar?.getAttribute("role")).toBe("banner");
    expect(toolbar?.querySelector(".app-title")?.textContent).toBe(
      "Stage Editor",
    );
    expect(toolbar?.querySelector(".app-version")?.textContent).toBe("v0.1.0");

    const main = shell?.querySelector("main");
    expect(main).not.toBeNull();
  });

  it("renders Undo and Redo controls in the toolbar, both disabled before anything is loaded", () => {
    resetCommandStackForTests();
    const root = document.createElement("div");

    renderApp(root, "0.1.0");

    const toolbar = root.querySelector('[slot="toolbar"]');
    const undo = toolbar?.querySelector('[data-action="undo"]');
    const redo = toolbar?.querySelector('[data-action="redo"]');
    expect(undo).not.toBeNull();
    expect(redo).not.toBeNull();
    expect(undo?.hasAttribute("disabled")).toBe(true);
    expect(redo?.hasAttribute("disabled")).toBe(true);
  });

  it("renders the stage file input inside the main content area", () => {
    const root = document.createElement("div");

    renderApp(root, "0.1.0");

    expect(root.querySelector("wuik-file-drop-zone")).not.toBeNull();
  });

  it("does not slot anything into the sidebar region", () => {
    const root = document.createElement("div");

    renderApp(root, "0.1.0");

    expect(root.querySelector('[slot="sidebar"]')).toBeNull();
  });

  it("offers no Save, no Open another stage and no unsaved mark before a stage is open", () => {
    resetStageDocumentForTests();
    const root = document.createElement("div");

    renderApp(root, "0.1.0");

    expect(root.querySelector('[data-action="save-export"]')).toBeNull();
    expect(
      root.querySelector<HTMLElement>('[data-action="open-stage"]')?.hidden,
    ).toBe(true);
    expect(root.querySelector<HTMLElement>(".app-unsaved")?.hidden).toBe(true);
  });

  it("replaces previous content instead of appending on repeated renders", () => {
    const root = document.createElement("div");

    renderApp(root, "0.1.0");
    renderApp(root, "0.2.0");

    expect(root.querySelectorAll("wuik-app-shell")).toHaveLength(1);
    expect(root.querySelector('[slot="toolbar"] .app-title')?.textContent).toBe(
      "Stage Editor",
    );
    expect(root.querySelector(".app-version")?.textContent).toBe("v0.2.0");
  });

  it("renders without throwing and keeps a valid structure when given an empty version string", () => {
    const root = document.createElement("div");

    expect(() => renderApp(root, "")).not.toThrow();
    expect(root.querySelector('[slot="toolbar"] .app-title')?.textContent).toBe(
      "Stage Editor",
    );
    expect(root.querySelector(".app-version")?.textContent).toBe("v");
  });
});

describe("renderApp — stage document store integration", () => {
  it("stores a successfully loaded stage, ready for later editor screens", async () => {
    resetWasmBridgeForTests();
    resetStageDocumentForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0", { bridgeOptions: testBridgeOptions });

    await selectFolder(root, [
      withRelativePath(
        new File([sampleDefText], "stage.def"),
        "pack/stage.def",
      ),
      withRelativePath(
        new File(["sff-bytes"], "stage0.sff"),
        "pack/stage0.sff",
      ),
    ]);

    expect(getStageDocument()?.fileName).toBe("stage.def");
    expect(getStageDocument()?.sffFileName).toBe("stage0.sff");
  });

  it("fully replaces the stored stage on a second load, with no leftover from the first", async () => {
    resetWasmBridgeForTests();
    resetStageDocumentForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0", { bridgeOptions: testBridgeOptions });

    await selectFolder(root, [
      withRelativePath(new File([sampleDefText], "stage.def"), "a/stage.def"),
      withRelativePath(new File(["sff-bytes"], "stage0.sff"), "a/stage0.sff"),
    ]);
    expect(getStageDocument()?.relativePath).toBe("a/stage.def");

    await selectFolder(root, [
      withRelativePath(new File([sampleDefText], "other.def"), "b/other.def"),
      withRelativePath(new File(["sff-bytes"], "stage0.sff"), "b/stage0.sff"),
    ]);

    const current = getStageDocument();
    expect(current?.fileName).toBe("other.def");
    expect(current?.relativePath).toBe("b/other.def");
  });
});

/** The question the app asked in its dialog, or `null` when none is open. */
function openQuestion(): HTMLElement | null {
  return document.querySelector<HTMLElement>("wuik-dialog.confirm-dialog");
}

/** Answers the open question; the answer reaches the app a microtask later. */
async function answerQuestion(action: "confirm-dialog" | "cancel-dialog") {
  openQuestion()
    ?.querySelector<HTMLElement>(`[data-action="${action}"]`)
    ?.click();
  await Promise.resolve();
  await Promise.resolve();
}

function blankStageButton(root: HTMLElement): HTMLElement {
  const button = root.querySelector<HTMLElement>(
    '[data-action="new-stage-blank"]',
  );
  if (!button) throw new Error("blank stage button not found");
  return button;
}

describe("renderApp — New Stage Wizard integration", () => {
  it("renders the New Stage Wizard alongside the file input from the start", () => {
    resetStageDocumentForTests();
    const root = document.createElement("div");

    renderApp(root, "0.1.0");

    expect(blankStageButton(root)).not.toBeNull();
    expect(root.querySelector("wuik-file-drop-zone")).not.toBeNull();
  });

  it("creating a blank stage stores it and mounts the characteristics editor, with no file ever loaded", () => {
    resetStageDocumentForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");

    blankStageButton(root).click();

    expect(getStageDocument()?.stage.elements).toEqual([]);
    expect(root.querySelector("#characteristics-editor-name")).not.toBeNull();
  });

  it("moves focus into the characteristics editor after creating a blank stage", () => {
    resetStageDocumentForTests();
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderApp(root, "0.1.0");

    blankStageButton(root).click();

    expect(document.activeElement?.id).toBe("characteristics-editor-name");
    root.remove();
  });

  it("asks in a dialog before discarding an edited stage, and does nothing when declined", async () => {
    resetStageDocumentForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();
    const doc = getStageDocument();
    if (!doc) throw new Error("expected a document after creation");
    doc.stage.name = "Edited";
    expect(hasUnsavedStageChanges()).toBe(true);

    blankStageButton(root).click();

    expect(openQuestion()).not.toBeNull();
    await answerQuestion("cancel-dialog");
    expect(openQuestion()).toBeNull();
    expect(getStageDocument()?.stage.name).toBe("Edited");
  });
});

describe("renderApp — 3D model editor integration", () => {
  it("mounts the 3D model editor once a stage is loaded, with its camera and depth fields only for a stage that has a model", () => {
    resetStageDocumentForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");

    blankStageButton(root).click();

    expect(root.querySelector(".model-editor__model")).not.toBeNull();
    expect(root.querySelector('[data-field="bgDef.near"]')).toBeNull();
    expect(root.querySelector(".model-editor__needs-model")).not.toBeNull();
  });
});

function undoButton(root: HTMLElement): HTMLElement {
  const button = root.querySelector<HTMLElement>('[data-action="undo"]');
  if (!button) throw new Error("undo button not found");
  return button;
}

function redoButton(root: HTMLElement): HTMLElement {
  const button = root.querySelector<HTMLElement>('[data-action="redo"]');
  if (!button) throw new Error("redo button not found");
  return button;
}

describe("renderApp — undo/redo integration (backlog item 008)", () => {
  it("editing the characteristics editor after creating a stage enables Undo; clicking it reverts the edit", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();

    expect(undoButton(root).hasAttribute("disabled")).toBe(true);

    const nameInput = root.querySelector<HTMLInputElement>(
      "#characteristics-editor-name",
    );
    if (!nameInput) throw new Error("no name input");
    nameInput.value = "Renamed";
    typeInKitField(nameInput);

    expect(getStageDocument()?.stage.name).toBe("Renamed");
    expect(undoButton(root).hasAttribute("disabled")).toBe(false);

    const originalName = "New Stage";
    undoButton(root).click();

    expect(getStageDocument()?.stage.name).toBe(originalName);
    expect(undoButton(root).hasAttribute("disabled")).toBe(true);
    expect(redoButton(root).hasAttribute("disabled")).toBe(false);
  });

  it("adding then removing a BG element are each undoable as their own step", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();

    root
      .querySelector<HTMLElement>('[data-action="add-element"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(getStageDocument()?.stage.elements).toHaveLength(1);

    undoButton(root).click();
    expect(getStageDocument()?.stage.elements).toHaveLength(0);
    expect(undoButton(root).hasAttribute("disabled")).toBe(true);

    redoButton(root).click();
    expect(getStageDocument()?.stage.elements).toHaveLength(1);
  });

  it("clears the undo history when a new stage document replaces the current one", async () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();

    const nameInput = root.querySelector<HTMLInputElement>(
      "#characteristics-editor-name",
    );
    if (!nameInput) throw new Error("no name input");
    nameInput.value = "Renamed";
    typeInKitField(nameInput);
    expect(commandStack.canUndo).toBe(true);

    const doc = getStageDocument();
    if (!doc) throw new Error("expected a document after creation");
    doc.stage.name = "Renamed"; // already dirty from the edit above

    // Discard the edited stage and start a fresh one — the discard
    // confirmation is accepted so creation actually proceeds.
    blankStageButton(root).click();
    await answerQuestion("confirm-dialog");

    expect(commandStack.canUndo).toBe(false);
    expect(commandStack.canRedo).toBe(false);
    expect(undoButton(root).hasAttribute("disabled")).toBe(true);
    vi.restoreAllMocks();
  });
});

function dispatchShortcut(
  target: EventTarget,
  init: { key: string; ctrlKey?: boolean; shiftKey?: boolean },
): void {
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: init.key,
      ctrlKey: init.ctrlKey ?? false,
      shiftKey: init.shiftKey ?? false,
      bubbles: true,
      cancelable: true,
    }),
  );
}

describe("renderApp — keyboard shortcuts wiring (backlog item 009)", () => {
  beforeEachResets();

  it("Ctrl+S triggers the same save/export flow as clicking the button", () => {
    // Suppresses jsdom's own "navigation not implemented" console noise
    // from the real (unmocked) WASM save's eventual `<a>` download click --
    // it settles asynchronously, after this test's own assertion already
    // ran, so the spy is deliberately never restored (this test's own
    // click, and any leftover async one, both land on it for the rest of
    // the suite). `renderApp` has no injection point for save-export's own
    // dependencies (that path is covered directly by save-export.test.ts),
    // so this test only asserts the synchronous "Saving…" status update,
    // never awaiting the async part.
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    resetStageDocumentForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();

    dispatchShortcut(window, { key: "s", ctrlKey: true });

    // Set synchronously at the very top of the shared triggerSaveExport(),
    // before its own async WASM call resolves -- proves the shortcut ran
    // the exact same code path as a real click.
    expect(root.querySelector(".save-export__status")?.textContent).toBe(
      "Saving…",
    );
  });

  it("Ctrl+Z triggers Undo and Ctrl+Y triggers Redo on the shared toolbar controls", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();
    const nameInput = root.querySelector<HTMLInputElement>(
      "#characteristics-editor-name",
    );
    if (!nameInput) throw new Error("no name input");
    nameInput.value = "Renamed";
    typeInKitField(nameInput);
    expect(getStageDocument()?.stage.name).toBe("Renamed");

    dispatchShortcut(window, { key: "z", ctrlKey: true });
    expect(getStageDocument()?.stage.name).toBe("New Stage");

    dispatchShortcut(window, { key: "y", ctrlKey: true });
    expect(getStageDocument()?.stage.name).toBe("Renamed");
  });

  it("Ctrl+Z does not run the document Undo while focus is inside a text field, leaving native field-undo alone", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderApp(root, "0.1.0");
    blankStageButton(root).click();
    const nameInput = root.querySelector<HTMLInputElement>(
      "#characteristics-editor-name",
    );
    if (!nameInput) throw new Error("no name input");
    nameInput.value = "Renamed";
    typeInKitField(nameInput);

    dispatchShortcut(nameInput, { key: "z", ctrlKey: true });

    expect(getStageDocument()?.stage.name).toBe("Renamed");
    root.remove();
  });

  it("Ctrl+Shift+A triggers Add BG Element, the same as clicking the Add element button", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();

    dispatchShortcut(window, { key: "a", ctrlKey: true, shiftKey: true });

    expect(getStageDocument()?.stage.elements).toHaveLength(1);
  });

  it("Delete triggers Delete Selection for the currently selected BG elements", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();
    root
      .querySelector<HTMLElement>('[data-action="add-element"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    // Adding selects the new element: that is what Delete removes.
    expect(getStageDocument()?.stage.elements).toHaveLength(1);

    dispatchShortcut(window, { key: "Delete" });

    expect(getStageDocument()?.stage.elements).toHaveLength(0);
  });

  it("Delete does nothing while focus is inside a text field", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderApp(root, "0.1.0");
    blankStageButton(root).click();
    root
      .querySelector<HTMLElement>('[data-action="add-element"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    const nameInput = root.querySelector<HTMLInputElement>(
      "#characteristics-editor-name",
    );
    if (!nameInput) throw new Error("no name input");

    dispatchShortcut(nameInput, { key: "Delete" });

    expect(getStageDocument()?.stage.elements).toHaveLength(1);
    root.remove();
  });

  it("does nothing for a key combo bound to no action", () => {
    resetStageDocumentForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");

    expect(() =>
      dispatchShortcut(window, { key: "k", ctrlKey: true }),
    ).not.toThrow();
  });

  it("does not accumulate keydown listeners across repeated renders", () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();
    const nameInput = root.querySelector<HTMLInputElement>(
      "#characteristics-editor-name",
    );
    if (!nameInput) throw new Error("no name input");
    // Two edits of *different kinds* (a field commit, then a structural
    // add) deliberately, not two same-field edits — those would coalesce
    // into a single history entry regardless of listener count, which
    // would defeat what this test is actually checking.
    nameInput.value = "AAA";
    typeInKitField(nameInput);
    root
      .querySelector<HTMLElement>('[data-action="add-element"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(getStageDocument()?.stage.elements).toHaveLength(1);

    dispatchShortcut(window, { key: "z", ctrlKey: true });

    // A single Ctrl+Z should undo only the most recent action (adding the
    // element). If a stale listener from the first render were still
    // attached, this one keydown would fire the handler twice and undo
    // both actions in one press.
    expect(getStageDocument()?.stage.elements).toHaveLength(0);
    expect(getStageDocument()?.stage.name).toBe("AAA");
  });
});

describe("renderApp — shortcuts panel and discoverability (backlog item 009)", () => {
  beforeEachResets();

  it("mounts the shared shortcuts panel, fed this app's own manager", () => {
    resetStageDocumentForTests();
    const root = document.createElement("div");

    renderApp(root, "0.1.0");

    const panelEl = root.querySelector("wuik-shortcuts-panel");
    expect(panelEl).not.toBeNull();
    // biome-ignore lint/suspicious/noExplicitAny: reading a custom element's own JS property, not part of any typed DOM interface.
    expect((panelEl as any).manager).toBe(appShortcutManager);
  });

  it("shows each action's current shortcut on its own button as a title/aria-keyshortcuts hint", () => {
    resetStageDocumentForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();

    const saveExportButton = root.querySelector<HTMLElement>(
      '[data-action="save-export"]',
    );
    const toolbar = root.querySelector('[slot="toolbar"]');
    const undoButtonEl = toolbar?.querySelector<HTMLElement>(
      '[data-action="undo"]',
    );
    const addElementButton = root.querySelector<HTMLElement>(
      '[data-action="add-element"]',
    );
    expect(saveExportButton?.title).toBe("Save (Ctrl+S)");
    expect(saveExportButton?.getAttribute("aria-keyshortcuts")).toBe("Ctrl+S");
    expect(undoButtonEl?.title).toBe("Undo (Ctrl+Z)");
    expect(addElementButton?.title).toBe("Add BG Element (Ctrl+Shift+A)");
  });

  it("updates a button's shortcut hint live when the shared manager rebinds its action", () => {
    resetStageDocumentForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();

    appShortcutManager.rebind("save-export", "Ctrl+E");

    const saveExportButton = root.querySelector<HTMLElement>(
      '[data-action="save-export"]',
    );
    expect(saveExportButton?.title).toBe("Save (Ctrl+E)");
  });

  it("keeps the Add BG Element shortcut hint on the button across a structural rerender triggered by the editor's own internal action, not just the initial mount", () => {
    // Regression test: unlike Save/Export or Undo/Redo, the "Add element"
    // button is recreated by elements-editor.ts's own internal `rerender()`
    // closure on every structural change (add, remove, type switch, a
    // batch apply/delete) -- a path that bypasses `renderApp`'s own
    // `rerenderElements` wrapper entirely. A rebind that only ran from that
    // wrapper would leave the hint stale/empty after the very first such
    // action.
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");
    blankStageButton(root).click();

    root
      .querySelector<HTMLElement>('[data-action="add-element"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    root
      .querySelector<HTMLElement>('[data-action="add-element"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    const addElementButton = root.querySelector<HTMLElement>(
      '[data-action="add-element"]',
    );
    expect(addElementButton?.title).toBe("Add BG Element (Ctrl+Shift+A)");
  });

  it("unsubscribes the previous render's toolbar button bindings from the shared manager before adding new ones", () => {
    resetStageDocumentForTests();
    const addSpy = vi.spyOn(appShortcutManager, "addEventListener");
    const removeSpy = vi.spyOn(appShortcutManager, "removeEventListener");
    const root = document.createElement("div");

    renderApp(root, "0.1.0");
    const addedByFirstRender = addSpy.mock.calls.length;
    const removedBeforeSecondRender = removeSpy.mock.calls.length;
    expect(addedByFirstRender).toBeGreaterThan(0);

    renderApp(root, "0.1.0");

    const removedBySecondRenderCleanup =
      removeSpy.mock.calls.length - removedBeforeSecondRender;
    expect(removedBySecondRenderCleanup).toBe(addedByFirstRender);

    addSpy.mockRestore();
    removeSpy.mockRestore();
  });
});

describe("renderApp — live locale switching (backlog item 010)", () => {
  beforeEachResets();

  it("mounts a translated <wuik-locale-switcher> and retranslates the toolbar and editors on a locale change", async () => {
    const i18n = await initAppI18n();
    const root = document.createElement("div");
    renderApp(root, "0.1.0");

    const switcher = root.querySelector("wuik-locale-switcher");
    expect(switcher).not.toBeNull();
    expect(switcher?.getAttribute("label")).toBe("Language");

    blankStageButton(root).click();
    const nameField = () => root.querySelector('[data-field="name"]');
    expect(nameField()?.getAttribute("label")).toBe("Name");

    await i18n.changeLanguage("fr");

    expect(switcher?.getAttribute("label")).toBe("Langue");
    expect(root.querySelector('[data-action="undo"]')?.textContent).toBe(
      "Annuler",
    );
    expect(root.querySelector('[data-action="redo"]')?.textContent).toBe(
      "Rétablir",
    );
    expect(nameField()?.getAttribute("label")).toBe("Nom");
    expect(root.querySelector('[data-action="add-element"]')?.textContent).toBe(
      "Ajouter",
    );
    expect(blankStageButton(root).textContent).toBe("Stage vierge");

    await i18n.changeLanguage("en");
  });
});

/** Shared `beforeEach` for the describe blocks above that need it -- a tiny local helper so it isn't repeated. */
function beforeEachResets(): void {
  beforeEach(() => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    // `appShortcutManager` is a real, long-lived singleton (persisted to the
    // real localStorage) -- reset any rebind a previous test may have left
    // behind so tests here don't leak into each other.
    for (const id of [
      "save-export",
      "undo",
      "redo",
      "add-element",
      "delete-selection",
    ]) {
      appShortcutManager.resetToDefault(id);
    }
    globalThis.localStorage.clear();
  });
}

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

describe("renderApp — the 3D model in the middle (backlog item 019)", () => {
  const cvs2londonDef = readFileSync(
    path.resolve(
      import.meta.dirname,
      "wasm",
      "testdata",
      "real-stages",
      "cvs2london.def",
    ),
    "utf-8",
  );

  /** A renderer double that remembers whether its WebGL context was given back. */
  function renderersThatCount() {
    const renderers: { lost: boolean }[] = [];
    const previewOptions = {
      createRenderer: (canvas: HTMLCanvasElement) => {
        const renderer = {
          lost: false,
          setSize: vi.fn(),
          setPixelRatio: vi.fn(),
          setClearColor: vi.fn(),
          render: vi.fn(),
          dispose: vi.fn(),
          forceContextLoss() {
            renderer.lost = true;
          },
          domElement: canvas,
        };
        renderers.push(renderer);
        // biome-ignore lint/suspicious/noExplicitAny: minimal test double, not the real class
        return renderer as any;
      },
      loadGLTF: async () => ({
        scene: {
          position: { set: vi.fn() },
          scale: { set: vi.fn() },
        } as unknown as LoadedModel["scene"],
      }),
    };
    return { renderers, previewOptions };
  }

  function londonFolder(prefix: string, withModel: boolean): File[] {
    const files = [
      withRelativePath(
        new File([cvs2londonDef], "cvs2london.def"),
        `${prefix}/cvs2london.def`,
      ),
      withRelativePath(
        new File(["sff-bytes"], "cvs2london.sff"),
        `${prefix}/cvs2london.sff`,
      ),
    ];
    if (withModel) {
      files.push(
        withRelativePath(
          new File(["glb-bytes"], "cvs2london.glb"),
          `${prefix}/cvs2london.glb`,
        ),
      );
    }
    return files;
  }

  it("draws the model of a loaded 3D stage in the middle, and its row holds the fields", async () => {
    resetWasmBridgeForTests();
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const { previewOptions } = renderersThatCount();
    const root = document.createElement("div");
    renderApp(root, "0.1.0", {
      bridgeOptions: testBridgeOptions,
      modelPreviewOptions: previewOptions,
    });

    await selectFolder(root, londonFolder("a", true));

    expect(
      root.querySelector(".workspace__stage .model-preview__canvas"),
    ).not.toBeNull();
    expect(
      root.querySelector(".workspace__side .model-preview__canvas"),
    ).toBeNull();
    expect(
      root.querySelector<HTMLElement>(".stage-preview__empty")?.hidden,
    ).toBe(true);
    expect(root.querySelector('[data-field="model.offsetX"]')).not.toBeNull();
  });

  it("asks for the model file in the model row when the folder did not have it", async () => {
    resetWasmBridgeForTests();
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const { renderers, previewOptions } = renderersThatCount();
    const root = document.createElement("div");
    renderApp(root, "0.1.0", {
      bridgeOptions: testBridgeOptions,
      modelPreviewOptions: previewOptions,
    });

    await selectFolder(root, londonFolder("a", false));

    expect(root.querySelector(".stage-preview__empty")?.textContent).toMatch(
      /3D model row/i,
    );
    expect(renderers).toHaveLength(0);
  });

  // Three, not ten: each opening builds the whole app again (the kit's fields
  // make that about a second in jsdom), and ten took the 5 seconds of a test on
  // a busy machine. The ten stages are opened in a real browser by
  // `tests/visual/model-stage.visual.spec.ts`, with a model of one triangle.
  it("keeps one live WebGL context across three stages opened in a row", async () => {
    resetWasmBridgeForTests();
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const { renderers, previewOptions } = renderersThatCount();
    const root = document.createElement("div");
    renderApp(root, "0.1.0", {
      bridgeOptions: testBridgeOptions,
      modelPreviewOptions: previewOptions,
    });
    const live = () => renderers.filter((renderer) => !renderer.lost).length;

    for (let opened = 1; opened <= 3; opened += 1) {
      await selectFolder(root, londonFolder(`stage${opened}`, true));
      await vi.waitFor(() => expect(renderers).toHaveLength(opened));
      expect(live()).toBe(1);
    }
  });

  it("frees every renderer but the last when stages are opened faster than a renderer is made", async () => {
    resetWasmBridgeForTests();
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const { renderers, previewOptions } = renderersThatCount();
    const root = document.createElement("div");
    renderApp(root, "0.1.0", {
      bridgeOptions: testBridgeOptions,
      modelPreviewOptions: previewOptions,
    });

    for (let opened = 1; opened <= 3; opened += 1) {
      await selectFolder(root, londonFolder(`stage${opened}`, true));
    }

    await vi.waitFor(() => expect(renderers.length).toBeGreaterThanOrEqual(1));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(renderers.filter((renderer) => !renderer.lost)).toHaveLength(1);
  });

  it("undoes and redoes a model edit from the toolbar, one step each, and the unsaved mark follows", async () => {
    resetWasmBridgeForTests();
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const { previewOptions } = renderersThatCount();
    const root = document.createElement("div");
    renderApp(root, "0.1.0", {
      bridgeOptions: testBridgeOptions,
      modelPreviewOptions: previewOptions,
    });
    await selectFolder(root, londonFolder("a", true));
    const stage = () => getStageDocument()?.stage;
    const before = stage()?.model.offsetY;
    const offsetY = root.querySelector<HTMLInputElement>(
      '[data-field="model.offsetY"]',
    );
    if (!offsetY) throw new Error("no offset field");

    commitKitField(offsetY, "12");
    expect(stage()?.model.offsetY).toBe(12);
    expect(root.querySelector<HTMLElement>(".app-unsaved")?.dataset.state).toBe(
      "unsaved",
    );

    undoButton(root).click();
    expect(stage()?.model.offsetY).toBe(before);
    expect(root.querySelector<HTMLElement>(".app-unsaved")?.dataset.state).toBe(
      "saved",
    );
    expect(undoButton(root).hasAttribute("disabled")).toBe(true);

    root.querySelector<HTMLElement>('[data-action="redo"]')?.click();
    expect(stage()?.model.offsetY).toBe(12);
  });

  it("outlines every selected element on the stage, not one", () => {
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

    const drawn = vi.mocked(defaultDrawComposition).mock.calls.at(-1);
    expect(drawn?.[2]).toEqual([0, 1]);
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

describe("renderApp — the 3D model among the layers (backlog item 022)", () => {
  const cvs2londonDef = readFileSync(
    path.resolve(
      import.meta.dirname,
      "wasm",
      "testdata",
      "real-stages",
      "cvs2london.def",
    ),
    "utf-8",
  );

  function londonFiles(): File[] {
    return [
      withRelativePath(
        new File([cvs2londonDef], "cvs2london.def"),
        "a/cvs2london.def",
      ),
      withRelativePath(new File(["sff"], "cvs2london.sff"), "a/cvs2london.sff"),
      withRelativePath(new File(["glb"], "cvs2london.glb"), "a/cvs2london.glb"),
    ];
  }

  const previewOptions = {
    createRenderer: (canvas: HTMLCanvasElement) =>
      ({
        setSize: vi.fn(),
        setPixelRatio: vi.fn(),
        setClearColor: vi.fn(),
        render: vi.fn(),
        clear: vi.fn(),
        dispose: vi.fn(),
        forceContextLoss: vi.fn(),
        domElement: canvas,
        // biome-ignore lint/suspicious/noExplicitAny: minimal test double, not the real class
      }) as any,
    loadGLTF: async () => ({
      scene: {
        position: { set: vi.fn() },
        scale: { set: vi.fn() },
      } as unknown as LoadedModel["scene"],
    }),
  };

  async function openLondon(): Promise<HTMLElement> {
    resetWasmBridgeForTests();
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderApp(root, "0.1.0", {
      bridgeOptions: testBridgeOptions,
      modelPreviewOptions: previewOptions,
    });
    await selectFolder(root, londonFiles());
    return root;
  }

  const modelRow = (root: HTMLElement) =>
    root.querySelector<HTMLElement>("wuik-list-row[data-model-row]");

  it("lists the model as the first layer of a 3D stage, which is not an empty list, and has no 3D tab any more", async () => {
    const root = await openLondon();

    expect(modelRow(root)?.textContent).toBe("3D model · cvs2london.glb");
    expect(root.querySelector<HTMLElement>(".layer-panel__empty")?.hidden).toBe(
      true,
    );
    const tabs = [...root.querySelectorAll("wuik-tab-panel")].map((panel) =>
      panel.getAttribute("label"),
    );
    expect(tabs).toEqual(["Layers", "Controllers", "Stage", "Keys"]);
  });

  it("shows the model's fields on the right, in place of an element's, when its row is chosen", async () => {
    const root = await openLondon();

    modelRow(root)?.click();
    expect(modelRow(root)?.hasAttribute("selected")).toBe(true);
    expect(
      root.querySelector<HTMLElement>(".model-editor")?.parentElement?.hidden,
    ).toBe(false);
    expect(
      root.querySelector<HTMLElement>(".elements-editor")?.parentElement
        ?.hidden,
    ).toBe(true);
    expect(root.querySelector('[data-field="bgDef.near"]')).not.toBeNull();
  });

  it("hides the model with its row, and the row says so", async () => {
    const root = await openLondon();
    modelRow(root)?.click();

    root.querySelector<HTMLElement>('[data-action="layer-hide"]')?.click();

    expect(modelRow(root)?.textContent).toBe(
      "3D model · cvs2london.glb · hidden",
    );
  });

  it("offers Add 3D model for a stage with none: the model's fields open, and a model assigned there makes the row", async () => {
    resetStageDocumentForTests();
    resetCommandStackForTests();
    const root = document.createElement("div");
    document.body.appendChild(root);
    renderApp(root, "0.1.0", { modelPreviewOptions: previewOptions });
    root.querySelector<HTMLElement>('[data-action="new-stage-blank"]')?.click();
    expect(modelRow(root)).toBeNull();

    root.querySelector<HTMLElement>('[data-action="add-model"]')?.click();

    expect(modelRow(root)?.textContent).toBe("3D model · none yet");
    const drop = root.querySelector(
      ".model-editor__model .model-editor__drop-zone",
    );
    drop?.dispatchEvent(
      new CustomEvent("wuik-files-selected", {
        detail: { files: [new File(["x"], "city.glb")] },
      }),
    );
    await vi.waitFor(() => {
      expect(modelRow(root)?.textContent).toBe("3D model · city.glb");
    });
  });
});

async function openSubwayForMove(): Promise<HTMLElement> {
  const def = readFileSync(
    path.resolve(
      import.meta.dirname,
      "wasm",
      "testdata",
      "real-stages",
      "dengeki-subway.def",
    ),
    "utf-8",
  );
  resetWasmBridgeForTests();
  resetStageDocumentForTests();
  resetCommandStackForTests();
  const root = document.createElement("div");
  document.body.appendChild(root);
  renderApp(root, "0.1.0", { bridgeOptions: testBridgeOptions });
  await selectFolder(root, [
    withRelativePath(
      new File([def], "dengeki-subway.def"),
      "a/dengeki-subway.def",
    ),
    withRelativePath(
      new File(["sff"], "Dengeki_Subway.sff"),
      "a/Dengeki_Subway.sff",
    ),
  ]);
  return root;
}

describe("renderApp — moving the selected elements on the stage (backlog item 022)", () => {
  async function openSubwaySelectingFirst() {
    const root = await openSubwayForMove();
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

  it("moves the selected element by 1 unit with an arrow key and by 10 with Shift, each one undo step, and undo puts it back", async () => {
    const { root, stack } = await openSubwaySelectingFirst();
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

    expect(first()?.startX).toBe(startX + 1);
    expect(first()?.startY).toBe(startY + 10);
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
