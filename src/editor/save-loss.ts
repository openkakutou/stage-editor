// What a save drops from the file it started from. The `stage` library
// rewrites the whole `.def` as soon as one value differs from what the
// original parses to (only [Shadow] and [Reflection] are patched in place):
// comments, sections it does not model (actions, BGCtrl pieces it cannot
// represent, [Music]...) and unknown keys are not written back. Checked on
// the 58 `.def` files of ikemen-quick-versus/stages: see
// .vibe/decisions/ (save-loss). This module only measures the difference so
// Save can warn before a file is overwritten; it fixes nothing.
//
// shortcut: lines are compared as text, a key by (section, key name) only,
// so a changed value or formatting is never a loss; a `;` inside double
// quotes is part of the value; a section that appears
// twice under the same name is compared as one. Upgrade when `stage` keeps
// what it does not model.

export interface LostContent {
  /** Comment lines (whole-line or trailing) of the original with no equal text in the saved file. */
  comments: number;
  /** Header text (without brackets) of sections the saved file does not have. */
  sections: string[];
  /** Keys of a section present in both files that the saved file dropped. */
  keys: number;
}

interface ParsedDef {
  comments: string[];
  /** normalized header -> header as written */
  sections: Map<string, string>;
  /** normalized header + key name */
  keys: Set<string>;
  /** normalized header -> keys */
  keysBySection: Map<string, string[]>;
}

function normalizeHeader(header: string): string {
  return header.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Index of the `;` that starts a comment: the first one outside double quotes, or -1. */
function commentStart(line: string): number {
  let inQuote = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      inQuote = !inQuote;
    } else if (char === ";" && !inQuote) {
      return index;
    }
  }
  return -1;
}

function parse(bytes: Uint8Array): ParsedDef {
  // latin1 maps every byte to one character: Shift-JIS or any odd encoding
  // is read without failing and compared byte for byte.
  const text = new TextDecoder("latin1").decode(bytes);
  const parsed: ParsedDef = {
    comments: [],
    sections: new Map(),
    keys: new Set(),
    keysBySection: new Map(),
  };
  let section = "";
  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    const semicolon = commentStart(rawLine);
    let code = rawLine;
    if (semicolon >= 0) {
      code = rawLine.slice(0, semicolon);
      parsed.comments.push(rawLine.slice(semicolon).trim());
    }
    code = code.trim();
    if (code.startsWith("[") && code.includes("]")) {
      const header = code.slice(1, code.indexOf("]"));
      section = normalizeHeader(header);
      if (!parsed.sections.has(section)) {
        parsed.sections.set(section, header.trim().replace(/\s+/g, " "));
        parsed.keysBySection.set(section, []);
      }
      continue;
    }
    const equals = code.indexOf("=");
    if (equals > 0) {
      const key = `${section}\u0000${code.slice(0, equals).trim().toLowerCase()}`;
      parsed.keys.add(key);
      parsed.keysBySection.get(section)?.push(key);
    }
  }
  return parsed;
}

export function findLostContent(
  original: Uint8Array,
  saved: Uint8Array,
): LostContent {
  const before = parse(original);
  const after = parse(saved);

  const remaining = new Map<string, number>();
  for (const comment of after.comments) {
    remaining.set(comment, (remaining.get(comment) ?? 0) + 1);
  }
  let comments = 0;
  for (const comment of before.comments) {
    const left = remaining.get(comment) ?? 0;
    if (left > 0) {
      remaining.set(comment, left - 1);
    } else {
      comments += 1;
    }
  }

  const sections: string[] = [];
  let keys = 0;
  for (const [normalized, header] of before.sections) {
    if (!after.sections.has(normalized)) {
      sections.push(header);
      continue;
    }
    const sectionKeys = new Set(before.keysBySection.get(normalized));
    for (const key of sectionKeys) {
      if (!after.keys.has(key)) keys += 1;
    }
  }
  return { comments, sections, keys };
}
