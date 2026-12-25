---
status: done
---
# The fields of stage v0.41.0

## Description
The library reads a stage once, as Ikemen GO does (stage v0.38 to v0.41): the name on the stage select, the two versions, the colour behind the layers, the debug colour, a layer's link to the layer before it and its window. The editor showed none of them, drew a linked layer at its own start, and the desktop app read the `.def` a second time to tell a stage from another file.

## Acceptance Criteria
- [x] The pins are stage v0.41.0 and `@openkakutou/web-ui-kit` ^0.29.5 wherever they are written, the WASM is downloaded, `desktop/go.mod` is tidy with `GOPROXY=direct`
- [x] What the library no longer refuses is said by the tests (`[BGDef` loads as a stage with no sprite sheet), and what else the new version broke is corrected
- [x] The desktop's own reader of `[bgdef]` is gone: `stage.HasBGDef` replaces it
- [x] `displayname`, `mugenversion`, `ikemenversion` are edited in Identity, `bgclearcolor` and `debugbg` in a Background section, `positionlink` and `maskwindow` in the layer's Position and Drawing sections, with English and French labels and help in plain words, one undo step per change, a test each
- [x] The preview applies `positionlink` and `maskwindow` (the library places them), and the colour behind the layers, a test each against the real module
- [x] The visual suite passes in the pinned container, and the captures of the new fields (1440 and 390, light and dark, French) were looked at

## Result
Not released. Decision taken here: a black colour behind the layers (what the module gives for both "written as black" and "not written") keeps the page's own surface, so the empty places of a stage read against the page; a colour other than black, or `debugbg`, is painted. All 676 distinct stages of the library's two collections write black or none, 116 write `debugbg = 1`.

The shadow and reflection panel baselines were made again: with the kit at 0.29.5 the label "Shadow Fade Start Height" renders a few pixels differently (360 pixels, one pixel taller in French), and the Stage tab aria snapshot holds the new fields.

## Result (2026-12-25)
v0.25.0, with stage v0.41.0 and web-ui-kit 0.29.5. The page keeps its grey surface behind the layers when the clear colour is black, where the game shows black. Not compared with the running game.
