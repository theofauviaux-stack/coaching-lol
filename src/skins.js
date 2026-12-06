// Skins joués (1.6.60). L'API de Riot ne donne pas le skin d'une partie, mais le jeu l'écrit dans son journal
// (dossier « Logs/GameLogs » de League of Legends, un dossier par partie jouée ou regardée sur l'ordinateur) :
//   … -GameID=8067618782 …
//   … ROST| CONNECTION READY | TeamOrder 3) 'SUPERMOVA#EUW' - Champion(DrMundo) SkinID(4) TeamBuilderRole(NONE) …
//   … ROST| CONNECTION READY | TeamOrder 1) 'SecretAlmasty#EUW' **LOCAL** - Champion(Naafiri) SkinID(0) … (le joueur de l'ordinateur)
//   … ROST| CONNECTION READY | TeamChaos 2) 'Hisoka Killua#420' - Champion(Katarina) SkinID(9) … (équipe rouge)
// 1.6.64 : « **LOCAL** » et « TeamChaos » n'étaient pas lus (version du lecteur : PARSER, les journaux sont relus quand elle change).
// L'app lit ces journaux (et le client LoL ouvert) et garde le skin de chaque partie des joueurs suivis.

const norm = s => String(s || '').toLowerCase().replace(/\s+/g, '');

// journal d'une partie → { gameId, players: [{ riotId, champ, skin }] } (null si ce n'est pas une partie)
function parseGameLog(text) {
  const t = String(text || '');
  const m = /GameID[=(](\d{5,})/.exec(t);
  if (!m) return null;
  const players = [];
  const seen = new Set();
  const re = /CONNECTION READY \| Team[A-Za-z]+ \d+\) '([^']{3,40})'(?: \*\*LOCAL\*\*)? - Champion\(([A-Za-z0-9]{2,30})\) SkinID\((\d{1,4})\)/g;
  let x;
  while ((x = re.exec(t))) {
    const k = norm(x[1]);
    if (seen.has(k)) continue;
    seen.add(k);
    players.push({ riotId: x[1], champ: x[2], skin: Number(x[3]) % 1000 });
  }
  return players.length ? { gameId: m[1], players } : null;
}

// données gardées sur l'ordinateur (skins.json) :
//   { v: 2, games: { '<gameId>|<riot id>': { c, n, at } }, byPlayer: { '<riot id>': { <champion>: { <skin>: parties } } },
//     profile: { '<riot id>': { c, n } }, scanned: { '<dossier du journal>': 1 } }
function empty() { return { v: 2, games: {}, byPlayer: {}, profile: {}, scanned: {} }; }
function load(raw) {
  const s = raw && typeof raw === 'object' && raw.v === 2 ? raw : empty(); // 1.6.59 : rien d'utile à garder
  for (const k of ['games', 'byPlayer', 'profile', 'scanned']) if (!s[k] || typeof s[k] !== 'object') s[k] = {};
  return s;
}

// une partie d'un joueur ; false si déjà connue ou incomplète
function record(s, gameId, riotId, champ, num, now = Date.now()) {
  const who = norm(riotId);
  if (!gameId || !who || !champ || num === null || num === undefined || !Number.isFinite(Number(num))) return false;
  const key = gameId + '|' + who;
  if (s.games[key]) return false;
  const n = Number(num) % 1000;
  s.games[key] = { c: champ, n, at: now };
  const bp = s.byPlayer[who] = s.byPlayer[who] || {};
  bp[champ] = bp[champ] || {};
  bp[champ][n] = (bp[champ][n] || 0) + 1;
  const keys = Object.keys(s.games);
  if (keys.length > 3000) keys.sort((a, b) => s.games[a].at - s.games[b].at).slice(0, keys.length - 3000).forEach(k => delete s.games[k]);
  return true;
}

// skin préféré de chaque champion, par joueur : le plus joué (à égalité, le plus récent numéro)
function favorites(s) {
  const out = {};
  for (const [who, champs] of Object.entries(s.byPlayer)) {
    out[who] = {};
    for (const [c, nums] of Object.entries(champs)) {
      const best = Object.entries(nums).sort((a, b) => b[1] - a[1] || Number(b[0]) - Number(a[0]))[0];
      if (best) out[who][c] = Number(best[0]);
    }
  }
  return out;
}

// ligne « skins » envoyée au serveur par l'app du joueur (moins de 8 000 caractères) :
//   { g: { '<gameId>': '<champion>:<skin>' } (parties les plus récentes), f: { <champion>: skin }, p: '<champion>:<skin>' }
function serverRow(s, riotId, max = 7500) {
  const who = norm(riotId);
  const mine = Object.entries(s.games).filter(([k]) => k.endsWith('|' + who)).sort((a, b) => b[1].at - a[1].at);
  const f = (favorites(s)[who]) || {};
  const pr = s.profile[who];
  const row = { g: {}, f: {} };
  for (const [c, n] of Object.entries(f).slice(0, 60)) row.f[c] = n;
  if (pr) row.p = pr.c + ':' + pr.n;
  for (const [k, v] of mine) {
    row.g[k.split('|')[0]] = v.c + ':' + v.n;
    if (JSON.stringify(row).length > max) { delete row.g[k.split('|')[0]]; break; }
  }
  return row;
}

const PARSER = 2;

module.exports = { PARSER, norm, parseGameLog, empty, load, record, favorites, serverRow };
