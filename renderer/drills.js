'use strict';
// Exercices en jeu (practice tool) : définitions et résultats, partagés par l'interface et le processus principal
// (le suivi en direct est dans src/drill.js). Les mesures viennent de l'API officielle de la partie ; elle donne
// les CS par dizaine (10, 20, 30…) : on note l'heure exacte de chaque dizaine.
const Drills = (() => {
  const mmss = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const secs = v => { const m = String(v === undefined || v === null ? '' : v).trim().match(/^(\d+):([0-5]\d)$/); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

  // Les exercices. bank : exercice de la Banque qui porte la cible et la fiche de séance.
  const DRILLS = [
    {
      id: 'farm', bank: 'cs10-perso', t: "Farm 10 minutes", duo: false, minutes: 10, icon: 'wheat',
      roles: ['Top', 'Mid', 'ADC'],
      resume: "Last hit pendant 10 minutes sur ta lane, dans le practice tool. L'app note l'heure de chaque dizaine de CS et ton score à 10:00.",
      note: ["Va sur ta lane avec ton champion principal.", "Last hit uniquement : garde tes spells pour le minion que tu allais rater.", "Ne clear pas la wave sans raison."]
    },
    {
      id: 'clear', bank: 'jungle-clear', t: "Full clear chronométré", duo: false, icon: 'clock',
      roles: ['Jungle'],
      resume: "Ton full clear (6 camps) dans le practice tool, sans leash. Le chrono s'arrête quand tu passes level 4, la fin d'un full clear.",
      note: ["Les camps spawn à 0:55 (Krugs et Gromp à 1:07).", "Commence par ton buff habituel et fais tes 6 camps sans back.", "Le chrono s'arrête au level 4."]
    },
    {
      id: 'esquive', bank: 'esquive-duo', t: "Duel de cartes (Twisted Fate)", duo: true, icon: 'target', champ: 'Twisted Fate', start: 60, minutes: 10,
      resume: "À deux dans le practice tool, chacun dans une équipe, tous les deux sur Twisted Fate avec seulement le Q. Un joueur à chaque bout du même bush mid : on peut en sortir un peu pour esquiver. Seules les cartes du bord comptent ; une touche de la carte du milieu s'annule avec Ctrl+Maj+Z. Le premier touché 3 fois a perdu.",
      note: ["Twisted Fate tous les deux, Q seulement.", "Un à chaque bout du même bush mid : sors un peu du bush pour esquiver.", "Seules les cartes du bord comptent. Touché par celle du milieu : Ctrl+Maj+Z.", "Le premier touché 3 fois a perdu. C'est parti à 1:00."]
    },
    {
      id: 'mundo', bank: 'mundo-tennis', t: "Tennis de Mundo", duo: true, icon: 'flame', champ: 'Mundo', minutes: 15,
      resume: "À deux dans le practice tool, chacun dans une équipe, tous les deux sur Dr. Mundo avec seulement le Q et un Cristal de rubis. Chacun à un bout de la fosse du Baron, comme au tennis : le premier qui tue l'autre a gagné.",
      note: ["Dr. Mundo tous les deux, Q seulement, 1 Cristal de rubis.", "Chacun à un bout de la fosse du Baron, comme au tennis.", "Le premier qui tue l'autre a gagné."]
    },
    {
      id: 'duel', bank: 'duel-1v1', t: "1v1 de lane", duo: true, icon: 'sword', minutes: 20,
      resume: "À deux sur la mid lane du practice tool, chacun dans une équipe. Règles du 1v1 : le premier qui fait first blood, 100 CS ou la première tower gagne.",
      note: ["Mid lane, chacun dans une équipe.", "Le premier à first blood, 100 CS ou la première tower gagne.", "Pas de cheats du practice tool."]
    }
  ];
  const byId = id => DRILLS.find(d => d.id === id) || null;

  // Repère de CS à un moment de la partie, pour un objectif à 10:00 (même courbe que le schéma de la Banque)
  const pace = (target, t, minutes = 10) => Math.max(0, Math.round(target * (t / 60 - 1) / (minutes - 1)));

  // --------------------------------------------------------------------------- résultats
  // une ligne lisible pour un essai enregistré
  function runText(id, r) {
    if (!r) return '';
    if (r.inc) return 'Interrompu';
    if (id === 'farm') return r.ok === null || r.ok === undefined ? `${r.cs} CS ou plus à 10:00` : r.ok ? `${r.t} CS atteints à ${mmss(r.at)}` : `${r.cs} CS à 10:00 (objectif ${r.t})`;
    if (id === 'clear') return r.s === null ? 'Pas de level 4 avant 5:00' : `Full clear en ${mmss(r.s)}, ${r.pv} % de HP`;
    const vs = r.j && r.j[1] ? ' contre ' + r.j[1].split('#')[0] : r.adv ? ' contre ' + r.adv : '';
    if (r.w === null) return 'Égalité' + vs;
    const res = r.w ? 'Victoire' : 'Défaite';
    if (id === 'esquive') return `${res}${vs} (touché ${r.h} fois${r.x ? `, ${r.x} carte${r.x > 1 ? 's' : ''} du milieu annulée${r.x > 1 ? 's' : ''}` : ''})`;
    if (id === 'mundo') return res + vs;
    if (id === 'duel') return res + ({ kill: ' au first blood', cs: ' aux 100 CS', tour: ' à la première tower', temps: '' })[r.how] + vs + (r.j && r.adv ? ' (' + r.adv + ')' : '');
    return '';
  }

  // valeurs de la fiche de séance à partir des essais faits depuis la séance (champ de l'exercice de la Banque → valeur)
  function ficheValues(id, runs) {
    const ok = (runs || []).filter(x => x && x.r && !x.r.inc);
    if (!ok.length) return {};
    if (id === 'farm') return { cs: Math.max(...ok.map(x => x.r.cs || 0)), essais: ok.length };
    if (id === 'clear') {
      const done = ok.filter(x => x.r.s);
      if (!done.length) return { };
      const best = done.reduce((a, b) => (b.r.s < a.r.s ? b : a));
      return { temps: mmss(best.r.s), pv: best.r.pv };
    }
    if (id === 'esquive' || id === 'mundo' || id === 'duel') return { duels: ok.length, victoires: ok.filter(x => x.r.w).length };
    return {};
  }

  const api = { DRILLS, byId, pace, runText, ficheValues, mmss, secs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
