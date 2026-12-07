// Sélection des champions (1.6.65) : le moteur de Draft Lab (src/engine.js, evaluate) repris pour la partie en cours.
// Profils de compo et synergies : Draft Lab (renderer/draftlab.js). Winrates, face-à-face et builds : les parties
// classées Diamant+ lues par l'app du coach (API Riot, 30 derniers jours). Maîtrise : les parties du joueur dans l'app.
// Script classique (window.Draft), aussi chargé par les tests dans Node.
(function (root) {
  'use strict';
  const ORDER = ['e', 's', 'p', 'd', 'c'];
  const ARCH = { e: 'Engage', s: 'Split', p: 'Poke', d: 'Peeling', c: 'Catch' };
  const W = { comfort: 0.8, synergy: 1.2, pentagon: 8, clarity: 2.5, strength: 0.6, damage: 2.5, frontline: 2, engageTool: 1.2 };
  const LANES = ['T', 'J', 'M', 'A', 'S'];
  const ROLE_KEY = { T: 'TOP', J: 'JUNGLE', M: 'MIDDLE', A: 'BOTTOM', S: 'UTILITY' };
  const LANE_FR = { T: 'Top', J: 'Jungle', M: 'Mid', A: 'ADC', S: 'Support' };
  const FR_LANE = { Top: 'T', Jungle: 'J', Mid: 'M', ADC: 'A', Support: 'S' };
  const LANE_OPP = { T: ['T'], J: ['J'], M: ['M'], A: ['A', 'S'], S: ['S', 'A'] };
  const clamp = (lo, hi, v) => Math.max(lo, Math.min(hi, v));
  const rel = (a, b) => [0, 1, 0.5, -0.5, -1][(ORDER.indexOf(b) - ORDER.indexOf(a) + 5) % 5];
  const shrink = (n, k) => n / (n + k);
  const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const DL = () => root.DraftLabData || null;

  // ---------- données : parties classées Diamant+ ----------
  // settings : { matchups, builds, champs, champTags }. Renvoie un index par poste : { lanes: { T: { Champion: [victoires, parties] } }, tot, … }
  function model(settings) {
    const s = settings || {};
    const mu = s.matchups || {}, R = mu.roles || {}, B = s.builds || {};
    const lanes = {}, tot = {};
    const put = (o, c, w, g) => { const t = o[c] || (o[c] = [0, 0]); t[0] += w; t[1] += g; };
    for (const L of LANES) {
      const o = (lanes[L] = {});
      const r = R[ROLE_KEY[L]];
      // résumés d'avant la 1.6.65 : pas de victoires par champion (winrate inconnu, seulement la part de jeu)
      if (r && r.champs) for (const [c, g] of Object.entries(r.champs)) o[c] = r.wins ? [r.wins[c] || 0, g] : [g / 2, g, 1];
      if (L === 'A' && mu.pairs) for (const [k, [w, g]] of Object.entries(mu.pairs)) { const [a, b] = k.split('|'); put(o, a, w, g); put(o, b, g - w, g); }
      // builds : tous les champions du poste (même ceux sans duel compté, ex. un mage au bot)
      for (const [c, x] of Object.entries(B[ROLE_KEY[L]] || {})) if (!o[c] || o[c][2] || o[c][1] < x.g) o[c] = [x.w, x.g];
      tot[L] = Object.values(o).reduce((a, t) => a + t[1], 0) / 2;
    }
    const champs = s.champs || {};
    const names = {};
    for (const v of Object.values(champs)) names[v[0]] = v[1];
    return { lanes, tot, mu, builds: B, names, tags: s.champTags || {}, all: Object.values(champs).map(v => v[0]) };
  }
  const nameOf = (m, id) => m.names[id] || id;

  // winrate et part de jeu d'un champion à un poste
  function stat(m, id, L) {
    const t = m.lanes[L] && m.lanes[L][id];
    if (!t || !t[1]) return null;
    return { g: t[1], w: t[0], wr: t[2] ? null : (100 * t[0]) / t[1], pr: m.tot[L] ? (100 * t[1]) / m.tot[L] : 0 };
  }
  // winrate lissé pour le score (comme Draft Lab : ±4 points au plus autour de 50 %)
  function scoreWr(m, id, L) {
    const t = m.lanes[L] && m.lanes[L][id];
    if (!t || t[1] < 30 || t[2]) return null;
    return 50 + clamp(-4, 4, ((t[0] + 100) / (t[1] + 200)) * 100 - 50);
  }
  // face-à-face de a contre b au même poste (duels comptés) : { wr, n, edge }
  function laneEdge(m, a, b, L) {
    const pairs = L === 'A' ? m.mu.pairs : (m.mu.roles && m.mu.roles[ROLE_KEY[L]] || {}).pairs;
    const t = pairs && pairs[pairKey(a, b)];
    if (!t || !t[1]) return null;
    const wrA = (100 * (a < b ? t[0] : t[1] - t[0])) / t[1];
    return { wr: wrA, n: t[1], edge: (wrA - 50) * shrink(t[1], 250) };
  }

  // ---------- profils (pentagone de Draft Lab) ----------
  function profile(m, id, lane, extra) {
    const dl = DL();
    let base;
    if (dl) {
      const ch = { id };
      const t = m.tags[id];
      if (t) { const [tg, dm] = t.split('|'); ch.tags = tg ? tg.split(',') : []; ch.info = dm === 'M' ? { magic: 2, attack: 1 } : { magic: 1, attack: 2 }; }
      base = dl.profileFor(ch);
    } else base = { roles: [], e: 0, s: 0, c: 0, p: 0, d: 0, f: 0, dmg: 'P', scale: 2 };
    return Object.assign(base, { id, name: nameOf(m, id), lane: lane || '', wr: lane ? scoreWr(m, id, lane) : null, comfort: 0 }, extra || {});
  }

  // postes probables des champions (l'équipe d'en face n'annonce pas ses postes) : meilleure répartition
  function laneProb(m, id, L) {
    let tot = 0;
    for (const l of LANES) tot += (m.lanes[l][id] || [0, 0])[1];
    if (tot >= 20) return ((m.lanes[L][id] || [0, 0])[1] + 0.5) / (tot + 2.5);
    const dl = DL();
    const roles = dl ? dl.profileFor({ id }).roles || [] : [];
    const i = roles.indexOf(L);
    return i === 0 ? 0.6 : i > 0 ? 0.3 : 0.02;
  }
  function assignLanes(m, ids, free) {
    const lanes = (free || LANES).slice();
    let best = [], bestS = -Infinity;
    const used = new Set(), acc = [];
    const n = Math.min(ids.length, lanes.length);
    (function rec(i, sc) {
      if (i === n) { if (sc > bestS) { bestS = sc; best = acc.slice(); } return; }
      for (const L of lanes) {
        if (used.has(L)) continue;
        used.add(L); acc.push(L);
        rec(i + 1, sc + Math.log(laneProb(m, ids[i], L)));
        acc.pop(); used.delete(L);
      }
    })(0, 0);
    return ids.map((id, i) => best[i] || '');
  }

  // ---------- évaluation (Draft Lab, evaluate) ----------
  function teamStats(team) {
    const s = { e: 0, s: 0, c: 0, p: 0, d: 0, f: 0, ap: 0, ad: 0, n: team.length };
    for (const c of team) {
      for (const k of ORDER) s[k] += c[k] || 0;
      s.f += c.f || 0;
      if (c.dmg === 'M') s.ap += 1; else if (c.dmg === 'P') s.ad += 1; else { s.ap += 0.5; s.ad += 0.5; }
    }
    return s;
  }
  function shares(s) {
    const t = ORDER.reduce((a, k) => a + s[k], 0);
    return t ? Object.fromEntries(ORDER.map(k => [k, s[k] / t])) : null;
  }
  const teamShares = team => (team.length ? shares(teamStats(team)) : null);
  const dominant = sh => (sh ? ORDER.reduce((a, b) => (sh[a] >= sh[b] ? a : b)) : null);
  const clarity = sh => (sh ? Math.max(0, (Math.max(...ORDER.map(k => sh[k])) - 0.2) * 1.25) : 0);
  function damagePenalty(s) {
    if (s.n < 3) return 0;
    const ap = s.ap / Math.max(1e-9, s.ap + s.ad);
    return ap < 0.15 || ap > 0.85 ? -W.damage * (s.n / 5) : 0;
  }
  const frontPenalty = s => (s.n >= 4 && s.f < 3 ? -W.frontline : 0);
  const engagePenalty = s => (s.n >= 4 && s.e + s.c < 3 ? -W.engageTool : 0);

  function evaluate(m, blue, red) {
    const B = teamStats(blue), R = teamStats(red);
    const sb = shares(B), sr = shares(R);
    const f = {};
    if (sb && sr) {
      let adv = 0;
      for (const i of ORDER) for (const j of ORDER) adv += sb[i] * sr[j] * rel(i, j);
      f.pentagon = adv * W.pentagon * (Math.min(B.n, R.n) / 5);
    }
    f.clarity = (clarity(sb) * (B.n / 5) - clarity(sr) * (R.n / 5)) * W.clarity;
    // force du champion : seulement tant que son vis-à-vis n'est pas choisi (ensuite le face-à-face compte)
    const free = (t, them) => t.filter(c => c.wr != null && !(c.lane && them.some(o => o.lane && LANE_OPP[c.lane].includes(o.lane))));
    f.strength = (free(blue, red).reduce((a, c) => a + c.wr - 50, 0) - free(red, blue).reduce((a, c) => a + c.wr - 50, 0)) * W.strength;
    let lane = 0;
    for (const a of blue) for (const b of red) {
      if (!a.lane || a.lane !== b.lane) continue;
      const e = laneEdge(m, a.id, b.id, a.lane);
      if (e) lane += e.edge;
    }
    f.lanes = lane;
    const dl = DL();
    if (dl) f.synergy = clamp(-6, 6, (dl.teamSynergy(blue).total - dl.teamSynergy(red).total) * W.synergy);
    f.comfort = clamp(-5, 5, (blue.reduce((a, c) => a + (c.comfort || 0), 0) - red.reduce((a, c) => a + (c.comfort || 0), 0)) * W.comfort);
    f.damage = damagePenalty(B) - damagePenalty(R);
    f.front = frontPenalty(B) - frontPenalty(R);
    f.engage = engagePenalty(B) - engagePenalty(R);
    const total = Object.values(f).reduce((a, v) => a + (v || 0), 0);
    return { wr: +clamp(25, 75, 50 + total).toFixed(1), f, dom: [dominant(sb), dominant(sr)] };
  }

  // maîtrise d'un champion (Draft Lab, comfortPts) : parties et victoires du joueur
  function comfortPts(e) {
    if (!e || !e.g) return 0;
    const wr = (e.w / e.g) * 100;
    const base = e.g >= 30 ? 2 : e.g >= 15 ? 1.5 : e.g >= 6 ? 1 : e.g >= 2 ? 0.4 : 0.2;
    return Math.max(0, +(base + clamp(-1, 1, (wr - 50) / 10) * 0.7 * Math.min(e.g, 30) / 30).toFixed(2));
  }

  // ---------- la sélection en cours ----------
  // cs : { mine: [{ champ, hover, lane, me }], theirs: [{ champ }], bans: [ids] } (src/champselect.js)
  // opts : { lane (poste du joueur si le client ne le donne pas), pool: { Champion: { g, w } }, poolOnly, query, n }
  function analyse(settings, cs, opts) {
    opts = opts || {};
    const m = model(settings);
    const me = (cs.mine || []).find(x => x.me) || {};
    const myLane = me.lane || opts.lane || 'M';
    // alliés : postes donnés par le client (classée), sinon estimés
    const allyRaw = (cs.mine || []).filter(x => !x.me && (x.champ || x.hover));
    const allyIds = allyRaw.map(x => x.champ || x.hover);
    const freeLanes = LANES.filter(L => L !== myLane && !allyRaw.some(x => x.lane === L));
    const guess = assignLanes(m, allyRaw.filter(x => !x.lane || x.lane === myLane).map(x => x.champ || x.hover), freeLanes);
    let gi = 0;
    const allies = allyRaw.map((x, i) => profile(m, allyIds[i], x.lane && x.lane !== myLane ? x.lane : guess[gi++], { locked: !!x.champ }));
    // équipe d'en face : postes connus pendant la partie (API de la partie), sinon estimés
    const enemyRaw = (cs.theirs || []).filter(x => x.champ);
    const enemyIds = enemyRaw.map(x => x.champ);
    const knownE = enemyRaw.filter(x => x.lane).map(x => x.lane);
    const guessE = assignLanes(m, enemyRaw.filter(x => !x.lane).map(x => x.champ), LANES.filter(L => !knownE.includes(L)));
    let ge = 0;
    const enemies = enemyRaw.map(x => profile(m, x.champ, x.lane || guessE[ge++]));
    const pool = opts.pool || {};
    const taken = new Set([...allyIds, ...enemyIds, ...(cs.bans || [])]);
    const base = evaluate(m, allies, enemies);
    const opp = enemies.find(e => e.lane === myLane) || null;
    const oppBot = myLane === 'A' || myLane === 'S' ? enemies.find(e => e.lane === (myLane === 'A' ? 'S' : 'A')) || null : null;
    const dl = DL();
    const score = id => {
      const c = profile(m, id, myLane, { comfort: comfortPts(pool[id]), me: true });
      const ev = evaluate(m, allies.concat([c]), enemies);
      const why = [];
      const vs = opp ? laneEdge(m, id, opp.id, myLane) : null;
      if (vs && vs.n >= 20) why.push({ k: vs.wr >= 50 ? 'up' : 'down', t: `Contre ${opp.name} : ${vs.wr.toFixed(1).replace('.', ',')}\u00a0%`, n: vs.n });
      const sy = dl && allies.length ? dl.synergyWith(c, allies).list[0] : null;
      if (sy && sy.v >= 0.7) why.push({ k: 'syn', t: `${sy.title} avec ${sy.with.name}` });
      if (pool[id] && pool[id].g) why.push({ k: 'pool', t: `Toi : ${pool[id].g} partie${pool[id].g > 1 ? 's' : ''}, ${Math.round((100 * pool[id].w) / pool[id].g)}\u00a0%` });
      const ed = ev.dom[1];
      const ca = ORDER.reduce((a, b) => (c[b] > c[a] ? b : a));
      if (ed && enemies.length >= 2 && rel(ca, ed) > 0 && why.length < 3) why.push({ k: 'comp', t: `${ARCH[ca]} contre une compo ${ARCH[ed]}` });
      return { id, name: c.name, wr: ev.wr, delta: +(ev.wr - base.wr).toFixed(1), st: stat(m, id, myLane), vs, why, mine: pool[id] || null, f: ev.f, dmg: c.dmg };
    };
    // candidats : champions joués à ce poste en Diamant+ (au moins 0,5 % des parties) et champions du joueur
    let ids;
    const q = String(opts.query || '').trim().toLowerCase();
    if (q) ids = m.all.filter(id => (id.toLowerCase().includes(q) || nameOf(m, id).toLowerCase().includes(q)));
    else {
      const meta = Object.entries(m.lanes[myLane]).filter(([, t]) => t[1] >= 60 && m.tot[myLane] && (100 * t[1]) / m.tot[myLane] >= 0.5).map(([id]) => id);
      const mineIds = Object.keys(pool).filter(id => pool[id].g > 0);
      ids = opts.poolOnly ? mineIds : [...new Set(meta.concat(mineIds))];
      if (!ids.length) ids = m.all.filter(id => laneProb(m, id, myLane) >= 0.3);
    }
    const list = ids.filter(id => !taken.has(id)).map(score).sort((a, b) => b.wr - a.wr || (b.st ? b.st.g : 0) - (a.st ? a.st.g : 0));
    const mine = me.champ || me.hover || null;
    const meProf = mine ? profile(m, mine, myLane, { comfort: comfortPts(pool[mine]), me: true }) : null;
    const team = meProf ? allies.concat([meProf]) : allies;
    const cur = meProf ? evaluate(m, team, enemies) : base;
    // face-à-face de chaque lane (côté de mon équipe), quand les deux champions sont connus
    const lanes = {};
    for (const a of team) for (const b of enemies) if (a.lane && a.lane === b.lane) { const e = laneEdge(m, a.id, b.id, a.lane); if (e && e.n >= 20) lanes[a.lane] = +(e.wr - 50).toFixed(1); }
    return {
      lane: myLane, ranked: !!me.lane, base: base.wr, wr: cur.wr, mine, locked: !!me.champ,
      allies, enemies, team, lanes, shares: [teamShares(team), teamShares(enemies)], opp, oppBot, picks: list.slice(0, opts.n || 6), count: list.length,
      data: { games: (m.mu && m.mu.games) || 0, builds: !!Object.keys(m.builds).length }
    };
  }

  // tier d'un champion à son poste (winrate et part de jeu en Diamant+)
  function tier(st) {
    if (!st || st.g < 60 || st.wr === null) return '';
    const v = st.wr - 50 + Math.min(1.5, Math.log10(1 + st.pr) * 0.8);
    return v >= 2.5 ? 'S+' : v >= 1.5 ? 'S' : v >= 0.6 ? 'A' : v >= -0.4 ? 'B' : v >= -1.4 ? 'C' : 'D';
  }

  root.Draft = { analyse, evaluate, teamShares, ORDER, model, stat, laneEdge, assignLanes, comfortPts, tier, profile, LANES, ROLE_KEY, LANE_FR, FR_LANE, ARCH };
})(typeof window !== 'undefined' ? window : globalThis);
