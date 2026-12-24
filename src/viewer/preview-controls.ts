// Copied from stage-viewer-web, src/viewer/preview-controls.ts (HEAD 940ab15), with two differences (.vibe/decisions/018, 019): the transport is three icon buttons with their names, and the distance slider's readout is the kit's formatValue.
// The row of controls under the stage: play or pause, step, reset, and the
// choice between the game window and the overview. Builds the DOM and
// reports what the user asked for; the preview owns what each does.
import { t } from "../i18n/i18n.ts";
import type { ViewMode } from "./camera-controller.ts";

export type { ViewMode };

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

/**
 * Play or pause, step one tick and reset, as buttons of a toolbar. Reset puts
 * the playback back at tick 0 and the camera back at its start.
 */
export function buildTransportControls(
  options: TransportOptions,
  localeRefreshers: Array<() => void>,
): TransportControls {
  let playing = false;
  const element = document.createElement("div");
  element.className = "stage-preview__transport";

  const playLabel = (): string =>
    playing ? t("background.pause", "Pause") : t("background.play", "Play");
  const stepLabel = (): string => t("background.step", "Step");
  const resetLabel = (): string => t("background.reset", "Reset");

  // Buttons of one glyph, each with its name (the accessible name and the
  // tooltip): a row of three words took the room of the stage.
  function iconButton(glyph: string, label: string): HTMLElement {
    const el = document.createElement("wuik-button");
    el.setAttribute("variant", "secondary");
    el.setAttribute("icon", "");
    el.setAttribute("aria-label", label);
    el.title = label;
    el.textContent = glyph;
    return el;
  }
  function name(el: HTMLElement, label: string): void {
    el.setAttribute("aria-label", label);
    el.title = label;
  }

  const play = iconButton("\u25B6", playLabel());
  play.addEventListener("click", options.onTogglePlay);
  const step = iconButton("\u23ED", stepLabel());
  step.addEventListener("click", options.onStep);
  const reset = iconButton("\u21BA", resetLabel());
  reset.addEventListener("click", options.onReset);

  localeRefreshers.push(() => {
    name(play, playLabel());
    name(step, stepLabel());
    name(reset, resetLabel());
  });
  element.append(play, step, reset);

  return {
    element,
    showPlaying(next) {
      playing = next;
      play.textContent = next ? "\u23F8" : "\u25B6";
      name(play, playLabel());
      step.toggleAttribute("disabled", next);
    },
  };
}

/** The overview / game window choice: a labelled `<wuik-select>`, re-translated in place on a locale change. */
export function buildViewModeSelect(
  initial: ViewMode,
  onChange: (next: ViewMode) => void,
  localeRefreshers: Array<() => void>,
): HTMLElement {
  const select = document.createElement("wuik-select");
  select.className = "background-preview__view-mode";
  select.setAttribute("value", initial);
  select.setAttribute("label", t("background.viewModeLabel", "View"));

  const overview = document.createElement("option");
  overview.value = "overview";
  overview.textContent = t("background.viewModeOverview", "Overview");
  const gameWindow = document.createElement("option");
  gameWindow.value = "game-window";
  gameWindow.textContent = t("background.viewModeGameWindow", "Game window");
  select.append(overview, gameWindow);

  select.addEventListener("wuik-change", (event) => {
    const next = (event as CustomEvent<{ value: string }>).detail.value;
    if (next === "overview" || next === "game-window") onChange(next);
  });
  localeRefreshers.push(() => {
    select.setAttribute("label", t("background.viewModeLabel", "View"));
    overview.textContent = t("background.viewModeOverview", "Overview");
    gameWindow.textContent = t("background.viewModeGameWindow", "Game window");
  });
  return select;
}

/** The slider's steps from close (0) to far (`DISTANCE_STEPS`): fine enough that the round start's 140 pixels read as 140. */
export const DISTANCE_STEPS = 1000;

export interface DistanceControl {
  element: HTMLElement;
  /** Puts the thumb at `step` (0 close, `DISTANCE_STEPS` far) without telling anyone. */
  setStep: (step: number) => void;
  /** Shows the control, or hides it where it does nothing (the overview). */
  setVisible: (visible: boolean) => void;
}

/**
 * The distance between the two fighters, from close to far: the camera of the
 * game window zooms out as they go apart. A labelled `<wuik-slider>` whose
 * readout (the kit's `formatValue`) names the two ends and gives the distance
 * between in view pixels, re-translated in place on a locale change.
 */
export function buildDistanceControl(
  initialStep: number,
  distanceOfStep: (step: number) => number,
  onChange: (step: number) => void,
  localeRefreshers: Array<() => void>,
): DistanceControl {
  const element = document.createElement("div");
  element.className = "background-preview__distance";
  const slider = document.createElement("wuik-slider");
  slider.setAttribute("min", "0");
  slider.setAttribute("max", String(DISTANCE_STEPS));
  slider.setAttribute("step", "1");
  slider.setAttribute("value", String(initialStep));
  element.append(slider);

  const translate = (): void => {
    slider.setAttribute(
      "label",
      t("background.distanceLabel", "Fighters' distance"),
    );
    slider.formatValue = (step: number): string => {
      const pixels = String(Math.round(distanceOfStep(step)));
      if (step <= 0) {
        return t("background.distanceCloseValue", "Close, {{pixels}} px", {
          pixels,
        });
      }
      if (step >= DISTANCE_STEPS) {
        return t("background.distanceFarValue", "Far, {{pixels}} px", {
          pixels,
        });
      }
      return t("background.distanceValue", "{{pixels}} px", { pixels });
    };
  };
  translate();
  localeRefreshers.push(translate);

  slider.addEventListener("wuik-input", (event) => {
    const value = (event as CustomEvent<{ value: number }>).detail.value;
    onChange(Number(value));
  });

  return {
    element,
    setStep(step) {
      slider.setAttribute("value", String(step));
    },
    setVisible(visible) {
      element.hidden = !visible;
    },
  };
}
