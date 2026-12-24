import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const testdata = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "src",
  "wasm",
  "testdata",
);

/**
 * The arrow keys of the focused stage move the selected element (backlog item
 * 022), in a real browser. The pointer drag is covered by the jsdom tests of
 * the stage preview and by the real-module placement test: the sample sheet
 * draws nothing a pointer could press, so no real-pointer drag test exists.
 */

/** The sample stage in a folder, opened; `done` removes the folder. */
async function openSample(page: import("@playwright/test").Page) {
  const folder = mkdtempSync(path.join(tmpdir(), "stage-editor-drag-"));
  writeFileSync(
    path.join(folder, "sample.def"),
    readFileSync(path.join(testdata, "sample.def")),
  );
  writeFileSync(
    path.join(folder, "stage0.sff"),
    readFileSync(path.join(testdata, "v1-basic.sff")),
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page
    .locator(".stage-file-input input[type='file']")
    .first()
    .setInputFiles(folder);
  await expect(page.locator(".stage-preview__canvas")).toBeVisible();
  return () => rmSync(folder, { recursive: true, force: true });
}

async function startOf(page: import("@playwright/test").Page) {
  const x = await page
    .getByRole("spinbutton", { name: "Start X", exact: true })
    .inputValue();
  const y = await page
    .getByRole("spinbutton", { name: "Start Y", exact: true })
    .inputValue();
  return { x: Number(x), y: Number(y) };
}

type Page = import("@playwright/test").Page;

async function selectFirst(page: Page) {
  await page.locator("wuik-list-row[data-element-index]").first().click();
}

test("the arrow keys of the focused stage move the selection by 1, and by 10 with Shift", async ({
  page,
}) => {
  const done = await openSample(page);
  try {
    await selectFirst(page);
    const before = await startOf(page);

    await page.locator(".stage-preview__stack").focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Shift+ArrowDown");

    expect(await startOf(page)).toEqual({ x: before.x + 1, y: before.y + 10 });
  } finally {
    done();
  }
});
