---
status: done
---
# Room for the controllers' form

## Description
Seen on the captures of item 014 (EXShadowPokemonGym, 50 groups): the form of a controller is squeezed under the list in the left column while the right column says "Select an element"; the rows read "visible, time 4" with nothing on what they act on; the names of the elements an id holds fill eight lines; the strip of sections does not fit its column in French. At 1024 px the stage is out of sight when the form is used. The 3D fields are shown on a stage without a model, where the library refuses to save them.

## Acceptance Criteria
- [x] The selected controller's fields are in the right column, as an element's are, the stage in sight at 1440 and 1024 px
- [x] A row says what it does and on what ("Hide Fire, from tick 4"), in both languages
- [x] Every section is reachable without a sideways scroll at 1440 px, in French too
- [x] The 3D fields are offered only where they can be saved, or say why not
- [x] The kit's own components replace the app's copies (web-ui-kit 0.25)

## Result (2026-12-24)
v0.17.0, decisions 016 and 017: the form is in the right column with the stage in sight at 1440 and 1024 px, rows say what they do and on what, 50 groups fold and are filtered, every section is reachable at 1440 px in both languages (at 1024 the strip still scrolls), 3D fields only with a model, web-ui-kit 0.26 in place of the copies. A played frame of EXShadowPokemonGym was compared with Ikemen GO: the editor's picture is the real one, one tick early on the ticks where a controller fires (stage decision 018).
