# Logos des sites officiels : candidats (logo du header, svg inline, apple-touch-icon, manifest, icônes, og:image)
import sys, json, re, os, io, hashlib, subprocess, concurrent.futures as cf
from urllib.parse import urljoin, urlparse
import requests
from bs4 import BeautifulSoup
from PIL import Image

TEAMS, OUT = sys.argv[1], sys.argv[2]
UA = {'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
      'Accept-Language': 'fr,en;q=0.8'}
os.makedirs(OUT, exist_ok=True)

def slug(s): return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')[:60]

def get(url, **kw):
    return requests.get(url, headers=UA, timeout=20, allow_redirects=True, **kw)

def to_img(data, ctype, url):
    head = data[:400].lstrip().lower()
    if b'<svg' in head or ctype and 'svg' in ctype or url.lower().split('?')[0].endswith('.svg'):
        p = subprocess.run(['rsvg-convert', '-h', '256', '--keep-aspect-ratio'], input=data, capture_output=True, timeout=30)
        if p.returncode or not p.stdout: return None
        data = p.stdout
    try:
        im = Image.open(io.BytesIO(data))
        if getattr(im, 'n_frames', 1) > 1 and im.format == 'ICO':
            im = max((im.ico.getimage(s) for s in im.ico.sizes()), key=lambda x: x.size[0])
        elif im.format == 'ICO':
            im = im.ico.getimage(max(im.ico.sizes()))
        return im.convert('RGBA')
    except Exception:
        return None

def candidates(base, html):
    s = BeautifulSoup(html, 'html.parser')
    out = []
    def add(u, kind, hint=''):
        if not u or u.startswith('data:') and 'svg' not in u[:30]: return
        out.append((kind, urljoin(base, u.strip()), hint))
    headerish = lambda el: any(p.name in ('header', 'nav') or re.search(r'header|navbar|nav|brand|logo', ' '.join(p.get('class') or []) + ' ' + (p.get('id') or ''), re.I) for p in el.parents if getattr(p, 'name', None))
    for l in s.find_all('link', href=True):
        rel = ' '.join(l.get('rel') or []).lower()
        if 'apple-touch-icon' in rel: add(l['href'], 'touch', l.get('sizes', ''))
        elif 'icon' in rel or 'mask-icon' in rel: add(l['href'], 'icon', l.get('sizes', ''))
        elif 'manifest' in rel: add(l['href'], 'manifest')
    for m in s.find_all('meta'):
        if (m.get('property') or m.get('name') or '').lower() in ('og:image', 'twitter:image') and m.get('content'): add(m['content'], 'og')
    for im in s.find_all('img'):
        src = im.get('src') or im.get('data-src') or ''
        if not src and im.get('srcset'): src = im['srcset'].split(',')[0].split()[0]
        meta = ' '.join([src, im.get('alt') or '', ' '.join(im.get('class') or []), im.get('id') or '', ' '.join(' '.join(p.get('class') or []) for p in list(im.parents)[:3] if getattr(p, 'get', None))])
        if re.search(r'logo|brand', meta, re.I): add(src, 'img-header' if headerish(im) else 'img-logo', meta[:120])
    n = 0
    for sv in s.find_all('svg'):
        meta = ' '.join([' '.join(sv.get('class') or []), sv.get('id') or '', sv.get('aria-label') or '', ' '.join(' '.join(p.get('class') or []) + ' ' + (p.get('id') or '') for p in list(sv.parents)[:3] if getattr(p, 'get', None))])
        if re.search(r'logo|brand', meta, re.I) and len(str(sv)) > 300 and n < 3:
            n += 1
            svg = str(sv)
            if 'xmlns=' not in svg: svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"', 1)
            out.append(('svg-inline' + ('-header' if headerish(sv) else ''), 'inline:' + hashlib.md5(svg.encode()).hexdigest()[:8], svg))
    return out

def work(t):
    res = {'page': t['page'], 'web': t['web'], 'final': '', 'err': '', 'cands': []}
    d = os.path.join(OUT, slug(t['page'])); os.makedirs(d, exist_ok=True)
    try:
        r = get(t['web'])
        res['final'] = r.url
        if r.status_code >= 400: res['err'] = 'HTTP %d' % r.status_code
        html = r.text
    except Exception as e:
        res['err'] = type(e).__name__; return res
    cands = candidates(res['final'] or t['web'], html)
    # manifest → icônes
    more = []
    for kind, u, hint in cands:
        if kind == 'manifest':
            try:
                mj = get(u).json()
                for ic in mj.get('icons', []): more.append(('manifest', urljoin(u, ic.get('src', '')), ic.get('sizes', '')))
            except Exception: pass
    cands = [c for c in cands if c[0] != 'manifest'] + more
    cands.append(('favicon', urljoin(res['final'] or t['web'], '/favicon.ico'), ''))
    seen = set(); i = 0
    for kind, u, hint in cands:
        if u in seen or i >= 14: continue
        seen.add(u)
        try:
            if u.startswith('inline:'):
                data, ctype = hint.encode(), 'image/svg+xml'; hint = ''
            elif u.startswith('data:'):
                continue
            else:
                rr = get(u)
                if rr.status_code >= 400 or len(rr.content) > 4e6: continue
                data, ctype = rr.content, rr.headers.get('content-type', '')
            im = to_img(data, ctype, u)
            if im is None or min(im.size) < 16: continue
            i += 1
            fn = os.path.join(d, '%02d-%s.png' % (i, kind))
            im.save(fn)
            res['cands'].append({'kind': kind, 'url': u if not u.startswith('inline:') else res['final'] + ' (svg du site)', 'file': fn, 'w': im.size[0], 'h': im.size[1], 'hint': hint[:100]})
        except Exception as e:
            continue
    return res

teams = [t for t in json.load(open(TEAMS)) if t.get('web')]
results = []
with cf.ThreadPoolExecutor(10) as ex:
    for r in ex.map(work, teams):
        results.append(r)
        print(r['page'], '|', r['err'] or 'ok', '|', len(r['cands']), flush=True)
json.dump(results, open(os.path.join(OUT, '..', 'scrape.json'), 'w'), indent=1)
