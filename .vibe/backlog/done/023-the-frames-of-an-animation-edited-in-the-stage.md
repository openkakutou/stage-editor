---
status: done
---
# The frames of an animation, edited in the stage

## Description
An "anim" element names an action by its number and its frames could only be changed in a text editor. Show the frames, change them (sprite, time, offset, flip, transparency, order, loop) and see the result in the stage. Decision 020.

## Acceptance Criteria
- [x] The frames of the chosen element's action are listed with their pictures, and the one the stage shows is marked
- [x] A frame is added, duplicated, moved, removed and edited, each as one undo step
- [x] A save changes the edited frames' lines only; every edit undone gives the original bytes back

## Result (2026-12-24)
v0.19.0, with stage v0.35.0: the frames are a strip under the stage, the chosen frame's fields are on the right, Alt+drag on the stage moves its offset. Seven real-browser tests. On three real stages, one edit of each kind changes the frame lines only and undoing everything gives the file back byte for byte. Not done: the ids of a removed element stay in the controllers' ctrlID lists.
