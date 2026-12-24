// Copied from ../lifebar-editor/src/editor/sprite-picker.ts (decisions 013/018): the bridge is this app's, the kit's own tab stop follows the selected row.
// The choice of a sprite for a sprite field (`p1.bg0.spr = 9000, 0`): a dialog
// over the open sheet's sprites, each with its thumbnail, its number and its
// size, a search by the numbers typed ("11", "11,5", "11 1"), the field's
// current sprite marked, and the keys of the kit's list (one tab stop, arrows,
// Home, End, type to find; Enter chooses). A page of 48 sprites is decoded and
// shown at a time (a sheet holds thousands), more on demand. The same decode
// paints the thumbnail of a field.
import { attachListNavigation } from "@openkakutou/web-ui-kit";
import { t } from "../i18n/i18n.ts";
import { drawSpritePixels as defaultDrawPixels } from "../viewer/sprite-pixels.ts";
import {
  type SpritePixelResult,
  type WasmBridgeOptions,
  resolveSpritePixels as defaultResolveSpritePixels,
} from "../wasm/bridge.ts";
import type { SpriteGroup } from "../wasm/types.ts";

const PAGE_SIZE = 48;

export interface SpriteChoice {
  group: number;
  image: number;
}

export interface SpritePickerRequest {
  /** The key of the field, named in the dialog's heading. */
  key: string;
  /** The sprite the field holds, marked in the list. */
  current: SpriteChoice | null;
  /** The sprite chosen, `null` for none. */
  onPick(choice: SpriteChoice | null): void;
}

export interface SpritePicker {
  open(request: SpritePickerRequest): void;
  /** Paints the sprite on `canvas`, quietly leaving it empty when it cannot be decoded. */
  drawThumbnail(canvas: HTMLCanvasElement, group: number, image: number): void;
}

export interface SpritePickerOptions {
  /** The open sheet, `null` while none is loaded. */
  getSheet(): { sffBytes: Uint8Array; spriteGroups: SpriteGroup[] } | null;
  resolveSpritePixels?: (
    sffBytes: Uint8Array,
    requests: readonly (readonly [number, number])[],
    overridePaletteBytes: Uint8Array | null,
    options?: WasmBridgeOptions,
  ) => Promise<SpritePixelResult[]>;
  drawPixels?: (
    canvas: HTMLCanvasElement,
    pixels: Uint8Array,
    width: number,
    height: number,
  ) => void;
}

interface Entry {
  group: number;
  image: number;
  label: string;
}

function entriesOf(groups: SpriteGroup[]): Entry[] {
  return groups.flatMap((group) =>
    group.sprites.map((sprite) => ({
      group: sprite.group,
      image: sprite.image,
      label: t(
        "elements.spriteOptionLabel",
        "{{group}}, {{image}} ({{width}}×{{height}})",
        {
          group: String(sprite.group),
          image: String(sprite.image),
          width: String(sprite.width),
          height: String(sprite.height),
        },
      ),
    })),
  );
}

