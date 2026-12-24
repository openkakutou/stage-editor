// Saving a stage into one folder where the browser allows it
// (`showDirectoryPicker`, as screenpack-editor does): the .def, the sprite
// sheet and the model go where the .def names them, where Ikemen GO looks for them. The
// page cannot be given the folder it read, so it asks for one, once per
// stage opened.

export interface FileToWrite {
  name: string;
  bytes: Uint8Array;
}

interface DirectoryHandle {
  getDirectoryHandle(
    name: string,
    options: { create: boolean },
  ): Promise<DirectoryHandle>;
  getFileHandle(
    name: string,
    options: { create: boolean },
  ): Promise<{
    createWritable(): Promise<{
      write(data: BufferSource): Promise<void>;
      close(): Promise<void>;
    }>;
  }>;
}

type DirectoryPicker = (options: {
  mode: "readwrite";
}) => Promise<DirectoryHandle>;

let folder: DirectoryHandle | null = null;

function directoryPicker(): DirectoryPicker | undefined {
  return (window as unknown as { showDirectoryPicker?: DirectoryPicker })
    .showDirectoryPicker;
}

/** Whether this browser can write into a folder; otherwise a save downloads the .def. */
export function canWriteToFolder(): boolean {
  return directoryPicker() !== undefined;
}

/** Forgets the folder asked for, when another stage is opened. */
export function forgetFolder(): void {
  folder = null;
}

/**
 * Writes the files into the folder, asked for once. Returns false when the
 * user cancelled the folder dialog (nothing was written).
 */
export async function writeToFolder(files: FileToWrite[]): Promise<boolean> {
  const pick = directoryPicker();
  if (pick === undefined) {
    throw new Error("this browser cannot write into a folder");
  }
  if (folder === null) {
    try {
      folder = await pick({ mode: "readwrite" });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return false;
      }
      throw error;
    }
  }
  for (const file of files) {
    const steps = file.name.split("/");
    const name = steps.pop() ?? file.name;
    let directory = folder;
    for (const step of steps) {
      directory = await directory.getDirectoryHandle(step, { create: true });
    }
    const handle = await directory.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();
    await writable.write(file.bytes as BufferSource);
    await writable.close();
  }
  return true;
}
