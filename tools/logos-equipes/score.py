# note chaque candidat (forme, fond transparent, taille, place dans la page) ; planche de contrôle
import sys, json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFont
BASE = sys.argv[1] if len(sys.argv) > 1 else ''
W = {'img-header': 5, 'svg-inline-header': 5, 'img-logo': 3, 'svg-inline': 3, 'touch': 3, 'manifest': 3, 'icon': 2, 'favicon': 1, 'og': 0}

def trim(im):
    a = np.asarray(im)
    alpha = a[..., 3]
    if (alpha < 250).mean() > 0.02:  # fond transparent
        ys, xs = np.where(alpha > 16)
        if not len(xs): return None, {}
        return im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)), {'transp': 1}
    rgb = a[..., :3].astype(int)
    border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
    bg = np.median(border, axis=0)
    uni = (np.abs(border - bg).sum(1) < 30).mean()
    if uni > 0.9:
        m = np.abs(rgb - bg).sum(2) > 40
        ys, xs = np.where(m)
        if not len(xs): return None, {}
        return im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)), {'transp': 0, 'bg': [int(x) for x in bg]}
    return im, {'transp': 0, 'photo': 1}

def score(c):
    im = Image.open(c['file']).convert('RGBA')
    t, info = trim(im)
    if t is None: return -99, info
    w, h = t.size
    asp = w / h
    s = W.get(c['kind'], 0)
    s += 2 if min(w, h) >= 96 else 1 if min(w, h) >= 48 else -3 if min(w, h) < 36 else 0
    s += 2 if 0.6 <= asp <= 1.7 else 0 if asp <= 3 else -4
    s += 2 if info.get('transp') else 0
    if info.get('photo'): s -= 6
    if c['kind'] == 'og' and not (0.7 <= asp <= 1.4): s -= 5
    q = np.asarray(t.convert('RGB').quantize(64)).ravel()
    ncol = (np.bincount(q, minlength=64) > q.size * 0.004).sum()
    if ncol > 40: s -= 3
    info.update(w=w, h=h, asp=round(asp, 2), ncol=int(ncol))
    return s, info

def main():
    scr = json.load(open(os.path.join(BASE, 'scrape.json')))
    lp = json.load(open(os.path.join(BASE, 'lp.json')))
    teams = {t['page']: t for t in json.load(open(os.path.join(BASE, 'teams.json')))}
    best = {}
    for r in scr:
        sc = []
        for c in r['cands']:
            s, info = score(c)
            sc.append(dict(c, score=s, **info))
        sc.sort(key=lambda c: -c['score'])
        best[r['page']] = {'final': r['final'], 'err': r['err'], 'cands': sc}
    json.dump(best, open(os.path.join(BASE, 'scored.json'), 'w'), indent=1)

    # planche : nom | 4 meilleurs candidats officiels (n° et note) | Leaguepedia
    try: font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 13)
    except Exception: font = ImageFont.load_default()
    def thumb(fn, sz=64):
        im = Image.open(fn).convert('RGBA'); t, _ = trim(im)
        if t is None: t = im
        t.thumbnail((sz, sz))
        return t
    pages = sorted(teams, key=lambda p: (teams[p]['league'], p))
    rows = [p for p in pages]
    PER = 40
    for k in range(0, len(rows), PER):
        chunk = rows[k:k + PER]
        sheet = Image.new('RGB', (1100, 78 * len(chunk)), (18, 22, 26))
        d = ImageDraw.Draw(sheet)
        for i, p in enumerate(chunk):
            y = i * 78
            d.text((8, y + 8), '%d. %s' % (k + i, p[:30]), fill=(230, 230, 230), font=font)
            d.text((8, y + 28), '%s · %s' % (teams[p]['league'], teams[p]['short']), fill=(150, 160, 170), font=font)
            b = best.get(p)
            if b:
                for j, c in enumerate(b['cands'][:5]):
                    if c['score'] < -50: continue
                    x = 260 + j * 130
                    tb = thumb(c['file']); sheet.paste((40, 48, 54), (x, y + 6, x + 68, y + 74)); sheet.paste(tb, (x + 2 + (64 - tb.size[0]) // 2, y + 8 + (64 - tb.size[1]) // 2), tb)
                    d.text((x + 72, y + 10), '#%d' % j, fill=(195, 236, 127), font=font)
                    d.text((x + 72, y + 28), '%s' % c['kind'][:8], fill=(150, 160, 170), font=font)
                    d.text((x + 72, y + 46), 's%d' % c['score'], fill=(150, 160, 170), font=font)
            else:
                d.text((260, y + 30), '(pas de site)', fill=(120, 120, 120), font=font)
            if lp.get(p):
                x = 1000; tb = thumb(lp[p]['file']); sheet.paste((40, 48, 54), (x, y + 6, x + 68, y + 74)); sheet.paste(tb, (x + 2 + (64 - tb.size[0]) // 2, y + 8 + (64 - tb.size[1]) // 2), tb)
            d.line((0, y + 77, 1100, y + 77), fill=(40, 46, 52))
        sheet.save(os.path.join(BASE, 'sheet-%d.png' % (k // PER)))
    print('feuilles', (len(rows) + PER - 1) // PER)


if __name__ == "__main__":
    main()
