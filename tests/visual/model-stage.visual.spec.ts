import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { waitForVisualReady } from "@openkakutou/web-ui-kit/testing/visual-preset";
import { type Page, expect, test } from "@playwright/test";

/**
 * A 3D stage opened from a folder (backlog item 019): its model is drawn in the
 * middle of the editor at once, the 2D layers over it, a change of its
 * placement shows there, and opening stage after stage keeps one WebGL
 * context. The folder is the real stage `cvs2london` (its `.def` is the copy
 * the unit tests read, `src/wasm/testdata/real-stages/cvs2london.def`; its
 * model the fixture of the other visual tests) with the sprite sheet of
 * `src/wasm/testdata/v1-basic.sff`, so the folder is read as a user's is.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const FIXTURE_MODEL = path.join(here, "fixtures", "cvs2london.glb");
const REAL_DEF = path.join(
  here,
  "..",
  "..",
  "src",
  "wasm",
  "testdata",
  "real-stages",
  "cvs2london.def",
);
const SPRITE_SHEET = path.join(
  here,
  "..",
  "..",
  "src",
  "wasm",
  "testdata",
  "v1-basic.sff",
);

/** One 2D layer on top of the model: the sheet's sprite 0,0 at the origin. */
const LAYER_OVER_THE_MODEL = `
[BG tag]
type = normal
spriteno = 0,0
layerno = 1
start = 0,0
`;

/** A folder on disk holding the 3D stage; `withLayer` adds a 2D layer to its `.def`. */
/**
 * A glTF binary of one triangle (about 600 bytes): enough for a renderer to be
 * made and to hold a context, where the real model takes a second to decode
 * and upload in the software renderer of the container.
 */
function tinyModel(): Buffer {
  const positions = Buffer.alloc(36);
  [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((value, index) => {
    positions.writeFloatLE(value, index * 4);
  });
  const json = Buffer.from(
    JSON.stringify({
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [
        {
          bufferView: 0,
          componentType: 5126,
          count: 3,
          type: "VEC3",
          min: [0, 0, 0],
          max: [1, 1, 0],
        },
      ],
      bufferViews: [{ buffer: 0, byteLength: 36 }],
      buffers: [{ byteLength: 36 }],
    }),
  );
  const jsonChunk = Buffer.concat([
    json,
    Buffer.alloc((4 - (json.length % 4)) % 4, 0x20),
  ]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + positions.length, 8);
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(positions.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, positions]);
}

function writeStageFolder(
  withLayer: boolean,
  model: Buffer = readFileSync(FIXTURE_MODEL),
): string {
  const folder = mkdtempSync(path.join(tmpdir(), "stage-editor-3d-"));
  const def = readFileSync(REAL_DEF, "utf-8");
  const text = withLayer ? `${def}\n${LAYER_OVER_THE_MODEL}` : def;
  writeFileSync(path.join(folder, "cvs2london.def"), text);
  writeFileSync(
    path.join(folder, "cvs2london.sff"),
    readFileSync(SPRITE_SHEET),
  );
  writeFileSync(path.join(folder, "cvs2london.glb"), model);
  return folder;
}

async function openFolder(page: Page, folder: string): Promise<void> {
  await page
    .locator(".stage-file-input input[type='file']")
    .first()
    .setInputFiles(folder);
  await expect(page.locator(".workspace")).toBeVisible();
}

/**
 * Records every WebGL context the page makes, with its canvas, to count the
 * ones still alive. The renderer's canvas is the one with the class
 * `model-preview__canvas`; the others are the kit's `<wuik-viewport-3d>`
 * probes (its constructor asks a throwaway canvas for a context to know that
 * WebGL works, and keeps none of it: the browser frees it when it collects the
 * canvas), which this app cannot free.
 */
async function recordWebglContexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const made: {
      context: WebGLRenderingContext;
      canvas: HTMLCanvasElement;
    }[] = [];
    (window as unknown as { __webglContexts: unknown }).__webglContexts = made;
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...rest: unknown[]
    ) {
      const context = (
        original as (this: HTMLCanvasElement, ...args: unknown[]) => unknown
      ).call(this, type, ...rest);
      if (context && type.startsWith("webgl")) {
        made.push({ context: context as WebGLRenderingContext, canvas: this });
      }
      return context;
    } as typeof original;
  });
}

/** How many renderers (not the kit's probes) still hold a WebGL context. */
async function liveRendererContexts(page: Page): Promise<number> {
  return page.evaluate(() => {
    const made = (
      window as unknown as {
        __webglContexts: {
          context: WebGLRenderingContext;
          canvas: HTMLCanvasElement;
        }[];
      }
    ).__webglContexts;
    return made.filter(
      (entry) =>
        entry.canvas.classList.contains("model-preview__canvas") &&
        !entry.context.isContextLost(),
    ).length;
  });
}

