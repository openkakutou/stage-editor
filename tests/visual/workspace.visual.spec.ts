import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { waitForVisualReady } from "@openkakutou/web-ui-kit/testing/visual-preset";
import { expect, test } from "@playwright/test";

/**
 * Baseline screenshots of the first screen and of the workspace (the stage
 * drawn large between the layers and the selected element's fields), in both
 * system themes (the app follows the system on a first visit) and on a wide
 * and a narrow screen. A new "Simple Room" stage needs no file: its layers are
 * drawn as the placeholders the module asks for. The version number is masked
 * so a release does not change the baselines.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const WIDE = { width: 1440, height: 900 };
const NARROW = { width: 390, height: 844 };

test("first screen, light system theme", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize(WIDE);
  await page.goto("/");

  await waitForVisualReady(page);
  await expect(page).toHaveScreenshot("launch-light.png", {
    mask: [page.locator(".app-version")],
  });
});

for (const scheme of ["dark", "light"] as const) {
  test(`workspace of a new stage, ${scheme} system theme`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize(WIDE);
    await page.goto("/");
    await page.locator('[data-action="new-stage-template"]').click();
    await expect(page.locator(".stage-preview__canvas")).toBeVisible();

    await waitForVisualReady(page);
    await expect(page).toHaveScreenshot(`workspace-${scheme}.png`, {
      mask: [page.locator(".app-version")],
    });
  });
}

test("workspace of a new stage on a narrow screen", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize(NARROW);
  await page.goto("/");
  await page.locator('[data-action="new-stage-template"]').click();
  await expect(page.locator(".stage-preview__canvas")).toBeVisible();

  await waitForVisualReady(page);
  await expect(page).toHaveScreenshot("workspace-narrow-dark.png", {
    fullPage: true,
    mask: [page.locator(".app-version")],
  });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("two selected layers are both outlined on the stage", async ({ page }) => {
  // The sample stage (two layers) with a sample sprite sheet, as a folder on disk.
  const testdata = path.join(here, "..", "..", "src", "wasm", "testdata");
  const folder = mkdtempSync(path.join(tmpdir(), "stage-editor-2d-"));
  try {
    // No zoom: the frame is the plain 320 by 240 view, where the layers sit.
    writeFileSync(
      path.join(folder, "stage.def"),
      readFileSync(path.join(testdata, "sample.def"), "utf-8")
        .replace("zoomout = 0.75", "zoomout = 1")
        .replace("zoomin = 1.5", "zoomin = 1"),
    );
    writeFileSync(
      path.join(folder, "stage0.sff"),
      readFileSync(path.join(testdata, "v1-basic.sff")),
    );
    await page.emulateMedia({ colorScheme: "dark" });
    await page.setViewportSize(WIDE);
    await page.goto("/");
    await page
      .locator(".stage-file-input input[type='file']")
      .first()
      .setInputFiles(folder);
    await expect(page.locator(".stage-preview__canvas")).toBeVisible();
    const rows = page.locator("wuik-list-row");
    await rows.nth(0).click();
    await rows.nth(1).click({ modifiers: ["Shift"] });

    await waitForVisualReady(page);
    await expect(page.locator(".workspace__stage")).toHaveScreenshot(
      "stage-two-selected.png",
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("a question opens with the focus on the choice that keeps the work", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize(WIDE);
  await page.goto("/");
  await page.locator('[data-action="new-stage-template"]').click();
  await page.locator('[data-action="add-element"]').click();

  await page.locator('[data-action="open-stage"]').click();

  const keep = page.locator('wuik-dialog [data-action="cancel-dialog"]');
  await expect(keep).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("wuik-dialog")).toHaveCount(0);
  await expect(page.locator(".workspace")).toBeVisible();
});
