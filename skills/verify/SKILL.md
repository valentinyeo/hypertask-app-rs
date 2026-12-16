---
name: verify
description: Prove a Hypertask Analytics change works against hypertask.app by checking all five HTML routes, the Cloudflare Access gate, and /api/health on live or preview deployments.
---

# Verify Hypertask Analytics

Verify the shipped app at `https://hypertask.app` or a deployed preview URL. Never build, typecheck, or test locally on the shared VPS.

## Launch

Builds and tests run only on GitHub Actions `ubuntu-latest` through `pnpm turbo run check test build --concurrency=2` in `.github/workflows/ci.yml`. For a preview or live deployment, run the verification helper against the deployed URL with `.claude/skills/verify/run.sh --live <url>`.

Do not run `pnpm build`, `pnpm test`, `pnpm typecheck`, `vitest`, or `turbo` on this shared VPS.

## Doctor

Confirm the target is reachable before driving it.

- Live deployment: an anonymous `GET https://hypertask.app/` returns HTTP `302` with a `Location` pointing at `hypertask.cloudflareaccess.com`. This proves the Cloudflare Access outer gate is up.
- Preview or local CI runner: `GET /api/health` returns HTTP `200` with JSON `{"service":"hypertask-analytics","status":"ok"}`.

```sh
curl --silent --show-error --output /dev/null --write-out '%{http_code} %{redirect_url}\n' https://hypertask.app/
```

## Drive

Read `features/README.md` for the route map, then follow the feature spec for the surface you changed:

- `features/overview.md` for `/` and `/index.html`.
- `features/growth.md` for `/growth` and its tab and window query params.
- `features/customers.md` for `/customers` and `/team/:customerId`.
- `features/product-health.md` for `/health`.
- `features/auth-and-api.md` for Cloudflare Access, `/api/health`, and the analytics API.

1. Run `.claude/skills/verify/run.sh --live https://hypertask.app` to check `/api/health`, the five HTML routes, and the Access gate, and save evidence.
2. On a preview URL or a CI runner with the app serving, confirm `/`, `/growth`, `/customers`, `/team/<id>`, and `/health` render with the shared navigation shell once and the right active route.
3. Request `/api/health` and confirm the JSON payload reports service `hypertask-analytics` and status `ok`.
4. With `ACCESS_TEAM_DOMAIN` and `ACCESS_POLICY_AUD` set, confirm anonymous HTML requests return `401` at the app boundary and a valid signed Cloudflare Access JWT returns `200`.

## Evidence

Every run writes structured proof JSON to `$PROOF_DIR/result.json`. When `--proof-dir` is omitted, the script creates a scratch directory with `mktemp -d /tmp/hypertask-app-proof.XXXXXX`.

The proof records the target URL, revision, timestamp, overall `ok`, and one check per route plus `/api/health` and the Access gate. Each check records status, redirect location, and pass or fail detail. Keep the JSON path in the ticket or PR evidence.

## Cleanup

Delete scratch files downloaded during a run, such as saved HTML or cookie jars, but keep `$PROOF_DIR/result.json`. Do not delete the proof directory until the ticket is closed.

## Helpers

`.claude/skills/verify/run.sh` is executable and supports:

- `--live [url]`: check `/api/health` and the five HTML routes `/`, `/growth`, `/customers`, `/team/verify-probe`, and `/health`. The URL defaults to `https://hypertask.app`.
- `--proof-dir <dir>`: write `result.json` into an existing or new directory.

The script prints `verify ok: <proof_dir>/result.json` and exits `0` when `/api/health` returns a valid health payload or redirects to Cloudflare Access, and every HTML route returns `200` or a `302` to `cloudflareaccess.com`. It exits `1` and still writes proof JSON on any other status, redirect, or invalid health payload.
