# Logos d'équipes embarqués dans l'app (1.6.83) : renderer/teams/*.webp et renderer/teams.js, plus sources.json
# (pour le document de référence). Entrées : dossier de travail des autres scripts (teams.json, final.json, lp.json,
# extras.json, lp-extra.json). Usage : python3 build.py <dossier de travail> <dépôt>
import sys, os, json, re, unicodedata
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from score import trim

WORK, REPO = sys.argv[1], sys.argv[2]
LJ = lambda n: json.load(open(os.path.join(WORK, n)))
teams = LJ('teams.json'); final = LJ('final.json'); lp = LJ('lp.json')
extras = LJ('extras.json') if os.path.exists(os.path.join(WORK, 'extras.json')) else []
lpx = LJ('lp-extra.json') if extras else {}
TIER = {'LEC': 1, 'LCK': 1, 'LPL': 1, 'LCS': 1}
OUT = os.path.join(REPO, 'renderer', 'teams')
os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))

def slug(s): return re.sub(r'[^a-z0-9]+', '-', unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()).strip('-')[:60]
def key(s): return re.sub(r'[^a-z0-9]', '', ''.join(c for c in unicodedata.normalize('NFKD', str(s or '')) if not unicodedata.combining(c)).lower())

def tone(im):
    a = np.asarray(im).astype(float)
    m = a[..., 3] > 128
    if not m.any(): return [0, 0]
    lum = (0.0722 * a[..., 2] + 0.7152 * a[..., 1] + 0.2126 * a[..., 0])[m].mean()
    ys, xs = np.where(a[..., 3] > 24)
    return [1 if lum < 80 else 0, 1 if (xs.max() - xs.min() + 1) / (ys.max() - ys.min() + 1) > 1.45 else 0]

rows = []
for t in teams:
    v = final[t['page']]
    rows.append(dict(t, tier=TIER.get(t['league'], 2), file=v['file'], src=v['src'], url=v['url'], site=v['site'] or t.get('web') or ''))
for t in extras:
    L = lpx[t['page']]
    rows.append(dict(t, tier=3, file=L['file'], src='lp', url=L['desc'], site=''))

files, keys, sources = {}, {}, []
used = set()
for r in rows:
    s = slug(r['page'])
    while s in used: s += '-2'
    used.add(s)
    im = Image.open(r['file']).convert('RGBA'); t, _ = trim(im); t = t or im
    if max(t.size) > 128 or min(t.size) < 64: t.thumbnail((128, 128), Image.LANCZOS) if max(t.size) > 128 else None
    if max(t.size) < 96:  # petite icône : agrandie à 96 px (affichée en 34 px au plus)
        k = 96 / max(t.size); t = t.resize((max(1, round(t.size[0] * k)), max(1, round(t.size[1] * k))), Image.LANCZOS)
    t.save(os.path.join(OUT, s + '.webp'), 'WEBP', quality=90, method=6)
    files[s] = tone(t)
    r['slug'] = s
    sources.append({k: r.get(k, '') for k in ('page', 'short', 'league', 'slug', 'src', 'url', 'site', 'names', 'last')})

order = sorted(rows, key=lambda r: (r['tier'], -int((r.get('last') or '0000').replace('-', '')[:8] or 0)))
clash = []
for field in ('names', 'short'):
    for r in order:
        for n in (r['names'] if field == 'names' else [r['short']]):
            k = key(n)
            if not k: continue
            if k in keys and keys[k] != r['slug']: clash.append((n, keys[k], r['slug'])); continue
            keys[k] = r['slug']

js = ('// Généré par tools/logos-equipes/build.py : ne pas modifier à la main.\n'
      '// Logos des équipes embarqués (1.6.83) : f = { fichier : [fond clair (logo sombre), large] }, k = { nom ou sigle simplifié : fichier }\n'
      'window.TEAM_LOGOS = ' + json.dumps({'f': files, 'k': dict(sorted(keys.items()))}, ensure_ascii=False, separators=(',', ':')) + ';\n')
open(os.path.join(REPO, 'renderer', 'teams.js'), 'w').write(js)
json.dump(sorted(sources, key=lambda x: (x['league'], x['page'])), open(os.path.join(REPO, 'tools', 'logos-equipes', 'sources.json'), 'w'), ensure_ascii=False, indent=1)
size = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
print('logos', len(files), 'clés', len(keys), 'poids %.0f Ko' % (size / 1024), 'sombres', sum(v[0] for v in files.values()), 'larges', sum(v[1] for v in files.values()))
for c in clash: print('doublon', c)
