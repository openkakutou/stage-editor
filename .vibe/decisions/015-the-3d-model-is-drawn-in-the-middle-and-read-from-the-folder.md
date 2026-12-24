---
date: 2026-12-24
status: accepted
---
# The 3D model is drawn in the middle of the editor, read from the opened folder, and its edits are undoable

**Context.** A 3D stage showed a message and a button in the middle (decision 013); its model was in the 3D tab, only after the user picked the `.glb` again (decision 004, point 2: the folder's file list did not reach the editor). Model edits were not on the undo history. A dialog opened with the focus on its Close button. Checked on `cvs2london` and `cvs2aomori` (copies of `ikemen-quick-versus/stages`): each names `model = <name>.glb` next to the `.def`, no `environment`.

**Decision.**
- `src/editor/model-session.ts` owns the model and lighting bytes and the one live preview (a WebGL renderer). `app` makes one per opened stage and disposes the previous one first. `stage-preview.ts` puts the session's element behind its canvas, in a box of the canvas's shape; the 3D tab keeps the fields. The 2D layers of a 3D stage are painted over the model without a backdrop, placed from the origin at zoom 1 as the viewer places them (its `background-preview.ts`); the camera of the model is the free orbit of `<wuik-viewport-3d>` as before, not the game's, so the two are not guaranteed to line up as the game would show them (not compared with Ikemen GO here).
- The folder's `.glb` and `.hdr` are read by basename with the rule of the sprite sheet (`resolveFileByBasename`). A missing, ambiguous or unreadable one is not an error: the stage opens, the middle says the file was not in the folder and the button opens the 3D tab, where picking it works as before.
- A renderer is freed with `dispose` and `forceContextLoss`, also one that finished being made after its preview was replaced. Measured in headless Chromium (`tests/visual/model-stage.visual.spec.ts`): ten 3D stages opened in a row leave one renderer holding a context. The kit's `<wuik-viewport-3d>` also asks a throwaway canvas for a context each time one is created (`detectWebglSupport`, web-ui-kit `src/canvas3d/orbit-camera.ts`) and does not release it; the browser frees those when it collects the canvases. This app cannot change that.
- Every commit of the 3D tab is one `Command` on the shared history: a field (with the field's coalescing), the assignment or removal of a file (name, bytes and drawn model restored). A step is applied before it is pushed and again by the history's `do()`; both are no-ops for a state in effect. An undo that reaches a field the screen has since rebuilt builds the screen again.
- Every selected element is outlined (`canvas-draw.ts`, see 013).
- A question opens with the focus on its cancel button, the choice that loses nothing (open another stage, save that loses content, wizard over unsaved changes: in the three, cancel keeps what the user has).

**Rejected.**
- Keeping the preview in the 3D tab and a second renderer in the middle: two contexts per stage, two copies of the assets.
- Making the files required to open a 3D stage: a stage whose model is elsewhere would no longer open.
- Patching the kit's probe from this app: the probe is the kit's, outside this change.

**Known limits.** Animation does not play and the camera of the editor's drawing cannot be dragged (the model can be orbited). The 2D layers over the model are not compared with a game frame.

**Update, backlog item 020 (decision 018).** The 2D layers of a 3D stage are placed by the camera of the preview (the viewer's, moved by drag, arrows and the fighters' distance) and the model is drawn by the viewer's renderer in the frame of a match; the free orbit camera is one click away. The paragraph on the camera of the editor's drawing and its "Known limits" no longer hold.
