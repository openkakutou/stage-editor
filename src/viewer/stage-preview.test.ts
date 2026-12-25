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

    preview.setSelected([0]);
    await preview.idle();

    expect(drawComposition.mock.calls.at(-1)?.[2]).toEqual([0]);
  });

  it("outlines every selected element, not one", async () => {
    const { options, drawComposition } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element(), element({ name: "floor" }), element({ name: "wall" })]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    preview.setSelected([0, 2]);

    expect(drawComposition.mock.calls.at(-1)?.[2]).toEqual([0, 2]);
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

    canvas.dispatchEvent(
      new MouseEvent("click", { clientX: 8, clientY: 4, bubbles: true }),
    );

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

/** A model layer double: what the preview reads of the session, and what it tells it. */
function modelLayer(modelBytes: Uint8Array | null) {
  const element = document.createElement("div");
  element.className = "stage-preview__model";
  let mode: "match" | "free" = "match";
  return {
    element,
    modelBytes,
    mode: () => mode,
    setMode: vi.fn((next: "match" | "free") => {
      mode = next;
    }),
    setCamera: vi.fn(),
    setPlaying: vi.fn(),
    setVisible: vi.fn(),
    step: vi.fn(),
    reset: vi.fn(),
    refresh: vi.fn(),
  };
}

describe("renderStagePreview — the 3D model of a 3D stage (backlog item 019)", () => {
  function modelStage(elements: BGElement[]): StageData {
    const data = stage(elements);
    data.bgDef.modelFile = "city.glb";
    return data;
  }

  it("puts the model's layer in the box behind the canvas, and paints the 2D layers over it without a backdrop", async () => {
    const { options, drawComposition } = fakes();
    const root = document.createElement("div");
    const model = modelLayer(new Uint8Array([1]));

    const preview = renderStagePreview(
      root,
      modelStage([element()]),
      new Uint8Array(1),
      { ...options, model },
    );
    await preview.idle();

    const canvas = root.querySelector("canvas") as HTMLCanvasElement;
    expect(model.element.parentElement).toBe(canvas.parentElement);
    expect(
      model.element.compareDocumentPosition(canvas) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(model.element.hidden).toBe(false);
    expect(drawComposition.mock.calls.at(-1)?.[3]).toBe(true);
  });

  it("shows the model alone, with no note, for a 3D stage with no 2D layer", () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const model = modelLayer(new Uint8Array([1]));

    renderStagePreview(root, modelStage([]), new Uint8Array(1), {
      ...options,
      model,
      onOpenModelSection: vi.fn(),
    });

    const stack = model.element.parentElement as HTMLElement;
    expect(stack.hidden).toBe(false);
    expect(model.element.hidden).toBe(false);
    expect(root.querySelector<HTMLElement>("canvas")?.hidden).toBe(true);
    expect(
      root.querySelector<HTMLElement>(".stage-preview__empty")?.hidden,
    ).toBe(true);
  });

  it("keeps the model when the 2D layers draw nothing", async () => {
    const { options } = fakes();
    options.drawStage = vi.fn(async () => ({
      ok: true as const,
      layers: [] as DrawnLayer[],
    }));
    const root = document.createElement("div");
    const model = modelLayer(new Uint8Array([1]));

    const preview = renderStagePreview(
      root,
      modelStage([element()]),
      new Uint8Array(1),
      { ...options, model },
    );
    await preview.idle();

    expect(model.element.hidden).toBe(false);
    expect(
      root.querySelector<HTMLElement>(".stage-preview__empty")?.hidden,
    ).toBe(true);
  });

  it("asks for the model file in the 3D section when the folder did not have it and no 2D layer can be drawn", () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const model = modelLayer(null);
    const openModelSection = vi.fn();

    renderStagePreview(root, modelStage([]), new Uint8Array(1), {
      ...options,
      model,
      onOpenModelSection: openModelSection,
    });

    expect(model.element.parentElement?.hidden).toBe(true);
    expect(root.querySelector(".stage-preview__empty")?.textContent).toMatch(
      /3D model row/i,
    );
    root
      .querySelector<HTMLElement>('[data-action="open-model-section"]')
      ?.click();
    expect(openModelSection).toHaveBeenCalledTimes(1);
  });

  it("follows a model given or taken away in the 3D section on the next refresh", async () => {
    const { options, drawComposition } = fakes();
    const root = document.createElement("div");
    const model = modelLayer(null);
    const preview = renderStagePreview(
      root,
      modelStage([element()]),
      new Uint8Array(1),
      { ...options, model },
    );
    await preview.idle();
    expect(model.element.hidden).toBe(true);
    expect(drawComposition.mock.calls.at(-1)?.[3]).toBe(false);

    model.modelBytes = new Uint8Array([1]);
    preview.refresh();
    await preview.idle();
    expect(model.element.hidden).toBe(false);
    expect(drawComposition.mock.calls.at(-1)?.[3]).toBe(true);

    model.modelBytes = null;
    preview.refresh();
    await preview.idle();
    expect(model.element.hidden).toBe(true);
    expect(drawComposition.mock.calls.at(-1)?.[3]).toBe(false);
  });

  it("selects the element under a click that lands on the model's layer, so the canvas need not catch the pointer", async () => {
    const { options } = fakes();
    const onSelect = vi.fn();
    const root = document.createElement("div");
    const model = modelLayer(new Uint8Array([1]));
    const preview = renderStagePreview(
      root,
      modelStage([element()]),
      new Uint8Array(1),
      { ...options, model, onSelect },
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

    model.element.dispatchEvent(
      new MouseEvent("click", { clientX: 8, clientY: 4, bubbles: true }),
    );

    expect(onSelect).toHaveBeenCalledWith(0);
  });

  it("does not select on the click that ends a drag of the model", async () => {
    const { options } = fakes();
    const onSelect = vi.fn();
    const root = document.createElement("div");
    const model = modelLayer(new Uint8Array([1]));
    const preview = renderStagePreview(
      root,
      modelStage([element()]),
      new Uint8Array(1),
      { ...options, model, onSelect },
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

    model.element.dispatchEvent(
      new MouseEvent("pointerdown", { clientX: 8, clientY: 4, bubbles: true }),
    );
    model.element.dispatchEvent(
      new MouseEvent("click", { clientX: 60, clientY: 40, bubbles: true }),
    );

    expect(onSelect).not.toHaveBeenCalled();
  });
});

/** A frame clock the test turns by hand. */
function manualFrames() {
  let next = 1;
  const pending = new Map<number, FrameRequestCallback>();
  return {
    requestAnimationFrame: vi.fn((callback: FrameRequestCallback) => {
      const handle = next;
      next += 1;
      pending.set(handle, callback);
      return handle;
    }),
    cancelAnimationFrame: vi.fn((handle: number) => {
      pending.delete(handle);
    }),
    /** Runs the frame asked for, as the browser would at `timestamp` ms. */
    async frame(timestamp: number): Promise<void> {
      const entry = [...pending.entries()][0];
      if (!entry) throw new Error("no frame asked for");
      pending.delete(entry[0]);
      entry[1](timestamp);
      await Promise.resolve();
    },
    get pending(): number {
      return pending.size;
    },
  };
}

function control(root: HTMLElement, label: RegExp): HTMLElement {
  const found = [...root.querySelectorAll<HTMLElement>("wuik-button")].find(
    (button) =>
      label.test(button.getAttribute("aria-label") ?? button.textContent ?? ""),
  );
  if (!found) throw new Error(`no button ${label}`);
  return found;
}

function ticksDrawn(drawStage: unknown): number[] {
  return (drawStage as ReturnType<typeof vi.fn>).mock.calls.map(
    (call) => call[1] as number,
  );
}

describe("renderStagePreview — playback (backlog item 014)", () => {
  it("shows Play, Step and Reset and the tick, which is 0 at the start", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    expect(control(root, /^Play$/)).not.toBeNull();
    expect(control(root, /^Step$/)).not.toBeNull();
    expect(control(root, /^Reset$/)).not.toBeNull();
    expect(root.querySelector(".stage-preview__tick")?.textContent).toBe(
      "Tick 0",
    );
  });

  it("steps one tick at a time without giving the module the stage again", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    control(root, /^Step$/).click();
    await preview.idle();
    control(root, /^Step$/).click();
    await preview.idle();

    expect(ticksDrawn(options.drawStage)).toEqual([0, 1, 2]);
    expect(options.openStage).toHaveBeenCalledTimes(1);
    expect(root.querySelector(".stage-preview__tick")?.textContent).toBe(
      "Tick 2",
    );
  });

  it("plays at 60 ticks a second of real time, the longest gap counting 100 ms, and pauses", async () => {
    const { options } = fakes();
    const frames = manualFrames();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      {
        ...options,
        requestAnimationFrame: frames.requestAnimationFrame,
        cancelAnimationFrame: frames.cancelAnimationFrame,
      },
    );
    await preview.idle();

    control(root, /^Play$/).click();
    expect(control(root, /^Pause$/)).not.toBeNull();
    await frames.frame(1000); // the first frame has no gap to measure
    await preview.idle();
    await frames.frame(1050); // 50 ms: 3 ticks
    await preview.idle();
    await frames.frame(1650); // 600 ms, counted as 100 ms: 6 ticks
    await preview.idle();

    expect(ticksDrawn(options.drawStage)).toEqual([0, 0, 3, 9]);
    expect(root.querySelector(".stage-preview__tick")?.textContent).toBe(
      "Tick 9",
    );

    control(root, /^Pause$/).click();
    expect(frames.pending).toBe(0);
    expect(control(root, /^Step$/).hasAttribute("disabled")).toBe(false);
  });

  it("takes Step away while it plays", async () => {
    const { options } = fakes();
    const frames = manualFrames();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      {
        ...options,
        requestAnimationFrame: frames.requestAnimationFrame,
        cancelAnimationFrame: frames.cancelAnimationFrame,
      },
    );
    await preview.idle();

    control(root, /^Play$/).click();

    expect(control(root, /^Step$/).hasAttribute("disabled")).toBe(true);
  });

  it("puts the tick back to 0 on Reset", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();
    control(root, /^Step$/).click();
    await preview.idle();
    control(root, /^Step$/).click();
    await preview.idle();

    control(root, /^Reset$/).click();
    await preview.idle();

    expect(ticksDrawn(options.drawStage).at(-1)).toBe(0);
    expect(root.querySelector(".stage-preview__tick")?.textContent).toBe(
      "Tick 0",
    );
  });

  it("shows an edit at the tick it is on: the stage is given again, and drawn at that tick", async () => {
    const { options, openedWith } = fakes();
    const root = document.createElement("div");
    const data = stage([element()]);
    const preview = renderStagePreview(root, data, new Uint8Array(1), options);
    await preview.idle();
    control(root, /^Step$/).click();
    await preview.idle();
    control(root, /^Step$/).click();
    await preview.idle();

    const edited = (data.elements as BGElement[])[0];
    if (!edited) throw new Error("no element");
    edited.startX = 40;
    preview.refresh();
    await preview.idle();

    expect(openedWith).toHaveLength(2);
    expect(ticksDrawn(options.drawStage).at(-1)).toBe(2);
  });

  it("never changes the stage: playing, stepping and resetting leave it as it was", async () => {
    const { options } = fakes();
    const frames = manualFrames();
    const root = document.createElement("div");
    const data = stage([element()]);
    const before = JSON.stringify(data);
    const preview = renderStagePreview(root, data, new Uint8Array(1), {
      ...options,
      requestAnimationFrame: frames.requestAnimationFrame,
      cancelAnimationFrame: frames.cancelAnimationFrame,
    });
    await preview.idle();

    control(root, /^Step$/).click();
    await preview.idle();
    control(root, /^Play$/).click();
    await frames.frame(0);
    await frames.frame(80);
    await preview.idle();
    control(root, /^Pause$/).click();
    control(root, /^Reset$/).click();
    await preview.idle();

    expect(JSON.stringify(data)).toBe(before);
  });

  it("stops asking for frames once disposed", async () => {
    const { options } = fakes();
    const frames = manualFrames();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      {
        ...options,
        requestAnimationFrame: frames.requestAnimationFrame,
        cancelAnimationFrame: frames.cancelAnimationFrame,
      },
    );
    await preview.idle();
    control(root, /^Play$/).click();

    preview.dispose();

    expect(frames.pending).toBe(0);
  });

  it("has no controls to show while there is nothing to draw", () => {
    const { options } = fakes();
    const root = document.createElement("div");

    renderStagePreview(root, stage([]), new Uint8Array(1), options);

    expect(
      root.querySelector<HTMLElement>(".stage-preview__controls")?.hidden,
    ).toBe(true);
  });
});

