// A section of a form that folds (`<details>`), whose open or closed state is
// remembered by its key while the app runs: a form built again after every edit
// keeps the sections the user opened or closed.
const states = new Map<string, boolean>();

export interface FoldedSection {
  details: HTMLDetailsElement;
  /** Where the section's fields go. */
  body: HTMLElement;
}

export function foldedSection(
  key: string,
  title: string,
  openByDefault: boolean,
  className = "elements-editor__section",
): FoldedSection {
  const details = document.createElement("details");
  details.className = className;
  details.dataset.section = key;
  // A `<details>` is a group, which the browser does not name by its summary.
  details.setAttribute("aria-label", title);
  details.open = states.get(key) ?? openByDefault;
  details.addEventListener("toggle", () => states.set(key, details.open));
  const summary = document.createElement("summary");
  summary.textContent = title;
  const body = document.createElement("div");
  body.className = `${className}-body`;
  details.append(summary, body);
  return { details, body };
}
