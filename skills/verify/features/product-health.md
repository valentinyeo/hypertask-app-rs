# Product Health

## Sub-features

- Product Health screen at `/health` with the heading Product Health and subtitle Daily speed budgets and nightly verification results.
- Daily speed budget table for surfaces and devices with pass, over budget, or unavailable status.
- Freshness warning when speed or verification data is older than 36 hours.
- Nightly verification fleet table with passed flows, failed flows, and pass rate.
- Vendor quick links to PostHog events, persons, sessions, and Hypertask Board 15 error logs.
- Honest empty state when no product health snapshot exists.

## How to get to it (user POV)

Open `https://hypertask.app/health` from the Health link in the navigation. In a preview or CI runner, request `/health` directly.

## Driving it with curl / browser

```sh
.claude/skills/verify/run.sh --live https://hypertask.app
curl --silent --show-error --fail https://preview.example.com/health
```

For a browser check, confirm the title is Product Health, the Health nav link is active, and the speed budgets, verification fleet, and vendor links render.

## Gotchas

- A live anonymous `GET /health` returns `302` to Cloudflare Access before the app answers.
- Speed or verification timestamps more than 36 hours older than the snapshot date show Stale: older than 36h.
- With an empty store the page shows No snapshot yet and no tables.
