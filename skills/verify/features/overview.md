# Overview

## Sub-features

- Pre-rendered Overview page at `/` and `/index.html` with the heading Hypertask Analytics and subtitle Internal analytics overview.
- Shared navigation shell at the top with Overview highlighted as the active route.
- KPI strip for MRR, net revenue retention, paid seats, paying customers, trial conversion, and data freshness.
- Monthly MRR movement waterfall, summary rows, history table, and company cash links to Stripe and Zoho Books.
- Health endpoint at `/api/health` returning `{"service":"hypertask-analytics","status":"ok"}`.

## How to get to it (user POV)

Open `https://hypertask.app`, sign in through Cloudflare Access, and land on `/`. On a preview deployment or a CI runner, request `/` or `/api/health` directly.

## Driving it with curl / browser

```sh
.claude/skills/verify/run.sh --live https://hypertask.app
curl --silent --show-error --fail https://preview.example.com/api/health
```

For a browser check on an authenticated session, open `/` and confirm the title and heading read Hypertask Analytics, the subtitle reads Internal analytics overview, and the primary navigation has exactly one active link for Overview.

## Gotchas

- A live anonymous `GET /` returns `302` to `https://hypertask.cloudflareaccess.com/...` before the page loads.
- The health payload must keep service `hypertask-analytics` and status `ok`.
- With an empty store the overview shows No rollup data available yet and never fabricates zero values.
