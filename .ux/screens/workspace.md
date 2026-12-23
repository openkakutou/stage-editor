---
slug: workspace
title: Workspace
status: implemented
source: [src/main.ts, src/viewer/stage-preview.ts, src/editor/layer-panel.ts, src/editor/elements-editor.ts, src/shell/theme.ts, src/shell/confirm-dialog.ts, src/style.css]
---

# Workspace

## Purpose
Change a stage the user owns and save it without breaking it.

## Layout
Toolbar (wraps): app name and version; the file name (ellipsis, `title`) with a tag that always says "All changes saved" or "Unsaved changes"; Undo, Redo, Save (primary), "Open another stage…", theme, language. Below, three parts: tabs (Layers, Stage, 3D, Keys), the stage drawn as a match frames it, and the fields of the selected element. The Layers tab is the one list of elements. Under 1100 px: one column, stage first, the page scrolls; no sideways scroll at 390.

## Interactions
| Element | Action | Result |
|---|---|---|
| Stage | Click an element | It is selected: outlined, its fields shown, its row marked |
| List row | Click | Selects it alone |
| List row | Ctrl or Cmd click | Adds it to, or takes it out of, the selection |
| List row | Shift click | Selects the range from the last row clicked |
| List | Up, Down, Home, End, Ctrl+A, with Shift to extend | Moves or extends the selection; the list is one tab stop |
| Add, Remove | Click, Ctrl+Shift+A, Delete | Adds an element (selected), or removes the selected ones; undoable |
| Hide, Show alone | Click | Act on the selection (Show alone: one layer); a hidden row says so |
| Fields | Edit | The stage is drawn again at once; the unsaved tag follows |
| Several selected | | The fields column shows the batch offset, batch sprite and Delete |
| Undo, Redo | Click, Ctrl+Z, Ctrl+Y | Drawing, list, fields and tag follow |
| Save | Click, Ctrl+S | Asks in a dialog first when the file would lose comments, sections or keys; the library's error is shown next to Save |
| Open another stage… | Click | Asks in a dialog when there are unsaved changes, then shows the launch screen; "Back to the stage" leaves it |
| Theme | Click | Switches and is remembered; the first visit follows the system |
| 3D stage, no 2D layer | "Open the 3D section" | Shows the section with the model's own preview |

## Accessibility
Toolbar `role="banner"`; the unsaved tag is `role="status"`; the canvas has a label saying it can be clicked. Tab labels are rewritten in place on a language change (the kit has no relabel API).
