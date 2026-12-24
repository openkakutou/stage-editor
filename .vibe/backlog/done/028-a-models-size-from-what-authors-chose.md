---
status: done
---
# A model's size from what authors chose

## Description
A model given to a stage was sized to the camera's travel: London's room came out four times too small.

## Acceptance Criteria
- [x] The size comes from a rule read on the collection's 30 stages with a model, its error said
- [x] A slider changes it when the rule is wrong, in one undo step

## Result (2026-12-24)
v0.24.0. The rule: a fighter stands 0.022 of the width of the model's largest flat area (median of 30 stages). London 0.0157 where its author chose 0.0141; within a factor 2 for 16 of the 30, beyond 3 for 9: the slider is for those. In the real Ikemen GO 91 % of the background's pixels within 8/255 of the preview (83 % before).
