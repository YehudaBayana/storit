# Frontend rules for agents

Read this before changing anything under `frontend/`. All UI in Storit is built strictly with the atomic design system under `src/components/ui`.

## Atomic Design System Rules

1. **Never use raw JSX HTML elements in application code**:

- Do NOT use `<div`, `<span`, `<p`, `<h1-h6`, `<button`, `<a`, `<input`, `<textarea`, `<form`, `<label`, `<ul`, `<li`, `<section`, `<main`, `<aside`, `<nav`, etc. in `app/`, `features/`, or `shared/`.
- ALWAYS use components from @mantine library (such as `Box`, `Text`, `Group`, `Stack`, etc.) instead of raw HTML tags.

2. **When styling a component**:

- Use Tailwind utility classes or Mantine style props.
- Though the default styling defined within the @mantine components should suffice.

3. **Naming conventions**:

- Descriptive, self-explanatory variable and component names only. No single-letter variable names.

4. **Code Structure & Modular Design**:

- Never let components become long, monolithic files; keep them single-purpose and extract stateful logic into hooks, UI sections into reusable components, and shared pure logic into utilities.

5. **Verification after changes**:

- After making changes in `frontend/`, run `yarn verify` (which runs `yarn build`, `yarn lint`, `yarn format:check`, and `yarn test`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
