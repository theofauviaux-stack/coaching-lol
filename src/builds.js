// Builds et runes (1.6.65) : comptés dans les parties classées Diamant+ que la collecte des Counterpicks lit déjà
// (API Riot, match-v5), par champion et par poste, sur les 30 derniers jours.
//  - style de build (crit, on-hit, létalité, AP, bruiser, tank, enchanteur…) d'après les objets finis du joueur
//    (catégorie de chaque objet tirée de ses tags Data Dragon) ;
//  - pour chaque style : objets les plus pris, bottes, page de runes la plus jouée (rune par rune), victoires ;
//  - sorts d'invocateur les plus pris.
// Comptes par tranches de 3 jours (fichier builds.json, réécrit toutes les 5 min) : assez fin pour la fenêtre de 30 jours.
const fs = require('fs');
const path = require('path');

const DAY_MS = 86400000;
const BUCKET_DAYS = 3;
const WINDOW_DAYS = 30;
const MIN_ITEMS = 2; // objets finis pour reconnaître un style
const CHAMP_MIN = 30; // parties d'un champion à un poste pour le garder dans le résumé
const STYLE_MIN = 15;
const STYLES = { crit: 'Crit', onhit: 'On-hit', leta: 'Létalité', ap: 'AP', bruiser: 'Bruiser', ad: 'AD', tank: 'Tank', enchant: 'Enchanteur', autre: 'Autre' };

// catégorie d'un objet Data Dragon : 'boots' (bottes améliorées), un style pour un objet fini, sinon null
function itemCategory(it) {
  if (!it || !it.gold) return null;
  const tags = new Set(it.tags || []);
  const gold = it.gold.total || 0;
  if (tags.has('Boots')) return gold >= 900 ? 'boots' : null;
  if (gold < 2200 || (it.into && it.into.length) || tags.has('Consumable') || tags.has('Trinket') || !it.gold.purchasable) return null;
  const dmg = tags.has('Damage'), tanky = tags.has('Health') || tags.has('Armor') || tags.has('SpellBlock');
  // enchanteur : objets de support (régénération de mana, sans dégâts physiques), avant l'AP qu'ils donnent parfois
  if (tags.has('ManaRegen') && !dmg && gold <= 2500 && !tags.has('MagicPenetration')) return 'enchant';
  if (tags.has('CriticalStrike')) return 'crit';
  if (dmg && tags.has('Health') && !tags.has('AttackSpeed')) return 'bruiser'; // Couperet noir, Hydre titanesque, Sterak…
  if (tags.has('OnHit') || (tags.has('AttackSpeed') && !tags.has('SpellDamage'))) return 'onhit';
  if (tags.has('SpellDamage')) return tags.has('AttackSpeed') ? 'onhit' : 'ap';
  if (tags.has('ArmorPenetration')) return 'leta';
  if (dmg && (tags.has('LifeSteal') || tags.has('SpellVamp') || tanky)) return 'bruiser';
  if (dmg) return 'ad';
  if (tanky) return 'tank';
  if (tags.has('AbilityHaste') || tags.has('ManaRegen')) return 'enchant';
  return 'autre';
}

// le build d'un joueur dans une partie : style, objets finis (ordre des emplacements), bottes, runes, sorts
function readBuild(p, itemCat) {
  const items = [p.item0, p.item1, p.item2, p.item3, p.item4, p.item5].map(Number).filter(x => x > 0);
  const done = items.filter(id => { const c = itemCat(id); return c && c !== 'boots'; });
  if (done.length < MIN_ITEMS) return null;
  const n = {};
  for (const id of done) { const c = itemCat(id); n[c] = (n[c] || 0) + 1; }
  const best = Math.max(...Object.values(n));
  const style = itemCat(done.find(id => n[itemCat(id)] === best)); // à égalité : le premier objet de l'inventaire
  const boots = items.find(id => itemCat(id) === 'boots') || null;
  const st = (p.perks && p.perks.styles) || [];
  const prim = st.find(x => x.description === 'primaryStyle') || st[0] || {};
  const sec = st.find(x => x.description === 'subStyle') || st[1] || {};
  const sh = (p.perks && p.perks.statPerks) || {};
  const runes = [];
  if (prim.style) runes.push('P' + prim.style);
  if (sec.style) runes.push('S' + sec.style);
  for (const s of (prim.selections || []).concat(sec.selections || [])) if (s && s.perk) runes.push(String(s.perk));
  if (sh.offense) runes.push('o' + sh.offense);
  if (sh.flex) runes.push('f' + sh.flex);
  if (sh.defense) runes.push('d' + sh.defense);
  const su = [p.summoner1Id, p.summoner2Id].map(Number).filter(Boolean).sort((a, b) => a - b).join('|');
  return { style, items: done, boots, runes, su };
}

