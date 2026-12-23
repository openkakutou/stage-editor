// A file of a chosen or dropped folder plus its path relative to the folder
// the user picked. The kit's `<wuik-file-drop-zone directory>` walks a dropped
// folder itself and reports the files with their paths; this app used to walk
// it with its own `FileSystemEntry` code (removed with the native input).

/** A gathered file plus its path relative to the folder the user picked. */
export interface GatheredFile {
  file: File;
  relativePath: string;
}
