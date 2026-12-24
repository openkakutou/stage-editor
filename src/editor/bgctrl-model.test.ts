import { describe, expect, it } from "vitest";
import type { BGCtrl, BGCtrlDef, BGElement } from "../wasm/types.ts";
import {
  CONTROLLER_TYPES,
  controllersTargeting,
  elementsTargeted,
  formatLoopTime,
  formatTime,
  getParam,
  normalizeValue,
  paramSpecs,
  parseLoopTime,
  parseTime,
  setParam,
  validateParam,
} from "./bgctrl-model.ts";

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

function element(id: number | undefined, name = "e"): BGElement {
  return { name, id } as BGElement;
}

describe("controller types and their parameters (Ikemen GO stage.go bgCtrl.read, lines 911-1036 @ 54d4148a)", () => {
  it("lists the thirteen types Ikemen GO reads, and no other", () => {
    expect([...CONTROLLER_TYPES]).toEqual([
      "anim",
      "visible",
      "enable",
      "null",
      "palfx",
      "posset",
      "posadd",
      "remappal",
      "shaderset",
      "sinx",
      "siny",
      "velset",
      "veladd",
    ]);
  });

  it("gives palfx its ten keys with their value counts", () => {
    const specs = paramSpecs("palfx").map((spec) => [spec.key, spec.count]);
    expect(specs).toEqual([
      ["add", 3],
      ["mul", 3],
      ["sinadd", 4],
      ["sinmul", 4],
      ["sincolor", 2],
      ["sinhue", 2],
      ["invertall", 1],
      ["invertblend", 1],
      ["color", 1],
      ["hue", 1],
    ]);
  });

  it("gives the position and velocity types x and y, remappal source and dest, and sinx and siny one value of three", () => {
    expect(paramSpecs("posset").map((spec) => spec.key)).toEqual(["x", "y"]);
    expect(paramSpecs("veladd").map((spec) => spec.key)).toEqual(["x", "y"]);
    expect(
      paramSpecs("remappal").map((spec) => [spec.key, spec.count]),
    ).toEqual([
      ["source", 2],
      ["dest", 2],
    ]);
    expect(paramSpecs("sinx").map((spec) => [spec.key, spec.count])).toEqual([
      ["value", 3],
    ]);
    expect(paramSpecs("anim").map((spec) => spec.key)).toEqual(["value"]);
    expect(paramSpecs("null")).toEqual([]);
  });

  it("gives shaderset a name, sixteen parameters and two textures of an animation and a sprite", () => {
    const keys = paramSpecs("shaderset").map((spec) => spec.key);
    expect(keys).toHaveLength(1 + 16 + 4);
    expect(keys.slice(0, 3)).toEqual(["name", "param0", "param1"]);
    expect(keys.slice(-4)).toEqual([
      "tex1.anim",
      "tex1.spr",
      "tex2.anim",
      "tex2.spr",
    ]);
  });

  it("gives an unknown type no typed parameter", () => {
    expect(paramSpecs("futuretype")).toEqual([]);
  });
});

describe("validateParam", () => {
  it("accepts whole numbers and rejects text in an integer field", () => {
    expect(validateParam("anim", "value", "12")).toBeNull();
    expect(validateParam("anim", "value", "-3")).toBeNull();
    expect(validateParam("anim", "value", "x")).toMatch(/number/i);
    expect(validateParam("anim", "value", "1.5")).toMatch(/whole/i);
  });

  it("accepts decimals in x and y", () => {
    expect(validateParam("posadd", "x", "-1.25")).toBeNull();
    expect(validateParam("posadd", "y", "abc")).toMatch(/number/i);
  });

  it("checks the count of a list: at most the count, each part a number of the kind", () => {
    expect(validateParam("palfx", "add", "10, 20, 30")).toBeNull();
    expect(validateParam("palfx", "add", "10")).toBeNull();
    expect(validateParam("palfx", "add", "1, 2, 3, 4")).toMatch(/at most 3/i);
    expect(validateParam("palfx", "add", "1, b")).toMatch(/number/i);
    expect(validateParam("palfx", "add", "1.5")).toMatch(/whole/i);
  });

  it("reads sinx's value as an amplitude (decimal) and a whole period and time offset", () => {
    expect(validateParam("sinx", "value", "2.5, 40, 0")).toBeNull();
    expect(validateParam("sinx", "value", "2, 4.5")).toMatch(/whole/i);
  });

  it("accepts empty text (the key is taken away) and any text where the kind is text", () => {
    expect(validateParam("palfx", "add", "")).toBeNull();
    expect(validateParam("shaderset", "name", "my shader")).toBeNull();
  });

  it("does not judge a key it does not know", () => {
    expect(validateParam("anim", "whatever", "anything")).toBeNull();
  });
});

