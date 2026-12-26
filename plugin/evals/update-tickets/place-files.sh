#!/usr/bin/env bash
set -eu
skill="$(cd "$(dirname "$0")/../../skills/shared-artifact-dashboard" && pwd)"
cp "$skill/assets/board.config.example.json" board.config.json
# the form db_list saves: one document per line, with its version
# a Python that runs: on Windows "python3" can be a link to the store
for py in python3 python py; do "$py" -c '' 2>/dev/null && break; done
"$py" - "$skill/assets/sample-data" <<'P'
import glob, json, os, sys
for col in ('items', 'log', 'releases'):
    with open(col + '.jsonl', 'w', encoding='utf-8') as out:
        for f in sorted(glob.glob(os.path.join(sys.argv[1], col, '*.json'))):
            with open(f, encoding='utf-8') as h:
                doc = {'id': os.path.basename(f)[:-5], 'data': json.load(h), 'version': 1, 'updatedAt': '2026-01-10T09:00:01Z'}
            out.write(json.dumps(doc, ensure_ascii=False) + '\n')
P
