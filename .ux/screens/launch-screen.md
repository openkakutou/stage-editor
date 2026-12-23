---
slug: launch-screen
title: Launch screen
status: implemented
source: [src/main.ts, src/input/stage-file-input-view.ts, src/wizard/new-stage-wizard.ts]
---

# Launch screen

## Purpose
Say what the app does and give the two ways in: open a stage folder, or start a new stage.

## Layout
Heading, one sentence, the folder input (the kit's `wuik-file-drop-zone` with `directory`: a click, Enter or Space opens the folder chooser, a dropped folder is walked by the kit; it shows its button at 390 wide in both languages), "Or start from scratch", the wizard. With a stage open (after "Open another stage…") a "Back to the stage" button shows. Undo, Redo, Save are hidden here.

## Interactions
Choosing a folder or a wizard button builds the workspace.
