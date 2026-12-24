// The panel of the BG controllers (`[BGCtrlDef]` groups and the `[BGCtrl]`
// blocks after them), beside the layers: the groups and their controllers as
// one list (one Tab stop, the arrow keys move and select), Add, Duplicate,
// Remove and Move up and down, and under the list the fields of what is
// selected. What each type reads is `bgctrl-model.ts`'s (Ikemen GO
// stage.go:911-1036). The elements a controller acts on are chosen by name from
// the list of elements (their `id` is what the file holds), and the stage
// outlines them (`onTargetsChange`).
//
// Every edit is one `Command` of the shared history: it keeps the whole list
// of groups as it was and as it is, and puts the one or the other back
// (applying a state already in effect does nothing, as `CommandStack.push`
// calls `do()` after the edit was made). The stage library then changes only
// the lines an edit touches (stage decision 019).
import { type Command, attachListNavigation } from "@openkakutou/web-ui-kit";
import { onLocaleChange, t } from "../i18n/i18n.ts";
import type { BGCtrl, BGCtrlDef, BGElement, StageData } from "../wasm/types.ts";
import {
  CONTROLLER_TYPES,
  type ControllerPlace,
  type ParamSpec,
  blankController,
  blankGroup,
  elementsTargeted,
  formatLoopTime,
  formatTime,
  getParam,
  normalizeValue,
  paramSpecs,
  parseLoopTime,
  parseTime,
  setParam,
  validateParam,
} from "./bgctrl-model.ts";
import {
  compactNames,
  describeController,
  describeGroup,
} from "./bgctrl-summary.ts";

/** More groups than this start folded. */
const FOLD_ABOVE = 8;

export interface BgCtrlEditorOptions {
  /** Called with the undo/redo step of every edit, after it was applied. */
  onChange: (command: Command) => void;
  /** The elements to outline on the stage: those the selected group or controller acts on. */
  onTargetsChange: (indices: number[]) => void;
}

export interface BgCtrlEditorHandle {
  /** Selects a controller (from an element's own list of them). */
  select(place: ControllerPlace): void;
  /** Builds the panel again from the stage (after an undo, or a change of the elements). */
  refresh(): void;
  dispose(): void;
}

/** What is selected: a group, or one of its controllers. */
interface Selection {
  group: number;
  controller: number | null;
}

type Cloned = BGCtrlDef[] | null | undefined;

function clone(defs: Cloned): Cloned {
  return defs === undefined || defs === null ? defs : structuredClone(defs);
}

