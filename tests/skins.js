// Tests des skins joués lus dans les journaux de partie de LoL (1.6.60)
const assert = require('assert');
const S = require('../src/skins');

// extrait d'un vrai journal (Logs/GameLogs/<date>/<date>_r3dlog.txt), pseudos changés
const LOG = `000000.024| ALWAYS|   CFG| Command Line:  "1.2.3.4 7464 abc 301" "-Product=LoL" "-PlayerID=301" "-GameID=8067618782" "-PlayerNameMode=ALIAS"
000008.176| ALWAYS| GameStartData::GameID=8067618782
000008.291| ALWAYS|  ROST| CONNECTION READY | TeamOrder 0) 'Marimux#EUW' - Champion(Ryze) SkinID(0) TeamBuilderRole(NONE) PUUID() ConnectionState(Connected)
000008.291| ALWAYS|  ROST| CONNECTION READY | TeamOrder 3) 'SecretAlmasty#EUW' - Champion(DrMundo) SkinID(4) TeamBuilderRole(NONE) PUUID() ConnectionState(Connected)
000008.291| ALWAYS|  ROST| CONNECTION READY | TeamOrder 5) 'UCE Kioga#EUWWW' - Champion(MonkeyKing) SkinID(15) TeamBuilderRole(NONE) PUUID() ConnectionState(Connected)
000009.000| ALWAYS|  ROST| CONNECTION READY | TeamOrder 5) 'UCE Kioga#EUWWW' - Champion(MonkeyKing) SkinID(15) TeamBuilderRole(NONE) PUUID() ConnectionState(Connected)`;
// vrai journal (1.6.64) : le joueur de l'ordinateur est marqué **LOCAL**, l'équipe rouge s'appelle TeamChaos
const LOG2 = `000000.024| ALWAYS|   CFG| Command Line:  "1.2.3.4 7464 x 1" "-Product=LoL" "-GameID=8067802861"
000008.122| ALWAYS|  ROST| CONNECTION READY | TeamOrder 0) 'BDM#EUWW' - Champion(Nasus) SkinID(50) TeamBuilderRole(TOP) PUUID() ConnectionState(Connected)
000008.122| ALWAYS|  ROST| CONNECTION READY | TeamOrder 1) 'SecretAlmasty#EUW' **LOCAL** - Champion(Naafiri) SkinID(0) TeamBuilderRole(JUNGLE) PUUID(c3694674-2a5c) ConnectionState(Connected)
000008.122| ALWAYS|  ROST| CONNECTION READY | TeamChaos 2) 'Hisoka Killua#420' - Champion(Katarina) SkinID(9) TeamBuilderRole(MIDDLE) PUUID() ConnectionState(Connected)`;
assert.deepStrictEqual(S.parseGameLog(LOG2).players.map(p => [p.riotId, p.champ, p.skin]), [['BDM#EUWW', 'Nasus', 50], ['SecretAlmasty#EUW', 'Naafiri', 0], ['Hisoka Killua#420', 'Katarina', 9]]);
const g = S.parseGameLog(LOG);
assert.strictEqual(g.gameId, '8067618782');
assert.deepStrictEqual(g.players.map(p => [p.riotId, p.champ, p.skin]), [['Marimux#EUW', 'Ryze', 0], ['SecretAlmasty#EUW', 'DrMundo', 4], ['UCE Kioga#EUWWW', 'MonkeyKing', 15]]);
assert.strictEqual(S.parseGameLog('000000.1| ALWAYS| rien'), null, 'pas une partie');
assert.strictEqual(S.parseGameLog('GameID=123456\nrien'), null, 'pas de joueurs');

// enregistrement par joueur (Riot ID sans majuscules ni espaces), pas de doublon, skin préféré
const s = S.load(null);
assert.strictEqual(S.record(s, '8067618782', 'SecretAlmasty#EUW', 'Kaisa', 1, 1000), true);
assert.strictEqual(S.record(s, '8067618782', 'secretalmasty#euw', 'Kaisa', 1, 1001), false, 'même partie, même joueur');
S.record(s, '8067618783', 'secretalmasty#EUW', 'Kaisa', 7, 2000);
S.record(s, '8067618784', 'secretalmasty#EUW', 'Kaisa', 7, 3000);
S.record(s, '8067618785', 'UCE Kioga#EUWWW', 'MonkeyKing', 15, 3000);
assert.deepStrictEqual(Object.keys(s.games).sort(), ['8067618782|secretalmasty#euw', '8067618783|secretalmasty#euw', '8067618784|secretalmasty#euw', '8067618785|ucekioga#euwww']);
assert.deepStrictEqual(S.favorites(s), { 'secretalmasty#euw': { Kaisa: 7 }, 'ucekioga#euwww': { MonkeyKing: 15 } });
assert.deepStrictEqual(S.load({ games: { 1: {} }, byChamp: {} }), S.empty(), 'données de la 1.6.59 : on repart de zéro');

// ligne envoyée au serveur : seulement ce joueur, plus récentes d'abord, moins de 8 000 caractères
s.profile['secretalmasty#euw'] = { c: 'Jinx', n: 3 };
assert.deepStrictEqual(S.serverRow(s, 'SecretAlmasty#EUW'), { g: { 8067618784: 'Kaisa:7', 8067618783: 'Kaisa:7', 8067618782: 'Kaisa:1' }, f: { Kaisa: 7 }, p: 'Jinx:3' });
for (let i = 0; i < 600; i++) S.record(s, String(9000000000 + i), 'secretalmasty#EUW', 'Kaisa', 7, 5000 + i);
const row = S.serverRow(s, 'secretalmasty#EUW');
assert.ok(JSON.stringify(row).length <= 7500, String(JSON.stringify(row).length));
assert.strictEqual(row.g['9000000599'], 'Kaisa:7', 'la plus récente est gardée');
assert.ok(!row.g['8067618782'], 'les plus anciennes sautent');
console.log('✅ Skins joués (journaux de partie) : tests OK');
