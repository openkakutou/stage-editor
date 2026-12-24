import { createVisualProjectConfig } from "@openkakutou/web-ui-kit/testing/visual-preset";
import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env.CI);

export default defineConfig({
  ...createVisualProjectConfig({
    testDir: "./tests/visual",
    outputDir: "./test-results",
    use: { baseURL: "http://localhost:4173" },
    // The kit's preset allows 2% of different pixels: a moved panel or a changed
    // toolbar label (under 0.1% of a 1440 by 900 page) passed against an old
    // baseline. Two runs of the whole suite in the pinned container differ by 0
    // pixels (item 019), so 0.02% (about 260 pixels at 1440 by 900) leaves room
    // for a font or driver update and still fails a panel moved by 4 pixels.
    expect: {
      toHaveScreenshot: {
        maxDiffPixelRatio: 0.0002,
        // The toolbar's version has a fixed width in a screenshot (a release
        // must not move what is beside it).
        stylePath: "./tests/visual/screenshot.css",
      },
    },
  }),
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Self-contained: rebuilds before serving, so `npm run test:visual` is
    // runnable on its own (no separate manual `npm run build` step) —
    // mirrors `stage-viewer-web`'s own identical config.
    command: "npm run build && npm run preview -- --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: !isCI,
    timeout: 60_000,
  },
});