function sameState(a: Cloned, b: Cloned): boolean {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

function actionButton(action: string): HTMLElement {
  const button = document.createElement("wuik-button");
  button.setAttribute("variant", "secondary");
  button.dataset.action = action;
  return button;
}

/** The text of a controller's row (what it does, to what, when), as the elements list shows it: for the buttons of an element's own list of controllers. */
export function controllerLabel(
  controller: BGCtrl,
  group: BGCtrlDef,
  elements: readonly BGElement[],
): string {
  return describeController(controller, group, elements).text;
}

function paramLabel(spec: ParamSpec): string {
  const known = t(`bgctrl.param.${spec.key.replace(".", "_")}`, "");
  if (known !== "") return known;
  if (spec.key.startsWith("param")) {
    return t("bgctrl.param.shaderParam", "Shader parameter {{n}}", {
      n: spec.key.slice("param".length),
    });
  }
  return spec.key;
}

export function renderBgCtrlEditor(
  root: HTMLElement,
  formRoot: HTMLElement,
  stage: StageData,
  options: BgCtrlEditorOptions,
): BgCtrlEditorHandle {
  root.replaceChildren();
  formRoot.replaceChildren();
  let selection: Selection | null = null;
  /** The groups shown open; with many groups they start folded. */
  const open = new Set<number>();
  let opened = false;
  let filter = "";

  function defs(): BGCtrlDef[] {
    if (!stage.bgCtrlDefs) stage.bgCtrlDefs = [];
    return stage.bgCtrlDefs;
  }

  function elements(): readonly BGElement[] {
    return stage.elements ?? [];
  }

  const actions = document.createElement("div");
  actions.className = "bgctrl-editor__actions";
  const addGroup = actionButton("add-bgctrl-group");
  const addController = actionButton("add-bgctrl");
  const duplicate = actionButton("duplicate-bgctrl");
  const remove = actionButton("remove-bgctrl");
  const moveUp = actionButton("move-bgctrl-up");
  const moveDown = actionButton("move-bgctrl-down");
  actions.append(addGroup, addController, duplicate, remove, moveUp, moveDown);

  const search = document.createElement("wuik-text-input");
  search.className = "bgctrl-editor__search";
  search.setAttribute("type", "search");
  search.dataset.field = "bgctrl-filter";
  const list = document.createElement("div");
  list.className = "bgctrl-editor__list";
  list.setAttribute("role", "group");
  const empty = document.createElement("wuik-empty-state");
  empty.className = "bgctrl-editor__empty";
  const form = document.createElement("div");
  form.className = "bgctrl-editor__form";
  root.append(actions, search, list, empty);
  formRoot.append(form);

  let rows: { element: HTMLElement; place: Selection; haystack: string }[] = [];
  /** The hidden part of the list that holds a group's controllers, to fold and filter. */
  let bodies: HTMLElement[] = [];

  function currentGroup(): BGCtrlDef | null {
    if (selection === null) return null;
    return defs()[selection.group] ?? null;
  }

  function currentController(): BGCtrl | null {
    const group = currentGroup();
    if (group === null || selection === null || selection.controller === null) {
      return null;
    }
    return (group.controllers ?? [])[selection.controller] ?? null;
  }

  function sameSelection(a: Selection | null, b: Selection): boolean {
    return a !== null && a.group === b.group && a.controller === b.controller;
  }

  function reportTargets(): void {
    const group = currentGroup();
    if (group === null) {
      options.onTargetsChange([]);
      return;
    }
    const controller = currentController();
    const asked: BGCtrl = controller ?? blankController("null");
    options.onTargetsChange(elementsTargeted(elements(), group, asked));
  }

  /** Puts the whole list of groups back as `target` has it. */
  function restore(target: Cloned, place: Selection | null): void {
    if (sameState(stage.bgCtrlDefs, target)) return;
    stage.bgCtrlDefs = clone(target);
    selection = place;
    build();
  }

  /**
   * Runs one edit on the stage's groups and hands its step to the history. The
   * step puts back the list as it was before (undo) and as it is after
   * (redo), with the selection that went with each.
   */
  function commit(
    mutate: () => void,
    after: Selection | null,
    coalesceKey?: string,
  ): void {
    const before = clone(stage.bgCtrlDefs);
    const selectionBefore = selection;
    mutate();
    const result = clone(stage.bgCtrlDefs);
    selection = after;
    // A field edit: the rows say what changed (a structural edit builds them again).
    if (coalesceKey !== undefined) refreshRows();
    options.onChange({
      do: () => restore(result, after),
      undo: () => restore(before, selectionBefore),
      coalesceKey,
    });
  }

  function buildRows(): void {
    list.replaceChildren();
    rows = [];
    bodies = [];
    const groups = defs();
    if (!opened) {
      opened = true;
      if (groups.length <= FOLD_ABOVE)
        groups.forEach((_, index) => open.add(index));
    }
    groups.forEach((group, groupIndex) => {
      const place: Selection = { group: groupIndex, controller: null };
      const header = makeRow(place, describeGroup(group, groupIndex), true);
      const body = document.createElement("div");
      body.className = "bgctrl-editor__group";
      bodies.push(body);
      const names = (group.controllers ?? []).map(
        (controller, controllerIndex) => {
          const controllerPlace: Selection = {
            group: groupIndex,
            controller: controllerIndex,
          };
          const description = describeController(controller, group, elements());
          // The whole text, cut with an ellipsis and a tooltip where the row is too narrow.
          const row = makeRow(controllerPlace, description.full, false);
          row.setAttribute("truncate", "");
          body.appendChild(row);
          const haystack =
            `${description.full} ${controller.type}`.toLowerCase();
          rows.push({ element: row, place: controllerPlace, haystack });
          return haystack;
        },
      );
      const groupHaystack = `${group.name} ${names.join(" ")}`.toLowerCase();
      rows.push({ element: header, place, haystack: groupHaystack });
      list.append(header, body);
    });
    empty.hidden = groups.length > 0;
    empty.setAttribute(
      "heading",
      t("bgctrl.emptyHeading", "No controller yet"),
    );
    empty.setAttribute(
      "description",
      t(
        "bgctrl.empty",
        "Add a group, then a controller, to make the stage move.",
      ),
    );
    applyFilterAndFolds();
  }

  function makeRow(
    place: Selection,
    text: string,
    header: boolean,
  ): HTMLElement {
    const row = document.createElement("wuik-list-row");
    row.dataset.bgctrlGroup = String(place.group);
    if (place.controller !== null) {
      row.dataset.bgctrlController = String(place.controller);
    }
    row.classList.toggle("bgctrl-editor__row--nested", !header);
    if (header) {
      row.setAttribute("expandable", "");
      row.setAttribute("heading-level", "3");
      row.toggleAttribute("expanded", open.has(place.group));
      row.addEventListener("wuik-toggle", (event) => {
        const expanded = (event as CustomEvent<{ expanded: boolean }>).detail
          .expanded;
        if (expanded) open.add(place.group);
        else open.delete(place.group);
        applyFilterAndFolds();
      });
    }
    row.textContent = text;
    row.addEventListener("click", () => choose(place));
    return row;
  }

  /** The filter keeps the groups and controllers whose text (names of the elements, type) has it, and opens them; else the folds say. */
  function applyFilterAndFolds(): void {
    const needle = filter.trim().toLowerCase();
    let shown = 0;
    defs().forEach((_, groupIndex) => {
      const header = rows.find(
        (row) =>
          row.place.group === groupIndex && row.place.controller === null,
      );
      const members = rows.filter(
        (row) =>
          row.place.group === groupIndex && row.place.controller !== null,
      );
      const body = bodies[groupIndex];
      if (!header || !body) return;
      if (needle === "") {
        header.element.hidden = false;
        for (const member of members) member.element.hidden = false;
        body.hidden = !open.has(groupIndex);
        header.element.toggleAttribute("expanded", open.has(groupIndex));
        shown += 1;
        return;
      }
      let any = false;
      for (const member of members) {
        const match = member.haystack.includes(needle);
        member.element.hidden = !match;
        any = any || match;
      }
      const groupMatch =
        header.haystack.includes(needle) && members.length === 0;
      header.element.hidden = !(any || groupMatch);
      body.hidden = false;
      header.element.toggleAttribute("expanded", any);
      if (any || groupMatch) shown += 1;
    });
    noMatch.hidden = needle === "" || shown > 0;
  }

  const noMatch = document.createElement("wuik-empty-state");
  noMatch.className = "bgctrl-editor__empty";
  noMatch.hidden = true;
  root.appendChild(noMatch);

  function paintRows(): void {
    for (const row of rows) {
      row.element.toggleAttribute(
        "selected",
        sameSelection(selection, row.place),
      );
    }
  }

  function paintActions(): void {
    const group = currentGroup();
    const controller = currentController();
    const none = group === null;
    addController.toggleAttribute("disabled", none);
    duplicate.toggleAttribute("disabled", none);
    remove.toggleAttribute("disabled", none);
    const index =
      selection === null ? 0 : (selection.controller ?? selection.group);
    const siblings =
      controller === null ? defs().length : (group?.controllers ?? []).length;
    moveUp.toggleAttribute("disabled", none || index === 0);
    moveDown.toggleAttribute("disabled", none || index >= siblings - 1);
    addGroup.textContent = t("bgctrl.addGroup", "Add group");
    addController.textContent = t("bgctrl.addController", "Add controller");
    duplicate.textContent = t("bgctrl.duplicate", "Duplicate");
    remove.textContent = t("bgctrl.remove", "Remove");
    moveUp.textContent = t("bgctrl.moveUp", "Move up");
    moveDown.textContent = t("bgctrl.moveDown", "Move down");
    search.setAttribute(
      "label",
      t("bgctrl.filterLabel", "Filter by element or type"),
    );
    noMatch.setAttribute(
      "heading",
      t("bgctrl.filterNone", "No controller matches."),
    );
  }

  function choose(place: Selection): void {
    selection = place;
    open.add(place.group);
    applyFilterAndFolds();
    paintRows();
    paintActions();
    buildForm();
    reportTargets();
  }

  function placeOf(row: HTMLElement): Selection | null {
    const found = rows.find((entry) => entry.element === row);
    return found ? found.place : null;
  }

  // The kit's list navigation: one Tab stop, the arrows, Home, End and typing
  // to find, closed and filtered rows skipped.
  const detachNavigation = attachListNavigation(list, {
    onChoose: (chosen) => {
      const place = chosen[0] ? placeOf(chosen[0]) : null;
      if (place) choose(place);
    },
  });

  search.addEventListener("wuik-input", (event) => {
    filter = String(
      (event as CustomEvent<{ value: string }>).detail.value ?? "",
    );
    applyFilterAndFolds();
  });

  // --- the operations -------------------------------------------------------

  addGroup.addEventListener("click", () => {
    const at = selection === null ? defs().length : selection.group + 1;
    commit(() => defs().splice(at, 0, blankGroup()), {
      group: at,
      controller: null,
    });
    build();
  });

  addController.addEventListener("click", () => {
    const group = currentGroup();
    if (group === null || selection === null) return;
    const groupIndex = selection.group;
    const controllers = group.controllers ?? [];
    const at = controllers.length;
    commit(
      () => {
        controllers.push(blankController("visible"));
        group.controllers = controllers;
      },
      { group: groupIndex, controller: at },
    );
    build();
  });

  duplicate.addEventListener("click", () => {
    const group = currentGroup();
    if (group === null || selection === null) return;
    const groupIndex = selection.group;
    const controllerIndex = selection.controller;
    if (controllerIndex === null) {
      commit(() => defs().splice(groupIndex + 1, 0, structuredClone(group)), {
        group: groupIndex + 1,
        controller: null,
      });
    } else {
      const controllers = group.controllers ?? [];
      const source = controllers[controllerIndex];
      if (!source) return;
      commit(
        () =>
          controllers.splice(controllerIndex + 1, 0, structuredClone(source)),
        {
          group: groupIndex,
          controller: controllerIndex + 1,
        },
      );
    }
    build();
  });

  remove.addEventListener("click", () => {
    const group = currentGroup();
    if (group === null || selection === null) return;
    const groupIndex = selection.group;
    const controllerIndex = selection.controller;
    if (controllerIndex === null) {
      const left = defs().length - 1;
      const stay = Math.min(groupIndex, left - 1);
      commit(
        () => defs().splice(groupIndex, 1),
        stay < 0 ? null : { group: stay, controller: null },
      );
    } else {
      const controllers = group.controllers ?? [];
      const stay = Math.min(controllerIndex, controllers.length - 2);
      commit(() => controllers.splice(controllerIndex, 1), {
        group: groupIndex,
        controller: stay < 0 ? null : stay,
      });
    }
    build();
  });

  function move(step: -1 | 1): void {
    const group = currentGroup();
    if (group === null || selection === null) return;
    const groupIndex = selection.group;
    const controllerIndex = selection.controller;
    const items: unknown[] =
      controllerIndex === null ? defs() : (group.controllers ?? []);
    const from = controllerIndex ?? groupIndex;
    const to = from + step;
    if (to < 0 || to >= items.length) return;
    const after: Selection =
      controllerIndex === null
        ? { group: to, controller: null }
        : { group: groupIndex, controller: to };
    commit(() => {
      const [moved] = items.splice(from, 1);
      items.splice(to, 0, moved);
    }, after);
    build();
  }
  moveUp.addEventListener("click", () => move(-1));
  moveDown.addEventListener("click", () => move(1));

  // --- the fields of what is selected --------------------------------------

  function field(
    id: string,
    label: string,
    control: HTMLElement,
    help?: string,
  ): { wrapper: HTMLElement; error: HTMLElement } {
    const wrapper = document.createElement("div");
    wrapper.className = "bgctrl-editor__field";
    const labelEl = document.createElement("label");
    labelEl.className = "bgctrl-editor__label";
    labelEl.htmlFor = id;
    labelEl.textContent = label;
    const error = document.createElement("span");
    error.className = "bgctrl-editor__field-error";
    error.setAttribute("role", "alert");
    error.hidden = true;
    wrapper.append(labelEl, control);
    if (help !== undefined) {
      const helpEl = document.createElement("span");
      helpEl.className = "bgctrl-editor__help";
      helpEl.textContent = help;
      wrapper.append(helpEl);
    }
    wrapper.append(error);
    return { wrapper, error };
  }

  function showError(
    input: HTMLElement,
    error: HTMLElement,
    message: string | null,
  ): void {
    error.hidden = message === null;
    error.textContent = message ?? "";
    input.classList.toggle("is-invalid", message !== null);
    if (message === null) input.removeAttribute("aria-invalid");
    else input.setAttribute("aria-invalid", "true");
  }

  /**
   * A text input committed on blur. `apply` reads the typed text into the
   * stage and answers a message when it is not acceptable (nothing changed
   * then); the message shows beside the field.
   */
  function textInput(
    id: string,
    label: string,
    initial: string,
    apply: (text: string) => string | null,
    help?: string,
    placeholder?: string,
  ): HTMLElement {
    const input = document.createElement("input");
    input.type = "text";
    input.id = id;
    input.className = "bgctrl-editor__input";
    input.dataset.field = id;
    input.value = initial;
    if (placeholder !== undefined) input.placeholder = placeholder;
    const { wrapper, error } = field(id, label, input, help);
    let current = initial;
    input.addEventListener("blur", () => {
      if (input.value === current) {
        showError(input, error, null);
        return;
      }
      const problem = apply(input.value);
      showError(input, error, problem);
      if (problem === null) current = input.value;
    });
    return wrapper;
  }

  function buildForm(): void {
    form.replaceChildren();
    const group = currentGroup();
    if (group === null || selection === null) {
      const hint = document.createElement("p");
      hint.className = "bgctrl-editor__empty";
      hint.textContent = t(
        "bgctrl.selectHint",
        "Select a group or a controller to edit it.",
      );
      form.appendChild(hint);
      return;
    }
    const groupIndex = selection.group;
    const controller = currentController();
    const heading = document.createElement("h2");
    heading.className = "bgctrl-editor__heading";
    heading.textContent =
      controller === null
        ? t("bgctrl.groupHeading", "Group")
        : t("bgctrl.controllerHeading", "Controller");
    form.appendChild(heading);

    if (controller === null) {
      form.appendChild(
        textInput(
          "bgctrl-name",
          t("bgctrl.nameLabel", "Name"),
          group.name,
          (text) => {
            commit(
              () => {
                group.name = text.trim();
              },
              selection,
              `bgctrl.${groupIndex}.name`,
            );
            refreshRows();
            return null;
          },
        ),
      );
      form.appendChild(
        textInput(
          "bgctrl-looptime",
          t("bgctrl.loopTimeLabel", "Loop time"),
          formatLoopTime(group),
          (text) => {
            const parsed = parseLoopTime(text);
            if (parsed === null) {
              return t(
                "bgctrl.loopTimeError",
                "A whole number of ticks, 0 or more, or empty for no loop.",
              );
            }
            commit(
              () => {
                group.loopTime = parsed.loopTime;
                group.zeroLoopTime = parsed.zeroLoopTime;
              },
              selection,
              `bgctrl.${groupIndex}.looptime`,
            );
            return null;
          },
          t(
            "bgctrl.loopTimeHelp",
            "Empty: no loop. 0 written: the group's controllers never fire (Ikemen GO).",
          ),
        ),
      );
      form.appendChild(
        ctrlIdPicker(
          group.ctrlIds ?? [],
          (ids) => {
            commit(
              () => {
                group.ctrlIds = ids.length === 0 ? null : ids;
              },
              selection,
              `bgctrl.${groupIndex}.ctrlid`,
            );
            reportTargets();
          },
          t("bgctrl.groupTargetsHelp", "None checked: every element."),
        ),
      );
      return;
    }

    const controllerIndex = selection.controller as number;
    const scope = `bgctrl.${groupIndex}.${controllerIndex}`;
    form.appendChild(typeSelect(controller, scope));
    form.appendChild(
      textInput(
        "bgctrl-time",
        t("bgctrl.timeLabel", "Time"),
        formatTime(controller),
        (text) => {
          const probe = structuredClone(controller);
          const problem = parseTime(probe, text);
          if (problem !== null) return problem;
          commit(
            () => {
              parseTime(controller, text);
            },
            selection,
            `${scope}.time`,
          );
          refreshRows();
          return null;
        },
        t("bgctrl.timeHelp", "Start tick, or start, end, loop. Empty: tick 0."),
      ),
    );
    form.appendChild(
      ctrlIdPicker(
        controller.ctrlIds ?? [],
        (ids) => {
          commit(
            () => {
              controller.ctrlIds = ids.length === 0 ? null : ids;
            },
            selection,
            `${scope}.ctrlid`,
          );
          reportTargets();
        },
        t(
          "bgctrl.controllerTargetsHelp",
          "None checked: the group's elements.",
        ),
      ),
    );
    for (const spec of paramSpecs(controller.type)) {
      form.appendChild(paramField(controller, spec, scope));
    }
    form.appendChild(positionLink(controller, scope));
    form.appendChild(
      paramField(
        controller,
        { key: "sctrlid", count: 1, kinds: ["int"] },
        scope,
      ),
    );
    const known = new Set([
      ...paramSpecs(controller.type).map((spec) => spec.key),
      "time",
      "positionlink",
      "sctrlid",
    ]);
    for (const param of controller.params ?? []) {
      if (known.has(param.key)) continue;
      form.appendChild(
        textInput(
          `bgctrl-param-${param.key}`,
          param.key,
          param.value,
          (text) => {
            commit(
              () => setParam(controller, param.key, text),
              selection,
              `${scope}.${param.key}`,
            );
            return null;
          },
          t("bgctrl.otherParamHelp", "Kept as the file has it."),
        ),
      );
    }
  }

  /** A name, a time or a type changed: the rows say it, without building the list again (a rebuild on a blur takes the focus). */
  function refreshRows(): void {
    for (const row of rows) {
      const group = defs()[row.place.group];
      if (!group) continue;
      if (row.place.controller === null) {
        row.element.textContent = describeGroup(group, row.place.group);
        continue;
      }
      const controller = (group.controllers ?? [])[row.place.controller];
      if (!controller) continue;
      const description = describeController(controller, group, elements());
      row.element.textContent = description.full;
    }
  }

  function typeSelect(controller: BGCtrl, scope: string): HTMLElement {
    const select = document.createElement("select");
    select.id = "bgctrl-type";
    select.className = "bgctrl-editor__input";
    select.dataset.field = "bgctrl-type";
    const types: string[] = [...CONTROLLER_TYPES];
    if (!types.includes(controller.type)) types.push(controller.type);
    for (const value of types) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = value;
      select.appendChild(option);
    }
    select.value = controller.type;
    select.addEventListener("change", () => {
      commit(
        () => {
          controller.type = select.value;
        },
        selection,
        `${scope}.type`,
      );
      refreshRows();
      buildForm();
    });
    return field("bgctrl-type", t("bgctrl.typeLabel", "Type"), select).wrapper;
  }

  function paramField(
    controller: BGCtrl,
    spec: ParamSpec,
    scope: string,
  ): HTMLElement {
    const label = paramLabel(spec);
    const placeholder =
      spec.count > 1
        ? t("bgctrl.valuesHint", "{{count}} values, comma separated", {
            count: String(spec.count),
          })
        : undefined;
    return textInput(
      `bgctrl-param-${spec.key}`,
      label,
      getParam(controller, spec.key) ?? "",
      (text) => {
        const problem = validateParam(controller.type, spec.key, text);
        if (problem !== null)
          return t(`bgctrl.error.${slug(problem)}`, problem, {
            count: String(spec.count),
          });
        commit(
          () =>
            setParam(
              controller,
              spec.key,
              normalizeValue(controller.type, spec.key, text),
            ),
          selection,
          `${scope}.${spec.key}`,
        );
        return null;
      },
      undefined,
      placeholder,
    );
  }

  function positionLink(controller: BGCtrl, scope: string): HTMLElement {
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = "bgctrl-positionlink";
    input.className = "bgctrl-editor__checkbox";
    input.dataset.field = "bgctrl-positionlink";
    const raw = getParam(controller, "positionlink");
    input.checked = raw !== null && Number.parseInt(raw, 10) !== 0;
    input.addEventListener("change", () => {
      commit(
        () => setParam(controller, "positionlink", input.checked ? "1" : ""),
        selection,
        `${scope}.positionlink`,
      );
    });
    const { wrapper } = field(
      "bgctrl-positionlink",
      t("bgctrl.positionLinkLabel", "Position link"),
      input,
      t(
        "bgctrl.positionLinkHelp",
        "Also moves the stage's own position (posset, posadd, sinx, siny).",
      ),
    );
    wrapper.classList.add("bgctrl-editor__field--check");
    return wrapper;
  }

  /** Whole-word error keys for the translated messages of `validateParam`. */
  function slug(message: string): string {
    if (message.startsWith("At most")) return "atMost";
    if (message.startsWith("A whole")) return "whole";
    return "number";
  }

  /**
   * The elements an `id` list names, chosen by name: one box for each id the
   * stage's elements have (the names of those that share it), and one for each
   * listed id no element has. The list is what the file holds.
   */
  function ctrlIdPicker(
    ids: readonly number[],
    apply: (ids: number[]) => void,
    help: string,
  ): HTMLElement {
    const box = document.createElement("fieldset");
    box.className = "bgctrl-editor__targets";
    const legend = document.createElement("legend");
    legend.textContent = t("bgctrl.targetsLabel", "Acts on");
    box.appendChild(legend);
    const byId = new Map<number, string[]>();
    for (const element of elements()) {
      const id = element.id ?? 0;
      const names = byId.get(id) ?? [];
      names.push(
        element.name === "" ? t("layers.unnamed", "(unnamed)") : element.name,
      );
      byId.set(id, names);
    }
    for (const id of ids) if (!byId.has(id)) byId.set(id, []);
    const checked = new Set(ids);
    const boxes: { id: number; input: HTMLInputElement }[] = [];
    for (const [id, names] of [...byId.entries()].sort((a, b) => a[0] - b[0])) {
      const row = document.createElement("label");
      row.className = "bgctrl-editor__target";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.dataset.ctrlId = String(id);
      input.checked = checked.has(id);
      const text = document.createElement("span");
      const who =
        names.length === 0
          ? t("bgctrl.noElement", "no element")
          : compactNames(names, 2);
      text.textContent = t("bgctrl.targetRow", "{{names}} (id {{id}})", {
        names: who,
        id: String(id),
      });
      row.append(input, text);
      // The row is short; the whole list of names is its title.
      row.title = names.join(", ");
      box.appendChild(row);
      boxes.push({ id, input });
      input.addEventListener("change", () => {
        const next = boxes
          .filter((entry) => entry.input.checked)
          .map((entry) => entry.id)
          .sort((a, b) => a - b);
        apply(next);
      });
    }
    const helpEl = document.createElement("p");
    helpEl.className = "bgctrl-editor__help";
    helpEl.textContent = help;
    box.appendChild(helpEl);
    return box;
  }

  function build(): void {
    const groups = defs();
    if (selection !== null) {
      const group = groups[selection.group];
      const stillThere =
        group !== undefined &&
        (selection.controller === null ||
          (group.controllers ?? [])[selection.controller] !== undefined);
      if (!stillThere) selection = null;
    }
    buildRows();
    paintRows();
    paintActions();
    buildForm();
    reportTargets();
  }

  build();
  const unsubscribeLocale = onLocaleChange(() => {
    buildRows();
    paintRows();
    paintActions();
    buildForm();
  });

  return {
    select(place) {
      choose({ group: place.group, controller: place.controller });
    },
    refresh: build,
    dispose() {
      unsubscribeLocale();
      detachNavigation();
    },
  };
}
