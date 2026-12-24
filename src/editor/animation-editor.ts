// The animation of an "anim" element, edited where the element is (backlog item
// 023): the fields of the frame chosen in the strip under the stage (sprite
// chosen among thumbnails, time, offset, flips, blend as a choice with its
// strengths), the frame the loop starts at, a new animation, the elements that
// share the action named, and a missing action said. Every edit is one undo
// step that sets the whole animation (or its absence) back.
import type { Command } from "@openkakutou/web-ui-kit";
import { t } from "../i18n/i18n.ts";
import type {
  BGAnimFrame,
  BGAnimation,
  BGElement,
  StageData,
} from "../wasm/types.ts";
import {
  animationOf,
  animationsOf,
  blankFrame,
  editAnimation,
  setAnimation,
} from "./animation-edits.ts";
import {
  compactNumber,
  labelledCheckbox,
  labelledSelect,
} from "./compact-fields.ts";
import {
  DEFAULT_STRENGTHS,
  type FrameBlend,
  type FrameBlendKind,
  formatFrameBlend,
  parseFrameBlend,
} from "./frame-blend.ts";
import type { SpritePicker } from "./sprite-picker.ts";

export interface AnimationEditorOptions {
  stage: StageData;
  element: BGElement;
  /** The frame whose fields are shown (clamped to the animation's frames). */
  frame: number;
  /** Chooses a sprite among thumbnails and paints thumbnails; without it a frame's sprite is two numbers. */
  picker?: SpritePicker;
  onChange(command: Command): void;
  /** Builds the editor again: called after every edit and undo. */
  rerender(): void;
}

/** The elements of type anim that play action `number`, but `except`. */
export function elementsSharing(
  stage: StageData,
  number: number,
  except: BGElement,
): BGElement[] {
  return (stage.elements ?? []).filter(
    (candidate) =>
      candidate !== except &&
      candidate.type === "anim" &&
      candidate.actionNumber === number,
  );
}

/** The first action number no animation and no element uses. */
export function freeActionNumber(stage: StageData): number {
  const used = new Set<number>();
  for (const key of Object.keys(stage.animations ?? {})) used.add(Number(key));
  for (const element of stage.elements ?? []) used.add(element.actionNumber);
  let number = 1;
  while (used.has(number)) number += 1;
  return number;
}

const BLEND_LABELS: Record<FrameBlendKind, [string, string]> = {
  none: ["animation.blendNone", "None"],
  add: ["animation.blendAdd", "Add"],
  add1: ["animation.blendAdd1", "Add, half"],
  addAlpha: ["animation.blendAddAlpha", "Add, with strengths"],
  sub: ["animation.blendSub", "Subtract"],
  subAlpha: ["animation.blendSubAlpha", "Subtract, with strengths"],
  other: ["animation.blendOther", "Other (as written)"],
};

/** A caption over a compact control; the control itself is named by its `aria-label`. */
function captioned(label: string, control: HTMLElement): HTMLElement {
  const wrapper = document.createElement("div");
  wrapper.className = "animation-editor__field";
  const text = document.createElement("span");
  text.setAttribute("aria-hidden", "true");
  text.textContent = label;
  wrapper.append(text, control);
  return wrapper;
}

function numberField(
  dataField: string,
  label: string,
  value: number,
  onCommit: (value: number) => void,
  limits: { min?: number; max?: number } = {},
): HTMLElement {
  return captioned(
    label,
    compactNumber({ field: dataField, label, value, onCommit, ...limits }),
  );
}

