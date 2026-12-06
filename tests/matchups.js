// Matchups ADC par l'API Riot : duel bot d'une partie, joueurs Diamant+, parties vues une seule fois,
// totaux par jour, fenêtre de 30 jours, quota, serveurs appelés par région, et choix des picks.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { RiotClient } = require('../src/riot');
const M = require('../src/matchups');
const A = require('../renderer/adcs');

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 1, 12, 0, 0);
const KEYS = { 222: 'Jinx', 51: 'Caitlyn', 145: 'Kaisa', 81: 'Ezreal', 115: 'Ziggs', 498: 'Xayah' };
const adcOf = M.makeAdcOf(A.LIST.map(a => a.id), KEYS);

// ------------------------------------------------------------------ duel bot d'une partie
const part = (championId, teamId, win, pos = 'BOTTOM', extra = {}) => Object.assign({ championId, championName: KEYS[championId] || 'X', teamId, win, teamPosition: pos }, extra);
const game = (created, parts, extra = {}) => ({ info: Object.assign({ queueId: 420, gameCreation: created, gameDuration: 1800, participants: parts.concat([part(1, 100, true, 'UTILITY'), part(2, 200, false, 'UTILITY')]) }, extra) });
assert.deepStrictEqual(M.botDuel(game(NOW, [part(222, 100, true), part(51, 200, false)]), adcOf), { a: 'Jinx', b: 'Caitlyn', aWin: true });
assert.strictEqual(M.botDuel(game(NOW, [part(115, 100, true), part(51, 200, false)]), adcOf), null, 'mage bot : pas compté');
assert.strictEqual(M.botDuel(game(NOW, [part(222, 100, true), part(51, 200, false)], { gameDuration: 200 }), adcOf), null, 'remake');
assert.strictEqual(M.botDuel(game(NOW, [part(222, 100, true), part(51, 200, false)], { queueId: 440 }), adcOf), null, 'flex');
assert.strictEqual(M.botDuel(game(NOW, [part(222, 100, true), part(222, 200, false)]), adcOf), null, 'miroir');
assert.strictEqual(M.botDuel(game(NOW, [part(222, 100, true)]), adcOf), null, 'un seul BOTTOM');
// sans clés Data Dragon : par le nom du champion
const byName = M.makeAdcOf(A.LIST.map(a => a.id), null);
assert.strictEqual(byName({ championName: 'Kaisa' }), 'Kaisa');
assert.strictEqual(byName({ championName: 'MissFortune' }), 'MissFortune');
assert.strictEqual(byName({ championName: 'Ziggs' }), null);

