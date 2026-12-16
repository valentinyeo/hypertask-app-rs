# Overview

## Sub-features

- Pre-rendered Overview page at `/` with the heading Hypertask Analytics and subtitle Internal analytics overview.
- Health endpoint at `/api/health` returning `{"service":"hypertask-analytics","status":"ok"}`.

## How to get to it (user POV)

Open `https://hypertask.app`, sign in through Cloudflare Access, and land on `/`. On a preview deployment or a CI runner, request `/api/health` directly.

## Driving it with curl / browser

```sh
.claude/skills/verify/run.sh --live https://hypertask.app
curl --silent --show-error --fail https://preview.example.com/api/health
```

For a browser check on an authenticated session, open `/` and confirm the page title and heading read Hypertask Analytics, and the overview copy reads Internal analytics overview.

## Gotchas

- A live anonymous `GET /` returns `302` to `https://hypertask.cloudflareaccess.com/...` before the page loads.
- `/api/health` is the only API route in Slice 1. Unknown paths return `404`.
- The health payload must keep service `hypertask-analytics` and status `ok`.
