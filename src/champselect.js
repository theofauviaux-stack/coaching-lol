// Sélection des champions (1.6.65) : lecture de la sélection en cours dans le client LoL (API locale du client,
// /lol-champ-select/v1/session). Rien n'est envoyé ailleurs : l'interface s'en sert pour proposer des picks.
//  - mine : mon équipe, dans l'ordre des emplacements (champion verrouillé, champion survolé, poste attribué)
//  - theirs : l'équipe d'en face (champions déjà choisis ; leurs postes ne sont pas donnés par le client)
//  - bans : champions bannis des deux côtés (bansMine, bansTheirs : par équipe)
const POS = { top: 'T', jungle: 'J', middle: 'M', mid: 'M', bottom: 'A', bot: 'A', utility: 'S', support: 'S' };

function parse(cs, champOfKey) {
  if (!cs || !Array.isArray(cs.myTeam) || !cs.myTeam.length) return null;
  if (cs.isCustomGame || cs.isSpectating) return null; // practice tool, partie personnalisée : pas de draft à proposer
  const nm = id => (Number(id) > 0 ? champOfKey(Number(id)) || null : null);
  const acts = [].concat(...(Array.isArray(cs.actions) ? cs.actions : []).map(a => (Array.isArray(a) ? a : [a])));
  const done = (cell, type) => acts.some(a => a && a.type === type && a.actorCellId === cell && a.completed);
  const myCells = new Set(cs.myTeam.map(m => m.cellId));
  const bansMine = new Set(), bansTheirs = new Set();
  for (const a of acts) if (a && a.type === 'ban' && a.completed && a.championId > 0) (myCells.has(a.actorCellId) ? bansMine : bansTheirs).add(nm(a.championId));
  for (const id of (cs.bans && cs.bans.myTeamBans) || []) if (id > 0) bansMine.add(nm(id));
  for (const id of (cs.bans && cs.bans.theirTeamBans) || []) if (id > 0) bansTheirs.add(nm(id));
  bansMine.delete(null); bansTheirs.delete(null);
  const bans = new Set([...bansMine, ...bansTheirs]);
  const mine = cs.myTeam.map(m => {
    const locked = done(m.cellId, 'pick');
    const champ = nm(m.championId);
    return {
      cell: m.cellId,
      champ: locked ? champ : null,
      hover: locked ? null : champ || nm(m.championPickIntent),
      lane: POS[String(m.assignedPosition || '').toLowerCase()] || '',
      me: m.cellId === cs.localPlayerCellId
    };
  });
  const theirs = (Array.isArray(cs.theirTeam) ? cs.theirTeam : []).map(m => ({ cell: m.cellId, champ: nm(m.championId) }));
  const ph = (cs.timer && cs.timer.phase) || '';
  return { mine, theirs, bans: [...bans], bansMine: [...bansMine], bansTheirs: [...bansTheirs], phase: ph, ranked: mine.some(m => m.lane) };
}

// Partie en cours (1.6.66) : l'API de la partie (https://127.0.0.1:2999/liveclientdata/allgamedata) quand la sélection
// n'a pas été vue (app ouverte en pleine partie) ; et mes objets du moment, pour les repérer dans les builds.
const LIVE_POS = { TOP: 'T', JUNGLE: 'J', MIDDLE: 'M', BOTTOM: 'A', UTILITY: 'S' };
function parseLive(g, idOfName) {
  const players = (g && Array.isArray(g.allPlayers)) ? g.allPlayers : [];
  if (!players.length) return null;
  const ap = g.activePlayer || {};
  const key = p => p.riotId || p.summonerName || '';
  const meName = ap.riotId || ap.summonerName || '';
  const me = players.find(p => key(p) === meName) || null;
  const team = me ? me.team : 'ORDER';
  const champ = p => { const raw = String(p.rawChampionName || '').replace(/^game_character_displayname_/, ''); return raw || idOfName(p.championName) || null; };
  const side = (t, mine) => players.filter(p => (p.team === team) === mine).map((p, i) => ({ cell: i + (mine ? 0 : 5), champ: champ(p), hover: null, lane: LIVE_POS[p.position] || '', me: p === me }));
  const items = me ? (me.items || []).slice().sort((a, b) => (a.slot || 0) - (b.slot || 0)).map(x => Number(x.itemID)).filter(Boolean) : [];
  return {
    cs: { mine: side(team, true), theirs: side(team, false).map(x => ({ cell: x.cell, champ: x.champ, lane: x.lane })), bans: [], bansMine: [], bansTheirs: [], phase: '', ranked: players.some(p => p.position), live: true },
    items, min: Math.floor(((g.gameData && g.gameData.gameTime) || 0) / 60), mode: String((g.gameData && g.gameData.gameMode) || '')
  };
}

module.exports = { parse, parseLive, POS };