const dayIndex = t => Math.floor(t / DAY_MS);
const bucketOf = t => String(Math.floor(dayIndex(t) / BUCKET_DAYS));

class BuildStore {
  // opts : dir, itemCat(id) → catégorie, runeTrees() → { arbre: [[ids rangée 0], [rangée 1], [2], [3]] }, now
  constructor(opts) {
    this.dir = opts.dir;
    this.itemCat = opts.itemCat;
    this.runeTrees = opts.runeTrees || (() => ({}));
    this.now = opts.now || Date.now;
    this.dirty = false;
    try { this.data = JSON.parse(fs.readFileSync(this.file(), 'utf8')); } catch (e) { this.data = null; }
    if (!this.data || typeof this.data.b !== 'object') this.data = { v: 1, b: {} };
    this.prune();
  }
  file() { return path.join(this.dir, 'builds.json'); }
  firstBucket() { return Math.floor((dayIndex(this.now()) - WINDOW_DAYS + 1) / BUCKET_DAYS); }
  prune() { const f = this.firstBucket(); for (const k of Object.keys(this.data.b)) if (Number(k) < f) { delete this.data.b[k]; this.dirty = true; } }
  save(force) {
    if (!this.dirty || (!force && this.now() - (this.savedAt || 0) < 5 * 60e3)) return;
    this.dirty = false;
    this.savedAt = this.now();
    try { fs.mkdirSync(this.dir, { recursive: true }); fs.writeFileSync(this.file() + '.tmp', JSON.stringify(this.data)); fs.renameSync(this.file() + '.tmp', this.file()); } catch (e) { /* disque plein : plus tard */ }
  }

  // une partie classée lue par la collecte (déjà filtrée : solo/duo, pas de remake)
  add(m, champOf) {
    const info = m && m.info;
    if (!info || info.queueId !== 420 || !Array.isArray(info.participants) || (info.gameDuration || 0) < 900) return 0;
    const t = Number(info.gameCreation);
    if (!t || Number(bucketOf(t)) < this.firstBucket()) return 0;
    const B = this.data.b[bucketOf(t)] || (this.data.b[bucketOf(t)] = {});
    let n = 0;
    for (const p of info.participants) {
      const role = p.teamPosition;
      const c = champOf(p);
      if (!role || !c) continue;
      const b = readBuild(p, this.itemCat);
      if (!b) continue;
      const R = B[role] || (B[role] = {});
      const C = R[c] || (R[c] = { g: 0, w: 0, s: {}, u: {} });
      C.g++; if (p.win) C.w++;
      const S = C.s[b.style] || (C.s[b.style] = { g: 0, w: 0, i: {}, b: {}, r: {} });
      S.g++; if (p.win) S.w++;
      for (const id of b.items) S.i[id] = (S.i[id] || 0) + 1;
      if (b.boots) S.b[b.boots] = (S.b[b.boots] || 0) + 1;
      for (const k of b.runes) S.r[k] = (S.r[k] || 0) + 1;
      if (b.su) { const u = C.u[b.su] || (C.u[b.su] = [0, 0]); u[0]++; if (p.win) u[1]++; }
      n++;
    }
    if (n) this.dirty = true;
    return n;
  }

