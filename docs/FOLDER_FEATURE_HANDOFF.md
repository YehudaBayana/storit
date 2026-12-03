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
- Phase 3 mutations: **in progress**. Added inline create/rename editors with local
  validation, IME-safe submit, blur/keyboard handling, move destination creation,
  depth/capacity/self/descendant checks, and source-path context. Create, single move,
  and batch move use persisted idempotency keys; mutations enforce 60/minute and
  batch moves 10/minute per user.

## Risks and verification

- `frontend/yarn verify` passes (build, lint, formatting, 3 suites/22 tests).
- `yarn test-server` remains blocked by Yarn parsing `${DB_URL/.../...}`. The equivalent
  direct integration command passes all backend packages, including idempotency and
  rate-limit endpoint tests.
- Move dialog still uses a flat searchable selector, not a lazy keyboard-navigable
  tree; path tooltips, move shortcut, and undo are outstanding. Do not start Trash yet.
- The read API omits media size metadata; size sorting is disabled and list sizes
  show unavailable.
- Historical risk remains: migration 000012 creates unused `folders_v2`, and its
  down migration can drop canonical data. Do not edit that applied migration.
- Repository-wide `gofmt -l .` still reports two untouched pre-existing files:
  `backend/internal/config/tests/config_test.go` and `backend/internal/videos/model.go`.

## Phases

2. Browse UI **done** → 3. Mutations **in progress** → 4. Trash → 5. Interactions → 6. Polish.

Next action: finish Phase 3 move-dialog navigation/shortcut/undo, verify, then advance to Trash.

## Agent method

Read this file first; then only the next phase's relevant spec sections and
`AGENTS.md`. Preserve unrelated work, add focused tests, run both required verify
commands, then record verified outcomes, blockers, and one next action.

## Paste-ready continuation prompt

```text
Continue Storit's folder feature from docs/FOLDER_FEATURE_HANDOFF.md. Continue Phase 3
only; read only its remaining relevant spec sections and applicable AGENTS.md. Add
focused tests, preserve unrelated work, run both required verification commands, and
update this handoff with concise verified progress, blockers, and the next action.
```
