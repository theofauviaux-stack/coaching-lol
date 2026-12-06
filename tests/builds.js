// Tests des builds et runes comptés dans les parties Diamant+ (1.6.65)
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('../src/builds');

// catégories d'objets (tags Data Dragon)
const it = (tags, total = 3000, extra = {}) => Object.assign({ tags, gold: { total, purchasable: true } }, extra);
assert.strictEqual(B.itemCategory(it(['Damage', 'AttackSpeed', 'OnHit', 'LifeSteal'])), 'onhit'); // Lame du roi déchu
assert.strictEqual(B.itemCategory(it(['Damage', 'CriticalStrike', 'AttackSpeed'])), 'crit');
assert.strictEqual(B.itemCategory(it(['Damage', 'ArmorPenetration', 'NonbootsMovement'])), 'leta'); // Youmuu
assert.strictEqual(B.itemCategory(it(['SpellDamage', 'Mana'])), 'ap');
assert.strictEqual(B.itemCategory(it(['SpellDamage', 'AttackSpeed', 'OnHit'])), 'onhit'); // Nashor
assert.strictEqual(B.itemCategory(it(['Health', 'Damage', 'AbilityHaste', 'OnHit'])), 'bruiser'); // Couperet noir
assert.strictEqual(B.itemCategory(it(['Health', 'Armor'])), 'tank');
assert.strictEqual(B.itemCategory(it(['ManaRegen', 'AbilityHaste', 'Health'], 2200)), 'enchant');
assert.strictEqual(B.itemCategory(it(['Boots', 'AttackSpeed'], 1100)), 'boots');
assert.strictEqual(B.itemCategory(it(['Damage'], 1100)), null, 'composant');
assert.strictEqual(B.itemCategory(it(['Damage'], 3000, { into: ['9999'] })), null, 'pas fini');

// catalogue de test : 3001-3003 on-hit, 3101-3102 létalité, 3201 AP, 3301 bottes
const cats = { 3001: 'onhit', 3002: 'onhit', 3003: 'onhit', 3101: 'leta', 3102: 'leta', 3201: 'ap', 3301: 'boots' };
const itemCat = id => cats[id] || null;
const trees = { 8000: [[8005, 8008], [9101, 9111], [9104, 9105], [8014, 8017]], 8100: [[8112], [8126, 8139], [8136, 8120], [8135, 8105]], 8200: [[8214], [8224], [8210], [8237]] };
const part = (champ, role, win, items, runes) => ({ championId: 1, championName: champ, teamPosition: role, win, summoner1Id: 4, summoner2Id: 7,
  item0: items[0] || 0, item1: items[1] || 0, item2: items[2] || 0, item3: items[3] || 0, item4: 0, item5: 0, item6: 3340,
  perks: { statPerks: { offense: 5005, flex: 5008, defense: 5011 }, styles: [{ description: 'primaryStyle', style: runes[0], selections: runes[1].map(perk => ({ perk })) }, { description: 'subStyle', style: runes[2], selections: runes[3].map(perk => ({ perk })) }] } });
const onhitRunes = [8000, [8008, 9111, 9104, 8017], 8100, [8139, 8135]];
const letaRunes = [8000, [8005, 9101, 9104, 8014], 8100, [8126, 8135]];
const now = Date.UTC(2026, 11, 6, 12);
const game = (n, ps) => ({ info: { queueId: 420, gameDuration: 1800, gameCreation: now - n * 3600e3, participants: ps } });
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'builds-'));
const st = new B.BuildStore({ dir, itemCat, runeTrees: () => trees, now: () => now });
const champOf = p => p.championName;
for (let i = 0; i < 40; i++) st.add(game(i, [part('Varus', 'BOTTOM', i % 4 !== 0, [3001, 3002, 3301, 3003], onhitRunes)]), champOf); // 40 on-hit, 30 victoires
for (let i = 0; i < 20; i++) st.add(game(i, [part('Varus', 'BOTTOM', i % 2 === 0, [3101, 3301, 3102], letaRunes)]), champOf); // 20 létalité
st.add(game(1, [part('Varus', 'BOTTOM', true, [3201], onhitRunes)]), champOf); // 1 seul objet fini : pas compté
assert.strictEqual(st.add({ info: { queueId: 420, gameDuration: 600, gameCreation: now, participants: [part('Varus', 'BOTTOM', true, [3001, 3002], onhitRunes)] } }, champOf), 0, 'partie trop courte');
const sm = st.summary();
const v = sm.BOTTOM.Varus;
assert.deepStrictEqual([v.g, v.w], [60, 40]);
assert.deepStrictEqual(v.su, [[4, 7], 100]);
assert.deepStrictEqual(v.st.map(x => [x.k, x.g, x.w]), [['onhit', 40, 30], ['leta', 20, 10]]);
assert.deepStrictEqual(v.st[0].it.map(x => x[0]), [3001, 3002, 3003]);
assert.deepStrictEqual(v.st[0].bo, [3301, 100]);
assert.deepStrictEqual(v.st[0].pg, { p: 8000, k: 8008, kp: 100, pr: [9111, 9104, 8017], s: 8100, sr: [8139, 8135], sh: [5005, 5008, 5011] });
assert.deepStrictEqual(v.st[1].pg.k, 8005);
// fenêtre de 30 jours : une partie de 40 jours n'est pas comptée ; sauvegarde puis relecture
assert.strictEqual(st.add(game(40 * 24, [part('Varus', 'BOTTOM', true, [3001, 3002], onhitRunes)]), champOf), 0);
st.save(true);
const st2 = new B.BuildStore({ dir, itemCat, runeTrees: () => trees, now: () => now });
assert.deepStrictEqual(st2.summary(), sm);
// 33 jours plus tard : tout est sorti de la fenêtre
const st3 = new B.BuildStore({ dir, itemCat, runeTrees: () => trees, now: () => now + 33 * 86400000 });
assert.deepStrictEqual(st3.summary(), {});
console.log('✅ Builds et runes (Diamant+) : tests OK');