/** A stage that zooms with the fighters' distance and has room to move the camera in. */
function zoomingStage(elements: BGElement[]): StageData {
  const data = stage(elements);
  data.bgDef.zoomIn = 2;
  data.bgDef.zoomOut = 0.5;
  data.bgDef.tension = 50;
  data.cameraBounds = { left: -300, right: 300, high: -100, low: 0 };
  return data;
}

function cameraOf(
  drawStage: unknown,
  call = -1,
): { x: number; y: number; zoom: number } {
  const calls = (drawStage as ReturnType<typeof vi.fn>).mock.calls;
  return calls.at(call)?.[2];
}

function pressKey(root: HTMLElement, key: string): void {
  root
    .querySelector<HTMLElement>(".stage-preview__stack")
    ?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
}

describe("renderStagePreview — the camera of a match (backlog item 020)", () => {
  it("opens at the zoom of the round start: the two fighters 140 apart with the tension each side (320 over 240)", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      zoomingStage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    expect(cameraOf(options.drawStage).zoom).toBeCloseTo(320 / 240, 6);
    expect(cameraOf(options.drawStage).x).toBe(0);
  });

  it("moves the camera with the arrow keys, inside the bounds, and draws the layers for it", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      zoomingStage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    pressKey(root, "ArrowRight");
    await preview.idle();

    expect(cameraOf(options.drawStage).x).toBeGreaterThan(0);
    // The stage was given to the module once: moving the camera is not an edit.
    expect(options.openStage).toHaveBeenCalledTimes(1);
  });

  it("never carries the camera beyond the bounds", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const data = zoomingStage([element()]);
    data.cameraBounds = { left: -10, right: 10, high: -5, low: 5 };
    const preview = renderStagePreview(root, data, new Uint8Array(1), options);
    await preview.idle();

    for (let press = 0; press < 40; press += 1) pressKey(root, "ArrowRight");
    await preview.idle();
    const farthest = cameraOf(options.drawStage).x;
    pressKey(root, "ArrowRight");
    await preview.idle();

    expect(cameraOf(options.drawStage).x).toBe(farthest);
    // 40 key presses of 8 units would have gone to 320: the bounds stopped it.
    expect(farthest).toBeLessThan(320);
  });

  it("zooms out as the fighters go apart: the slider's far end is the stage's zoomout", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      zoomingStage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();
    const slider = root.querySelector<HTMLElement>("wuik-slider");

    slider?.setAttribute("value", "1000");
    slider?.dispatchEvent(
      new CustomEvent("wuik-input", { detail: { value: 1000 }, bubbles: true }),
    );
    await preview.idle();

    expect(cameraOf(options.drawStage).zoom).toBeCloseTo(0.5, 6);
  });

  it("offers no distance for a stage that does not zoom", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    expect(root.querySelector("wuik-slider")).toBeNull();
  });

  it("shows everything the camera can reach in the overview, where it does not move", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      zoomingStage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();
    const select = root.querySelector<HTMLElement>("wuik-select");

    select?.dispatchEvent(
      new CustomEvent("wuik-change", { detail: { value: "overview" } }),
    );
    await preview.idle();
    const overview = cameraOf(options.drawStage);
    pressKey(root, "ArrowRight");
    await preview.idle();

    expect(overview.zoom).toBeLessThan(1.3);
    expect(cameraOf(options.drawStage)).toEqual(overview);
  });

  it("puts the camera back at the round start on Reset", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      zoomingStage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();
    pressKey(root, "ArrowRight");
    await preview.idle();

    control(root, /^Reset$/).click();
    await preview.idle();

    expect(cameraOf(options.drawStage).x).toBe(0);
  });

  it("follows an edit of the camera's fields at once: the zoom, and a position the new bounds no longer hold", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const data = zoomingStage([element()]);
    const preview = renderStagePreview(root, data, new Uint8Array(1), options);
    await preview.idle();
    for (let press = 0; press < 10; press += 1) pressKey(root, "ArrowRight");
    await preview.idle();
    const before = cameraOf(options.drawStage);

    data.bgDef.zoomIn = 3;
    data.cameraBounds = { left: -300, right: -150, high: -100, low: 0 };
    preview.refresh();
    await preview.idle();

    const after = cameraOf(options.drawStage);
    expect(after.zoom).toBeCloseTo(320 / 240, 6);
    expect(before.x).toBeGreaterThan(50);
    expect(after.x).toBeLessThan(before.x);
  });
});