describe("params as the file holds them", () => {
  it("reads a key's raw value, or null when absent", () => {
    const c = ctrl({ params: [{ key: "x", value: "3" }] });
    expect(getParam(c, "x")).toBe("3");
    expect(getParam(c, "y")).toBeNull();
    expect(getParam(ctrl(), "x")).toBeNull();
  });

  it("changes a key where it is, adds a new one last, and takes one away with empty text", () => {
    const c = ctrl({
      params: [
        { key: "x", value: "3" },
        { key: "y", value: "4" },
      ],
    });

    setParam(c, "x", "9");
    setParam(c, "value", "1");
    setParam(c, "y", "");

    expect(c.params).toEqual([
      { key: "x", value: "9" },
      { key: "value", value: "1" },
    ]);
  });

  it("leaves params null when the last key goes", () => {
    const c = ctrl({ params: [{ key: "x", value: "3" }] });
    setParam(c, "x", "");
    expect(c.params ?? null).toBeNull();
  });
});

describe("normalizeValue", () => {
  it("takes the spaces out around the commas of a list, as the library reads it back", () => {
    expect(normalizeValue("palfx", "add", " 240 , 0,  0 ")).toBe("240,0,0");
    expect(normalizeValue("posadd", "x", " 1.5 ")).toBe("1.5");
  });

  it("leaves a text value as typed", () => {
    expect(normalizeValue("shaderset", "name", "my, shader")).toBe(
      "my, shader",
    );
  });
});

describe("time: start, end and loop", () => {
  it("shows a whole time as one number and a list as written", () => {
    expect(formatTime(ctrl({ time: 12 }))).toBe("12");
    expect(formatTime(ctrl())).toBe("");
    expect(
      formatTime(ctrl({ params: [{ key: "time", value: "5, 20, 100" }] })),
    ).toBe("5, 20, 100");
  });

  it("stores one number in time, and a list raw in params with time 0", () => {
    const c = ctrl({ time: 4 });
    expect(parseTime(c, "30")).toBeNull();
    expect(c.time).toBe(30);
    expect(parseTime(c, "5, 20, 100")).toBeNull();
    expect(c.time).toBe(0);
    expect(getParam(c, "time")).toBe("5,20,100");
    expect(parseTime(c, "7")).toBeNull();
    expect(c.time).toBe(7);
    expect(getParam(c, "time")).toBeNull();
  });

  it("refuses text, decimals, and more than three numbers", () => {
    const c = ctrl({ time: 4 });
    expect(parseTime(c, "a")).toMatch(/number/i);
    expect(parseTime(c, "1.5")).toMatch(/whole/i);
    expect(parseTime(c, "1, 2, 3, 4")).toMatch(/at most 3/i);
    expect(c.time).toBe(4);
  });
});

describe("group looptime: absent, zero written, or a number", () => {
  it("tells absent from a written zero, as Ikemen GO does", () => {
    expect(formatLoopTime(group())).toBe("");
    expect(formatLoopTime(group({ zeroLoopTime: true }))).toBe("0");
    expect(formatLoopTime(group({ loopTime: 60 }))).toBe("60");
  });

  it("parses back to the two fields", () => {
    expect(parseLoopTime("")).toEqual({ loopTime: 0, zeroLoopTime: false });
    expect(parseLoopTime("0")).toEqual({ loopTime: 0, zeroLoopTime: true });
    expect(parseLoopTime("60")).toEqual({ loopTime: 60, zeroLoopTime: false });
    expect(parseLoopTime("-1")).toBeNull();
    expect(parseLoopTime("x")).toBeNull();
  });
});

describe("which elements a controller acts on (stage decision 014: its own list, else its group's; empty or exactly [-1] is all; no id is 0)", () => {
  const elements = [
    element(undefined, "a"),
    element(3, "b"),
    element(3, "c"),
    element(7, "d"),
  ];

  it("takes the controller's own list before the group's", () => {
    const g = group({ ctrlIds: [7] });
    expect(elementsTargeted(elements, g, ctrl({ ctrlIds: [3] }))).toEqual([
      1, 2,
    ]);
    expect(elementsTargeted(elements, g, ctrl())).toEqual([3]);
  });

  it("targets every element for an empty list and for exactly [-1]", () => {
    expect(elementsTargeted(elements, group(), ctrl())).toEqual([0, 1, 2, 3]);
    expect(
      elementsTargeted(elements, group({ ctrlIds: [-1] }), ctrl()),
    ).toEqual([0, 1, 2, 3]);
  });

  it("reads 0 as the elements without an id, and a negative id among others as nothing", () => {
    expect(elementsTargeted(elements, group(), ctrl({ ctrlIds: [0] }))).toEqual(
      [0],
    );
    expect(
      elementsTargeted(elements, group(), ctrl({ ctrlIds: [-1, 7] })),
    ).toEqual([3]);
  });

  it("finds the controllers that act on an element, with their place", () => {
    const groups = [
      group({ ctrlIds: [3], controllers: [ctrl(), ctrl({ ctrlIds: [7] })] }),
      group({ controllers: [ctrl({ ctrlIds: [9] })] }),
    ];

    expect(controllersTargeting(elements, groups, 1)).toEqual([
      { group: 0, controller: 0 },
    ]);
    expect(controllersTargeting(elements, groups, 3)).toEqual([
      { group: 0, controller: 1 },
    ]);
    expect(controllersTargeting(elements, groups, 0)).toEqual([]);
  });
});
