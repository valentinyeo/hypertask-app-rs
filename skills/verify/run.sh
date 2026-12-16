#!/usr/bin/env bash
set -euo pipefail

url="https://hypertask.app"
proof_dir=""

while [ "$#" -gt 0 ]; do
  case "$1" in
    --live)
      shift
      if [ "$#" -gt 0 ] && [ "${1#-}" = "$1" ]; then
        url="$1"
        shift
      fi
      ;;
    --live=*)
      url="${1#--live=}"
      shift
      ;;
    --proof-dir)
      proof_dir="${2:?--proof-dir needs a directory}"
      shift 2
      ;;
    --proof-dir=*)
      proof_dir="${1#--proof-dir=}"
      shift
      ;;
    *)
      printf 'unknown argument: %s\n' "$1" >&2
      exit 1
      ;;
  esac
done

if [ -z "$proof_dir" ]; then
  proof_dir="$(mktemp -d /tmp/hypertask-app-proof.XXXXXX)"
else
  mkdir -p "$proof_dir"
fi

scratch="$(mktemp -d /tmp/hypertask-app-verify.XXXXXX)"
trap 'rm -rf "$scratch"' EXIT

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "$script_dir/../.." && pwd)"
revision="$(git -C "$repo_root" rev-parse HEAD 2>/dev/null || printf 'unknown')"
base="${url%/}"

routes_file="$scratch/routes.tsv"
: > "$routes_file"

for route in "/" "/growth" "/customers" "/team/verify-probe" "/health"; do
  response="$(curl --silent --show-error --max-time 20 --output /dev/null --write-out '%{http_code} %{redirect_url}' "$base$route" 2>/dev/null || true)"
  status="000"
  location=""
  if [ -n "$response" ]; then
    read -r status location <<<"$response" || true
  fi
  printf '%s\t%s\t%s\n' "$route" "$status" "$location" >> "$routes_file"
done

health_body="$scratch/health.body"
health_response="$(curl --silent --show-error --max-time 20 --output "$health_body" --write-out '%{http_code} %{redirect_url}' "$base/api/health" 2>/dev/null || true)"
health_status="000"
health_location=""
if [ -n "$health_response" ]; then
  read -r health_status health_location <<<"$health_response" || true
fi

proof_file="$proof_dir/result.json"
set +e
PROOF_FILE="$proof_file" \
  VERIFY_URL="$url" \
  VERIFY_ROUTES_FILE="$routes_file" \
  VERIFY_HEALTH_STATUS="$health_status" \
  VERIFY_HEALTH_LOCATION="$health_location" \
  VERIFY_HEALTH_BODY_FILE="$health_body" \
  VERIFY_REVISION="$revision" \
  node <<'NODE'
const fs = require("node:fs");
const env = process.env;
const isAccessRedirect = (location) =>
  location.includes("cloudflareaccess.com");
const routeRows = fs
  .readFileSync(env.VERIFY_ROUTES_FILE, "utf8")
  .trim()
  .split("\n")
  .filter((line) => line.length > 0)
  .map((line) => {
    const [path, statusText, ...rest] = line.split("\t");
    const location = rest.join("\t");
    const status = Number(statusText);
    const accessRedirect = status === 302 && isAccessRedirect(location);
    const served = status === 200;
    return {
      accessRedirect,
      location,
      ok: accessRedirect || served,
      path,
      served,
      status,
    };
  });

const healthStatus = Number(env.VERIFY_HEALTH_STATUS);
const healthLocation = env.VERIFY_HEALTH_LOCATION;
let healthPayload = null;
let healthOk = false;
let healthDetail = `status ${env.VERIFY_HEALTH_STATUS} ${healthLocation}`;
if (healthStatus === 200) {
  try {
    healthPayload = JSON.parse(
      fs.readFileSync(env.VERIFY_HEALTH_BODY_FILE, "utf8")
    );
    healthOk =
      healthPayload.service === "hypertask-analytics" &&
      healthPayload.status === "ok";
    healthDetail = healthOk ? "health payload ok" : "unexpected health payload";
  } catch {
    healthDetail = "health body was not JSON";
  }
} else if (healthStatus === 302 && isAccessRedirect(healthLocation)) {
  healthOk = true;
  healthDetail = "redirected to Cloudflare Access";
}

const checks = [
  {
    detail: healthDetail,
    location: healthLocation,
    name: "api-health",
    ok: healthOk,
    payload: healthPayload,
    status: healthStatus,
  },
  ...routeRows.map((route) => ({
    detail: `status ${route.status}${route.location === "" ? "" : ` ${route.location}`}`,
    location: route.location,
    name: `route-${route.path}`,
    ok: route.ok,
    status: route.status,
  })),
];

const redirectCount = routeRows.filter((route) => route.accessRedirect).length;
const servedCount = routeRows.filter((route) => route.served).length;
const accessOk =
  routeRows.length === 5 && redirectCount + servedCount === 5;
const accessDetail =
  redirectCount === 5
    ? "all HTML routes redirect to Cloudflare Access"
    : servedCount === 5
      ? "all HTML routes served directly without Access config"
      : `${redirectCount} routes redirect to Cloudflare Access and ${servedCount} routes serve directly`;
checks.push({
  detail: accessDetail,
  name: "access-gate",
  ok: accessOk,
});

const ok = checks.every((check) => check.ok);
const result = {
  ok,
  mode: "live",
  url: env.VERIFY_URL,
  revision: env.VERIFY_REVISION,
  checkedAt: new Date().toISOString(),
  checks,
};
fs.writeFileSync(env.PROOF_FILE, `${JSON.stringify(result, null, 2)}\n`);
if (!ok) {
  for (const check of checks) {
    if (!check.ok) {
      process.stderr.write(`check failed: ${check.name}: ${check.detail}\n`);
    }
  }
  process.exitCode = 1;
}
NODE
node_status=$?
set -e

if [ "$node_status" -eq 0 ]; then
  printf 'verify ok: %s\n' "$proof_file"
  exit 0
fi

printf 'verify fail: see %s\n' "$proof_file" >&2
exit 1
