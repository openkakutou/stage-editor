---
date: 2026-12-23
status: accepted
---
# A removed element's id stays in the BG controllers that name it, and the user is told

**Context.** A BG element can carry an `id`; `[BGCtrlDef]` groups and `[BGCtrl]` controllers name the elements they act on in `ctrlID` lists. Removing an element (the layer list's Remove, the Delete shortcut, a batch delete) leaves those ids where they are. Editing the lists would write lines the user did not touch (the library, from v0.34, changes only the lines of what was edited), and other elements may share an id on purpose.

**Decision.** Leave the lists as they are and tell the user, next to the deletion message: "N BG controller entries still name the removed id X; they now name no element, and a BG element added later with this id is controlled by them again." (the last clause added once Ikemen GO's reading was known, below) `controllersNamingElements` (src/editor/bgctrl-references.ts) counts the groups and controllers whose list names a removed element's id; an element with no id (0 or absent) is never counted. Undo restores the element, so the references name it again; the message goes away with it.

**Rejected.**
- Removing the id from the lists: rewrites lines the user did not edit and cannot be told apart from an id shared on purpose.
- Refusing to remove an element that is named: blocks a normal edit for a state the game is not known to mind (what Ikemen GO does with a `ctrlID` that names nothing is now read, see below).
- Asking before removing: the removal is undoable (decision 007), a question per delete is more than the case needs.

**Known limit.** Only the groups and controllers the library reads are counted (`bgCtrlDefs`); a controller section it does not model is not seen.

**What Ikemen GO does with a `ctrlID` that names nothing (read in its source, `src/stage.go:1680-1735` and `getBg` at 1776, not run).** The list is read id by id and `getBg(id)` returns the layers with that id, none when there is none: no error and no warning. A controller with its own `ctrlID` replaces its group's targets (`bgc.bg = nil` first), so a list that names nothing leaves the controller with no layer to act on; it does **not** fall back to the group's list nor to every layer (only a list that is exactly `-1` means every layer). A group whose list names nothing gives that empty list to the controllers that have none of their own. So "they now name no element" is what the game does, silently. What can surprise a creator: an element added later with the same id is acted on again by those controllers.
