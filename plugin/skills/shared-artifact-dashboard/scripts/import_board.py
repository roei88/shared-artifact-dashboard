"""Copy the data of one board into another, new and private one. Nothing is written to the board you copy from.

    py import_board.py make <dumps> <out> [--assets map.json]     makes out/index.html + out/import.json: publish both on the new board, open it, press "Import"
    py import_board.py check <dumps> <new dumps> [--assets map.json]     after it: every document of the first board is in the second, unchanged

<dumps>: a folder with items.jsonl, log.jsonl, releases.jsonl and projects.jsonl, one document per line as `db_list` gives them.
--assets: {"<id of a file in the old board>": "<its id in the new one>"}, because a copied file gets a new id. The order of work: references/moving.md.
"""  # noqa: E501

import argparse
import json
import os
import re
import sys

import board_config  # noqa: F401 - checks the version of Python and turns a missing file into one line

COLS = ("projects", "releases", "items", "log")  # what a task points at comes before it
FILE_ID = re.compile(r"(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])")
PAGE = """<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Import</title></head>
<body style="font:16px/1.5 system-ui;padding:16px"><button id="go" style="font:inherit;padding:10px 18px">Import</button><p id="m">Ready. Documents that are already here stay as they are.</p><script>
document.getElementById('go').onclick=async function(){this.disabled=true;const m=document.getElementById('m'),db=await claude.use('db');if(!db){m.textContent='No database: declare the capability first';return}
const docs=await (await fetch('import.json')).json(),bad=[];let n=0,i=0;const wait=t=>new Promise(r=>setTimeout(r,t));
async function work(){while(i<docs.length){const x=docs[i++];for(let k=0;;k++){try{const r=db.collection(x.c).doc(x.id);if(!(await r.get()).exists)await r.set(x.d);break}catch(e){if(k>5){bad.push(x.c+'/'+x.id+' '+(e.code||e.message));break}await wait(1500*(k+1))}}m.textContent=(++n)+' of '+docs.length}}
await Promise.all([work(),work(),work()]);m.textContent='Done: '+(docs.length-bad.length)+', failed: '+bad.length+' '+bad.slice(0,5).join('; ')}
</script></body></html>
"""


def read(folder, ids):
    """-> [(collection, id, data)], with the ids of files turned into the new ones"""
    out = []
    for c in COLS:
        path = os.path.join(folder, c + ".jsonl")
        if c == "projects" and not os.path.exists(path):
            continue
        with open(path, encoding="utf-8-sig") as f:
            for n, line in enumerate(f, 1):
                if not line.strip():
                    continue
                try:
                    doc = json.loads(line)
                    out.append(
                        (c, doc["id"], json.loads(FILE_ID.sub(lambda m: ids.get(m[0], m[0]), json.dumps(doc["data"]))))
                    )
                except (ValueError, KeyError, TypeError):
                    sys.exit(f"{path}, line {n}: not a document of db_list (id and data)")
    return out


def files_of(docs):
    return {i for c, _, d in docs if c == "items" for i in FILE_ID.findall(json.dumps(d.get("files") or []))}


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("do", choices=("make", "check"))
    ap.add_argument("dumps")
    ap.add_argument("other", help="make: the folder to write. check: the dumps of the new board")
    ap.add_argument("--assets")
    a = ap.parse_args()
    ids = board_config.read_json(a.assets) if a.assets else {}
    docs = read(a.dumps, ids)
    missing = files_of(docs) - set(ids.values())
    if missing:
        sys.exit(
            f"{len(missing)} files have no id in the new board: copy them there first and give --assets. {', '.join(sorted(missing)[:3])}"
        )
    if a.do == "check":
        new = {(c, i): d for c, i, d in read(a.other, {})}
        bad = [f"{c}/{i}" for c, i, d in docs if new.get((c, i)) != d]
        print(f"{len(docs) - len(bad)} of {len(docs)} documents are the same")
        sys.exit("DIFFERENT OR MISSING: " + ", ".join(bad[:20]) if bad else 0)
    os.makedirs(a.other, exist_ok=True)
    with open(os.path.join(a.other, "index.html"), "w", encoding="utf-8", newline="") as f:
        f.write(PAGE)
    with open(os.path.join(a.other, "import.json"), "w", encoding="utf-8", newline="") as f:
        json.dump([{"c": c, "id": i, "d": d} for c, i, d in docs], f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(docs)} documents in {a.other}")


if __name__ == "__main__":
    main()
