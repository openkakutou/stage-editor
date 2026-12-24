// Copied from ../lifebar-editor/src/editor/sprite-picker.test.ts.
import "@openkakutou/web-ui-kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { SpriteGroup } from "../wasm/types.ts";
import { createSpritePicker } from "./sprite-picker.ts";

function groups(): SpriteGroup[] {
  const sprite = (group: number, image: number, width = 32, height = 32) => ({
    group,
    image,
    width,
    height,
    axisX: 0,
    palette: 0,
    axisY: 0,
  });
  return [
    { group: 0, sprites: [sprite(0, 0), sprite(0, 1)] },
    {
      group: 11,
      sprites: [sprite(11, 0), sprite(11, 1), sprite(11, 5, 634, 157)],
    },
    { group: 9000, sprites: [sprite(9000, 0, 16, 16)] },
  ] as unknown as SpriteGroup[];
}

function setup(overrides: { many?: boolean } = {}) {
  const sffBytes = new Uint8Array([1]);
  const resolved: [number, number][][] = [];
  const drawn: string[] = [];
  let sheetGroups = groups();
  if (overrides.many) {
    sheetGroups = [
      {
        group: 1,
        sprites: Array.from({ length: 130 }, (_, image) => ({
          group: 1,
          image,
          width: 8,
          height: 8,
          axisX: 0,
          palette: 0,
          axisY: 0,
        })),
      },
    ] as unknown as SpriteGroup[];
  }
  const picker = createSpritePicker({
    getSheet: () => ({ sffBytes, spriteGroups: sheetGroups }),
    resolveSpritePixels: async (_bytes, requests) => {
      resolved.push(requests.map(([g, i]) => [g, i] as [number, number]));
      return requests.map(() => ({
        ok: true as const,
        pixels: new Uint8Array(4),
        width: 1,
        height: 1,
      }));
    },
    drawPixels: (canvas) => {
      drawn.push(canvas.className);
    },
  });
  return { picker, resolved, drawn };
}

function dialog(): HTMLElement {
  const found = document.querySelector<HTMLElement>(".sprite-picker");
  if (found === null) throw new Error("no picker open");
  return found;
}

function rows(): HTMLElement[] {
  return Array.from(
    dialog().querySelectorAll<HTMLElement>("wuik-list-row.sprite-picker__item"),
  ).filter((row) => !row.hidden);
}

function labels(): string[] {
  return rows().map((row) => row.dataset.typeahead ?? "");
}

function search(value: string): void {
  dialog()
    .querySelector(".sprite-picker__search")
    ?.dispatchEvent(
      new CustomEvent("wuik-input", { detail: { value }, bubbles: true }),
    );
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
}

afterEach(() => {
  document.body.replaceChildren();
});

