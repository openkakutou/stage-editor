// The fields of a layer that say where it is drawn, read by the library when
// it places the layers (backlog item 029): `positionlink`, which makes the layer
// follow the one before it, and `maskwindow`, the rectangle it is cut to. The
// stage shows the effect: the preview asks the library for each layer's place.
import type { Command } from "@openkakutou/web-ui-kit";
import { t } from "../i18n/i18n.ts";
import type { BGElement, BGdef } from "../wasm/types.ts";
import { helpHint, labelledCheckbox, pairField } from "./compact-fields.ts";
import { fieldCommand } from "./field-command.ts";

type MaskWindow = [number, number, number, number];

/** The box that makes a layer follow the layer before it, with its help. */
export function buildPositionLinkField(
  el: BGElement,
  onChange: (command: Command) => void,
): HTMLElement {
  const box = labelledCheckbox({
    field: "positionLink",
    label: t("elements.positionLinkLabel", "Follows the layer before it"),
    checked: el.positionLink ?? false,
    onCommit: (checked) => {
      const oldValue = el.positionLink ?? false;
      if (checked === oldValue) return;
      const apply = (value: boolean): void => {
        el.positionLink = value;
        box.toggleAttribute("checked", value);
      };
      apply(checked);
      onChange(fieldCommand({ oldValue, newValue: checked, apply }));
    },
  });
  const row = document.createElement("div");
  row.className = "elements-editor__field elements-editor__checkbox-row";
  row.append(
    box,
    helpHint(
      t("elements.positionLinkHelpLabel", "Help: follows the layer before it"),
      t(
        "elements.positionLinkHelp",
        "The layer's start is counted from the nearest layer before it that follows none, and it scrolls and moves with that layer, as if it were stuck to it. The scroll ratio of its own is then not used.",
      ),
    ),
  );
  return row;
}

/** A window the size of the stage's view: x from the middle of the screen, y from its top. */
function wholeView(bgDef: BGdef): MaskWindow {
  const width = bgDef.localCoordWidth;
  return [-width / 2, 0, width / 2, bgDef.localCoordHeight];
}

/** The box that cuts a layer to a window, and the window's two corners, shown while the box is ticked. */
export function buildMaskWindowFields(
  el: BGElement,
  bgDef: BGdef,
  onChange: (command: Command) => void,
  coalesceKey: (field: string) => string,
): HTMLElement[] {
  const current = (): MaskWindow | null => el.maskWindow ?? null;

  const box = labelledCheckbox({
    field: "maskWindowOn",
    label: t("elements.maskWindowLabel", "Cut the layer to a window"),
    checked: current() !== null,
    onCommit: (checked) => {
      const oldValue = current();
      if ((oldValue !== null) === checked) return;
      const newValue = checked ? wholeView(bgDef) : null;
      change(oldValue, newValue);
    },
  });
  const boxRow = document.createElement("div");
  boxRow.className = "elements-editor__field elements-editor__checkbox-row";
  boxRow.append(
    box,
    helpHint(
      t("elements.maskWindowHelpLabel", "Help: window"),
      t(
        "elements.maskWindowHelp",
        "Only the part of the layer inside this rectangle is drawn. The first number of each corner counts from the middle of the screen (negative is left of it), the second from the top of the screen. The right and bottom edges are left out.",
      ),
    ),
  );

  const topLeft = pairField({
    field: "maskWindow.topLeft",
    label: t("elements.maskWindowTopLeft", "Top left corner (x, y)"),
    firstLabel: "x",
    secondLabel: "y",
    first: (current() ?? [0, 0, 0, 0])[0],
    second: (current() ?? [0, 0, 0, 0])[1],
    whole: true,
    onCommit: (x, y) => {
      const window = current();
      if (window === null) return;
      commitCorner([x, y, window[2], window[3]], "maskWindow.topLeft");
    },
  });
  const bottomRight = pairField({
    field: "maskWindow.bottomRight",
    label: t("elements.maskWindowBottomRight", "Bottom right corner (x, y)"),
    firstLabel: "x",
    secondLabel: "y",
    first: (current() ?? [0, 0, 0, 0])[2],
    second: (current() ?? [0, 0, 0, 0])[3],
    whole: true,
    onCommit: (x, y) => {
      const window = current();
      if (window === null) return;
      commitCorner([window[0], window[1], x, y], "maskWindow.bottomRight");
    },
  });

  function show(window: MaskWindow | null): void {
    el.maskWindow = window;
    box.toggleAttribute("checked", window !== null);
    topLeft.hidden = window === null;
    bottomRight.hidden = window === null;
    if (window === null) return;
    topLeft.setAttribute("first", String(window[0]));
    topLeft.setAttribute("second", String(window[1]));
    bottomRight.setAttribute("first", String(window[2]));
    bottomRight.setAttribute("second", String(window[3]));
  }

  function change(
    oldValue: MaskWindow | null,
    newValue: MaskWindow | null,
    coalesceKey?: string,
  ): void {
    show(newValue);
    onChange(fieldCommand({ oldValue, newValue, apply: show, coalesceKey }));
  }

  function commitCorner(next: MaskWindow, field: string): void {
    const oldValue = current();
    if (oldValue === null) return;
    const same = next.every((value, index) => value === oldValue[index]);
    if (same) return;
    change(oldValue, next, coalesceKey(field));
  }

  show(current());
  return [boxRow, topLeft, bottomRight];
}
