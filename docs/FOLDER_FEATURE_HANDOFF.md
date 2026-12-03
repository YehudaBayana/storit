# Folder feature handoff

Spec: [`../folder_feature.md`](../folder_feature.md). Keep this checkpoint concise.

## Status

- Phase 0 inventory: **done**; no runtime code changed.
- **Next: Phase 1 — database/backend foundation and read API.**
- Existing code: backend in `backend/internal/folders/`, wired in
  `backend/cmd/server/main.go`; UI/API in `frontend/src/features/folders/`, routes
  `/folders`.
- Present: root migration/creation, basic CRUD/move/trash/tree/search/capabilities,
  grid tiles, basic selection/drag/menu and Trash UI.
- Main gaps: broken/mismatched migration history, incomplete API contract and
  validation, no sidebar tree, flat Move picker, incomplete trash lifecycle, sorting,
  pagination, search, state handling, accessibility and focused tests.

## Risks and verification

- `000012` creates `folders_v2`; its down migration drops canonical `folders` and
  video folder columns. Inspect migration runner/history before editing migrations.
- Name normalization is trim+lowercase, not NFKC+casefold. Backend limits are
  hard-coded. Batch move validation/response, restore conflicts and purge/asset
  cleanup are incomplete. Video delete UI can bypass Trash.
- Backend integration tests pass when run directly with the root script's env setup.
  `yarn test-server` fails during Yarn parsing of `${DB_URL/.../...}`.
- `frontend/yarn verify` passed on an earlier retry; latest run stopped at build on
  the Next.js 16.4.2 security advisory. User-approved upgrade was blocked: Yarn
  quarantines suggested canary and stable packages. No dependency changes; do not
  bypass quarantine.

## Phases

1. **Backend foundation (next):** inspect migrations/runner; fix schema/root safety,
   Unicode validation, configured limits, owner isolation, tests; implement
   capabilities/tree/folder/path and sorted paginated contents.
2. **Browse UI:** `/library` routing, lazy sidebar, breadcrumbs/history, grid/list,
   sort preferences and loading/empty/error/not-found states.
3. **Mutations:** create/rename, concurrency, move dialog, atomic batches,
   multi-select, context menus and cut/paste.
4. **Trash:** subtree trash, restore/conflicts, confirmed permanent delete, purge,
   asset cleanup and undo.
5. **Interactions:** robust drag/drop, keyboard/focus, touch/responsive behavior.
6. **Polish:** search, pagination/performance, accessibility, acceptance coverage.

## Agent method

Read this file first; then only relevant spec sections and `AGENTS.md`. Inspect the
worktree and next phase's code/tests; do not repeat the full audit. Implement one
bounded phase, preserve unrelated changes, add focused tests, run root
`yarn test-server` and `frontend/yarn verify`. Update this file with verified status,
test outcomes, blockers and one next action. Keep docs, handoffs and user updates
short; omit obvious explanations and avoid repeating the spec.

## Paste-ready continuation prompt

```text
Continue Storit's folder-library implementation from docs/FOLDER_FEATURE_HANDOFF.md.
First read that file, then only the next phase's relevant sections in folder_feature.md
and applicable AGENTS.md. Inspect the worktree and exact code/tests; do not repeat the
full audit. Implement only the next bounded phase, with focused tests. Preserve
unrelated work. Run root `yarn test-server` and `frontend/yarn verify`. Update the
handoff with concise verified progress, test results, blockers, and the next action.
Keep your response and documentation concise; don't restate obvious details or the
whole spec.
```
