# Repository rules for agents

Area-specific rules live next to the code: `backend/AGENTS.md` and `frontend/AGENTS.md`. Read the one for the area you change.

## Where rules go

​- Keep this file and the area `AGENTS.md` files short. If a rule needs more than a few lines (a checklist, an architecture, a setup guide), do not write it inline. Create a dedicated markdown file (for example `docs/<TOPIC>.md`) and add a one-line reference to it in the relevant `AGENTS.md` under the section that fits.
​- A reference line says when to read the file, for example: "Logging a new feature: read `docs/LOGGING.md`".
​- Update the dedicated file when the behavior changes; do not copy its content into `AGENTS.md`.

## Verification after changes

After every change made in the codebase, you must run:

​1. From the root directory: `yarn test-server`
2. From the `frontend/` directory: `yarn verify` (which runs `yarn build`, `yarn lint`, `yarn format:check`, and `yarn test`)

## Code Organization & File Granularity

​- Keep files concise and single-purpose. Separate business/state logic into custom hooks and UI into small, focused subcomponents. Avoid monolithic files with inline logic.
- Frontend-only scope: do not touch `backend/` or backend API contracts for frontend refactors.
- Frontend file size target: keep components and hooks well under 500 lines; split larger files into focused subcomponents or hooks.
- Frontend layers: put API calls in `api/` and `query/`, state/workflows in `hooks/`, pure helpers in `utils/`, and UI in `components/`.
- Reuse-first rule: check existing hooks, helpers, and components in the feature or shared folders before adding new ones.

## References

​- Logging, error reporting, Sentry, Grafana Loki, Alloy, Dozzle: `docs/LOGGING.md`. Read it for any new feature that logs or handles errors.
