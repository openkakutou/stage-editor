---
date: 2026-12-23
status: accepted
---
# One workspace: layers and settings, the stage large, the element's fields; the viewer's drawing copied

**Context.** The first version was one page: a native folder input, the wizard, the characteristics, a list of elements, the 3D editor, Save at the bottom (a 2576 px page at 1440, Save below the fold), a shortcuts table that overflowed sideways at 390, and no picture of the stage at all.

**Decision.**
- Launch screen (what the app does, the folder input, the new-stage wizard), then a toolbar (name of the file, "All changes saved" / "Unsaved changes" always shown, Undo, Redo, Save primary, "Open another stage…" which asks when there are unsaved changes, theme, language) over a three-part workspace: tabs Layers / Stage / 3D / Keys on the left, the stage in the middle, the fields of the selected element on the right. Under 900 px it is one column (decision 016, item 021: three narrower columns from 901 to 1100 px), the stage first, and the page scrolls.
- The stage is drawn by the code of `stage-viewer-web` v0.15.0 copied as it is into `src/viewer/`: `background-camera.ts`, `background-composition.ts`, `blend-draw.ts`, `canvas-draw.ts`, `camera-state.ts`, `layer-visibility.ts`, with their tests. The only difference is one line in `background-composition.test.ts` (this app's `BGElement` also types the perspective fields). Kept alike by: copying a changed file whole when the viewer changes, and running those tests here. The bridge functions `openStage`, `setStageSprites`, `drawStage`, `closeStage`, `resolveSpritePixels` and their types are copied too, except that the stage is serialized at each call (the viewer caches it per object, which would draw a stale stage here since edits mutate it in place). The module and its pin are the same as the viewer's (v0.33.0).
- `src/viewer/stage-preview.ts` is this app's own: it draws tick 0 through the match camera, again after every edit (undo and redo included), outlines the selected element, and picks an element by a click (`stage-hit.ts`).
- One list, not two. The left list (the kit's `wuik-list-row`) selects: a click, Ctrl or Cmd for one more, Shift for a range, the arrow keys with Shift to extend, Ctrl+A; it is one tab stop; and it has Add, Remove, Hide and Show alone. The right column holds only the fields of the selected element, or the batch fields (offset, sprite, delete) when several are selected, or a hint when none is. A click on the stage selects the element under it. The elements editor no longer draws a list, checkboxes or a per-row Remove: its selection is the list's (`selectedElements`), Remove is the one undoable delete (decision 007), and the confirm step of the old single-row Remove is gone with it (Undo is the net).
- The questions are asked in the kit's `wuik-dialog` (`src/shell/confirm-dialog.ts`): open another stage, the save that would lose content, the wizard over unsaved changes. The folder input is the kit's `wuik-file-drop-zone directory`, which walks a dropped folder itself (the app's own `FileSystemEntry` walk was removed with its tests). The 3D model's live preview stays in its own section: moving that component (assets, session, WebGL renderer) into the middle was not a small move, so a 3D stage's middle shows a message and a button that opens the section.

**Rejected.**
- Keeping a second list in the right column: it repeated the first (first version of this decision).
- Hide / show alone on every layer row (as the viewer): one more tab stop per row; two buttons act on the selected layer instead.
- Playback and dragging the camera in the editor: not needed to edit; the viewer has them.

**Known limits.** A 3D stage's model is not drawn in the middle; only one selected element is outlined on the stage (the viewer's `canvas-draw.ts` outlines one); animation does not play.

**Update, backlog item 019.** `src/viewer/canvas-draw.ts` is no longer a copy: `defaultDrawComposition` takes the indices of every selected element (`readonly number[]`) and outlines each one, where the viewer's file outlines one. The viewer will take this version later; until then, a copy of `canvas-draw.ts` from the viewer must keep this change (the other five copied files are unchanged). A 3D stage's model is now drawn in the middle (decision 015): the "Known limits" above about the model and about one outlined element no longer hold; animation still does not play. The "model's live preview stays in its own section" sentence is replaced by the same decision.

**Update, backlog item 020.** The copy from `stage-viewer-web` is now of HEAD 940ab15 and covers the camera and the model rendering as well as the drawing; each copied file starts with a line naming its source. The list, the differences and what should become shared are in decision 018.
