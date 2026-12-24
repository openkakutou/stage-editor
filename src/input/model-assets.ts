// What the viewer's model preview is given for a stage's 3D model: the type of
// `stage-viewer-web`'s `src/input/model-assets.ts` (HEAD 940ab15), nothing
// else of that file. The viewer resolves the files itself; this app resolves
// them when a folder is opened (`stage-file-input.ts`), keeps their bytes in
// the model session and builds the `success` shape from them.
import type { GatheredFile } from "./folder-entries.ts";

export type ModelAssetsResolution =
  | { status: "none" }
  | {
      status: "success";
      modelBytes: Uint8Array;
      modelFileName: string;
      environmentBytes: Uint8Array | null;
      environmentFileName: string | null;
    }
  | { status: "model-not-found"; referencedName: string }
  | {
      status: "model-ambiguous";
      referencedName: string;
      candidates: GatheredFile[];
    }
  | { status: "model-read-error"; fileName: string; message: string }
  | { status: "environment-not-found"; referencedName: string }
  | {
      status: "environment-ambiguous";
      referencedName: string;
      candidates: GatheredFile[];
    }
  | { status: "environment-read-error"; fileName: string; message: string };
