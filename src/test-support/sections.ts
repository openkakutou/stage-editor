/** Opens a folded section of a form as the user does: the fields of a closed section are built when it first opens. */
export function openSection(root: HTMLElement, key: string): void {
  const section = root.querySelector<HTMLDetailsElement>(
    `[data-section="${key}"]`,
  );
  if (section === null) throw new Error(`no section ${key}`);
  section.open = true;
  section.dispatchEvent(new Event("toggle"));
}
