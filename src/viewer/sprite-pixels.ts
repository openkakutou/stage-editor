// Copied from ../lifebar-editor/src/viewer/sprite-browser.ts (`defaultDrawPixels`, decisions 013/018).

/**
 * Paints decoded RGBA pixels on a canvas at their own size. jsdom has no 2D
 * context: the call leaves the canvas empty there.
 */
export function drawSpritePixels(
  canvas: HTMLCanvasElement,
  pixels: Uint8Array,
  width: number,
  height: number,
): void {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.putImageData(
    new ImageData(new Uint8ClampedArray(pixels), width, height),
    0,
    0,
  );
}
