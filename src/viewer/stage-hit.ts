// Which element a click on the drawn stage means, and where a click is on the
// canvas. Pure: no DOM. This file is this app's own (the viewer has no
// selection by click), the drawing it reads is copied from the viewer.
import type { DrawCommand } from "./background-composition.ts";

/** The element drawn on top at a canvas point, or `null`. A box owns its left and top edges. */
export function pickElementAt(
  plan: readonly DrawCommand[],
  x: number,
  y: number,
): number | null {
  for (let index = plan.length - 1; index >= 0; index -= 1) {
    const command = plan[index] as DrawCommand;
    const inside =
      x >= command.x &&
      x < command.x + command.width &&
      y >= command.y &&
      y < command.y + command.height;
    if (inside) return command.elementIndex;
  }
  return null;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * A click position as a canvas pixel, for a canvas drawn "contain" in `box`
 * (the largest size of its shape that fits, centred); `null` on a bar.
 */
export function canvasPointFromClient(
  box: Box,
  canvasWidth: number,
  canvasHeight: number,
  clientX: number,
  clientY: number,
): { x: number; y: number } | null {
  const scale = Math.min(box.width / canvasWidth, box.height / canvasHeight);
  if (scale <= 0) return null;
  const drawnWidth = canvasWidth * scale;
  const drawnHeight = canvasHeight * scale;
  const x = (clientX - box.left - (box.width - drawnWidth) / 2) / scale;
  const y = (clientY - box.top - (box.height - drawnHeight) / 2) / scale;
  if (x < 0 || y < 0 || x >= canvasWidth || y >= canvasHeight) return null;
  return { x, y };
}
