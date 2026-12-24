// Tests of the forms that use the kit's `<wuik-text-input>`: the field says
// what happens to it with its own events, which a test sends the way the
// browser does (`wuik-input` while typing, `wuik-change` on leaving the field).

type KitField = HTMLElement & { value: string };

/** Types `value` into a kit field and leaves it. */
export function commitKitField(field: Element, value?: string): void {
  const host = field as KitField;
  if (value !== undefined) host.value = value;
  const detail = { value: host.value };
  host.dispatchEvent(new CustomEvent("wuik-input", { detail, bubbles: true }));
  host.dispatchEvent(new CustomEvent("wuik-change", { detail, bubbles: true }));
}

/** Types into a kit field without leaving it: `wuik-input` only. */
export function typeInKitField(field: Element, value?: string): void {
  const host = field as KitField;
  if (value !== undefined) host.value = value;
  host.dispatchEvent(
    new CustomEvent("wuik-input", {
      detail: { value: host.value },
      bubbles: true,
    }),
  );
}

/** Chooses `value` in a kit select. */
export function chooseKitOption(select: Element, value: string): void {
  const host = select as KitField;
  host.value = value;
  host.dispatchEvent(
    new CustomEvent("wuik-change", { detail: { value }, bubbles: true }),
  );
}

/** Ticks or unticks a kit checkbox the way the user does. */
export function toggleKitField(box: Element, checked: boolean): void {
  const host = box as HTMLElement & { checked: boolean };
  host.checked = checked;
  host.dispatchEvent(
    new CustomEvent("wuik-change", { detail: { checked }, bubbles: true }),
  );
}
