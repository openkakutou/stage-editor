// The colour the game fills the view with before it draws the layers
// (`bgclearcolor`, and `debugbg`, which makes it magenta), as the preview
// paints it behind them (backlog item 029).
import type { BGdef, RGB } from "../wasm/types.ts";

const MAGENTA: RGB = { r: 255, g: 0, b: 255 };

function hex(color: RGB): string {
  const channel = (n: number) => n.toString(16).padStart(2, "0");
  return `#${channel(color.r)}${channel(color.g)}${channel(color.b)}`;
}

/**
 * The fill the stage asks for, or `null` to keep the editor's own surface.
 * The game shows black when a stage writes no colour, and the module gives
 * black for both a missing and a written one: black keeps the surface, which
 * lets the empty places of a stage read against the page.
 */
export function clearFill(bgDef: BGdef): string | null {
  if (bgDef.debugBG === true) return hex(MAGENTA);
  const color = bgDef.clearColor;
  if (color === undefined) return null;
  if (color.r === 0 && color.g === 0 && color.b === 0) return null;
  return hex(color);
}
