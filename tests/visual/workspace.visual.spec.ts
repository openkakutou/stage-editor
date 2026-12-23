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
