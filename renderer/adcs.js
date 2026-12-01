'use strict';
// Fiche mémoire ADC (Accueil) : la range d'auto de chaque ADC bot et ses matchups contre les autres ADC.
// - La range vient de Data Dragon (champion.json, stats.attackrange), relue à chaque patch par refreshDDragon (main.js).
// - Les matchups viennent de LoLalytics (bot contre bot), relevés le 1er décembre 2026. Chaque tableau donne le taux
//   de victoire du champion de la ligne contre chaque ADC et le nombre de parties ; le patch et le rang sont notés.
//   On ne garde que les ADC adverses avec au moins MIN_GAMES parties.
const AdcMemo = (() => {
  const MIN_GAMES = 1000;
  const SOURCE = { name: 'LoLalytics', date: '1er décembre 2026' };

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

  // Taux de victoire (%) du champion de la ligne contre chaque ADC, et nombre de parties.
  const MATCHUPS = {
    Ashe: { src: 'Patch 16.23 · Or+', wr: {
      Aphelios: [51.56, 9175], Caitlyn: [51.99, 30848], Corki: [49.83, 6231], Draven: [51.69, 5744], Ezreal: [51.99, 35285],
      Jhin: [50.01, 38325], Jinx: [49.51, 21397], Kaisa: [50.18, 36971], Kalista: [51.57, 7145], KogMaw: [47.04, 4222],
      Lucian: [51.04, 12628], MissFortune: [49.02, 22597], Nilah: [49.8, 1538], Samira: [50.58, 7240], Senna: [49.6, 742],
      Sivir: [50.67, 8407], Smolder: [48.4, 10810], Tristana: [49.36, 11351], Twitch: [47.9, 9977], Varus: [51.59, 6182],
      Vayne: [51.34, 8004], Xayah: [50.86, 14370], Yunara: [51.08, 17543], Zeri: [48.74, 6567] } },
    Caitlyn: { src: '30 derniers jours · tous rangs', wr: {
      Aphelios: [49.45, 89962], Ashe: [49.64, 183033], Corki: [50.4, 40581], Draven: [51, 60599], Ezreal: [51.16, 335446],
      Jhin: [47.8, 446184], Jinx: [48.32, 274172], Kaisa: [49.34, 344624], Kalista: [50.82, 50917], KogMaw: [47.8, 39820],
      Lucian: [50.99, 122396], MissFortune: [47.51, 365766], Nilah: [47.23, 15426], Samira: [49.62, 81170], Senna: [48.96, 7771],
      Sivir: [47.82, 83271], Smolder: [46.81, 104109], Tristana: [50.28, 144973], Twitch: [47.68, 102104], Varus: [49.74, 74390],
      Vayne: [50.7, 78103], Xayah: [49.13, 116726], Yunara: [51.04, 163073], Zeri: [49.4, 46260] } },
    Jhin: { src: 'Patch 16.23 · Or', wr: {
      Aphelios: [49.72, 6518], Ashe: [50.19, 12653], Caitlyn: [52.38, 33548], Corki: [49.04, 4044], Draven: [52.78, 4447],
      Ezreal: [53.16, 29436], Jinx: [49.76, 17388], Kaisa: [48.55, 31631], Kalista: [50.74, 3853], KogMaw: [47.25, 3075],
      Lucian: [51.61, 9684], MissFortune: [49.9, 25492], Nilah: [48.84, 1255], Samira: [49.57, 6803], Senna: [50, 602],
      Sivir: [49.24, 5264], Smolder: [47.11, 9588], Tristana: [49.63, 10177], Twitch: [47.85, 8184], Varus: [51.82, 5315],
      Vayne: [49.29, 6805], Xayah: [49.7, 10469], Yunara: [49.63, 11405], Zeri: [45.73, 3849] } },
    Jinx: { src: 'Patch 16.23 · Émeraude+', wr: {
      Aphelios: [52.55, 9816], Ashe: [52.63, 8305], Caitlyn: [54.21, 18058], Corki: [51.34, 6324], Draven: [52.49, 4978],
      Ezreal: [54.16, 21898], Jhin: [52.56, 25154], Kaisa: [53.75, 28863], Kalista: [53.92, 4334], KogMaw: [49.94, 3412],
      Lucian: [53.88, 9797], MissFortune: [52.72, 10297], Nilah: [53.56, 1193], Samira: [56.8, 4715], Senna: [53.51, 499],
      Sivir: [52.89, 5612], Smolder: [52.28, 8190], Tristana: [52.9, 7009], Twitch: [48.95, 8155], Varus: [53.11, 3768],
      Vayne: [54.18, 4919], Xayah: [52.22, 11889], Yunara: [53.37, 17459], Zeri: [51.78, 6379] } },
    Smolder: { src: '30 derniers jours · Émeraude+', wr: {
      Aphelios: [52.51, 8112], Ashe: [52.76, 8848], Caitlyn: [54.57, 17382], Corki: [52.94, 5391], Draven: [53.23, 5888],
      Ezreal: [56.81, 21958], Jhin: [52.55, 28497], Jinx: [51.47, 17613], Kaisa: [53.76, 34532], Kalista: [54.2, 5941],
      KogMaw: [49.36, 3602], Lucian: [53.42, 11337], MissFortune: [53.19, 12600], Nilah: [53.43, 1649], Samira: [53.73, 6000],
      Senna: [53.98, 628], Sivir: [50.13, 6661], Tristana: [52.56, 9575], Twitch: [49.15, 8659], Varus: [52, 4829],
      Vayne: [55.55, 5933], Xayah: [52.82, 12007], Yunara: [52.81, 15735], Zeri: [50.06, 6230] } }
  };

  const byId = id => LIST.find(a => a.id === id) || null;
  const key = id => String(id || '').toLowerCase().replace(/[^a-z]/g, '');
  const url = id => 'https://lolalytics.com/lol/' + key(id) + '/counters/';
  // 51.05 → « 51,1 % » (calcul en centièmes pour éviter les arrondis flottants)
  const pct = h => { const t = Math.round(h / 10); return Math.floor(t / 10) + ',' + (t % 10) + ' %'; };

  // Les n meilleurs et les n pires picks contre l'ADC id, parmi les ADC.
  // h : taux de victoire du pick contre lui, en centièmes (100 − celui du tableau).
  function picks(id, n = 3) {
    const t = MATCHUPS[id];
    if (!t) return null;
    const all = Object.entries(t.wr).filter(([o, v]) => o !== id && byId(o) && v[1] >= MIN_GAMES)
      .map(([o, v]) => ({ id: o, h: 10000 - Math.round(v[0] * 100), games: v[1] }));
    const good = all.slice().sort((a, b) => b.h - a.h || b.games - a.games).slice(0, n);
    const bad = all.slice().sort((a, b) => a.h - b.h || b.games - a.games).slice(0, n);
    return { src: t.src, good, bad };
  }

  const api = { LIST, MATCHUPS, MIN_GAMES, SOURCE, byId, key, url, pct, picks };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  return api;
})();
