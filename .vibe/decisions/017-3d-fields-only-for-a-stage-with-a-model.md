---
date: 2026-12-24
status: accepted
---
# The 3D camera, scaling and player depth are offered only for a stage with a model

**Context.** Decision 004 (point 3) kept the 3D camera, `[Scaling]` and per-player start depth always visible and editable, with or without a model. A sweep of every numeric field of five real stages through the real module (item 014, `Training.def` and `Dengeki_Subway_TWS.def` among them) showed the stage library refusing to save an edit of any of them on a stage with no model ("the saved text reads back with BGdef.Near = 0, not 3"): it writes those sections for a model stage only. The editor offered fields whose edit could not be saved.

**Decision.** `model-editor.ts` shows the model and the lighting panels always (that is how a stage gets a model) and the camera, scaling and player depth panels only while `bgDef.modelFile` is not empty. With no model one line stands in their place: "The 3D camera, perspective scaling and player depth belong to a 3D stage. Add a model above to make this one a 3D stage." Assigning a model, or undoing its removal, shows the panels (the screen is built again); removing it, or undoing its assignment, hides them. This **replaces the second half of decision 004's point 3** (Camera/Scaling/PlayerStartZ stay visible regardless); the first half (Offset, Scale and Environment Intensity hidden until a model is assigned) and the other points stand. Values already in a stage's `.def` are untouched.

**Rejected.** Showing the fields disabled with a reason (more screen for fields that cannot do anything); letting the edit through and showing the library's refusal at Save (what happened).
