'use strict';
// Essais d'exercice en attente d'envoi au serveur (1.6.71).
// Avant : gardés seulement en mémoire, perdus si l'app était fermée avant le renvoi ; et l'historique envoyé
// venait de la copie locale, qui pouvait écraser des essais déjà sur le serveur.
// Maintenant : gardés sur le disque (par joueur et par exercice) et fusionnés avec la version du serveur avant chaque envoi.
const fs = require('fs');
const path = require('path');

// historique d'essais : ceux du serveur + ceux en attente, sans doublon (même heure), les plus récents d'abord
function mergeRuns(base, runs, keep) {
  const all = ((base && base.runs) || []).concat(runs || []);
  const seen = new Set();
  const out = [];
  for (const r of all.slice().sort((a, b) => (b.at || 0) - (a.at || 0))) {
    if (!r || seen.has(r.at)) continue;
    seen.add(r.at);
    out.push(r);
  }
  return Object.assign({}, base || {}, { runs: out.slice(0, keep || 25) });
}

class RunQueue {
  constructor(dir) {
    this.file = path.join(dir, 'essais-en-attente.json');
    try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { this.data = {}; }
    if (!this.data || typeof this.data !== 'object' || Array.isArray(this.data)) this.data = {};
  }
  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data));
      fs.renameSync(this.file + '.tmp', this.file);
    } catch (e) { /* le prochain essai réessaiera */ }
  }
  add(player, row, run) {
    const p = this.data[player] = this.data[player] || {};
    p[row] = (p[row] || []).filter(r => r.at !== run.at).concat([run]);
    this.save();
  }
  get(player, row) { return ((this.data[player] || {})[row] || []).slice(); }
  rows(player) { return Object.keys(this.data[player] || {}).filter(r => (this.data[player][r] || []).length); }
  // retire les essais bien reçus par le serveur (ceux arrivés pendant l'envoi restent)
  drop(player, row, ats) {
    const p = this.data[player];
    if (!p || !p[row]) return;
    const sent = new Set(ats);
    p[row] = p[row].filter(r => !sent.has(r.at));
    if (!p[row].length) delete p[row];
    if (!Object.keys(p).length) delete this.data[player];
    this.save();
  }
}

// envoie les essais en attente d'un exercice : version du serveur + essais en attente, puis enregistrement
async function push({ queue, cloud, token, player, row, keep }) {
  const pend = queue.get(player, row);
  if (!pend.length) return null;
  const res = await cloud.coursesMine(token);
  const srv = ((res && res.courses) || []).find(c => c.courseId === row);
  const next = mergeRuns(srv ? srv.data : null, pend, keep);
  const out = await cloud.courseSave(token, row, next);
  queue.drop(player, row, pend.map(r => r.at));
  return Object.assign({}, next, { updatedAt: (out && out.updatedAt) || null });
}

module.exports = { RunQueue, mergeRuns, push };
