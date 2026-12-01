'use strict';
// Exercices en jeu : l'app crée un practice tool dans le client LoL, le joueur choisit son champion, puis une
// note s'affiche à côté du jeu avec la consigne et les mesures prises en direct dans l'API officielle de la
// partie (https://127.0.0.1:2999/liveclientdata/allgamedata). Le résultat s'enregistre tout seul.
// Définitions et textes des résultats : renderer/drills.js (partagés avec l'interface).
const { DRILLS, byId, pace, runText, ficheValues, mmss, secs } = require('../renderer/drills');

// --------------------------------------------------------------------------- lecture de l'API de la partie
function mine(snap) {
  const ap = (snap && snap.activePlayer) || {};
  const all = (snap && snap.allPlayers) || [];
  const keys = [ap.riotId, ap.summonerName, ap.riotIdGameName].filter(Boolean);
  const me = all.find(p => keys.includes(p.riotId) || keys.includes(p.summonerName)) || (all.length === 1 ? all[0] : null);
  return { ap, me, all };
}
const nameKeys = p => (p ? [p.riotId, p.summonerName, p.riotIdGameName, String(p.riotId || '').split('#')[0]].filter(Boolean) : []);
const isName = (p, n) => !!n && nameKeys(p).includes(n);
const cs10 = p => Math.floor(Number((p && p.scores && p.scores.creepScore) || 0) / 10) * 10;
const gameTime = snap => Number((snap && snap.gameData && snap.gameData.gameTime) || 0);


