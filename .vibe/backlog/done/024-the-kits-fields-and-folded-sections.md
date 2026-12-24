---
status: done
---
# The kit's fields and folded sections in the Element panel

## Description
The Element panel was one long column with the browser's own number boxes beside the kit's. Fold it in sections and use web-ui-kit 0.28's fields.

## Acceptance Criteria
- [x] At 1440 x 900 the animation's fields and the position of an "anim" element are seen without scrolling
- [x] The number fields are the kit's, each with its name
- [x] The accessibility tree of the main parts is kept as a test

## Result (2026-12-24)
v0.20.0, with web-ui-kit 0.28 and stage v0.35.1: the Element panel is folded in sections, so that at 1440 x 900 the animation's fields and the position are in sight; number fields, frame selects and checkboxes are the kit's. The two unstable 3D visual tests failed under CPU load: one opens a one-triangle model now, the other is split in two. Left: the selects, checkboxes and text inputs of the other forms are still the browser's.
