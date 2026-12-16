# Vision

Hypertask Analytics is a lean internal analytics app for Hypertask. It lives on the Rat Stack floor: Effect 4, Alchemy, Cloudflare, strict TypeScript, Tailwind v4 on the existing Rat Stack CSS tokens, and a lint, typecheck, and CI fence that keeps shortcuts loud.

The product is five screens behind Cloudflare Access:

- Overview
- Growth & Cohorts
- Customers & Margin
- Customer Detail
- Product Health

A D1 daily summary store backs the screens. Slice 1 cuts the rat-stack demo modules and keeps only the pieces needed to build that product: `packages/capability`, `packages/core`, `packages/database`, `apps/web`, and `apps/infra`.

## Rules

- One contract, every surface. Shared behavior is an Effect schema contract bound to a handler with `implement`, then exposed through a projection.
- Schemas are the contract. Do not hand-write shapes that Effect `Schema` can derive.
- Keep the fence whole: strict TypeScript, Effect language-service diagnostics, Oxlint with the anti-slop and Landmines rules, formatting, and the no-comments rule.
- Prefer deletion over compatibility layers. This repo is a reference for one product, not a template for every product.
- No real email addresses, credentials, customer data, or secrets in source, fixtures, or CI.
