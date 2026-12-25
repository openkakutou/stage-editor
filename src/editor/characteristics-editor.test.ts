import type { Command } from "@openkakutou/web-ui-kit";
import { describe, expect, it, vi } from "vitest";
import { initAppI18n } from "../i18n/i18n.ts";
import {
  commitKitField,
  toggleKitField,
  typeInKitField,
} from "../test-support/kit-fields.ts";
import type { StageData } from "../wasm/types.ts";
import {
  defaultReflection,
  defaultShadow,
} from "../wizard/new-stage-defaults.ts";
import { renderCharacteristicsEditor } from "./characteristics-editor.ts";

function stageWith(overrides: Partial<StageData> = {}): StageData {
  return {
    name: "Training Room",
    author: "Elecbyte",
    bgDef: {
      spriteFile: "stage0.sff",
      localCoordWidth: 320,
      localCoordHeight: 240,
      zOffset: 220,
      zoomOut: 0.75,
      zoomIn: 1.5,
      modelFile: "",
      near: 0,
      far: 0,
      fov: 0,
      yShift: 0,
      tension: 50,
    },
    elements: null,
    cameraBounds: { left: -180, right: 180, high: -240, low: 0 },
    stageBoundaries: { left: -1000, right: 1000, topBound: 0, bottomBound: 0 },
    model: {
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      scaleX: 0,
      scaleY: 0,
      scaleZ: 0,
      environment: "",
      environmentIntensity: 0,
    },
    written3D: {
      modelSection: false,
      modelOffset: false,
      modelScale: false,
      near: false,
      far: false,
      fov: false,
      yShift: false,
    },
    scaling: {
      depthToScreen: 0,
      topZ: 0,
      bottomZ: 0,
      topScale: 0,
      bottomScale: 0,
    },
    playerStartZ: { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0, p7: 0, p8: 0 },
    shadow: defaultShadow(),
    reflection: defaultReflection(),
    ...overrides,
  };
}

function inputFor(root: HTMLElement, field: string): HTMLInputElement {
  const el = root.querySelector<HTMLInputElement>(`[data-field="${field}"]`);
  if (!el) throw new Error(`no input for field ${field}`);
  return el;
}

