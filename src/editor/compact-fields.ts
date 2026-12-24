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
