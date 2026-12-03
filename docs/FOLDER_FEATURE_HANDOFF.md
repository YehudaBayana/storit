# Folder feature handoff

Spec: [`../folder_feature.md`](../folder_feature.md). Keep this checkpoint concise.

## Status

- Phase 0 inventory: **done**.
- Phase 1 backend foundation/read API: **done**. Added migration 000014 integrity
  constraints, lazy root repair, Unicode NFKC case-folding, configured limits, and
  owner-scoped sorted/cursor-paginated contents plus path/metadata responses.
- Legacy `/api/folders` routes remain unchanged for the current UI.
- **Next: Phase 2 — browse UI.**

## Risks and verification

- Backend unit, build, vet, changed-file formatting, and full integration checks
  pass when run directly with `.env` setup. `yarn test-server` still fails in Yarn
  parsing of `${DB_URL/.../...}` before running.
- Latest `frontend/yarn verify` passes; Next.js 16.4.2 emits a security advisory.
  No dependency upgrade was attempted.
- Historical risk remains: migration 000012 creates unused `folders_v2`, and its
  down migration can drop canonical data. Do not edit that applied migration.
- Repository-wide `gofmt -l .` still reports two untouched pre-existing files:
  `backend/internal/config/tests/config_test.go` and `backend/internal/videos/model.go`.

## Phases

2. **Browse UI (next)** → 3. Mutations → 4. Trash → 5. Interactions → 6. Polish.

## Agent method

Read this file first; then only the next phase's relevant spec sections and
`AGENTS.md`. Preserve unrelated work, add focused tests, run both required verify
commands, then record verified outcomes, blockers, and one next action.

## Paste-ready continuation prompt

```text
Continue Storit's folder feature from docs/FOLDER_FEATURE_HANDOFF.md. Read only the
next phase's spec sections and applicable AGENTS.md; implement Phase 2 only, with
focused tests. Preserve unrelated work. Run `yarn test-server` and `frontend/yarn
verify`, then update this handoff with concise verified progress, blockers, and the
next action.
```
