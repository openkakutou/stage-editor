import { waitForVisualReady } from "@openkakutou/web-ui-kit/testing/visual-preset";
import { expect, test } from "@playwright/test";

/**
 * The fields the library reads since stage v0.41 (backlog item 029), in French,
 * light and dark, on a wide and a narrow screen: the name, the versions, the
 * colour behind the layers and the debug colour of the Stage tab, and a layer's
 * link to the layer before it and its window. The language is the one the app
 * keeps in local storage under "stage-editor-locale".
 */

const SIZES = {
  1440: { width: 1440, height: 1800 },
  390: { width: 390, height: 1800 },
} as const;

for (const width of [1440, 390] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`the new fields of the stage and of a layer, French, ${scheme}, ${width} px`, async ({
      page,
    }) => {
      await page.addInitScript(() => {
        window.localStorage.setItem("stage-editor-locale", "fr");
      });
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize(SIZES[width]);
      await page.goto("/");
      await page.locator('[data-action="new-stage-template"]').click();
      await expect(page.locator(".stage-preview__canvas")).toBeVisible();

      // A layer, with its link ticked and a window: the Position and Drawing sections.
      await page.locator('[data-action="add-element"]').click();
      const layer = page.locator(".elements-editor");
      await expect(layer).toBeVisible();
      await layer.locator('[data-field="positionLink"]').click();
      await layer.locator('[data-section="drawing"] summary').click();
      await layer.locator('[data-field="maskWindowOn"]').click();
      await expect(
        layer.locator('[data-field="maskWindow.topLeft"]'),
      ).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await waitForVisualReady(page);
      await expect(layer).toHaveScreenshot(
        `layer-fields-fr-${scheme}-${width}.png`,
      );

      // The Stage tab: the three [Info] fields and the Background section.
      await page.getByRole("tab").nth(2).click();
      const stage = page.locator(".characteristics-editor");
      await stage
        .locator(".characteristics-editor__background summary")
        .click();
      await stage.locator('[data-field="bgDef.debugBG"]').click();
      await page.evaluate(() => document.fonts.ready);
      await waitForVisualReady(page);
      await expect(stage).toHaveScreenshot(
        `stage-fields-fr-${scheme}-${width}.png`,
      );
    });
  }
}