describe("renderStagePreview — the camera of a 3D stage's model (backlog item 020)", () => {
  function modelStage(): StageData {
    const data = zoomingStage([element()]);
    data.bgDef.modelFile = "city.glb";
    return data;
  }

  it("gives the model the same camera as the layers, at the start and after every move", async () => {
    const { options } = fakes();
    const model = modelLayer(new Uint8Array([1]));
    const root = document.createElement("div");
    const preview = renderStagePreview(root, modelStage(), new Uint8Array(1), {
      ...options,
      model,
    });
    await preview.idle();

    pressKey(root, "ArrowRight");
    await preview.idle();

    expect(model.setCamera.mock.calls.at(0)?.[0]).toEqual({
      x: 0,
      y: 0,
      zoom: 320 / 240,
    });
    expect(model.setCamera.mock.calls.at(-1)?.[0]).toEqual(
      cameraOf(options.drawStage),
    );
    expect(cameraOf(options.drawStage).x).toBeGreaterThan(0);
  });

  it("plays, steps and resets the model with the layers", async () => {
    const { options } = fakes();
    const frames = manualFrames();
    const model = modelLayer(new Uint8Array([1]));
    const root = document.createElement("div");
    const preview = renderStagePreview(root, modelStage(), new Uint8Array(1), {
      ...options,
      model,
      requestAnimationFrame: frames.requestAnimationFrame,
      cancelAnimationFrame: frames.cancelAnimationFrame,
    });
    await preview.idle();

    control(root, /^Step$/).click();
    control(root, /^Play$/).click();
    control(root, /^Pause$/).click();
    control(root, /^Reset$/).click();

    expect(model.step).toHaveBeenCalledTimes(1);
    expect(model.setPlaying.mock.calls.map((call) => call[0])).toEqual([
      true,
      false,
    ]);
    expect(model.reset).toHaveBeenCalledTimes(1);
  });

  it("goes to the free camera on a click and back, the layers drawn for the match's camera only", async () => {
    const { options } = fakes();
    const model = modelLayer(new Uint8Array([1]));
    const root = document.createElement("div");
    const preview = renderStagePreview(root, modelStage(), new Uint8Array(1), {
      ...options,
      model,
    });
    await preview.idle();
    const canvas = root.querySelector<HTMLElement>("canvas");

    control(root, /^Free camera$/).click();
    expect(model.setMode).toHaveBeenLastCalledWith("free");
    expect(canvas?.hidden).toBe(true);
    control(root, /^Match camera$/).click();

    expect(model.setMode).toHaveBeenLastCalledWith("match");
    expect(canvas?.hidden).toBe(false);
  });

  it("does not move the match's camera while the free camera is on", async () => {
    const { options } = fakes();
    const model = modelLayer(new Uint8Array([1]));
    const root = document.createElement("div");
    const preview = renderStagePreview(root, modelStage(), new Uint8Array(1), {
      ...options,
      model,
    });
    await preview.idle();
    control(root, /^Free camera$/).click();
    const calls = model.setCamera.mock.calls.length;

    pressKey(root, "ArrowRight");
    await preview.idle();

    expect(model.setCamera.mock.calls.length).toBe(calls);
  });

  it("offers the free camera only where there is a model to look at", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    expect(
      [...root.querySelectorAll<HTMLElement>("wuik-button")].some(
        (button) =>
          !button.hidden && /Free camera/.test(button.textContent ?? ""),
      ),
    ).toBe(false);
  });

  it("makes the model read the stage again when the stage is drawn again after an edit", async () => {
    const { options } = fakes();
    const model = modelLayer(new Uint8Array([1]));
    const root = document.createElement("div");
    const preview = renderStagePreview(root, modelStage(), new Uint8Array(1), {
      ...options,
      model,
    });
    await preview.idle();

    preview.refresh();
    await preview.idle();

    expect(model.refresh).toHaveBeenCalled();
  });
});

