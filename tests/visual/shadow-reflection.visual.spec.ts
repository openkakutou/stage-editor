import { waitForVisualReady } from "@openkakutou/web-ui-kit/testing/visual-preset";
import { expect, test } from "@playwright/test";

/**
 * Baseline screenshots of the shadow and reflection panels of a new stage
 * (backlog item 018), in both languages. The language is the one the app
 * keeps in local storage under "stage-editor-locale".
 */

for (const locale of ["en", "fr"]) {
  test(`shadow and reflection panels in ${locale} match their baseline`, async ({
    page,
  }) => {
    await page.addInitScript((value) => {
      window.localStorage.setItem("stage-editor-locale", value);
    }, locale);
    await page.goto("/");
    await page.locator('[data-action="new-stage-blank"]').click();

    const shadow = page.locator(".characteristics-editor__shadow");
    const reflection = page.locator(".characteristics-editor__reflection");
    await expect(shadow).toBeVisible();

    await waitForVisualReady(page);
    await expect(shadow).toHaveScreenshot(`shadow-panel-${locale}.png`);
    await expect(reflection).toHaveScreenshot(`reflection-panel-${locale}.png`);
  });
}
