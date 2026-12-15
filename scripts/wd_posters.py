"""Film posters from Wikidata P3383 (film poster), matched by Douban ID (P4529). Writes build/posters.json {douban_id: commons_file}"""
import json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from wikidata_util import sparql, v
r = sparql('SELECT ?db ?poster WHERE { ?f wdt:P4529 ?db ; wdt:P3383 ?poster }')
out = {}
for b in r:
    out.setdefault(v(b, 'db'), v(b, 'poster').rsplit('/', 1)[-1])
import urllib.parse
out = {k: urllib.parse.unquote(x) for k, x in out.items()}
json.dump(out, open(sys.argv[1] if len(sys.argv) > 1 else 'build/posters.json', 'w'), ensure_ascii=False)
print(len(out), 'posters')
