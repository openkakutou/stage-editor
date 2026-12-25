# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.26.0] - 2026-12-25

### Changed

- The four Capcom vs SNK 2 stages are drawn clean, not smeared as Ikemen GO draws them since January 2025: a texture transform that is a quarter turn with the T axis mirrored and no offset is left out, every other transform applies as before. A deliberate exception to Ikemen GO, as in the game (its decision 204; decision 021 here).

## [0.25.0] - 2026-12-25

### Added

- The fields of a stage the library now reads (stage v0.41.0) can be seen and edited. In the Identity section of the Stage tab: the name the stage select screen shows (`displayname`), the MUGEN version (`mugenversion`) and the Ikemen GO version (`ikemenversion`), each with a help text that says what it does in the game (the versions decide whether the game moves the layers to whole pixels). A "Background" section holds the colour behind the layers (`bgclearcolor`) and a debug colour switch (`debugbg`, magenta in the game).
- A layer's "Follows the layer before it" box (`positionlink`, in Position) and its window (`maskwindow`, in Drawing: a box and two corners, x counted from the middle of the screen), each edit one undo step, with help and French labels.
- The stage preview paints the colour behind the layers when the stage writes one (not black) or `debugbg` (magenta); a stage that writes none keeps the page's own surface. `positionlink` and `maskwindow` show in the preview as the library places the layers: a linked layer was drawn at its own start before.

### Changed

- stage v0.41.0 and `@openkakutou/web-ui-kit` ^0.29.5. The library refuses no text any more, as Ikemen GO skips what it cannot read: a `.def` whose header does not close is read as a stage with no sprite sheet (it was a read error), and tests and docs say so.
- The desktop app asks the library whether a `.def` is a stage (`stage.HasBGDef`) instead of its own pattern, which took a `[BGdef]` followed by a comment for a character's file. The desktop module goes from `stage` v0.13.0 to v0.41.0.

## [0.24.0] - 2026-12-24

### Added

- A model given to a stage is sized as the authors of the collection sized theirs. In the 30 stages with a model of ikemen-quick-versus (read, not run), a fighter 100 of 240 tall stands 0.022 of the width of the model's largest flat area, in the model's units (median); the rule gives London 0.0157 where its author chose 0.0141, and is within a factor 2 of the author's scale for 16 of the 30, within 3 for 21 (the worst is 81). The floor is the level with the most flat area; the model's origin stays at the fighters' feet, which is where the floor lies, within 5% of the model's height, for 25 of the 30. A model with no flat area keeps the old fit to the camera's travel.
- A "Size" slider in the model's fields (10 steps double or halve the three scales together, one undo step once let go), for a model whose size the rule got wrong.

### Changed

- The tests of the moves of a layer by the keys make a stage from nothing instead of opening one from a folder (about 1.3 s instead of 3.5 s each under load).

## [0.23.0] - 2026-12-24

### Fixed

- A stage given a model was black in Ikemen GO (found by making one with a floor, a music and a model, and running it): the file held `[Scaling]` with `depthtoscreen`, `topscale` and `botscale` at 0 where the game's own defaults are 1, and no `[Model]` section, without which the game does not work the ground line out from the model. A new stage now carries the game's scaling defaults (and writes no `[Scaling]`), and a model given to a stage is placed from its own bounds: the `[Model]` offset and scale are written, so that the model is as wide as the camera sees with its whole travel, centred across, its origin plane at the fighters' feet (0.9 down the picture). A test compares every key a new stage writes with the game's defaults (`src/wizard/new-stage-ikemen-defaults.test.ts`).
- stage v0.39.0.

### Added

- The stage's music: "Choose a music file…" takes one from the disk (undoable), the app keeps its bytes and plays it ("Play", "Stop"), and the folder save writes it where the .def names it. A stage opened from its folder finds its music there too, by file name as the model is found.

### Fixed

- The folder save wrote the sprite sheet a new stage was given from the disk and the model chosen in the model editor as nothing: it read the bytes the stage was opened with. It now writes what the stage holds when saved.

