"""Use Douban director credits ("中文名 English Name") + IMDb ids to give every director an English name and a verified Wikidata QID.
Inputs: build/raw.json, build/douban_*.tsv (subject_id, imdb, 'zh en|zh en'), build/qids_prev.json (name->qid from earlier passes)
Output: build/douban_result.json {name: {en, qid|None, status}}"""
import json, sys, os, re, glob, time, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wikidata_util import sparql, v, qid
from opencc import OpenCC
t2s = OpenCC('t2s').convert
def norm(s): return re.sub(r"[\s·・\.\-‐,'’]", '', t2s(s or '')).lower()
import unicodedata
def fold(s): return ''.join(c for c in unicodedata.normalize('NFKD', norm(s)) if not unicodedata.combining(c))
raw = json.load(open('build/raw.json')); prev = json.load(open('build/qids_prev.json'))
rows = {}
for p in sorted(glob.glob('build/douban_*.tsv')):
    for line in open(p, encoding='utf-8'):
        parts = line.rstrip('\n').split('\t')
        if len(parts) < 2: continue
        sid, imdb = parts[0], parts[1]
        pairs = []
        for item in (parts[2] if len(parts) > 2 else '').split('|'):
            item = item.strip()
            if not item: continue
            m = re.match(r'^(.*?[　-鿿가-힯][^A-Za-zÀ-ÿ]*?)\s+([A-Za-zÀ-ÿ].*)$', item)
            if m: pairs.append((m.group(1).strip(), m.group(2).strip()))
            else:  # Latin-only name repeated ("Nicolas Humbert Nicolas Humbert")
                w = item.split(); h = len(w) // 2
                pairs.append((' '.join(w[:h]), ' '.join(w[h:])) if len(w) % 2 == 0 and w[:h] == w[h:] else (item, item))
        rows[sid] = {'imdb': None if imdb == '-' else imdb, 'pairs': pairs}
films_by_dir = collections.defaultdict(list)
for f in raw['films']:
    for d in f['dirs']: films_by_dir[d].append(f)
# Wikidata: films by IMDb id -> director QIDs + labels
imdbs = sorted({r['imdb'] for r in rows.values() if r['imdb']})
wdf = collections.defaultdict(set)
for i in range(0, len(imdbs), 200):
    vals = ' '.join(f'"{x}"' for x in imdbs[i:i+200])
    for b in sparql(f'SELECT ?i ?d WHERE {{ VALUES ?i {{{vals}}} ?f wdt:P345 ?i ; wdt:P57 ?d }}'):
        wdf[v(b, 'i')].add(qid(v(b, 'd')))
    time.sleep(1)
allq = sorted({q for s in wdf.values() for q in s} | set(prev.values()))
labels = collections.defaultdict(set)
for i in range(0, len(allq), 250):
    vals = ' '.join(f'wd:{x}' for x in allq[i:i+250])
    for b in sparql(f'SELECT ?d ?l WHERE {{ VALUES ?d {{{vals}}} {{?d rdfs:label ?l}} UNION {{?d skos:altLabel ?l}} UNION {{?d wdt:P1559 ?l}} }}'):
        labels[qid(v(b, 'd'))].add(fold(v(b, 'l')))
    time.sleep(1)
out = {}
for name, films in films_by_dir.items():
    hits = []
    for f in films:
        r = rows.get(f['db'] or '')
        if not r: continue
        for zh, en in r['pairs']:
            if norm(zh) == norm(name) or fold(en) == fold(name): hits.append((en, r['imdb']))
    if not hits:
        if any(rows.get(f['db'] or '') for f in films): out[name] = {'en': None, 'qid': None, 'status': 'douban_name_mismatch'}
        continue
    en = collections.Counter(h[0] for h in hits).most_common(1)[0][0]
    cands = set()
    for _, im in hits:
        for q in wdf.get(im, ()):
            if fold(en) in labels[q]: cands.add(q)
    p = prev.get(name)
    if p and fold(en) in labels[p]: out[name] = {'en': en, 'qid': p, 'status': 'verified'}
    elif len(cands) == 1: out[name] = {'en': en, 'qid': cands.pop(), 'status': 'new_qid' if not p else 'qid_corrected', 'old': p}
    elif p: out[name] = {'en': en, 'qid': None, 'status': 'qid_unconfirmed', 'old': p}
    else: out[name] = {'en': en, 'qid': None, 'status': 'en_only'}
json.dump(out, open('build/douban_result.json', 'w'), ensure_ascii=False, indent=0)
print(collections.Counter(x['status'] for x in out.values()))
