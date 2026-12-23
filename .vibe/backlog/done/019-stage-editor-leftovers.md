---
status: done
---
# Leftovers of the editor's new screens

## Description
Left by item 013: a 3D stage's model is not drawn in the middle (a message and a button open its tab); one element is outlined when several are selected; no playback of the animations and no camera drag, which the viewer has; a dialog opens with the focus on its Close button; model edits cannot be undone; the visual tests tolerate 2% of different pixels, so an old baseline can pass against a new screen. docs/testing.md, docs/architecture.md and .vibe/modules describe the old structure.
🔒 MUST: MUGEN 1.0/1.1 and Ikemen GO, verified against Ikemen GO (roadmap decision 038).

## Acceptance Criteria
- [x] cvs2london is drawn in the middle, and a change of its placement shows there
- [x] Every selected element is outlined
- [x] A model edit is undone and redone

## Result (2026-12-24)
v0.15.0, decision 015: the model is drawn in the middle from the folder's own files, one renderer freed with its stage (ten stages opened in a row); every selected element outlined; model edits undone one step each; dialogs open on their safe choice. The visual tests now tolerate 0.02% of different pixels (noise measured: none), where a panel moved by 4 px passed before. Left: item 020.