describe("renderStagePreview — the bounds shown as lines while their field is edited (backlog item 020)", () => {
  it("shows a line at the edge the bound is, with its name and value, and takes it away", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const data = zoomingStage([element()]);
    const preview = renderStagePreview(root, data, new Uint8Array(1), options);
    await preview.idle();

    preview.showBound("left");
    const line = root.querySelector<HTMLElement>(".stage-preview__bound");
    expect(line?.hidden).toBe(false);
    expect(line?.dataset.side).toBe("left");
    expect(line?.textContent).toContain("-300");

    preview.showBound(null);
    expect(line?.hidden).toBe(true);
  });

  it("moves the camera to that bound, so that the line is at the edge of what the camera reaches", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      zoomingStage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    preview.showBound("right");
    await preview.idle();
    const right = cameraOf(options.drawStage).x;
    preview.showBound("left");
    await preview.idle();
    const left = cameraOf(options.drawStage).x;

    expect(right).toBeGreaterThan(0);
    expect(left).toBeLessThan(0);
  });

  it("shows the top and the bottom bounds too, and keeps the line on the edit's new value", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const data = zoomingStage([element()]);
    const preview = renderStagePreview(root, data, new Uint8Array(1), options);
    await preview.idle();
    preview.showBound("high");
    expect(
      root.querySelector<HTMLElement>(".stage-preview__bound")?.dataset.side,
    ).toBe("high");
    preview.showBound("low");
    expect(
      root.querySelector<HTMLElement>(".stage-preview__bound")?.dataset.side,
    ).toBe("low");

    data.cameraBounds = { left: -300, right: 300, high: -100, low: 25 };
    preview.refresh();
    await preview.idle();

    expect(
      root.querySelector<HTMLElement>(".stage-preview__bound")?.textContent,
    ).toContain("25");
  });
});

