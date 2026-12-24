import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, vi } from "vitest";
import { resetCommandStackForTests } from "../document/command-stack-store.ts";
import { resetStageDocumentForTests } from "../document/stage-document-store.ts";
import { renderApp } from "../main.ts";
import { appShortcutManager } from "../shortcuts/app-shortcut-manager.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";

// Shared by the tests of the app's mount (main*.test.ts): the real WASM module served as a browser would, and the helpers that open a folder, answer a question and press undo.

const publicWasmDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
);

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

export const testBridgeOptions: WasmBridgeOptions = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(publicWasmDir, "stage.wasm"))),
};

export const sampleDefText = readFileSync(
  path.resolve(import.meta.dirname, "..", "wasm", "testdata", "sample.def"),
  "utf-8",
);

export function withRelativePath(file: File, relativePath: string): File {
  Object.defineProperty(file, "webkitRelativePath", { value: relativePath });
  return file;
}

export async function selectFolder(
  root: HTMLElement,
  files: File[],
): Promise<void> {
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

/** The question the app asked in its dialog, or `null` when none is open. */
export function openQuestion(): HTMLElement | null {
  return document.querySelector<HTMLElement>("wuik-dialog.confirm-dialog");
}

/** Answers the open question; the answer reaches the app a microtask later. */
export async function answerQuestion(
  action: "confirm-dialog" | "cancel-dialog",
) {
  openQuestion()
    ?.querySelector<HTMLElement>(`[data-action="${action}"]`)
    ?.click();
  await Promise.resolve();
  await Promise.resolve();
}

export function blankStageButton(root: HTMLElement): HTMLElement {
  const button = root.querySelector<HTMLElement>(
    '[data-action="new-stage-blank"]',
  );
  if (!button) throw new Error("blank stage button not found");
  return button;
}

export function undoButton(root: HTMLElement): HTMLElement {
  const button = root.querySelector<HTMLElement>('[data-action="undo"]');
  if (!button) throw new Error("undo button not found");
  return button;
}

export function redoButton(root: HTMLElement): HTMLElement {
  const button = root.querySelector<HTMLElement>('[data-action="redo"]');
  if (!button) throw new Error("redo button not found");
  return button;
}

export function dispatchShortcut(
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

/** Shared `beforeEach` for the describe blocks above that need it -- a tiny local helper so it isn't repeated. */
export function beforeEachResets(): void {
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

export async function openSubwayForMove(): Promise<HTMLElement> {
  const def = readFileSync(
    path.resolve(
      import.meta.dirname,
      "..",
      "wasm",
      "testdata",
      "real-stages",
      "dengeki-subway.def",
    ),
    "utf-8",
  );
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
