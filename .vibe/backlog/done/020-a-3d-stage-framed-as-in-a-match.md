---
status: done
---
# A 3D stage framed as in a match

## Description
Left by item 019: the model of a 3D stage is seen from outside by a free camera, small in the middle, where stage-viewer-web frames it as a match does (its v0.16: `camera-controller.ts`, `match-zoom.ts`, the 2D layers of a 3D stage placed by the same camera). The two views do not show the same textures: the viewer keeps Ikemen GO's streaks, the editor does not. The deploy workflow runs no visual test, unlike the five other apps.
🔒 MUST: MUGEN 1.0/1.1 and Ikemen GO, verified against Ikemen GO (roadmap decision 038).

## Acceptance Criteria
- [x] A 3D stage opens in the match's frame, its camera moved as in the viewer, the free camera one click away
- [x] The picture is the viewer's for the same camera
- [x] The visual suite runs in CI, in the pinned container

## Result (2026-12-24)
v0.18.0, decision 018: a stage opens in the match's frame, 2D and 3D, with the viewer's own camera and rendering (copied from stage-viewer-web 940ab15); the free camera is one click away. Compared with the viewer at three cameras on two 3D stages: 96.5 to 98.3% of the pixels within 24/255, the rest being the two canvases' sizes. The camera's fields act at once and a bound shows its line. No switch for the author's textures: only the free camera shows them. The visual suite runs in CI.
