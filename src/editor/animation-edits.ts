// The edits of an animation's frames, shared by the strip under the stage and
// the fields of the chosen frame (backlog item 023). Each is one undo step that
// sets the whole animation (or its absence) back.
import type { Command } from "@openkakutou/web-ui-kit";
import type { BGAnimFrame, BGAnimation, StageData } from "../wasm/types.ts";

export function animationsOf(stage: StageData): Record<string, BGAnimation> {
  if (stage.animations === null || stage.animations === undefined) {
    stage.animations = {};
  }
  return stage.animations;
}

export function animationOf(
  stage: StageData,
  number: number,
): BGAnimation | undefined {
  return animationsOf(stage)[String(number)];
}

export function copyOf(animation: BGAnimation): BGAnimation {
  return structuredClone(animation);
}

export function blankFrame(): BGAnimFrame {
  return { sprite: { group: 0, image: 0 }, time: 5 };
}

/**
 * One undo step that sets animation `number` to `next` (`undefined`: none).
 * `changed` is told after every do and undo, to draw again.
 */
export function setAnimation(
  stage: StageData,
  number: number,
  next: BGAnimation | undefined,
  onChange: (command: Command) => void,
  changed: () => void,
): void {
  const current = animationOf(stage, number);
  const previous = current === undefined ? undefined : copyOf(current);
  const wanted = next === undefined ? undefined : copyOf(next);
  const apply = (value: BGAnimation | undefined): void => {
    const animations = animationsOf(stage);
    if (value === undefined) {
      delete animations[String(number)];
      return;
    }
    animations[String(number)] = copyOf(value);
  };
  onChange({
    do: () => {
      apply(wanted);
      changed();
    },
    undo: () => {
      apply(previous);
      changed();
    },
  });
}

/** Edits a copy of animation `number` and saves it as one step. */
export function editAnimation(
  stage: StageData,
  number: number,
  onChange: (command: Command) => void,
  changed: () => void,
  change: (draft: BGAnimation) => void,
): void {
  const current = animationOf(stage, number);
  if (current === undefined) return;
  const draft = copyOf(current);
  change(draft);
  setAnimation(stage, number, draft, onChange, changed);
}

/** Moves frame `index` to `target`; the loop point stays on its frame. */
export function moveFrame(
  draft: BGAnimation,
  index: number,
  target: number,
): void {
  if (target < 0 || target >= draft.frames.length || target === index) return;
  const loopFrame = draft.loopStart;
  const [frame] = draft.frames.splice(index, 1);
  draft.frames.splice(target, 0, frame);
  if (loopFrame === index) {
    draft.loopStart = target;
  } else if (index < loopFrame && target >= loopFrame) {
    draft.loopStart = loopFrame - 1;
  } else if (index > loopFrame && target <= loopFrame) {
    draft.loopStart = loopFrame + 1;
  }
}

export function removeFrame(draft: BGAnimation, index: number): void {
  if (draft.frames.length <= 1) return;
  draft.frames.splice(index, 1);
  if (draft.loopStart > index) draft.loopStart -= 1;
  if (draft.loopStart >= draft.frames.length) draft.loopStart = 0;
}

/** A copy of frame `index` placed right after it (the frames after it, and the loop point, move). */
export function duplicateFrame(draft: BGAnimation, index: number): void {
  draft.frames.splice(index + 1, 0, structuredClone(draft.frames[index]));
  if (draft.loopStart > index) draft.loopStart += 1;
}

/** The tick a frame starts at on its first pass (a frame of no time takes none). */
export function startTickOfFrame(
  animation: BGAnimation,
  index: number,
): number {
  let tick = 0;
  for (let at = 0; at < index; at += 1) {
    tick += Math.max(0, animation.frames[at]?.time ?? 0);
  }
  return tick;
}

/**
 * The frame an animation shows `tick` ticks after it started, as the stage
 * module resolves it: the first pass, then the frames from the loop point;
 * a last frame of time -1 stays.
 */
export function frameAtTick(animation: BGAnimation, tick: number): number {
  const { frames } = animation;
  if (frames.length === 0) return 0;
  const last = frames.length - 1;
  const holds = frames[last].time === -1;
  const total = frames.reduce((sum, frame) => sum + Math.max(0, frame.time), 0);
  const walk = (from: number, offset: number): number => {
    let elapsed = 0;
    for (let index = from; index < frames.length; index += 1) {
      const time = frames[index].time;
      if (time <= 0) continue;
      elapsed += time;
      if (offset < elapsed) return index;
    }
    return last;
  };
  if (tick < total || holds) return walk(0, Math.max(0, tick));
  const loopTotal = frames
    .slice(animation.loopStart)
    .reduce((sum, frame) => sum + Math.max(0, frame.time), 0);
  if (loopTotal <= 0) return animation.loopStart;
  return walk(animation.loopStart, (tick - total) % loopTotal);
}
