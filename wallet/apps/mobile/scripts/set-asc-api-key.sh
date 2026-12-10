#!/usr/bin/env bash
# Sets the App Store Connect API key that the TestFlight submit job uses (.eas/workflows/release.yml):
# stores the .p8 as the secret ASC_API_KEY_P8 in the EAS production environment, read by
# scripts/prepare-submit-credentials.mjs, and writes the key id (and issuer id, if given) to
# eas.json submit.production.ios. The key is never printed.
#
# Usage: scripts/set-asc-api-key.sh <path/to/AuthKey_KEYID.p8> [--key-id ID] [--issuer-id UUID]
# Needs: an `eas login` session (or EXPO_TOKEN) with access to the bsvb project, node, openssl.
# Commit the eas.json change afterwards: until it lands on main, submits use the new key with the old id.
set -euo pipefail

usage() { echo "usage: $0 <path/to/AuthKey_KEYID.p8> [--key-id ID] [--issuer-id UUID]" >&2; exit 2; }

[ $# -ge 1 ] || usage
key_path=$1; shift
key_id=""
issuer_id=""
while [ $# -gt 0 ]; do
  case $1 in
    --key-id) [ $# -ge 2 ] || usage; key_id=$2; shift 2 ;;
    --issuer-id) [ $# -ge 2 ] || usage; issuer_id=$2; shift 2 ;;
    *) usage ;;
  esac
done

[ -r "$key_path" ] || { echo "cannot read $key_path" >&2; exit 1; }
key_path=$(cd "$(dirname "$key_path")" && pwd)/$(basename "$key_path")

if [ -z "$key_id" ]; then
  [[ $(basename "$key_path") =~ ^AuthKey_([A-Z0-9]{10})\.p8$ ]] \
    || { echo "cannot read the key id from the file name; pass --key-id" >&2; exit 1; }
  key_id=${BASH_REMATCH[1]}
fi
[[ $key_id =~ ^[A-Z0-9]{10}$ ]] || { echo "key id must be 10 upper-case letters or digits" >&2; exit 1; }
if [ -n "$issuer_id" ] && ! [[ $issuer_id =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
  echo "issuer id must be a lower-case UUID" >&2; exit 1
fi

# An App Store Connect key is a PKCS#8 P-256 key. Only the public half is inspected.
head -n 1 "$key_path" | grep -qx -- '-----BEGIN PRIVATE KEY-----' \
  || { echo "$key_path is not a PKCS#8 PEM private key" >&2; exit 1; }
openssl pkey -in "$key_path" -pubout 2>/dev/null | openssl pkey -pubin -noout -text 2>/dev/null \
  | grep -q 'prime256v1' || { echo "$key_path is not a P-256 key" >&2; exit 1; }

cd "$(dirname "$0")/.."
# eas-cli evaluates app.config.ts, whose plugins resolve from node_modules.
[ -d node_modules/expo-router ] || { echo "dependencies missing: run pnpm install in wallet/ first" >&2; exit 1; }
eas() { npx -y eas-cli@latest "$@"; }

node -e 'JSON.parse(require("fs").readFileSync("eas.json", "utf8")).submit.production.ios.ascAppId' 2>/dev/null \
  || { echo "eas.json has no submit.production.ios section" >&2; exit 1; }
eas whoami >/dev/null 2>&1 ||{ echo "not logged in to EAS: run npx eas-cli@latest login, or set EXPO_TOKEN" >&2; exit 1; }

# The value goes on eas-cli's command line (eas env:set has no file or stdin input), so it is
# visible to this user's processes for the second the command runs.
eas env:set --name ASC_API_KEY_P8 --value "$(cat "$key_path")" --type string --visibility secret \
  --scope project --environment production --non-interactive >/dev/null
echo "ASC_API_KEY_P8 set in the EAS production environment (secret)"

KEY_ID=$key_id ISSUER_ID=$issuer_id node -e '
const fs = require("fs");
const file = "eas.json";
const json = JSON.parse(fs.readFileSync(file, "utf8"));
const ios = json.submit.production.ios;
ios.ascApiKeyId = process.env.KEY_ID;
if (process.env.ISSUER_ID) ios.ascApiKeyIssuerId = process.env.ISSUER_ID;
fs.writeFileSync(file, JSON.stringify(json, null, 2) + "\n");
'
echo "eas.json submit.production.ios.ascApiKeyId = $key_id${issuer_id:+, ascApiKeyIssuerId = $issuer_id}"
echo "Commit eas.json so the submit job uses the new key id."
