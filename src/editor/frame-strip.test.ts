import "@openkakutou/web-ui-kit";
import { CommandStack } from "@openkakutou/web-ui-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import type { BGAnimation, BGElement, StageData } from "../wasm/types.ts";
import { buildFrameStrip } from "./frame-strip.ts";
import type { SpritePicker } from "./sprite-picker.ts";

await initAppI18n();

const frame = (image: number, time: number) => ({
  sprite: { group: 0, image },
  time,
});
const fire = (): BGAnimation => ({
  frames: [frame(0, 5), frame(1, 7), frame(2, 9)],
  loopStart: 1,
});

function setup(
  options: {
    animations?: Record<string, BGAnimation> | null;
    folded?: boolean;
  } = {},
) {
  const element = { name: "fire", type: "anim", actionNumber: 3 } as BGElement;
  const stage = {
    elements: [element],
    animations:
      options.animations === undefined ? { "3": fire() } : options.animations,
  } as unknown as StageData;
  const stack = new CommandStack();
  const chosen = { index: 0 };
  const onChoose = vi.fn((index: number) => {
    chosen.index = index;
    render();
  });
  const onFold = vi.fn();
  const picker: SpritePicker = { open: vi.fn(), drawThumbnail: vi.fn() };
  const root = document.createElement("div");
  document.body.append(root);
  let strip = null as ReturnType<typeof buildFrameStrip>;
  function render(): void {
    strip = buildFrameStrip({
      stage,
      element,
      picker,
      chosen: chosen.index,
      folded: options.folded ?? false,
      onChoose,
      onFold,
      onChange: (command) => stack.push(command),
      changed: render,
    });
    root.replaceChildren(...(strip ? [strip.element] : []));
  }
  render();
  const cells = () => [
    ...root.querySelectorAll<HTMLElement>(".frame-strip__cell"),
  ];
  const key = (name: string, init: KeyboardEventInit = {}) =>
    root
      .querySelector(".frame-strip__cells")
      ?.dispatchEvent(
        new KeyboardEvent("keydown", { key: name, bubbles: true, ...init }),
      );
  const times = () => stage.animations?.["3"].frames.map((f) => f.time);
  return {
    stage,
    stack,
    root,
    cells,
    key,
    times,
    onChoose,
    onFold,
    picker,
    chosen,
    strip: () => strip,
  };
}

afterEach(() => document.body.replaceChildren());

describe("buildFrameStrip", () => {
  it("has no strip for an animation that does not exist", () => {
    expect(setup({ animations: null }).strip()).toBeNull();
  });

  it("shows one cell per frame with its picture and time, marks the loop start and the chosen frame", () => {
    const { cells, picker } = setup();

    expect(
      cells().map((c) => c.querySelector(".frame-strip__time")?.textContent),
    ).toEqual(["5", "7", "9"]);
    expect(cells().map((c) => "loopStart" in c.dataset)).toEqual([
      false,
      true,
      false,
    ]);
    expect(cells().map((c) => c.getAttribute("aria-selected"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    expect(picker.drawThumbnail).toHaveBeenCalledTimes(3);
  });

  it("is one tab stop, on the chosen cell", () => {
    const { cells } = setup();
    expect(cells().map((c) => c.tabIndex)).toEqual([0, -1, -1]);
  });

  it("chooses a frame on a click and with the arrows, and stops at the ends", () => {
    const { cells, key, onChoose } = setup();

    cells()[2].click();
    expect(onChoose).toHaveBeenLastCalledWith(2);
    key("ArrowRight");
    expect(onChoose).toHaveBeenCalledTimes(1);
    key("ArrowLeft");
    expect(onChoose).toHaveBeenLastCalledWith(1);
  });

  it("marks the frame the stage is showing", () => {
    const { cells, strip } = setup();

    strip()?.setCurrent(2);
    expect(cells().map((c) => c.hasAttribute("data-current"))).toEqual([
      false,
      false,
      true,
    ]);
    strip()?.setCurrent(null);
    expect(cells().some((c) => c.hasAttribute("data-current"))).toBe(false);
  });

  it("moves the chosen frame with Alt+arrows, as one undo step", () => {
    const { key, times, stack, onChoose } = setup();
    // frame 0 chosen
    key("ArrowRight", { altKey: true });

    expect(times()).toEqual([7, 5, 9]);
    expect(onChoose).toHaveBeenLastCalledWith(1);
    stack.undo();
    expect(times()).toEqual([5, 7, 9]);
  });

  it("moves a frame by dragging it onto another", () => {
    const { cells, times } = setup();
    const data = new Map<string, string>();
    const transfer = {
      setData: (type: string, value: string) => data.set(type, value),
      getData: (type: string) => data.get(type) ?? "",
      effectAllowed: "",
    };
    const drag = (target: HTMLElement, type: string) => {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, "dataTransfer", { value: transfer });
      target.dispatchEvent(event);
    };

    drag(cells()[0], "dragstart");
    drag(cells()[2], "drop");

    expect(times()).toEqual([7, 9, 5]);
  });

  it("removes the chosen frame with Delete and undoes it", () => {
    const { cells, key, times, stack, onChoose } = setup();
    cells()[1].click();

    key("Delete");

    expect(times()).toEqual([5, 9]);
    expect(onChoose).toHaveBeenLastCalledWith(1);
    stack.undo();
    expect(times()).toEqual([5, 7, 9]);
  });

  it("adds a copy after the chosen frame with the + button", () => {
    const { root, times, onChoose } = setup();

    root.querySelector<HTMLElement>('[data-action="strip-add-frame"]')?.click();

    expect(times()).toEqual([5, 5, 7, 9]);
    expect(onChoose).toHaveBeenLastCalledWith(1);
  });

  it("folds: the cells are hidden and the button asks to unfold", () => {
    const { root, onFold } = setup({ folded: true });

    expect(root.querySelector<HTMLElement>(".frame-strip__body")?.hidden).toBe(
      true,
    );
    root.querySelector<HTMLElement>('[data-action="fold-frames"]')?.click();
    expect(onFold).toHaveBeenCalledWith(false);
  });
});
