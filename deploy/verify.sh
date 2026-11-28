#!/usr/bin/env bash
# Verify the exact deployed frontend bytes, including content-addressed URLs.
set -euo pipefail
base=${1:?Usage: verify.sh https://example.com or http://127.0.0.1:3211}
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
base=${base%/}/mafia/
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
js="ui.$(sha256sum "$root/transport/ui/ui.js" | cut -c1-16).js"
css="ui.$(sha256sum "$root/transport/ui/ui.css" | cut -c1-16).css"
fetch(){ curl -fsS --max-time 15 --retry 1 --retry-connrefused -H 'Cache-Control: no-cache' "$@"; }
fetch -D "$work/headers" -o "$work/index.html" "$base"
grep -Fq 'MAFIA v0.9.0' "$work/index.html"
grep -Fq "/mafia/$js" "$work/index.html"
grep -Fq "/mafia/$css" "$work/index.html"
grep -qiE '^cache-control:.*(no-store|no-cache)' "$work/headers"
fetch -o "$work/ui.js" "$base$js"
fetch -o "$work/ui.css" "$base$css"
cmp -s "$work/ui.js" "$root/transport/ui/ui.js"
cmp -s "$work/ui.css" "$root/transport/ui/ui.css"
fetch "$base"api/state | node -e 'let s="";process.stdin.on("data",x=>s+=x);process.stdin.on("end",()=>{if(JSON.parse(s).state!==null)process.exit(1)})'
echo "Verified $base: v0.9.0 HTML, cache headers, hashed JS/CSS bytes, API"
