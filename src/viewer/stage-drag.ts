// How far an element moves on the view when its `start` changes, and what a
// movement of the pointer is in `start` units: what dragging an element on the
// stage needs so that the element stays under the pointer. Pure: no DOM. The
// rule is the stage module's placement (`stage` `bg_place.go`): an element's
// position is `(start - camera * delta + controllers) * artScale`, multiplied
// by `zoom * localScale * stageScale`, where `zoom` is the camera's zoom
// followed as far as the element's `zoomdelta` says; so a unit of `start` is
// that many view pixels, whatever the element's `delta` (the parallax, which
// scales the camera's term only), its tiling or the controllers that move it
// (they add to `start`).
import type { BGElement, StageData } from "../wasm/types.ts";
import { GAME_VIEW } from "./game-view.ts";

export interface PerUnit {
  /** View pixels (of the 320 by 240 view) one unit of `startX` moves the element. */
  x: number;
  /** The same for `startY`. */
  y: number;
}

/** Ikemen GO's `bgscl`: half for a hires stage (`bg_place.go` artScale). */
function artScale(bgDef: StageData["bgDef"]): number {
  return bgDef.hires === true ? 0.5 : 1;
}

/** The stage's own scale of its art (`xscale`, `yscale`; doubled for a hires stage when written; a missing or non-positive one is 1), as the module's `DrawScale` reads it. */
function stageScale(bgDef: StageData["bgDef"]): { x: number; y: number } {
  let x = bgDef.xScale ?? 1;
  let y = bgDef.yScale ?? 1;
  if (x === 0) x = 1;
  if (y === 0) y = 1;
  if (bgDef.hires === true && bgDef.xScaleWritten === true) x *= 2;
  if (bgDef.hires === true && bgDef.yScaleWritten === true) y *= 2;
  return { x: x > 0 ? x : 1, y: y > 0 ? y : 1 };
}

/**
 * View pixels one unit of the element's `start` moves it, at camera `zoom`
 * (`bg_place.go` place and quad, stage.go:596-600).
 */
export function viewPixelsPerUnit(
  stage: StageData,
  element: BGElement,
  zoom: number,
): PerUnit {
  const { bgDef } = stage;
  const localWidth =
    bgDef.localCoordWidth > 0 ? bgDef.localCoordWidth : GAME_VIEW.width;
  const localScale = GAME_VIEW.width / localWidth;
  const delta = element.zoomDelta ?? [1, 1];
  const zoomX = zoom + (1 - zoom) * (1 - delta[0]);
  const zoomY = zoom + (1 - zoom) * (1 - delta[1]);
  const scale = stageScale(bgDef);
  const art = artScale(bgDef);
  return {
    x: art * zoomX * localScale * scale.x,
    y: art * zoomY * localScale * scale.y,
  };
}

/** Whole units for a movement of `viewPixels` where one unit is `perUnit` view pixels, rounded half away from zero (a movement that is not one unit is none). */
export function unitsOfView(viewPixels: number, perUnit: number): number {
  if (perUnit <= 0) return 0;
  const units = viewPixels / perUnit;
  const whole = Math.round(Math.abs(units));
  if (whole === 0) return 0;
  return units < 0 ? -whole : whole;
}
