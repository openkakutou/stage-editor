---
status: todo
---
# A 3D stage framed as in a match

## Description
Left by item 019: the model of a 3D stage is seen from outside by a free camera, small in the middle, where stage-viewer-web frames it as a match does (its v0.16: `camera-controller.ts`, `match-zoom.ts`, the 2D layers of a 3D stage placed by the same camera). The two views do not show the same textures: the viewer keeps Ikemen GO's streaks, the editor does not. The deploy workflow runs no visual test, unlike the five other apps.
🔒 MUST: MUGEN 1.0/1.1 and Ikemen GO, verified against Ikemen GO (roadmap decision 038).

## Acceptance Criteria
- [ ] A 3D stage opens in the match's frame, its camera moved as in the viewer, the free camera one click away
- [ ] The picture is the viewer's for the same camera
- [ ] The visual suite runs in CI, in the pinned container
