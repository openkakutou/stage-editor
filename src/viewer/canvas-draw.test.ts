import { describe, expect, it, vi } from "vitest";
import type { DrawCommand } from "./background-composition.ts";
import { defaultDrawComposition } from "./canvas-draw.ts";

function placeholder(
  elementIndex: number,
  x: number,
  y: number,
): Extract<DrawCommand, { kind: "placeholder" }> {
  return { kind: "placeholder", elementIndex, x, y, width: 20, height: 10 };
}

interface Stroke {
  lineWidth: number;
  rect: [number, number, number, number];
}

/** A canvas whose 2D context only records the rectangles stroked with a 2 px line (the selection outline; a placeholder's box is 1 px). */
function recordingCanvas(): { canvas: HTMLCanvasElement; outlines: Stroke[] } {
  const outlines: Stroke[] = [];
  const canvas = document.createElement("canvas");
  const context = {
    canvas,
    lineWidth: 1,
    fillStyle: "",
    strokeStyle: "",
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    clearRect: vi.fn(),
    setLineDash: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    strokeRect(x: number, y: number, width: number, height: number) {
      if (context.lineWidth === 2) {
        outlines.push({ lineWidth: 2, rect: [x, y, width, height] });
      }
    },
  };
  vi.spyOn(canvas, "getContext").mockReturnValue(
    context as unknown as CanvasRenderingContext2D,
  );
  return { canvas, outlines };
}

describe("defaultDrawComposition", () => {
  const plan = [
    placeholder(0, 10, 20),
    placeholder(1, 50, 60),
    placeholder(2, 90, 100),
  ];

  it("outlines every selected element and no other", () => {
    const { canvas, outlines } = recordingCanvas();

    defaultDrawComposition(canvas, plan, [0, 2], false);

    expect(outlines.map((outline) => outline.rect)).toEqual([
      [9, 19, 22, 12],
      [89, 99, 22, 12],
    ]);
  });

  it("outlines nothing when no element is selected", () => {
    const { canvas, outlines } = recordingCanvas();

    defaultDrawComposition(canvas, plan, [], false);

    expect(outlines).toEqual([]);
  });

  it("ignores a selected element the plan does not draw (a hidden layer)", () => {
    const { canvas, outlines } = recordingCanvas();

    defaultDrawComposition(canvas, plan, [1, 7], false);

    expect(outlines.map((outline) => outline.rect)).toEqual([[49, 59, 22, 12]]);
  });
});
