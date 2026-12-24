// What a row of the controllers list says: what the controller does, to what,
// and when ("Hide Fire · at tick 4", "Move Clouds · ticks 0-60, every 200"); and
// what a group says (its name, its loop, how many controllers it holds). The
// raw type stays in the form. When: a single `time` is one tick, a list is
// `start, end, loop` with an inclusive end (Ikemen GO stage.go:969-971 and
// 1829-1850, stage decision 016).
import { t } from "../i18n/i18n.ts";
import type { BGCtrl, BGCtrlDef, BGElement } from "../wasm/types.ts";
import { elementsTargeted, getParam } from "./bgctrl-model.ts";

/** Names with their counts, the most frequent first: "Fire ×12, Black ×9 and 3 more". */
export function compactNames(names: readonly string[], shown: number): string {
  const counts = new Map<string, number>();
  for (const name of names) {
    const shownName = name === "" ? t("layers.unnamed", "(unnamed)") : name;
    counts.set(shownName, (counts.get(shownName) ?? 0) + 1);
  }
  const entries = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const parts = entries
    .slice(0, shown)
    .map(([name, count]) => (count > 1 ? `${name} ×${count}` : name));
  const text = parts.join(", ");
  const more = entries.length - shown;
  if (more <= 0) return text;
  const tail = t("bgctrl.andMore", "and {{count}} more", {
    count: String(more),
  });
  return `${text} ${tail}`;
}

function numberAt(parts: readonly string[], index: number): number | null {
  const text = (parts[index] ?? "").trim();
  if (text === "") return null;
  const value = Number.parseInt(text, 10);
  return Number.isNaN(value) ? null : value;
}

/** When a controller fires, as Ikemen GO reads `time`. */
export function timingText(controller: BGCtrl): string {
  const raw = getParam(controller, "time");
  const parts = raw === null ? [String(controller.time)] : raw.split(",");
  const start = numberAt(parts, 0) ?? 0;
  const end = numberAt(parts, 1) ?? start;
  const loop = numberAt(parts, 2);
  let when = t("bgctrl.atTick", "at tick {{tick}}", { tick: String(start) });
  if (end !== start) {
    when = t("bgctrl.ticksRange", "ticks {{start}}-{{end}}", {
      start: String(start),
      end: String(end),
    });
  }
  if (loop === null) return when;
  const every = t("bgctrl.every", "every {{loop}}", { loop: String(loop) });
  return `${when}, ${every}`;
}

function valueParam(controller: BGCtrl): number {
  const raw = getParam(controller, "value");
  if (raw === null) return 0;
  const first = Number.parseFloat(raw.split(",")[0] ?? "0");
  return Number.isNaN(first) ? 0 : first;
}

function verb(controller: BGCtrl, who: string): string {
  const value = valueParam(controller);
  switch (controller.type) {
    case "visible":
      if (value !== 0) return t("bgctrl.verb.show", "Show {{who}}", { who });
      return t("bgctrl.verb.hide", "Hide {{who}}", { who });
    case "enable":
      if (value !== 0)
        return t("bgctrl.verb.enable", "Enable {{who}}", { who });
      return t("bgctrl.verb.disable", "Disable {{who}}", { who });
    case "anim":
      return t("bgctrl.verb.anim", "Play animation {{value}} on {{who}}", {
        value: String(value),
        who,
      });
    case "null":
      return t("bgctrl.verb.null", "Do nothing");
    case "palfx":
      return t("bgctrl.verb.palfx", "Colour effect on {{who}}", { who });
    case "posset":
      return t("bgctrl.verb.posset", "Place {{who}}", { who });
    case "posadd":
      return t("bgctrl.verb.posadd", "Move {{who}}", { who });
    case "remappal":
      return t("bgctrl.verb.remappal", "Remap a palette");
    case "shaderset":
      return t("bgctrl.verb.shaderset", "Shader on {{who}}", { who });
    case "sinx":
      return t("bgctrl.verb.sinx", "Sway {{who}} sideways", { who });
    case "siny":
      return t("bgctrl.verb.siny", "Sway {{who}} up and down", { who });
    case "velset":
      return t("bgctrl.verb.velset", "Set the speed of {{who}}", { who });
    case "veladd":
      return t("bgctrl.verb.veladd", "Speed up {{who}}", { who });
    default:
      return `${controller.type} ${who}`;
  }
}

function whoText(
  names: readonly string[],
  everyone: boolean,
  shown: number,
): string {
  if (everyone && names.length > 1) {
    return t("bgctrl.everyElement", "every element");
  }
  if (names.length === 0) return t("bgctrl.noElementActed", "no element");
  return compactNames(names, shown);
}

export interface ControllerDescription {
  /** The row: short. */
  text: string;
  /** The same with every name, for a title. */
  full: string;
}

export function describeController(
  controller: BGCtrl,
  group: BGCtrlDef,
  elements: readonly BGElement[],
): ControllerDescription {
  const targeted = elementsTargeted(elements, group, controller);
  const names = targeted.map((index) => (elements[index] as BGElement).name);
  const everyone = targeted.length === elements.length;
  const when = timingText(controller);
  const short = verb(controller, whoText(names, everyone, 1));
  const full = verb(controller, whoText(names, everyone, names.length));
  return { text: `${short} · ${when}`, full: `${full} · ${when}` };
}

function controllersCount(count: number): string {
  if (count === 1) return t("bgctrl.controllerOne", "1 controller");
  return t("bgctrl.controllerMany", "{{count}} controllers", {
    count: String(count),
  });
}

/** A group's row: its name, how it loops, and how many controllers it holds. */
export function describeGroup(group: BGCtrlDef, index: number): string {
  let name = group.name;
  if (name === "") {
    name = t("bgctrl.groupNumber", "Group {{n}}", { n: String(index + 1) });
  }
  const parts = [name];
  if (group.loopTime > 0) {
    parts.push(
      t("bgctrl.loopsEvery", "loops every {{loop}}", {
        loop: String(group.loopTime),
      }),
    );
  } else if (group.zeroLoopTime === true) {
    parts.push(t("bgctrl.neverFires", "never fires"));
  }
  parts.push(controllersCount((group.controllers ?? []).length));
  return parts.join(" · ");
}
