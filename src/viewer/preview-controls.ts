// The row of controls under the stage: play or pause, step and reset. Copied
// from `stage-viewer-web`'s `src/viewer/preview-controls.ts` (the transport
// part only: the viewer's view-mode and distance controls move its camera,
// which the editor's stage does not have); builds the DOM and reports what the
// user asked for, the preview owns what each does.
import { t } from "../i18n/i18n.ts";

export interface TransportControls {
  element: HTMLElement;
  /** Shows the play or pause label, and turns Step off while playing. */
  showPlaying: (playing: boolean) => void;
}

export interface TransportOptions {
  onTogglePlay: () => void;
  onStep: () => void;
  onReset: () => void;
}

function button(label: () => string): HTMLElement {
  const el = document.createElement("wuik-button");
  el.setAttribute("variant", "secondary");
  el.textContent = label();
  return el;
}

/**
 * Play or pause, step one tick and reset, as buttons of a toolbar. Reset puts
 * the playback back at tick 0 and the camera back at its start.
 */
export function buildTransportControls(
  options: TransportOptions,
  localeRefreshers: Array<() => void>,
): TransportControls {
  let playing = false;
  const element = document.createElement("wuik-toolbar");
  element.className = "background-preview__controls";

  const playLabel = (): string =>
    playing ? t("background.pause", "Pause") : t("background.play", "Play");
  const stepLabel = (): string => t("background.step", "Step");
  const resetLabel = (): string => t("background.reset", "Reset");

  const play = button(playLabel);
  play.addEventListener("click", options.onTogglePlay);
  const step = button(stepLabel);
  step.addEventListener("click", options.onStep);
  const reset = button(resetLabel);
  reset.addEventListener("click", options.onReset);

  localeRefreshers.push(() => {
    play.textContent = playLabel();
    step.textContent = stepLabel();
    reset.textContent = resetLabel();
  });
  element.append(play, step, reset);

  return {
    element,
    showPlaying(next) {
      playing = next;
      play.textContent = playLabel();
      step.toggleAttribute("disabled", next);
    },
  };
}
