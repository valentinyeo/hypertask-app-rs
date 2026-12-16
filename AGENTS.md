# Agent instructions

This file is the repo law for Hypertask Analytics. `VISION.md` holds product intent. Read both before substantial work.

## Stack contract

Workspace `package.json` files declare the pinned stack. Keep dependencies exact.

- pnpm workspaces + Turborepo (`apps/*`, `packages/*`), Node `>=24.18.0`, pnpm `11.29.0`
- Effect `4.2.0` and `@effect/platform-node` `4.2.0`
- Alchemy `2.0.0-beta.87` with `@alchemy.run/cloudflare`, `@alchemy.run/drizzle`, and `@alchemy.run/sql` providers
- TypeScript `7.0.2` in strict mode with `@effect/tsgo` `0.74.1`, `@yielded/effect-tsrs` `0.2.3`, and plain `tsrs` `7.1.0-beta.tsrs6` for `typecheck:fast`
- `@effect/vitest` `4.2.0` for every Effect test: `it.effect` and `it.layer`; `Effect.run*` and `ManagedRuntime.make` in test files are a lint error
- Tailwind CSS and `@tailwindcss/vite` `4.3.5`; keep the Rat Stack CSS tokens and skip Tailwind Preflight
- Oxlint `1.96.0` with Ultracite `8.3.2`, Oxfmt `0.81.0`, and Turborepo `2.11.13`
- varlock `1.25.0`: declare every env var in `.env.schema`, never read `.env.local` directly, run `pnpm env:check` after schema edits

## Packages

- **`@hypertask-analytics/capability`** (`packages/capability`): `defineContract`, `implement`, `toHttpApi`, `http-api`, `toRpc`, `toRpcGroup`, `call-watch`, `actor-watch`, and authority helpers.
- **`@hypertask-analytics/core`** (`packages/core`): typed `healthContract`, the `health` capability, and `AppConfig`.
- **`@hypertask-analytics/database`** (`packages/database`): minimal D1 database cartridge skeleton with migrations and the `RunLog` service.
- **`@hypertask-analytics/web`** (`apps/web`): Effect UI on Vite with Tailwind v4 on the Rat Stack tokens, served by `Cloudflare.Website.Vite`. The overview page is pre-rendered and `/api/health` returns the core health payload.
- **`@hypertask-analytics/infra`** (`apps/infra`): minimal Alchemy Cloudflare Stack referencing `Website`.

## Commands

- `pnpm install`: install workspace dependencies
- `pnpm dev`: run `apps/web` under Vite
- `pnpm check`: lockfile check, env schema, Landmines budget, strict Effect/TypeScript diagnostics, Oxlint, and Oxfmt
- `pnpm test`: run the Vitest suite through Turbo
- `pnpm build`: compile package outputs and the web bundle
- `pnpm fix`: apply Oxfmt and safe Oxlint fixes
- `pnpm turbo run check test build --summarize`: required validation gate
- `pnpm infra:plan`: preview the Alchemy Stack diff
- `pnpm infra:deploy` / `pnpm infra:destroy`: apply or tear down the Stack (owner approval required)

Never run local builds, typechecks, or tests on the shared VPS. CI runs them on GitHub-hosted `ubuntu-latest` runners. Do not use `git … --no-verify`.

## Project law

- One contract, every surface. Shared actions are Effect `Schema` contracts bound with `implement`; HTTP and RPC surfaces project from `packages/capability`.
- Schemas are the contract. Derive JSON Schema and TypeScript types from Effect `Schema`.
- In-process lifecycles use Effect services or layers. Durable state lives in the D1 cartridge.
- Alarm on what must balance. State each lifecycle's balance and cover it with a test.
- No comments in code. `no-comments/no-comments` bans them. Tool directives keep an inline reason after `--`; type assertions need a one-line `SAFETY:` comment naming the invariant. Diagnostic and lint overrides use `// @effect-diagnostics-next-line <rule>:off -- <reason>` or `// oxlint-disable-next-line <rule> -- <reason>`.
- Errors are part of the interface. Name the failure, keep its source context, say how to fix it, and fail at the boundary. Fence messages read `<what>. <why>. Fix: <step>` and the step names a command, file, or replacement in a code span.
- Every service operation is a span: `Effect.fn("Owner.operation")`, or `Effect.fnUntraced` where a span adds nothing.
- Prefer property and model tests over example tests. Keep example tests for seams.
- Pins stay exact. Review pin upgrades as stack changes.

## Architecture

- `packages/capability` cannot import `packages/core`. Core depends on capability for `defineContract` and `implement`.
- Packages do not import apps. `apps/infra` owns Stack wiring and is the only place that imports its own resources.
- Browser modules under `apps/*/src/features/**` and `apps/*/src/client/**` cannot import server modules or capability handlers. They may import `@hypertask-analytics/core/contracts` and `@hypertask-analytics/capability/rpc-group`.
- Hand-rolled surfaces (`Rpc.make`, `RpcGroup.make`, `HttpApi*`, `Tool.make`, `Toolkit.make`) belong inside `packages/capability`.
- Keep browser globals in `apps/*/src/client/**` and `apps/*/src/features/**`.
- `packages/core/src/config-service.ts` derives a service from Effect `Config`; `AppConfig` is the instance and mirrors `.env.schema`.
- `apps/web/src/entry.server.ts` serves `/` and `/api/health`. `apps/web/src/website.ts` composes `Cloudflare.Website.Vite` without hardcoded domains.
- `apps/web/vite.config.ts` builds the client manifest, then the Worker `fetch` entry, then pre-renders `prerenderPaths` through the same Worker handler.

## Fence

- Lefthook pre-commit runs fast staged checks only: whitespace and portable paths. It never builds or tests locally.
- Agents must not use `git … --no-verify` or equivalent hook bypasses. Policy source: `scripts/vcs-command-policy.js`.
- `pnpm check` runs strict effect-tsrs, script diagnostics, type-aware Oxlint with anti-slop and Landmines, formatting, Landmines budget, and the lockfile check.
- CI runs a gitleaks secret scan plus `pnpm turbo run check test build --concurrency=2` on `ubuntu-latest`. Every `uses:` is pinned to a commit SHA and top-level permissions stay `contents: read`.
- Do not commit secrets, real email addresses, customer data, or generated output.
