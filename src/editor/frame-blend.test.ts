import { describe, expect, it } from "vitest";
import { formatFrameBlend, parseFrameBlend } from "./frame-blend.ts";

describe("parseFrameBlend and formatFrameBlend", () => {
  it.each([
    ["", "none"],
    ["A", "add"],
    ["a1", "add1"],
    ["S", "sub"],
    ["AS128D64", "addAlpha"],
    ["SS200D10", "subAlpha"],
    ["SAS100D100", "other"],
  ])("reads %j as %s", (text, kind) => {
    expect(parseFrameBlend(text).kind).toBe(kind);
  });

  it("gives the strengths back, and writes them in the form Ikemen GO reads", () => {
    const blend = parseFrameBlend("AS128D64");
    expect([blend.src, blend.dst]).toEqual([128, 64]);
    expect(formatFrameBlend({ ...blend, dst: 200 })).toBe("AS128D200");
    expect(formatFrameBlend({ ...blend, kind: "subAlpha" })).toBe("SS128D64");
  });

  it("keeps a word it does not know as written", () => {
    expect(formatFrameBlend(parseFrameBlend("SAS100D100"))).toBe("SAS100D100");
  });

  it("caps a strength at 255", () => {
    expect(parseFrameBlend("AS999D0").src).toBe(255);
  });
});
