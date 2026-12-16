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

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "$script_dir/../.." && pwd)"
revision="$(git -C "$repo_root" rev-parse HEAD 2>/dev/null || printf 'unknown')"

status="000"
location=""
response="$(curl --silent --show-error --max-time 20 --output /dev/null --write-out '%{http_code} %{redirect_url}' "$url" 2>/dev/null || true)"
if [ -n "$response" ]; then
  read -r status location <<<"$response" || true
fi

status_ok=0
if [ "$status" = "302" ]; then
  status_ok=1
fi

access_ok=0
case "$location" in
  *hypertask.cloudflareaccess.com*) access_ok=1 ;;
esac

ok=0
if [ "$status_ok" = "1" ] && [ "$access_ok" = "1" ]; then
  ok=1
fi

proof_file="$proof_dir/result.json"
PROOF_FILE="$proof_file" \
  VERIFY_URL="$url" \
  VERIFY_STATUS="$status" \
  VERIFY_LOCATION="$location" \
  VERIFY_REVISION="$revision" \
  VERIFY_OK="$ok" \
  node <<'NODE'
const fs = require("node:fs");
const env = process.env;
const ok = env.VERIFY_OK === "1";
const status = Number(env.VERIFY_STATUS);
const result = {
  ok,
  mode: "live",
  url: env.VERIFY_URL,
  status,
  location: env.VERIFY_LOCATION,
  revision: env.VERIFY_REVISION,
  checkedAt: new Date().toISOString(),
  checks: [
    {
      name: "anonymous-get-302",
      ok: status === 302,
      detail: `status ${env.VERIFY_STATUS}`,
    },
    {
      name: "cloudflare-access-redirect",
      ok: env.VERIFY_LOCATION.includes("hypertask.cloudflareaccess.com"),
      detail: env.VERIFY_LOCATION,
    },
  ],
};
fs.writeFileSync(env.PROOF_FILE, `${JSON.stringify(result, null, 2)}\n`);
NODE

if [ "$ok" = "1" ]; then
  printf 'verify ok: %s\n' "$proof_file"
  exit 0
fi

printf 'verify fail: expected 302 to hypertask.cloudflareaccess.com, got status %s location %s\n' "$status" "$location" >&2
exit 1
