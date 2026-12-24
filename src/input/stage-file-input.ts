import { loadStage as defaultLoadStage } from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
// Combines candidate detection (which gathered file is the stage's own
// `.def`) with reading it and loading it through the WASM bridge, then
// resolving the sprite sheet it references from the same already-gathered
// folder listing — see backlog item 002. Ported verbatim from
// `stage-viewer-web`'s own `src/input/stage-file-input.ts` (only `loadStage`
// stays read-only here; `saveStage` isn't used by this item) — see that
// repo's `.vibe/decisions/001-sprite-sheet-resolved-by-basename-with-case-insensitive-fallback.md`
// for the resolution-rule rationale (exact match first, case-insensitive
// fallback second, real-corpus evidence from `character#050`), not
// re-derived here since nothing about it is specific to this repo.
import type { StageData } from "../wasm/types.ts";
import type { GatheredFile } from "./folder-entries.ts";

export type CandidateResolution =
  | { status: "no-files" }
  | { status: "no-candidate" }
  | { status: "success"; entry: GatheredFile }
  | { status: "needs-selection"; candidates: GatheredFile[] };

function isCandidateDefFile(gathered: GatheredFile): boolean {
  return gathered.file.name.toLowerCase().endsWith(".def");
}

/**
 * Decides what to do with the files gathered from a folder selection: none
 * gathered at all, none matching the `.def` heuristic, exactly one match
 * (auto-load), or several (the caller must ask the user to pick one).
 */
export function resolveCandidates(
  files: readonly GatheredFile[],
): CandidateResolution {
  if (files.length === 0) {
    return { status: "no-files" };
  }
  const candidates = files.filter(isCandidateDefFile);
  if (candidates.length === 0) {
    return { status: "no-candidate" };
  }
  if (candidates.length === 1) {
    return { status: "success", entry: candidates[0] };
  }
  return { status: "needs-selection", candidates };
}

/** The last path segment of a `.def`-referenced path, forward or backslash separated. */
function referencedBasename(referencedPath: string): string {
  const normalized = referencedPath.replace(/\\/g, "/");
  const segments = normalized.split("/");
  return segments[segments.length - 1];
}

export type FileResolution =
  | { status: "no-reference" }
  | { status: "success"; entry: GatheredFile }
  | { status: "not-found"; referencedName: string }
  | {
      status: "ambiguous";
      referencedName: string;
      candidates: GatheredFile[];
    };

/**
 * Resolves a file the stage references (its sprite sheet, its 3D model, its
 * lighting file) from the already-gathered
 * folder listing, by basename — exact match first, case-insensitive
 * fallback second (real MUGEN/Ikemen `.def` files routinely reference a
 * different case than the file actually has on disk; see the ADR
 * referenced above). More than one match at either level is reported as
 * ambiguous rather than silently picking one.
 */
export function resolveFileByBasename(
  referencedFile: string,
  files: readonly GatheredFile[],
): FileResolution {
  if (referencedFile.trim() === "") {
    return { status: "no-reference" };
  }

  const targetBasename = referencedBasename(referencedFile);

  const exact = files.filter((f) => f.file.name === targetBasename);
  if (exact.length === 1) return { status: "success", entry: exact[0] };
  if (exact.length > 1) {
    return {
      status: "ambiguous",
      referencedName: referencedFile,
      candidates: exact,
    };
  }

  const targetLower = targetBasename.toLowerCase();
  const caseInsensitive = files.filter(
    (f) => f.file.name.toLowerCase() === targetLower,
  );
  if (caseInsensitive.length === 1) {
    return { status: "success", entry: caseInsensitive[0] };
  }
  if (caseInsensitive.length > 1) {
    return {
      status: "ambiguous",
      referencedName: referencedFile,
      candidates: caseInsensitive,
    };
  }

  return { status: "not-found", referencedName: referencedFile };
}

export type StageFolderInputResult =
  | {
      status: "success";
      fileName: string;
      relativePath: string;
      stage: StageData;
      defBytes: Uint8Array;
      sffFileName: string;
      sffRelativePath: string;
      sffBytes: Uint8Array;
      /** The glTF model the stage names, `null` when it names none or the file cannot be had (it never stops the stage from opening). */
      modelBytes: Uint8Array | null;
      /** The `.hdr` lighting file the stage names, under the same rule. */
      environmentBytes: Uint8Array | null;
      /** The music the stage names, under the same rule. */
      musicBytes: Uint8Array | null;
    }
  | { status: "no-files" }
  | { status: "no-candidate" }
  | { status: "needs-selection"; candidates: GatheredFile[] }
  | { status: "read-error"; fileName: string; message: string }
  | { status: "parse-error"; fileName: string; message: string }
  | { status: "sprite-not-found"; fileName: string; referencedName: string }
  | {
      status: "sprite-ambiguous";
      fileName: string;
      referencedName: string;
      candidates: GatheredFile[];
    }
  | {
      status: "sprite-read-error";
      fileName: string;
      sffFileName: string;
      message: string;
    };

