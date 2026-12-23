import { describe, expect, it, vi } from "vitest";
import type { BGElement, DrawnLayer, StageData } from "../wasm/types.ts";
import { INITIAL_VISIBILITY } from "./layer-visibility.ts";
import {
  type StagePreviewOptions,
  renderStagePreview,
} from "./stage-preview.ts";

function element(overrides: Partial<BGElement> = {}): BGElement {
  return {
    name: "sky",
    type: "normal",
    sprite: { group: 0, image: 0 },
    actionNumber: 0,
    layerNo: 0,
    startX: 0,
    startY: 0,
    deltaX: 1,
    deltaY: 1,
    tileX: 0,
    tileY: 0,
    tileSpacingX: 0,
    tileSpacingY: 0,
    scaleStartX: 1,
    scaleStartY: 1,
    xScaleTop: 1,
    xScaleBottom: 1,
    ...overrides,
  };
}

function stage(elements: BGElement[]): StageData {
  return {
    name: "t",
    author: "",
    bgDef: {
      spriteFile: "a.sff",
      localCoordWidth: 320,
      localCoordHeight: 240,
      zOffset: 0,
      zoomOut: 1,
      zoomIn: 1,
      modelFile: "",
      near: 0,
      far: 0,
      fov: 0,
      yShift: 0,
      tension: 0,
    },
    elements,
    cameraBounds: { left: 0, right: 0, high: 0, low: 0 },
    stageBoundaries: { left: 0, right: 0, topBound: 0, bottomBound: 0 },
    model: {
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      scaleX: 0,
      scaleY: 0,
      scaleZ: 0,
      environment: "",
      environmentIntensity: 0,
    },
    scaling: {
      depthToScreen: 0,
      topZ: 0,
      bottomZ: 0,
      topScale: 0,
      bottomScale: 0,
    },
    playerStartZ: { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0, p7: 0, p8: 0 },
  } as StageData;
}

function layerFor(index: number, x: number): DrawnLayer {
  return {
    index,
    group: 0,
    image: 0,
    placeholder: false,
    placement: {
      drawn: true,
      x,
      y: 0,
      width: 10,
      height: 10,
      bottomX: x,
      bottomWidth: 10,
      firstX: x,
      countX: 1,
      stepX: 10,
      bottomStepX: 10,
      firstY: 0,
      countY: 1,
      stepY: 10,
      clipX: 0,
      clipY: 0,
      clipW: 320,
      clipH: 240,
    },
    blend: { mode: "none", src: 255, dst: 0, masked: true },
  };
}

function fakes() {
  const openedWith: string[] = [];
  const closed: number[] = [];
  let nextHandle = 1;
  const drawComposition = vi.fn();
  const options: StagePreviewOptions = {
    loadSpriteSheet: vi.fn().mockResolvedValue({
      ok: true,
      spriteGroups: [
        {
          index: 0,
          sprites: [
            {
              group: 0,
              image: 0,
              width: 1,
              height: 1,
              axisX: 0,
              axisY: 0,
              palette: 0,
            },
            {
              group: 1,
              image: 2,
              width: 1,
              height: 1,
              axisX: 0,
              axisY: 0,
              palette: 0,
            },
          ],
        },
      ],
    }),
    resolveSpritePixels: vi.fn(async (_sff, requests) =>
      requests.map(() => ({
        ok: true as const,
        pixels: new Uint8Array(4),
        width: 1,
        height: 1,
      })),
    ),
    openStage: vi.fn(async (data: StageData) => {
      openedWith.push(JSON.stringify(data.elements));
      const handle = nextHandle;
      nextHandle += 1;
      return { ok: true as const, handle };
    }),
    setStageSprites: vi.fn().mockResolvedValue({ ok: true }),
    drawStage: vi.fn(async () => ({
      ok: true as const,
      layers: [layerFor(0, 5)],
    })),
    closeStage: vi.fn(async (handle: number) => {
      closed.push(handle);
      return { ok: true as const };
    }),
    drawComposition,
  };
  return { options, openedWith, closed, drawComposition };
}

