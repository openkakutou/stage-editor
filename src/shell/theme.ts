// The theme: the system's on a first visit, then the user's own choice, which
// is remembered. The kit follows no system theme by itself, an app sets
// `data-theme` on the root element (web-ui-kit docs/recipe-for-an-app.md).
export type Theme = "dark" | "light";

export const THEME_STORAGE_KEY = "stage-editor-theme";

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem">;

export function resolveTheme(
  storage: ReadableStorage,
  systemPrefersDark: boolean,
): Theme {
  const stored = storage.getItem(THEME_STORAGE_KEY);
  if (stored === "dark" || stored === "light") return stored;
  return systemPrefersDark ? "dark" : "light";
}

export function saveTheme(storage: WritableStorage, theme: Theme): void {
  storage.setItem(THEME_STORAGE_KEY, theme);
}

export function nextTheme(theme: Theme): Theme {
  return theme === "dark" ? "light" : "dark";
}

export function applyTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme);
}

/** The theme to start with: remembered, else the system's. `matchMedia` and `localStorage` may be absent (tests). */
export function initialTheme(): Theme {
  const prefersDark =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  return resolveTheme(window.localStorage, prefersDark);
}
