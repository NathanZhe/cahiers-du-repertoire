"""Write data/han.json: traditional -> simplified characters for search, limited to characters the catalogue uses.
Needs opencc-python-reimplemented (its TSCharacters table)."""
import json, os, opencc
base = os.path.join(os.path.dirname(opencc.__file__), 'dictionary')
used = set(open('data/site.json', encoding='utf-8').read() + open('data/alt.json', encoding='utf-8').read())
pairs = {}
for line in open(os.path.join(base, 'TSCharacters.txt'), encoding='utf-8'):
    a, b = line.rstrip('\n').split('\t')[:2]
    b = b.split(' ')[0]
    if a != b and len(a) == len(b) == 1 and ord(a) < 0x10000 and ord(b) < 0x10000 and b in used:
        pairs[a] = b
json.dump([''.join(pairs), ''.join(pairs.values())], open('data/han.json', 'w', encoding='utf-8'), ensure_ascii=False)
print(len(pairs))
