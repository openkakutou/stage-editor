import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { resetCommandStackForTests } from "./document/command-stack-store.ts";
import {
  getStageDocument,
  resetStageDocumentForTests,
} from "./document/stage-document-store.ts";
import type { LoadedModel } from "./editor/model-preview.ts";
import { renderApp } from "./main.ts";
import { commitKitField } from "./test-support/kit-fields.ts";
import {
  selectFolder,
  testBridgeOptions,
  undoButton,
  withRelativePath,
} from "./test-support/main-harness.ts";
import { defaultDrawComposition } from "./viewer/canvas-draw.ts";
import { resetWasmBridgeForTests } from "./wasm/bridge.ts";

// jsdom has no 2D canvas: the stage drawing (viewer/canvas-draw.ts, checked in
// a real browser by the visual suite) is replaced by a no-op here.
vi.mock("./viewer/canvas-draw.ts", () => ({
  defaultDrawComposition: vi.fn(),
}));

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
