// What a BG controller (`[BGCtrlDef]` group and `[BGCtrl]` block) is made of,
// as Ikemen GO reads it: the types, the keys each type reads and how many
// values each holds, which elements a controller acts on, and how the raw
// `params` the stage library keeps are read and written. Pure: no DOM.
//
// Source of every key below: Ikemen GO `src/stage.go` @ 54d4148a, `bgCtrl.read`
// (lines 911-1036; the type switch is 920-969), `Stage.bgCtrlAction` (1829) and
// `runBgCtrl` (1858) for what a value does, and the `bgctrldef` / `bgctrl`
// cases of the stage loader (1686-1723) for `ctrlid` and `looptime`.
// `[BGCtrl3D]` (stage.go:1724) is not modelled by the stage library.
import type { BGCtrl, BGCtrlDef, BGElement } from "../wasm/types.ts";

/** The types `bgCtrl.read` accepts (stage.go:920-969); any other is "Invalid BGCtrl type". */
export const CONTROLLER_TYPES = [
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
] as const;

export type ControllerType = (typeof CONTROLLER_TYPES)[number];

export type ParamKind = "int" | "float" | "text";

export interface ParamSpec {
  /** The key, lowercased, as the file holds it. */
  key: string;
  /** How many values the key holds (`1` for a single value). */
  count: number;
  /** What each value is, in order; the last kind repeats. */
  kinds: readonly ParamKind[];
}

function ints(key: string, count: number): ParamSpec {
  return { key, count, kinds: ["int"] };
}

function floats(key: string, count: number): ParamSpec {
  return { key, count, kinds: ["float"] };
}

const PALFX: readonly ParamSpec[] = [
  // stage.go:988-1030
  ints("add", 3),
  ints("mul", 3),
  ints("sinadd", 4),
  ints("sinmul", 4),
  ints("sincolor", 2),
  ints("sinhue", 2),
  ints("invertall", 1),
  ints("invertblend", 1),
  floats("color", 1),
  floats("hue", 1),
];

const XY: readonly ParamSpec[] = [floats("x", 1), floats("y", 1)];

const SHADERSET: readonly ParamSpec[] = [
  // stage.go:1031-1043 (`name`, `param0`..`param15`, `tex1.anim`, `tex1.spr`...)
  { key: "name", count: 1, kinds: ["text"] },
  ...Array.from({ length: 16 }, (_, index) => floats(`param${index}`, 1)),
  ints("tex1.anim", 1),
  ints("tex1.spr", 2),
  ints("tex2.anim", 1),
  ints("tex2.spr", 2),
];

/** `value`: an amplitude, a period and a time offset (stage.go:1979-1986). */
const SIN: readonly ParamSpec[] = [
  { key: "value", count: 3, kinds: ["float", "int", "int"] },
];

const VALUE: readonly ParamSpec[] = [ints("value", 1)];

const SPECS: Record<ControllerType, readonly ParamSpec[]> = {
  anim: VALUE,
  visible: VALUE,
  enable: VALUE,
  null: [],
  palfx: PALFX,
  posset: XY,
  posadd: XY,
  remappal: [ints("source", 2), ints("dest", 2)],
  shaderset: SHADERSET,
  sinx: SIN,
  siny: SIN,
  velset: XY,
  veladd: XY,
};

/** The typed parameters of a controller type; none for a type Ikemen GO does not know. */
export function paramSpecs(type: string): readonly ParamSpec[] {
  return SPECS[type as ControllerType] ?? [];
}

const INTEGER = /^[+-]?\d+$/;
const DECIMAL = /^[+-]?(\d+\.?\d*|\.\d+)$/;

function checkValue(kind: ParamKind, text: string): string | null {
  if (kind === "text") return null;
  if (kind === "int") {
    if (INTEGER.test(text)) return null;
    if (DECIMAL.test(text)) return "A whole number is expected.";
    return "A number is expected.";
  }
  if (DECIMAL.test(text)) return null;
  return "A number is expected.";
}

/**
 * A message when `value` is not acceptable for `key` of a controller of `type`,
 * else `null`. Empty text is fine (the key is taken away); a key the type does
 * not list is not judged. Ikemen GO itself reads leniently (`abc` is 0); the
 * editor does not write what would be read as something else.
 */
export function validateParam(
  type: string,
  key: string,
  value: string,
): string | null {
  const spec = paramSpecs(type).find((candidate) => candidate.key === key);
  if (!spec) return null;
  const text = value.trim();
  if (text === "") return null;
  if (spec.kinds[0] === "text") return null;
  const parts = text.split(",").map((part) => part.trim());
  if (parts.length > spec.count) return `At most ${spec.count} values.`;
  for (const [index, part] of parts.entries()) {
    const kind =
      spec.kinds[index] ?? spec.kinds[spec.kinds.length - 1] ?? "int";
    const problem = checkValue(kind, part);
    if (problem !== null) return problem;
  }
  return null;
}

