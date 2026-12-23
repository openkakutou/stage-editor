import { describe, expect, it } from "vitest";
import { findLostContent } from "./save-loss.ts";

const enc = (text: string): Uint8Array => new TextEncoder().encode(text);

describe("findLostContent", () => {
  it("reports nothing when the saved file holds every comment, section and key", () => {
    const original = enc("[Info]\r\nname = A\r\n");
    const saved = enc("[Info]\nname = B\n");

    expect(findLostContent(original, saved)).toEqual({
      comments: 0,
      sections: [],
      keys: 0,
    });
  });

  it("counts comment lines the saved file no longer has, whole-line and trailing", () => {
    const original = enc(
      "; header\n[Info]\nname = A ; trailing\n;--- x\nauthor = Z\n",
    );
    const saved = enc("[Info]\nname = A\nauthor = Z\n");

    expect(findLostContent(original, saved).comments).toBe(3);
  });

  it("names a section that is gone, whatever its case or inner spacing", () => {
    const original = enc("[Info]\nname = A\n[BeginAction 9000]\n1,0, 0,0, 5\n");
    const saved = enc("[info]\nname = A\n");

    expect(findLostContent(original, saved).sections).toEqual([
      "BeginAction 9000",
    ]);
  });

  it("does not report a section that only changed case or spacing", () => {
    const original = enc("[BGDef]\nspr = a.sff\n[BG   Sky]\ntype = normal\n");
    const saved = enc("[bgdef]\nspr = a.sff\n[BG Sky]\ntype = normal\n");

    expect(findLostContent(original, saved).sections).toEqual([]);
  });

  it("counts a key of a kept section that the saved file dropped", () => {
    const original = enc(
      "[StageInfo]\nzoffset = 0\nresetBG = 1\nCustomKey = 4\n",
    );
    const saved = enc("[StageInfo]\nzoffset = 0\n");

    expect(findLostContent(original, saved).keys).toBe(2);
  });

  it("does not count the keys of a lost section twice", () => {
    const original = enc("[Music]\nbgmusic = a.mp3\nbgvolume = 5\n");
    const saved = enc("");

    expect(findLostContent(original, saved)).toEqual({
      comments: 0,
      sections: ["Music"],
      keys: 0,
    });
  });

  it("reads a Shift-JIS byte stream without failing", () => {
    const original = new Uint8Array([
      ...enc("[Info]\nname = "),
      0x83,
      0x58,
      ...enc("\n; "),
      0x82,
      0xa0,
      ...enc("\n"),
    ]);

    expect(findLostContent(original, enc("[Info]\nname = X\n")).comments).toBe(
      1,
    );
  });

  it("does not take a semicolon inside a quoted value for a comment", () => {
    const original = enc('[Info]\nauthor = "Jane; Joe"\nname = "A"\n');
    const saved = enc('[Info]\nauthor = "Jane; Joe II"\nname = "B"\n');

    expect(findLostContent(original, saved).comments).toBe(0);
  });

  it("still counts a comment that follows a quoted value", () => {
    const original = enc('[Info]\nauthor = "Jane; Joe" ; the real note\n');
    const saved = enc('[Info]\nauthor = "Jane; Joe"\n');

    expect(findLostContent(original, saved).comments).toBe(1);
  });
});
