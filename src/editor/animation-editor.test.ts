import "@openkakutou/web-ui-kit";
import { CommandStack } from "@openkakutou/web-ui-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import type {
  BGAnimation,
  BGElement,
  SpriteGroup,
  StageData,
} from "../wasm/types.ts";
import {
  buildAnimationEditor,
  elementsSharing,
  freeActionNumber,
} from "./animation-editor.ts";
import type { SpritePicker } from "./sprite-picker.ts";

await initAppI18n();

const frame = (group: number, image: number, time = 5) => ({
  sprite: { group, image },
  time,
});
const fire = (): BGAnimation => ({
  frames: [frame(0, 0), frame(0, 1, 7), frame(0, 2, 9)],
  loopStart: 1,
});
const anim = (name: string, actionNumber: number) =>
  ({ name, type: "anim", actionNumber }) as BGElement;

function setup(
  options: {
    animations?: Record<string, BGAnimation> | null;
    elements?: BGElement[];
    picker?: SpritePicker;
    frame?: number;
    spriteGroups?: SpriteGroup[];
  } = {},
) {
  const elements = options.elements ?? [anim("fire", 3)];
  const stage = {
    bgDef: { localCoordHeight: 240 },
    elements,
    animations:
      options.animations === undefined ? { "3": fire() } : options.animations,
  } as unknown as StageData;
  const stack = new CommandStack();
  const root = document.createElement("div");
  document.body.append(root);
  const rerender = vi.fn(() => {
    root.replaceChildren(
      buildAnimationEditor({
        stage,
        element: elements[0],
        frame: options.frame ?? 1,
        picker: options.picker,
        spriteGroups: options.spriteGroups,
        onChange: (command) => stack.push(command),
        rerender,
      }),
    );
  });
  rerender();
  const q = (selector: string) => root.querySelector<HTMLElement>(selector);
  const input = (field: string) =>
    q(`[data-field="${field}"]`) as HTMLElement & { value: string };
  /** A value chosen in a kit field: the host says so with `wuik-change`. */
  const change = (field: string, value: string) => {
    input(field).dispatchEvent(
      new CustomEvent("wuik-change", { detail: { value }, bubbles: true }),
    );
  };
  const check = (field: string, checked: boolean) => {
    input(field).dispatchEvent(
      new CustomEvent("wuik-change", { detail: { checked }, bubbles: true }),
    );
  };
  const saved = () => stage.animations?.["3"];
  return { stage, stack, root, q, input, change, check, saved, elements };
}

afterEach(() => document.body.replaceChildren());

