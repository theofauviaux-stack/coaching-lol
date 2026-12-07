'use strict';
// Counterpicks (ex-fiche mémoire ADC, Accueil) : la range d'auto de chaque ADC bot et ses matchups contre les autres ADC.
// - La range vient de Data Dragon (champion.json, stats.attackrange), relue à chaque patch par refreshDDragon (main.js).
// - Les matchups sont calculés par l'app du coach avec l'API Riot (src/matchups.js) : parties classées solo de joueurs
//   Diamant+ (EUW, Corée, Amérique du Nord), 30 derniers jours, victoire ou défaite de chaque duel d'ADC bot. Les totaux
//   arrivent dans settings.matchups.pairs : { "A|B": [victoires de A, parties] } (A avant B dans l'ordre alphabétique).
const AdcMemo = (() => {
  const MIN_GAMES = 1000; // un matchup est fiable à partir de ce nombre de parties
  const MIN_LIST = 3; // au moins 3 bons et 3 mauvais picks (complétés par les neutres les plus proches)
  const GOOD_ABOVE = 5100, BAD_BELOW = 4900; // bons picks au-dessus de 51 %, mauvais en dessous de 49 % (centièmes)
  const PROV_MIN = 100; // en attendant : picks provisoires, à partir de 100 parties par matchup
  const FULL = 6; // la fiche d'un ADC est définitive quand ses 6 matchups les plus joués ont MIN_GAMES parties

  // [id Data Dragon, nom, ce qui change sa range]
  const LIST = [
    ['Aphelios', 'Aphelios', ''],
    ['Ashe', 'Ashe', ''],
    ['Caitlyn', 'Caitlyn', ''],
    ['Corki', 'Corki', ''],
    ['Draven', 'Draven', ''],
    ['Ezreal', 'Ezreal', ''],
    ['Jhin', 'Jhin', ''],
    ['Jinx', 'Jinx', "En roquettes, elle tape plus lentement et use du mana."],
    ['Kaisa', "Kai'Sa", ''],
    ['Kalista', 'Kalista', ''],
    ['KogMaw', "Kog'Maw", ''],
    ['Lucian', 'Lucian', ''],
    ['MissFortune', 'Miss Fortune', ''],
    ['Nilah', 'Nilah', "Melee."],
    ['Samira', 'Samira', ''],
    ['Sivir', 'Sivir', ''],
    ['Smolder', 'Smolder', ''],
    ['Tristana', 'Tristana', ''],
    ['Twitch', 'Twitch', ''],
    ['Varus', 'Varus', ''],
    ['Vayne', 'Vayne', ''],
    ['Xayah', 'Xayah', ''],
    ['Yunara', 'Yunara', ''],
    ['Zeri', 'Zeri', "Elle tape surtout avec son Q (Rafale)."]
  ].map(([id, name, note]) => ({ id, name, note }));

  // Range modifiée par un sort (affichée en vert sur la fiche). Valeurs du patch 26.23 (wiki LoL, notes de patch).
  // add : range ajoutée à sa range de base (valeur max si elle dépend du rang) ; abs : range totale fixe.
  // t : le sort, d : précision affichée au survol.
  // one : une seule auto boostée (headshot de Caitlyn, cible marquée d'Aphelios) : pas comptée dans la barre,
  // seulement signalée à part. Sans one : plusieurs autos de suite à cette range (posture ou buff de quelques secondes).
  const EXTRA = {
    Jinx: [{ t: 'Q (roquettes)', add: 200, d: 'Fishbones : +100 / 125 / 150 / 175 / 200 de range selon le rang du Q.' }],
    KogMaw: [{ t: 'W', add: 210, d: 'Bio-Arcane Barrage : +130 / 150 / 170 / 190 / 210 de range pendant 8 s, selon le rang du W.' }],
    Twitch: [{ t: 'R', add: 300, d: 'Spray and Pray : +300 de range pendant 6 s.' }],
    Tristana: [{ t: 'passif, level 18', add: 168, d: 'Draw a Bead : de +0 au level 1 à +168 au level 18.' }],
    Caitlyn: [{ t: 'headshot, piège (W) ou filet (E)', abs: 1300, one: true, d: 'Sur une cible prise dans son piège (W) ou touchée par son filet (E) : headshot à 1 300 de range.' }],
    Aphelios: [{ t: 'Calibrum', add: 100, d: 'Calibrum (arme verte) en arme principale : +100 de range.' },
      { t: 'cible marquée', abs: 1800, one: true, d: 'Cible marquée par Calibrum : sa prochaine auto sur elle part à 1 800 de range.' }],
    Zeri: [{ t: 'Q (Rafale)', abs: 750, d: 'Burst Fire : son auto (Q) porte à 750, plus loin que son clic droit.' }],
    Nilah: [{ t: 'Q touché', add: 125, d: 'Formless Blade : +125 de range pendant 4 s quand son Q touche.' }]
  };
  // [{ t, d, add, total }] pour un ADC, d'après sa range de base (Data Dragon)
  const extras = (id, base) => (EXTRA[id] || []).map(x => ({ t: x.t, d: x.d, total: x.abs || (base ? base + x.add : null), one: !!x.one, add: x.abs ? (base ? x.abs - base : null) : x.add }));

  const byId = id => LIST.find(a => a.id === id) || null;
  const key = id => String(id || '').toLowerCase().replace(/[^a-z]/g, '');
  const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  // 5105 (centièmes) → « 51,1 % »
  const pct = h => { const t = Math.round(h / 10); return Math.floor(t / 10) + ',' + (t % 10) + ' %'; };

  // Bons et mauvais picks contre le champion id, d'après les totaux (1.6.47) : tous les matchups fiables au-dessus
  // de 51 % (bons) ou en dessous de 49 % (mauvais), du plus marqué au moins marqué.
  // h : taux de victoire du pick contre lui, en centièmes.
  // - Définitif (final) quand ses FULL matchups les plus joués ont MIN_GAMES parties : seuls ces matchups comptent.
  // - Avant : picks provisoires parmi les matchups d'au moins PROV_MIN parties, qui changent au fil des parties.
  // load : chargement en % (ses FULL matchups les plus joués, chacun compté jusqu'à MIN_GAMES parties) ;
  // tops : leurs nombres de parties ; duels : toutes ses parties contre un ADC ; top : son matchup le plus joué.
  // ids : adversaires possibles (par défaut les ADC de la liste ; pour un autre poste, ses champions courants).
  // Victoires d'avance d'un pick (victoires moins défaites) et ce que le hasard seul peut produire sur ce nombre de
  // parties (2 √parties, environ 95 %) : « sûr » quand l'avance atteint cette marge.
  function edge(wins, games) {
    const net = 2 * wins - games, margin = Math.round(2 * Math.sqrt(games));
    return { net, margin, sure: games > 0 && Math.abs(net) >= margin };
  }

  function picks(id, pairs, ids) {
    if (!pairs) return null;
    const all = [];
    for (const oid of ids || LIST.map(a => a.id)) {
      if (oid === id) continue;
      const t = pairs[pairKey(id, oid)];
      if (!t || !(t[1] > 0)) continue;
      const idWins = id < oid ? t[0] : t[1] - t[0];
      all.push(Object.assign({ id: oid, h: Math.round((t[1] - idWins) / t[1] * 10000), games: t[1] }, edge(t[1] - idWins, t[1])));
    }
    const byGames = all.slice().sort((a, b) => b.games - a.games);
    const tops = byGames.slice(0, FULL).map(x => x.games);
    const eligible = all.filter(x => x.games >= MIN_GAMES);
    const final = eligible.length >= FULL;
    const desc = (a, b) => b.h - a.h || b.games - a.games, asc = (a, b) => a.h - b.h || b.games - a.games;
    // Fiche définitive : seulement les matchups fiables (1 000 parties ou plus). Fiche provisoire : aussi ceux de
    // 100 à 999 parties, marqués prov. Dans les deux cas, mêmes seuils : bons au-dessus de 51 %, mauvais en dessous
    // de 49 %, les autres neutres (pas affichés) ; une seule liste par côté, triée au % réel.
    const provPool = final ? [] : all.filter(x => x.games >= PROV_MIN && x.games < MIN_GAMES);
    const pool = eligible.concat(provPool).map(x => x.games < MIN_GAMES ? Object.assign({ prov: true }, x) : x);
    const good = pool.filter(x => x.h > GOOD_ABOVE).sort(desc);
    const bad = pool.filter(x => x.h < BAD_BELOW).sort(asc);
    // au moins MIN_LIST picks de chaque côté : on complète avec les neutres (49 à 51 %) les plus proches, marqués fill
    let rest = pool.filter(x => !good.includes(x) && !bad.includes(x));
    const fillGood = rest.slice().sort(desc).slice(0, Math.max(0, MIN_LIST - good.length));
    rest = rest.filter(x => !fillGood.includes(x));
    const fillBad = rest.slice().sort(asc).slice(0, Math.max(0, MIN_LIST - bad.length));
    rest = rest.filter(x => !fillBad.includes(x));
    good.push(...fillGood.map(x => Object.assign({ fill: true }, x)));
    bad.push(...fillBad.map(x => Object.assign({ fill: true }, x)));
    const neutral = rest.length;
    const ready = final || eligible.length > 0 || provPool.length >= 2;
    return {
      good: ready ? good : [],
      bad: ready ? bad : [],
      neutral: ready ? neutral : 0,
      ready,
      final,
      load: Math.floor(tops.reduce((s, g) => s + Math.min(g, MIN_GAMES), 0) / (FULL * MIN_GAMES) * 100),
      tops,
      duels: all.reduce((s, x) => s + x.games, 0),
      top: byGames.length ? byGames[0].games : 0,
      eligible: eligible.length
    };
  }

  // Postes des Counterpicks : rôle du joueur dans l'app → teamPosition de Riot
  const ROLES = [['Top', 'TOP'], ['Jungle', 'JUNGLE'], ['Mid', 'MIDDLE'], ['ADC', 'BOTTOM'], ['Support', 'UTILITY']];
  const posOf = role => (ROLES.find(r => r[0] === role) || ROLES[3])[1];
  const CHAMP_MIN = 50; // hors bot : un champion compte à son poste à partir de 50 parties
  const CHAMP_SHARE = 0.01; // … et s'il est dans au moins 1 % des duels du poste
  // Données d'un poste : { pos, ids, pairs, duels, champs } ; ids = champions de la fiche (bot : les ADC de la liste ;
  // autres postes : les champions assez joués à ce poste, du plus joué au moins joué).
  function lane(mu, pos) {
    if (pos === 'BOTTOM') return { pos, ids: LIST.map(a => a.id), pairs: mu ? mu.pairs : null, duels: mu ? mu.games : 0, champs: null };
    const R = mu && mu.roles && mu.roles[pos];
    if (!R) return { pos, ids: [], pairs: mu ? {} : null, duels: 0, champs: {} };
    const min = Math.max(CHAMP_MIN, Math.round(R.games * CHAMP_SHARE));
    const ids = Object.entries(R.champs || {}).filter(([, g]) => g >= min).sort((a, b) => b[1] - a[1]).map(([id]) => id);
    return { pos, ids, pairs: R.pairs || {}, duels: R.games || 0, champs: R.champs || {} };
  }

  // ---------------------------------------------------------------- avancement de la collecte (1.6.66, coach)
  // Historique des duels comptés par poste (relevé par l'app du coach à chaque résumé) : [[date ms, { TOP: duels, … }]]
  const POS = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY'];
  function laneTotals(mu) {
    const o = {};
    for (const p of POS) o[p] = p === 'BOTTOM' ? (mu && mu.games) || 0 : ((mu && mu.roles && mu.roles[p]) || {}).games || 0;
    return o;
  }
  // ajoute un relevé (au plus un toutes les 20 min, 8 jours gardés)
  function recordHist(hist, mu, now) {
    const h = (Array.isArray(hist) ? hist : []).filter(x => Array.isArray(x) && now - x[0] < 8 * 864e5);
    if (!h.length || now - h[h.length - 1][0] >= 20 * 60e3) h.push([now, laneTotals(mu)]);
    return h;
  }
  // duels gagnés par jour et par poste (net : les parties de plus de 30 jours sortent du total), sur les dernières 24 h
  // (au moins 1 h de relevés) ; null tant que la mesure manque
  function laneRate(hist) {
    const h = Array.isArray(hist) ? hist : [];
    if (h.length < 2) return null;
    const last = h[h.length - 1];
    const first = h.find(x => last[0] - x[0] <= 24 * 3600e3 + 30 * 60e3) || h[0];
    const span = (last[0] - first[0]) / 864e5;
    if (span < 1 / 24) return null;
    const lanes = {};
    for (const p of POS) lanes[p] = ((last[1][p] || 0) - (first[1][p] || 0)) / span;
    return { at: last[0], hours: Math.round(span * 24), lanes };
  }
  // jours avant qu'une fiche soit définitive (ses FULL matchups les plus joués à MIN_GAMES parties) : chaque matchup
  // grandit comme le poste (croissance relative perDay / duels) ; 0 si déjà définitive, Infinity si pas de fin à ce rythme
  function eta(pk, duels, perDay) {
    if (!pk) return Infinity;
    if (pk.final) return 0;
    if (!(perDay > 0) || !(duels > 0) || pk.tops.length < FULL) return Infinity;
    const r = perDay / duels;
    let t = 0;
    for (const g of pk.tops) if (g < MIN_GAMES) t = Math.max(t, g > 0 ? (MIN_GAMES - g) / (g * r) : Infinity);
    return t;
  }
  // avancement d'un poste : ses champions (chargement, définitive, fin estimée) et le total
  function laneProgress(mu, pos, rate) {
    const L = lane(mu, pos);
    const perDay = rate && rate.lanes ? rate.lanes[pos] : null;
    const rows = L.ids.map(id => { const pk = picks(id, L.pairs, L.ids); return { id, pk, load: !pk ? 0 : pk.final ? 100 : pk.load, final: !!(pk && pk.final), eta: rate ? eta(pk, L.duels, perDay) : null }; });
    const left = rows.filter(x => !x.final);
    const finite = left.filter(x => x.eta !== null && isFinite(x.eta));
    return {
      pos, duels: L.duels || 0, perDay, rows, total: rows.length, done: rows.length - left.length,
      load: rows.length ? Math.round(rows.reduce((t, x) => t + x.load, 0) / rows.length) : 0,
      eta: !rate || !rows.length ? null : !left.length ? 0 : finite.length ? Math.max(...finite.map(x => x.eta)) : Infinity,
      unknown: rate ? left.length - finite.length : 0
    };
  }

  const api = { edge, MIN_LIST, GOOD_ABOVE, BAD_BELOW, LIST, EXTRA, ROLES, posOf, lane, CHAMP_MIN, CHAMP_SHARE, extras, MIN_GAMES, PROV_MIN, FULL, byId, key, pairKey, pct, picks, POS, laneTotals, recordHist, laneRate, eta, laneProgress };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
