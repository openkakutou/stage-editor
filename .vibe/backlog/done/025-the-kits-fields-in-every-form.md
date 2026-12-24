---
status: done
---
# The kit's fields in every form, and the keys that act on them

## Description
Part of the forms still used the browser's own fields. And since v0.20.0 Delete, Undo and Redo pressed in one of the kit's number boxes acted on the stage: Delete removed the selected element.

## Acceptance Criteria
- [x] Delete, Undo and Redo pressed in a field act on the field only
- [x] The element, stage, model and controller forms use the kit's fields, pairs on one row, the Stage tab folded in sections
- [x] A 3D model assigned to a blank stage is drawn

## Result (2026-12-24)
v0.21.0, with stage v0.36.0: Delete, Undo and Redo pressed in one of the kit's boxes act on the box (since v0.20.0 Delete removed the selected element). The other forms use the kit's fields, except the shadow and reflection panels' numbers. Video elements are kept on save, not drawn.
