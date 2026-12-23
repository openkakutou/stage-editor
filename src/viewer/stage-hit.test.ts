import { describe, expect, it } from "vitest";
import type { DrawCommand } from "./background-composition.ts";
import { canvasPointFromClient, pickElementAt } from "./stage-hit.ts";

function box(
  elementIndex: number,
  x: number,
  y: number,
  width: number,
  height: number,
): DrawCommand {
  return { kind: "placeholder", elementIndex, x, y, width, height };
}

describe("pickElementAt", () => {
  it("picks the layer drawn last (in front) when several cover the point", () => {
    const plan = [box(0, 0, 0, 100, 100), box(3, 10, 10, 20, 20)];

    expect(pickElementAt(plan, 15, 15)).toBe(3);
  });

  it("picks the layer behind where the one in front does not reach", () => {
    const plan = [box(0, 0, 0, 100, 100), box(3, 10, 10, 20, 20)];

    expect(pickElementAt(plan, 60, 60)).toBe(0);
  });

  it("answers null on a point no layer covers", () => {
    expect(pickElementAt([box(0, 0, 0, 10, 10)], 50, 50)).toBeNull();
  });

  it("counts the left and top edges in and the right and bottom edges out", () => {
    const plan = [box(2, 10, 10, 10, 10)];

    expect(pickElementAt(plan, 10, 10)).toBe(2);
    expect(pickElementAt(plan, 20, 20)).toBeNull();
  });
});

describe("canvasPointFromClient", () => {
  const rect = { left: 100, top: 50, width: 800, height: 600 };

  it("maps a click to canvas pixels when the canvas fills its box exactly", () => {
    expect(canvasPointFromClient(rect, 320, 240, 500, 350)).toEqual({
      x: 160,
      y: 120,
    });
  });

  it("allows for the bars of a box wider than the canvas shape (contain)", () => {
    const wide = { left: 0, top: 0, width: 1000, height: 240 };
    // 320x240 drawn contained in 1000x240: scale 1, bars of 340 each side.
    expect(canvasPointFromClient(wide, 320, 240, 340 + 100, 60)).toEqual({
      x: 100,
      y: 60,
    });
  });

  it("answers null on a bar, outside the drawn canvas", () => {
    const wide = { left: 0, top: 0, width: 1000, height: 240 };

    expect(canvasPointFromClient(wide, 320, 240, 10, 60)).toBeNull();
  });
});
