import { readFileSync } from "node:fs";
import path from "node:path";
import { CommandStack } from "@openkakutou/web-ui-kit";
// The BG controller panel on a real stage (cvs2london, a copy in
// src/wasm/testdata/real-stages), through the real stage module: an edit
// changes its own lines in the saved file, and undoing every edit gives the
// original bytes back (stage decision 019).
import { commitKitField } from "../test-support/kit-fields.ts";
import "@openkakutou/web-ui-kit";
import { beforeEach, describe, expect, it } from "vitest";
import {
  loadStage,
  resetWasmBridgeForTests,
  saveStage,
} from "../wasm/bridge.ts";
import type { WasmBridgeOptions } from "../wasm/bridge.ts";
import { renderBgCtrlEditor } from "./bgctrl-editor.ts";

const publicWasmDir = path.resolve(
  import.meta.dirname,
  "..",
  "..",
  "public",
  "wasm",
);
const options: WasmBridgeOptions = {
  fetchWasmExecSource: async () =>
    readFileSync(path.join(publicWasmDir, "wasm_exec.js"), "utf-8"),
  fetchWasmBytes: async () =>
    new Uint8Array(readFileSync(path.join(publicWasmDir, "stage.wasm"))),
};
const original = new Uint8Array(
  readFileSync(
    path.join(
      import.meta.dirname,
      "..",
      "wasm",
      "testdata",
      "real-stages",
      "cvs2london.def",
    ),
  ),
);

beforeEach(() => {
  resetWasmBridgeForTests();
});

async function open() {
  const loaded = await loadStage(original, options);
  if (!loaded.ok) throw new Error(loaded.error);
  const root = document.createElement("div");
  document.body.appendChild(root);
  const history = new CommandStack();
  renderBgCtrlEditor(root, root, loaded.stage, {
    onChange: (command) => history.push(command),
    onTargetsChange: () => {},
  });
  return { stage: loaded.stage, root, history };
}

async function savedText(
  stage: Parameters<typeof saveStage>[1],
): Promise<string> {
  const saved = await saveStage(original, stage, options);
  if (!saved.ok) throw new Error(saved.error);
  return new TextDecoder().decode(saved.bytes);
}

function changedLines(before: string, after: string): string[] {
  const a = before.split("\n");
  const b = after.split("\n");
  const out: string[] = [];
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    if (a[i] !== b[i]) out.push(`${a[i] ?? ""} => ${b[i] ?? ""}`);
  }
  return out;
}

const originalText = new TextDecoder().decode(original);

function edit(root: HTMLElement, field: string, value: string): void {
  const input = root.querySelector<HTMLInputElement>(`[data-field="${field}"]`);
  if (!input) throw new Error(`no field ${field}`);
  commitKitField(input, value);
}

describe("the BG controller panel on cvs2london", () => {
  it("saves an unchanged stage byte for byte, with the panel open", async () => {
    const { stage } = await open();
    expect(
      Buffer.from(await savedText(stage)).equals(Buffer.from(original)),
    ).toBe(true);
  });

  it("changes one line for a parameter edit, then the original bytes come back with undo", async () => {
    const { stage, root, history } = await open();
    root
      .querySelector<HTMLElement>("wuik-list-row[data-bgctrl-controller]")
      ?.click();

    edit(root, "bgctrl-param-add", "200, 0, 0");

    const lines = changedLines(originalText, await savedText(stage));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/add = 240,0,0[\s\S]* => add = 200,0,0/);
    history.undo();
    expect(await savedText(stage)).toBe(originalText);
  });

  it("changes one line for the time of a controller", async () => {
    const { stage, root } = await open();
    root
      .querySelector<HTMLElement>("wuik-list-row[data-bgctrl-controller]")
      ?.click();

    edit(root, "bgctrl-time", "9");

    const lines = changedLines(originalText, await savedText(stage));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/time = 5[\s\S]* => time = 9/);
  });

  it("adds the lines of a new controller and no other, and undo takes them away", async () => {
    const { stage, root, history } = await open();
    root
      .querySelector<HTMLElement>(
        'wuik-list-row[data-bgctrl-group="0"]:not([data-bgctrl-controller])',
      )
      ?.click();
    root.querySelector<HTMLElement>('[data-action="add-bgctrl"]')?.click();
    edit(root, "bgctrl-time", "30");

    const text = await savedText(stage);
    const added = changedLines(originalText, text).join("\n");
    expect(text).toContain("[BGCtrl");
    expect(added).toMatch(/type = visible/i);
    expect(text.replace(/\r/g, "").split("\n").length).toBeGreaterThan(
      originalText.replace(/\r/g, "").split("\n").length,
    );
    // Everything of the original is still there, in order.
    const kept = originalText.split("\n").filter((line) => line.trim() !== "");
    let at = 0;
    for (const line of text.split("\n")) {
      if (line === kept[at]) at += 1;
    }
    expect(at).toBe(kept.length);

    history.undo();
    history.undo();
    expect(await savedText(stage)).toBe(originalText);
  });

  it("removes a controller's lines with it, and undo brings them back as they were", async () => {
    const { stage, root, history } = await open();
    root
      .querySelector<HTMLElement>("wuik-list-row[data-bgctrl-controller]")
      ?.click();
    root.querySelector<HTMLElement>('[data-action="remove-bgctrl"]')?.click();

    const text = await savedText(stage);
    expect(text).not.toMatch(/\[BGCtrl 1\]/i);
    expect(text).toMatch(/\[BGCtrlDef 1\]/i);

    history.undo();
    expect(await savedText(stage)).toBe(originalText);
  });
});
