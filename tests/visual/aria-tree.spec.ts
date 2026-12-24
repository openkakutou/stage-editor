import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { waitForVisualReady } from "@openkakutou/web-ui-kit/testing/visual-preset";
import { type Page, expect, test } from "@playwright/test";

/**
 * What a screen reader is given: the accessibility tree Chromium builds for
 * each part of the editor (Playwright's `ariaSnapshot`: role, accessible name,
 * state), kept as a YAML file per part, as the kit does for its own dev page.
 * A name that disappears, a role that changes or a state that is no longer
 * exposed shows up as a diff here, which no screenshot sees. The files are made
 * in the pinned container (`--update-snapshots`), and read.
 */

const testdata = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "src",
  "wasm",
  "testdata",
);

const FIRE = `
[BG fire]
type = anim
actionno = 1
layerno = 0
start = 0,0

[Begin Action 1]
0,0, 0,0, 10
1,0, 0,0, 20
0,0, 5,5, 30
`;

/** The sample stage with an animation, in a folder, opened. */
async function openAnimated(page: Page): Promise<() => void> {
  const folder = mkdtempSync(path.join(tmpdir(), "stage-editor-aria-"));
  writeFileSync(
    path.join(folder, "sample.def"),
    `${readFileSync(path.join(testdata, "sample.def"), "utf-8")}\n${FIRE}`,
  );
  writeFileSync(
    path.join(folder, "stage0.sff"),
    readFileSync(path.join(testdata, "v1-basic.sff")),
  );
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page
    .locator(".stage-file-input input[type='file']")
    .first()
    .setInputFiles(folder);
  await expect(page.locator(".stage-preview__canvas")).toBeVisible();
  return () => rmSync(folder, { recursive: true, force: true });
}

const tree = (page: Page, name: string) =>
  expect(page.locator("body")).toMatchAriaSnapshot({
    name: `${name}.aria.yml`,
  });

test("the first screen has the accessibility tree its snapshot says", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await waitForVisualReady(page);
  await tree(page, "launch");
});

test("the layers of a stage with an animation, the strip and the fields of a frame", async ({
  page,
}) => {
  const done = await openAnimated(page);
  try {
    await page.locator("wuik-list-row", { hasText: "fire · anim" }).click();
    await expect(page.locator(".frame-strip__cell")).toHaveCount(3);
    await page.locator(".frame-strip__cell").nth(1).click();
    await waitForVisualReady(page);
    await tree(page, "layers-animation");
  } finally {
    done();
  }
});

test("the strip folded", async ({ page }) => {
  const done = await openAnimated(page);
  try {
    await page.locator("wuik-list-row", { hasText: "fire · anim" }).click();
    await page.locator('[data-action="fold-frames"]').click();
    await waitForVisualReady(page);
    await expect(page.locator(".frame-strip")).toMatchAriaSnapshot({
      name: "strip-folded.aria.yml",
    });
  } finally {
    done();
  }
});

for (const [tab, name] of [
  ["Controllers", "controllers"],
  ["Stage", "stage"],
  ["Keys", "keys"],
] as const) {
  test(`the ${tab} tab`, async ({ page }) => {
    const done = await openAnimated(page);
    try {
      await page.getByRole("tab", { name: tab }).click();
      await waitForVisualReady(page);
      await expect(page.getByRole("tabpanel")).toMatchAriaSnapshot({
        name: `tab-${name}.aria.yml`,
      });
    } finally {
      done();
    }
  });
}

test("the sprite picker open", async ({ page }) => {
  const done = await openAnimated(page);
  try {
    await page.locator("wuik-list-row", { hasText: "fire · anim" }).click();
    await page.locator('[data-action="choose-frame-sprite"]').first().click();
    await waitForVisualReady(page);
    await expect(page.locator("wuik-dialog[open]")).toMatchAriaSnapshot({
      name: "sprite-picker.aria.yml",
    });
  } finally {
    done();
  }
});

test("the unsaved-changes question open", async ({ page }) => {
  const done = await openAnimated(page);
  try {
    await page.locator('[data-action="add-element"]').click();
    await page.locator('[data-action="open-stage"]').click();
    await waitForVisualReady(page);
    await expect(page.locator("wuik-dialog[open]")).toMatchAriaSnapshot({
      name: "confirm-dialog.aria.yml",
    });
  } finally {
    done();
  }
});
