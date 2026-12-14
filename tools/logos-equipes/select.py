# choix final : logo du site officiel s'il a un fond transparent, assez grand, et la même forme que le logo connu
# (Leaguepedia) ; sinon Leaguepedia. Planche des logos retenus, sur la pastille de l'app.
import sys, json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(__file__))
BASE = sys.argv[1]
from score import trim  # noqa (score.py refait ses feuilles : rapide)
scored = json.load(open(os.path.join(BASE, 'scored.json')))
lp = json.load(open(os.path.join(BASE, 'lp.json')))
teams = {t['page']: t for t in json.load(open(os.path.join(BASE, 'teams.json')))}
over = json.load(open(os.path.join(BASE, 'overrides.json'))) if os.path.exists(os.path.join(BASE, 'overrides.json')) else {}

def norm(im, n=40):
    t, _ = trim(im.convert('RGBA'))
    if t is None: return None
    w, h = t.size; s = max(w, h)
    c = Image.new('RGBA', (s, s), (0, 0, 0, 0)); c.paste(t, ((s - w) // 2, (s - h) // 2), t)
    return np.asarray(c.resize((n, n), Image.LANCZOS)).astype(float) / 255

def sim(a, b):
    A, B = norm(a), norm(b)
    if A is None or B is None: return 0, 0
    ma, mb = A[..., 3] > 0.4, B[..., 3] > 0.4
    iou = (ma & mb).sum() / max(1, (ma | mb).sum())
    both = ma & mb
    if both.sum() < 20: return iou, 0
    ga = (A[..., :3].mean(2))[both]; gb = (B[..., :3].mean(2))[both]
    corr = np.corrcoef(ga, gb)[0, 1] if ga.std() > 0.02 and gb.std() > 0.02 else 1 - abs(ga.mean() - gb.mean()) * 3
    return iou, corr

out = {}
for p, t in teams.items():
    L = lp.get(p); lim = Image.open(L['file']) if L else None
    pick = None
    for c in (scored.get(p) or {}).get('cands', []):
        if c['score'] < 6 or not c.get('transp') or min(c['w'], c['h']) < 64 or c.get('asp', 9) > 2.2: continue
        if lim is None: continue
        iou, corr = sim(Image.open(c['file']), lim)
        c['iou'], c['corr'] = round(float(iou), 2), round(float(corr), 2)
        if iou >= 0.72 and corr >= 0.55: pick = c; break
    o = over.get(p)
    if o == 'lp': pick = None
    elif isinstance(o, int): pick = scored[p]['cands'][o]
    out[p] = {'src': 'site' if pick else 'lp', 'file': pick['file'] if pick else (L and L['file']), 'url': pick['url'] if pick else (L and L['desc']),
              'site': (scored.get(p) or {}).get('final') or t.get('web') or '', 'siteErr': (scored.get(p) or {}).get('err', '')}
json.dump(out, open(os.path.join(BASE, 'final.json'), 'w'), indent=1)
print('site officiel', sum(1 for v in out.values() if v['src'] == 'site'), '/ leaguepedia', sum(1 for v in out.values() if v['src'] == 'lp'))

# planche finale : pastille ronde sombre de l'app (40 px) ; vert = site officiel, gris = Leaguepedia
font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 11)
pages = sorted(teams, key=lambda p: (teams[p]['league'], p))
COLS, CW, RH = 8, 170, 92
sheet = Image.new('RGB', (COLS * CW, ((len(pages) + COLS - 1) // COLS) * RH), (22, 26, 30))
d = ImageDraw.Draw(sheet)
for i, p in enumerate(pages):
    x, y = (i % COLS) * CW, (i // COLS) * RH
    v = out[p]
    im = Image.open(v['file']).convert('RGBA'); t, _ = trim(im); t = t or im; t.thumbnail((44, 44), Image.LANCZOS)
    d.ellipse((x + 60, y + 6, x + 116, y + 62), fill=(42, 50, 56), outline=(120, 200, 90) if v['src'] == 'site' else (90, 96, 102), width=2)
    sheet.paste(t, (x + 88 - t.size[0] // 2, y + 34 - t.size[1] // 2), t)
    d.text((x + 6, y + 66), ('%d %s' % (i, p))[:27], fill=(220, 220, 220), font=font)
    d.text((x + 6, y + 78), teams[p]['league'], fill=(140, 150, 160), font=font)
sheet.save(os.path.join(BASE, 'final.png'))
