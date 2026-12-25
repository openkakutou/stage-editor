import { describe, expect, it } from "vitest";
import type { BGdef } from "../wasm/types.ts";
import { clearFill } from "./clear-color.ts";

function bgDef(overrides: Partial<BGdef> = {}): BGdef {
  return {
    spriteFile: "a.sff",
    localCoordWidth: 320,
    localCoordHeight: 240,
    zOffset: 0,
    zoomOut: 1,
    zoomIn: 1,
    modelFile: "",
    near: 0,
    far: 0,
    fov: 0,
    yShift: 0,
    tension: 0,
    ...overrides,
  };
}

describe("clearFill", () => {
  it("is nothing for a stage that writes no colour: the editor's own surface stays behind the layers", () => {
    expect(clearFill(bgDef())).toBeNull();
  });

  it("is nothing for a black colour, which the game also shows when the stage writes none", () => {
    expect(clearFill(bgDef({ clearColor: { r: 0, g: 0, b: 0 } }))).toBeNull();
  });

  it("is the colour the stage writes, as the game fills the view with it", () => {
    expect(clearFill(bgDef({ clearColor: { r: 1, g: 2, b: 44 } }))).toBe(
      "#01022c",
    );
  });

  it("is magenta with debugbg, whatever colour the stage writes", () => {
    expect(
      clearFill(bgDef({ debugBG: true, clearColor: { r: 1, g: 2, b: 44 } })),
    ).toBe("#ff00ff");
    expect(clearFill(bgDef({ debugBG: true }))).toBe("#ff00ff");
  });

  it("is nothing again once debugbg is switched off", () => {
    expect(clearFill(bgDef({ debugBG: false }))).toBeNull();
  });
});