/**
 * A value as the stage library reads it back: no space around the commas of a
 * list (`240, 0, 0` would be refused at Save as `240,0,0` is what it reads), a
 * text value (a shader name) as typed.
 */
export function normalizeValue(
  type: string,
  key: string,
  value: string,
): string {
  const spec = paramSpecs(type).find((candidate) => candidate.key === key);
  const text = value.trim();
  if (spec?.kinds[0] === "text") return text;
  return text
    .split(",")
    .map((part) => part.trim())
    .join(",");
}

export function getParam(controller: BGCtrl, key: string): string | null {
  const found = (controller.params ?? []).find((param) => param.key === key);
  return found ? found.value : null;
}

/** Sets a key where the file has it, adds a new one last, and takes it away for empty text. */
export function setParam(controller: BGCtrl, key: string, value: string): void {
  const params = controller.params ?? [];
  const index = params.findIndex((param) => param.key === key);
  const text = value.trim();
  if (text === "") {
    if (index !== -1) params.splice(index, 1);
  } else if (index === -1) {
    params.push({ key, value: text });
  } else {
    (params[index] as { key: string; value: string }).value = text;
  }
  controller.params = params.length === 0 ? null : params;
}

/** The `time` of a controller as typed: one number, or the `start, end, loop` list kept raw. */
export function formatTime(controller: BGCtrl): string {
  const raw = getParam(controller, "time");
  if (raw !== null) return raw;
  return controller.time === 0 ? "" : String(controller.time);
}

/** Reads typed `time` text into the controller; a message and no change when it is not acceptable. */
export function parseTime(controller: BGCtrl, text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === "") {
    controller.time = 0;
    setParam(controller, "time", "");
    return null;
  }
  const parts = trimmed.split(",").map((part) => part.trim());
  if (parts.length > 3) return "At most 3 values.";
  for (const part of parts) {
    const problem = checkValue("int", part);
    if (problem !== null) return problem;
  }
  if (parts.length === 1) {
    controller.time = Number(parts[0]);
    setParam(controller, "time", "");
    return null;
  }
  controller.time = 0;
  setParam(controller, "time", parts.join(","));
  return null;
}

export function formatLoopTime(group: BGCtrlDef): string {
  if (group.loopTime !== 0) return String(group.loopTime);
  return group.zeroLoopTime === true ? "0" : "";
}

/** Empty is no loop, `0` is a written zero (the group never fires), a positive number loops; else `null`. */
export function parseLoopTime(
  text: string,
): { loopTime: number; zeroLoopTime: boolean } | null {
  const trimmed = text.trim();
  if (trimmed === "") return { loopTime: 0, zeroLoopTime: false };
  if (!INTEGER.test(trimmed)) return null;
  const value = Number(trimmed);
  if (value < 0) return null;
  return { loopTime: value, zeroLoopTime: value === 0 };
}

/** An element's id as controllers see it: absent is 0. */
function idOf(element: BGElement): number {
  return element.id ?? 0;
}

/**
 * The elements (by index) a controller acts on (stage decision 014, Ikemen GO
 * stage.go:1686-1723): its own `ctrlID` list, else its group's; an empty list
 * or exactly `[-1]` is every element; otherwise those whose id is listed, a
 * negative id matching nothing.
 */
export function elementsTargeted(
  elements: readonly BGElement[],
  group: BGCtrlDef,
  controller: BGCtrl,
): number[] {
  const own = controller.ctrlIds ?? [];
  const ids = own.length > 0 ? own : (group.ctrlIds ?? []);
  const everything = ids.length === 0 || (ids.length === 1 && ids[0] === -1);
  const indices: number[] = [];
  elements.forEach((element, index) => {
    if (everything || ids.includes(idOf(element))) indices.push(index);
  });
  return indices;
}

export interface ControllerPlace {
  group: number;
  controller: number;
}

/** The controllers that act on the element at `elementIndex`, in file order. */
export function controllersTargeting(
  elements: readonly BGElement[],
  groups: readonly BGCtrlDef[],
  elementIndex: number,
): ControllerPlace[] {
  const found: ControllerPlace[] = [];
  groups.forEach((group, groupIndex) => {
    (group.controllers ?? []).forEach((controller, controllerIndex) => {
      const targeted = elementsTargeted(elements, group, controller);
      if (targeted.includes(elementIndex)) {
        found.push({ group: groupIndex, controller: controllerIndex });
      }
    });
  });
  return found;
}

/** A new group: no name, no loop, no controller. */
export function blankGroup(): BGCtrlDef {
  return {
    name: "",
    ctrlIds: null,
    loopTime: 0,
    zeroLoopTime: false,
    controllers: null,
  };
}

/** A new controller of `type`, acting from tick 0 on its group's elements. */
export function blankController(type: ControllerType): BGCtrl {
  return { type, ctrlIds: null, time: 0, params: null };
}