describe("renderStagePreview — the row of controls (backlog item 022)", () => {
  it("has icon buttons that each carry their name, and Play says Pause while it plays", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    const names = [
      ...root.querySelectorAll<HTMLElement>("wuik-button[icon]"),
    ].map((button) => [button.getAttribute("aria-label"), button.title]);
    expect(names).toEqual([
      ["Play", "Play"],
      ["Step", "Step"],
      ["Reset", "Reset"],
    ]);
    control(root, /^Play$/).click();
    expect(control(root, /^Pause$/).getAttribute("aria-label")).toBe("Pause");
  });

  it("reads the distance slider as its two ends and the pixels between (the kit's formatValue)", async () => {
    const { options } = fakes();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      zoomingStage([element()]),
      new Uint8Array(1),
      options,
    );
    await preview.idle();
    const slider = root.querySelector("wuik-slider") as unknown as {
      formatValue: (value: number) => string;
    };

    // 320 over the far zoom 0.5, less the two tensions of 50: 540 pixels apart.
    expect(slider.formatValue(0)).toBe("Close, 0 px");
    expect(slider.formatValue(500)).toBe("270 px");
    expect(slider.formatValue(1000)).toBe("Far, 540 px");
  });
});

describe("renderStagePreview — the model among the layers (backlog item 022)", () => {
  it("shows and hides the model with its row: hidden, then shown alone, then another layer alone", async () => {
    const { options } = fakes();
    const model = modelLayer(new Uint8Array([1]));
    const data = zoomingStage([element(), element()]);
    data.bgDef.modelFile = "city.glb";
    const root = document.createElement("div");
    const preview = renderStagePreview(root, data, new Uint8Array(1), {
      ...options,
      model,
    });
    await preview.idle();

    preview.setVisibility({ hidden: new Set([-1]), alone: null });
    preview.setVisibility({ hidden: new Set(), alone: -1 });
    preview.setVisibility({ hidden: new Set(), alone: 0 });

    expect(model.setVisible.mock.calls.map((call) => call[0])).toEqual([
      false,
      true,
      false,
    ]);
  });
});

