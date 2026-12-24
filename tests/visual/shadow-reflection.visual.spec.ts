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
    // Tall enough for the whole panel: the workspace's side column scrolls.
    await page.setViewportSize({ width: 1440, height: 1800 });
    await page.goto("/");
    await page.locator('[data-action="new-stage-blank"]').click();
    // The panels live in the workspace's "Stage" section.
    await page.getByRole("tab", { name: "Stage" }).click();

    // The panels reflow when the web fonts arrive: measure after that.
    await page.evaluate(() => document.fonts.ready);
    const shadow = page.locator(".characteristics-editor__shadow");
    const reflection = page.locator(".characteristics-editor__reflection");
    // The sections fold; these two are closed until asked for.
    await shadow.locator("summary").click();
    await reflection.locator("summary").click();
    await expect(shadow).toBeVisible();

    await waitForVisualReady(page);
    await expect(shadow).toHaveScreenshot(`shadow-panel-${locale}.png`);
    await expect(reflection).toHaveScreenshot(`reflection-panel-${locale}.png`);
  });
}
