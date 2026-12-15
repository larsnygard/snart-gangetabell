#!/usr/bin/env bash
# Deploy Lille Gangetabell → https://snart.com/gangetabell
# Statisk prosjekt: ingen build — rsync av prosjektmappa med ekskluderingar.
set -euo pipefail

cd "$(dirname "$0")"

APP="gangetabell"
HOST="proisp"

# Versjons-einskap: sw.js cache-tagg må følgje js/version.js (lås i test_pwa.js).
node -e "
const v=require('fs').readFileSync('js/version.js','utf8').match(/APP_VERSION\s*=\s*'([\d.]+)'/)[1];
const w=require('fs').readFileSync('sw.js','utf8').match(/APP_VERSION\s*=\s*'([\d.]+)'/)[1];
if(v!==w){console.error('FEIL: sw.js APP_VERSION ('+w+') != js/version.js ('+v+')');process.exit(1)}
console.log('versjon', v);
"

DEST="$(ssh -o BatchMode=yes "$HOST" "readlink -f \"\$HOME/www/$APP\" 2>/dev/null || echo \"\$HOME/www/$APP\"")"
ssh "$HOST" "mkdir -p '$DEST'"

rsync -az --delete --exclude-from="$(git rev-parse --show-toplevel)/.rsync-exclude" \
  "$(git rev-parse --show-toplevel)/" "$HOST":"$DEST"/

# Varnish cacher index.html — PURGE frå sjølve verten (internet-PURGE = 401/405).
echo -n "Varnish-purge /$APP/ -> "
ssh -o BatchMode=yes "$HOST" \
  "curl -s -o /dev/null -w \"%{http_code}\n\" -X PURGE \"https://snart.com/$APP/\""

# Verifiser: koda (406 = Varnish-avslag = appen er DØD for vanlege nettlesarar).
for p in "" css/style.css js/main.js sw.js manifest.json icons/icon-512.png; do
  printf '  GET /%s -> ' "$p"
  curl -s -o /dev/null -w "%{http_code}\n" "https://snart.com/$APP/$p"
done

echo
echo "Deployed to: https://snart.com/$APP/"
echo "  remote:    $DEST"
echo "  files:     $(ssh "$HOST" "find '$DEST' -type f | wc -l")"
