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
const pseudo = p => (p ? (p.riotIdGameName && p.riotIdTagLine ? p.riotIdGameName + '#' + p.riotIdTagLine : p.riotId || p.summonerName || p.riotIdGameName || '') : '');
const cs10 = p => Math.floor(Number((p && p.scores && p.scores.creepScore) || 0) / 10) * 10;
const gameTime = snap => Number((snap && snap.gameData && snap.gameData.gameTime) || 0);


// duel de cartes : touche de la carte du milieu annulée par le joueur touché
const UNDO_MS = 4000; // la 3e touche attend 4 secondes avant de compter
const UNDO_KEY = 'Control+Shift+Z'; // raccourci global, seulement pendant la partie du duel
const UNDO_KEY_TEXT = 'Ctrl+Maj+Z';

// --------------------------------------------------------------------------- suivi d'un exercice
// opts : { target (cible de l'exercice, nombre ou « m:ss »), host (duo : a créé le salon), now (horloge, pour les tests) }
// update(snap) → { view, done, result } ; view : ce que montre la note à côté du jeu.
function tracker(id, opts = {}) {
  const d = byId(id);
  if (!d) throw new Error('Exercice inconnu.');
  let st = null;
  const reset = () => { st = { ms: [], last: 0, lastT: 0, hits: 0, undone: 0, pendingAt: null, pendingT: 0, deaths: null, hp: null, hitAt: -9, champ: '', names: null, done: false, result: null }; };
  const now = opts.now || Date.now;
  reset();
  const target = opts.target;
  function update(snap) {
    const t = gameTime(snap);
    if (t + 5 < st.lastT && !st.done) reset(); // practice tool remis à zéro
    st.lastT = t;
    const { ap, me, all } = mine(snap);
    if (me && me.championName) st.champ = me.championName;
    const opp = me ? all.find(p => p.team && p.team !== me.team) : null;
    if (me && opp) st.names = [pseudo(me), pseudo(opp)];
    const out = d.id === 'farm' ? farm(t, ap, me) : d.id === 'clear' ? clear(t, ap) : d.id === 'esquive' ? cartes(t, ap, me, opp) : d.id === 'mundo' ? mundo(t, snap, ap, me, opp) : duel(t, snap, me, opp);
    return Object.assign({ done: st.done, result: st.result, champion: st.champ }, out);
  }
  // fin de la partie avant le résultat : au duel de cartes, celui qui n'a pas été touché 3 fois a gagné
  // (et celui qui l'a été a perdu, même si les 4 secondes pour annuler la dernière touche n'étaient pas finies)
  function end() {
    if (st.done) return null;
    if (d.id === 'esquive' && st.names && st.lastT >= (d.start || 0) + 15) {
      if (st.hits >= 3) finish({ w: false, h: st.hits, x: st.undone, j: st.names, g: st.names[1], s: Math.round(st.pendingT || st.lastT) });
      else finish({ w: true, h: st.hits, x: st.undone, j: st.names, g: st.names[0], s: Math.round(st.lastT) });
      return st.result;
    }
    return null;
  }
  // duel de cartes : seules les cartes du bord comptent. Touché par celle du milieu, le joueur annule la touche
  // (Ctrl+Maj+Z ou le bouton de l'app). La 3e touche attend UNDO_MS avant de compter, le temps de l'annuler.
  function undo() {
    if (d.id !== 'esquive' || st.done || st.hits <= 0) return false;
    st.hits--;
    st.undone++;
    if (st.hits < 3) st.pendingAt = null;
    return true;
  }

  function finish(result) { st.done = true; st.result = Object.assign({ c: st.champ }, result); }
  // touche reçue : baisse de HP d'au moins 3 % (ou une mort), au plus une toutes les 0,4 s
  function hitCheck(t, ap, me) {
    const s = ap.championStats || {};
    const hp = Number(s.currentHealth), max = Number(s.maxHealth) || 1;
    const deaths = Number((me && me.scores && me.scores.deaths) || 0);
    if (st.deaths === null) st.deaths = deaths;
    let hit = false;
    if (st.hp !== null && st.hp - hp >= 0.03 * max && t - st.hitAt >= 0.4) hit = true;
    if (deaths > st.deaths) hit = true;
    if (hit) { st.hits++; st.hitAt = t; }
    st.hp = hp;
    st.deaths = Math.max(st.deaths, deaths);
    return hit;
  }
  const champOk = name => !d.champ || String(st.champ || '').replace(/[^a-z]/gi, '').toLowerCase().includes(d.champ.replace(/[^a-z]/gi, '').toLowerCase());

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

  // ----- duel de cartes (Twisted Fate) : le premier touché 3 fois a perdu (cartes du bord seulement)
  function cartes(t, ap, me, opp) {
    const go = d.start || 60;
    if (!st.done && t >= go) {
      hitCheck(t, ap, me);
      if (st.hits >= 3 && st.names) {
        if (st.pendingAt === null) { st.pendingAt = now(); st.pendingT = t; } else if (now() - st.pendingAt >= UNDO_MS) finish({ w: false, h: st.hits, x: st.undone, j: st.names, g: st.names[1], s: Math.round(st.pendingT) });
      }
    } else if (!st.done) { st.hp = Number((ap.championStats || {}).currentHealth); st.deaths = Number((me && me.scores && me.scores.deaths) || 0); }
    if (!st.done && t >= d.minutes * 60 && st.names) finish({ w: null, h: st.hits, x: st.undone, j: st.names, g: null, s: Math.round(t) });
    const r = st.result;
    const h = r ? r.h : st.hits;
    let status;
    if (r) status = r.w === false ? 'Perdu : touché 3 fois. Quittez la partie, l\'app de ton adversaire enregistre sa victoire.' : r.w ? `Gagné : touché ${r.h} fois.` : 'Égalité : 10 minutes sans vainqueur.';
    else if (!opp) status = 'Ton partenaire doit être dans l\'autre équipe.';
    else if (!champOk()) status = 'Ce duel se joue avec Twisted Fate, Q seulement.';
    else if (st.pendingAt !== null) status = `3e touche. Si c'était la carte du milieu : ${UNDO_KEY_TEXT} tout de suite pour l'annuler.`;
    else status = t < go ? `Un à chaque bout du même bush mid : c'est parti à ${mmss(go)}.` : `Duel en cours : seules les cartes du bord comptent. Touché par celle du milieu : ${UNDO_KEY_TEXT}.`;
    return {
      rows: [{ l: 'Chrono', v: mmss(t) }, { l: 'Touches reçues', v: h + ' / 3', k: h >= 2 ? 'ko' : '' }, st.undone ? { l: 'Cartes du milieu annulées', v: String(st.undone) } : { l: 'Adversaire', v: opp ? pseudo(opp).split('#')[0] : 'pas encore là' }],
      progress: Math.min(1, (r ? r.h : st.hits) / 3),
      status, k: r ? (r.w ? 'ok' : r.w === false ? 'ko' : '') : t >= go ? 'warn' : ''
    };
  }

  // ----- tennis de Mundo : le premier qui tue l'autre a gagné
  function mundo(t, snap, ap, me, opp) {
    if (!st.done) hitCheck(t, ap, me);
    if (!st.done && me && opp) {
      const evs = ((snap.events || {}).Events || []).slice().sort((a, b) => (a.EventTime || 0) - (b.EventTime || 0));
      for (const e of evs) {
        if (e.EventName !== 'ChampionKill') continue;
        if (isName(opp, e.VictimName)) { finish({ w: true, h: st.hits, j: st.names, g: st.names[0], s: Math.round(e.EventTime || t) }); break; }
        if (isName(me, e.VictimName)) { finish({ w: false, h: st.hits, j: st.names, g: st.names[1], s: Math.round(e.EventTime || t) }); break; }
      }
      if (!st.done && t >= d.minutes * 60) finish({ w: null, h: st.hits, j: st.names, g: null, s: Math.round(t) });
    }
    const r = st.result;
    let status;
    if (r) status = r.w === null ? 'Égalité : 15 minutes sans kill.' : r.w ? 'Gagné : tu as tué ton adversaire.' : 'Perdu : ton adversaire t\'a tué.';
    else if (!opp) status = 'Ton partenaire doit être dans l\'autre équipe.';
    else if (!champOk()) status = 'Ce tennis se joue avec Dr. Mundo, Q seulement.';
    else status = 'Chacun à un bout de la fosse du Baron. Le premier qui tue l\'autre a gagné.';
    return {
      rows: [{ l: 'Chrono', v: mmss(t) }, { l: 'Touches reçues', v: String(r ? r.h : st.hits) }, { l: 'Adversaire', v: opp ? pseudo(opp).split('#')[0] : 'pas encore là' }],
      progress: 0,
      status, k: r ? (r.w ? 'ok' : r.w === false ? 'ko' : '') : ''
    };
  }

  // ----- 1v1 : first blood, 100 CS ou première tower
  function duel(t, snap, me, opp) {
    const end = d.minutes * 60;
    if (!st.done && me && opp) {
      const evs = ((snap.events || {}).Events || []).slice().sort((a, b) => (a.EventTime || 0) - (b.EventTime || 0));
      for (const e of evs) {
        if (e.EventName === 'ChampionKill') {
          if (isName(opp, e.VictimName)) { finish(won(true, 'kill', e.EventTime || t, opp)); break; }
          if (isName(me, e.VictimName)) { finish(won(false, 'kill', e.EventTime || t, opp)); break; }
        }
        if (e.EventName === 'TurretKilled') {
          const turretTeam = /_T1_/.test(e.TurretKilled || '') ? 'ORDER' : /_T2_/.test(e.TurretKilled || '') ? 'CHAOS' : null;
          if (turretTeam) { finish(won(turretTeam !== me.team, 'tour', e.EventTime || t, opp)); break; }
        }
      }
      if (!st.done && (cs10(me) >= 100 || cs10(opp) >= 100)) finish(won(cs10(me) >= 100 && cs10(me) >= cs10(opp), 'cs', t, opp));
      if (!st.done && t >= end) finish(won(null, 'temps', t, opp));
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

  // résultat d'un duel : pseudos des deux joueurs (toi d'abord) et gagnant
  function won(w, how, s, opp) { return { w, how, s: Math.round(s), adv: opp.championName, j: st.names, g: w === null ? null : w ? st.names[0] : st.names[1] }; }

  return { update, end, undo, drill: d };
}

// liste gardée sur le serveur (ligne de course_progress « jeu-<exercice> ») : les 25 derniers essais
const KEEP = 25;
const rowId = id => 'jeu-' + id;
function addRun(cur, run) {
  const runs = [run].concat(((cur && cur.runs) || [])).slice(0, KEEP);
  return { runs };
}

module.exports = { DRILLS, byId, tracker, pace, runText, ficheValues, addRun, rowId, mmss, secs, KEEP, UNDO_MS, UNDO_KEY, UNDO_KEY_TEXT };
