import { describe, expect, it, vi } from "vitest";
import type { StageDocument } from "../document/stage-document-store.ts";
import { initAppI18n } from "../i18n/i18n.ts";
import type { SaveResult, StageData } from "../wasm/types.ts";
import {
  defaultReflection,
  defaultShadow,
} from "../wizard/new-stage-defaults.ts";
import { renderSaveExport } from "./save-export.ts";

function stage(): StageData {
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
    elements: null,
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

function document_(overrides: Partial<StageDocument> = {}): StageDocument {
  const defBytes = new TextEncoder().encode("[Info]\nname = Training Room\n");
  return {
    fileName: "stage.def",
    relativePath: "pack/stage.def",
    stage: stage(),
    defBytes,
    sffFileName: "stage0.sff",
    sffRelativePath: "pack/stage0.sff",
    sffBytes: new Uint8Array(),
    modelBytes: null,
    environmentBytes: null,
    ...overrides,
  };
}

describe("renderSaveExport", () => {
  it("renders a save button and an empty status", () => {
    const root = document.createElement("div");

    renderSaveExport(root, { getStageDocument: () => document_() });

    expect(root.querySelector('[data-action="save-export"]')).not.toBeNull();
    expect(root.querySelector(".save-export__status")?.textContent).toBe("");
  });

  it("saves the current document and triggers a download with the original filename, on success", async () => {
    const root = document.createElement("div");
    const doc = document_({ fileName: "arena.def" });
    const savedBytes = new TextEncoder().encode("[Info]\nname = Edited\n");
    const saveStage = vi
      .fn()
      .mockResolvedValue({ ok: true, bytes: savedBytes } as SaveResult);
    const triggerDownload = vi.fn();

    renderSaveExport(root, {
      getStageDocument: () => doc,
      saveStage,
      triggerDownload,
    });

    root
      .querySelector<HTMLElement>('[data-action="save-export"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => {
      expect(triggerDownload).toHaveBeenCalled();
    });

    expect(saveStage).toHaveBeenCalledWith(doc.defBytes, doc.stage, undefined);
    expect(triggerDownload).toHaveBeenCalledWith(savedBytes, "arena.def");
    expect(root.querySelector(".save-export__status")?.textContent).toMatch(
      /saved/i,
    );
  });

  it("marks the document as saved (clearing unsaved-changes tracking) on a successful save", async () => {
    const root = document.createElement("div");
    const saveStage = vi.fn().mockResolvedValue({
      ok: true,
      bytes: new TextEncoder().encode("[Info]\nname = Training Room\n"),
    } as SaveResult);
    const markStageDocumentSaved = vi.fn();

    renderSaveExport(root, {
      getStageDocument: () => document_(),
      saveStage,
      triggerDownload: vi.fn(),
      markStageDocumentSaved,
    });

    root
      .querySelector<HTMLElement>('[data-action="save-export"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => {
      expect(markStageDocumentSaved).toHaveBeenCalled();
    });
  });

  it("does not mark the document as saved when the save fails", async () => {
    const root = document.createElement("div");
    const saveStage = vi
      .fn()
      .mockResolvedValue({ ok: false, error: "bad stage" } as SaveResult);
    const markStageDocumentSaved = vi.fn();

    renderSaveExport(root, {
      getStageDocument: () => document_(),
      saveStage,
      triggerDownload: vi.fn(),
      markStageDocumentSaved,
    });

    root
      .querySelector<HTMLElement>('[data-action="save-export"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => {
      expect(root.querySelector(".save-export__status")?.textContent).toBe(
        "The file was not saved. The stage library says: bad stage",
      );
    });

    expect(markStageDocumentSaved).not.toHaveBeenCalled();
  });

  it("shows a clear error state and never triggers a download when the WASM bridge reports a serialization failure", async () => {
    const root = document.createElement("div");
    const saveStage = vi.fn().mockResolvedValue({
      ok: false,
      error: "invalid in-memory stage",
    } as SaveResult);
    const triggerDownload = vi.fn();

    renderSaveExport(root, {
      getStageDocument: () => document_(),
      saveStage,
      triggerDownload,
    });

    root
      .querySelector<HTMLElement>('[data-action="save-export"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => {
      expect(root.querySelector(".save-export__status")?.textContent).not.toBe(
        "",
      );
    });

    expect(triggerDownload).not.toHaveBeenCalled();
    expect(root.querySelector(".save-export__status")?.textContent).toContain(
      "invalid in-memory stage",
    );
  });

  it("does nothing when clicked with no stage loaded", async () => {
    const root = document.createElement("div");
    const saveStage = vi.fn();
    const triggerDownload = vi.fn();

    renderSaveExport(root, {
      getStageDocument: () => null,
      saveStage,
      triggerDownload,
    });

    root
      .querySelector<HTMLElement>('[data-action="save-export"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    expect(saveStage).not.toHaveBeenCalled();
    expect(triggerDownload).not.toHaveBeenCalled();
  });
});