// ------------------------------------------------------------------ faux serveur Riot (par région)
const MATCHES = {
  KR_1: game(NOW - 2 * DAY, [part(222, 100, true), part(51, 200, false)]), // Jinx bat Caitlyn
  KR_2: game(NOW - 3 * DAY, [part(145, 100, false), part(81, 200, true)]), // Ezreal bat Kai'Sa
  KR_3: game(NOW - 3 * DAY, [part(115, 100, true), part(222, 200, false)]), // mage bot
  KR_4: game(NOW - 1 * DAY, [part(222, 100, true), part(51, 200, false)], { gameDuration: 180 }), // remake
  KR_5: game(NOW - 45 * DAY, [part(222, 100, true), part(51, 200, false)]), // trop vieille
  NA1_1: game(NOW - 1 * DAY, [part(51, 100, true), part(222, 200, false)]), // Caitlyn bat Jinx
  EUW1_1: game(NOW, [part(498, 100, true), part(145, 200, false)]) // Xayah bat Kai'Sa
};
const IDS = { 'kr-1': ['KR_1', 'KR_2', 'KR_3'], 'kr-2': ['KR_2', 'KR_4', 'KR_5'], 'kr-3': ['KR_1'], 'na-1': ['NA1_1'], 'euw-1': ['EUW1_1'] };
const LEAGUES = {
  kr: { challengerleagues: [{ puuid: 'kr-1' }, { puuid: 'kr-2' }], grandmasterleagues: [], masterleagues: [{ summonerId: 'S-kr-3' }] },
  na1: { challengerleagues: [{ puuid: 'na-1' }], grandmasterleagues: [], masterleagues: [] },
  euw1: { challengerleagues: [{ puuid: 'euw-1' }], grandmasterleagues: [], masterleagues: [] }
};
const calls = [];
const fakeFetch = async url => {
  const u = new URL(url);
  const [, host, ...rest] = u.pathname.split('/');
  const p = '/' + rest.join('/');
  calls.push(host + ' ' + p + u.search);
  const ok = body => ({ status: 200, json: async () => body, headers: { get: () => null } });
  let m;
  if ((m = p.match(/^\/lol\/league\/v4\/(\w+)\/by-queue\/RANKED_SOLO_5x5$/))) return ok({ entries: (LEAGUES[host] || {})[m[1]] || [] });
  if (/^\/lol\/league\/v4\/entries\/RANKED_SOLO_5x5\/DIAMOND\//.test(p)) return ok([]);
  if ((m = p.match(/^\/lol\/summoner\/v4\/summoners\/(.+)$/))) return ok({ puuid: decodeURIComponent(m[1]).replace(/^S-/, '') });
  if ((m = p.match(/^\/lol\/match\/v5\/matches\/by-puuid\/([^/]+)\/ids$/))) {
    assert.strictEqual(u.searchParams.get('queue'), '420');
    assert.ok(Number(u.searchParams.get('startTime')) <= (NOW - 29 * DAY) / 1000, 'fenêtre de 30 jours');
    return ok(IDS[m[1]] || []);
  }
  if ((m = p.match(/^\/lol\/match\/v5\/matches\/([A-Z0-9_]+)$/))) return MATCHES[m[1]] ? ok(MATCHES[m[1]]) : { status: 404, json: async () => ({}), headers: { get: () => null } };
  return { status: 404, json: async () => ({}), headers: { get: () => null } };
};

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'matchups-'));
  let now = NOW;
  const summaries = [];
  const delays = [];
  const make = () => new M.Collector({
    dir, adcOf, now: () => now, rnd: () => 0.5, perPlayer: 20, diamondPages: 1, summaryEvery: 0,
    client: (region, delayMs) => { delays.push(region + ':' + delayMs); return new RiotClient('RGAPI-test', { fetch: fakeFetch, delayMs: 0, base: host => 'http://riot/' + host }); },
    onSummary: s => summaries.push(s)
  });
  const col = make();
  const kr = col.client('kr', col.delays.kr);
  // Corée : 3 joueurs (dont un sans puuid, retrouvé par summoner-v4), parties partagées comptées une fois
  for (let i = 0; i < 3; i++) await col.step('kr', kr);
  assert.ok(calls.includes('kr /lol/league/v4/challengerleagues/by-queue/RANKED_SOLO_5x5'), 'listes Diamant+ sur le serveur de la région');
  assert.ok(calls.some(c => c.startsWith('kr /lol/league/v4/entries/RANKED_SOLO_5x5/DIAMOND/I?page=')), 'pages Diamant');
  assert.ok(calls.includes('kr /lol/summoner/v4/summoners/S-kr-3'), 'puuid retrouvé pour une entrée sans puuid');
  assert.ok(calls.some(c => c.startsWith('asia /lol/match/v5/matches/')), 'parties sur le serveur régional (asia)');
  assert.strictEqual(calls.filter(c => c === 'asia /lol/match/v5/matches/KR_1').length, 1, 'KR_1 lue une seule fois (deux joueurs)');
  assert.strictEqual(calls.filter(c => c === 'asia /lol/match/v5/matches/KR_2').length, 1, 'KR_2 lue une seule fois');
  let s = col.summary();
  assert.deepStrictEqual(s.pairs, { 'Caitlyn|Jinx': [0, 1], 'Ezreal|Kaisa': [1, 1] });
  assert.strictEqual(s.games, 2, 'duels d\'ADC comptés');
  assert.strictEqual(s.matches, 4, 'parties de la fenêtre lues (KR_5, trop vieille, ne compte pas)');
  assert.deepStrictEqual(s.regions, ['EUW', 'Corée', 'Amérique du Nord']);
  assert.strictEqual(s.to, '2026-12-01');
  assert.strictEqual(s.from, '2026-11-02');
  // Amérique et EUW : leurs propres serveurs
  const na = col.client('na', col.delays.na);
  const euw = col.client('euw', col.delays.euw);
  await col.step('na', na);
  await col.step('euw', euw);
  assert.ok(calls.includes('na1 /lol/league/v4/challengerleagues/by-queue/RANKED_SOLO_5x5') && calls.includes('americas /lol/match/v5/matches/NA1_1'));
  assert.ok(calls.includes('euw1 /lol/league/v4/challengerleagues/by-queue/RANKED_SOLO_5x5') && calls.includes('europe /lol/match/v5/matches/EUW1_1'));
  assert.deepStrictEqual(delays.slice(0, 3), ['kr:1300', 'na:1300', 'euw:2600'], 'EUW à mi-vitesse');
  s = col.summary();
  assert.deepStrictEqual(s.pairs, { 'Caitlyn|Jinx': [1, 2], 'Ezreal|Kaisa': [1, 1], 'Kaisa|Xayah': [0, 1] });
  assert.ok(summaries.length > 0, 'résumé envoyé à l\'app');

  // sauvegarde puis relecture : les parties vues le restent, les totaux aussi
  col.tick(true);
  const col2 = make();
  assert.ok(col2.seen('KR_1') && col2.seen('NA1_1') && col2.seen('EUW1_1'));
  assert.ok(!col2.seen('KR_9'));
  assert.deepStrictEqual(col2.summary().pairs, s.pairs);
  const before = calls.length;
  await col2.step('kr', col2.client('kr', 1300)); // kr-x : tout est déjà vu
  assert.ok(!calls.slice(before).some(c => /matches\/KR_[12]$/.test(c)), 'pas de nouvelle lecture des parties déjà vues');

  // quota du jour
  const col3 = make();
  col3.quota = col3.countToday() + 1;
  MATCHES.KR_6 = game(NOW - DAY, [part(222, 100, false), part(145, 200, true)]);
  MATCHES.KR_7 = game(NOW - DAY, [part(222, 100, false), part(145, 200, true)]);
  IDS['kr-1'] = ['KR_6', 'KR_7'];
  col3.queues.kr = [{ puuid: 'kr-1' }]; col3.state.kr = { refilled: now };
  assert.strictEqual(await col3.step('kr', col3.client('kr', 1300)), 1, 'une seule partie : quota atteint');
  assert.strictEqual(await col3.step('kr', col3.client('kr', 1300)), 'quota');
  { const sm = col3.summary(); assert.strictEqual(sm.full, col3.data.today.day, 'limite du jour signalée'); assert.strictEqual(sm.quota, col3.quota); }

  // 31 jours plus tard : tout est sorti de la fenêtre, les filtres sont effacés
  now = NOW + 31 * DAY;
  col3.tick(true);
  assert.deepStrictEqual(col3.summary().pairs, {});
  assert.strictEqual(fs.readdirSync(path.join(dir, 'jours')).length, 0, 'filtres des vieux jours effacés');

  // ------------------------------------------------------------------ picks d'après les totaux
  const pairs = {};
  const set = (a, b, aWins, g) => { pairs[A.pairKey(a, b)] = a < b ? [aWins, g] : [g - aWins, g]; };
  // Jinx gagne x parties sur g contre chacun
  set('Jinx', 'Twitch', 4950, 10000); // Twitch 50,5 %
  set('Jinx', 'KogMaw', 1480, 3000); // Kog'Maw 50,7 %
  set('Jinx', 'Caitlyn', 5600, 10000); // Caitlyn 44 %
  set('Jinx', 'Samira', 1700, 3000); // Samira 43,3 %
  set('Jinx', 'Ezreal', 5500, 10000); // Ezreal 45 %
  set('Jinx', 'Xayah', 5200, 10000); // Xayah 48 %
  set('Jinx', 'Nilah', 300, 500); // Nilah 40 %, mais 500 parties : ne compte pas
  const pk = A.picks('Jinx', pairs);
  // seuils : Kog'Maw (50,7 %) et Twitch (50,5 %) neutres ; mauvais en dessous de 49 %, du pire au moins pire
  assert.deepStrictEqual(pk.good.map(p => [p.id, !!p.fill]), [['KogMaw', true], ['Twitch', true]], 'aucun au-dessus de 51 % : complété par les neutres');
  assert.deepStrictEqual(pk.bad.map(p => p.id), ['Samira', 'Caitlyn', 'Ezreal', 'Xayah']);
  assert.strictEqual(pk.neutral, 0);
  assert.strictEqual(pk.bad[0].h, 4333);
  assert.strictEqual(pk.bad[1].games, 10000);
  assert.strictEqual(pk.top, 10000);
  assert.strictEqual(pk.eligible, 6);
  assert.strictEqual(pk.final, true, 'ses 6 matchups les plus joués ont 1 000 parties : définitif');
  assert.strictEqual(pk.load, 100);
  // en attendant : picks provisoires (100 parties minimum par matchup), chargement en %
  const tot = {};
  const add = (a, b, aWins, g) => { tot[A.pairKey(a, b)] = a < b ? [aWins, g] : [g - aWins, g]; };
  add('Vayne', 'Twitch', 150, 300); // Twitch 50 %
  add('Vayne', 'Caitlyn', 200, 500); // Caitlyn 60 %
  add('Vayne', 'Samira', 120, 200); // Samira 40 %
  add('Vayne', 'Nilah', 10, 50); // 50 parties : pas encore pris en compte
  const pv = A.picks('Vayne', tot);
  assert.strictEqual(pv.final, false);
  assert.deepStrictEqual([pv.good.map(p => p.id), pv.bad.map(p => p.id)], [['Caitlyn', 'Twitch'], ['Samira']], 'trois matchups à 100 parties : Twitch (50 %) complète les bons');
  assert.ok(pv.good[0].prov && pv.ready);
  assert.deepStrictEqual(pv.tops, [500, 300, 200, 50]);
  assert.strictEqual(pv.load, 17, '(500 + 300 + 200 + 50) / 6 000');
  assert.strictEqual(pv.duels, 1050);
  // un matchup passe à 1 000 parties : il reste provisoire tant que les 6 plus joués n'y sont pas
  add('Vayne', 'Twitch', 520, 1000);
  assert.deepStrictEqual([A.picks('Vayne', tot).final, A.picks('Vayne', tot).load], [false, 29]);
  // du point de vue de Twitch : il gagne 50,5 % contre Jinx
  const tw = A.picks('Twitch', pairs);
  assert.deepStrictEqual([tw.eligible, tw.good.length, tw.neutral, tw.top, tw.ready], [1, 1, 0, 10000, true], 'un seul matchup à 1 000 parties, neutre : il complète les bons');
  assert.strictEqual(A.picks('Jinx', null), null, 'pas encore de totaux');
  const peu = A.picks('Nilah', pairs);
  assert.deepStrictEqual([peu.good.length, peu.top], [0, 500]);

  fs.rmSync(dir, { recursive: true, force: true });
