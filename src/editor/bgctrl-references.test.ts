import { describe, expect, it } from "vitest";
import type { BGCtrlDef, BGElement } from "../wasm/types.ts";
import { controllersNamingElements } from "./bgctrl-references.ts";

function element(id: number | undefined): BGElement {
  return { name: "e", id } as BGElement;
}

const defs: BGCtrlDef[] = [
  {
    name: "1",
    ctrlIds: [12],
    loopTime: 0,
    controllers: [
      { type: "visible", ctrlIds: null, time: 0 },
      { type: "posset", ctrlIds: [12, 30], time: 5 },
      { type: "anim", ctrlIds: [30], time: 9 },
    ],
  },
  { name: "2", ctrlIds: null, loopTime: 0, controllers: null },
];

describe("controllersNamingElements", () => {
  it("counts the groups and the controllers whose ctrlID list names a removed element's id", () => {
    expect(controllersNamingElements(defs, [element(12)])).toEqual({
      ids: [12],
      count: 2,
    });
  });

  it("names only the ids that are really named", () => {
    expect(controllersNamingElements(defs, [element(12), element(99)])).toEqual(
      {
        ids: [12],
        count: 2,
      },
    );
  });

  it("ignores an element without an id (0 or absent): no controller can name it", () => {
    expect(
      controllersNamingElements(defs, [element(0), element(undefined)]),
    ).toEqual({
      ids: [],
      count: 0,
    });
  });

  it("answers nothing for a stage without BG controllers", () => {
    expect(controllersNamingElements(null, [element(12)])).toEqual({
      ids: [],
      count: 0,
    });
    expect(controllersNamingElements(undefined, [element(12)])).toEqual({
      ids: [],
      count: 0,
    });
  });
});
