// The frames of the animation of the chosen "anim" element, in a strip under
// the stage (backlog item 023): one cell per frame with its picture and its
// time, the loop's start marked, the current frame marked while the stage
// plays. A click or the arrows choose a frame, Alt+arrows or a drag move it,
// Delete removes it, "+" adds a copy after the chosen one, and the strip folds.
import type { Command } from "@openkakutou/web-ui-kit";
import { t } from "../i18n/i18n.ts";
import type { BGElement, StageData } from "../wasm/types.ts";
import {
  animationOf,
  duplicateFrame,
  editAnimation,
  moveFrame,
  removeFrame,
} from "./animation-edits.ts";
import type { SpritePicker } from "./sprite-picker.ts";

export interface FrameStripOptions {
  stage: StageData;
  element: BGElement;
  picker?: SpritePicker;
  /** The frame chosen. */
  chosen: number;
  folded: boolean;
  /** The user chose a frame (click, arrows, after an add, a move or a removal). */
  onChoose(index: number): void;
  onFold(folded: boolean): void;
  onChange(command: Command): void;
  /** Called after every edit and undo, to draw again. */
  changed(): void;
  /** The strip had the focus before it was built again: give it back to the chosen cell. */
  restoreFocus?: boolean;
}

export interface FrameStrip {
  element: HTMLElement;
  /** Marks the frame the stage is showing, `null` for none. */
  setCurrent(index: number | null): void;
}

export function buildFrameStrip(options: FrameStripOptions): FrameStrip | null {
  const { stage, element, picker } = options;
  const number = element.actionNumber;
  const animation = animationOf(stage, number);
  if (animation === undefined) return null;
  const count = animation.frames.length;
  const chosen = Math.min(Math.max(0, options.chosen), Math.max(0, count - 1));

  const root = document.createElement("section");
  root.className = "frame-strip";
  root.dataset.folded = String(options.folded);

  const header = document.createElement("div");
  header.className = "frame-strip__header";
  const title = document.createElement("span");
  title.className = "frame-strip__title";
  title.textContent = `${t("animation.strip", "Frames")} (${count})`;
  // The keys, in a hint that opens on a click, a hover or the focus.
  const help = document.createElement("wuik-help-hint");
  help.className = "frame-strip__help";
  help.setAttribute("label", t("animation.stripHelpLabel", "Help: frames"));
  help.textContent = t(
    "animation.stripHelp",
    "Arrows choose, Alt+arrows move, Delete removes. Alt+drag on the stage moves the frame's offset.",
  );
  const fold = document.createElement("wuik-button");
  fold.setAttribute("variant", "secondary");
  fold.dataset.action = "fold-frames";
  fold.setAttribute("aria-expanded", String(!options.folded));
  fold.textContent = options.folded
    ? t("animation.stripShow", "Show frames")
    : t("animation.stripHide", "Hide frames");
  fold.addEventListener("click", () => options.onFold(!options.folded));
  const spacer = document.createElement("span");
  spacer.className = "frame-strip__spacer";
  header.append(title, help, spacer, fold);
  root.appendChild(header);

  const body = document.createElement("div");
  body.className = "frame-strip__body";
  body.hidden = options.folded;
  root.appendChild(body);

  const cells = document.createElement("ol");
  cells.className = "frame-strip__cells";
  cells.setAttribute("role", "listbox");
  cells.setAttribute("aria-orientation", "horizontal");
  cells.setAttribute("aria-label", t("animation.strip", "Frames"));
  const items: HTMLElement[] = [];
  const edit = (change: Parameters<typeof editAnimation>[4]): void =>
    editAnimation(stage, number, options.onChange, options.changed, change);

  animation.frames.forEach((frame, index) => {
    const cell = document.createElement("li");
    cell.className = "frame-strip__cell";
    cell.setAttribute("role", "option");
    cell.dataset.frameIndex = String(index);
    cell.draggable = true;
    cell.tabIndex = index === chosen ? 0 : -1;
    cell.setAttribute("aria-selected", String(index === chosen));
    cell.setAttribute(
      "aria-label",
      t("animation.stripCell", "Frame {{n}}, {{time}} ticks", {
        n: String(index + 1),
        time: String(frame.time),
      }),
    );
    if (index === chosen) cell.dataset.chosen = "";
    const picture = document.createElement("canvas");
    picture.className = "frame-strip__picture";
    picker?.drawThumbnail(picture, frame.sprite.group, frame.sprite.image);
    const time = document.createElement("span");
    time.className = "frame-strip__time";
    time.textContent = String(frame.time);
    cell.append(picture, time);
    if (index === animation.loopStart && count > 1) {
      const mark = document.createElement("span");
      mark.className = "frame-strip__loop";
      mark.textContent = "↻";
      mark.title = t("animation.loopMark", "The loop starts here");
      cell.dataset.loopStart = "";
      cell.appendChild(mark);
    }
    cell.addEventListener("click", () => options.onChoose(index));
    cell.addEventListener("dragstart", (event) => {
      event.dataTransfer?.setData("text/plain", String(index));
      if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    });
    cell.addEventListener("dragover", (event) => event.preventDefault());
    cell.addEventListener("drop", (event) => {
      event.preventDefault();
      const from = Number(event.dataTransfer?.getData("text/plain"));
      if (Number.isNaN(from) || from === index) return;
      options.onChoose(index);
      edit((draft) => moveFrame(draft, from, index));
    });
    items.push(cell);
    cells.appendChild(cell);
  });

  cells.addEventListener("keydown", (event) => {
    const step =
      event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
    if (step !== 0) {
      event.preventDefault();
      const target = chosen + step;
      if (target < 0 || target >= count) return;
      if (event.altKey) {
        options.onChoose(target);
        edit((draft) => moveFrame(draft, chosen, target));
        return;
      }
      options.onChoose(target);
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      options.onChoose(event.key === "Home" ? 0 : count - 1);
      return;
    }
    if ((event.key === "Delete" || event.key === "Backspace") && count > 1) {
      event.preventDefault();
      options.onChoose(Math.min(chosen, count - 2));
      edit((draft) => removeFrame(draft, chosen));
    }
  });

  const add = document.createElement("wuik-button");
  add.setAttribute("variant", "secondary");
  add.setAttribute("icon", "");
  add.className = "frame-strip__add";
  add.dataset.action = "strip-add-frame";
  const addName = t("animation.stripAdd", "Add a frame after the chosen one");
  add.setAttribute("aria-label", addName);
  add.setAttribute("title", addName);
  add.textContent = "+";
  add.addEventListener("click", () => {
    options.onChoose(chosen + 1);
    edit((draft) => duplicateFrame(draft, chosen));
  });

  body.append(cells, add);

  if (options.restoreFocus && !options.folded) {
    queueMicrotask(() => items[chosen]?.focus());
  }

  let current: number | null = null;
  return {
    element: root,
    setCurrent(index) {
      if (index === current) return;
      current = index;
      items.forEach((cell, at) => {
        cell.toggleAttribute("data-current", at === index);
      });
      if (index !== null) {
        items[index]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
      }
    },
  };
}