// ------------------------------------------------------------------ autres postes (1.6.37) : top, jungle, mid, support
{
  const K2 = Object.assign({ 266: 'Aatrox', 24: 'Jax', 64: 'LeeSin', 103: 'Ahri', 412: 'Thresh', 1: 'Annie', 2: 'Olaf' }, KEYS);
  const champOf = M.makeChampOf(K2);
  assert.strictEqual(champOf({ championId: 64 }), 'LeeSin');
  assert.strictEqual(champOf({ championId: 999, championName: 'NewChamp' }), 'NewChamp', 'nouveau champion : son nom Riot');
  assert.strictEqual(champOf({ championId: 999, championName: 'A|B' }), null);
  const g5 = (created, extra = {}) => ({ info: Object.assign({ queueId: 420, gameCreation: created, gameDuration: 1800, participants: [
    part(266, 100, true, 'TOP'), part(24, 200, false, 'TOP'),
    part(64, 100, true, 'JUNGLE'), part(64, 200, false, 'JUNGLE'), // même champion des deux côtés : ignoré
    part(103, 100, true, 'MIDDLE'), part(1, 200, false, 'MIDDLE'),
    part(222, 100, true), part(51, 200, false),
    part(412, 100, true, 'UTILITY'), part(2, 200, false, 'UTILITY')] }, extra) });
  const d = M.laneDuels(g5(NOW), champOf);
  assert.deepStrictEqual(d.map(x => [x.role, x.a, x.b, x.aWin]), [['TOP', 'Aatrox', 'Jax', true], ['MIDDLE', 'Ahri', 'Annie', true], ['UTILITY', 'Thresh', 'Olaf', true]]);
  assert.deepStrictEqual(M.laneDuels(g5(NOW, { gameDuration: 200 }), champOf), [], 'remake ignoré');
  assert.deepStrictEqual(M.laneDuels(g5(NOW, { queueId: 440 }), champOf), [], 'flex ignorée');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mu-roles-'));
  const col = new M.Collector({ dir, client: () => null, adcOf, champOf, now: () => NOW });
  for (let i = 0; i < 30; i++) col.add('R_' + i, g5(NOW - 3600e3), 'euw');
  const sm = col.summary();
  assert.strictEqual(sm.games, 30, 'le bot compte toujours comme avant');
  assert.deepStrictEqual(sm.pairs['Caitlyn|Jinx'], [0, 30]);
  assert.deepStrictEqual(Object.keys(sm.roles).sort(), ['MIDDLE', 'TOP', 'UTILITY']);
  assert.deepStrictEqual(sm.roles.TOP, { games: 30, pairs: { 'Aatrox|Jax': [30, 30] }, champs: { Aatrox: 30, Jax: 30 }, wins: { Aatrox: 30, Jax: 0 } });
  // matchups de moins de PAIR_MIN parties : pas envoyés, mais comptés dans les parties du champion
  col.add('R_x', { info: Object.assign(g5(NOW).info, { participants: [part(266, 100, false, 'TOP'), part(103, 200, true, 'TOP')] }) }, 'euw');
  const sm2 = col.summary();
  assert.ok(!sm2.roles.TOP.pairs['Aatrox|Ahri'] && sm2.roles.TOP.champs.Ahri === 1 && sm2.roles.TOP.champs.Aatrox === 31);
  // sauvegardé puis relu
  col.dirty = true; col.save();
  const col2 = new M.Collector({ dir, client: () => null, adcOf, champOf, now: () => NOW });
  assert.deepStrictEqual(col2.summary().roles, sm2.roles);
  // un ancien fichier sans postes se relit (avant la 1.6.37)
  const old = new M.Collector({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'mu-old-')), client: () => null, adcOf, now: () => NOW });
  old.add('O_1', g5(NOW), 'kr');
  assert.deepStrictEqual(old.summary().roles, {});

  // fiche d'un poste : champions assez joués (50 parties et 1 % des duels), du plus joué au moins joué
  const mu = { games: 10, pairs: {}, roles: { TOP: { games: 10000, champs: { Aatrox: 3000, Jax: 2500, Teemo: 99, Gwen: 120, Yorick: 49 }, pairs: { 'Aatrox|Jax': [1200, 2000], 'Aatrox|Gwen': [40, 100] } } } };
  const L = A.lane(mu, 'TOP');
  assert.deepStrictEqual(L.ids, ['Aatrox', 'Jax', 'Gwen'], '1 % de 10 000 = 100 parties minimum');
  assert.strictEqual(L.duels, 10000);
  const pk = A.picks('Aatrox', L.pairs, L.ids);
  assert.deepStrictEqual(pk.good.map(x => [x.id, x.h, !!x.prov]), [['Gwen', 6000, true]], 'fiche provisoire : Gwen (100 parties) comptée, marquée provisoire');
  assert.deepStrictEqual(pk.bad.map(x => [x.id, x.h]), [['Jax', 4000]]);
  assert.deepStrictEqual(A.lane(mu, 'JUNGLE').ids, []);
  assert.strictEqual(A.lane(mu, 'BOTTOM').ids.length, 24);
  assert.deepStrictEqual([A.posOf('Mid'), A.posOf('Support'), A.posOf('?')], ['MIDDLE', 'UTILITY', 'BOTTOM']);
}
  // ------------------------------------------------------------------ ciblage des ADC rares (1.6.40)
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mu-cible-'));
  let r = 0.1;
  const col = new M.Collector({ dir, client: () => null, adcOf, now: () => NOW, rnd: () => r });
  const g = created => game(created, [part(222, 100, true, 'BOTTOM', { puuid: 'P-jinx' }), part(51, 200, false, 'BOTTOM', { puuid: 'P-cait' })]);
  col.add('T_1', g(NOW - 3600e3), 'euw');
  assert.deepStrictEqual(col.prio, {}, 'sans cible : personne en priorité');
  col.setTargets(['Caitlyn']);
  col.add('T_2', g(NOW - 3600e3), 'euw');
  col.add('T_3', g(NOW - 3600e3), 'euw');
  assert.deepStrictEqual(col.prio.euw, ['P-cait'], 'le joueur de l\'ADC ciblé, une seule fois');
  (async () => {
    col.queues.euw = [{ puuid: 'P-hasard' }]; col.state.euw = { refilled: NOW };
    r = 0.9; // au-dessus de la part ciblée : joueur au hasard
    assert.strictEqual(await col.nextPlayer('euw', {}), 'P-hasard');
    r = 0.1;
    assert.strictEqual(await col.nextPlayer('euw', {}), 'P-cait');
    assert.strictEqual(col.status().targeted, 1);
    assert.deepStrictEqual(col.status().targets, ['Caitlyn']);
    col.setTargets([]);
    assert.deepStrictEqual(col.prio, {}, 'plus de cible : file vidée');
  })().catch(e => { console.error(e); process.exit(1); });
}
console.log('✅ Matchups par l\'API Riot (duels bot et autres postes, Diamant+, parties vues une fois, 30 jours, quota, picks) : OK');
})().catch(e => { console.error(e); process.exit(1); });
