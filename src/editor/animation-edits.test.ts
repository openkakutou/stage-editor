import { describe, expect, it } from "vitest";
import type { BGAnimation } from "../wasm/types.ts";
import {
  duplicateFrame,
  frameAtTick,
  moveFrame,
  removeFrame,
  startTickOfFrame,
} from "./animation-edits.ts";

const frame = (time: number, image = 0) => ({
  sprite: { group: 0, image },
  time,
});
const animation = (times: number[], loopStart = 0): BGAnimation => ({
  frames: times.map((time, image) => frame(time, image)),
  loopStart,
});

describe("moveFrame", () => {
  it("moves a frame and keeps the loop point on its frame", () => {
    const loopFrame = animation([1, 2, 3, 4], 2);
    moveFrame(loopFrame, 2, 0);
    expect(loopFrame.frames.map((f) => f.time)).toEqual([3, 1, 2, 4]);
    expect(loopFrame.loopStart).toBe(0);

    const before = animation([1, 2, 3, 4], 2);
    moveFrame(before, 0, 3); // a frame before the loop goes after it
    expect(before.loopStart).toBe(1);

    const after = animation([1, 2, 3, 4], 1);
    moveFrame(after, 3, 0); // a frame after the loop goes before it
    expect(after.loopStart).toBe(2);
  });

  it("does nothing past either end", () => {
    const a = animation([1, 2]);
    moveFrame(a, 0, -1);
    moveFrame(a, 1, 2);
    expect(a.frames.map((f) => f.time)).toEqual([1, 2]);
  });
});

describe("removeFrame and duplicateFrame", () => {
  it("never removes the last frame, and moves the loop point with its frame", () => {
    const one = animation([5]);
    removeFrame(one, 0);
    expect(one.frames).toHaveLength(1);

    const many = animation([1, 2, 3], 2);
    removeFrame(many, 0);
    expect(many.loopStart).toBe(1);
    removeFrame(many, 1);
    expect(many.loopStart).toBe(0);
  });

  it("copies a frame after itself", () => {
    const a = animation([1, 2, 3], 2);
    duplicateFrame(a, 0);
    expect(a.frames.map((f) => f.time)).toEqual([1, 1, 2, 3]);
    expect(a.loopStart).toBe(3);
  });
});

describe("startTickOfFrame and frameAtTick (as the stage module resolves it)", () => {
  it("starts each frame after the time of those before it", () => {
    const a = animation([5, 7, 9]);
    expect([0, 1, 2].map((i) => startTickOfFrame(a, i))).toEqual([0, 5, 12]);
  });

  it("finds the frame of a tick on the first pass and in the loop", () => {
    const a = animation([5, 7, 9], 1);
    expect([0, 4, 5, 11, 12, 20].map((tick) => frameAtTick(a, tick))).toEqual([
      0, 0, 1, 1, 2, 2,
    ]);
    // After 21 ticks it loops from frame 1 (16 ticks long).
    expect(frameAtTick(a, 21)).toBe(1);
    expect(frameAtTick(a, 21 + 7)).toBe(2);
    expect(frameAtTick(a, 21 + 16)).toBe(1);
  });

  it("holds a last frame of time -1", () => {
    const a = animation([5, -1]);
    expect(frameAtTick(a, 4)).toBe(0);
    expect(frameAtTick(a, 5000)).toBe(1);
  });
});
