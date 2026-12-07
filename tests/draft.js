// Tests de la Sélection des champions (1.6.65) : lecture du client, postes estimés, score de Draft Lab
const assert = require('assert');
global.window = globalThis;
require('../renderer/draftlab.js');
require('../renderer/draft.js');
const CS = require('../src/champselect');
const { Draft } = globalThis;

// lecture de /lol-champ-select/v1/session
const keys = { 110: 'Varus', 111: 'Nautilus', 21: 'MissFortune', 412: 'Thresh', 61: 'Orianna', 254: 'Vi', 86: 'Garen', 222: 'Jinx', 157: 'Yasuo' };
const sess = {
  localPlayerCellId: 3,
  myTeam: [
    { cellId: 0, championId: 86, assignedPosition: 'top' }, { cellId: 1, championId: 254, assignedPosition: 'jungle' },
    { cellId: 2, championId: 0, championPickIntent: 61, assignedPosition: 'middle' }, { cellId: 3, championId: 110, assignedPosition: 'bottom' },
    { cellId: 4, championId: 111, assignedPosition: 'utility' }
  ],
  theirTeam: [{ cellId: 5, championId: 21 }, { cellId: 6, championId: 412 }, { cellId: 7, championId: 0 }],
  actions: [[{ actorCellId: 0, type: 'ban', championId: 157, completed: true }], [{ actorCellId: 0, type: 'pick', championId: 86, completed: true }, { actorCellId: 1, type: 'pick', championId: 254, completed: true }, { actorCellId: 4, type: 'pick', championId: 111, completed: true }], [{ actorCellId: 3, type: 'pick', championId: 110, completed: false }]],
  bans: { myTeamBans: [], theirTeamBans: [222] },
  timer: { phase: 'BAN_PICK' }
};
const cs = CS.parse(sess, k => keys[k]);
assert.deepStrictEqual(cs.mine.map(x => [x.champ, x.hover, x.lane, x.me]), [['Garen', null, 'T', false], ['Vi', null, 'J', false], [null, 'Orianna', 'M', false], [null, 'Varus', 'A', true], ['Nautilus', null, 'S', false]]);
assert.deepStrictEqual(cs.theirs.map(x => x.champ), ['MissFortune', 'Thresh', null]);
assert.deepStrictEqual(cs.bans.sort(), ['Jinx', 'Yasuo']);
assert.deepStrictEqual([cs.bansMine, cs.bansTheirs], [['Yasuo'], ['Jinx']]);
assert.strictEqual(CS.parse(null, k => keys[k]), null);
assert.strictEqual(CS.parse(Object.assign({}, sess, { isCustomGame: true }), k => keys[k]), null, 'practice tool : rien');

// pendant la partie : équipes et mes objets lus dans l'API de la partie (app ouverte en pleine partie)
const live = CS.parseLive({ activePlayer: { riotId: 'Moi#EUW' }, gameData: { gameTime: 754, gameMode: 'CLASSIC' }, allPlayers: [
  { riotId: 'Moi#EUW', team: 'ORDER', position: 'BOTTOM', rawChampionName: 'game_character_displayname_Varus', championName: 'Varus', items: [{ itemID: 3006, slot: 1 }, { itemID: 6672, slot: 0 }] },
  { riotId: 'Ami#EUW', team: 'ORDER', position: 'UTILITY', rawChampionName: 'game_character_displayname_Nautilus', items: [] },
  { riotId: 'Eux#EUW', team: 'CHAOS', position: 'BOTTOM', rawChampionName: '', championName: 'Miss Fortune', items: [] }] }, n => (n === 'Miss Fortune' ? 'MissFortune' : null));
assert.deepStrictEqual(live.cs.mine.map(x => [x.champ, x.lane, x.me]), [['Varus', 'A', true], ['Nautilus', 'S', false]]);
assert.deepStrictEqual(live.cs.theirs.map(x => [x.champ, x.lane]), [['MissFortune', 'A']]);
assert.deepStrictEqual([live.items, live.min, live.mode], [[6672, 3006], 12, 'CLASSIC']);
assert.strictEqual(CS.parseLive({ allPlayers: [] }, () => null), null);

