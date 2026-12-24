---
status: done
---
# A stage with a model and a music, made from nothing

## Description
The second stage made with the app only (a floor, a 3D model, a music) was black in Ikemen GO: the file held zeros nobody had chosen, and no `[Model]` section. The music could be named, not taken from the disk nor heard.

## Acceptance Criteria
- [x] The floor, the model and the fighters show in Ikemen GO as in the preview
- [x] A new stage's file holds what the author chose and Ikemen GO's defaults only, checked key by key
- [x] A music file is taken from the disk, played, and saved in the folder

## Result (2026-12-24)
v0.23.0, with stage v0.39.0: made in 15 gestures, opened in the real Ikemen GO: floor, model and fighters where the preview shows them. 83 % of the background's pixels within 8/255 (lighting and smoothing of the model, a floor blurred by the preview). Left: the size given to a new model is a guess (London's room comes out four times too small).