describe("renderStagePreview", () => {
  it("draws the layers the module places, back to front, on a canvas", async () => {
    const { options, drawComposition } = fakes();
    const root = document.createElement("div");

    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    expect(root.querySelector("canvas")).not.toBeNull();
    const plan = drawComposition.mock.calls.at(-1)?.[1];
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatchObject({
      kind: "sprite",
      elementIndex: 0,
      x: 5,
      width: 10,
    });
  });

  it("gives the module the stage as edited and frees the one it had, on refresh", async () => {
    const { options, openedWith, closed } = fakes();
    const root = document.createElement("div");
    const data = stage([element()]);
    const preview = renderStagePreview(root, data, new Uint8Array(1), options);
    await preview.idle();

    const first = data.elements as BGElement[];
    (first[0] as BGElement).startX = 50;
    preview.refresh();
    await preview.idle();

    expect(openedWith).toHaveLength(2);
    expect(JSON.parse(openedWith[1] as string)[0].startX).toBe(50);
    expect(closed).toEqual([1]);
  });

  it("decodes only the sprite an edit made new", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const data = stage([element()]);
    const preview = renderStagePreview(root, data, new Uint8Array(1), options);
    await preview.idle();

    const edited = (data.elements as BGElement[])[0] as BGElement;
    edited.sprite = { group: 1, image: 2 };
    preview.refresh();
    await preview.idle();

    const calls = (options.resolveSpritePixels as ReturnType<typeof vi.fn>).mock
      .calls;
    expect(calls.at(-1)?.[1]).toEqual([[1, 2]]);
  });

  it("leaves out a hidden layer", async () => {
    const { options, drawComposition } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    preview.setVisibility({ hidden: new Set([0]), alone: null });
    await preview.idle();

    expect(drawComposition.mock.calls.at(-1)?.[1]).toEqual([]);
    preview.setVisibility(INITIAL_VISIBILITY);
    await preview.idle();
    expect(drawComposition.mock.calls.at(-1)?.[1]).toHaveLength(1);
  });

  it("outlines the selected element", async () => {
    const { options, drawComposition } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    preview.setSelected(0);
    await preview.idle();

    expect(drawComposition.mock.calls.at(-1)?.[2]).toBe(0);
  });

  it("reports the element under a click on the stage", async () => {
    const { options } = fakes();
    const onSelect = vi.fn();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      {
        ...options,
        onSelect,
      },
    );
    await preview.idle();
    const canvas = root.querySelector("canvas") as HTMLCanvasElement;
    canvas.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: canvas.width,
        height: canvas.height,
      }) as DOMRect;

    canvas.dispatchEvent(new MouseEvent("click", { clientX: 8, clientY: 4 }));

    expect(onSelect).toHaveBeenCalledWith(0);
  });

  it("says so when the stage has no element and no model", async () => {
    const { options } = fakes();
    const root = document.createElement("div");

    renderStagePreview(root, stage([]), new Uint8Array(1), options);

    expect(root.querySelector(".stage-preview__empty")).not.toBeNull();
  });

  it("draws an empty stage when the module places no layer at all (it answers null for none)", async () => {
    const { options, drawComposition } = fakes();
    options.drawStage = vi.fn(async () => ({
      ok: true as const,
      layers: null as unknown as DrawnLayer[],
    }));
    const root = document.createElement("div");

    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    expect(drawComposition).toHaveBeenCalled();
    expect(drawComposition.mock.calls.at(-1)?.[1]).toEqual([]);
  });

  it("says nothing can be drawn yet when no element places a layer, and takes the note away once one does", async () => {
    const { options } = fakes();
    const drawStage = vi.fn();
    drawStage.mockResolvedValueOnce({ ok: true, layers: [] });
    drawStage.mockResolvedValue({ ok: true, layers: [layerFor(0, 5)] });
    options.drawStage = drawStage;
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    const note = root.querySelector<HTMLElement>(".stage-preview__empty");
    expect(note?.hidden).toBe(false);
    expect(note?.textContent).toMatch(/nothing to draw/i);
    // The empty canvas gives its room to the note (a canvas that stays takes all the height and pushes the note out of sight).
    expect(root.querySelector<HTMLElement>("canvas")?.hidden).toBe(true);

    preview.refresh();
    await preview.idle();
    expect(note?.hidden).toBe(true);
    expect(root.querySelector<HTMLElement>("canvas")?.hidden).toBe(false);
  });

  it("for a 3D stage with no 2D layer, says so and offers a button that opens the 3D section", async () => {
    const { options } = fakes();
    const openModelSection = vi.fn();
    const root = document.createElement("div");
    const model = stage([]);
    model.bgDef.modelFile = "city.glb";

    renderStagePreview(root, model, new Uint8Array(1), {
      ...options,
      onOpenModelSection: openModelSection,
    });

    const button = root.querySelector<HTMLElement>(
      '[data-action="open-model-section"]',
    );
    expect(button).not.toBeNull();
    expect(root.querySelector(".stage-preview__empty")?.textContent).toMatch(
      /3D model/,
    );
    button?.click();
    expect(openModelSection).toHaveBeenCalledTimes(1);
  });

  it("shows no such button for a stage with no model", () => {
    const { options } = fakes();
    const root = document.createElement("div");

    renderStagePreview(root, stage([]), new Uint8Array(1), {
      ...options,
      onOpenModelSection: vi.fn(),
    });

    expect(
      root.querySelector<HTMLElement>('[data-action="open-model-section"]')
        ?.hidden,
    ).toBe(true);
  });
});
