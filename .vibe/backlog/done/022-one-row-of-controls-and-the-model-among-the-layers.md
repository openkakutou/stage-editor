---
status: done
---
# One row of controls, and the model among the layers

## Description
Seen on the captures of item 020: under the stage the controls take three rows (play, then the view and the distance with "Close" and "Far" on three lines, then the free camera), and the stage is 450 px wide at 1440 x 900. The 3D model is not a row of the layers list, unlike in the viewer: "No layer yet" is written beside a stage full of things.

## Acceptance Criteria
- [x] The controls hold in one row at 1440 px and two at 1024 px, the stage as large as the space allows
- [x] The model is a row of the layers list: chosen, hidden, shown alone, its fields on the right
- [x] web-ui-kit 0.27: arrows on the strip of sections at 1024 px, the slider's text, the empty states

## Result (2026-12-24)
v0.18.0, decision 019: one row of controls at 1440 px (the stage 750 px wide, 654 before; 446 at 1024, unchanged), the model is the first row of the layers, an element is dragged on the stage or moved with the arrows, one undo step, Escape gives it up. Checked by a script in real Chromium on Training and EXShadowPokemonGym: 40 pixels of the view moved the element by 40 pixels of the view (201 and 80 units), undo and Escape gave the first place back. The fields follow at the end of the drag, not during it.