/**
 * Reads a File's bytes via `FileReader` rather than `Blob#arrayBuffer()` —
 * the pinned jsdom version's `Blob` implementation is incomplete, the same
 * real-browser/jsdom parity reason every other OpenKakutou app's file
 * input uses `FileReader` instead.
 */
export function readFileAsBytes(file: File): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (result instanceof ArrayBuffer) {
        resolve(new Uint8Array(result));
      } else {
        reject(new Error("FileReader did not return an ArrayBuffer"));
      }
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("failed to read file"));
    };
    reader.readAsArrayBuffer(file);
  });
}

/**
 * The bytes of a file the stage names that it does not need to open — its 3D
 * model, its lighting: `null` when no file is named, none matches, several do,
 * or the one found cannot be read. The editor then asks for the file in the 3D
 * tab instead of refusing the stage.
 */
async function readOptionalFile(
  referencedFile: string,
  files: readonly GatheredFile[],
  readFileBytes: (file: File) => Promise<Uint8Array>,
): Promise<Uint8Array | null> {
  const resolution = resolveFileByBasename(referencedFile, files);
  if (resolution.status !== "success") return null;
  try {
    return await readFileBytes(resolution.entry.file);
  } catch {
    return null;
  }
}

export interface StageFolderInputOptions {
  /** Reads a File's bytes. Defaults to `readFileAsBytes`; injectable for testing. */
  readFileBytes?: (file: File) => Promise<Uint8Array>;
  /** Loads a stage via the WASM bridge. Defaults to the real bridge; injectable for testing. */
  loadStage?: (
    defBytes: Uint8Array,
    options?: WasmBridgeOptions,
  ) => ReturnType<typeof defaultLoadStage>;
  /** Forwarded to the default loadStage; ignored if loadStage is overridden. */
  bridgeOptions?: WasmBridgeOptions;
}

/**
 * Reads and parses a single already-chosen `.def` candidate, then resolves
 * and reads its referenced sprite sheet from `files` (the same folder
 * listing the candidate itself came from).
 */
export async function loadStageFromChosenEntry(
  entry: GatheredFile,
  files: readonly GatheredFile[],
  options: StageFolderInputOptions = {},
): Promise<StageFolderInputResult> {
  const readFileBytes = options.readFileBytes ?? readFileAsBytes;
  const loadStage = options.loadStage ?? defaultLoadStage;
  const fileName = entry.file.name;

  let defBytes: Uint8Array;
  try {
    defBytes = await readFileBytes(entry.file);
  } catch (err) {
    return {
      status: "read-error",
      fileName,
      message: err instanceof Error ? err.message : String(err),
    };
  }

  const loaded = await loadStage(defBytes, options.bridgeOptions);
  if (!loaded.ok) {
    return { status: "parse-error", fileName, message: loaded.error };
  }
  const stage = loaded.stage;

  const spriteResolution = resolveFileByBasename(stage.bgDef.spriteFile, files);
  if (spriteResolution.status === "not-found") {
    return {
      status: "sprite-not-found",
      fileName,
      referencedName: spriteResolution.referencedName,
    };
  }
  if (spriteResolution.status === "ambiguous") {
    return {
      status: "sprite-ambiguous",
      fileName,
      referencedName: spriteResolution.referencedName,
      candidates: spriteResolution.candidates,
    };
  }
  if (spriteResolution.status === "no-reference") {
    // A stage with no [BGDef] "spr" key at all — not a resolution failure,
    // nothing was actually referenced to find. Acceptance criteria only
    // require a named error for a reference that can't be resolved.
    return {
      status: "sprite-not-found",
      fileName,
      referencedName: "",
    };
  }

  const sffEntry = spriteResolution.entry;
  let sffBytes: Uint8Array;
  try {
    sffBytes = await readFileBytes(sffEntry.file);
  } catch (err) {
    return {
      status: "sprite-read-error",
      fileName,
      sffFileName: sffEntry.file.name,
      message: err instanceof Error ? err.message : String(err),
    };
  }

  const modelBytes = await readOptionalFile(
    stage.bgDef.modelFile,
    files,
    readFileBytes,
  );
  const environmentBytes = await readOptionalFile(
    stage.model.environment,
    files,
    readFileBytes,
  );

  const musicBytes = await readOptionalFile(
    stage.musicFile ?? "",
    files,
    readFileBytes,
  );

  return {
    status: "success",
    fileName,
    relativePath: entry.relativePath,
    stage,
    defBytes,
    sffFileName: sffEntry.file.name,
    sffRelativePath: sffEntry.relativePath,
    sffBytes,
    modelBytes,
    environmentBytes,
    musicBytes,
  };
}

/**
 * Resolves which candidate `.def` to use among the files gathered from a
 * folder selection, then — only once a single candidate is settled —
 * reads, parses, and resolves its sprite sheet. `no-files`/`no-candidate`/
 * `needs-selection` short-circuit without reading anything.
 */
export async function loadStageFromFolderFiles(
  files: readonly GatheredFile[],
  options: StageFolderInputOptions = {},
): Promise<StageFolderInputResult> {
  const resolution = resolveCandidates(files);
  if (resolution.status !== "success") {
    return resolution;
  }
  return loadStageFromChosenEntry(resolution.entry, files, options);
}
