# Auth and API

## Sub-features

- Cloudflare Access fail-closed gate on all five HTML routes when both `ACCESS_TEAM_DOMAIN` and `ACCESS_POLICY_AUD` are non-empty.
- Missing, malformed, expired, wrong-audience, wrong-issuer, or badly signed `Cf-Access-Jwt-Assertion` tokens return `401` on HTML routes.
- Local development, preview builds, prerender, and tests with empty Access config serve HTML routes without Access headers.
- Public `GET /api/health` returning `{"service":"hypertask-analytics","status":"ok"}`.
- Authenticated analytics API under `/api/analytics/*` and publisher writes at `PUT /api/rollup/daily`.
- Structured proof output from `.claude/skills/verify/run.sh --live`.

## How to get to it (user POV)

The live app sits behind Cloudflare Access, so anonymous browser or curl requests bounce to the Access login page. Signed-in users reach the five HTML routes. Monitoring can call `/api/health` where the deployment exposes it publicly.

## Driving it with curl / browser

```sh
.claude/skills/verify/run.sh --live https://hypertask.app
curl --silent --show-error --output /dev/null --write-out '%{http_code} %{redirect_url}\n' https://hypertask.app/
```

On a preview or CI runner without Access config, `GET /api/health` returns `200` JSON and the five HTML routes return `200`.

## Gotchas

- The live domain currently returns `302` to `hypertask.cloudflareaccess.com` for `/api/health` and all HTML routes because Access covers the whole host.
- The verify helper treats either `200` or a `302` to `cloudflareaccess.com` as a valid live gate, and validates the health JSON when it receives a `200`.
- Wrong audience or wrong issuer on HTML routes still returns `401`; the JSON analytics API keeps its more specific `403` for those two reasons.
