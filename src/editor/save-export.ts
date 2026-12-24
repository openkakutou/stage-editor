import {
  type StageDocument,
  getStageDocument as defaultGetStageDocument,
  markStageDocumentSaved as defaultMarkStageDocumentSaved,
} from "../document/stage-document-store.ts";
// Save/export (backlog item 004): serializes the currently loaded stage
// (as edited in place by characteristics-editor.ts/elements-editor.ts —
// same document store object reference, no re-parse needed) back to `.def`
// bytes through the WASM bridge's write surface, and triggers a browser
// download of the result. Round-trip fidelity (byte-identical when
// unedited; any other edit makes `stage` rewrite the whole file and drop
// what it does not model, see save-loss.ts, which this module uses to ask
// before overwriting) is a property of `stage`'s own `SerializeDef`. This
// module's own job is only to wire the UI to it faithfully and surface a
// failure clearly,
// never silently producing a corrupt or empty file.
import { onLocaleChange, t } from "../i18n/i18n.ts";
import { askConfirmation } from "../shell/confirm-dialog.ts";
import {
  type WasmBridgeOptions,
  saveStage as defaultSaveStage,
} from "../wasm/bridge.ts";
import {
  type FileToWrite,
  canWriteToFolder as defaultCanWriteToFolder,
  writeToFolder as defaultWriteToFolder,
} from "./save-folder.ts";
import { type LostContent, findLostContent } from "./save-loss.ts";

/**
 * Triggers a browser download of `bytes` as `fileName` via a throwaway
 * object URL. Ported from `character-editor`'s own
 * `palettes/palette-editor.ts` — same shape, same cast rationale (`Blob`'s
 * TS lib type only accepts a `Uint8Array<ArrayBuffer>`, not the more
 * general `Uint8Array<ArrayBufferLike>` every `Uint8Array` value is typed
 * as by default; a real browser accepts any `Uint8Array` here regardless
 * of its backing buffer type).
 */
export function defaultTriggerDownload(
  bytes: Uint8Array,
  fileName: string,
): void {
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], {
    type: "application/octet-stream",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export interface SaveExportOptions {
  /** Reads the currently loaded stage document. Defaults to the real document store; injectable for testing. */
  getStageDocument?: () => StageDocument | null;
  /** Serializes the stage back to `.def` bytes. Defaults to the real WASM bridge; injectable for testing. */
  saveStage?: typeof defaultSaveStage;
  /** Forwarded to the default saveStage; ignored if saveStage is overridden. */
  bridgeOptions?: WasmBridgeOptions;
  /** Asks whether to save although the file will lose content (comments, sections, keys). Defaults to the kit's dialog; injectable for testing. */
  confirmLoss?: (message: string) => boolean | Promise<boolean>;
  /** Triggers the browser download. Defaults to the real object-URL download; injectable for testing. */
  triggerDownload?: (bytes: Uint8Array, fileName: string) => void;
  /** Whether the browser can write into a folder, where the .def, the sprite sheet and the model are saved together. Defaults to the real check; injectable for testing. */
  canWriteToFolder?: () => boolean;
  /** Writes the files into a folder the user chooses once; false when none was chosen. Defaults to the real writer; injectable for testing. */
  writeToFolder?: (files: FileToWrite[]) => Promise<boolean>;
  /** Clears unsaved-changes tracking after a successful save. Defaults to the real document store; injectable for testing. */
  markStageDocumentSaved?: () => void;
}

export interface SaveExportHandle {
  /**
   * Runs the exact same export this button's own click handler runs — for
   * a caller that needs to trigger it from outside a click, e.g. the
   * keyboard shortcut dispatcher (backlog item 009). A no-op when no stage
   * is loaded, matching the button's own click handler.
   */
  triggerSaveExport(): void;
  /** The rendered button element, for a caller that needs to reflect its live shortcut binding on it (backlog item 009). */
  button: HTMLElement;
  /**
   * Stops this render's own locale-change retranslation (backlog item
   * 010). Unlike `lifebar-editor`'s equivalent (mounted once per app
   * session), this component is re-mounted on every new document load —
   * the caller must call this before discarding the returned handle for a
   * fresh one, the same "unbind before rebuilding" discipline `main.ts`
   * already applies to `bindShortcutLabel`'s own return value.
   */
  unsubscribeLocale(): void;
}

function hasLoss(lost: LostContent): boolean {
  return lost.comments > 0 || lost.sections.length > 0 || lost.keys > 0;
}

/** The question asked before a save that rewrites the file and drops some of it. */
function lossMessage(lost: LostContent): string {
  const parts: string[] = [];
  if (lost.sections.length > 0) {
    parts.push(
      t("saveExport.lostSections", "sections: {{names}}", {
        names: lost.sections.join(", "),
      }),
    );
  }
  if (lost.keys > 0) {
    parts.push(
      t("saveExport.lostKeys", "keys: {{count}}", { count: String(lost.keys) }),
    );
  }
  if (lost.comments > 0) {
    parts.push(
      t("saveExport.lostComments", "comments: {{count}}", {
        count: String(lost.comments),
      }),
    );
  }
  return t(
    "saveExport.lossConfirm",
    "Saving rewrites this file, and these parts of the original are not kept: {{details}}.",
    { details: parts.join("; ") },
  );
}

/**
 * What the status line currently shows — a small tagged description, not
 * pre-formatted text, so a locale change can re-format it in the new
 * language without re-running the save. See
 * .vibe/decisions/008-i18n-integration-approach.md.
 */
type Status =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; fileName: string }
  | { kind: "savedInFolder"; fileName: string }
  | { kind: "error"; message: string };

