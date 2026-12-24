import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { waitForVisualReady } from "@openkakutou/web-ui-kit/testing/visual-preset";
import { expect, test } from "@playwright/test";

/**
 * The frames of an anim element's animation (backlog item 023), in a real
 * browser: the strip under the stage, the chosen frame's fields on the right,
 * the stage playing the animation, reorder, remove, undo, and the drag of the
 * element and of the frame's offset with the fields following the pointer.
 */

type Page = import("@playwright/test").Page;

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

async function openAnimated(page: Page, scheme: "dark" | "light" = "dark") {
  const folder = mkdtempSync(path.join(tmpdir(), "stage-editor-anim-"));
  writeFileSync(
    path.join(folder, "sample.def"),
    `${readFileSync(path.join(testdata, "sample.def"), "utf-8")}\n${FIRE}`,
  );
  writeFileSync(
    path.join(folder, "stage0.sff"),
    readFileSync(path.join(testdata, "v1-basic.sff")),
  );
  await page.emulateMedia({ colorScheme: scheme });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page
    .locator(".stage-file-input input[type='file']")
    .first()
    .setInputFiles(folder);
  await expect(page.locator(".stage-preview__canvas")).toBeVisible();
  await page.locator("wuik-list-row", { hasText: "fire · anim" }).click();
  await expect(page.locator(".frame-strip__cell")).toHaveCount(3);
  return () => rmSync(folder, { recursive: true, force: true });
}

const times = (page: Page) =>
  page.locator(".frame-strip__time").allTextContents();

test("a frame is chosen, its time changed and seen, the strip reordered and a frame removed, and undo gives them back", async ({
  page,
}) => {
  const done = await openAnimated(page);
  try {
    expect(await times(page)).toEqual(["10", "20", "30"]);

    await page.locator(".frame-strip__cell").nth(1).click();
    await expect(page.locator(".animation-editor__frame-title")).toHaveText(
      "Animation 1 · frame 2 of 3",
    );
    await page.locator('[data-field="frame-time"] input').fill("12");
    await page.locator('[data-field="frame-time"] input').blur();
    expect(await times(page)).toEqual(["10", "12", "30"]);

    await page.locator(".frame-strip__cell").nth(1).focus();
    await page.keyboard.press("Alt+ArrowRight");
    expect(await times(page)).toEqual(["10", "30", "12"]);

    await page.keyboard.press("Delete");
    expect(await times(page)).toEqual(["10", "30"]);

    for (let undo = 0; undo < 3; undo += 1) {
      await page.locator('[data-action="undo"]').click();
    }
    expect(await times(page)).toEqual(["10", "20", "30"]);
  } finally {
    done();
  }
});

test("playing the stage marks the frame it shows in the strip, and choosing a frame puts the stage on it", async ({
  page,
}) => {
  const done = await openAnimated(page);
  try {
    await page.locator(".frame-strip__cell").nth(2).click();
    await expect(page.locator(".stage-preview__tick")).toHaveText("Tick 30");
    await expect(
      page.locator(".frame-strip__cell[data-current]"),
    ).toHaveAttribute("data-frame-index", "2");

    await page.getByRole("button", { name: "Reset", exact: true }).click();
    await page.getByRole("button", { name: "Play", exact: true }).click();
    const seen = new Set<string>();
    await expect
      .poll(async () => {
        const index = await page
          .locator(".frame-strip__cell[data-current]")
          .getAttribute("data-frame-index");
        if (index !== null) seen.add(index);
        return seen.size;
      })
      .toBeGreaterThanOrEqual(2);
  } finally {
    done();
  }
});

test("the blend is chosen with its strengths, not typed as a code", async ({
  page,
}) => {
  const done = await openAnimated(page);
  try {
    await page.locator(".frame-strip__cell").first().click();
    await page
      .locator('[data-field="frame-blend-kind"] select')
      .selectOption("addAlpha");
    await page.locator('[data-field="frame-blend-src"] input').fill("200");
    await page.locator('[data-field="frame-blend-src"] input').blur();

    await expect(
      page.locator('[data-field="frame-blend-dst"] input'),
    ).toHaveValue("128");
    await expect(
      page.locator('[data-field="frame-blend-src"] input'),
    ).toHaveValue("200");
  } finally {
    done();
  }
});

/**
 * The middle of the stage in the overview, which is inside the box of the fire
 * (checked on a capture): the sample's layers are drawn around the origin,
 * which the game window does not show at its opening.
 */
async function pointOnFire(page: Page) {
  await page.getByRole("combobox", { name: "View" }).selectOption("overview");
  await waitForVisualReady(page);
  const canvas = await page.locator(".stage-preview__canvas").boundingBox();
  if (!canvas) throw new Error("no canvas");
  return {
    x: canvas.x + canvas.width / 2,
    y: canvas.y + canvas.height / 2,
    perViewPixel: canvas.width / 320,
  };
}

test("dragging the element moves its start and the fields follow at once; Alt+drag moves the chosen frame's offset instead", async ({
  page,
}) => {
  const done = await openAnimated(page);
  try {
    const { x, y, perViewPixel } = await pointOnFire(page);
    const offsetX = () =>
      page
        .getByRole("group", { name: "Offset" })
        .getByRole("spinbutton", { name: "X" });
    const field = (label: string) =>
      page.getByRole("spinbutton", { name: label, exact: true });
    const startX = Number(await field("Start X").inputValue());
    const offsetBefore = Number(await offsetX().inputValue());

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 20 * perViewPixel, y, { steps: 5 });
    // The fields follow while the button is still down.
    await expect
      .poll(async () => Number(await field("Start X").inputValue()))
      .toBeGreaterThan(startX + 10);
    await page.mouse.up();
    expect(Number(await offsetX().inputValue())).toBe(offsetBefore);

    await page.keyboard.down("Alt");
    await page.mouse.move(x + 20 * perViewPixel, y);
    await page.mouse.down();
    await page.mouse.move(x + 40 * perViewPixel, y, { steps: 5 });
    await expect
      .poll(async () => Number(await offsetX().inputValue()))
      .toBeGreaterThan(offsetBefore + 10);
    await page.mouse.up();
    await page.keyboard.up("Alt");
    expect(Number(await field("Start X").inputValue())).toBeGreaterThan(
      startX + 10,
    );
  } finally {
    done();
  }
});

test("the strip folds, and the stage keeps its size with it open at 1440 by 900", async ({
  page,
}) => {
  const done = await openAnimated(page);
  try {
    const stack = page.locator(".stage-preview__stack");
    const open = await stack.boundingBox();
    expect(open?.width).toBeGreaterThanOrEqual(600);
    expect(open?.height).toBeGreaterThanOrEqual(450);

    await page.locator('[data-action="fold-frames"]').click();
    await expect(page.locator(".frame-strip__body")).toBeHidden();
    const folded = await stack.boundingBox();
    expect(folded?.width).toBeGreaterThanOrEqual(open?.width ?? 0);
  } finally {
    done();
  }
});

for (const scheme of ["dark", "light"] as const) {
  test(`the strip and the fields of a frame, ${scheme} theme`, async ({
    page,
  }) => {
    const done = await openAnimated(page, scheme);
    try {
      await page.locator(".frame-strip__cell").nth(1).click();
      await waitForVisualReady(page);
      await expect(page.locator(".frame-strip")).toHaveScreenshot(
        `frame-strip-${scheme}.png`,
      );
    } finally {
      done();
    }
  });
}