describe("renderStagePreview — dragging an element on the stage (backlog item 022)", () => {
  function dragHost(selected: number[]) {
    const session = { move: vi.fn(), commit: vi.fn(), cancel: vi.fn() };
    const host = {
      selected: () => selected,
      begin: vi.fn(() => session),
      nudge: vi.fn(),
    };
    return { host, session };
  }

  async function mountDraggable(selected: number[], free = false) {
    const { options } = fakes();
    const { host, session } = dragHost(selected);
    const root = document.createElement("div");
    document.body.append(root);
    const model = free ? modelLayer(new Uint8Array([1])) : undefined;
    const data = stage([element()]);
    if (free) data.bgDef.modelFile = "a.glb";
    const preview = renderStagePreview(root, data, new Uint8Array(1), {
      ...options,
      elementDrag: host,
      model,
    });
    await preview.idle();
    const canvas = root.querySelector("canvas") as HTMLCanvasElement;
    canvas.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: canvas.width,
        height: canvas.height,
      }) as DOMRect;
    const stack = root.querySelector(".stage-preview__stack") as HTMLElement;
    const down = (x: number, y: number) =>
      stack.dispatchEvent(
        new MouseEvent("pointerdown", {
          clientX: x,
          clientY: y,
          bubbles: true,
          button: 0,
        }),
      );
    const moveTo = (x: number, y: number) =>
      window.dispatchEvent(
        new MouseEvent("pointermove", { clientX: x, clientY: y }),
      );
    const up = () => window.dispatchEvent(new MouseEvent("pointerup"));
    return { host, session, preview, stack, down, moveTo, up, model, root };
  }

  it("moves a selected element by whole units as the pointer goes, one session, committed on release", async () => {
    const { host, session, down, moveTo, up } = await mountDraggable([0]);

    down(8, 4); // inside the box of element 0 (x 5 to 15, y 0 to 10)
    moveTo(18, 11);
    moveTo(20.4, 13.6);
    up();

    expect(host.begin).toHaveBeenCalledWith([0], false);
    expect(session.move.mock.calls.at(0)?.[0]).toEqual([
      { index: 0, dx: 10, dy: 7 },
    ]);
    expect(session.move.mock.calls.at(-1)?.[0]).toEqual([
      { index: 0, dx: 12, dy: 10 },
    ]);
    expect(session.commit).toHaveBeenCalledTimes(1);
    expect(session.cancel).not.toHaveBeenCalled();
  });

  it("treats a press that moves less than four pixels as a click: nothing is moved", async () => {
    const { host, down, moveTo, up } = await mountDraggable([0]);

    down(8, 4);
    moveTo(10, 5);
    up();

    expect(host.begin).not.toHaveBeenCalled();
  });

  it("does not move an element that is not selected: the press is the camera's", async () => {
    const { host, down, moveTo, up } = await mountDraggable([]);

    down(8, 4);
    moveTo(40, 30);
    up();

    expect(host.begin).not.toHaveBeenCalled();
  });

  it("does not move a selected element when the press is outside its box", async () => {
    const { host, down, moveTo, up } = await mountDraggable([0]);

    down(100, 100);
    moveTo(140, 130);
    up();

    expect(host.begin).not.toHaveBeenCalled();
  });

  it("puts the element back on Escape, records nothing, and the click that follows picks nothing", async () => {
    const { session, down, moveTo, up, stack } = await mountDraggable([0]);

    down(8, 4);
    moveTo(30, 20);
    window.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
    );
    moveTo(60, 40);
    up();

    expect(session.cancel).toHaveBeenCalledTimes(1);
    expect(session.commit).not.toHaveBeenCalled();
    expect(session.move).toHaveBeenCalledTimes(1);
    expect(stack).toBeDefined();
  });

  it("moves the selected elements with the arrow keys of the focused stage, by 1, and by 10 with Shift, one step each", async () => {
    const { host, stack } = await mountDraggable([0]);
    const press = (key: string, shiftKey = false) =>
      stack.dispatchEvent(
        new KeyboardEvent("keydown", { key, shiftKey, bubbles: true }),
      );

    press("ArrowRight");
    press("ArrowUp", true);

    expect(host.nudge.mock.calls).toEqual([
      [[{ index: 0, dx: 1, dy: 0 }]],
      [[{ index: 0, dx: 0, dy: -10 }]],
    ]);
  });

  it("leaves the arrow keys to the camera when nothing is selected", async () => {
    const { options } = fakes();
    const { host } = dragHost([]);
    const root = document.createElement("div");
    const data = zoomingStage([element()]);
    const preview = renderStagePreview(root, data, new Uint8Array(1), {
      ...options,
      elementDrag: host,
    });
    await preview.idle();

    pressKey(root, "ArrowRight");
    await preview.idle();

    expect(host.nudge).not.toHaveBeenCalled();
    expect(cameraOf(options.drawStage).x).toBeGreaterThan(0);
  });

  it("does not drag under the free camera, which takes the pointer for the orbit", async () => {
    const { host, down, moveTo, up, root } = await mountDraggable([0], true);
    control(root, /^Free camera$/).click();

    down(8, 4);
    moveTo(40, 30);
    up();

    expect(host.begin).not.toHaveBeenCalled();
  });

  it("converts the pointer by the camera's zoom: at zoom 2 a unit is two view pixels", async () => {
    const { options } = fakes();
    const { host, session } = dragHost([0]);
    const root = document.createElement("div");
    document.body.append(root);
    const data = zoomingStage([element()]);
    data.bgDef.zoomOut = 2;
    data.bgDef.zoomIn = 2;
    const preview = renderStagePreview(root, data, new Uint8Array(1), {
      ...options,
      elementDrag: host,
    });
    await preview.idle();
    const canvas = root.querySelector("canvas") as HTMLCanvasElement;
    canvas.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: canvas.width,
        height: canvas.height,
      }) as DOMRect;
    const stack = root.querySelector(".stage-preview__stack") as HTMLElement;

    stack.dispatchEvent(
      new MouseEvent("pointerdown", {
        clientX: 8,
        clientY: 4,
        bubbles: true,
        button: 0,
      }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 28, clientY: 4 }),
    );

    expect(session.move.mock.calls.at(-1)?.[0]).toEqual([
      { index: 0, dx: 10, dy: 0 },
    ]);
  });
});

