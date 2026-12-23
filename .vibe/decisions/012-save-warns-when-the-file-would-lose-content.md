---
date: 2026-12-23
status: accepted
---
# Save asks before it writes a file that has lost content

**Context.** Checked on the 58 `.def` files of `ikemen-quick-versus/stages` with the app's own bridge and the pinned `stage` module (v0.33.0): saving with no change is byte-identical to the original for all 58; saving after one change (a camera bound; an element's position or sprite on the stages that have one) rewrites the whole file. Training.def goes from 180 lines to 143, with its comments, `displayname`, `versiondate`, `mugenversion` and the key order gone; Dengeki_Subway_TWS.def loses 116 comment lines and `[Reflection]`; cvs2london.def loses `[Begin Action 9000]`, `[Music]`, `[Reflection]` and 31 comment lines (its `[BGCtrlDef 1]` and `[BGCtrl 1]` stay). This is `stage`'s `SerializeDef` (decision 002), which patches in place only `[Shadow]` and `[Reflection]`. The file name is kept (the download uses the name of the file read).

**Decision.** `src/editor/save-loss.ts` compares the original bytes with the bytes about to be downloaded and lists what the second lacks: comments (a `;` inside double quotes is part of a value), section names, and keys of a section both have. When the list is not empty, Save asks, naming it, and downloads nothing and keeps the "unsaved" mark if the user declines. It stays when `stage` learns to patch in place: it then simply never fires.

**Rejected.**
- Patching lines in this app on top of `stage`'s output: duplicates what the library owns (decision 002).
- Blocking the save: the user may want the rewritten file; the loss is theirs to accept.
- A diff view: more screen for the same answer; counts and section names tell what to check.

**Known limits.** Keys are compared by section and name, not value; two sections of the same name count as one.

**Update, stage library v0.34.0.** The library now changes the lines of an edit only (its decision 019) and `SerializeDef` returns an error naming the field when the text would not read back as asked. Rerun on the 58 stages with the new pin (`fid3.mjs`, one change of each kind: a camera bound, the first element's position, a static element's sprite): an unchanged save is still byte-identical for all 58, and every one-change save differs from the original in at most 2 lines (the old and the new line). The guard stays and is silent when nothing is lost (the dialog opens only when `findLostContent` lists something). The library's error is shown next to Save in plain words: "The file was not saved. The stage library says: ...", with its own message after it, untranslated, as it names the field.

