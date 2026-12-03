# Folder feature handoff

Spec: [`../folder_feature.md`](../folder_feature.md). Keep this checkpoint concise.

## Status

- Phase 0 inventory: **done**.
- Phase 1 backend foundation/read API: **done**. Added migration 000014 integrity
  constraints, lazy root repair, Unicode NFKC case-folding, configured limits, and
  owner-scoped sorted/cursor-paginated contents plus path/metadata responses.
- Phase 2 browse UI: **done**. Added `/library` browsing with lazy tree navigation,
  breadcrumbs, paginated mixed contents, current-folder search, and persisted view/
  sort preferences. Legacy `/folders` routes remain available.
- Phase 3 mutations: **done**. Added inline create/rename editors with local
  validation, IME-safe submit, blur/keyboard handling, and move destination creation.
  The move dialog now has a lazy keyboard-navigable tree, full-path tooltips,
  Cmd/Ctrl+Shift+M for the focused item, and version-checked move undo via a
  10-second toast or Cmd/Ctrl+Z. Added the toast viewport so undo actions are visible.
  Create, single move, and batch move use persisted idempotency keys; mutations
  enforce 60/minute and batch moves 10/minute per user.
- Phase 4 Trash: implementation complete; database-backed verification is blocked.
  Folder trash now includes descendant media in one batch; restore handles name
  conflicts, unavailable parents, and configured limits. Added paginated batch
  metadata, size-aware permanent-delete confirmation, surfaced storage failures,
  and an hourly retrying purge worker. The library exposes Trash actions, counts,
  retention details, restore, and confirmation flows.
- Phase 5 Interactions: **done**. Added a per-user in-session undo stack (20 actions)
  for move, rename, empty-folder create, trash, and restore. Cmd/Ctrl+Z ignores
  editable fields; undo toasts persist while hovered/focused.
- Phase 6 Polish: fixed undo-toast timing so hover/focus pauses its remaining display
  time and extends the matching undo deadline by the same interval. Added focused timer
  and deadline tests.
- Spec Phase 4 Polish/accessibility: **in progress**. Sidebar tree semantics and
  keyboard navigation are tested. Main contents now expose listbox/options with
  roving focus, grid/list Arrow/Home/End/Page navigation, Enter/F2 behavior, focus
  recovery after item removal/edit, and polite focus announcements. Focused tests
  cover navigation and option semantics. Added desktop click/modifier/range selection,
  capped Select All, selection-aware move/trash/cut/paste actions, mobile Select mode,
  500 ms touch context menus, item/background/root context menus, and Shift+F10 /
  Context Menu key support. Focused tests cover selection limits, touch long-press,
  menus, and the mobile toggle. Remaining: selection-aware Delete/Backspace and
  keyboard Cut/Paste, then virtualization/caching/prefetching.

## Risks and verification

- `cd frontend && yarn verify` passes (build, lint, formatting, 11 suites/45 tests).
- `cd backend && go test ./...` passes.
- `yarn test-server` remains blocked before Docker/tests: Yarn fails parsing the
  `${DB_URL/@postgres:/@127.0.0.1:}` interpolation.
- Focused Trash integration assertions remain unverified; the prior run could not
  authenticate to local PostgreSQL as `postgres`.
- Undo rename/move checks server versions; undoing folder creation first verifies
  that the folder is still empty. Undo failures are surfaced to the user.
- The read API omits media size metadata; size sorting is disabled and list sizes
  show unavailable.
- Historical risk remains: migration 000012 creates unused `folders_v2`, and its
  down migration can drop canonical data. Do not edit that applied migration.
- Repository-wide `gofmt -l .` still reports two untouched pre-existing files:
  `backend/internal/config/tests/config_test.go` and `backend/internal/videos/model.go`.

## Delivery phases

Historical implementation phases: Browse UI, mutations, Trash, interactions, and
undo-toast polish are implemented; Trash integration verification is pending.
Spec Phase 4 (Polish/accessibility) is still in progress as noted above.

Next action: implement selection-aware Delete/Backspace and keyboard Cut/Paste, then
continue Phase 4 virtualization/caching/prefetching; the server-command interpolation
blocker remains separate.

## Agent method

Read this file first; then only the next phase's relevant spec sections and
`AGENTS.md`. Preserve unrelated work, add focused tests, run both required verify
commands, then record verified outcomes, blockers, and one next action.

## Paste-ready continuation prompt

```text
Continue Storit's folder feature from docs/FOLDER_FEATURE_HANDOFF.md. Implement the
next Phase 4 accessibility slice only; read the relevant spec sections and applicable
AGENTS.md. Add focused tests, preserve unrelated work, run both required verification
commands, and update this handoff with concise verified progress, blockers, and next action.
```
