// The movement of an element on its own (backlog item 026): its start velocity
// per tick and a sine on each axis, the fields `velocity`, `sin.x` and `sin.y`
// of a BG element. What they do is seen in the stage: the preview plays the
// element's movement (the module resolves it at each tick).
import type { Command } from "@openkakutou/web-ui-kit";
import { t } from "../i18n/i18n.ts";
import type { BGElement, BGSine } from "../wasm/types.ts";
import { compactNumber } from "./compact-fields.ts";
import { fieldCommand } from "./field-command.ts";

/** Two short number boxes on one row with one name: the kit's `wuik-field-pair`. */
function pairField(options: {
  field: string;
  label: string;
  firstLabel: string;
  secondLabel: string;
  first: number;
  second: number;
  whole?: boolean;
  onCommit(first: number, second: number): void;
}): HTMLElement {
  const host = document.createElement("wuik-field-pair");
  host.setAttribute("label", options.label);
  host.setAttribute("first-label", options.firstLabel);
  host.setAttribute("second-label", options.secondLabel);
  host.setAttribute("step", options.whole ? "1" : "any");
  host.setAttribute("first", String(options.first));
  host.setAttribute("second", String(options.second));
  host.dataset.field = options.field;
  host.addEventListener("wuik-change", (event) => {
    const { first, second } = (
      event as CustomEvent<{ first: string; second: string }>
    ).detail;
    const a = Number(first);
    const b = Number(second);
    if (
      first.trim() === "" ||
      second.trim() === "" ||
      Number.isNaN(a) ||
      Number.isNaN(b)
    ) {
      host.setAttribute(
        "error",
        t("common.numberRequired", "{{label}} must be a number.", {
          label: options.label,
        }),
      );
      return;
    }
    host.removeAttribute("error");
    options.onCommit(a, b);
  });
  return host;
}

const NO_SINE: BGSine = { radius: 0, loopTime: 0, phase: 0 };

function sineOf(el: BGElement, axis: "sinX" | "sinY"): BGSine {
  return el[axis] ?? NO_SINE;
}

/** A sine of nothing is no key at all: it is what a file without `sin.x` reads as. */
function sineOrNull(sine: BGSine): BGSine | null {
  if (sine.radius === 0 && sine.loopTime === 0 && sine.phase === 0) return null;
  return sine;
}

/** The velocity and the two sines of `el` as fields: each edit is one undo step. */
export function buildMotionFields(
  el: BGElement,
  onChange: (command: Command) => void,
  coalesceKey: (field: string) => string,
): HTMLElement[] {
  const fields: HTMLElement[] = [];

  const velocity = pairField({
    field: "velocity",
    label: t("elements.velocityLabel", "Velocity per tick"),
    firstLabel: "X",
    secondLabel: "Y",
    first: el.velocityX ?? 0,
    second: el.velocityY ?? 0,
    onCommit: (x, y) => {
      const oldValue = { x: el.velocityX ?? 0, y: el.velocityY ?? 0 };
      const newValue = { x, y };
      if (oldValue.x === x && oldValue.y === y) return;
      const apply = (value: { x: number; y: number }): void => {
        el.velocityX = value.x;
        el.velocityY = value.y;
        velocity.setAttribute("first", String(value.x));
        velocity.setAttribute("second", String(value.y));
      };
      apply(newValue);
      onChange(
        fieldCommand({
          oldValue,
          newValue,
          apply,
          coalesceKey: coalesceKey("velocity"),
        }),
      );
    },
  });
  fields.push(velocity);

  for (const [axis, key, name] of [
    ["sinX", "sin.x", "X"],
    ["sinY", "sin.y", "Y"],
  ] as const) {
    const group = document.createElement("div");
    group.className = "elements-editor__motion-sine";
    const pair = pairField({
      field: key,
      label: t("elements.sineLabel", "Sine on {{axis}}", { axis: name }),
      firstLabel: t("elements.sineRadius", "Radius"),
      secondLabel: t("elements.sineLoop", "Ticks"),
      first: sineOf(el, axis).radius,
      second: sineOf(el, axis).loopTime,
      onCommit: (radius, loopTime) =>
        commit({ ...sineOf(el, axis), radius, loopTime: Math.round(loopTime) }),
    });
    const phase = compactNumber({
      field: `${key}.phase`,
      label: t(
        "elements.sinePhase",
        "Phase of the sine on {{axis}} (degrees)",
        {
          axis: name,
        },
      ),
      value: sineOf(el, axis).phase,
      step: "any",
      onCommit: (value) => commit({ ...sineOf(el, axis), phase: value }),
    });
    const phaseCaption = document.createElement("span");
    phaseCaption.setAttribute("aria-hidden", "true");
    phaseCaption.textContent = t("elements.sinePhaseShort", "Phase (°)");
    const phaseBox = document.createElement("div");
    phaseBox.className = "elements-editor__field";
    phaseBox.append(phaseCaption, phase);
    group.append(pair, phaseBox);
    fields.push(group);

    function commit(next: BGSine): void {
      const oldValue = el[axis] ?? null;
      const newValue = sineOrNull(next);
      if (JSON.stringify(oldValue) === JSON.stringify(newValue)) return;
      const apply = (value: BGSine | null): void => {
        el[axis] = value;
        pair.setAttribute("first", String(sineOf(el, axis).radius));
        pair.setAttribute("second", String(sineOf(el, axis).loopTime));
        (phase as HTMLElement & { value: string }).value = String(
          sineOf(el, axis).phase,
        );
      };
      apply(newValue);
      onChange(
        fieldCommand({
          oldValue,
          newValue,
          apply,
          coalesceKey: coalesceKey(key),
        }),
      );
    }
  }
  return fields;
}
