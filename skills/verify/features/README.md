# Hypertask Analytics features

Hypertask Analytics is the internal analytics app at `https://hypertask.app`, behind Cloudflare Access and backed by a D1 daily summary store.

## Sub-features

- Overview at `/`. See `features/overview.md`.
- Growth & Cohorts at `/growth` with `tab=funnel|integrity` and `window=7|30|90`. See `features/growth.md`.
- Customers & Margin at `/customers` with `segment`, `group`, and `q`, plus Customer Detail at `/team/:customerId`. See `features/customers.md`.
- Product Health at `/health`. See `features/product-health.md`.
- Auth and API: Cloudflare Access on HTML routes, public `/api/health`, and the analytics API. See `features/auth-and-api.md`.

Each screen renders the shared navigation shell once with the active route highlighted. `/team/...` highlights Customers as active.

## How to get to it (user POV)

Open `https://hypertask.app` in a browser and sign in through Cloudflare Access. The primary navigation links to Overview, Growth, Customers, and Health.

## Driving it with curl / browser

Anonymous live requests return `302` to `hypertask.cloudflareaccess.com`. In a preview or CI runner without Access config, the five HTML routes return `200` and `/api/health` returns `200` with the health JSON payload.

## Gotchas

- Anonymous requests never reach the app on the live domain, so a `302` to Cloudflare Access is expected proof for the live gate.
- Cloudflare Access must be bypassed with a real session cookie or a preview URL to see the pages themselves.
- Never run builds or tests on the shared VPS. CI runs the gate on GitHub-hosted runners.
