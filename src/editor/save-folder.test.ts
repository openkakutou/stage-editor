import { afterEach, describe, expect, it, vi } from "vitest";
import {
  canWriteToFolder,
  forgetFolder,
  writeToFolder,
} from "./save-folder.ts";

function fakeFolder() {
  const written = new Map<string, Uint8Array>();
  const folder = {
    getDirectoryHandle: async () => folder,
    getFileHandle: async (name: string) => ({
      createWritable: async () => ({
        write: async (data: Uint8Array) => {
          written.set(name, data);
        },
        close: async () => {},
      }),
    }),
  };
  return { folder, written };
}

afterEach(() => {
  forgetFolder();
  Reflect.deleteProperty(window, "showDirectoryPicker");
});

describe("saving into a folder", () => {
  it("is offered only where the browser can pick a folder", () => {
    expect(canWriteToFolder()).toBe(false);
    Object.assign(window, { showDirectoryPicker: vi.fn() });
    expect(canWriteToFolder()).toBe(true);
  });

  it("writes every file side by side and asks for the folder once", async () => {
    const { folder, written } = fakeFolder();
    const pick = vi.fn(async () => folder);
    Object.assign(window, { showDirectoryPicker: pick });

    await writeToFolder([{ name: "a.def", bytes: new Uint8Array([1]) }]);
    const done = await writeToFolder([
      { name: "a.def", bytes: new Uint8Array([2]) },
      { name: "a.sff", bytes: new Uint8Array([3]) },
    ]);

    expect(done).toBe(true);
    expect(pick).toHaveBeenCalledTimes(1);
    expect([...written.keys()]).toEqual(["a.def", "a.sff"]);
    expect(written.get("a.def")).toEqual(new Uint8Array([2]));
  });

  it("writes nothing and says so when the folder dialog is cancelled", async () => {
    Object.assign(window, {
      showDirectoryPicker: async () => {
        throw new DOMException("cancelled", "AbortError");
      },
    });

    expect(
      await writeToFolder([{ name: "a.def", bytes: new Uint8Array() }]),
    ).toBe(false);
  });

  it("writes a file the stage names in a subfolder in that subfolder", async () => {
    const { written } = fakeFolder();
    const inner = {
      getFileHandle: async (name: string) =>
        (await fakeFolder().folder.getFileHandle(name)) && {
          createWritable: async () => ({
            write: async (data: Uint8Array) => {
              written.set(`models/${name}`, data);
            },
            close: async () => {},
          }),
        },
    };
    const root = {
      getFileHandle: fakeFolder().folder.getFileHandle,
      getDirectoryHandle: async () => inner,
    };
    Object.assign(window, { showDirectoryPicker: async () => root });

    await writeToFolder([
      { name: "models/arena.glb", bytes: new Uint8Array([7]) },
    ]);

    expect(written.get("models/arena.glb")).toEqual(new Uint8Array([7]));
  });
});