  // résumé : { rôle: { champion: { g, w, su: [[a, b], %], st: [{ k, g, w, it: [[id, %]], bo: [id, %], pg }] } } }
  summary() {
    this.prune();
    const merged = {};
    const addTo = (o, src) => { for (const [k, v] of Object.entries(src)) o[k] = (o[k] || 0) + v; };
    for (const B of Object.values(this.data.b)) for (const [role, R] of Object.entries(B)) for (const [c, C] of Object.entries(R)) {
      const M = ((merged[role] = merged[role] || {})[c] = merged[role][c] || { g: 0, w: 0, s: {}, u: {} });
      M.g += C.g; M.w += C.w;
      for (const [k, [g, w]] of Object.entries(C.u)) { const u = M.u[k] || (M.u[k] = [0, 0]); u[0] += g; u[1] += w; }
      for (const [k, S] of Object.entries(C.s)) {
        const T = M.s[k] || (M.s[k] = { g: 0, w: 0, i: {}, b: {}, r: {} });
        T.g += S.g; T.w += S.w; addTo(T.i, S.i); addTo(T.b, S.b); addTo(T.r, S.r);
      }
    }
    const trees = this.runeTrees() || {};
    const pct = (n, d) => Math.round(1000 * n / Math.max(1, d)) / 10;
    const top = (o, k) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, k);
    const out = {};
    for (const [role, R] of Object.entries(merged)) {
      for (const [c, M] of Object.entries(R)) {
        if (M.g < CHAMP_MIN) continue;
        const sus = top(Object.fromEntries(Object.entries(M.u).map(([k, v]) => [k, v[0]])), 1);
        const st = Object.entries(M.s).filter(([, S]) => S.g >= Math.max(STYLE_MIN, 0.1 * M.g)).sort((a, b) => b[1].g - a[1].g).slice(0, 3)
          .map(([k, S]) => ({ k, g: S.g, w: S.w, it: top(S.i, 6).map(([id, n]) => [Number(id), pct(n, S.g)]), bo: top(S.b, 1).map(([id, n]) => [Number(id), pct(n, S.g)])[0] || null, pg: page(S.r, S.g, trees) }));
        if (!st.length) continue;
        (out[role] = out[role] || {})[c] = { g: M.g, w: M.w, su: sus.length ? [sus[0][0].split('|').map(Number), pct(sus[0][1], M.g)] : null, st };
      }
    }
    return out;
  }
}

// page de runes la plus jouée, rune par rune : arbre principal, clé de voûte, 3 runes, arbre secondaire, 2 runes, 3 fragments
function page(r, games, trees) {
  const cnt = k => r[k] || 0;
  const best = (keys) => keys.slice().sort((a, b) => cnt(b) - cnt(a))[0];
  const ofKind = p => Object.keys(r).filter(k => k[0] === p);
  const P = best(ofKind('P')), S = best(ofKind('S').filter(k => k.slice(1) !== (P || '').slice(1)));
  const tp = P && trees[P.slice(1)], ts = S && trees[S.slice(1)];
  if (!tp) return null;
  const rows = tp.map(ids => best(ids.map(String)));
  const sec = ts ? ts.slice(1).map(ids => best(ids.map(String))).filter(k => cnt(k) > 0).sort((a, b) => cnt(b) - cnt(a)).slice(0, 2) : [];
  const shard = p => { const k = best(ofKind(p)); return k ? Number(k.slice(1)) : null; };
  return { p: Number(P.slice(1)), k: Number(rows[0]), kp: Math.round(1000 * cnt(rows[0]) / Math.max(1, games)) / 10, pr: rows.slice(1).map(Number), s: S ? Number(S.slice(1)) : null, sr: sec.map(Number), sh: [shard('o'), shard('f'), shard('d')] };
}

module.exports = { BuildStore, itemCategory, readBuild, page, STYLES, CHAMP_MIN, STYLE_MIN };