describe("renderCharacteristicsEditor", () => {
  it("pre-fills every field with the loaded stage's current values", () => {
    const root = document.createElement("div");
    const stage = stageWith();

    renderCharacteristicsEditor(root, stage, {});

    expect(inputFor(root, "name").value).toBe("Training Room");
    expect(inputFor(root, "author").value).toBe("Elecbyte");
    expect(inputFor(root, "cameraBounds.left").value).toBe("-180");
    expect(inputFor(root, "cameraBounds.high").value).toBe("-240");
    expect(inputFor(root, "stageBoundaries.topBound").value).toBe("0");
  });

  it("labels camera and boundary fields with their own context, not a bare direction", () => {
    const root = document.createElement("div");
    renderCharacteristicsEditor(root, stageWith(), {});

    const cameraLabel = root.querySelector(
      'label[for="characteristics-editor-cameraBounds.left"]',
    );
    const boundaryLabel = root.querySelector(
      'label[for="characteristics-editor-stageBoundaries.left"]',
    );
    expect(cameraLabel?.textContent).toMatch(/camera/i);
    expect(boundaryLabel?.textContent).toMatch(/boundary|stage/i);
    expect(cameraLabel?.textContent).not.toBe(boundaryLabel?.textContent);
  });

  it("commits a text field edit live, mutating the given stage object in place", () => {
    const root = document.createElement("div");
    const stage = stageWith();
    const onChange = vi.fn();

    renderCharacteristicsEditor(root, stage, { onChange });

    const input = inputFor(root, "author");
    input.value = "";
    typeInKitField(input);

    expect(stage.author).toBe("");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("commits a valid numeric field edit on blur, mutating the nested object in place", () => {
    const root = document.createElement("div");
    const stage = stageWith();
    const onChange = vi.fn();

    renderCharacteristicsEditor(root, stage, { onChange });

    const input = inputFor(root, "cameraBounds.left");
    input.value = "-200";
    commitKitField(input);

    expect(stage.cameraBounds.left).toBe(-200);
    // The unrelated stage-boundaries "left" field must stay untouched —
    // camera bounds and stage boundaries are distinct concepts even though
    // they share the same field name.
    expect(stage.stageBoundaries.left).toBe(-1000);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("flags an invalid numeric edit inline and withholds the commit", () => {
    const root = document.createElement("div");
    const stage = stageWith();
    const onChange = vi.fn();

    renderCharacteristicsEditor(root, stage, { onChange });

    const input = inputFor(root, "stageBoundaries.topBound");
    input.value = "not a number";
    commitKitField(input);

    expect(stage.stageBoundaries.topBound).toBe(0);
    expect(onChange).not.toHaveBeenCalled();
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("passes a Command whose undo() reverts a text field and whose do() re-applies it", () => {
    const root = document.createElement("div");
    const stage = stageWith();
    let pushed: { do(): void; undo(): void } | undefined;

    renderCharacteristicsEditor(root, stage, {
      onChange: (command) => {
        pushed = command;
      },
    });

    const input = inputFor(root, "name");
    input.value = "Renamed Stage";
    typeInKitField(input);

    expect(stage.name).toBe("Renamed Stage");
    pushed?.undo();
    expect(stage.name).toBe("Training Room");
    expect(input.value).toBe("Training Room");
    pushed?.do();
    expect(stage.name).toBe("Renamed Stage");
    expect(input.value).toBe("Renamed Stage");
  });

  it("passes a Command whose undo() reverts a numeric field and whose do() re-applies it", () => {
    const root = document.createElement("div");
    const stage = stageWith();
    let pushed: { do(): void; undo(): void } | undefined;

    renderCharacteristicsEditor(root, stage, {
      onChange: (command) => {
        pushed = command;
      },
    });

    const input = inputFor(root, "cameraBounds.left");
    input.value = "-200";
    commitKitField(input);

    expect(stage.cameraBounds.left).toBe(-200);
    pushed?.undo();
    expect(stage.cameraBounds.left).toBe(-180);
    expect(input.value).toBe("-180");
    pushed?.do();
    expect(stage.cameraBounds.left).toBe(-200);
    expect(input.value).toBe("-200");
  });

  it("does not push a command when a numeric field is blurred with its existing value unchanged", () => {
    const root = document.createElement("div");
    const stage = stageWith();
    const onChange = vi.fn();

    renderCharacteristicsEditor(root, stage, { onChange });

    const input = inputFor(root, "cameraBounds.left");
    input.value = "-180";
    commitKitField(input);

    expect(onChange).not.toHaveBeenCalled();
  });

  it("gives two different fields distinct coalesce keys, so rapid edits to each stay separate history entries", () => {
    const root = document.createElement("div");
    const stage = stageWith();
    const commands: Array<{ coalesceKey?: string }> = [];

    renderCharacteristicsEditor(root, stage, {
      onChange: (command) => commands.push(command),
    });

    const nameInput = inputFor(root, "name");
    nameInput.value = "A";
    typeInKitField(nameInput);

    const authorInput = inputFor(root, "author");
    authorInput.value = "B";
    typeInKitField(authorInput);

    expect(commands).toHaveLength(2);
    expect(commands[0].coalesceKey).not.toBe(commands[1].coalesceKey);
    expect(commands[0].coalesceKey).toBeDefined();
  });
});

describe("renderCharacteristicsEditor — localized rendering (backlog item 010)", () => {
  it("renders every heading and field label in French once this app's i18n is initialized", async () => {
    const i18n = await initAppI18n();
    await i18n.changeLanguage("fr");
    const root = document.createElement("div");

    renderCharacteristicsEditor(root, stageWith());

    expect(root.querySelector("summary")?.textContent).toBe("Identité");
    expect(
      root.querySelector('[data-field="name"]')?.getAttribute("label"),
    ).toBe("Nom");
    expect(
      root.querySelector(
        'label[for="characteristics-editor-cameraBounds.left"]',
      )?.textContent,
    ).toBe("Caméra Gauche");

    await i18n.changeLanguage("en");
  });
});

describe("renderCharacteristicsEditor — shadow and reflection (backlog item 018)", () => {
  function pickerFor(root: HTMLElement, field: string): HTMLElement {
    const el = root.querySelector<HTMLElement>(`[data-field="${field}"]`);
    if (!el) throw new Error(`no colour input for field ${field}`);
    return el;
  }

  function pickColor(picker: HTMLElement, value: string): void {
    picker.dispatchEvent(
      new CustomEvent("wuik-change", { detail: { value }, bubbles: true }),
    );
  }

  function labelText(root: HTMLElement, field: string): string | undefined {
    return root.querySelector(
      `label[for="characteristics-editor-${field}"], [data-label-for="${field}"]`,
    )?.textContent;
  }

  function stageWithShadow(): StageData {
    const stage = stageWith();
    stage.shadow = {
      ...stage.shadow,
      intensity: 96,
      color: { r: 16, g: 32, b: 48 },
      yScale: 0.3,
      fadeEnd: -400,
      fadeBegin: -100,
      xShear: 0.25,
      window: [1, 2, 3, 4],
    };
    stage.reflection = {
      ...stage.reflection,
      intensity: 40,
      color: { r: 255, g: 128, b: 0 },
      yScale: 0.9,
      layerNo: -1,
    };
    return stage;
  }

  it("pre-fills the shadow and reflection settings with the stage's values", () => {
    const root = document.createElement("div");
    renderCharacteristicsEditor(root, stageWithShadow());

    expect(inputFor(root, "shadow.intensity").value).toBe("96");
    expect(inputFor(root, "shadow.yScale").value).toBe("0.3");
    expect(inputFor(root, "shadow.fadeBegin").value).toBe("-100");
    expect(inputFor(root, "shadow.fadeEnd").value).toBe("-400");
    expect(pickerFor(root, "shadow.color").getAttribute("value")).toBe(
      "#102030",
    );
    expect(inputFor(root, "reflection.intensity").value).toBe("40");
    expect(inputFor(root, "reflection.yScale").value).toBe("0.9");
    expect(pickerFor(root, "reflection.color").getAttribute("value")).toBe(
      "#ff8000",
    );
  });

  it("labels every setting in plain English, saying which fade value is which", () => {
    const root = document.createElement("div");
    renderCharacteristicsEditor(root, stageWithShadow());

    expect(labelText(root, "shadow.color")).toBe("Shadow Color");
    expect(labelText(root, "shadow.intensity")).toBe("Shadow Intensity");
    expect(labelText(root, "shadow.yScale")).toBe("Shadow Height");
    expect(labelText(root, "shadow.fadeBegin")).toBe(
      "Shadow Fade Start Height",
    );
    expect(labelText(root, "shadow.fadeEnd")).toBe("Shadow Fade End Height");
    expect(labelText(root, "reflection.color")).toBe("Reflection Color");
    expect(labelText(root, "reflection.intensity")).toBe(
      "Reflection Intensity",
    );
    expect(labelText(root, "reflection.yScale")).toBe("Reflection Height");
  });

  it("explains negative heights and that reflection intensity 0 turns it off", () => {
    const root = document.createElement("div");
    renderCharacteristicsEditor(root, stageWithShadow());

    const fadeHelp = inputFor(root, "shadow.fadeEnd").getAttribute("hint");
    const reflectionHelp = inputFor(root, "reflection.intensity").getAttribute(
      "hint",
    );
    expect(fadeHelp).toContain("negative above the ground");
    expect(reflectionHelp).toContain("0 turns the reflection off");
  });

  it("commits a shadow height on blur and keeps every setting it does not edit", () => {
    const root = document.createElement("div");
    const stage = stageWithShadow();
    const onChange = vi.fn();
    renderCharacteristicsEditor(root, stage, { onChange });

    const input = inputFor(root, "shadow.yScale");
    input.value = "-0.5";
    commitKitField(input);

    expect(stage.shadow.yScale).toBe(-0.5);
    expect(stage.shadow.xShear).toBe(0.25);
    expect(stage.shadow.window).toEqual([1, 2, 3, 4]);
    expect(stage.reflection.yScale).toBe(0.9);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("undoes and redoes a reflection intensity", () => {
    const root = document.createElement("div");
    const stage = stageWithShadow();
    const commands: Command[] = [];
    renderCharacteristicsEditor(root, stage, {
      onChange: (command) => commands.push(command),
    });

    const input = inputFor(root, "reflection.intensity");
    input.value = "0";
    commitKitField(input);
    expect(stage.reflection.intensity).toBe(0);

    commands[0].undo();
    expect(stage.reflection.intensity).toBe(40);
    expect(input.value).toBe("40");
    commands[0].do();
    expect(stage.reflection.intensity).toBe(0);
  });

  it("refuses an intensity out of 0 to 255 or not whole, and a fade height not whole", () => {
    const root = document.createElement("div");
    const stage = stageWithShadow();
    const onChange = vi.fn();
    renderCharacteristicsEditor(root, stage, { onChange });

    for (const [field, value] of [
      ["shadow.intensity", "256"],
      ["shadow.intensity", "-1"],
      ["shadow.intensity", "12.5"],
      ["shadow.fadeEnd", "-10.5"],
    ] as const) {
      const input = inputFor(root, field);
      input.value = value;
      commitKitField(input);
      expect(input.getAttribute("aria-invalid")).toBe("true");
    }

    expect(stage.shadow.intensity).toBe(96);
    expect(stage.shadow.fadeEnd).toBe(-400);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("commits a colour as its three channels, and undo restores the old ones", () => {
    const root = document.createElement("div");
    const stage = stageWithShadow();
    const commands: Command[] = [];
    renderCharacteristicsEditor(root, stage, {
      onChange: (command) => commands.push(command),
    });

    const picker = pickerFor(root, "shadow.color");
    pickColor(picker, "#ff8001");

    expect(stage.shadow.color).toEqual({ r: 255, g: 128, b: 1 });
    expect(stage.reflection.color).toEqual({ r: 255, g: 128, b: 0 });
    commands[0].undo();
    expect(stage.shadow.color).toEqual({ r: 16, g: 32, b: 48 });
    expect(picker.getAttribute("value")).toBe("#102030");
  });

  it("renders the shadow and reflection settings in French", async () => {
    const i18n = await initAppI18n();
    await i18n.changeLanguage("fr");
    const root = document.createElement("div");

    renderCharacteristicsEditor(root, stageWithShadow());

    expect(labelText(root, "shadow.color")).toBe("Couleur de l'ombre");
    expect(labelText(root, "shadow.intensity")).toBe("Intensité de l'ombre");
    expect(labelText(root, "shadow.yScale")).toBe("Hauteur de l'ombre");
    expect(labelText(root, "shadow.fadeBegin")).toBe(
      "Hauteur de début du fondu de l'ombre",
    );
    expect(labelText(root, "shadow.fadeEnd")).toBe(
      "Hauteur de fin du fondu de l'ombre",
    );
    expect(labelText(root, "reflection.intensity")).toBe("Intensité du reflet");
    expect(
      inputFor(root, "reflection.intensity").getAttribute("hint"),
    ).toContain("0 désactive le reflet");

    await i18n.changeLanguage("en");
  });
});

describe("renderCharacteristicsEditor — the camera bounds shown on the stage (backlog item 020)", () => {
  function mountWith(onBoundFocus: (side: string | null) => void): HTMLElement {
    const root = document.createElement("div");
    renderCharacteristicsEditor(root, stageWith(), { onBoundFocus });
    return root;
  }

  function focusIn(root: HTMLElement, field: string): void {
    root
      .querySelector(`[data-field="${field}"]`)
      ?.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
  }

  function focusOut(root: HTMLElement, field: string): void {
    root
      .querySelector(`[data-field="${field}"]`)
      ?.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  }

  it("tells which camera bound's field is being edited, and when it no longer is", () => {
    const sides: (string | null)[] = [];
    const root = mountWith((side) => sides.push(side));

    focusIn(root, "cameraBounds.left");
    focusOut(root, "cameraBounds.left");
    focusIn(root, "cameraBounds.high");
    focusOut(root, "cameraBounds.high");
    focusIn(root, "cameraBounds.right");
    focusIn(root, "cameraBounds.low");

    expect(sides).toEqual(["left", null, "high", null, "right", "low"]);
  });

  it("says nothing for the stage boundaries, which are not the camera's", () => {
    const sides: (string | null)[] = [];
    const root = mountWith((side) => sides.push(side));

    focusIn(root, "stageBoundaries.left");
    focusOut(root, "stageBoundaries.left");

    expect(sides).toEqual([]);
  });
});

describe("renderCharacteristicsEditor — the camera's zoom and tension (backlog item 020)", () => {
  function blurWith(root: HTMLElement, field: string, value: string): void {
    const input = inputFor(root, field);
    input.value = value;
    commitKitField(input);
  }

  it("offers the zoom in, the zoom out and the tension, filled from the stage", () => {
    const root = document.createElement("div");
    renderCharacteristicsEditor(root, stageWith());

    expect(inputFor(root, "bgDef.zoomIn").value).toBe("1.5");
    expect(inputFor(root, "bgDef.zoomOut").value).toBe("0.75");
    expect(inputFor(root, "bgDef.tension").value).toBe("50");
  });

  it("edits each as one undoable step", () => {
    const root = document.createElement("div");
    const stage = stageWith();
    const commands: Command[] = [];
    renderCharacteristicsEditor(root, stage, {
      onChange: (command) => commands.push(command),
    });

    blurWith(root, "bgDef.zoomIn", "2");
    blurWith(root, "bgDef.zoomOut", "0.5");
    blurWith(root, "bgDef.tension", "80");

    expect([
      stage.bgDef.zoomIn,
      stage.bgDef.zoomOut,
      stage.bgDef.tension,
    ]).toEqual([2, 0.5, 80]);
    expect(commands).toHaveLength(3);
    commands[1]?.undo();
    expect(stage.bgDef.zoomOut).toBe(0.75);
    expect(inputFor(root, "bgDef.zoomOut").value).toBe("0.75");
  });

  it("refuses a zoom of 0 or less and a negative tension, which the camera cannot have", () => {
    const root = document.createElement("div");
    const stage = stageWith();
    renderCharacteristicsEditor(root, stage);

    blurWith(root, "bgDef.zoomIn", "0");
    blurWith(root, "bgDef.zoomOut", "-1");
    blurWith(root, "bgDef.tension", "-5");

    expect([
      stage.bgDef.zoomIn,
      stage.bgDef.zoomOut,
      stage.bgDef.tension,
    ]).toEqual([1.5, 0.75, 50]);
    expect(inputFor(root, "bgDef.zoomIn").getAttribute("aria-invalid")).toBe(
      "true",
    );
    expect(inputFor(root, "bgDef.tension").getAttribute("aria-invalid")).toBe(
      "true",
    );
  });
});

describe("renderCharacteristicsEditor — the stage's music (found making a stage by hand)", () => {
  it("offers the music file next to the name and the author, and edits it as one undo step", () => {
    const root = document.createElement("div");
    const stage = stageWith();
    stage.musicFile = "theme.mp3";
    const pushed: unknown[] = [];
    renderCharacteristicsEditor(root, stage, {
      onChange: (command) => pushed.push(command),
    });

    const field = root.querySelector(
      '[data-field="musicFile"]',
    ) as HTMLElement & { value: string };
    expect(field.getAttribute("value")).toBe("theme.mp3");
    typeInKitField(field, "other.ogg");

    expect(stage.musicFile).toBe("other.ogg");
    expect(pushed).toHaveLength(1);
  });
});

describe("renderCharacteristicsEditor — the music of the stage", () => {
  const options = (extra: object) => ({ onChange: () => {}, ...extra });

  it("takes a music file from the disk, and plays and stops it once there are bytes", () => {
    const root = document.createElement("div");
    const onMusic = vi.fn();
    const player = { play: vi.fn(), stop: vi.fn(), playing: () => false };
    const bytes = new Uint8Array([1, 2, 3]);
    renderCharacteristicsEditor(
      root,
      stageWith({ musicFile: "fight.mp3" }),
      options({ onMusic, musicBytes: () => bytes, musicPlayer: player }),
    );

    const choose = root.querySelector('[data-action="choose-music"]');
    const file = new File(["x"], "fight.ogg");
    choose?.dispatchEvent(
      new CustomEvent("wuik-files-selected", { detail: { files: [file] } }),
    );
    (root.querySelector('[data-action="play-music"]') as HTMLElement).click();
    (root.querySelector('[data-action="stop-music"]') as HTMLElement).click();

    expect(onMusic).toHaveBeenCalledWith(file);
    expect(player.play).toHaveBeenCalledWith(bytes);
    expect(player.stop).toHaveBeenCalled();
  });

  it("offers no play button when the app holds no bytes for the music", () => {
    const root = document.createElement("div");
    renderCharacteristicsEditor(
      root,
      stageWith({ musicFile: "fight.mp3" }),
      options({ onMusic: vi.fn(), musicBytes: () => null }),
    );

    expect(root.querySelector('[data-action="choose-music"]')).not.toBeNull();
    expect(root.querySelector('[data-action="play-music"]')).toBeNull();
  });
});

describe("renderCharacteristicsEditor — what the library now reads of [Info] and [BGdef] (backlog item 029)", () => {
  function pushedTo(commands: Command[]) {
    return { onChange: (command: Command) => commands.push(command) };
  }

  function boxFor(root: HTMLElement, field: string): HTMLElement {
    const el = root.querySelector<HTMLElement>(`[data-field="${field}"]`);
    if (!el) throw new Error(`no field ${field}`);
    return el;
  }

  it.each([
    ["displayName", "Shown name", "Other name"],
    ["mugenVersion", "1.1", "1.0"],
    ["ikemenVersion", "0.99", "1.0"],
  ] as const)("edits %s as one undo step", (field, before, after) => {
    const root = document.createElement("div");
    const stage = stageWith({ [field]: before });
    const commands: Command[] = [];
    renderCharacteristicsEditor(root, stage, pushedTo(commands));

    const input = boxFor(root, field);
    expect(input.getAttribute("value")).toBe(before);
    typeInKitField(input, after);

    expect(stage[field]).toBe(after);
    expect(commands).toHaveLength(1);
    commands[0].undo();
    expect(stage[field]).toBe(before);
    commands[0].do();
    expect(stage[field]).toBe(after);
  });

  it("shows the three [Info] fields empty for a stage that gives none of them", () => {
    const root = document.createElement("div");
    renderCharacteristicsEditor(root, stageWith(), {});

    for (const field of ["displayName", "mugenVersion", "ikemenVersion"]) {
      expect(boxFor(root, field).getAttribute("value")).toBe("");
    }
  });

  it("says in plain words what each [Info] field does in the game", () => {
    const root = document.createElement("div");
    renderCharacteristicsEditor(root, stageWith(), {});

    expect(boxFor(root, "displayName").getAttribute("hint")).toMatch(
      /stage select/i,
    );
    expect(boxFor(root, "mugenVersion").getAttribute("hint")).toMatch(
      /whole pixels/i,
    );
    expect(boxFor(root, "ikemenVersion").getAttribute("hint")).toMatch(
      /whole pixels/i,
    );
  });

  it("puts the clear colour and the debug switch in a background section of their own", () => {
    const root = document.createElement("div");
    renderCharacteristicsEditor(root, stageWith(), {});

    const section = root.querySelector(".characteristics-editor__background");
    expect(section?.querySelector("summary")?.textContent).toBe("Background");
    expect(section?.querySelector('[data-field="bgDef.clearColor"]')).not.toBe(
      null,
    );
    expect(section?.querySelector('[data-field="bgDef.debugBG"]')).not.toBe(
      null,
    );
  });

  it("shows black behind the layers for a stage that writes no bgclearcolor", () => {
    const root = document.createElement("div");
    renderCharacteristicsEditor(root, stageWith(), {});

    expect(boxFor(root, "bgDef.clearColor").getAttribute("value")).toBe(
      "#000000",
    );
  });

  it("commits the clear colour as its three channels, one undo step, and undo restores the old ones", () => {
    const root = document.createElement("div");
    const stage = stageWith();
    stage.bgDef.clearColor = { r: 1, g: 2, b: 44 };
    const commands: Command[] = [];
    renderCharacteristicsEditor(root, stage, pushedTo(commands));

    const picker = boxFor(root, "bgDef.clearColor");
    picker.dispatchEvent(
      new CustomEvent("wuik-change", {
        detail: { value: "#ff8001" },
        bubbles: true,
      }),
    );

    expect(stage.bgDef.clearColor).toEqual({ r: 255, g: 128, b: 1 });
    expect(commands).toHaveLength(1);
    commands[0].undo();
    expect(stage.bgDef.clearColor).toEqual({ r: 1, g: 2, b: 44 });
    expect(picker.getAttribute("value")).toBe("#01022c");
  });

  it("switches the debug colour on and off, one undo step each", () => {
    const root = document.createElement("div");
    const stage = stageWith();
    const commands: Command[] = [];
    renderCharacteristicsEditor(root, stage, pushedTo(commands));

    const box = boxFor(root, "bgDef.debugBG");
    toggleKitField(box, true);
    expect(stage.bgDef.debugBG).toBe(true);
    toggleKitField(box, false);
    expect(stage.bgDef.debugBG).toBe(false);

    expect(commands).toHaveLength(2);
    // Two toggles are two steps, never merged into one.
    expect(commands[0].coalesceKey).toBeUndefined();
    commands[1].undo();
    expect(stage.bgDef.debugBG).toBe(true);
    expect(box.hasAttribute("checked")).toBe(true);
    commands[0].undo();
    expect(stage.bgDef.debugBG).toBe(false);
    expect(box.hasAttribute("checked")).toBe(false);
  });

  it("explains the clear colour and the debug switch next to their fields", () => {
    const root = document.createElement("div");
    renderCharacteristicsEditor(root, stageWith(), {});

    const hints = [
      ...root.querySelectorAll(
        ".characteristics-editor__background wuik-help-hint",
      ),
    ].map((hint) => hint.textContent);
    expect(hints).toHaveLength(2);
    expect(hints[0]).toMatch(/before it draws the layers/i);
    expect(hints[1]).toMatch(/magenta/i);
  });

  it("renders the new fields and their help in French", async () => {
    const i18n = await initAppI18n();
    await i18n.changeLanguage("fr");
    const root = document.createElement("div");

    renderCharacteristicsEditor(root, stageWith(), {});

    expect(boxFor(root, "displayName").getAttribute("label")).toBe(
      "Nom sur l'écran de sélection",
    );
    expect(boxFor(root, "displayName").getAttribute("hint")).toMatch(
      /sélection/,
    );
    expect(boxFor(root, "mugenVersion").getAttribute("label")).toBe(
      "Version de MUGEN",
    );
    expect(boxFor(root, "ikemenVersion").getAttribute("label")).toBe(
      "Version d'Ikemen GO",
    );
    expect(
      root.querySelector(".characteristics-editor__background summary")
        ?.textContent,
    ).toBe("Fond");
    expect(
      root.querySelector(".characteristics-editor__background wuik-help-hint")
        ?.textContent,
    ).toMatch(/avant de dessiner les couches/);

    await i18n.changeLanguage("en");
  });
});
