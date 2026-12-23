// A question with two answers, asked in the kit's modal dialog instead of the
// browser's native `confirm` (its look is not ours, it is not translated with
// the app and it cannot be styled or tested the same way). It opens with the
// focus on the cancel button, the choice that loses nothing. Resolves `true`
// when the confirm button is pressed and `false` for the cancel button, Escape,
// a click outside or the close button.
export interface ConfirmationOptions {
  heading: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
}

export function askConfirmation(
  options: ConfirmationOptions,
): Promise<boolean> {
  return new Promise((resolve) => {
    const dialog = document.createElement("wuik-dialog");
    dialog.className = "confirm-dialog";

    const heading = document.createElement("span");
    heading.slot = "heading";
    heading.textContent = options.heading;

    const message = document.createElement("p");
    message.textContent = options.message;

    const cancel = document.createElement("wuik-button");
    cancel.setAttribute("variant", "secondary");
    cancel.dataset.action = "cancel-dialog";
    cancel.textContent = options.cancelLabel;

    const confirm = document.createElement("wuik-button");
    confirm.dataset.action = "confirm-dialog";
    confirm.textContent = options.confirmLabel;

    const actions = document.createElement("div");
    actions.className = "confirm-dialog__actions";
    actions.append(cancel, confirm);

    dialog.append(heading, message, actions);

    let answered = false;
    function answer(value: boolean): void {
      if (answered) return;
      answered = true;
      dialog.remove();
      resolve(value);
    }

    // The answer comes first: closing the dialog fires `wuik-close`, which
    // would otherwise count as a refusal.
    cancel.addEventListener("click", () => answer(false));
    confirm.addEventListener("click", () => answer(true));
    dialog.addEventListener("wuik-close", () => answer(false));

    document.body.appendChild(dialog);
    dialog.toggleAttribute("open", true);
    // The dialog puts the focus on its own close button; every question here
    // is "give up what you have, or keep it", and the cancel button keeps it.
    cancel.shadowRoot?.querySelector("button")?.focus();
  });
}