describe("buildAnimationEditor: the fields of the chosen frame", () => {
  it("shows the chosen frame only, with its time, offset, flips and blend", () => {
    const { q, input } = setup({ frame: 2 });

    expect(q(".animation-editor__frame-title")?.textContent).toBe(
      "Animation 3 · frame 3 of 3",
    );
    expect(input("frame-time").getAttribute("value")).toBe("9");
    expect(q(".animation-editor__frame")).toBeNull();
  });

  it("edits the time as one undo step, and undo puts it back", () => {
    const { change, saved, stack } = setup();

    change("frame-time", "12");
    expect(saved()?.frames[1].time).toBe(12);
    stack.undo();
    expect(saved()?.frames[1].time).toBe(7);
    stack.redo();
    expect(saved()?.frames[1].time).toBe(12);
  });

  it("edits the offset and the flips of the chosen frame", () => {
    const { input, check, saved } = setup();

    input("frame-offset").dispatchEvent(
      new CustomEvent("wuik-change", {
        detail: { first: "-4", second: "6" },
        bubbles: true,
      }),
    );
    check("frame-flip-h", true);
    check("frame-flip-v", true);

    expect(saved()?.frames[1]).toMatchObject({
      offsetX: -4,
      offsetY: 6,
      flipH: true,
      flipV: true,
    });
    expect(saved()?.frames[0].offsetX).toBeUndefined();
  });

  it("chooses the blend among its kinds, with strengths for the two that have them", () => {
    const { change, saved, input, q } = setup();
    expect(q('[data-field="frame-blend-src"]')).toBeNull();

    change("frame-blend-kind", "addAlpha");
    expect(saved()?.frames[1].blend).toBe("AS128D128");
    change("frame-blend-src", "200");
    change("frame-blend-dst", "40");
    expect(saved()?.frames[1].blend).toBe("AS200D40");
    expect(input("frame-blend-src").getAttribute("value")).toBe("200");

    change("frame-blend-kind", "subAlpha");
    expect(saved()?.frames[1].blend).toBe("SS200D40");
    change("frame-blend-kind", "add1");
    expect(saved()?.frames[1].blend).toBe("A1");
    change("frame-blend-kind", "none");
    expect(saved()?.frames[1].blend).toBe("");
  });

  it("keeps a blend word it does not know, and says so", () => {
    const animation = fire();
    animation.frames[1].blend = "SAS100D100";
    const { q, input } = setup({ animations: { "3": animation } });

    expect(input("frame-blend-kind").value).toBe("other");
    expect(q(".animation-editor__blend")?.textContent).toContain("SAS100D100");
  });

  it("chooses the frame's sprite among thumbnails", () => {
    const open = vi.fn();
    const picker: SpritePicker = { open, drawThumbnail: vi.fn() };
    const { q, saved } = setup({ picker });

    q('[data-action="choose-frame-sprite"]')?.click();
    expect(open.mock.calls[0][0].current).toEqual({ group: 0, image: 1 });
    open.mock.calls[0][0].onPick({ group: 5, image: 3 });

    expect(saved()?.frames[1].sprite).toEqual({ group: 5, image: 3 });
    expect(picker.drawThumbnail).toHaveBeenCalled();
  });

  it("places a layer whose start was never touched when its first frame gets a sprite, in the same undo step", () => {
    const picker: SpritePicker = { open: vi.fn(), drawThumbnail: vi.fn() };
    const spriteGroups = [
      {
        index: 5,
        sprites: [
          {
            group: 5,
            image: 3,
            width: 100,
            height: 60,
            axisX: 50,
            axisY: 60,
            palette: 0,
          },
        ],
      },
    ];
    const { q, saved, stack, elements } = setup({
      picker,
      frame: 0,
      spriteGroups,
    });

    q('[data-action="choose-frame-sprite"]')?.click();
    (picker.open as ReturnType<typeof vi.fn>).mock.calls[0][0].onPick({
      group: 5,
      image: 3,
    });

    expect(saved()?.frames[0].sprite).toEqual({ group: 5, image: 3 });
    expect([elements[0].startX, elements[0].startY]).toEqual([0, 240]);
    stack.undo();
    expect([elements[0].startX ?? 0, elements[0].startY ?? 0]).toEqual([0, 0]);
    expect(saved()?.frames[0].sprite).toEqual({ group: 0, image: 0 });
  });

  it("sets the frame the loop starts at", () => {
    const { change, saved } = setup();

    change("loop-start", "2");

    expect(saved()?.loopStart).toBe(2);
  });

  it("names the other elements that play the same action", () => {
    const { q } = setup({
      elements: [anim("fire", 3), anim("fire2", 3), anim("other", 4)],
    });

    expect(q(".animation-editor__sharing")?.textContent).toContain("fire2");
    expect(q(".animation-editor__sharing")?.textContent).not.toContain("other");
    expect(
      elementsSharing(
        { elements: [anim("a", 1), anim("b", 1)] } as unknown as StageData,
        1,
        anim("c", 1),
      ),
    ).toHaveLength(2);
  });

  it("says a missing action is missing, and creates it with one frame as one undo step", () => {
    const { stage, stack, q } = setup({ animations: null });

    expect(q(".animation-editor__missing")?.getAttribute("heading")).toBe(
      "Action 3 does not exist",
    );
    q('[data-action="create-animation"]')?.click();
    expect(stage.animations?.["3"].frames).toHaveLength(1);
    expect(q(".animation-editor__missing")).toBeNull();

    stack.undo();
    expect(stage.animations?.["3"]).toBeUndefined();
    expect(q(".animation-editor__missing")).not.toBeNull();
  });

  it("makes a new animation under the first free number and points the element at it, undone in one step", () => {
    const { stage, stack, q, elements } = setup({
      elements: [anim("fire", 1)],
      animations: { "1": fire(), "2": fire() },
    });

    q('[data-action="new-animation"]')?.click();

    expect(elements[0].actionNumber).toBe(3);
    expect(stage.animations?.["3"].frames).toHaveLength(1);
    stack.undo();
    expect(elements[0].actionNumber).toBe(1);
    expect(stage.animations?.["3"]).toBeUndefined();
    expect(freeActionNumber(stage)).toBe(3);
  });
});
