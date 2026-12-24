// The animation editor against the real stage module and real stages of the
// ikemen-quick-versus collection (skipped where it is not checked out): each
// kind of edit made through the editor's own controls is saved, the saved file
// read again gives the same animation, only its own lines changed, and undoing
// every edit saves the original file byte for byte.
import "@openkakutou/web-ui-kit";
import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { CommandStack } from "@openkakutou/web-ui-kit";
import { beforeEach, describe, expect, it } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import {
  loadStage,
  resetWasmBridgeForTests,
  saveStage,
} from "../wasm/bridge.ts";
import type { BGElement, StageData } from "../wasm/types.ts";
import { buildAnimationEditor } from "./animation-editor.ts";
import { buildFrameStrip } from "./frame-strip.ts";

await initAppI18n();

const publicWasmDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
);
const options = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(publicWasmDir, "stage.wasm"))),
};
const corpus = path.join(
  os.homedir(),
  "workspace",
  "ikemen-quick-versus",
  "stages",
);

beforeEach(() => {
  resetWasmBridgeForTests();
});

function defsOf(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return defsOf(full);
    return entry.name.toLowerCase().endsWith(".def") ? [full] : [];
  });
}

function differences(before: string, after: string) {
  const counts = new Map<string, number>();
  for (const line of before.split("\n"))
    counts.set(line, (counts.get(line) ?? 0) + 1);
  const added: string[] = [];
  for (const line of after.split("\n")) {
    const left = counts.get(line) ?? 0;
    if (left > 0) counts.set(line, left - 1);
    else added.push(line);
  }
  const removed = [...counts.entries()].flatMap(([line, n]) =>
    Array(n).fill(line),
  );
  return { added, removed };
}

describe.skipIf(!existsSync(corpus))(
  "the animation editor on real stages",
  () => {
    it("edits, saves, reopens and undoes each kind of edit on three stages", async () => {
      const candidates: { file: string; original: Uint8Array }[] = [];
      const folders = new Set<string>();
      for (const file of defsOf(corpus).sort()) {
        if (folders.has(path.dirname(file))) continue;
        const original = new Uint8Array(readFileSync(file));
        const loaded = await loadStage(original, options);
        if (!loaded.ok) continue;
        const animated = (loaded.stage.elements ?? []).some(
          (element) =>
            element.type === "anim" &&
            (loaded.stage.animations?.[String(element.actionNumber)]?.frames
              .length ?? 0) >= 3,
        );
        if (animated) {
          folders.add(path.dirname(file));
          candidates.push({ file, original });
        }
        if (candidates.length === 3) break;
      }
      expect(candidates).toHaveLength(3);

      for (const { file, original } of candidates) {
        const loaded = await loadStage(original, options);
        if (!loaded.ok) throw new Error(loaded.error);
        const stage: StageData = loaded.stage;
        const element = (stage.elements ?? []).find(
          (candidate: BGElement) =>
            candidate.type === "anim" &&
            (stage.animations?.[String(candidate.actionNumber)]?.frames
              .length ?? 0) >= 3,
        ) as BGElement;
        const key = String(element.actionNumber);
        const stack = new CommandStack();
        const root = document.createElement("div");
        document.body.append(root);
        const chosen = { index: 1 };
        const strip = document.createElement("div");
        const fields = document.createElement("div");
        root.append(strip, fields);
        const render = (): void => {
          const built = buildFrameStrip({
            stage,
            element,
            chosen: chosen.index,
            folded: false,
            onChoose: (index) => {
              chosen.index = index;
              render();
            },
            onFold: () => {},
            onChange: (command) => stack.push(command),
            changed: render,
          });
          strip.replaceChildren(...(built ? [built.element] : []));
          fields.replaceChildren(
            buildAnimationEditor({
              stage,
              element,
              frame: chosen.index,
              onChange: (command) => stack.push(command),
              rerender: render,
            }),
          );
        };
        render();
        const host = (field: string) => {
          const found = fields.querySelector<HTMLElement>(
            `[data-field="${field}"]`,
          );
          if (!found) throw new Error(field);
          return found;
        };
        const setField = (field: string, value: string) =>
          host(field).dispatchEvent(
            new CustomEvent("wuik-change", {
              detail: { value },
              bubbles: true,
            }),
          );
        const flip = (field: string) =>
          host(field).dispatchEvent(
            new CustomEvent("wuik-change", {
              detail: { checked: !host(field).hasAttribute("checked") },
              bubbles: true,
            }),
          );
        const pressKey = (name: string, altKey = false) =>
          strip.querySelector(".frame-strip__cells")?.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: name,
              altKey,
              bubbles: true,
            }),
          );

        const kinds: [string, () => void][] = [
          ["time", () => setField("frame-time", "13")],
          [
            "offset",
            () =>
              host("frame-offset").dispatchEvent(
                new CustomEvent("wuik-change", {
                  detail: { first: "7", second: "0" },
                  bubbles: true,
                }),
              ),
          ],
          ["flip", () => flip("frame-flip-h")],
          ["blend", () => setField("frame-blend-kind", "addAlpha")],
          [
            "add",
            () =>
              strip
                .querySelector<HTMLElement>('[data-action="strip-add-frame"]')
                ?.click(),
          ],
          [
            "duplicate",
            () =>
              strip
                .querySelector<HTMLElement>('[data-action="strip-add-frame"]')
                ?.click(),
          ],
          ["reorder", () => pressKey("ArrowLeft", true)],
          ["remove", () => pressKey("Delete")],
          [
            "loopstart",
            () =>
              setField(
                "loop-start",
                host("loop-start").getAttribute("value") === "0" ? "1" : "0",
              ),
          ],
        ];
        const originalText = Buffer.from(original).toString("utf-8");
        for (const [kind, make] of kinds) {
          make();
          const saved = await saveStage(original, stage, options);
          if (!saved.ok) throw new Error(`${file} ${kind}: ${saved.error}`);
          const reopened = await loadStage(saved.bytes, options);
          if (!reopened.ok)
            throw new Error(`${file} ${kind}: ${reopened.error}`);
          expect(
            reopened.stage.animations?.[key],
            `${path.basename(file)} ${kind}`,
          ).toEqual(stage.animations?.[key]);
          // The edits so far are all in this animation's block: other lines of
          // the file are as written, whatever the lines of the block are.
          const { added, removed } = differences(
            originalText,
            Buffer.from(saved.bytes).toString("utf-8"),
          );
          const block = (line: string) =>
            /^\s*(-?\d+\s*,|loopstart|clsn)/i.test(line) || line.trim() === "";
          expect(
            added.every(block),
            `${path.basename(file)} ${kind} added ${JSON.stringify(added)}`,
          ).toBe(true);
          expect(
            removed.every(block),
            `${path.basename(file)} ${kind} removed ${JSON.stringify(removed)}`,
          ).toBe(true);
        }
        while (stack.canUndo) stack.undo();
        render();
        const back = await saveStage(original, stage, options);
        if (!back.ok) throw new Error(back.error);
        expect(
          Buffer.from(back.bytes).equals(Buffer.from(original)),
          `${path.basename(file)} undone`,
        ).toBe(true);
        appendFileSync(
          process.env.ANIMATION_LOG ?? os.devNull,
          `${path.basename(file)}: ${kinds.map(([k]) => k).join(", ")} saved, reopened, undone\n`,
        );
      }
    }, 120_000);
  },
);
