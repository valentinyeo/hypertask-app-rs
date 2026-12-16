# Hypertask Analytics

Internal analytics app for Hypertask, built on the Rat Stack fence. Slice 1 keeps the minimal workspace and serves a placeholder overview page with a health endpoint. Slices that follow add the five screens and the D1 daily summary store.

## Workspace

- `apps/web`: Effect UI on Vite with Tailwind v4 on the Rat Stack CSS tokens, packaged as an Alchemy `Cloudflare.Website.Vite` shell.
- `apps/infra`: minimal Alchemy Cloudflare Stack that references `Website`. No DNS records or hardcoded domains.
- `packages/capability`: `defineContract`, `implement`, and the HTTP and RPC projections (`toHttpApi`, `toRpc`, `toRpcGroup`).
- `packages/core`: typed `healthContract` and `AppConfig`.
- `packages/database`: minimal D1 database cartridge skeleton for the next slice.

## Commands

```sh
pnpm install
pnpm dev
pnpm check
pnpm test
pnpm build
pnpm turbo run check test build --summarize
pnpm infra:plan
```

CI runs a gitleaks secret scan and the full Turbo gate on GitHub-hosted runners. Local builds, typechecks, and tests do not run on the shared VPS.

## Fence

`pnpm check` runs the lockfile check, environment schema check, Landmines budget check, strict Effect/TypeScript diagnostics, type-aware Oxlint, and Oxfmt. Code comments are banned except tool directives with a reason and `SAFETY:` invariants above type assertions.

Node `24.18.0`, pnpm `11.29.0`, Effect `4.2.0`, Alchemy `2.0.0-beta.87`, TypeScript `7.0.2`, Oxlint `1.96.0`, Oxfmt `0.81.0`, Vitest `5.1.2`, and Turborepo `2.11.13`.
