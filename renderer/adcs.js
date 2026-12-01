'use strict';
// Fiche mémoire ADC (Accueil) : la range d'auto de chaque ADC bot et ses matchups contre les autres ADC.
// - La range vient de Data Dragon (champion.json, stats.attackrange), relue à chaque patch par refreshDDragon (main.js).
// - Les matchups sont calculés par l'app du coach avec l'API Riot (src/matchups.js) : parties classées solo de joueurs
//   Diamant+ (EUW, Corée, Amérique du Nord), 30 derniers jours, victoire ou défaite de chaque duel d'ADC bot. Les totaux
//   arrivent dans settings.matchups.pairs : { "A|B": [victoires de A, parties] } (A avant B dans l'ordre alphabétique).
const AdcMemo = (() => {
  const MIN_GAMES = 1000; // un matchup est fiable à partir de ce nombre de parties
  const PROV_MIN = 100; // en attendant : picks provisoires, à partir de 100 parties par matchup
  const FULL = 6; // la fiche d'un ADC est définitive quand ses 6 matchups les plus joués ont MIN_GAMES parties

  // [id Data Dragon, nom, ce qui change sa range]
  const LIST = [
    ['Aphelios', 'Aphelios', "Arme verte (Calibrum) : il peut taper de très loin une cible marquée."],
    ['Ashe', 'Ashe', ''],
    ['Caitlyn', 'Caitlyn', "Headshot à range doublée sur une cible prise dans son piège (W) ou son filet (E)."],
    ['Corki', 'Corki', ''],
    ['Draven', 'Draven', ''],
    ['Ezreal', 'Ezreal', ''],
    ['Jhin', 'Jhin', ''],
    ['Jinx', 'Jinx', "Q en roquettes : range bonus, mais elle tape plus lentement et use du mana."],
    ['Kaisa', "Kai'Sa", ''],
    ['Kalista', 'Kalista', ''],
    ['KogMaw', "Kog'Maw", "W : range bonus pendant quelques secondes."],
    ['Lucian', 'Lucian', ''],
    ['MissFortune', 'Miss Fortune', ''],
    ['Nilah', 'Nilah', "Melee. Son Q lui donne un peu de range pendant un court instant."],
    ['Samira', 'Samira', ''],
    ['Senna', 'Senna', "Sa range augmente avec les âmes qu'elle récupère (passif)."],
    ['Sivir', 'Sivir', ''],
    ['Smolder', 'Smolder', ''],
    ['Tristana', 'Tristana', "Sa range augmente à chaque level (passif)."],
    ['Twitch', 'Twitch', "R : grosse range bonus pendant quelques secondes."],
    ['Varus', 'Varus', ''],
    ['Vayne', 'Vayne', ''],
    ['Xayah', 'Xayah', ''],
    ['Yunara', 'Yunara', ''],
    ['Zeri', 'Zeri', "Elle tape surtout avec son Q (Rafale), qui porte plus loin que ses autos."]
  ].map(([id, name, note]) => ({ id, name, note }));

  const byId = id => LIST.find(a => a.id === id) || null;
  const key = id => String(id || '').toLowerCase().replace(/[^a-z]/g, '');
  const pairKey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  // 5105 (centièmes) → « 51,1 % »
  const pct = h => { const t = Math.round(h / 10); return Math.floor(t / 10) + ',' + (t % 10) + ' %'; };

  // Les n meilleurs et les n pires picks contre l'ADC id, parmi les ADC, d'après les totaux.
  // h : taux de victoire du pick contre lui, en centièmes.
  // - Définitif (final) quand ses FULL matchups les plus joués ont MIN_GAMES parties : seuls ces matchups comptent.
  // - Avant : picks provisoires parmi les matchups d'au moins PROV_MIN parties, qui changent au fil des parties.
  // load : chargement en % (ses FULL matchups les plus joués, chacun compté jusqu'à MIN_GAMES parties) ;
  // tops : leurs nombres de parties ; duels : toutes ses parties contre un ADC ; top : son matchup le plus joué.
  function picks(id, pairs, n = 3) {
    if (!pairs) return null;
    const all = [];
    for (const o of LIST) {
      if (o.id === id) continue;
      const t = pairs[pairKey(id, o.id)];
      if (!t || !(t[1] > 0)) continue;
      const idWins = id < o.id ? t[0] : t[1] - t[0];
      all.push({ id: o.id, h: Math.round((t[1] - idWins) / t[1] * 10000), games: t[1] });
    }
    const byGames = all.slice().sort((a, b) => b.games - a.games);
    const tops = byGames.slice(0, FULL).map(x => x.games);
    const eligible = all.filter(x => x.games >= MIN_GAMES);
    const final = eligible.length >= FULL;
    const pool = final ? eligible : all.filter(x => x.games >= PROV_MIN);
    const k = Math.min(n, Math.floor(pool.length / 2)); // jamais le même pick dans les deux listes
    return {
      good: pool.slice().sort((a, b) => b.h - a.h || b.games - a.games).slice(0, k),
      bad: pool.slice().sort((a, b) => a.h - b.h || b.games - a.games).slice(0, k),
      final,
      load: Math.floor(tops.reduce((s, g) => s + Math.min(g, MIN_GAMES), 0) / (FULL * MIN_GAMES) * 100),
      tops,
      duels: all.reduce((s, x) => s + x.games, 0),
      top: byGames.length ? byGames[0].games : 0,
      eligible: eligible.length
    };
  }

  const api = { LIST, MIN_GAMES, PROV_MIN, FULL, byId, key, pairKey, pct, picks };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
