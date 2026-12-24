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
