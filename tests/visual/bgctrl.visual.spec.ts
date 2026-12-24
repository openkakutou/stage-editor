import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { waitForVisualReady } from "@openkakutou/web-ui-kit/testing/visual-preset";
import { type Page, expect, test } from "@playwright/test";

/**
 * The BG controllers panel and the playing preview (backlog item 014), on the
 * sample stage with a `[BGCtrlDef]` and a `[BGCtrl]` added to its `.def`, opened
 * from a folder as a user opens one. A keyboard walk (Tab, arrows), playing that
 * never marks the stage unsaved, and a baseline of the panel with the elements
 * its controller acts on outlined.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const testdata = path.join(here, "..", "..", "src", "wasm", "testdata");

const CONTROLLERS = `
[BGCtrlDef wind]
ctrlID = 1
looptime = 100

[BGCtrl 1]
type = posadd
time = 0, 50
x = 1

[BGCtrl 2]
type = visible
time = 60
value = 0
`;

function writeStageFolder(): string {
  const folder = mkdtempSync(path.join(tmpdir(), "stage-editor-bgctrl-"));
  const def = readFileSync(path.join(testdata, "sample.def"), "utf-8").replace(
    "[BG cloud]\n",
    "[BG cloud]\nid = 1\n",
  );
  writeFileSync(path.join(folder, "stage.def"), `${def}\n${CONTROLLERS}`);
  writeFileSync(
    path.join(folder, "stage0.sff"),
    readFileSync(path.join(testdata, "v1-basic.sff")),
  );
  return folder;
}

async function open(page: Page, folder: string): Promise<void> {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page
    .locator(".stage-file-input input[type='file']")
    .first()
    .setInputFiles(folder);
  await expect(page.locator(".stage-preview__canvas")).toBeVisible();
  await page.getByRole("tab", { name: "Controllers" }).click();
}

test("the list is one Tab stop, the arrow keys move in it, and Tab goes on to the fields", async ({
  page,
}) => {
  const folder = writeStageFolder();
  try {
    await open(page, folder);
    const rows = page.locator(".bgctrl-editor__list wuik-list-row");
    await expect(rows).toHaveCount(3);

    // From the last action that is on (the others wait for a selection), one Tab enters the list...
    await page.getByRole("button", { name: "Add group" }).focus();
    await page.keyboard.press("Tab");
    const firstRow = rows.nth(0).locator("button");
    await expect(firstRow).toBeFocused();

    // ...the arrows move the selection and the focus inside it...
    await page.keyboard.press("ArrowDown");
    await expect(rows.nth(1)).toHaveAttribute("selected", "");
    await expect(rows.nth(1).locator("button")).toBeFocused();
    await expect(page.locator('[data-field="bgctrl-type"]')).toHaveValue(
      "posadd",
    );
    await page.keyboard.press("End");
    await expect(rows.nth(2)).toHaveAttribute("selected", "");

    // ...and one Tab leaves it for the controller's fields.
    await page.keyboard.press("Tab");
    await expect(page.locator('[data-field="bgctrl-type"]')).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator('[data-field="bgctrl-time"]')).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(rows.nth(2).locator("button")).toBeFocused();
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("a field's error shows beside it and the stage keeps what it had", async ({
  page,
}) => {
  const folder = writeStageFolder();
  try {
    await open(page, folder);
    await page.locator(".bgctrl-editor__list wuik-list-row").nth(1).click();

    const x = page.locator('[data-field="bgctrl-param-x"]');
    await x.fill("abc");
    await page.keyboard.press("Tab");

    await expect(x).toHaveAttribute("aria-invalid", "true");
    await expect(
      x.locator("xpath=..").locator(".bgctrl-editor__field-error"),
    ).toContainText("number");
    await expect(page.locator(".app-unsaved")).toHaveAttribute(
      "data-state",
      "saved",
    );
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("playing, stepping and resetting move the tick and never mark the stage unsaved", async ({
  page,
}) => {
  const folder = writeStageFolder();
  try {
    await open(page, folder);
    const tick = page.locator(".stage-preview__tick");
    await expect(tick).toHaveText("Tick 0");

    await page.getByRole("button", { name: "Step", exact: true }).click();
    await expect(tick).toHaveText("Tick 1");

    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect
      .poll(async () =>
        Number((await tick.textContent())?.replace("Tick ", "")),
      )
      .toBeGreaterThan(20);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    await expect(page.locator(".app-unsaved")).toHaveAttribute(
      "data-state",
      "saved",
    );

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await expect(tick).toHaveText("Tick 0");
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("an edit of a controller is seen on the stage at once, and undo takes it back", async ({
  page,
}) => {
  const folder = writeStageFolder();
  try {
    await open(page, folder);
    await page.locator(".bgctrl-editor__list wuik-list-row").nth(1).click();
    // Step into the group's window, where posadd moves the cloud.
    for (let step = 0; step < 5; step += 1) {
      await page.getByRole("button", { name: "Step", exact: true }).click();
    }
    const canvas = page.locator(".stage-preview__canvas");
    await waitForVisualReady(page);
    const before = await canvas.screenshot();

    const x = page.locator('[data-field="bgctrl-param-x"]');
    await x.fill("40");
    await page.keyboard.press("Tab");
    await expect(page.locator(".app-unsaved")).toHaveAttribute(
      "data-state",
      "unsaved",
    );
    await expect
      .poll(async () => (await canvas.screenshot()).equals(before))
      .toBe(false);

    await page.locator('[data-action="undo"]').click();
    await expect(page.locator(".app-unsaved")).toHaveAttribute(
      "data-state",
      "saved",
    );
    await expect
      .poll(async () => (await canvas.screenshot()).equals(before))
      .toBe(true);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test("the panel with a controller selected, and the elements it acts on outlined", async ({
  page,
}) => {
  const folder = writeStageFolder();
  try {
    await open(page, folder);
    await page.locator(".bgctrl-editor__list wuik-list-row").nth(1).click();

    await waitForVisualReady(page);
    await expect(page).toHaveScreenshot("bgctrl-panel.png", {
      mask: [page.locator(".app-version")],
    });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
