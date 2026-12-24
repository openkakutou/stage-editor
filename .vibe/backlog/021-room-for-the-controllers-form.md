---
status: in_progress
---
# Room for the controllers' form

## Description
Seen on the captures of item 014 (EXShadowPokemonGym, 50 groups): the form of a controller is squeezed under the list in the left column while the right column says "Select an element"; the rows read "visible, time 4" with nothing on what they act on; the names of the elements an id holds fill eight lines; the strip of sections does not fit its column in French. At 1024 px the stage is out of sight when the form is used. The 3D fields are shown on a stage without a model, where the library refuses to save them.

## Acceptance Criteria
- [ ] The selected controller's fields are in the right column, as an element's are, the stage in sight at 1440 and 1024 px
- [ ] A row says what it does and on what ("Hide Fire, from tick 4"), in both languages
- [ ] Every section is reachable without a sideways scroll at 1440 px, in French too
- [ ] The 3D fields are offered only where they can be saved, or say why not
- [ ] The kit's own components replace the app's copies (web-ui-kit 0.25)
