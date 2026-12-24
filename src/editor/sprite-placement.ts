// Where a layer starts when its sprite is chosen and the layer never had a
// start: seen at once, not off the screen at 0, 0. Ikemen GO draws a layer's
// sprite with its axis at the layer's start, counted from the middle of the
// view across and from the top of it down.

import { t } from "../i18n/i18n.ts";
import type {
  BGElement,
  Sprite,
  SpriteGroup,
  SpriteRef,
} from "../wasm/types.ts";

/** The start that centres the sprite across the view and puts its lower edge at the bottom of it. */
export function startToSeeSprite(
  sprite: Sprite,
  viewHeight: number,
): { x: number; y: number } {
  return {
    x: Math.round(sprite.axisX - sprite.width / 2),
    y: Math.round(viewHeight - sprite.height + sprite.axisY),
  };
}

/** A layer no start was ever given: the stage's 0, 0 (a start typed as 0, 0 reads the same). */
export function hasNoStart(el: BGElement): boolean {
  return (el.startX ?? 0) === 0 && (el.startY ?? 0) === 0;
}

const placed = new WeakMap<BGElement, { x: number; y: number }>();

export function notePlaced(
  el: BGElement,
  spot: { x: number; y: number },
): void {
  placed.set(el, spot);
}

/** The line that says the layer was placed, while it still stands where it was put; else null. */
export function placedNote(el: BGElement): HTMLElement | null {
  const spot = placed.get(el);
  if (spot === undefined || spot.x !== el.startX || spot.y !== el.startY) {
    return null;
  }
  const note = document.createElement("p");
  note.className = "sprite-field__placed";
  note.setAttribute("role", "status");
  note.textContent = t(
    "elements.placedNote",
    "Placed at {{x}}, {{y}}: drag it.",
    {
      x: String(spot.x),
      y: String(spot.y),
    },
  );
  return note;
}

/** The sprite `ref` names among the stage's sprites, or undefined. */
export function findSprite(
  groups: SpriteGroup[] | null,
  ref: SpriteRef,
): Sprite | undefined {
  for (const group of groups ?? []) {
    for (const sprite of group.sprites) {
      if (sprite.group === ref.group && sprite.image === ref.image)
        return sprite;
    }
  }
  return undefined;
}