describe("createSpritePicker", () => {
  it("lists the sheet's sprites after a none row, each with its number and size, and has the dialog open", async () => {
    const { picker } = setup();

    picker.open({ key: "p1.bg0.spr", current: null, onPick: () => {} });
    await settle();

    expect(labels()).toEqual([
      "none",
      "0, 0 (32×32)",
      "0, 1 (32×32)",
      "11, 0 (32×32)",
      "11, 1 (32×32)",
      "11, 5 (634×157)",
      "9000, 0 (16×16)",
    ]);
    expect(dialog().closest("wuik-dialog")?.hasAttribute("open")).toBe(true);
  });

  it("decodes the thumbnails of the rows shown in one batch, and paints each", async () => {
    const { picker, resolved, drawn } = setup();

    picker.open({ key: "k", current: null, onPick: () => {} });
    await settle();

    expect(resolved).toHaveLength(1);
    expect(resolved[0]).toEqual([
      [0, 0],
      [0, 1],
      [11, 0],
      [11, 1],
      [11, 5],
      [9000, 0],
    ]);
    expect(drawn).toHaveLength(6);
  });

  it("searches by the numbers typed: a group, a group and an image, with a comma or a space", async () => {
    const { picker } = setup();
    picker.open({ key: "k", current: null, onPick: () => {} });
    await settle();

    // The none row stays: it is how a field is emptied.
    search("11");
    expect(labels()).toEqual([
      "none",
      "11, 0 (32×32)",
      "11, 1 (32×32)",
      "11, 5 (634×157)",
    ]);
    // The first number starts a group's number: "1" is group 11 too.
    search("1");
    expect(labels()).toEqual([
      "none",
      "11, 0 (32×32)",
      "11, 1 (32×32)",
      "11, 5 (634×157)",
    ]);
    search("11,5");
    expect(labels()).toEqual(["none", "11, 5 (634×157)"]);
    search("11 1");
    expect(labels()).toEqual(["none", "11, 1 (32×32)"]);
    search("zzz");
    expect(labels()).toEqual(["none"]);
    search("");
    expect(labels()).toHaveLength(7);
  });

  it("tells how many sprites match, and when none does", async () => {
    const { picker } = setup();
    picker.open({ key: "k", current: null, onPick: () => {} });
    await settle();

    search("11");
    expect(dialog().querySelector(".sprite-picker__status")?.textContent).toBe(
      "3 sprites match.",
    );
    search("zzz");
    expect(dialog().querySelector(".sprite-picker__status")?.textContent).toBe(
      "No sprite matches “zzz”.",
    );
  });

  it("picks a sprite with a click, tells the caller its group and image, and closes", async () => {
    const { picker } = setup();
    const onPick = vi.fn();
    picker.open({ key: "k", current: null, onPick });
    await settle();

    rows()[4].shadowRoot?.querySelector("button")?.click();

    expect(onPick).toHaveBeenCalledExactlyOnceWith({ group: 11, image: 1 });
    expect(dialog().closest("wuik-dialog")?.hasAttribute("open")).toBe(false);
  });

  it("picks none with the first row", async () => {
    const { picker } = setup();
    const onPick = vi.fn();
    picker.open({ key: "k", current: { group: 11, image: 0 }, onPick });
    await settle();

    rows()[0].shadowRoot?.querySelector("button")?.click();

    expect(onPick).toHaveBeenCalledExactlyOnceWith(null);
  });

  it("marks the sprite the field holds, which is the tab stop to start from", async () => {
    const { picker } = setup();
    picker.open({
      key: "k",
      current: { group: 11, image: 1 },
      onPick: () => {},
    });
    await settle();

    const selected = rows().filter((row) => row.hasAttribute("selected"));
    expect(selected.map((row) => row.dataset.typeahead)).toEqual([
      "11, 1 (32×32)",
    ]);
  });

  it("shows a page of sprites at a time and more on demand, decoding only what is shown", async () => {
    const { picker, resolved } = setup({ many: true });
    picker.open({ key: "k", current: null, onPick: () => {} });
    await settle();

    expect(rows()).toHaveLength(1 + 48);
    expect(resolved[0]).toHaveLength(48);
    dialog().querySelector<HTMLElement>(".sprite-picker__more")?.click();
    await settle();

    expect(rows()).toHaveLength(1 + 96);
    expect(resolved[1]).toHaveLength(48);
  });

  it("names the field in its heading, and says so when no sheet is loaded", async () => {
    const picker = createSpritePicker({ getSheet: () => null });
    picker.open({ key: "p1.bg0.spr", current: null, onPick: () => {} });
    await settle();

    expect(dialog().textContent).toContain(
      "Load a sprite sheet to assign a sprite here.",
    );
  });

  it("paints a thumbnail of one sprite for a field, with the same decode", async () => {
    const { picker, resolved, drawn } = setup();
    const canvas = document.createElement("canvas");

    picker.drawThumbnail(canvas, 11, 5);
    await settle();

    expect(resolved).toEqual([[[11, 5]]]);
    expect(drawn).toHaveLength(1);
  });

  it("leaves a thumbnail empty, quietly, for a sprite that cannot be decoded", async () => {
    const picker = createSpritePicker({
      getSheet: () => ({
        sffBytes: new Uint8Array([1]),
        spriteGroups: groups(),
      }),
      resolveSpritePixels: async (_b, requests) =>
        requests.map(() => ({ ok: false as const, error: "bad" })),
      drawPixels: () => {
        throw new Error("must not draw");
      },
    });
    const canvas = document.createElement("canvas");

    picker.drawThumbnail(canvas, 11, 5);
    await settle();

    expect(canvas.width).toBe(300);
  });
});
