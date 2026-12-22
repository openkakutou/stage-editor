---
status: todo
depends_on: []
---
# A layer added in the editor is saved with a scale of 0

## Description
`blankElement` (src/editor/elements-editor.ts) and `unassignedElement` (src/wizard/new-stage-defaults.ts) do not give `scaleStartX`, `scaleStartY`, `xScaleTop`, `xScaleBottom`, which `BGElement` in src/wasm/types.ts does not know either: the library reads them as 0 and writes `scalestart = 0,0` and `xscale = 0,0`. Ikemen GO then draws the layer with no size (found on 2026-12-22 while checking stage v0.28.0; not run in Ikemen GO). `parallax` is concerned by `xscale` only.

## Acceptance Criteria
- [ ] A layer added in the editor or by the wizard is saved as `stage.Parse` reads an element with no such key (1,1), and shows in the game
- [ ] The types and a test cover every field the library reads with a default other than 0
