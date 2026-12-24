import { describe, expect, it } from "vitest";
import {
  type ModelBounds,
  findFloor,
  placementFromBounds,
} from "./model-placement.ts";

const view = { localWidth: 320, localHeight: 240, fov: 40, cameraTravel: 320 };

describe("placementFromBounds", () => {
  it("fits the model across what the camera sees with its whole travel, centred, the origin plane at the feet", () => {
    const bounds: ModelBounds = { min: [-10, 0, -4], max: [30, 12, 4] };

    const placed = placementFromBounds(bounds, view);

    // posMul = tan(20 deg) * 1 / 120; seen = (320 + 320) * posMul; width 40.
    const posMul = Math.tan((20 * Math.PI) / 180) / 120;
    const scale = (640 * posMul) / 40;
    expect(placed.scale[0]).toBeCloseTo(scale, 5);
    expect(placed.scale[1]).toBeCloseTo(scale, 5);
    // The centre (x = 10) goes to 0 across.
    expect(placed.offset[0]).toBeCloseTo(-10 * scale, 5);
    // The feet at 0.9 of the height: (120 - 216) pixels from the middle.
    expect(placed.offset[1]).toBeCloseTo(-96 * posMul, 5);
    expect(placed.offset[2]).toBe(-1);
  });

  it("puts the feet where Ikemen GO computes the ground line from the offset", () => {
    const placed = placementFromBounds(
      { min: [-1, 0, -1], max: [1, 2, 1] },
      view,
    );

    // stage.go:1523: zoffset = localH/2 - offset.y / posMul
    const posMul = (Math.tan((40 * Math.PI) / 360) * -placed.offset[2]) / 120;
    const ground = 120 - placed.offset[1] / posMul;
    expect(ground).toBeCloseTo(216, 3);
  });

  it("leaves a model of no width at Ikemen GO's own numbers", () => {
    expect(
      placementFromBounds({ min: [0, 0, 0], max: [0, 5, 0] }, view),
    ).toEqual({ offset: [0, 0, -1], scale: [1, 1, 1] });
  });
});

describe("findFloor", () => {
  // Three triangle pairs (squares) as 9 numbers a triangle: a big flat one at y 2, a small flat one at y 7, a wall.
  const square = (
    y: number,
    x0: number,
    x1: number,
    z0: number,
    z1: number,
  ) => [x0, y, z0, x1, y, z0, x1, y, z1, x0, y, z0, x1, y, z1, x0, y, z1];
  const wall = [0, 0, 0, 10, 0, 0, 10, 10, 0];

  it("is the level with the most flat area, and the width and depth of that area", () => {
    const triangles = new Float32Array([
      ...square(2, -20, 30, -10, 5),
      ...square(7, 0, 4, 0, 4),
      ...wall,
    ]);

    const floor = findFloor(triangles);

    expect(floor?.y).toBeCloseTo(2, 0);
    expect(floor?.minX).toBeCloseTo(-20, 5);
    expect(floor?.maxX).toBeCloseTo(30, 5);
    expect(floor?.minZ).toBeCloseTo(-10, 5);
    expect(floor?.maxZ).toBeCloseTo(5, 5);
  });

  it("is null for a model with nothing flat", () => {
    expect(findFloor(new Float32Array(wall))).toBeNull();
    expect(findFloor(new Float32Array())).toBeNull();
  });
});

describe("placementFromBounds with a floor found", () => {
  // The collection's thirty stages with a model (read in ikemen-quick-versus):
  // a fighter, about 100 of 240 of the view tall, stands 0.022 of the flat
  // floor's width in model units (median over the thirty; London: 440 wide, 0.0141).
  const bounds: ModelBounds = {
    min: [-10, 0, -4],
    max: [30, 12, 4],
    floor: { y: 0, minX: -10, maxX: 30, minZ: -4, maxZ: 4 },
  };

  it("sizes the model so that a fighter is 0.022 of the floor's width, as the authors of the collection did", () => {
    const placed = placementFromBounds(bounds, view);

    const visibleHeight = 2 * Math.tan((20 * Math.PI) / 180);
    const fighter = (100 / 240) * visibleHeight;
    expect(placed.scale[0]).toBeCloseTo(fighter / (0.022 * 40), 5);
    // The floor patch holds x = 0: nothing moves across.
    expect(placed.offset[0]).toBe(0);
  });

  it("centres a floor that does not hold the origin", () => {
    const away = {
      ...bounds,
      floor: { y: 0, minX: 20, maxX: 60, minZ: -4, maxZ: 4 },
    };

    const placed = placementFromBounds(away, view);

    expect(placed.offset[0]).toBeCloseTo(-40 * placed.scale[0], 3);
  });
});