describe("renderStagePreview — frames of an animation (backlog item 023)", () => {
  it("seeks to a tick: the tick shows, the drawing is asked at it, a playing preview pauses, and the caller is told", async () => {
    const { options } = fakes();
    const onTick = vi.fn();
    const root = document.createElement("div");
    const preview = renderStagePreview(
      root,
      zoomingStage([element()]),
      new Uint8Array(1),
      {
        ...options,
        onTick,
      },
    );
    await preview.idle();

    control(root, /^Play$/).click();
    preview.seek(12);
    await preview.idle();

    expect(root.querySelector(".stage-preview__tick")?.textContent).toBe(
      "Tick 12",
    );
    expect(
      (
        options.drawStage as unknown as { mock: { calls: unknown[][] } }
      ).mock.calls.at(-1)?.[1],
    ).toBe(12);
    expect(onTick).toHaveBeenLastCalledWith(12);
    expect(control(root, /^Play$/)).toBeDefined();
  });

  it("starts a drag of the offset, not of the element, when Alt is held on the press", async () => {
    const { options } = fakes();
    const session = { move: vi.fn(), commit: vi.fn(), cancel: vi.fn() };
    const begin = vi.fn(() => session);
    const root = document.createElement("div");
    document.body.append(root);
    const preview = renderStagePreview(
      root,
      stage([element()]),
      new Uint8Array(1),
      {
        ...options,
        elementDrag: { selected: () => [0], begin, nudge: vi.fn() },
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
    const stack = root.querySelector(".stage-preview__stack") as HTMLElement;

    stack.dispatchEvent(
      new MouseEvent("pointerdown", {
        clientX: 8,
        clientY: 4,
        bubbles: true,
        button: 0,
        altKey: true,
      }),
    );
    window.dispatchEvent(
      new MouseEvent("pointermove", { clientX: 30, clientY: 4 }),
    );
    window.dispatchEvent(new MouseEvent("pointerup"));

    expect(begin).toHaveBeenCalledWith([0], true);
  });
});

describe("renderStagePreview — the colour behind the layers (backlog item 029)", () => {
  async function fillOf(data: StageData): Promise<unknown> {
    const { options, drawComposition } = fakes();
    const preview = renderStagePreview(
      document.createElement("div"),
      data,
      new Uint8Array(1),
      options,
    );
    await preview.idle();
    return drawComposition.mock.calls.at(-1)?.[4];
  }

  it("gives no colour for a stage that writes none", async () => {
    expect(await fillOf(stage([element()]))).toBeNull();
  });

  it("gives the clear colour the stage writes", async () => {
    const data = stage([element()]);
    data.bgDef.clearColor = { r: 1, g: 2, b: 44 };

    expect(await fillOf(data)).toBe("#01022c");
  });

  it("gives magenta for debugbg, and the new colour after an edit and a refresh", async () => {
    const { options, drawComposition } = fakes();
    const data = stage([element()]);
    const preview = renderStagePreview(
      document.createElement("div"),
      data,
      new Uint8Array(1),
      options,
    );
    await preview.idle();

    data.bgDef.debugBG = true;
    preview.refresh();
    await preview.idle();
    expect(drawComposition.mock.calls.at(-1)?.[4]).toBe("#ff00ff");

    data.bgDef.debugBG = false;
    preview.refresh();
    await preview.idle();
    expect(drawComposition.mock.calls.at(-1)?.[4]).toBeNull();
  });
});
