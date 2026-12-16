# Hypertask Analytics features

Hypertask Analytics is the internal analytics app at `https://hypertask.app`, behind Cloudflare Access and backed by a D1 daily summary store.

## Sub-features

- Overview (Slice 1): placeholder overview page at `/` plus `/api/health`. See `features/overview.md`.
- Growth & Cohorts (Slices 2 to 8): planned guide.
- Customers & Margin (Slices 2 to 8): planned guide.
- Customer Detail (Slices 2 to 8): planned guide.
- Product Health (Slices 2 to 8): planned guide.

## How to get to it (user POV)

Open `https://hypertask.app` in a browser and sign in through Cloudflare Access. Slice 1 lands on the Overview page. Later slices add navigation to the other four screens.

## Driving it with curl / browser

Anonymous live requests must return `302` to `hypertask.cloudflareaccess.com`. An authenticated browser session renders Overview at `/`. On a preview or CI runner, `/api/health` returns `200` with the health JSON payload.

## Gotchas

- Anonymous requests never reach the app on the live domain, so a `302` is expected proof for the Access gate.
- Cloudflare Access must be bypassed with a real session cookie or a preview URL to see the page itself.
- Never run builds or tests on the shared VPS. CI runs the gate on GitHub-hosted runners.
