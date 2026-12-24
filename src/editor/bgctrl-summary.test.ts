import { describe, expect, it } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import type { BGCtrl, BGCtrlDef, BGElement } from "../wasm/types.ts";
import {
  compactNames,
  describeController,
  describeGroup,
  timingText,
} from "./bgctrl-summary.ts";

function ctrl(overrides: Partial<BGCtrl> = {}): BGCtrl {
  return {
    type: "visible",
    ctrlIds: null,
    time: 0,
    params: null,
    ...overrides,
  };
}

function group(overrides: Partial<BGCtrlDef> = {}): BGCtrlDef {
  return {
    name: "",
    ctrlIds: null,
    loopTime: 0,
    controllers: null,
    ...overrides,
  };
}

function element(id: number, name: string): BGElement {
  return { name, id } as BGElement;
}

describe("compactNames", () => {
  it("counts equal names, most first, and says how many more there are", () => {
    const names = [
      ...Array(9).fill("Black"),
      ...Array(12).fill("Fire"),
      "Ray",
      "Hue",
      "Back",
    ];
    expect(compactNames(names, 2)).toBe("Fire ×12, Black ×9 and 3 more");
  });

  it("writes a name met once as it is, and all of them when they fit", () => {
    expect(compactNames(["sky", "cloud"], 4)).toBe("sky, cloud");
    expect(compactNames([], 4)).toBe("");
  });

  it("names an unnamed element", () => {
    expect(compactNames([""], 4)).toBe("(unnamed)");
  });
});

describe("timingText (Ikemen GO stage.go:969-971, 1829-1850: a single time is one tick, the end is inclusive)", () => {
  it("reads one number as that tick, a pair as a window and a third number as the loop", () => {
    expect(timingText(ctrl({ time: 4 }))).toBe("at tick 4");
    expect(timingText(ctrl())).toBe("at tick 0");
    expect(timingText(ctrl({ params: [{ key: "time", value: "0,60" }] }))).toBe(
      "ticks 0-60",
    );
    expect(
      timingText(ctrl({ params: [{ key: "time", value: "0,60,200" }] })),
    ).toBe("ticks 0-60, every 200");
  });

  it("leaves out the part a list leaves empty", () => {
    expect(
      timingText(ctrl({ params: [{ key: "time", value: "5,,100" }] })),
    ).toBe("at tick 5, every 100");
  });
});

describe("describeController", () => {
  const elements = [
    ...Array.from({ length: 12 }, () => element(1, "Fire")),
    ...Array.from({ length: 9 }, () => element(2, "Black")),
    element(3, "Clouds"),
  ];

  it("says what it does and on what, with when", async () => {
    await initAppI18n();
    const hide = describeController(
      ctrl({ ctrlIds: [3], time: 4, params: [{ key: "value", value: "0" }] }),
      group(),
      elements,
    );
    expect(hide.text).toBe("Hide Clouds · at tick 4");

    const move = describeController(
      ctrl({
        type: "posadd",
        ctrlIds: [3],
        params: [{ key: "time", value: "0,60,200" }],
      }),
      group(),
      elements,
    );
    expect(move.text).toBe("Move Clouds · ticks 0-60, every 200");
  });

  it("shows when value is not 0, and enables or disables", () => {
    const show = describeController(
      ctrl({ ctrlIds: [3], params: [{ key: "value", value: "1" }] }),
      group(),
      elements,
    );
    expect(show.text).toBe("Show Clouds · at tick 0");
    const off = describeController(
      ctrl({
        type: "enable",
        ctrlIds: [3],
        params: [{ key: "value", value: "0" }],
      }),
      group(),
      elements,
    );
    expect(off.text).toBe("Disable Clouds · at tick 0");
  });

  it("names the group's elements when the controller has no list, and every element when nothing is listed", () => {
    expect(
      describeController(
        ctrl({ type: "posset" }),
        group({ ctrlIds: [3] }),
        elements,
      ).text,
    ).toBe("Place Clouds · at tick 0");
    expect(
      describeController(ctrl({ type: "posset" }), group(), elements).text,
    ).toBe("Place every element · at tick 0");
  });

  it("keeps the row short and gives the full text for a title", () => {
    const row = describeController(
      ctrl({ ctrlIds: [1, 2, 3], time: 4 }),
      group(),
      [...elements, element(4, "Sky")],
    );
    expect(row.text).toBe("Hide Fire ×12 and 2 more · at tick 4");
    expect(row.full).toBe("Hide Fire ×12, Black ×9, Clouds · at tick 4");
  });

  it("falls back to the raw type for a type it has no sentence for", () => {
    expect(
      describeController(
        ctrl({ type: "wobble", ctrlIds: [3] }),
        group(),
        elements,
      ).text,
    ).toBe("wobble Clouds · at tick 0");
  });

  it("speaks French", async () => {
    const i18n = await initAppI18n();
    await i18n.changeLanguage("fr");
    const row = describeController(
      ctrl({
        type: "posadd",
        ctrlIds: [3],
        params: [{ key: "time", value: "0,60,200" }],
      }),
      group(),
      elements,
    );
    expect(row.text).toBe("Déplacer Clouds · ticks 0-60, toutes les 200");
    await i18n.changeLanguage("en");
  });
});

describe("describeGroup", () => {
  it("says its name, its loop time and how many controllers it holds", () => {
    expect(
      describeGroup(
        group({ name: "wind", loopTime: 201, controllers: [ctrl(), ctrl()] }),
        0,
      ),
    ).toBe("wind · loops every 201 · 2 controllers");
  });

  it("numbers a group with no name, and says nothing of a loop it does not have", () => {
    expect(describeGroup(group({ controllers: [ctrl()] }), 4)).toBe(
      "Group 5 · 1 controller",
    );
    expect(describeGroup(group(), 0)).toBe("Group 1 · 0 controllers");
  });

  it("says a written 0 never fires", () => {
    expect(describeGroup(group({ name: "x", zeroLoopTime: true }), 0)).toBe(
      "x · never fires · 0 controllers",
    );
  });
});