export function buildAnimationEditor(
  options: AnimationEditorOptions,
): HTMLElement {
  const { stage, element, picker } = options;
  const number = element.actionNumber;
  const root = document.createElement("section");
  root.className = "animation-editor";

  const sharing = elementsSharing(stage, number, element);
  if (sharing.length > 0) {
    const note = document.createElement("p");
    note.className = "animation-editor__sharing";
    note.textContent = t(
      "animation.sharedWith",
      "Also played by {{names}}: an edit here changes them too.",
      { names: sharing.map((other) => other.name || "?").join(", ") },
    );
    root.appendChild(note);
  }

  const animation = animationOf(stage, number);
  if (animation === undefined) {
    root.appendChild(missingNotice());
    root.appendChild(newAnimationButton());
    return root;
  }

  const index = Math.min(
    Math.max(0, options.frame),
    Math.max(0, animation.frames.length - 1),
  );
  const frame = animation.frames[index];
  const edit = (change: (draft: BGAnimation) => void): void =>
    editAnimation(stage, number, options.onChange, options.rerender, change);
  const editFrame = (change: (draft: BGAnimFrame) => void): void =>
    edit((draft) => change(draft.frames[index]));

  if (frame !== undefined) {
    const title = document.createElement("p");
    title.className = "animation-editor__frame-title";
    title.textContent = t(
      "animation.frameOf",
      "Animation {{number}} · frame {{n}} of {{count}}",
      {
        number: String(number),
        n: String(index + 1),
        count: String(animation.frames.length),
      },
    );
    root.appendChild(title);
    root.appendChild(spriteCell());
    const grid = document.createElement("div");
    grid.className = "animation-editor__grid";
    grid.append(
      numberField(
        "frame-time",
        t("animation.time", "Time (ticks)"),
        frame.time,
        (v) =>
          editFrame((draft) => {
            draft.time = v;
          }),
      ),
      numberField(
        "frame-x",
        t("animation.offsetX", "Offset X"),
        frame.offsetX ?? 0,
        (v) =>
          editFrame((draft) => {
            draft.offsetX = v;
          }),
      ),
      numberField(
        "frame-y",
        t("animation.offsetY", "Offset Y"),
        frame.offsetY ?? 0,
        (v) =>
          editFrame((draft) => {
            draft.offsetY = v;
          }),
      ),
    );
    root.appendChild(grid);
    root.appendChild(flips());
    root.appendChild(blendFields());
  }
  root.appendChild(loopSelect());
  root.appendChild(newAnimationButton());
  return root;

  function missingNotice(): HTMLElement {
    const notice = document.createElement("wuik-empty-state");
    notice.className = "animation-editor__missing";
    notice.setAttribute(
      "heading",
      t("animation.missingHeading", "Action {{number}} does not exist", {
        number: String(number),
      }),
    );
    notice.setAttribute(
      "description",
      t(
        "animation.missing",
        "No [Begin Action {{number}}] block holds this element's frames: it shows nothing.",
        { number: String(number) },
      ),
    );
    const create = document.createElement("wuik-button");
    create.slot = "actions";
    create.dataset.action = "create-animation";
    create.textContent = t("animation.create", "Create animation {{number}}", {
      number: String(number),
    });
    create.addEventListener("click", () =>
      setAnimation(
        stage,
        number,
        { frames: [blankFrame()], loopStart: 0 },
        options.onChange,
        options.rerender,
      ),
    );
    notice.appendChild(create);
    return notice;
  }

  function newAnimationButton(): HTMLElement {
    const button = document.createElement("wuik-button");
    button.setAttribute("variant", "secondary");
    button.dataset.action = "new-animation";
    button.textContent = t("animation.new", "New animation");
    button.addEventListener("click", () => {
      const fresh = freeActionNumber(stage);
      const oldNumber = element.actionNumber;
      const oldNoAction = element.noAction;
      const frames = [blankFrame()];
      options.onChange({
        do: () => {
          animationsOf(stage)[String(fresh)] = { frames, loopStart: 0 };
          element.actionNumber = fresh;
          element.noAction = false;
          options.rerender();
        },
        undo: () => {
          delete animationsOf(stage)[String(fresh)];
          element.actionNumber = oldNumber;
          element.noAction = oldNoAction;
          options.rerender();
        },
      });
    });
    return button;
  }

  function spriteCell(): HTMLElement {
    const cell = document.createElement("div");
    cell.className = "sprite-field__row";
    const thumbnail = document.createElement("canvas");
    thumbnail.className = "sprite-field__thumb";
    const value = document.createElement("span");
    value.className = "sprite-field__value";
    value.textContent = `${frame.sprite.group}, ${frame.sprite.image}`;
    const choose = document.createElement("wuik-button");
    choose.setAttribute("variant", "secondary");
    choose.dataset.action = "choose-frame-sprite";
    choose.textContent = t("picker.choose", "Choose…");
    const key = t("animation.frameN", "frame {{n}}", { n: String(index + 1) });
    choose.setAttribute(
      "aria-label",
      t("picker.chooseFor", "Choose a sprite for {{key}}", { key }),
    );
    if (picker === undefined) choose.hidden = true;
    choose.addEventListener("click", () =>
      picker?.open({
        key,
        current: frame.sprite.group < 0 ? null : { ...frame.sprite },
        onPick: (choice) =>
          editFrame((draft) => {
            draft.sprite = choice ?? { group: -1, image: -1 };
          }),
      }),
    );
    cell.append(thumbnail, value, choose);
    picker?.drawThumbnail(thumbnail, frame.sprite.group, frame.sprite.image);
    return cell;
  }

  function flips(): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "animation-editor__flips";
    wrapper.append(
      labelledCheckbox({
        field: "frame-flip-h",
        label: t("animation.flipH", "Flip horizontally"),
        checked: frame.flipH === true,
        onCommit: (checked) =>
          editFrame((draft) => {
            draft.flipH = checked;
          }),
      }),
      labelledCheckbox({
        field: "frame-flip-v",
        label: t("animation.flipV", "Flip vertically"),
        checked: frame.flipV === true,
        onCommit: (checked) =>
          editFrame((draft) => {
            draft.flipV = checked;
          }),
      }),
    );
    return wrapper;
  }

  function blendFields(): HTMLElement {
    const wrapper = document.createElement("div");
    wrapper.className = "animation-editor__blend";
    const current = parseFrameBlend(frame.blend);
    const save = (next: FrameBlend): void =>
      editFrame((draft) => {
        draft.blend = formatFrameBlend(next);
      });

    const kinds = (Object.keys(BLEND_LABELS) as FrameBlendKind[]).filter(
      // "Other" is offered only for a word Ikemen GO's table does not have.
      (kind) => kind !== "other" || current.kind === "other",
    );
    wrapper.appendChild(
      labelledSelect({
        field: "frame-blend-kind",
        label: t("animation.blend", "Transparency"),
        value: current.kind,
        choices: kinds.map(
          (kind) =>
            [kind, t(BLEND_LABELS[kind][0], BLEND_LABELS[kind][1])] as const,
        ),
        onCommit: (value) => {
          const kind = value as FrameBlendKind;
          const strengths =
            current.kind === "addAlpha" || current.kind === "subAlpha"
              ? { src: current.src, dst: current.dst }
              : DEFAULT_STRENGTHS;
          save({ ...current, ...strengths, kind });
        },
      }),
    );

    if (current.kind === "addAlpha" || current.kind === "subAlpha") {
      const strengths = document.createElement("div");
      strengths.className = "animation-editor__grid";
      strengths.append(
        numberField(
          "frame-blend-src",
          t("animation.blendSource", "Picture strength (0-255)"),
          current.src,
          (v) => save({ ...current, src: clamp(v) }),
          { min: 0, max: 255 },
        ),
        numberField(
          "frame-blend-dst",
          t("animation.blendDestination", "Behind strength (0-255)"),
          current.dst,
          (v) => save({ ...current, dst: clamp(v) }),
          { min: 0, max: 255 },
        ),
      );
      wrapper.appendChild(strengths);
    }
    if (current.kind === "other") {
      const note = document.createElement("p");
      note.className = "animation-editor__sharing";
      note.textContent = t(
        "animation.blendOtherNote",
        "Written as {{text}}: kept as it is.",
        { text: current.text },
      );
      wrapper.appendChild(note);
    }
    return wrapper;
  }

  function loopSelect(): HTMLElement {
    return labelledSelect({
      field: "loop-start",
      label: t("animation.loopStart", "Loop from frame"),
      value: String(animation?.loopStart ?? 0),
      choices: (animation?.frames ?? []).map(
        (_, at) => [String(at), String(at + 1)] as const,
      ),
      onCommit: (value) =>
        edit((draft) => {
          draft.loopStart = Number(value);
        }),
    });
  }
}

function clamp(value: number): number {
  return Math.min(255, Math.max(0, value));
}