describe("renderSaveExport — trigger handle for the keyboard shortcut dispatcher (item 009)", () => {
  it("returns a handle exposing the rendered button", () => {
    const root = document.createElement("div");

    const handle = renderSaveExport(root, {
      getStageDocument: () => document_(),
    });

    expect(handle.button).toBe(
      root.querySelector('[data-action="save-export"]'),
    );
  });

  it("triggerSaveExport() does the exact same thing as clicking the button", async () => {
    const root = document.createElement("div");
    const saveStage = vi.fn().mockResolvedValue({
      ok: true,
      bytes: new TextEncoder().encode("[Info]\nname = Training Room\n"),
    } as SaveResult);
    const triggerDownload = vi.fn();

    const handle = renderSaveExport(root, {
      getStageDocument: () => document_({ fileName: "arena.def" }),
      saveStage,
      triggerDownload,
    });
    handle.triggerSaveExport();

    await vi.waitFor(() => {
      expect(triggerDownload).toHaveBeenCalled();
    });
    expect(triggerDownload.mock.calls[0][1]).toBe("arena.def");
  });

  it("triggerSaveExport() does nothing when no stage is loaded", () => {
    const root = document.createElement("div");
    const saveStage = vi.fn();

    const handle = renderSaveExport(root, {
      getStageDocument: () => null,
      saveStage,
    });

    expect(() => handle.triggerSaveExport()).not.toThrow();
    expect(saveStage).not.toHaveBeenCalled();
  });
});

describe("renderSaveExport — live locale switching (backlog item 010)", () => {
  it("retranslates the button and the already-shown 'saved' status in place on a locale change", async () => {
    const root = document.createElement("div");
    const i18n = await initAppI18n();
    const saveStage = vi.fn().mockResolvedValue({
      ok: true,
      bytes: new TextEncoder().encode("[Info]\nname = Training Room\n"),
    } as SaveResult);

    const handle = renderSaveExport(root, {
      getStageDocument: () => document_({ fileName: "arena.def" }),
      saveStage,
      triggerDownload: vi.fn(),
    });
    handle.triggerSaveExport();
    await vi.waitFor(() => {
      expect(root.querySelector(".save-export__status")?.textContent).toBe(
        "Saved arena.def. Put the sprite file, the music and the model in the same folder as the .def.",
      );
    });

    await i18n.changeLanguage("fr");

    expect(handle.button.textContent).toBe("Enregistrer");
    expect(root.querySelector(".save-export__status")?.textContent).toBe(
      "arena.def enregistré. Placez le fichier de sprites, la musique et le modèle dans le même dossier que le .def.",
    );

    handle.unsubscribeLocale();
    await i18n.changeLanguage("en");
  });
});

describe("renderSaveExport, a save that drops content of the file", () => {
  const original = new TextEncoder().encode(
    "; my notes\n[Info]\nname = A\n[BeginAction 9000]\n1,0, 0,0, 5\n",
  );
  const rewritten = new TextEncoder().encode("[Info]\nname = B\n");

  async function click(root: HTMLElement): Promise<void> {
    root
      .querySelector<HTMLElement>('[data-action="save-export"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  it("asks first, naming what is dropped, and downloads nothing when declined", async () => {
    const root = document.createElement("div");
    const confirmLoss = vi.fn().mockReturnValue(false);
    const triggerDownload = vi.fn();
    const markStageDocumentSaved = vi.fn();

    renderSaveExport(root, {
      getStageDocument: () => document_({ defBytes: original }),
      saveStage: vi
        .fn()
        .mockResolvedValue({ ok: true, bytes: rewritten } as SaveResult),
      triggerDownload,
      markStageDocumentSaved,
      confirmLoss,
    });
    await click(root);

    expect(confirmLoss).toHaveBeenCalledTimes(1);
    expect(confirmLoss.mock.calls[0][0]).toContain("BeginAction 9000");
    expect(confirmLoss.mock.calls[0][0]).toContain("comments: 1");
    expect(triggerDownload).not.toHaveBeenCalled();
    expect(markStageDocumentSaved).not.toHaveBeenCalled();
  });

  it("downloads the file when the user accepts", async () => {
    const root = document.createElement("div");
    const triggerDownload = vi.fn();

    renderSaveExport(root, {
      getStageDocument: () =>
        document_({ defBytes: original, fileName: "keep.def" }),
      saveStage: vi
        .fn()
        .mockResolvedValue({ ok: true, bytes: rewritten } as SaveResult),
      triggerDownload,
      markStageDocumentSaved: vi.fn(),
      confirmLoss: () => true,
    });
    await click(root);

    expect(triggerDownload).toHaveBeenCalledWith(rewritten, "keep.def");
  });

  it("does not ask when nothing is dropped", async () => {
    const root = document.createElement("div");
    const confirmLoss = vi.fn().mockReturnValue(false);
    const triggerDownload = vi.fn();

    renderSaveExport(root, {
      getStageDocument: () =>
        document_({ defBytes: new TextEncoder().encode("[Info]\nname = A\n") }),
      saveStage: vi
        .fn()
        .mockResolvedValue({ ok: true, bytes: rewritten } as SaveResult),
      triggerDownload,
      markStageDocumentSaved: vi.fn(),
      confirmLoss,
    });
    await click(root);

    expect(confirmLoss).not.toHaveBeenCalled();
    expect(triggerDownload).toHaveBeenCalled();
  });
});