/**
 * Renders a "Save / Export" button into `root`. Reads the currently loaded
 * document fresh on every click (rather than being handed a snapshot),
 * matching the document store's own "single place editor screens read
 * from and write back to" role — the click always saves whatever is
 * currently in the store, including edits made after this component was
 * first rendered.
 */
export function renderSaveExport(
  root: HTMLElement,
  options: SaveExportOptions = {},
): SaveExportHandle {
  root.replaceChildren();

  const getStageDocument = options.getStageDocument ?? defaultGetStageDocument;
  const saveStageFn = options.saveStage ?? defaultSaveStage;
  const triggerDownload = options.triggerDownload ?? defaultTriggerDownload;
  const canWriteToFolder = options.canWriteToFolder ?? defaultCanWriteToFolder;
  const writeToFolder = options.writeToFolder ?? defaultWriteToFolder;
  const confirmLoss =
    options.confirmLoss ??
    ((message: string) =>
      askConfirmation({
        heading: t("saveExport.lossHeading", "This file will lose content"),
        message,
        confirmLabel: t("saveExport.lossConfirmLabel", "Save anyway"),
        cancelLabel: t("saveExport.lossCancelLabel", "Cancel"),
      }));
  const markStageDocumentSaved =
    options.markStageDocumentSaved ?? defaultMarkStageDocumentSaved;

  const button = document.createElement("wuik-button");
  button.dataset.action = "save-export";
  button.textContent = t("actions.saveExport", "Save");

  const status = document.createElement("p");
  status.className = "save-export__status";
  status.setAttribute("role", "status");

  let currentStatus: Status = { kind: "idle" };

  function applyStatus(): void {
    switch (currentStatus.kind) {
      case "idle":
        status.textContent = "";
        return;
      case "saving":
        status.textContent = t("saveExport.saving", "Saving…");
        return;
      case "saved":
        status.textContent = t("saveExport.saved", "Saved {{fileName}}.", {
          fileName: currentStatus.fileName,
        });
        return;
      case "savedInFolder":
        status.textContent = t(
          "saveExport.savedInFolder",
          "Saved {{fileName}} in its folder.",
          { fileName: currentStatus.fileName },
        );
        return;
      case "error":
        // The module's own message (Go-side, it names the field) is shown
        // verbatim after the app's own sentence, never translated, same rule
        // as raw stage data. See .vibe/decisions/008.
        status.textContent = t(
          "saveExport.failed",
          "The file was not saved. The stage library says: {{message}}",
          { message: currentStatus.message },
        );
        return;
    }
  }

  function triggerSaveExport(): void {
    const doc = getStageDocument();
    if (doc === null) return;

    currentStatus = { kind: "saving" };
    applyStatus();
    void saveAndDownload(doc);
  }

  async function saveAndDownload(doc: StageDocument): Promise<void> {
    let result: Awaited<ReturnType<typeof saveStageFn>>;
    try {
      result = await saveStageFn(
        doc.defBytes,
        doc.stage,
        options.bridgeOptions,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      result = { ok: false, error: message };
    }
    if (!result.ok) {
      currentStatus = { kind: "error", message: result.error };
      applyStatus();
      return;
    }
    const lost = findLostContent(doc.defBytes, result.bytes);
    if (hasLoss(lost) && !(await confirmLoss(lossMessage(lost)))) {
      currentStatus = { kind: "idle" };
      applyStatus();
      return;
    }
    if (canWriteToFolder()) {
      await saveInFolder(doc, result.bytes);
      return;
    }
    triggerDownload(result.bytes, doc.fileName);
    markStageDocumentSaved();
    currentStatus = { kind: "saved", fileName: doc.fileName };
    applyStatus();
  }

  /** The .def and the files it names that the app holds, side by side where the .def names them. */
  async function saveInFolder(
    doc: StageDocument,
    defBytes: Uint8Array,
  ): Promise<void> {
    const files: FileToWrite[] = [{ name: doc.fileName, bytes: defBytes }];
    if (doc.sffBytes.length > 0) {
      files.push({ name: doc.sffFileName, bytes: doc.sffBytes });
    }
    const modelFile = doc.stage.bgDef.modelFile;
    if (doc.modelBytes !== null && modelFile !== "") {
      files.push({ name: modelFile, bytes: doc.modelBytes });
    }
    const environment = doc.stage.model?.environment ?? "";
    if (doc.environmentBytes !== null && environment !== "") {
      files.push({ name: environment, bytes: doc.environmentBytes });
    }
    const music = doc.stage.musicFile ?? "";
    if (doc.musicBytes != null && music !== "") {
      files.push({ name: music, bytes: doc.musicBytes });
    }
    try {
      const written = await writeToFolder(files);
      if (!written) {
        currentStatus = { kind: "idle" };
        applyStatus();
        return;
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      currentStatus = { kind: "error", message };
      applyStatus();
      return;
    }
    markStageDocumentSaved();
    currentStatus = { kind: "savedInFolder", fileName: doc.fileName };
    applyStatus();
  }

  button.addEventListener("click", triggerSaveExport);

  root.append(button, status);

  const unsubscribeLocale = onLocaleChange(() => {
    button.textContent = t("actions.saveExport", "Save");
    applyStatus();
  });

  return { triggerSaveExport, button, unsubscribeLocale };
}
