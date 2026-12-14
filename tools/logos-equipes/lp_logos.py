# logos Leaguepedia (repli) : « <page>logo square.png », puis profile / std, puis l'image de la fiche ; 256 px, PNG
import sys, json, os, time, re, io, requests
from PIL import Image
TEAMS, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
API = 'https://lol.fandom.com/api.php'
H = {'User-Agent': 'CoachingLoL/1 (logos des equipes)'}
teams = json.load(open(TEAMS))
last = [0]
def api(params):
    for a in range(5):
        w = last[0] + 1.1 - time.time()
        if w > 0: time.sleep(w)
        last[0] = time.time()
        r = requests.get(API, params=params, headers=H, timeout=30)
        if r.status_code in (429, 503): time.sleep(8 * (a + 1)); continue
        j = r.json()
        if 'error' in j and 'ratelimit' in json.dumps(j['error']).lower(): time.sleep(8 * (a + 1)); continue
        return j
    raise RuntimeError('rate limit')
def slug(s): return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')[:60]
def files_for(t):
    out = []
    for n in [t['page']] + [x for x in t['names'] if x != t['page']]:
        out += [n + 'logo square.png', n + 'logo profile.png', n + 'logo std.png']
    if t.get('image'): out.append(t['image'].replace('_', ' '))
    return out
found = {}
def ask(files):
    files = [f for f in dict.fromkeys(files) if f not in found]
    for i in range(0, len(files), 50):
        j = api({'action': 'query', 'format': 'json', 'prop': 'imageinfo', 'iiprop': 'url|size', 'iiurlwidth': '256', 'titles': '|'.join('File:' + f for f in files[i:i + 50])})
        norm = {n['to']: n['from'] for n in j.get('query', {}).get('normalized', [])}
        for pg in j.get('query', {}).get('pages', {}).values():
            ii = (pg.get('imageinfo') or [None])[0]
            f = norm.get(pg['title'], pg['title']).replace('File:', '', 1).replace('_', ' ')
            found[f] = ii
ask([f for t in teams for f in files_for(t)[:1]] + [t['image'].replace('_', ' ') for t in teams if t.get('image')])
ask([f for t in teams if not any(found.get(x) for x in files_for(t)) for f in files_for(t)])
res = {}
for t in teams:
    hit = next((f for f in files_for(t) if found.get(f)), None)
    if not hit: res[t['page']] = None; print('SANS', t['page']); continue
    ii = found[hit]
    url = ii.get('thumburl') or ii['url']
    r = requests.get(url + ('&' if '?' in url else '?') + 'format=original', headers=H, timeout=30)
    im = Image.open(io.BytesIO(r.content)).convert('RGBA')
    fn = os.path.join(OUT, slug(t['page']) + '.png'); im.save(fn)
    res[t['page']] = {'file': fn, 'name': hit, 'url': ii['url'], 'desc': 'https://lol.fandom.com/wiki/File:' + hit.replace(' ', '_'), 'w': im.size[0], 'h': im.size[1]}
json.dump(res, open(os.path.join(OUT, '..', 'lp.json'), 'w'), indent=1)
print('ok', sum(1 for v in res.values() if v), '/', len(res))