describe("renderSaveExport, a save that fails in the module", () => {
  it("says in plain words that nothing was saved and keeps the library's own message (it names the field)", async () => {
    const root = document.createElement("div");
    const triggerDownload = vi.fn();
    renderSaveExport(root, {
      getStageDocument: () => document_(),
      saveStage: vi.fn().mockResolvedValue({
        ok: false,
        error: 'field "author" would not read back as asked',
      } as SaveResult),
      triggerDownload,
    });

    root
      .querySelector<HTMLElement>('[data-action="save-export"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => {
      expect(root.querySelector(".save-export__status")?.textContent).toContain(
        'field "author" would not read back as asked',
      );
    });

    expect(root.querySelector(".save-export__status")?.textContent).toMatch(
      /^The file was not saved\./,
    );
    expect(triggerDownload).not.toHaveBeenCalled();
  });

  it("also says so when the module throws instead of answering", async () => {
    const root = document.createElement("div");
    renderSaveExport(root, {
      getStageDocument: () => document_(),
      saveStage: vi.fn().mockRejectedValue(new Error("out of memory")),
      triggerDownload: vi.fn(),
    });

    root
      .querySelector<HTMLElement>('[data-action="save-export"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));

    await vi.waitFor(() => {
      expect(root.querySelector(".save-export__status")?.textContent).toContain(
        "out of memory",
      );
    });
  });
});

describe("renderSaveExport, in a browser that can write into a folder", () => {
  it("writes the .def, the sprite sheet and the model side by side, and downloads nothing", async () => {
    const root = document.createElement("div");
    const defBytes = new TextEncoder().encode("[Info]\nname = Edited\n");
    const sheet = new Uint8Array([1, 2, 3]);
    const model = new Uint8Array([9]);
    const doc = document_({
      fileName: "arena.def",
      sffFileName: "arena.sff",
      sffBytes: sheet,
      modelBytes: model,
    });
    doc.stage.bgDef.modelFile = "models/arena.glb";
    const writeToFolder = vi.fn().mockResolvedValue(true);
    const triggerDownload = vi.fn();

    renderSaveExport(root, {
      getStageDocument: () => doc,
      saveStage: vi
        .fn()
        .mockResolvedValue({ ok: true, bytes: defBytes } as SaveResult),
      canWriteToFolder: () => true,
      writeToFolder,
      triggerDownload,
    });
    root
      .querySelector<HTMLElement>('[data-action="save-export"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await vi.waitFor(() => expect(writeToFolder).toHaveBeenCalled());

    expect(writeToFolder.mock.calls[0][0]).toEqual([
      { name: "arena.def", bytes: defBytes },
      { name: "arena.sff", bytes: sheet },
      { name: "models/arena.glb", bytes: model },
    ]);
    expect(triggerDownload).not.toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(root.querySelector(".save-export__status")?.textContent).toBe(
        "Saved arena.def in its folder.",
      ),
    );
  });

  it("writes the music where the .def says, and a music with no bytes is not written", async () => {
    const withMusic = document_({ musicBytes: new Uint8Array([5, 5]) });
    withMusic.stage.musicFile = "sound/fight.ogg";
    const written: string[][] = [];
    const run = async (doc: StageDocument): Promise<void> => {
      const root = document.createElement("div");
      const writeToFolder = vi.fn().mockResolvedValue(true);
      renderSaveExport(root, {
        getStageDocument: () => doc,
        saveStage: vi
          .fn()
          .mockResolvedValue({ ok: true, bytes: doc.defBytes } as SaveResult),
        canWriteToFolder: () => true,
        writeToFolder,
        confirmLoss: () => true,
      });
      root
        .querySelector<HTMLElement>('[data-action="save-export"]')
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await vi.waitFor(() => expect(writeToFolder).toHaveBeenCalled());
      written.push(
        (writeToFolder.mock.calls[0][0] as { name: string }[]).map(
          (f) => f.name,
        ),
      );
    };

    await run(withMusic);
    await run(document_());

    expect(written[0]).toContain("sound/fight.ogg");
    expect(written[1]).toEqual(["stage.def"]);
  });

  it("changes nothing when the folder is not chosen", async () => {
    const root = document.createElement("div");
    const markStageDocumentSaved = vi.fn();

    renderSaveExport(root, {
      getStageDocument: () => document_(),
      saveStage: vi.fn().mockResolvedValue({
        ok: true,
        bytes: new Uint8Array([1]),
      } as SaveResult),
      canWriteToFolder: () => true,
      writeToFolder: vi.fn().mockResolvedValue(false),
      confirmLoss: () => true,
      markStageDocumentSaved,
    });
    root
      .querySelector<HTMLElement>('[data-action="save-export"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(markStageDocumentSaved).not.toHaveBeenCalled();
    expect(root.querySelector(".save-export__status")?.textContent).toBe("");
  });
});