/** Whether the numbers typed ("11", "11,5", "11 1") start those of a sprite: the first its group, the second its image. */
function matches(entry: Entry, filter: string): boolean {
  const words = filter.replace(/,/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  if (!String(entry.group).startsWith(words[0])) return false;
  if (words.length > 1 && !String(entry.image).startsWith(words[1])) {
    return false;
  }
  return true;
}

export function createSpritePicker(options: SpritePickerOptions): SpritePicker {
  const resolve = options.resolveSpritePixels ?? defaultResolveSpritePixels;
  const draw = options.drawPixels ?? defaultDrawPixels;
  let host: HTMLElement | null = null;
  let heading: HTMLElement;
  let body: HTMLElement;
  let request: SpritePickerRequest | null = null;
  let entries: Entry[] = [];
  let filter = "";
  let shown = PAGE_SIZE;
  const cache = new Map<string, SpritePixelResult>();
  let cachedFor: Uint8Array | null = null;

  function dialogOf(): HTMLElement {
    if (host !== null) return host;
    const dialog = document.createElement("wuik-dialog");
    dialog.className = "sprite-picker-dialog";
    heading = document.createElement("span");
    heading.slot = "heading";
    body = document.createElement("div");
    body.className = "sprite-picker";
    dialog.append(heading, body);
    document.body.appendChild(dialog);
    host = dialog;
    return dialog;
  }

  function closeDialog(): void {
    host?.toggleAttribute("open", false);
  }

  async function decode(
    sffBytes: Uint8Array,
    wanted: readonly Entry[],
  ): Promise<void> {
    if (cachedFor !== sffBytes) {
      cache.clear();
      cachedFor = sffBytes;
    }
    const missing = wanted.filter(
      (entry) => !cache.has(`${entry.group},${entry.image}`),
    );
    if (missing.length === 0) return;
    const results = await resolve(
      sffBytes,
      missing.map((entry) => [entry.group, entry.image] as const),
      null,
    );
    missing.forEach((entry, index) => {
      cache.set(`${entry.group},${entry.image}`, results[index]);
    });
  }

  function paint(canvas: HTMLCanvasElement, entry: Entry): void {
    const result = cache.get(`${entry.group},${entry.image}`);
    if (result === undefined || !result.ok) return;
    draw(canvas, result.pixels, result.width, result.height);
  }

  function render(): void {
    const sheet = options.getSheet();
    body.replaceChildren();
    if (sheet === null || request === null) {
      const note = document.createElement("wuik-empty-state");
      note.setAttribute("heading", t("picker.noSheet", "No sprite sheet"));
      note.textContent = t(
        "picker.noSheetHint",
        "Load a sprite sheet to assign a sprite here.",
      );
      body.appendChild(note);
      return;
    }
    const current = request.current;
    const search = document.createElement("wuik-text-input");
    search.className = "sprite-picker__search";
    search.setAttribute("type", "search");
    search.setAttribute("autofocus", "");
    search.setAttribute(
      "label",
      t("picker.search", "Search by group and image"),
    );
    search.setAttribute("value", filter);
    const status = document.createElement("p");
    status.className = "sprite-picker__status";
    status.setAttribute("role", "status");
    const list = document.createElement("div");
    list.className = "sprite-picker__list";
    list.setAttribute("role", "list");
    const more = document.createElement("wuik-button");
    more.className = "sprite-picker__more";
    more.setAttribute("variant", "secondary");
    more.textContent = t("picker.more", "Show more");
    body.append(search, status, list, more);

    const found = entries.filter((entry) => matches(entry, filter));
    const visible = found.slice(0, shown);
    more.hidden = visible.length >= found.length;
    if (filter.trim() === "") {
      status.textContent = "";
    } else if (found.length === 0) {
      status.textContent = t(
        "picker.noMatch",
        "No sprite matches “{{filter}}”.",
        { filter: filter.trim() },
      );
    } else if (found.length === 1) {
      status.textContent = t("picker.matchesOne", "{{n}} sprite matches.", {
        n: "1",
      });
    } else {
      status.textContent = t("picker.matchesMany", "{{n}} sprites match.", {
        n: String(found.length),
      });
    }

    const none = document.createElement("wuik-list-row");
    none.className = "sprite-picker__item";
    none.dataset.typeahead = "none";
    none.textContent = t("elements.noneOption", "— none —");
    none.toggleAttribute("selected", current === null);
    none.addEventListener("click", () => pick(null));
    list.appendChild(none);

    const canvases: [HTMLCanvasElement, Entry][] = [];
    for (const entry of visible) {
      const row = document.createElement("wuik-list-row");
      row.className = "sprite-picker__item";
      row.setAttribute("role", "listitem");
      row.dataset.typeahead = entry.label;
      const canvas = document.createElement("canvas");
      canvas.className = "sprite-picker__thumb";
      const label = document.createElement("span");
      label.textContent = entry.label;
      row.append(canvas, label);
      const isCurrent =
        current !== null &&
        current.group === entry.group &&
        current.image === entry.image;
      row.toggleAttribute("selected", isCurrent);
      row.addEventListener("click", () =>
        pick({ group: entry.group, image: entry.image }),
      );
      list.appendChild(row);
      canvases.push([canvas, entry]);
    }
    attachListNavigation(list);

    search.addEventListener("wuik-input", (event) => {
      filter = String((event as CustomEvent<{ value: string }>).detail.value);
      shown = PAGE_SIZE;
      render();
      focusSearch();
    });
    more.addEventListener("click", () => {
      shown += PAGE_SIZE;
      render();
    });

    void decode(
      sheet.sffBytes,
      canvases.map(([, entry]) => entry),
    ).then(() => {
      for (const [canvas, entry] of canvases) paint(canvas, entry);
    });
  }

  function focusSearch(): void {
    const field = body.querySelector<HTMLElement>(".sprite-picker__search");
    field?.shadowRoot?.querySelector("input")?.focus();
  }

  function pick(choice: SpriteChoice | null): void {
    const asked = request;
    closeDialog();
    asked?.onPick(choice);
  }

  return {
    open(next) {
      const dialog = dialogOf();
      request = next;
      filter = "";
      shown = PAGE_SIZE;
      const sheet = options.getSheet();
      entries = sheet === null ? [] : entriesOf(sheet.spriteGroups);
      heading.textContent = t("picker.heading", "Choose a sprite for {{key}}", {
        key: next.key,
      });
      render();
      dialog.toggleAttribute("open", true);
    },
    drawThumbnail(canvas, group, image) {
      const sheet = options.getSheet();
      if (sheet === null) return;
      const entry: Entry = { group, image, label: "" };
      void decode(sheet.sffBytes, [entry]).then(() => paint(canvas, entry));
    },
  };
}