test("a 3D stage's model is drawn in the middle at once, its row holds the fields, and a placement change shows there", async ({
  page,
}) => {
  const folder = writeStageFolder(false);
  try {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await openFolder(page, folder);
    await page.locator("wuik-list-row[data-model-row]").click();

    const stack = page.locator(".stage-preview__stack");
    await expect(stack.locator(".model-preview__canvas")).toBeVisible();
    await expect(page.locator(".stage-preview__empty")).toBeHidden();
    await expect(
      page.locator(".workspace__side .model-preview__canvas"),
    ).toHaveCount(0);
    await expect(
      page.locator(".model-editor__model [data-field='model.offsetX']"),
    ).toBeVisible();

    await waitForVisualReady(page);
    await expect(page).toHaveScreenshot("model-stage-opened.png", {
      mask: [page.locator(".app-version")],
    });

    const offsetX = page.locator("[data-field='model.offsetX'] input");
    await offsetX.fill("3");
    await offsetX.blur();
    await waitForVisualReady(page);
    await expect(stack).toHaveScreenshot("model-stage-offset-edit.png");

    await page.locator('[data-action="undo"]').click();
    await waitForVisualReady(page);
    await expect(offsetX).toHaveValue("0");
    await expect(stack).toHaveScreenshot("model-stage-offset-undone.png");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("a 3D stage opens in the frame of a match and its camera moves with the arrow keys", async ({
  page,
}) => {
  const folder = writeStageFolder(false);
  try {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await openFolder(page, folder);
    const model = page.locator(".stage-preview__stack .model-preview__canvas");
    await expect(model).toBeVisible();
    await waitForVisualReady(page);
    await expect(page.locator(".stage-preview__stack")).toHaveScreenshot(
      "model-stage-match-frame.png",
    );
    const opened = await model.screenshot();

    await page.locator(".stage-preview__stack").focus();
    for (let press = 0; press < 12; press += 1) {
      await page.keyboard.press("ArrowRight");
    }
    await expect
      .poll(async () => (await model.screenshot()).equals(opened))
      .toBe(false);
    await expect(page.locator(".stage-preview__stack")).toHaveScreenshot(
      "model-stage-match-moved.png",
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

// A test of its own (it was the second half of the one above): each opens a
// stage, and two renderings of the real model in a row took the whole of the
// 30 seconds of a test when the machine was busy.
test("the free camera is one click away and back, and Reset gives the frame of a match back", async ({
  page,
}) => {
  const folder = writeStageFolder(false);
  try {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await openFolder(page, folder);
    const model = page.locator(".stage-preview__stack .model-preview__canvas");
    await expect(model).toBeVisible();
    await waitForVisualReady(page);
    const opened = await model.screenshot();

    await page.getByRole("button", { name: "Free camera" }).click();
    await expect(page.locator("wuik-viewport-3d")).toBeVisible();
    await waitForVisualReady(page);
    await expect(page.locator(".stage-preview__stack")).toHaveScreenshot(
      "model-stage-free-camera.png",
    );

    await page.getByRole("button", { name: "Match camera" }).click();
    await expect(page.locator("wuik-viewport-3d")).toHaveCount(0);
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect
      .poll(async () => (await model.screenshot()).equals(opened))
      .toBe(true);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("an edit of the camera's fields is seen at once in that frame, and a bound shows as a line while its field is edited", async ({
  page,
}) => {
  const folder = writeStageFolder(false);
  try {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await openFolder(page, folder);
    await page.getByRole("tab", { name: "Stage" }).click();
    const model = page.locator(".stage-preview__stack .model-preview__canvas");
    await expect(model).toBeVisible();
    await waitForVisualReady(page);
    const before = await model.screenshot();

    // The line of the bound whose field has the focus, at the edge it is.
    await page.locator('[data-field="cameraBounds.left"] input').focus();
    const line = page.locator(".stage-preview__bound");
    await expect(line).toBeVisible();
    await expect(line).toHaveAttribute("data-side", "left");
    await waitForVisualReady(page);
    await expect(page.locator(".stage-preview__stack")).toHaveScreenshot(
      "model-stage-bound-left.png",
    );
    await page.locator('[data-field="cameraBounds.high"] input').focus();
    await expect(line).toHaveAttribute("data-side", "high");

    // The tension widens the view held around the fighters: the frame zooms out.
    const tension = page.locator('[data-field="bgDef.tension"] input');
    await tension.fill("150");
    await tension.blur();
    await expect(line).toBeHidden();
    await expect
      .poll(async () => (await model.screenshot()).equals(before))
      .toBe(false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("the 2D layers of a 3D stage are drawn over its model", async ({
  page,
}) => {
  const folder = writeStageFolder(true);
  try {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await openFolder(page, folder);

    const stack = page.locator(".stage-preview__stack");
    await expect(stack.locator(".model-preview__canvas")).toBeVisible();
    await expect(page.locator(".stage-preview__canvas")).toBeVisible();

    await waitForVisualReady(page);
    await expect(stack).toHaveScreenshot("model-stage-with-layer.png");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("ten 3D stages opened in a row leave one renderer holding a WebGL context", async ({
  page,
}) => {
  // The count of contexts does not depend on the model: a triangle keeps the
  // ten openings short, so that a busy machine does not run out of the test's time.
  const folder = writeStageFolder(false, tinyModel());
  try {
    await recordWebglContexts(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");

    for (let opened = 1; opened <= 10; opened += 1) {
      if (opened > 1) {
        await page.locator('[data-action="open-stage"]').click();
      }
      await openFolder(page, folder);
      await expect(page.locator(".model-preview__canvas")).toBeVisible();
      await expect.poll(() => liveRendererContexts(page)).toBe(1);
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
