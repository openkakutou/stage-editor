// Removing an element leaves its `id` in the `ctrlID` lists of the BG
// controllers that name it. They are not edited (that would rewrite lines the
// user did not touch, and the library keeps them as written); the user is told
// how many still name the removed ids. Decision: .vibe/decisions/014.
import type { BGCtrlDef, BGElement } from "../wasm/types.ts";

export interface ControllersNamingRemoved {
  /** The removed elements' ids that some controller still names, ascending. */
  ids: number[];
  /** How many groups (`[BGCtrlDef]`) and controllers (`[BGCtrl]`) name at least one of them. */
  count: number;
}

export function controllersNamingElements(
  bgCtrlDefs: readonly BGCtrlDef[] | null | undefined,
  removed: readonly BGElement[],
): ControllersNamingRemoved {
  const removedIds = new Set<number>();
  for (const element of removed) {
    if (element.id !== undefined && element.id !== 0)
      removedIds.add(element.id);
  }
  const named = new Set<number>();
  let count = 0;
  function check(ctrlIds: readonly number[] | null | undefined): void {
    const hits = (ctrlIds ?? []).filter((id) => removedIds.has(id));
    if (hits.length === 0) return;
    count += 1;
    for (const id of hits) named.add(id);
  }
  for (const group of bgCtrlDefs ?? []) {
    check(group.ctrlIds);
    for (const controller of group.controllers ?? []) check(controller.ctrlIds);
  }
  return { ids: [...named].sort((a, b) => a - b), count };
}
