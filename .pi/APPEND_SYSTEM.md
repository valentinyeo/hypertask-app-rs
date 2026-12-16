# Project context

This is Hypertask Analytics, a lean internal analytics app on the Rat Stack fence.

- `typecheck` and `check` run `effect-tsrs diagnostics --strict --type-check`; Effect errors and warnings fail.
- Agent edit loop: edit, then run fast formatting/linting if installed. Never run builds, typechecks, or tests locally on the shared VPS. CI runs the full gate on GitHub-hosted runners.
- Validation gate: `pnpm turbo run check test build`. Lefthook runs only fast staged checks on commit.
- Domain terms: a **capability** is a contract from `defineContract` bound to a handler with `implement`; a **projection** (`packages/capability`) exposes capabilities on HTTP or RPC; the **fence** is the strict typecheck, Effect diagnostics, Oxlint, formatting, and hooks.
- Product target: five internal screens behind Cloudflare Access backed by a D1 daily summary store. Slice 1 keeps the workspace minimal and ships the placeholder overview page plus `/api/health`.