## [0.22.0] - 2026-12-24

### Fixed

- Moving a layer (a drag, an arrow key, an undo) no longer builds the layer's fields again, and the fields of the closed Motion and Drawing sections are built when they are first opened: about half of the kit inputs of the form, each costing a shadow tree, are no longer made at every edit.
- A stage made from the wizard showed black in Ikemen GO (found by running one in the real program): it wrote no `p1facing`/`p2facing` (Ikemen GO reads a missing one as 0 and does not draw the fighter), and `xscale`/`yscale` of 0 (drawn at no size). A new stage now writes facings 1 and -1, scales 1, and `mugenversion = 1.1` (a file with no version makes the game floor the camera, which the preview did not).
- After a save the status says the sprite file, the music and the model go in the same folder as the .def.

### Added

- A layer is seen as soon as its sprite is chosen: when a normal, parallax or anim layer gets its sprite (the first frame's, for an anim layer) and its start was never touched, the start is computed from the sprite's axis and size, centred across with its lower edge at the bottom of the view; a line says "Placed at x, y: drag it.", and it is one undo step with the sprite's choice. A start typed or dragged is never moved. Before, a new layer started at 0, 0 where a sprite with its axis at the bottom is off the screen, in Ikemen GO as in the preview.
- Saving writes the .def, the sprite sheet and the model side by side into a folder chosen once, where the browser can (`showDirectoryPicker`); elsewhere it downloads the .def as before.
- A stage can be given its sprite sheet from the disk ("Choose a sprite sheet…" in the Stage tab's Identity): a new stage had none and no way to take one, so its elements could not pick a sprite. One undo step.
- The stage's music file is a field of the Stage tab (`[Music] bgmusic`; the library already read and wrote it).
- The movement of an element is edited in a Motion section: velocity per tick and a sine on each axis (radius, ticks, phase); the stage plays it (checked against the real module: a velocity of 2 moves the layer by 2 units a tick, a sine of radius 20 over 100 ticks is at its crest at tick 25).
- The frame's offset is one name with two boxes, the kit's `wuik-field-pair`.

### Fixed

- Found making a stage by hand in real Chromium: after an element was added or its type changed, its sprite was a plain list of numbers again and the Controllers list and the animation frame were lost (the editor built itself again without the options it was given).
- Changing an element's Action number left the animation section and the strip on the old number: "Create animation" made the animation of the old one.
- A new stage was saved with `xscale = 0` and `yscale = 0` in `[StageInfo]` (a scale of 0; Ikemen GO reads 1 when the key is absent): it now has 1.
- The empty height under a folded section of the Stage tab.

## [0.21.0] - 2026-12-24

### Changed

- The other forms use the kit's fields too: type, layer, name and the batch sprite choice of the Element panel, the Stage tab (name, author, camera, zoom, boundaries), the 3D model fields and the BG controller form (type, time and parameters with the kit's own error and hint, position link and the ids a controller acts on as checkboxes). The X and Y of a pair are on one row. The Stage tab is folded in sections like the Element panel: identity, camera and zoom open, boundaries, shadow and reflection closed.
- The message after a removed element's id stays in BG controllers now names the consequence: a BG element added later with that id is controlled by them again (what Ikemen GO does with a `ctrlID` that names nothing was read in its source: no error, no target; see decision 014).

### Fixed

- Delete, Undo and Redo no longer act on the document while the focus is in a number or text box of the kit (the page sees the keydown as coming from the field's host, which the guard did not know).
- A 3D model assigned to a blank stage is drawn: the stage takes Ikemen GO's model defaults (scale 1, field of view 40, near 0.1, far 10000) when it has none of its own, undone with the assignment. It was scaled to nothing, so the baseline of "a model at its default placement" was a blank picture.
- The unit test that opened ten stages in a row opens three (each opening builds the app again, about a second in jsdom with the kit's fields); the ten are opened in a real browser by the visual test.

## [0.20.0] - 2026-12-24

### Changed

- The number boxes and selects of the frame's fields, the Element panel (position, ID, batch offsets), the Stage tab and the 3D model fields are the kit's: compact number boxes named by their label, selects and checkboxes, with the kit's own error and hint. web-ui-kit 0.28.
- The Element panel is a title and its summary on one line, then folded sections (General, Animation, Position, Drawing), so that the animation's fields and the position are in sight at 1440 x 900 without scrolling; a section keeps the state the user gave it. The strip's keys are in a help hint, not a cut line.
- The rows of controllers are cut with an ellipsis and a tooltip where they do not fit (the kit's `truncate`), the empty message of the stage is the kit's empty state, and the focus is given to a row or a field with the kit's `focus()`.
- A sprite number of exactly -1 shows nothing, any other negative one is read as the 16-bit number it wraps to, as Ikemen GO does (`stage` v0.35.1).

### Fixed

- The two 3D visual tests that failed when the machine was busy: the one that opened ten stages now opens them with a model of one triangle (what it counts is the contexts, not the picture), and the one that did the match camera and the free camera in a single test is two.

### Added

- The accessibility tree of the first screen, the layers with an animation, the folded strip, each tab, the sprite picker and the question about unsaved changes is kept as a test (`tests/visual/aria-tree.spec.ts`).

## [0.19.0] - 2026-12-24

### Added

- The frames of an "anim" element's animation are a strip under the stage: one cell per frame with its picture and time, the loop's start and the frame the stage shows marked; click or arrows choose, Alt+arrows or a drag reorder, Delete removes, "+" adds after, and the strip scrolls and folds. The chosen frame's fields are on the right (sprite among thumbnails, time, offset, flips, transparency as a choice with its strengths), with the frame the loop starts at, a new animation, the other elements that play the same action named, and a missing action said with a button that creates it. Choosing a frame puts the stage on it; Alt+drag on the stage moves the frame's offset. A saved edit changes its own frame lines only (needs `stage` v0.35.0).
- The sprite of any element is chosen among thumbnails, with a search by group and image, instead of a list of numbers.

### Fixed

- While an element is dragged on the stage, the fields on the right follow it.

## [0.18.0] - 2026-12-24

### Changed

- The version in the toolbar has a fixed width in the visual tests' screenshots, so that a release no longer moves what is beside it.
- The app uses `@openkakutou/web-ui-kit` 0.27: empty-state messages, tabs chosen from code, the slider's own value text, the strip's arrows.

### Added

- A 3D stage opens in the frame of a match, as in `stage-viewer-web`: the camera moves by drag and arrow keys inside the stage's bounds, the zoom follows the fighters' distance (a slider, for a stage that zooms), the overview is fixed, and the 2D layers are placed by the same camera. The same for 2D stages. The model is drawn the way Ikemen GO draws it (its textures, its animation, played with the stage's Play, Step and Reset). A "Free camera" button gives the orbit camera back, "Match camera" returns.
- The Stage tab edits the camera's `zoomin`, `zoomout` and `tension`; an edit of them or of the bounds is seen at once in the frame, and a line with its name and value marks a bound on the stage while its field has the focus.
- The controls under the stage are one row at 1440 px (two at 1024 px): Play, Step and Reset are icon buttons with names, then the tick, the view, the distance slider ("Close", "Far", pixels between) and the free camera.
- The 3D model is a row of the layers list, as in the viewer: choose it to edit its fields on the right, hide it, show it alone. "Add 3D model" gives a stage with none its row. The 3D tab is gone, and the list says it is empty only when it has no element and no model.
- Drag a selected element on the stage to move it (its start, in whole units, the parallax, the zoom, the localcoord and the scale of the stage taken into account, so it stays under the pointer); Escape cancels, one undo step. The arrow keys (Shift for 10) of the focused stage move the selection.
- The deploy workflow runs the visual tests in the pinned Playwright container, as the other apps do, and publishes only when they pass.

## [0.17.0] - 2026-12-24

### Changed

- The form of the selected BG controller or group is in the right column, where an element's fields are; the left column keeps the list at full height, and the stage stays in sight at 1024 px (three columns down to 901 px).
- A controller row says what it does, to what and when ("Hide Fire ×12 and 3 more · at tick 4"), in English and French; a group says its name, its loop and its count; many groups start folded and a filter by element or type finds a controller. The elements an id holds are short, the whole list is its title.
- Every section is reachable without a sideways scroll at 1440 px, French included (a wider left column).
- The 3D camera, perspective scaling and player depth are offered only for a stage with a model, with one line on how to get them; the library cannot save them on any other.
- web-ui-kit 0.26.0: the lists' keyboard navigation, the theme, the focus of a question and the type declarations come from the kit; the app's copies are removed.
- The "Position link" box and its label are on one line.

## [0.16.0] - 2026-12-24

### Added

- A "Controllers" tab beside the layers: the BG controller groups and their controllers as one list (arrows, one Tab stop) with Add, Duplicate, Remove and Move; the keys of each type Ikemen GO reads as typed fields with their errors beside them; the elements a controller acts on chosen by name and outlined on the stage. An element's fields have an ID, and list the controllers that act on it. Every edit is one undo step and changes its own lines of the file.
- The stage preview plays: Play, Pause, Step, Reset and the tick, drawn by the stage library's controllers. An edit is seen moving; playing never marks the stage unsaved.

### Fixed

- Editing a 3D key the file does not write (near, far, field of view, Y shift, the model's offset or scale) was refused at Save; the editor now sets the library's presence flag with the value, and undo clears it.

## [0.15.0] - 2026-12-24

### Added

- A 3D stage's model is drawn in the middle of the editor, in place of the message and the button, with the 2D layers over it. A change of its placement, scale, camera or lighting shows there at once; the 3D tab keeps the fields. The model and lighting files are read from the opened folder; when the folder lacks the model, the middle says so and the button opens the 3D tab to pick it. One renderer at a time: it is freed, its WebGL context too, when another stage opens.
- Model edits (placement, scale, lighting strength, camera, scaling, players' depth, and assigning or removing the model or lighting file) can be undone and redone, one step each, with the other edits.
- Every selected element is outlined on the stage, not one.

### Changed

- A question (discard changes, save that loses content) opens with the focus on the choice that keeps the work, not on Close.
- The visual tests fail from 0.02% of different pixels instead of 2%; three workspace baselines that had gone stale without failing are regenerated.

## [0.14.0] - 2026-12-23

### Added

- The stage is shown large in the middle of the editor, framed as a match frames it (the drawing of the stage viewer v0.15.0, copied), and drawn again at once after every edit, undo and redo. A click on the stage selects the element under it, outlined where it is drawn.
- One list of the layers and elements, beside the stage: click, Ctrl or Cmd click and Shift click select (the arrow keys too, one tab stop), with Add, Remove, Hide and Show alone. The fields of the selected element, or the batch fields when several are selected, are on the other side of the stage.
- A first screen (open a stage folder, or start a new one) and a toolbar that always shows the file name and whether there are unsaved changes, with Undo, Redo, Save as the main action, "Open another stage…" (it asks before dropping unsaved changes) and a theme switch. The theme follows the system on a first visit and is remembered.
- Save asks, in a dialog, before it writes a file that loses content (comments, sections, keys), and stays silent when nothing is lost. When the stage library refuses to write a value, Save says so in plain words with the library's message, which names the field.
- Removing an element tells how many BG controller entries still name its id (they are left as they are).
- A 3D stage with no 2D layer says so in the middle of the editor, with a button that opens the 3D section.
- The shadow (colour, intensity, height, and the heights where it starts and ends to fade) and the reflection (colour, intensity, height) of a stage can be edited, in English and French. A new stage carries Ikemen GO's defaults. The app now uses the stage library v0.32.0.

### Changed

- The stage library v0.34.0: an edit changes its own lines only, so a saved stage keeps its comments, sections and keys (checked on the 58 stages of the collection).
- The folder input is the kit's drop zone, questions are asked in the kit's dialog instead of the browser's, and "Save / Export" is now "Save".
- web-ui-kit 0.24.0. The page is no longer one long scroll: layers, stage settings, 3D settings and shortcuts are tabs beside the stage, and one column under 1100 px with no sideways scroll at 390 px.
- Moved to the redesigned shared look (web-ui-kit 0.17, "Studio": dark by default, new colour tokens, 14 px text and 34 px controls).

### Fixed

- The version shown beside the name is the real one (it always said v0.1.0).
- An element added in the editor, and a stage from the new stage wizard, can be saved with the stage library v0.34, which refuses text that would not read back as the element says; switching an element to "anim" and back keeps its sprite as it was.
- A stage with no BG element (a 3D stage) no longer shows as having unsaved changes just after it is opened.
- A stage with no element drawn (for example a new Simple Room whose elements have no sprite yet) says so instead of showing an empty box.
- A `;` inside a quoted value (an author name) is no longer counted as a comment when listing what a save would lose.
- A layer added in the editor, or by the new stage wizard, now shows in the game: it used to be saved with a drawing scale of 0 and drawn with no size, and a new stage now keeps the camera tension of 50 the game uses. The editor uses the `stage` module v0.28.1.
- A stage's sprite sheet is read by the current `sff` library, with one module less to download.
- An internal error of the `stage` module shows its message instead of stopping the action without one.
- A sprite chosen for a layer that had none in the stage file is now saved, sprite 0,0 included: it used to be dropped on save. A layer whose sprite is not touched is saved as it was read.

## [0.13.1] - 2026-10-07

### Fixed

- The Windows desktop app is attached to the release again. It was missing from 0.13.0 because one of its own checks failed on Windows; the app itself was not affected.

## [0.13.0] - 2026-10-07

### Added

- A native desktop app is now available for Windows, Mac (Apple silicon and Intel) and Linux, alongside the web editor. Open a stage's `.def` file, check its name, author, BG element count, camera bounds and music, rename it, and save. Saving without changes leaves the file untouched. Each release page offers a download for every system.

## [0.12.0] - 2026-09-13

### Added

- Automated screenshot comparison tests now cover the 3D model editor's live preview (a freshly-assigned model at its default placement, and after a placement field edit), guarding against a rendering regression going unnoticed. They run as their own step in the deployment pipeline, separate from the regular test suite.

### Fixed

- A freshly-assigned 3D model on a brand-new stage no longer previews as a blank canvas. Its placement fields (Scale) now default to a visible size until you set your own, the same way the 3D camera's fields already did.

## [0.11.0] - 2026-09-10

### Added

- The app is now available in English and French. A language switcher in the toolbar lets you change it live, without reloading the page, and your choice is remembered the next time you visit. The language is detected from your browser by default.

## [0.10.0] - 2026-09-08

### Added

- Save/Export, Undo, Redo, Add BG Element, and a new Delete Selection action all now have a default keyboard shortcut (Ctrl+S, Ctrl+Z, Ctrl+Y, Ctrl+Shift+A, and Delete respectively), shown as a tooltip on each button. A new "Keyboard Shortcuts" panel lets you rebind any of them to a key of your choice — a key already used by another action offers to swap the two instead of silently overwriting it — and your choices are remembered the next time you open the app. Undo, Redo, and Delete Selection defer to normal text-field editing while you're typing in a field.
- Selecting several BG elements and choosing "Delete N selected" removes all of them at once, in a single undoable step — Undo brings them all back together, exactly as they were.

## [0.9.0] - 2026-09-06

### Added

- Every edit in the characteristics editor and the BG element editor — including add/remove, and a batch position offset or sprite reassignment applied to several selected elements — can now be undone and redone. Undo and Redo toolbar buttons appear next to the app title, disabled whenever there's nothing to undo or redo. A batch edit undoes and redoes as a single step, not one per affected element. Undo/redo history starts fresh whenever a stage is loaded or a new one is created.

## [0.8.0] - 2026-09-03

### Added

- Users can now select several BG elements at once — click a checkbox, or Shift-click/Shift-Space a second one to select every element in between — and apply a shared position offset or sprite reassignment to all of them in a single action. Selected elements are clearly highlighted, and each batch action shows exactly which elements it will affect and stays disabled until it has a real value to apply.

## [0.7.0] - 2026-09-02

### Added

- A loaded stage's Ikemen GO 3D model settings can now be edited: assign or remove a 3D model file and its lighting file, edit the model's placement/scale and lighting strength, the 3D camera, perspective scaling, and each player's starting depth — with a live 3D preview that updates as the placement or camera fields are edited. The camera, scaling, and player-depth fields are always editable; the model's own placement fields appear once a model file is assigned. Assigning a model or lighting file whose data can't be rendered (an unsupported browser, or a file that fails to load) shows a clear message instead of a blank or broken preview.

## [0.6.0] - 2026-08-30

### Added

- You can now start a brand-new stage from scratch, or from a bundled starter template, instead of only loading an existing one. A new stage lands directly in the same editing screens as a loaded one, ready to edit and save. Starting a new stage while the current one has unsaved edits asks for confirmation first, so you never lose changes by accident.

## [0.5.0] - 2026-08-27

### Added

- The loaded stage can now be saved and downloaded as a `.def` file. Saving without making any changes downloads a file identical to the one you loaded; saving after an edit downloads the updated stage. A save that can't be completed shows a clear error instead of producing a broken or empty file.

## [0.4.0] - 2026-08-26

### Added

- After loading a stage, its name, author, camera bounds, and stage boundaries can now be edited directly, and its background elements/layers can be added, edited, and removed — choosing each element's type, position, layer, tiling, and sprite reference. Assigning a sprite reference that doesn't exist in the loaded sprite sheet is flagged clearly instead of being accepted silently.

## [0.3.0] - 2026-08-26

### Added

- Users can now load a stage by picking or dragging in the folder that contains its files — the app reads them, automatically finds the referenced background sprite sheet even in a subfolder or under a slightly different letter case, and clearly names which file is missing if it can't be found. The loaded stage is kept ready in memory for the editing screens that come in later updates.

### Fixed

- Fixed the automatic deployment of this app's live site, which had been failing since the previous release.

## [0.2.0] - 2026-08-25

### Added

- The app now uses the shared OpenKakutou design system for its layout and visual style, and can load and save a stage file (background, camera, and layer data) through the underlying stage library — the on-screen file loading, editing, and save screens themselves come in later updates.

[Unreleased]: https://github.com/openkakutou/stage-editor/compare/v0.26.0...HEAD
[0.26.0]: https://github.com/openkakutou/stage-editor/compare/v0.25.0...v0.26.0
[0.25.0]: https://github.com/openkakutou/stage-editor/compare/v0.24.0...v0.25.0
[0.24.0]: https://github.com/openkakutou/stage-editor/compare/v0.23.0...v0.24.0
[0.23.0]: https://github.com/openkakutou/stage-editor/compare/v0.22.0...v0.23.0
[0.22.0]: https://github.com/openkakutou/stage-editor/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/openkakutou/stage-editor/compare/v0.20.0...v0.21.0
[0.20.0]: https://github.com/openkakutou/stage-editor/compare/v0.19.0...v0.20.0
[0.19.0]: https://github.com/openkakutou/stage-editor/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/openkakutou/stage-editor/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/openkakutou/stage-editor/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/openkakutou/stage-editor/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/openkakutou/stage-editor/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/openkakutou/stage-editor/compare/v0.13.1...v0.14.0
[0.13.1]: https://github.com/openkakutou/stage-editor/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/openkakutou/stage-editor/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/openkakutou/stage-editor/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/openkakutou/stage-editor/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/openkakutou/stage-editor/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/openkakutou/stage-editor/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/openkakutou/stage-editor/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/openkakutou/stage-editor/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/openkakutou/stage-editor/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/openkakutou/stage-editor/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/openkakutou/stage-editor/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/openkakutou/stage-editor/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/openkakutou/stage-editor/releases/tag/v0.2.0
