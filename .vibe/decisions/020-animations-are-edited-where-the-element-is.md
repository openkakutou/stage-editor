# 020 — Animations are edited where the element is

Status: accepted (backlog item 023).

- An element of type `anim` shows, under its fields, the animation of its action number (`animation-editor.ts`): frame rows with a sprite thumbnail and a "Choose…" button (the picker below), time, x, y, flips, blend, and per-frame buttons (up, down, duplicate, remove); a "Loop from frame" choice; "Add frame" (a copy of the last frame); "New animation" (first free action number, the element pointed at it, one step); a "Play alone" preview that walks the frames with their times and the loop point.
- Every edit is one undo step that sets the whole animation back (or its absence), so undo gives the file back byte for byte (checked on three real stages, `animation-real.test.ts`).
- The elements that play the same action are named: an edit changes them too. A missing action is said, with "Create animation N".
- The sprite picker is copied from `lifebar-editor` (`sprite-picker.ts`, decisions 013/018), and an element's own sprite uses it too. The playing of an animation in the stage is the module's own (the stage JSON holds `animations`).
- The saved file: `stage` v0.35.0 (its decision 020) changes an edited block frame by frame; before it the block was written whole.
- What should go to the kit: the sprite picker (now in `lifebar-editor` and here, a third copy would be the sign), and a list of repeated rows with up/down/duplicate/remove buttons, which `character-editor`'s animation editor also builds by hand.

## Revision (backlog item 023, second run)

- The frames are a **strip under the stage** (`frame-strip.ts`, in the width of the middle column), not a list on the right: one cell per frame with its picture and time, the loop start marked (↻), the frame the stage shows marked (from the preview's tick, `frameAtTick`), the chosen frame boxed. Click or arrows choose, Alt+arrows or a drag move, Delete removes, "+" adds a copy after the chosen frame, the strip scrolls and folds.
- The right column holds the **fields of the chosen frame only** (sprite among thumbnails, time, offset, flips, transparency as a choice with its strengths: none, add, add half, add with strengths, subtract, subtract with strengths; a word Ikemen GO's table does not have is kept as written and said), the loop frame, and "New animation". The small "play alone" preview was dropped: the stage plays the animation.
- **The frame seen on the stage**: choosing a frame seeks the preview to the tick the frame starts at (`startTickOfFrame`), which pauses it; Play plays from there; the strip follows the tick.
- **Two drags told apart by Alt**: a press inside the box of the chosen element moves the element's start (item 022); with Alt held at the press it moves the offset of the chosen frame, in the same units (checked against the real module: `stage-drag-real.test.ts`). The arrow keys of the stage still move the element.
- The fields on the right follow a drag while the button is down.

## Revision 2 (backlog item 024)

- The fields of a frame, and the number fields of the Element panel, the Stage tab and the 3D model, are the kit's `<wuik-text-input compact type="number">` named by their `aria-label` (`compact-fields.ts` for the animation, a `wuik-change` event instead of the native `change`); selects and checkboxes are `<wuik-select>` and `<wuik-checkbox>`. A field with a help text gives it as the kit's `hint`, which describes the field inside the kit's own shadow tree (an `aria-describedby` to an id of the page cannot).
- The Element panel: the title and the summary on one line, the fields in `<details>` sections (General, Animation, Position, Drawing) whose open state is remembered per section. There are no motion fields in the editor today, so no Motion section.
- The strip's keys are a `<wuik-help-hint>`.

## Revision 3 (backlog item 025)

- Every form control of the editor's forms is the kit's (`wuik-text-input`, `wuik-select`, `wuik-checkbox`), but the folder input, the file drop zones and the buttons. A form with a visible label gives it as the kit's `label`; a number box that shares a row is compact and named by `aria-label`.
- The kit's text field is a custom element: a keydown inside it is seen by the page's listeners as coming from the host. `isEditableTarget` knows `wuik-text-input`, so Delete and Undo do not run on the document from a field (this was missing for the compact number boxes of v0.20.0).
- Playwright: a kit field is `[data-field="x"] input` (or `select`) for `fill`, `selectOption` and focus; `locator.focus()` on the host did not give the focus in the container.
- Sections of the Stage tab are `<details>` (`folded-section.ts`, shared with the Element panel); their panels are plain `div`s, not `wuik-panel`s: a node moved out of a `wuik-panel` keeps its stale slot in jsdom and the events stopped there.
