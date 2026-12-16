---
name: verify
description: Prove a Hypertask Analytics change works against hypertask.app by checking the overview page and /api/health on live or preview deployments, and extend coverage as new analytics screens ship.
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

Read `features/README.md` for the feature map, then follow `features/overview.md` for Overview.

1. Run `.claude/skills/verify/run.sh --live https://hypertask.app` to verify the live Access gate and save evidence.
2. On a preview URL or a CI runner with the app serving, open `/` and confirm the Hypertask Analytics overview page renders.
3. Request `/api/health` and confirm the JSON payload reports service `hypertask-analytics` and status `ok`.
4. As Slices 2 to 8 land, add feature guides and checks for Growth & Cohorts, Customers & Margin, Customer Detail, and Product Health.

## Evidence

Every run writes structured proof JSON to `$PROOF_DIR/result.json`. When `--proof-dir` is omitted, the script creates a scratch directory with `mktemp -d /tmp/hypertask-app-proof.XXXXXX`.

The proof records the target URL, HTTP status, redirect location, checks, revision, and timestamp. Keep the JSON path in the ticket or PR evidence.

## Cleanup

Delete scratch files downloaded during a run, such as saved HTML or cookie jars, but keep `$PROOF_DIR/result.json`. Do not delete the proof directory until the ticket is closed.

## Helpers

`.claude/skills/verify/run.sh` is executable and supports:

- `--live [url]`: verify the live Cloudflare Access gate. The URL defaults to `https://hypertask.app`.
- `--proof-dir <dir>`: write `result.json` into an existing or new directory.

The script prints `verify ok: <proof_dir>/result.json` and exits `0` when the anonymous request returns `302` to `hypertask.cloudflareaccess.com`. It exits `1` and still writes proof JSON on any other status or redirect.
