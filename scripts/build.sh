#!/usr/bin/env bash
# Rebuild data/lookup.json from the 总表 xlsx. Usage: scripts/build.sh /path/to/手册好导演总表-YYYY-MM-DD.xlsx
# Wikidata results are cached in build/ ; delete build/ to refetch everything.
set -euo pipefail
cd "$(dirname "$0")/.."
X="$1"; mkdir -p build
python3 -I scripts/export_xlsx.py "$X" build/raw.json
[ -f build/wd.json ] || python3 -I scripts/wikidata.py build/raw.json build/wd.json
python3 -I scripts/match_directors.py build/raw.json build/wd.json build/dirmap.json
python3 -I scripts/wd_by_name.py build/raw.json build/dirmap.json build/byname.json
python3 -I scripts/build_data.py build/raw.json build/wd.json build/dirmap.json build/byname.json data/lookup.json "$X"
python3 -I scripts/data_patch.py   # 审计修正（scripts/audit_fixes.json），并重写 site.json、stats.json
cp js/match.js data/lookup.json extension/
