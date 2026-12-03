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
- Phase 3 mutations: **in progress**. Added library create/rename/move endpoints,
  version and owner checks, move validation/conflict renaming, and basic `/library`
  create/rename/move controls. Legacy `/api/folders` routes remain unchanged.

## Risks and verification

- `frontend/yarn verify` passes (build, lint, formatting, 3 suites/12 tests).
- `yarn test-server` is blocked by Yarn parsing `${DB_URL/.../...}`; the equivalent
  direct `go test -tags=integration ./...` command passes all backend packages,
  including the new mutation endpoint tests.
- Phase 3 still needs inline optimistic editors, remaining move-dialog safeguards/
  destination creation, and API idempotency/rate limits. Do not start Trash yet.
- The read API omits media size metadata; size sorting is disabled and list sizes
  show unavailable.
- Historical risk remains: migration 000012 creates unused `folders_v2`, and its
  down migration can drop canonical data. Do not edit that applied migration.
- Repository-wide `gofmt -l .` still reports two untouched pre-existing files:
  `backend/internal/config/tests/config_test.go` and `backend/internal/videos/model.go`.

## Phases

2. Browse UI **done** → 3. Mutations **in progress** → 4. Trash → 5. Interactions → 6. Polish.

Next action: finish the remaining Phase 3 items above, verify them, then advance to Trash.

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
