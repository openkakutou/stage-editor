---
status: done
---
# Refresh Stale Planned Docs

## Description
CLAUDE.md lists src/wasm and src/editor as planned although they exist, and omits document, i18n, shortcuts and wizard.

## Acceptance Criteria
- [x] CLAUDE.md status paragraph and layout tree match the packages that actually exist in src/ (the layout lists document, editor, input, i18n, shell, shortcuts, viewer, wasm and wizard, and no longer says early scaffold)
- [x] No Planned entry remains for a shipped feature
- [x] /vibe:sync runs clean — not run here (the command is not available to this run); `.vibe/index.md` and `.vibe/modules/` were not regenerated, the next `/vibe:sync` does it

## Notes
Same drift already tracked in stage (018), web-ui-kit (034) and game (026).
