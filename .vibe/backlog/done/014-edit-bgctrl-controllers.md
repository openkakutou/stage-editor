---
status: done
---
# Edit BGCtrl controllers

## Description
Add an editor panel to list, add, remove, reorder and edit BGCtrlDef/BGCtrl controllers with typed fields and validation, with undo/redo support and a live preview.

## Acceptance Criteria
- [x] List and edit controllers with per-type parameter forms
- [x] Undo/redo and save round-trip unmodified parts byte-exact
- [x] Invalid values show inline errors

## Notes
Cross-repo: waits for stage#014 and stage#015.

## Result (2026-12-24)
v0.16.0, decision 016: a Controllers section lists the groups and their controllers, with the 13 types and the parameters Ikemen GO reads, the elements each acts on chosen by name and outlined; Play, Pause, Step and Reset under the stage. On the three stages of the collection that have controllers, an edit changes its own line and undoing everything gives the file back. The keys of the 3D camera a file does not write can now be edited and saved. A played frame was not compared with Ikemen GO here (the library is: stage decision 018). Left: item 021.
