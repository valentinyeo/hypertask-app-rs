# Cutover and rollback

Hypertask Analytics moves from the existing `hypertask-clients` Worker to the new `hypertask-analytics-rs` Worker backed by the D1 daily summary store. The move is reversible at any point because the old Worker and its data remain untouched until the cutover is confirmed.

## Preview verification

1. Apply the D1 migrations to the preview database: `npx wrangler d1 migrations apply hypertask-analytics-db --remote --env preview` from `apps/web`.
2. Deploy the preview Worker: `npx wrangler deploy --env preview` from `apps/web`.
3. Confirm `https://hypertask-analytics-preview.<account>.workers.dev/api/health` returns `{"service":"hypertask-analytics","status":"ok"}`.
4. Confirm an HTML route without a Cloudflare Access token returns 401, and the same route through Access returns the expected page.
5. Publish one daily rollup to the preview Worker, then check `/`, `/growth`, `/customers`, `/team/<customerId>`, and `/health` against the published payload.
6. Confirm the preview Worker has no production routes and that production traffic still reaches `hypertask-clients`.

## Live cutover

1. Confirm the production D1 database id is set in `wrangler.jsonc` or through the `D1_DATABASE_ID` repository variable.
2. Run the `Deploy` workflow with target `production`.
3. The workflow applies the D1 migrations, deploys `hypertask-analytics-rs`, and purges the `hypertask.app` zone cache.
4. Check `/api/health`, one Access-protected route, and one populated daily rollup on `https://hypertask.app` and `https://analytics.hypertask.app`.
5. Remove the `hypertask-clients` routes only after the production checks pass.

## Instant rollback

1. Restore the previous `hypertask-clients` Worker routes for `hypertask.app/*` and `analytics.hypertask.app` in the Cloudflare dashboard or with the previous Wrangler configuration.
2. Purge the `hypertask.app` zone cache if the old routes were restored without a deploy.
3. Confirm the old routes serve the previous analytics pages, then disable the production deploy workflow with `CLOUDFLARE_PRODUCTION_ENABLED=false`.
4. Keep the D1 database intact so the next cutover attempt can reuse the stored rollups.
