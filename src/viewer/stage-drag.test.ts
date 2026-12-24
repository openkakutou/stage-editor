import { describe, expect, it } from "vitest";
import type { BGElement, StageData } from "../wasm/types.ts";
import { unitsOfView, viewPixelsPerUnit } from "./stage-drag.ts";

function stageWith(bgDef: Partial<StageData["bgDef"]> = {}): StageData {
  return {
    bgDef: { localCoordWidth: 320, localCoordHeight: 240, ...bgDef },
  } as StageData;
}

const plain = {} as BGElement;

describe("viewPixelsPerUnit (worked from the module's placement, bg_place.go)", () => {
  it("is one view pixel a unit on a 320 stage at zoom 1", () => {
    expect(viewPixelsPerUnit(stageWith(), plain, 1)).toEqual({ x: 1, y: 1 });
  });

  it("is a half on a 640 stage and a quarter on a 1280 one: the view is 320 wide whatever the localcoord", () => {
    expect(
      viewPixelsPerUnit(stageWith({ localCoordWidth: 640 }), plain, 1).x,
    ).toBe(0.5);
    expect(
      viewPixelsPerUnit(stageWith({ localCoordWidth: 1280 }), plain, 1).y,
    ).toBe(0.25);
  });

  it("follows the camera's zoom, so that an element stays under the pointer at any zoom", () => {
    expect(viewPixelsPerUnit(stageWith(), plain, 0.8)).toEqual({
      x: 0.8,
      y: 0.8,
    });
  });

  it("follows only the part of the zoom the element's zoomdelta says: 0 not at all, 1 all of it", () => {
    const fixed = { zoomDelta: [0, 0] } as BGElement;
    const half = { zoomDelta: [0.5, 1] } as BGElement;

    expect(viewPixelsPerUnit(stageWith(), fixed, 0.8)).toEqual({ x: 1, y: 1 });
    const split = viewPixelsPerUnit(stageWith(), half, 0.8);
    expect(split.x).toBeCloseTo(0.9, 10);
    expect(split.y).toBeCloseTo(0.8, 10);
  });

  it("halves for a hires stage, and uses the stage's xscale and yscale (doubled when written for a hires one)", () => {
    expect(viewPixelsPerUnit(stageWith({ hires: true }), plain, 1)).toEqual({
      x: 0.5,
      y: 0.5,
    });
    expect(
      viewPixelsPerUnit(stageWith({ xScale: 0.35, yScale: 0.5 }), plain, 1),
    ).toEqual({
      x: 0.35,
      y: 0.5,
    });
    expect(
      viewPixelsPerUnit(
        stageWith({ hires: true, xScale: 0.35, xScaleWritten: true }),
        plain,
        1,
      ).x,
    ).toBeCloseTo(0.35, 10);
  });

  it("reads a missing or zero scale as 1", () => {
    expect(
      viewPixelsPerUnit(stageWith({ xScale: 0, yScale: undefined }), plain, 1),
    ).toEqual({
      x: 1,
      y: 1,
    });
  });
});

describe("unitsOfView", () => {
  it("rounds to whole units, half away from zero, and a drag of less than half a unit is none", () => {
    expect(unitsOfView(10, 1)).toBe(10);
    expect(unitsOfView(2.5, 1)).toBe(3);
    expect(unitsOfView(-2.5, 1)).toBe(-3);
    expect(unitsOfView(0.4, 1)).toBe(0);
    expect(Object.is(unitsOfView(-0.4, 1), 0)).toBe(true);
  });

  it("turns view pixels into units by the unit's size", () => {
    expect(unitsOfView(10, 0.5)).toBe(20);
    expect(unitsOfView(-10, 0.8)).toBe(-13);
  });

  it("moves nothing for a unit of no size", () => {
    expect(unitsOfView(10, 0)).toBe(0);
  });
});