// --------------------------------------------------------------------------- suivi d'un exercice
// opts : { target (cible de l'exercice, nombre ou « m:ss »), host (duo : a créé le salon) }
// update(snap) → { view, done, result } ; view : ce que montre la note à côté du jeu.
function tracker(id, opts = {}) {
  const d = byId(id);
  if (!d) throw new Error('Exercice inconnu.');
  let st = null;
  const reset = () => { st = { ms: [], last: 0, lastT: 0, hits: 0, deaths: null, hp: null, hitAt: -9, champ: '', done: false, result: null }; };
  reset();
  const target = opts.target;
  function update(snap) {
    const t = gameTime(snap);
    if (t + 5 < st.lastT && !st.done) reset(); // practice tool remis à zéro
    st.lastT = t;
    const { ap, me, all } = mine(snap);
    if (me && me.championName) st.champ = me.championName;
    const out = d.id === 'farm' ? farm(t, ap, me) : d.id === 'clear' ? clear(t, ap) : d.id === 'esquive' ? esquive(t, ap, me) : duel(t, snap, me, all);
    return Object.assign({ done: st.done, result: st.result, champion: st.champ }, out);
  }

  function finish(result) { st.done = true; st.result = Object.assign({ c: st.champ }, result); }

  // ----- farm : heure de chaque dizaine de CS, score à 10:00
  function farm(t, ap, me) {
    const goal = Number(target) || 0;
    const end = d.minutes * 60;
    const c = cs10(me);
    if (!st.done) {
      for (let m = st.last + 10; m <= c; m += 10) st.ms.push(Math.round(t));
      st.last = Math.max(st.last, c);
      if (t >= end) finish({ cs: st.last, ms: st.ms.slice(), t: goal || null, ok: goal ? st.last >= goal : null, at: goal && st.ms[goal / 10 - 1] !== undefined ? st.ms[goal / 10 - 1] : null });
    }
    const rep = goal ? pace(goal, Math.min(t, end), d.minutes) : null;
    const rows = [
      { l: 'Chrono', v: mmss(Math.min(t, end)) + ' / ' + mmss(end) },
      { l: 'CS', v: st.last ? st.last + ' et +' : '0', k: rep === null ? '' : st.last >= rep ? 'ok' : st.last + 9 < rep ? 'ko' : '' },
      rep === null ? null : { l: 'Repère', v: rep + ' CS' }
    ].filter(Boolean);
    const r = st.result;
    return {
      rows, progress: Math.min(1, t / end),
      status: r ? (r.ok === null ? `Terminé : ${r.cs} CS ou plus à 10:00.` : r.ok ? `Objectif atteint : ${goal} CS à ${mmss(r.at)}.` : `Objectif manqué : ${r.cs} CS à 10:00 (objectif ${goal}).`) : t < 30 ? 'Les minions spawn à 0:30 : va sur ta lane.' : goal ? `Objectif : ${goal} CS à 10:00.` : '',
      k: r ? (r.ok === false ? 'ko' : 'ok') : ''
    };
  }

  // ----- full clear : level 4 et HP restants
  function clear(t, ap) {
    const goal = secs(target);
    const lvl = Number(ap.level || 0);
    const st0 = ap.championStats || {};
    if (!st.done && lvl >= 4) finish({ s: Math.round(t), pv: st0.maxHealth ? Math.round(100 * st0.currentHealth / st0.maxHealth) : null, t: goal, ok: goal ? Math.round(t) <= goal : null });
    else if (!st.done && t >= 300) finish({ s: null, pv: null, t: goal, ok: false });
    const r = st.result;
    return {
      rows: [{ l: 'Chrono', v: mmss(r && r.s ? r.s : t) }, { l: 'Level', v: String(lvl || 1) }, goal ? { l: 'Objectif', v: 'level 4 avant ' + mmss(goal) } : null].filter(Boolean),
      progress: goal ? Math.min(1, t / goal) : Math.min(1, t / 240),
      status: r ? (r.s === null ? 'Pas de level 4 avant 5:00 : essai non validé.' : `Full clear en ${mmss(r.s)}, ${r.pv} % de HP.` + (r.ok === null ? '' : r.ok ? ' Objectif atteint.' : ' Objectif manqué.')) : t < 55 ? 'Les camps spawn à 0:55.' : 'Chrono en cours : 6 camps, sans back.',
      k: r ? (r.ok === false ? 'ko' : 'ok') : ''
    };
  }

  // ----- esquive à deux : touches reçues pendant sa manche
  function esquive(t, ap, me) {
    const goal = Number(target);
    const role = r => (r.host === 'esquive') === !!opts.host ? 'esquive' : 'lance';
    const cur = d.rounds.find(r => t >= r.from && t < r.to);
    const mineR = d.rounds.find(r => role(r) === 'esquive');
    const s = ap.championStats || {};
    const hp = Number(s.currentHealth), max = Number(s.maxHealth) || 1;
    const deaths = Number((me && me.scores && me.scores.deaths) || 0);
    if (st.deaths === null) st.deaths = deaths;
    if (!st.done && cur === mineR) {
      if (st.hp !== null && st.hp - hp >= 0.03 * max && t - st.hitAt >= 0.4) { st.hits++; st.hitAt = t; }
      if (deaths > st.deaths) { st.hits++; st.deaths = deaths; }
    }
    if (!st.done && t >= mineR.to) finish({ h: st.hits, t: Number.isFinite(goal) ? goal : null, ok: Number.isFinite(goal) ? st.hits <= goal : null });
    st.hp = hp;
    st.deaths = Math.max(st.deaths, deaths);
    const r = st.result;
    const next = d.rounds.find(x => t < x.from);
    let status;
    if (r) status = `Tu as reçu ${r.h} touche${r.h > 1 ? 's' : ''} en 90 s.` + (r.ok === null ? '' : r.ok ? ' Objectif atteint.' : ` Objectif : ${goal} au plus.`) + (t < d.rounds[d.rounds.length - 1].to ? ' Maintenant, lance tes spells sur ton partenaire.' : '');
    else if (cur) status = role(cur) === 'esquive' ? `Tu esquives : encore ${Math.ceil(cur.to - t)} s.` : `Tu lances tes spells sur ton partenaire : encore ${Math.ceil(cur.to - t)} s.`;
    else status = next ? `${role(next) === 'esquive' ? 'Tu esquives' : 'Tu lances tes spells'} à ${mmss(next.from)} : placez-vous dans la river.` : '';
    return {
      rows: [{ l: 'Chrono', v: mmss(t) }, { l: 'Ta manche', v: mmss(mineR.from) + ' à ' + mmss(mineR.to) }, { l: 'Touches reçues', v: String(r ? r.h : st.hits), k: Number.isFinite(goal) ? ((r ? r.h : st.hits) <= goal ? 'ok' : 'ko') : '' }],
      progress: Math.min(1, Math.max(0, (t - d.rounds[0].from) / (d.rounds[d.rounds.length - 1].to - d.rounds[0].from))),
      status, k: r ? (r.ok === false ? 'ko' : 'ok') : cur && role(cur) === 'esquive' ? 'warn' : ''
    };
  }

  // ----- 1v1 : first blood, 100 CS ou première tower
  function duel(t, snap, me, all) {
    const end = d.minutes * 60;
    const opp = me ? all.find(p => p.team && p.team !== me.team) : null;
    if (!st.done && me && opp) {
      const evs = ((snap.events || {}).Events || []).slice().sort((a, b) => (a.EventTime || 0) - (b.EventTime || 0));
      for (const e of evs) {
        if (e.EventName === 'ChampionKill') {
          if (isName(opp, e.VictimName)) { finish({ w: true, how: 'kill', s: Math.round(e.EventTime || t), adv: opp.championName }); break; }
          if (isName(me, e.VictimName)) { finish({ w: false, how: 'kill', s: Math.round(e.EventTime || t), adv: opp.championName }); break; }
        }
        if (e.EventName === 'TurretKilled') {
          const turretTeam = /_T1_/.test(e.TurretKilled || '') ? 'ORDER' : /_T2_/.test(e.TurretKilled || '') ? 'CHAOS' : null;
          if (turretTeam) { finish({ w: turretTeam !== me.team, how: 'tour', s: Math.round(e.EventTime || t), adv: opp.championName }); break; }
        }
      }
      if (!st.done && (cs10(me) >= 100 || cs10(opp) >= 100)) finish({ w: cs10(me) >= 100 && cs10(me) >= cs10(opp), how: 'cs', s: Math.round(t), adv: opp.championName });
      if (!st.done && t >= end) finish({ w: null, how: 'temps', s: Math.round(t), adv: opp.championName });
    }
    const r = st.result;
    const HOW = { kill: 'first blood', cs: '100 CS', tour: 'première tower', temps: '20 minutes sans vainqueur' };
    return {
      rows: [{ l: 'Chrono', v: mmss(t) }, { l: 'Tes CS', v: cs10(me) + ' et +' }, { l: 'Adversaire', v: opp ? (opp.championName || '?') + ' · ' + cs10(opp) + ' CS et +' : 'pas encore là' }],
      progress: Math.min(1, Math.max(cs10(me), opp ? cs10(opp) : 0) / 100),
      status: r ? (r.w === null ? 'Égalité : 20 minutes sans vainqueur.' : (r.w ? 'Victoire' : 'Défaite') + ' au ' + HOW[r.how] + ' (' + mmss(r.s) + ').') : !opp ? 'Ton partenaire doit être dans l\'autre équipe.' : 'First blood, 100 CS ou première tower.',
      k: r ? (r.w ? 'ok' : r.w === false ? 'ko' : '') : ''
    };
  }

  return { update, drill: d };
}

// liste gardée sur le serveur (ligne de course_progress « jeu-<exercice> ») : les 25 derniers essais
const KEEP = 25;
const rowId = id => 'jeu-' + id;
function addRun(cur, run) {
  const runs = [run].concat(((cur && cur.runs) || [])).slice(0, KEEP);
  return { runs };
}

module.exports = { DRILLS, byId, tracker, pace, runText, ficheValues, addRun, rowId, mmss, secs, KEEP };
