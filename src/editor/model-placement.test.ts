import { describe, expect, it } from "vitest";
import { type ModelBounds, placementFromBounds } from "./model-placement.ts";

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
