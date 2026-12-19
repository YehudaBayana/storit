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
- Phase 4 Trash: verified. Permanent-delete confirmations show affected item counts;
  restoring an item whose original parent is trashed falls back to My Library.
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
- Spec Phase 4 Polish/accessibility: **done**. Sidebar tree semantics and
  keyboard navigation are tested. Main contents now expose listbox/options with
  roving focus, grid/list Arrow/Home/End/Page navigation, Enter/F2 behavior, focus
  recovery after item removal/edit, and polite focus announcements. Focused tests
  cover navigation and option semantics. Added desktop click/modifier/range selection,
  capped Select All, selection-aware move/trash/cut/paste actions, mobile Select mode,
  500 ms touch context menus, item/background/root context menus, and Shift+F10 /
  Context Menu key support. Selection-aware Delete/Backspace and keyboard Cut/Paste
  now act on the selected set; focused shortcut tests cover both platforms, editing
  fields, and empty-selection behavior.
  Added 200-item pages, user-scoped 30-second contents caching with mutation
  invalidation, 150 ms sidebar child prefetch, 400 px infinite loading, lazy
  thumbnails, and focus-aware grid/list virtualization above 100 items.
- Media size metadata & size sort: **done**. Added `size_bytes` to `LibraryItem`
  in contents and search read queries (omitted for folders, preserved for media
  including `0`), added `sort=size` with stable cursor pagination, enabled
  `Size (largest)` / `Size (smallest)` in toolbar and context-menu sort options,
  and formatted right-aligned media sizes in list view (`-` for folders).
- Folder child counts & media duration/thumbnail fallback: **done**. Added
  `child_count`, `duration_ms`, and `has_thumbnail` to `LibraryItem` in contents
  and search SQL queries (scoping counts to immediate non-trashed children),
  added a `media_type` card registry (`LibraryMediaPreview`) with bottom-right
  duration badges and missing/errored thumbnail placeholders, and displayed
  immediate folder counts (`Empty`, `1 item`, `N items`) in grid cards and list
  Type cells.
- Global/server-side search (`scope=all` & paginated `scope=current`): **done**.
  Updated `GET /api/library/search` to return cursor-paginated `ContentsPage`
  envelopes, validate `scope=current|all` and `folderId`, exclude root and trashed
  items, match names literally (including NFKC folder normalization), and populate
  ancestor `path` breadcrumbs via recursive CTE. Added `searchLibraryItems` /
  `useLibrarySearch` (with `AbortSignal` cancellation), `useLibrarySearchState`
  (200 ms debounce, 2-char minimum for `scope=all`, server search on paginated
  folders), toolbar `"Search all folders"` toggle and clear action, empty-state
  recovery actions, item path/type rendering in grid and list cards, and
  cross-folder batch-move undo.
- Desktop drag-and-drop: wired `LibrarySidebar` drop targets (folder tree nodes
  and Trash), drag hover highlighting, and 650 ms hover auto-expand; memoized
  `loadChildren` and `toggleExpanded` in `LibrarySidebar` to clear the
  `react-hooks/exhaustive-deps` warning; aligned `LibraryDragAndDrop.test.tsx`
  with `validateLibraryDrop` (Trash accepts non-empty payloads).
- Details panel (`LibraryItemDetailsDrawer`): **done** (wired in `LibraryView.tsx`
  and verified via `cd frontend && yarn verify`).

## Risks and verification

- `cd frontend && yarn verify` passes lint (0 errors, 0 warnings), format check,
  typecheck, Jest (19 suites / 79 tests), and `next build`.
- `yarn test-server` failed in two pre-existing CORS origin assertions
  (`backend/cmd/server/main_test.go` and `backend/internal/middleware/tests/cors_test.go`,
  returning `https://learnsoundstream.vercel.app`); all `folders` and `videos`
  packages passed.
- Remaining unimplemented spec details: marquee selection (P1).
- Undo rename/move checks server versions; undoing folder creation first verifies
  that the folder is still empty. Undo failures are surfaced to the user.
- Historical risk remains: migration 000012 creates unused `folders_v2`, and its
  down migration can drop canonical data. Do not edit that applied migration.
- Repository-wide `gofmt -l .` still reports two untouched pre-existing files:
  `backend/internal/config/tests/config_test.go` and `backend/internal/videos/model.go`.

## Delivery phases

Historical implementation phases: Browse UI, mutations, Trash, interactions, and
undo-toast polish are implemented and Trash integration verification has passed.
Spec Phase 4 (Polish/accessibility and performance), media size metadata/sort,
folder child counts / media duration & thumbnail fallback, global/server-side
search, and the details drawer wiring are complete; marquee selection remains.

Next action: implement P1 marquee selection in `LibraryView` / `LibraryItemCollection`
with focused tests, then re-run `cd frontend && yarn verify`.

## Agent method

Read this file first; then only the next phase's relevant spec sections and
`AGENTS.md`. Preserve unrelated work, add focused tests, run both required verify
commands, then record verified outcomes, blockers, and one next action.

## Paste-ready continuation prompt
