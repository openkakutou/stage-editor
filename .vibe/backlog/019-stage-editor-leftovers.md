---
status: todo
---
# Leftovers of the editor's new screens

## Description
Left by item 013: a 3D stage's model is not drawn in the middle (a message and a button open its tab); one element is outlined when several are selected; no playback of the animations and no camera drag, which the viewer has; a dialog opens with the focus on its Close button; model edits cannot be undone; the visual tests tolerate 2% of different pixels, so an old baseline can pass against a new screen. docs/testing.md, docs/architecture.md and .vibe/modules describe the old structure.
🔒 MUST: MUGEN 1.0/1.1 and Ikemen GO, verified against Ikemen GO (roadmap decision 038).

## Acceptance Criteria
- [ ] cvs2london is drawn in the middle, and a change of its placement shows there
- [ ] Every selected element is outlined
- [ ] A model edit is undone and redone
