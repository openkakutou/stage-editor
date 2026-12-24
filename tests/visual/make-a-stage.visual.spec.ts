import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

/**
 * A stage made from nothing in the app, in real Chromium, as someone would
 * (backlog item 026): what stopped a person making one is kept as a test. A new
 * stage takes its sprite sheet from the disk, an element's sprite stays a
 * thumbnail after the element is added or its type changed, the animation
 * section follows the action number, and the saved file says nothing that makes
 * the stage draw at no size.
 */

const sheet = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "src",
  "wasm",
  "testdata",
  "v1-basic.sff",
);

test("a new stage is given its sprite sheet, its elements pick thumbnails, an animation is made for the number typed, and the file draws at scale 1", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  // Chromium can write into a folder, which a test cannot choose: this one saves by download.
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "showDirectoryPicker");
  });
  await page.goto("/");
  await page.locator('[data-action="new-stage-blank"]').click();

  await page
    .locator('[data-action="choose-sprite-sheet"] input[type="file"]')
    .setInputFiles(sheet);
  await expect(page.locator('[data-field="spriteSheetName"]')).toHaveText(
    "v1-basic.sff",
  );

  await page.locator('[data-action="add-element"]').click();
  await page.locator('[data-field="type"] select').selectOption("parallax");
  // Still the thumbnail and its picker, not a plain list of numbers.
  await expect(page.locator('[data-action="choose-sprite"]')).toBeVisible();
  await expect(page.locator('select[data-field="sprite"]')).toHaveCount(0);

  await page.locator('[data-field="type"] select').selectOption("anim");
  const action = page.locator('[data-field="actionNumber"] input');
  await action.fill("100");
  await action.blur();
  await expect(page.locator(".animation-editor__missing")).toHaveAttribute(
    "heading",
    "Action 100 does not exist",
  );
  await page.locator('[data-action="create-animation"]').click();
  await expect(page.locator(".frame-strip__cell")).toHaveCount(1);

  const download = page.waitForEvent("download");
  await page.locator('[data-action="save-export"]').click();
  const saved = await (await download).createReadStream();
  const text = await new Promise<string>((resolve) => {
    let data = "";
    saved.on("data", (chunk) => {
      data += chunk;
    });
    saved.on("end", () => resolve(data));
  });
  expect(text).toContain("spr = v1-basic.sff");
  expect(text).toContain("mugenversion = 1.1");
  expect(text).toContain("[Begin Action 100]");
  expect(text).not.toMatch(/^xscale = 0$/m);
  expect(text).not.toMatch(/^yscale = 0$/m);
});
