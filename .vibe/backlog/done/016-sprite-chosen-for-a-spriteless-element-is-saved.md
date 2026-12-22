---
status: done
depends_on: []
---
# A sprite chosen for a sprite-less element is saved

## Description
A background element read from a stage file without `spriteno` carries `noSprite: true` in the `stage` library's element model. Since `stage` v0.21.2 (backlog item stage#029), a save writes `spriteno` for such an element only when `noSprite` is cleared or the sprite is not 0,0 (stage `serializer.go` `hasSprite`). The editor sets only `sprite` when a sprite is chosen (`src/editor/bg-element-batch-edit.ts:48`, found by the stage#029 review, 2026-12-15) and never `noSprite`, so choosing sprite 0,0 for such an element is lost on save.

🔒 MUST: MUGEN 1.0/1.1 and Ikemen GO compatibility; Ikemen GO is the reference.

## Acceptance Criteria
- [x] Choosing any sprite, 0,0 included, for an element read without `spriteno` clears `noSprite`, and the saved file has that `spriteno`
- [x] An element whose sprite is not touched keeps `noSprite` as read, so its save stays as Ikemen GO read it

## Notes
Cross-repo: needs the `stage` WASM pin at a release that includes stage#029 (stage v0.21.2 or later); the pin is v0.16.0 today (`.github/workflows/deploy-pages.yml`).

## Result
Choosing a sprite clears `noSprite`, one layer or several at once, undo included; tested on the real module.
