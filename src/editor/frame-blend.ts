// A frame's transparency as a choice with its strengths, in the words Ikemen GO
// reads (`ReadAnimFrame`, anim.go:127-175): none, add (A), add half (A1), add
// with strengths (AS<source>D<destination>), subtract (S), subtract with
// strengths (SS<source>D<destination>); any other text is kept as it is.

export type FrameBlendKind =
  | "none"
  | "add"
  | "add1"
  | "addAlpha"
  | "sub"
  | "subAlpha"
  | "other";

export interface FrameBlend {
  kind: FrameBlendKind;
  /** 0 to 255, for the two kinds with strengths. */
  src: number;
  dst: number;
  /** The text as written, for "other". */
  text: string;
}

export const DEFAULT_STRENGTHS = { src: 128, dst: 128 };

export function parseFrameBlend(field: string | undefined): FrameBlend {
  const text = (field ?? "").trim();
  const base = { src: DEFAULT_STRENGTHS.src, dst: DEFAULT_STRENGTHS.dst, text };
  const word = text.toUpperCase();
  if (word === "") return { ...base, kind: "none" };
  if (word === "A") return { ...base, kind: "add" };
  if (word === "A1") return { ...base, kind: "add1" };
  if (word === "S") return { ...base, kind: "sub" };
  const alpha = /^(AS|SS)(\d+)D(\d+)$/.exec(word);
  if (alpha) {
    return {
      ...base,
      kind: alpha[1] === "AS" ? "addAlpha" : "subAlpha",
      src: Math.min(255, Number(alpha[2])),
      dst: Math.min(255, Number(alpha[3])),
    };
  }
  return { ...base, kind: "other" };
}

export function formatFrameBlend(blend: FrameBlend): string {
  switch (blend.kind) {
    case "none":
      return "";
    case "add":
      return "A";
    case "add1":
      return "A1";
    case "sub":
      return "S";
    case "addAlpha":
      return `AS${blend.src}D${blend.dst}`;
    case "subAlpha":
      return `SS${blend.src}D${blend.dst}`;
    case "other":
      return blend.text;
  }
}
