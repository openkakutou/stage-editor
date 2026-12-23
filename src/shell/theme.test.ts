import { describe, expect, it } from "vitest";
import {
  THEME_STORAGE_KEY,
  nextTheme,
  resolveTheme,
  saveTheme,
} from "./theme.ts";

function storage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("resolveTheme", () => {
  it("follows the system on a first visit, dark", () => {
    expect(resolveTheme(storage(), true)).toBe("dark");
  });

  it("follows the system on a first visit, light", () => {
    expect(resolveTheme(storage(), false)).toBe("light");
  });

  it("uses the remembered choice over the system", () => {
    expect(resolveTheme(storage({ [THEME_STORAGE_KEY]: "light" }), true)).toBe(
      "light",
    );
    expect(resolveTheme(storage({ [THEME_STORAGE_KEY]: "dark" }), false)).toBe(
      "dark",
    );
  });

  it("ignores a stored value that is not a theme", () => {
    expect(resolveTheme(storage({ [THEME_STORAGE_KEY]: "sepia" }), true)).toBe(
      "dark",
    );
  });
});

describe("saveTheme and nextTheme", () => {
  it("remembers the choice for the next visit", () => {
    const store = storage();

    saveTheme(store, "light");

    expect(resolveTheme(store, true)).toBe("light");
  });

  it("switches to the other theme", () => {
    expect(nextTheme("dark")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
  });
});
