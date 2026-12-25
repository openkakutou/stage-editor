import { t } from "../i18n/i18n.ts";

// The kit's own fields for a form of short values: a compact number box named
// by its `aria-label` (no room for a visible label), a select and a checkbox
// (backlog item 023). Each calls `onCommit` once a value is chosen, as the
// native `change` did.

/** A compact number field. A text that is not a whole number puts the old value back. */
export function compactNumber(options: {
  field: string;
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number | "any";
  onCommit(value: number): void;
}): HTMLElement {
  const host = document.createElement("wuik-text-input");
  host.setAttribute("type", "number");
  host.setAttribute("compact", "");
  host.setAttribute("aria-label", options.label);
  host.setAttribute("step", String(options.step ?? 1));
  if (options.min !== undefined) host.setAttribute("min", String(options.min));
  if (options.max !== undefined) host.setAttribute("max", String(options.max));
  host.setAttribute("value", String(options.value));
  host.dataset.field = options.field;
  host.addEventListener("wuik-change", (event) => {
    const text = (event as CustomEvent<{ value: string }>).detail.value;
    const parsed =
      options.step === "any" ? Number(text) : Number.parseInt(text, 10);
    if (text.trim() === "" || Number.isNaN(parsed)) {
      host.setAttribute("value", String(options.value));
      (host as HTMLElement & { value: string }).value = String(options.value);
      return;
    }
    options.onCommit(parsed);
  });
  return host;
}

/** Two short number boxes on one row with one name: the kit's `wuik-field-pair`. */
export function pairField(options: {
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

/** A kit select with a visible label; its `value` is the chosen option's. */
export function labelledSelect(options: {
  field: string;
  label: string;
  value: string;
  choices: ReadonlyArray<readonly [string, string]>;
  onCommit(value: string): void;
}): HTMLElement & { value: string } {
  const host = document.createElement("wuik-select") as HTMLElement & {
    value: string;
  };
  host.setAttribute("label", options.label);
  host.dataset.field = options.field;
  for (const [value, text] of options.choices) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    host.appendChild(option);
  }
  host.setAttribute("value", options.value);
  host.addEventListener("wuik-change", (event) => {
    options.onCommit((event as CustomEvent<{ value: string }>).detail.value);
  });
  return host;
}

/** A kit checkbox with its label. */
export function labelledCheckbox(options: {
  field: string;
  label: string;
  checked: boolean;
  onCommit(checked: boolean): void;
}): HTMLElement {
  const host = document.createElement("wuik-checkbox");
  host.setAttribute("label", options.label);
  host.dataset.field = options.field;
  if (options.checked) host.setAttribute("checked", "");
  host.addEventListener("wuik-change", (event) => {
    options.onCommit(
      (event as CustomEvent<{ checked: boolean }>).detail.checked,
    );
  });
  return host;
}

/** The kit's "?" that opens `text` on a click, a hover or the focus; `label` names it for a screen reader. */
export function helpHint(label: string, text: string): HTMLElement {
  const host = document.createElement("wuik-help-hint");
  host.setAttribute("label", label);
  host.textContent = text;
  return host;
}
