import "@openkakutou/web-ui-kit";
import { afterEach, describe, expect, it } from "vitest";
import { askConfirmation } from "./confirm-dialog.ts";

const options = {
  heading: "Discard changes?",
  message: "Opening another stage drops your changes.",
  confirmLabel: "Discard and open",
  cancelLabel: "Keep editing",
};

function dialog(): HTMLElement {
  return document.querySelector("wuik-dialog") as HTMLElement;
}

function button(action: string): HTMLElement {
  return dialog().querySelector(`[data-action="${action}"]`) as HTMLElement;
}

describe("askConfirmation", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("opens a dialog with the heading, the message and both choices", () => {
    void askConfirmation(options);

    expect(dialog().hasAttribute("open")).toBe(true);
    expect(dialog().textContent).toContain("Discard changes?");
    expect(dialog().textContent).toContain("drops your changes");
    expect(button("confirm-dialog").textContent).toBe("Discard and open");
    expect(button("cancel-dialog").textContent).toBe("Keep editing");
  });

  it("answers true when the confirm button is clicked, and removes the dialog", async () => {
    const answer = askConfirmation(options);

    button("confirm-dialog").click();

    expect(await answer).toBe(true);
    expect(document.querySelector("wuik-dialog")).toBeNull();
  });

  it("answers false when the cancel button is clicked", async () => {
    const answer = askConfirmation(options);

    button("cancel-dialog").click();

    expect(await answer).toBe(false);
    expect(document.querySelector("wuik-dialog")).toBeNull();
  });

  it("answers false when the dialog is closed another way (Escape, backdrop, close button)", async () => {
    const answer = askConfirmation(options);

    dialog().dispatchEvent(
      new CustomEvent("wuik-close", { detail: { reason: "escape" } }),
    );

    expect(await answer).toBe(false);
    expect(document.querySelector("wuik-dialog")).toBeNull();
  });

  it("opens with the focus on the safe choice, never on the dialog's close button", () => {
    document.body.innerHTML = "";
    void askConfirmation(options);

    const cancel = button("cancel-dialog");
    const focused = cancel.shadowRoot?.activeElement;
    expect(focused?.tagName).toBe("BUTTON");
    expect(cancel.shadowRoot?.querySelector("button")).toBe(focused);
    expect(document.activeElement).toBe(cancel);
  });
});
