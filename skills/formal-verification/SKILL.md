---
name: formal-verification
description: Check Hypertask Analytics invariants deterministically, covering the Slice 1 contract and health boundary, MRR movement conservation, gross margin safety, and idempotent daily rollup writes for Slices 2 and 9.
---

# Formal verification for Hypertask Analytics

`node .claude/skills/formal-verification/run.mjs` checks the invariants that must never break. The script is plain Node with no dependencies and needs no TypeScript build.

## Invariants

### Contract boundary and health (Slice 1)

- `packages/core/src/contracts.ts` exports `healthContract` from `defineContract("health", ...)`.
- `HealthStatusSchema` pins service `hypertask-analytics` and status `ok`.
- `packages/core/src/health.ts` binds the contract with `implement`.
- `apps/web/src/entry.server.ts` handles `/api/health` and `/` through the same worker entry.
- `apps/web/src/website.ts` serves the Vite website through Alchemy without hardcoded domains.
- Every commit keeps a no-reply author and committer email, never a real address.

### MRR movement conservation (Slice 2 and Slice 9)

For every daily summary row:

`starting + new + expansion - contraction - churn == ending`

The rollup must preserve this balance across every bounded combination of movements. `run.mjs` checks all bounded integer vectors and prints the exact counterexample when the balance drifts.

### Gross margin safety (expanded in Slice 2)

Gross margin derives from revenue and cost of goods sold. The rollup must guard zero revenue, never divide by zero, and keep reported margin inside the allowed range. Slice 2 adds the margin model and its exhaustive property vectors to `run.mjs`.

### Idempotent daily rollup writes (expanded in Slice 2 and Slice 9)

Re-running the daily rollup for the same day against the D1 daily summary store must converge to the same row. The write key is the day plus metric identity, so a retry updates instead of duplicating. Slice 2 and Slice 9 add the write path and its replay test to `run.mjs`.

## Covered files

- `packages/core/src/contracts.ts`
- `packages/core/src/health.ts`
- `packages/core/src/index.ts`
- `apps/web/src/entry.server.ts`
- `apps/web/src/website.ts`
- `apps/web/src/features/overview.ts`
- `packages/database`
- `.claude/skills/formal-verification/run.mjs`

## Sync commit

Last synced to commit `9f47058559aa27bceb314bddbbe183ebf9d4f662` on branch `hyst-164-keep-or-cut`. Resync when any covered file changes.

## Running

```sh
node .claude/skills/formal-verification/run.mjs
```

The script prints `formal-verify ok` and exits `0`. On a failed invariant it prints the invariant and exact counterexample, then exits `1`.

## Proving a planted bug fails it

1. Edit `packages/core/src/contracts.ts` and rename `healthContract` or remove its export.
2. Run `node .claude/skills/formal-verification/run.mjs`.
3. Confirm it exits `1` with the broken contract invariant named.
4. Revert the edit and rerun to confirm `formal-verify ok`.

Repeat with the `/api/health` branch in `apps/web/src/entry.server.ts`, a commit carrying a real email, or a broken MRR conservation vector in `.claude/skills/formal-verification/run.mjs`.

## Maintenance

Run `/maintain-formal-verification-skill` after changing covered files, slices, or invariants so the model and `run.mjs` match the code again.