// données Diamant+ de test : bot (ADC contre ADC), support, mid ; builds
const settings = {
  champs: Object.fromEntries(['Varus', 'Nautilus', 'MissFortune', 'Thresh', 'Orianna', 'Vi', 'Garen', 'Jinx', 'Yasuo', 'Ezreal', 'Kaisa', 'Caitlyn'].map(id => [id.toLowerCase(), [id, id === 'MissFortune' ? 'Miss Fortune' : id === 'Kaisa' ? "Kai'Sa" : id]])),
  matchups: {
    games: 5000,
    pairs: { 'MissFortune|Varus': [400, 1000], 'Ezreal|MissFortune': [520, 1000], 'Kaisa|MissFortune': [470, 1000], 'Caitlyn|MissFortune': [500, 1000], 'Jinx|MissFortune': [500, 1000] },
    roles: {
      UTILITY: { games: 2000, champs: { Thresh: 1500, Nautilus: 1500, Yasuo: 10 }, wins: { Thresh: 760, Nautilus: 740, Yasuo: 5 }, pairs: { 'Nautilus|Thresh': [740, 1500] } },
      MIDDLE: { games: 2000, champs: { Orianna: 1500, Yasuo: 1500 }, wins: { Orianna: 750, Yasuo: 750 }, pairs: {} },
      TOP: { games: 1000, champs: { Garen: 2000 }, wins: { Garen: 1000 }, pairs: {} },
      JUNGLE: { games: 1000, champs: { Vi: 2000 }, wins: { Vi: 1000 }, pairs: {} }
    }
  },
  builds: { BOTTOM: { Varus: { g: 400, w: 200, su: [[4, 7], 98], st: [] } } }
};
const m = Draft.model(settings);
// Varus contre Miss Fortune : Varus gagne 600 sur 1000
assert.strictEqual(Draft.laneEdge(m, 'Varus', 'MissFortune', 'A').wr, 60);
assert.strictEqual(Draft.laneEdge(m, 'MissFortune', 'Varus', 'A').wr, 40);
assert.deepStrictEqual(Draft.stat(m, 'MissFortune', 'A').g, 5000);
// postes estimés de l'équipe d'en face
assert.deepStrictEqual(Draft.assignLanes(m, ['Thresh', 'MissFortune']), ['S', 'A']);
assert.deepStrictEqual(Draft.assignLanes(m, ['Yasuo', 'Orianna'], ['M', 'S', 'T']), ['S', 'M']); // le mid est à Orianna, Yasuo va où il est le plus joué ensuite

// propositions : le meilleur face-à-face contre Miss Fortune passe devant ; Jinx est bannie
const pool = { Varus: { g: 40, w: 24 }, Caitlyn: { g: 3, w: 1 } };
const a = Draft.analyse(settings, cs, { pool });
assert.strictEqual(a.lane, 'A');
assert.strictEqual(a.opp.id, 'MissFortune');
assert.strictEqual(a.oppBot.id, 'Thresh');
assert.ok(!a.picks.some(p => p.id === 'Jinx'), 'Jinx bannie');
assert.ok(!a.picks.some(p => p.id === 'MissFortune'), 'déjà prise en face');
assert.strictEqual(a.picks[0].id, 'Varus', 'meilleur face-à-face et maîtrise : ' + a.picks.map(p => p.id + ' ' + p.wr).join(', '));
assert.ok(a.picks.every((p, i) => !i || a.picks[i - 1].wr >= p.wr), 'triés du meilleur au moins bon');
assert.ok(a.picks[0].why.some(w => w.k === 'pool'), 'maîtrise du joueur');
assert.ok(a.picks[0].why.some(w => /Contre Miss Fortune : 60,0\s%/.test(w.t)));
assert.ok(a.picks.find(p => p.id === 'Ezreal').delta < a.picks[0].delta);
// « Mon pool » : seulement ses champions
const b = Draft.analyse(settings, cs, { pool, poolOnly: true });
assert.deepStrictEqual(b.picks.map(p => p.id).sort(), ['Caitlyn', 'Varus']);
// recherche
assert.deepStrictEqual(Draft.analyse(settings, cs, { pool, query: 'kai' }).picks.map(p => p.id), ['Kaisa']);
// le pick survolé par le joueur compte dans la barre de victoire
assert.strictEqual(a.mine, 'Varus');
assert.ok(a.wr > a.base);
// tier
assert.strictEqual(Draft.tier({ g: 1000, wr: 53, pr: 10 }), 'S+');
assert.strictEqual(Draft.tier({ g: 1000, wr: 47, pr: 2 }), 'D');
// résumé sans victoires par champion (avant 1.6.65) : winrate inconnu, pas de tier
const old = Draft.model({ matchups: { roles: { MIDDLE: { games: 100, champs: { Ahri: 120 }, pairs: {} } } } });
assert.strictEqual(Draft.stat(old, 'Ahri', 'M').wr, null);
assert.strictEqual(Draft.tier(Draft.stat(old, 'Ahri', 'M')), '');
console.log('✅ Sélection des champions (client, postes estimés, score Draft Lab) : tests OK');
