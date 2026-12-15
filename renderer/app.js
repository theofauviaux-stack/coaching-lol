/* global Stats, Charts, icon */
'use strict';

// ======================================================================== constantes
const ROLES = ['Top', 'Jungle', 'Mid', 'ADC', 'Support'];
const REGIONS = ['euw', 'eune', 'na', 'kr', 'br', 'jp', 'lan', 'las', 'oce', 'tr', 'ru', 'me', 'sg', 'tw', 'vn'];
const RANGS = ['Fer', 'Bronze', 'Argent', 'Or', 'Platine', 'Émeraude', 'Diamant', 'Maître', 'Grand Maître', 'Challenger'];
const STATUTS = ['À faire', 'En cours', 'Acquis', 'Abandonné'];
const STATUT_CHIP = { 'Acquis': 'accent', 'En cours': 'blue', 'À faire': 'amber', 'Abandonné': '' };
const OBJ_GROUPS = [
  ['Résultats', ['Taux de victoire', 'KDA', 'KP', 'Morts moyennes']],
  ['Farm & laning', ['CS/min', 'CS à 10 min', 'Or/min', 'Morts avant 15 min', 'Écart or à 10 min', 'Écart XP à 10 min', 'Écart or à 15 min']],
  ['Vision', ['Vision/min', 'Wards posées', 'Wards détruites', 'Pinks achetées']],
  ['Combat & mental', ['Dégâts/min', 'Note mentale', '% objectifs de partie atteints', 'LP net']]
];
const OBJ_KEYS = OBJ_GROUPS.flatMap(g => g[1]);
const PCT_KEYS = new Set(['Taux de victoire', 'KP', '% objectifs de partie atteints']);
const DL = {
  mac: 'https://github.com/theofauviaux-stack/coaching-lol/releases/latest/download/Coaching-LoL-Mac.dmg',
  win: 'https://github.com/theofauviaux-stack/coaching-lol/releases/latest/download/Coaching-LoL-Windows.exe',
  page: 'https://github.com/theofauviaux-stack/coaching-lol/releases/latest'
};
const linksText = () => `Mac : ${DL.mac}\nWindows : ${DL.win}`;
const inviteText = p => `Salut ${gameName(p)} ! Voici ton espace de coaching LoL.

1. Télécharge l'app :
   Mac : ${DL.mac}
   Windows : ${DL.win}
2. Installe-la et ouvre-la.
   Mac : glisse l'app dans Applications ; si macOS la bloque, va dans Réglages Système › Confidentialité et sécurité › « Ouvrir quand même ».
   Windows : si « Windows a protégé votre ordinateur » s'affiche, clique sur « Informations complémentaires » puis « Exécuter quand même ».
3. Entre ton code à 4 chiffres : ${p.code || '????'}

Tu y retrouves tes stats, tes parties, tes objectifs et nos séances. L'app se met à jour toute seule.`;
async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); } catch (e) { toast('Copie impossible : ' + e.message, 'err'); }
}
const PERIODS = [['10', '10 dernières'], ['20', '20 dernières'], ['all', 'Toutes'], ['coach', 'Depuis le coaching']];

const state = {
  data: null, page: 'accueil', playerId: null, period: '20', metric: null, sessionOpen: null, settingsTab: 'joueur',
  code: '', setupFirst: null, busy: false, loginMsg: '', shake: false, loginView: 'welcome', wlOut: false, updBusy: false, updMsg: '',
  gameFilter: 'all', gameRoles: {}, q: '', showCodes: {}, drawer: null, pending: false,
  collapsed: (() => { try { return localStorage.getItem('collapsed') === '1'; } catch (e) { return false; } })()
};

// ======================================================================== utilitaires
const $ = s => document.querySelector(s);
const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const opt = (v, cur, label) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(label === undefined ? v : label)}</option>`;
const dateFr = t => (t ? new Date(t).toLocaleDateString('fr-FR') : '—');
const dateLong = t => (t ? new Date(t).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }) : '—');
const dateTimeFr = t => (t ? new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—');
const isoDay = t => (t ? new Date(t).toISOString().slice(0, 10) : '');
const ago = t => {
  if (!t) return 'jamais';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'à l\'instant';
  if (m < 60) return 'il y a ' + m + ' min';
  if (m < 48 * 60) return 'il y a ' + Math.round(m / 60) + ' h';
  return 'le ' + dateFr(t);
};
const D = () => state.data;
const isCoach = () => D().session && D().session.role === 'coach';
const canEdit = () => D().session && !D().session.readOnly;
const player = () => (D().players || []).find(p => p.id === state.playerId) || null;
const settingsOf = p => ({
  cards: (p && p.cards && p.cards.length ? p.cards : D().settings.cards) || [],
  axes: (p && p.axes && p.axes.length ? p.axes : D().settings.axes) || []
});
const gameName = p => String(p ? p.riotId : '').split('#')[0];
const initials = s => String(s || '?').replace(/[^A-Za-zÀ-ÿ0-9 ]/g, ' ').trim().split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || '?';

// champions : noms français et images Data Dragon
// un champion par son id Riot (« Kaisa ») ou par son nom (« Kai'Sa », « Wukong », « Nunu & Willump ») : sans accents, espaces ni apostrophes
const champNorm = c => String(c || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const champByName = new WeakMap();
const champInfo = c => {
  const m = D() && D().settings.champs;
  if (!m || !c) return null;
  const k = String(c).toLowerCase();
  if (m[k]) return m[k];
  let idx = champByName.get(m);
  if (!idx) { idx = {}; for (const v of Object.values(m)) { idx[champNorm(v[0])] = v; idx[champNorm(v[1])] = v; } champByName.set(m, idx); }
  return idx[champNorm(c)] || null;
};
const champImg = c => {
  const v = D() && D().settings.ddVersion;
  if (!v || !c) return '';
  const ci = champInfo(c);
  const key = ci ? ci[0] : String(c).replace(/[ '.]/g, '').replace('FiddleSticks', 'Fiddlesticks');
  return `https://ddragon.leagueoflegends.com/cdn/${v}/img/champion/${key}.png`;
};
const champ = c => { const ci = champInfo(c); return esc(ci ? ci[1] : c); };
const img = (c, cls = 'ico') => (champImg(c) ? `<img class="${cls}" src="${champImg(c)}" alt="">` : '');

function toast(msg, kind = 'ok', ms = 3200) {
  const t = $('#toast');
  t.innerHTML = icon(kind === 'err' ? 'alert' : 'check', 16, kind === 'err' ? 'red' : 'ok') + `<span>${esc(msg)}</span>`;
  t.classList.remove('hidden');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.add('hidden'), ms);
}

// réponse d'une action : nouvelles données + message
function apply(r, okMsg) {
  if (!r) return false;
  if (r.data) state.data = r.data;
  if (r.ok) { if (okMsg || r.message) toast(okMsg || r.message); render(); return true; }
  if (r.message) toast(r.message, 'err', 5000);
  render();
  return false;
}

// ======================================================================== créneaux de coaching (heure de Paris)
const TZ = 'Europe/Paris';
const HOURS = [17, 18, 19, 20, 21, 22, 23];
const BOOK_DAYS = 14;
function parisParts(date) {
  const o = {};
  for (const p of new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(date)) o[p.type] = Number(p.value);
  return o;
}
function parisOffsetMin(date) {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: TZ, timeZoneName: 'longOffset' }).formatToParts(date).find(p => p.type === 'timeZoneName');
  const m = part && part.value.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
}
// créneau « jour J (0 = aujourd'hui, à Paris), heure h » → instant exact
function slotTime(dayOffset, h) {
  const t = parisParts(new Date());
  const guess = Date.UTC(t.year, t.month - 1, t.day + dayOffset, h);
  return guess - parisOffsetMin(new Date(guess)) * 60000;
}
const dayLabel = ms => new Date(ms).toLocaleDateString('fr-FR', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
const dayLong = ms => new Date(ms).toLocaleDateString('fr-FR', { timeZone: TZ, weekday: 'long', day: 'numeric', month: 'long' });
const hourOf = ms => parisParts(new Date(ms)).hour;
const slotText = ms => `${dayLong(ms)}, ${hourOf(ms)} h – ${(hourOf(ms) + 1) % 24} h`;
const parisDay = ms => { const p = parisParts(new Date(ms)); return p.year + '-' + p.month + '-' + p.day; };
const ACTIVE = ['en_attente', 'proposee', 'acceptee', 'en_cours'];
const bSlot = b => new Date(b.status === 'proposee' ? b.proposed : b.start).getTime();
const BK_LABEL = { en_attente: 'En attente de réponse', proposee: 'Nouvel horaire proposé', acceptee: 'Confirmé', en_cours: 'En coaching', terminee: 'Terminé', annulee: 'Annulé', refusee: 'Refusé', expiree: 'Sans réponse' };
const BK_CHIP = { en_attente: 'amber', proposee: 'blue', acceptee: 'accent', en_cours: 'accent', terminee: '', annulee: '', refusee: 'red', expiree: '' };
const BK = () => D().bookings;
const fmtClock = ms => { const s = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };

// grille de créneaux. mode « joueur » : ses réservations ; mode « proposer » : le coach choisit un horaire pour une demande
function slotGrid({ mode, playerId, bookingId }) {
  const bk = BK();
  const week = state.bookWeek || 0;
  const days = Array.from({ length: 7 }, (_, i) => i + week * 7);
  let mine = [], busy = [];
  if (mode === 'joueur') { mine = bk.mine || []; busy = (bk.busy || []).map(x => new Date(x).getTime()); }
  else { const all = (bk.all || []).filter(b => b.id !== bookingId && ACTIVE.includes(b.status)); mine = all.filter(b => b.playerId === playerId); busy = all.filter(b => b.playerId !== playerId).map(bSlot); }
  const mineActive = mine.filter(b => ACTIVE.includes(b.status));
  const perDay = {};
  for (const b of mineActive) perDay[parisDay(bSlot(b))] = (perDay[parisDay(bSlot(b))] || 0) + 1;
  const now = Date.now();
  const head = days.map(d => `<th>${esc(dayLabel(slotTime(d, 17)))}</th>`).join('');
  const rows = HOURS.map(h => `<tr><td class="l muted">${h} h</td>${days.map(d => {
    const t = slotTime(d, h);
    const own = mineActive.find(b => bSlot(b) === t);
    if (own) return `<td><button class="slot mine ${own.status}" data-action="slot-mine" data-id="${own.id}">${own.status === 'acceptee' || own.status === 'en_cours' ? 'Confirmé' : own.status === 'proposee' ? 'Proposé' : 'Demandé'}</button></td>`;
    if (t <= now) return '<td><span class="slot past"></span></td>';
    if (busy.includes(t)) return '<td><span class="slot busy">Pris</span></td>';
    if (t > now + 30 * 864e5) return '<td><span class="slot past"></span></td>';
    if ((perDay[parisDay(t)] || 0) >= 2) return '<td><span class="slot full" data-tip="2 h maximum par jour">—</span></td>';
    return `<td><button class="slot free" data-action="${mode === 'joueur' ? 'slot-free' : 'slot-propose'}" data-t="${t}" ${bookingId ? `data-id="${bookingId}"` : ''}>Libre</button></td>`;
  }).join('')}</tr>`).join('');
  return `<div class="row" style="margin:6px 0 10px"><div class="seg">
      <button class="${week === 0 ? 'on' : ''}" data-action="book-week" data-v="0">Cette semaine</button>
      <button class="${week === 1 ? 'on' : ''}" data-action="book-week" data-v="1">Semaine suivante</button></div>
      <span class="muted small">Créneaux d'1 h, de 17 h à minuit (heure de Paris). 2 h maximum par jour.</span></div>
    <table class="table slots"><tr><th class="l"></th>${head}</tr>${rows}</table>`;
}

// ======================================================================== statistiques par période
function roleGames(p) { return Stats.playerGames(D(), p, ''); }
function periodGames(p) {
  const all = roleGames(p);
  if (state.period === '10') return all.slice(-10);
  if (state.period === '20') return all.slice(-20);
  if (state.period === 'coach' && p.startDate) { const t = new Date(p.startDate).getTime(); return all.filter(g => g.date >= t); }
  return all;
}
const metricOf = label => { const k = Stats.KPIS.find(x => x[0] === label); return k ? k[3] : null; };
const fmtOf = label => { const k = Stats.KPIS.find(x => x[0] === label); return k ? k[2] : 'dec2'; };
const axisFmt = f => (f === 'pct' ? (v => Math.round(v * 100) + '%') : f === 'diff' || f === 'int' ? (v => Math.round(v).toLocaleString('fr-FR')) : (v => v.toFixed(1).replace('.', ',')));
const lastRank = p => (D().ranks || []).filter(r => r.playerId === p.id).sort((a, b) => b.date - a.date)[0] || null;
const ranksOf = p => (D().ranks || []).filter(r => r.playerId === p.id && r.score !== null && r.score !== undefined).sort((a, b) => a.date - b.date);
const TIER_SHORT = ['Fer', 'Bronze', 'Argent', 'Or', 'Plat.', 'Émer.', 'Diam.'];
const DIV_TXT = ['IV', 'III', 'II', 'I'];
// score de rang (palier × 400 + division × 100 + LP ; Maître et plus = 2 800 + LP) → texte lisible
const scoreText = v => (v >= 2800 ? Math.round(v - 2800) + ' LP' : `${TIER_SHORT[Math.max(0, Math.floor(v / 400))] || '?'} ${DIV_TXT[Math.floor((v % 400) / 100)] || ''}`);
// LP gagnés sur la période : rang actuel moins le rang au début de la période,
// ou au moment où le profil a été ajouté si la période commence avant (premier relevé).
function lpNet(p, gs) {
  const snaps = ranksOf(p);
  if (!snaps.length) return null;
  const start = gs.length ? gs[0].date : Date.now();
  const before = snaps.filter(s => s.date <= start);
  const base = before.length ? before[before.length - 1] : snaps[0];
  return { value: snaps[snaps.length - 1].score - base.score, from: base.date, sinceAdded: !before.length || base === snaps[0] };
}
function applyLpNet(p, rows, gs) {
  const r = rows.find(x => x.label === 'LP net');
  const n = lpNet(p, gs);
  if (!r || !n) return;
  r.value = n.value;
  r.ok = Stats.status(n.value, r.obj);
  r.progress = Stats.progress(n.value, r.obj);
  r.lpFrom = n;
}

function lpCell(g) {
  if (g.lpDelta === null || g.lpDelta === undefined) return '<span class="faint" data-tip="LP inconnus : partie jouée avant le début du suivi, ou plusieurs parties entre deux relevés de rang.">—</span>';
  const cls = g.lpDelta > 0 ? 'ok' : g.lpDelta < 0 ? 'red' : 'muted';
  const tip = g.lpManual ? 'Saisi à la main' : g.lpEstimated ? 'Estimation : plusieurs parties ont été jouées entre deux relevés de rang' : 'Calculé à partir du rang avant et après la partie';
  return `<span class="${cls}" data-tip="${tip}">${g.lpEstimated ? '≈ ' : ''}${Stats.fmt(g.lpDelta, 'diff')}</span>`;
}
const dots = gs => `<div class="dots">${gs.map(g => `<i class="${g.win ? 'w' : 'l'}"></i>`).join('')}</div>`;
const winrate = gs => (gs.length ? gs.filter(g => g.win).length / gs.length : null);
function gameTip(g, label, value) {
  return `${champInfo(g.champion) ? champInfo(g.champion)[1] : g.champion}${g.opponent ? ' contre ' + (champInfo(g.opponent) ? champInfo(g.opponent)[1] : g.opponent) : ''}\n${g.win ? 'Victoire' : 'Défaite'} · ${g.kills}/${g.deaths}/${g.assists} · ${dateFr(g.date)}${label ? '\n' + label + ' : ' + value : ''}\nClique pour le détail`;
}

// ======================================================================== rendu
function render() {
  const d = D();
  if (!d) return;
  hideTip();
  renderAmbient();
  if (d.locked) {
    state.shown = null; // après la connexion, la page sera recréée (avec son animation d'entrée)
    if (!$('#app').classList.contains('hidden')) { state.loginView = 'welcome'; state.code = ''; state.setupFirst = null; } // déconnexion : retour à l'accueil
    $('#app').classList.add('hidden');
    closeDrawer(true); closeModal();
    $('#login').classList.remove('hidden');
    renderLogin();
    return;
  }
  $('#login').classList.add('hidden');
  if ($('#login').firstChild) $('#login').innerHTML = '';
  $('#app').classList.remove('hidden');
  if (d.session.role === 'joueur') state.playerId = d.session.playerId;
  if (state.playerId && !player()) state.playerId = null;
  if (!state.playerId && d.players.length) state.playerId = d.players[0].id;
  if (!pages().some(x => x.id === state.page)) state.page = 'accueil';
  $('#app').classList.toggle('collapsed', state.collapsed);
  renderSidebar();
  renderTopbar();
  const focus = rememberFocus();
  // maintenance des Counterpicks ADC : chez les joueurs, seuls Entraînement et Cours restent ouverts
  const maint = maintenance();
  const body = maint && !isCoach() && !MAINT_OPEN.includes(state.page) ? pageMaintenance() : PAGES[state.page]();
  const dashWide = ((state.page === 'accueil' && !isCoach()) || ['dashboard', 'draft', 'streams', 'entrainement', 'cours'].includes(state.page)) && !(maint && !isCoach() && !MAINT_OPEN.includes(state.page)); // accueil du joueur et tableau de bord : toute la largeur
  const html = `<div class="wrap${dashWide ? ' wide' : ''}">${maint && isCoach() ? maintBanner() : ''}${povBanner()}${body}</div>`;
  const view = [state.page, state.playerId, state.settingsTab].join('|');
  if (!state.shown || state.shown.view !== view || !$('#page .wrap')) {
    $('#page').innerHTML = html; // nouvelle page : on la crée (petite animation d'entrée)
  } else {
    morph($('#page'), html); // même page, nouvelles données : on ne touche qu'à ce qui a changé
  }
  state.shown = { view };
  window.api.uiState({ page: state.page, playerId: state.playerId, settingsTab: state.settingsTab, period: state.period });
  restoreFocus(focus);
  if (state.drawer) renderDrawer();
  hookImages();
  syncStreamPlayers();
}

function rememberFocus() {
  const a = document.activeElement;
  if (!a || !a.id || !$('#page').contains(a)) return null;
  return { id: a.id, start: a.selectionStart, end: a.selectionEnd };
}
function restoreFocus(f) {
  if (!f) return;
  const el = document.getElementById(f.id);
  if (!el) return;
  el.focus();
  try { el.setSelectionRange(f.start, f.end); } catch (e) { /* champ sans curseur */ }
}
function hookImages() {
  document.querySelectorAll('img').forEach(i => {
    const fail = () => {
      if (i.dataset.fb && i.getAttribute('src') !== i.dataset.fb) i.src = i.dataset.fb;
      else if (i.parentElement && i.parentElement.classList.contains('logo')) i.parentElement.classList.add('broken'); // logo d'équipe introuvable : le sigle à la place
      else i.style.visibility = 'hidden';
    };
    if (!i.dataset.hk) { i.dataset.hk = '1'; i.addEventListener('error', fail); }
    if (i.complete && i.getAttribute('src') && !i.naturalWidth) fail();
  });
}

// Mise à jour « sans saut » : au lieu de tout recréer (images rechargées, animation d'entrée rejouée,
// survol perdu), on compare le nouveau contenu à l'ancien et on ne modifie que ce qui a changé.
function morph(el, html) {
  const next = document.createElement('div');
  next.innerHTML = html;
  morphChildren(el, next);
}
function nodeKey(n) {
  if (n.nodeType !== 1) return null;
  if (n.id) return '#' + n.id;
  const k = n.getAttribute('data-id') || n.getAttribute('data-page') || n.getAttribute('data-mid');
  return k ? n.tagName + '|' + (n.getAttribute('data-action') || '') + '|' + k : null;
}
function morphChildren(cur, next) {
  const old = Array.from(cur.childNodes);
  const keyed = new Map();
  for (const n of old) { const k = nodeKey(n); if (k) { if (!keyed.has(k)) keyed.set(k, []); keyed.get(k).push(n); } }
  const used = new Set();
  let ptr = 0;
  const wanted = Array.from(next.childNodes);
  wanted.forEach((y, i) => {
    const k = nodeKey(y);
    let x = null;
    if (k) {
      const q = keyed.get(k);
      while (q && q.length && !x) { const c = q.shift(); if (!used.has(c)) x = c; }
    } else {
      while (ptr < old.length && (used.has(old[ptr]) || nodeKey(old[ptr]))) ptr++;
      const c = old[ptr];
      if (c && c.nodeType === y.nodeType && (c.nodeType !== 1 || c.tagName === y.tagName)) { x = c; ptr++; }
    }
    const at = cur.childNodes[i] || null;
    if (!x) { cur.insertBefore(y, at); return; }
    used.add(x);
    if (x !== at) cur.insertBefore(x, at);
    morphNode(x, y);
  });
  while (cur.childNodes.length > wanted.length) cur.removeChild(cur.lastChild);
}
function morphNode(x, y) {
  if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
  for (const a of Array.from(x.attributes)) if (!y.hasAttribute(a.name) && a.name !== 'data-hk') x.removeAttribute(a.name);
  for (const a of Array.from(y.attributes)) if (x.getAttribute(a.name) !== a.value) x.setAttribute(a.name, a.value);
  const tag = x.tagName;
  if (tag === 'TEXTAREA') { if (x.value !== y.value) x.value = y.value; return; }
  if (x.hasAttribute('data-keep')) return; // contenu géré à la main (fondu du fond des Counterpicks)
  morphChildren(x, y);
  if (tag === 'INPUT') {
    if (x.type === 'checkbox' || x.type === 'radio') x.checked = y.checked;
    else if (x.value !== y.value) x.value = y.value;
  } else if (tag === 'SELECT' && x.value !== y.value) x.value = y.value;
}
const isTyping = () => {
  const a = document.activeElement;
  return a && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName) && a.id !== 'q';
};

// ======================================================================== accueil et écran de code
// L'app s'ouvre sur un accueil animé (carte de la Faille, wards qui s'allument, l'œil « Vision » qui suit la souris).
// Un clic sur l'œil (ou Entrée, ou un chiffre tapé au clavier) ouvre le pavé du code ; Échap ou un clic à côté y revient.
const WL_WARDS = [[27, 33, 0], [70, 68, 1.3], [38, 61, 2.6], [61, 38, 3.9], [22, 62, 5.2], [78, 40, 0.7], [50, 50, 2], [57, 81, 3.3], [44, 19, 4.6], [84, 84, 5.9]];
function riftSvg() {
  // la carte est dessinée une fois (rien ne bouge dedans) ; les wards sont des calques HTML posés dessus,
  // animés seulement en transform/opacity : la carte graphique s'en charge, sans redessiner la carte
  const wards = WL_WARDS.map(([x, y, dl], i) => `<span class="wl-ward ${i === 6 ? 'pink' : ''}" style="left:${x}%;top:${y}%;--dl:${dl}s"><i class="vis"></i><i class="dot"></i></span>`).join('');
  const towers = [[11, 64], [11, 38], [36, 11], [62, 11], [36, 89], [64, 89], [89, 62], [89, 36], [31, 69], [41, 59], [59, 41], [69, 31]]
    .map(([x, y]) => `<rect class="tw" x="${x - 1.1}" y="${y - 1.1}" width="2.2" height="2.2" rx=".5"/>`).join('');
  return `<div class="wl-world" aria-hidden="true"><svg class="wl-map" viewBox="0 0 100 100">
    <path class="river" d="M14 14C30 34 42 44 50 50S70 66 86 86"/>
    <path class="lane" d="M11 86V11H86"/><path class="lane" d="M14 89H89V14"/><path class="lane" d="M16 84L84 16"/>
    <circle class="base ally" cx="9" cy="91" r="5"/><circle class="base enemy" cx="91" cy="9" r="5"/>${towers}</svg><div class="wl-wards">${wards}</div></div>`;
}
function eyeSvg() {
  return `<svg class="wl-eye-svg" viewBox="0 0 100 100" aria-hidden="true">
    <defs><clipPath id="wl-clip"><path d="M8 50C21 30 35 22 50 22s29 8 42 28C79 70 65 78 50 78S21 70 8 50Z"/></clipPath></defs>
    <g class="wl-lid"><path class="white" d="M8 50C21 30 35 22 50 22s29 8 42 28C79 70 65 78 50 78S21 70 8 50Z"/>
      <g clip-path="url(#wl-clip)"><g id="wl-pupil"><circle class="iris" cx="50" cy="50" r="19"/><circle class="core" cx="50" cy="50" r="9"/><circle class="glint" cx="57" cy="43" r="4"/></g></g></g></svg>`;
}
function loginFoot(d) {
  return !d.coachMachine && !d.cloudConfigured ? 'Cet ordinateur n\'est relié à aucun coach.' : 'Coaching LoL · version ' + esc(d.appVersion);
}
function welcomeHtml(d) {
  const h = new Date().getHours();
  const hello = h >= 18 || h < 5 ? 'Bonsoir' : 'Bonjour';
  const hint = d.setup ? 'Première ouverture : clique sur l\'œil pour créer ton code coach' : 'Clique sur l\'œil pour entrer ton code';
  return `<div class="welcome ${state.wlOut ? 'out' : ''}">
    ${riftSvg()}
    <div class="wl-fog"></div>
    <div class="wl-center">
      <div class="wl-hello">${hello}</div>
      <button class="wl-eye" data-login="open" aria-label="${d.setup ? 'Créer le code coach' : 'Entrer mon code'}">
        <span class="wl-sweep"></span><span class="wl-halo"></span>${eyeSvg()}</button>
      <h1 class="wl-title">Coaching <span>LoL</span></h1>
      <div class="wl-tag">Tes parties, ta vision, ta progression.</div>
      <div class="wl-hint"><span class="wl-arrow">↑</span> ${hint}<small>ou tape-le directement au clavier</small></div>
    </div>
    <div class="login-foot wl-foot">${loginFoot(d)}</div></div>`;
}
function codeHtml(d) {
  const setup = d.setup;
  const title = setup ? (state.setupFirst ? 'Confirme ton code coach' : 'Crée ton code coach') : 'Entre ton code';
  const sub = setup
    ? (state.setupFirst ? 'Tape-le une deuxième fois.' : 'Il ouvrira tous tes joueurs. 4 chiffres, à garder pour toi.')
    : 'Ton code joueur, ou le code coach.';
  const boxes = [0, 1, 2, 3].map(i => `<div class="${i < state.code.length ? 'full' : ''} ${i === state.code.length && !state.busy ? 'on' : ''}"></div>`).join('');
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'back'].map(k =>
    k === '' ? '<button class="blank" tabindex="-1"></button>'
      : k === 'back' ? `<button data-key="back" aria-label="Effacer">${icon('delete', 22)}</button>`
        : `<button data-key="${k}">${k}</button>`).join('');
  let msg = state.loginMsg;
  if (!msg && d.blockedMs) msg = 'Trop d\'essais. Réessaie dans ' + Math.ceil(d.blockedMs / 1000) + ' s.';
  return `<div class="login-card">
    <button class="login-back" data-login="back" title="Retour à l'accueil (Échap)">${icon('chevron', 14, 'flip')} Accueil</button>
    <div class="logo">${brandLogo(54, 'Coaching LoL')}</div>
    <h1>${title}</h1><div class="sub">${sub}</div>
    <div class="boxes ${state.shake ? 'shake' : ''}">${boxes}</div>
    <div class="login-msg ${msg ? '' : 'info'}">${state.busy ? '<span class="spinner"></span>' : esc(msg)}</div>
    <div class="keypad">${keys}</div>
    <div class="login-foot">${loginFoot(d)}</div></div>`;
}
let lastLoginHtml = '';
function renderLogin() {
  const d = D();
  const html = state.loginView === 'welcome' ? welcomeHtml(d) : codeHtml(d);
  if (html === lastLoginHtml && $('#login').firstChild) return; // rien n'a changé : on ne touche pas aux animations
  lastLoginHtml = html;
  morph($('#login'), html);
}
function openCode() {
  if (state.loginView !== 'welcome' || state.wlOut) return;
  state.wlOut = true;
  renderLogin();
  setTimeout(() => { state.wlOut = false; state.loginView = 'code'; renderLogin(); }, 280);
}
function backToWelcome() {
  if (state.busy || state.loginView === 'welcome') return;
  Object.assign(state, { loginView: 'welcome', code: '', setupFirst: null, loginMsg: '', shake: false });
  renderLogin();
}
// l'œil suit la souris, la carte bouge un peu (parallaxe). La souris donne seulement la cible ; une boucle
// d'animation (une fois par image) rapproche la pupille et la carte de leur cible en douceur, quelle que soit
// la fréquence de l'écran (60 ou 120 Hz), puis s'arrête quand tout est immobile.
const wl = { tx: 0, ty: 0, x: 0, y: 0, mx: 0, my: 0, px: 0, py: 0, raf: 0, last: 0, center: null };
function wlTick(now) {
  const pupil = document.getElementById('wl-pupil'), world = document.querySelector('.wl-world');
  if (!pupil || state.loginView !== 'welcome' || $('#login').classList.contains('hidden')) { wl.raf = 0; wl.last = 0; return; }
  const dt = wl.last ? Math.min(64, now - wl.last) : 16.7;
  wl.last = now;
  const a = 1 - Math.pow(1 - 0.2, dt / 16.7), b = 1 - Math.pow(1 - 0.06, dt / 16.7); // pupille vive, carte lente
  wl.x += (wl.tx - wl.x) * a; wl.y += (wl.ty - wl.y) * a;
  wl.px += (wl.mx - wl.px) * b; wl.py += (wl.my - wl.py) * b;
  pupil.setAttribute('transform', `translate(${wl.x.toFixed(2)} ${wl.y.toFixed(2)})`);
  if (world) world.style.transform = `translate3d(${wl.px.toFixed(1)}px, ${wl.py.toFixed(1)}px, 0)`;
  const still = Math.abs(wl.tx - wl.x) < 0.01 && Math.abs(wl.ty - wl.y) < 0.01 && Math.abs(wl.mx - wl.px) < 0.05 && Math.abs(wl.my - wl.py) < 0.05;
  wl.raf = still ? 0 : requestAnimationFrame(wlTick);
  if (still) wl.last = 0;
}
function wlAim(cx, cy) {
  if (state.loginView !== 'welcome' || $('#login').classList.contains('hidden')) return;
  const eye = document.querySelector('.wl-eye');
  if (!eye) return;
  if (!wl.center || !wl.center.el.isConnected || wl.center.el !== eye) { const r = eye.getBoundingClientRect(); wl.center = { el: eye, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
  if (cx == null) { wl.tx = wl.ty = wl.mx = wl.my = 0; }
  else {
    const dx = cx - wl.center.x, dy = cy - wl.center.y;
    const dist = Math.hypot(dx, dy) || 1, k = Math.min(1, dist / 220);
    const ease = k * (2 - k); // le regard part vite puis se pose : plus naturel qu'une ligne droite
    wl.tx = dx / dist * 11 * ease; wl.ty = dy / dist * 7 * ease;
    wl.mx = Math.max(-24, Math.min(24, -dx / 45)); wl.my = Math.max(-18, Math.min(18, -dy / 45));
  }
  if (!wl.raf) wl.raf = requestAnimationFrame(wlTick);
}
document.addEventListener('mousemove', e => wlAim(e.clientX, e.clientY), { passive: true });
document.documentElement.addEventListener('mouseleave', () => wlAim(null)); // souris sortie de la fenêtre : regard au centre
window.addEventListener('resize', () => { wl.center = null; });

function pressKey(k) {
  if (state.busy) return;
  if (k === 'back') { state.code = state.code.slice(0, -1); state.loginMsg = ''; renderLogin(); return; }
  if (!/^\d$/.test(k) || state.code.length >= 4) return;
  state.code += k;
  state.loginMsg = '';
  renderLogin();
  if (state.code.length === 4) setTimeout(submitCode, 120);
}

async function submitCode() {
  const code = state.code;
  const d = D();
  if (d.setup && !state.setupFirst) { state.setupFirst = code; state.code = ''; renderLogin(); return; }
  if (d.setup && state.setupFirst !== code) { state.setupFirst = null; return loginFail('Les deux codes ne correspondent pas. Recommence.'); }
  state.busy = true;
  renderLogin();
  const r = d.setup ? await window.api.setupCoach(code) : await window.api.login(code);
  state.busy = false;
  if (r && r.ok) {
    state.code = ''; state.setupFirst = null; state.loginMsg = '';
    state.page = 'accueil'; state.period = '20'; state.metric = null; state.playerId = null;
    state.data = r.data;
    render();
    if (d.setup) toast('Code coach créé. Garde-le bien : il ouvre tous tes joueurs.');
    return;
  }
  loginFail(r ? r.message : 'Erreur inconnue.');
}
function loginFail(msg) {
  state.loginMsg = msg;
  state.shake = true;
  renderLogin();
  setTimeout(() => { state.shake = false; state.code = ''; renderLogin(); }, 450);
}

async function logout() {
  closeDrawer(true); closeModal();
  state.data = await window.api.logout();
  state.code = ''; state.loginMsg = '';
  render();
}

// ======================================================================== barre latérale et barre du haut
function pages() {
  const coach = isCoach();
  const list = [
    { id: 'accueil', label: 'Accueil', ico: 'home', sec: 'Espace' },
    { id: 'dashboard', label: 'Tableau de bord', ico: 'dashboard', sec: 'Espace' },
    { id: 'draft', label: 'Sélection', ico: 'sword', sec: 'Espace', badge: inChampSelect() ? '●' : 0 },
    { id: 'streams', label: 'Pros en direct', ico: 'video', sec: 'Espace' },
    { id: 'parties', label: 'Parties', ico: 'games', sec: 'Espace' },
    { id: 'seances', label: 'Séances', ico: 'sessions', sec: 'Espace' },
    { id: 'cours', label: 'Cours', ico: 'graduation', sec: 'Espace', badge: Cours.badge() },
    { id: 'entrainement', label: 'Entraînement', ico: 'play', sec: 'Espace', badge: D().drill && D().drill.running ? '●' : 0 }
  ];
  if (coach && canEdit()) list.splice(1, 0, { id: 'direct', label: 'En direct', ico: 'radio', sec: 'Espace', badge: liveGames().length + POVL().length });
  if (!coach) list.push({ id: 'objectifs', label: 'Mes objectifs', ico: 'target', sec: 'Espace' });
  if (D().analyses) list.splice(list.findIndex(x => x.id === 'seances') + 1, 0, { id: 'analyses', label: 'Analyses', ico: 'chat', sec: 'Espace', badge: D().analyses.unread });
  if (coach && canEdit()) list.push({ id: 'joueurs', label: 'Joueurs', ico: 'players', sec: 'Coach' }, { id: 'parametres', label: 'Paramètres', ico: 'settings', sec: 'Coach' });
  return list;
}

function renderSidebar() {
  const d = D();
  const coach = isCoach();
  let sec = '';
  const nav = pages().map(x => {
    const head = x.sec !== sec ? `<div class="nav-label">${x.sec}</div>` : '';
    sec = x.sec;
    return head + `<button class="nav ${state.page === x.id ? 'active' : ''}" data-action="go" data-page="${x.id}" title="${esc(x.label)}">${icon(x.ico, 18)}<span>${esc(x.label)}</span>${x.badge ? `<i class="nav-badge">${x.badge}</i>` : ''}</button>`;
  }).join('');
  const me = coach ? null : player();
  const who = coach
    ? `<div class="avatar">${icon('crown', 16)}</div><div class="who"><b>Coach</b><small>${canEdit() ? 'Tous les joueurs' : 'Lecture seule'}</small></div>`
    : `<div class="avatar">${me ? esc(initials(gameName(me))) : '?'}</div><div class="who"><b>${me ? esc(me.riotId) : 'Joueur'}</b><small>${me ? esc(me.role) : ''}</small></div>`;
  morph($('#sidebar'), `
    <div class="brand"><div class="logo">${brandLogo(32)}</div><div class="txt"><div class="name">Coaching LoL</div><div class="tag">${coach ? 'Espace coach' : 'Espace joueur'}</div></div>
      <button class="collapse" data-action="collapse" title="Réduire le menu">${icon('chevron', 14)}</button></div>
    ${nav}
    <div class="bottom">
      <div class="profile">${who}<button class="icon-btn" data-action="logout" title="Changer de profil">${icon('logout', 17)}</button></div>
      <button class="version" data-action="upd-open" title="Rechercher une mise à jour">Version ${esc(d.appVersion)}${(d.update || {}).state === 'ready' ? ' · <b>mise à jour prête</b>' : ''}</button>
    </div>`);
}

function renderTopbar() {
  const d = D();
  const pg = pages().find(x => x.id === state.page);
  const perPlayer = ['dashboard', 'parties', 'seances', 'cours', 'entrainement', 'parametres'].includes(state.page);
  const p = player();
  const sw = isCoach() && perPlayer && d.players.length && !(state.page === 'parametres' && state.settingsTab === 'general')
    ? `<select class="select-player" data-change="player">${d.players.map(x => opt(x.id, state.playerId, x.riotId)).join('')}</select>` : '';
  const ro = !canEdit() && d.session.role !== 'joueur' ? `<span class="chip">${icon('eye', 14)} Lecture seule</span>` : '';
  const bk = d.bookings;
  let live = '';
  if (bk && bk.coaching && bk.coaching.length) {
    const g = bk.coaching[0];
    const who = (d.players.find(x => x.id === g.playerId) || {}).riotId || '';
    live = `<div class="live ${g.endsAt - Date.now() <= 5 * 60000 ? 'warn' : ''}" id="live" data-ends="${g.endsAt}"><span class="pulse"></span>En coaching avec <b>${esc(String(who).split('#')[0])}</b>
      <span class="clock" id="live-clock">${fmtClock(g.endsAt - Date.now())}</span><button class="btn" data-action="bk" data-act="terminer" data-id="${g.id}">Terminer</button></div>`;
  } else if (bk && (bk.mine || []).some(b => b.status === 'en_cours')) {
    live = '<div class="live"><span class="pulse"></span>En coaching</div>';
  }
  morph($('#topbar'), `<div class="crumbs">Coaching LoL ${icon('chevron', 14)} <b>${esc(pg ? pg.label : '')}</b>${perPlayer && p && isCoach() ? ` ${icon('chevron', 14)} ${esc(p.riotId)}` : ''}</div>
    <span class="spacer"></span>${live}${ro}${sw}`);
}

// ======================================================================== ACCUEIL
function pageAccueil() {
  return isCoach() ? accueilCoach() : accueilJoueur();
}

function playerRow(p) {
  const gs = roleGames(p);
  const last = gs.slice(-20);
  const rk = lastRank(p);
  const main = Stats.groupBy(last, 'champion')[0];
  const wr = winrate(last);
  return `<div class="row-link" data-action="open-player" data-id="${p.id}">
    <div class="tile">${main && champImg(main.name) ? `<img src="${champImg(main.name)}" alt="">` : `<b>${esc(initials(gameName(p)))}</b>`}</div>
    <div class="t"><b>${esc(p.riotId)}</b><span>${esc(p.role || '?')} · ${rk ? esc(rk.label) : 'rang non relevé'}${wr === null ? '' : ' · ' + Math.round(wr * 100) + '% de victoires sur ' + last.length}</span></div>
    ${liveChip(p)}${dots(gs.slice(-8))}
    <div class="go">${icon('arrow', 18)}</div></div>`;
}

// demandes et coachings d'un joueur, affichés sous sa ligne sur l'accueil du coach
function bookingAlerts(p) {
  const bk = BK();
  if (!bk || !bk.all) return '';
  const now = Date.now();
  const list = bk.all.filter(b => b.playerId === p.id && (ACTIVE.includes(b.status))).sort((a, b) => bSlot(a) - bSlot(b));
  return list.map(b => {
    const t = bSlot(b);
    if (b.status === 'en_attente') return `<div class="bk-alert">${icon('calendar', 16)}<span><b>Demande de coaching</b> · ${esc(slotText(t))}</span><span class="spacer"></span>
      <button class="btn primary" data-action="bk" data-act="accepter" data-id="${b.id}">${icon('check', 15)} Accepter</button>
      <button class="btn" data-action="bk-propose" data-id="${b.id}">Proposer un autre horaire</button></div>`;
    if (b.status === 'proposee') return `<div class="bk-alert muted-alert">${icon('clock', 16)}<span>Tu as proposé ${esc(slotText(t))} · en attente de sa réponse</span><span class="spacer"></span>
      <button class="btn ghost" data-action="bk" data-act="annuler" data-id="${b.id}">Annuler</button></div>`;
    if (b.status === 'acceptee') {
      const canStart = now >= t - 30 * 60000 && now <= t + 60 * 60000;
      return `<div class="bk-alert ok-alert">${icon('calendar', 16)}<span><b>Coaching prévu</b> · ${esc(slotText(t))}</span><span class="spacer"></span>
        ${canStart ? `<button class="btn primary" data-action="bk" data-act="demarrer" data-id="${b.id}">${icon('clock', 15)} Démarrer le coaching</button>` : '<span class="muted small">« Démarrer » s\'active 30 min avant</span>'}
        <button class="btn" data-action="bk-propose" data-id="${b.id}">Déplacer</button><button class="btn ghost" data-action="bk" data-act="annuler" data-id="${b.id}">Annuler</button></div>`;
    }
    return '';
  }).join('');
}

function accueilCoach() {
  const d = D();
  const n = d.players.length;
  const bk = BK();
  const rows = d.players.map(p => playerRow(p) + bookingAlerts(p)).join('');
  const bkNote = !bk ? '' : !bk.linked || bk.error
    ? `<div class="bk-alert muted-alert">${icon('cloud', 16)}<span>Réservations indisponibles : ${esc(bk.error || 'relie d\'abord cet ordinateur au serveur')} (Paramètres › Général › Serveur en ligne).</span></div>` : '';
  const add = canEdit() ? `<div class="row-link" data-action="new-player"><div class="tile">${icon('plus', 20)}</div><div class="t"><b>Ajouter un joueur</b><span>Son pseudo Riot, son rôle : ses parties arrivent toutes seules.</span></div><div class="go">${icon('arrow', 18)}</div></div>` : '';
  return `<h1>Bonjour coach</h1>
    <div class="sub">${n ? n + ' joueur' + (n > 1 ? 's' : '') + ' suivi' + (n > 1 ? 's' : '') + '. Les parties arrivent automatiquement.' : 'Ajoute ton premier joueur pour commencer.'}</div>
    ${bkNote}<div class="rows">${rows}${add}</div>
    <h2>${icon('book', 18)} Counterpicks</h2>
    <div class="rows">${memoRow()}</div>
    ${memoProgressBlock()}
    ${streamsStrip(null)}`;
}

// ======================================================================== AVANCEMENT DES COUNTERPICKS (1.6.66, coach)
// Chaque poste : fiches définitives, chargement moyen et fin estimée ; un clic ouvre le détail champion par champion.
// Fin estimée : d'après les duels gagnés par jour sur les dernières 24 h (relevés de l'app du coach, AdcMemo.laneRate).
const etaTxt = d => d === null || d === undefined ? '—' : d === 0 ? 'Terminé' : !isFinite(d) ? 'Pas de fin à ce rythme' : d < 1 ? '≈ ' + Math.max(1, Math.round(d * 24)) + ' h' : d > 60 ? '> 2 mois' : '≈ ' + String(d < 10 ? Math.round(d * 2) / 2 : Math.round(d)).replace('.', ',') + ' j';
const etaDate = d => (d && isFinite(d) && d <= 60 ? new Date(Date.now() + d * 864e5).toLocaleDateString('fr-FR', d < 1 ? { hour: '2-digit', minute: '2-digit' } : { weekday: 'short', day: 'numeric', month: 'short' }) : '');
const nbK = n => Math.round(n || 0).toLocaleString('fr-FR');
function memoProgressData() {
  const s = D().settings || {};
  const mu = s.matchups && s.matchups.pairs ? s.matchups : null;
  const rate = AdcMemo.laneRate(s.muHist);
  return { mu, rate, lanes: mu ? AdcMemo.ROLES.map(([label, pos]) => Object.assign({ label }, AdcMemo.laneProgress(mu, pos, rate))) : [] };
}
function memoProgressBlock() {
  const { mu, rate, lanes } = memoProgressData();
  if (!mu) return '';
  const note = rate ? `Fin estimée d’après les duels comptés sur les dernières ${rate.hours} h.` : (D().settings.muHist ? 'Fin estimée : mesure en cours (environ 1 h de collecte).' : 'Fin estimée : calculée sur l’ordinateur du coach, pendant la collecte.');
  return `<h2>${icon('target', 18)} Avancement des Counterpicks</h2><div class="muted small mp-note">${esc(note)}</div>
    <div class="mp-grid">${lanes.map(l => {
      const done = l.total && l.done === l.total;
      return `<button class="mp-lane${done ? ' done' : ''}" data-action="mp-lane" data-v="${l.pos}" data-tip="${esc('Détail champion par champion' + (l.unknown ? ' · ' + l.unknown + ' champion' + (l.unknown > 1 ? 's' : '') + ' sans fin estimée à ce rythme' : ''))}">
        <div class="mp-top"><b>${esc(l.label)}</b><span class="mp-eta ${done ? 'ok' : ''}">${done ? 'Terminé' : !l.total ? 'En attente' : etaTxt(l.eta)}</span></div>
        <div class="mp-bar"><i style="width:${l.load}%"></i></div>
        <div class="mp-meta"><b>${l.load}&nbsp;%</b><span>${l.total ? l.done + '/' + l.total + ' définitive' + (l.done > 1 ? 's' : '') : 'pas encore de champion'}</span></div>
        <div class="mp-sub">${nbK(l.duels)} duels${l.perDay ? ' · ' + (l.perDay >= 0 ? '+' : '−') + nbK(Math.abs(l.perDay)) + '/j' : ''}${!done && etaDate(l.eta) ? ' · fin ' + esc(etaDate(l.eta)) : ''}</div></button>`;
    }).join('')}</div>`;
}
function memoProgressModal() {
  const { lanes, rate } = memoProgressData();
  const l = lanes.find(x => x.pos === state.mpLane) || lanes[0];
  if (!l) return '<p class="muted">Matchups pas encore reçus.</p>';
  const nameOf = id => { const ci = champInfo(id); return ci ? ci[1] : (AdcMemo.byId(id) || { name: id }).name; };
  const rows = l.rows.slice().sort((a, b) => (a.final - b.final) || ((a.eta === null ? Infinity : a.eta) - (b.eta === null ? Infinity : b.eta)) || b.load - a.load);
  const slow = x => { const t = x.pk && x.pk.tops ? x.pk.tops : []; if (t.length < AdcMemo.FULL) return `${t.length} adversaire${t.length > 1 ? 's' : ''} sur ${AdcMemo.FULL} pour l’instant`; const m = Math.min(...t); return m >= AdcMemo.MIN_GAMES ? '' : `Matchup le moins avancé : ${nbK(m)} / ${nbK(AdcMemo.MIN_GAMES)} parties`; };
  return `<div class="mp-head"><h1>Avancement des Counterpicks</h1><button class="icon-btn" data-action="close-modal" aria-label="Fermer">${icon('close', 18)}</button></div>
    <div class="am-roles mp-tabs" role="tablist">${lanes.map(x => `<button class="${x.pos === l.pos ? 'on' : ''}" data-action="mp-lane" data-v="${x.pos}">${esc(x.label)} <span class="muted">${x.load} %</span></button>`).join('')}</div>
    <p class="muted small">${l.done}/${l.total} fiches définitives · chargement moyen ${l.load} % · ${nbK(l.duels)} duels${l.perDay ? ' · ' + (l.perDay >= 0 ? '+' : '−') + nbK(Math.abs(l.perDay)) + ' par jour' : ''} · fin du poste : ${l.total && l.done === l.total ? 'terminé' : l.eta === null ? 'pas encore estimée' : !isFinite(l.eta) ? 'pas à ce rythme' : etaTxt(l.eta) + (etaDate(l.eta) ? ' (' + esc(etaDate(l.eta)) + ')' : '')}.
      Une fiche est définitive quand ses ${AdcMemo.FULL} matchups les plus joués ont chacun ${nbK(AdcMemo.MIN_GAMES)} parties.${rate ? '' : ' Fin estimée : pas encore de mesure.'}</p>
    <div class="mp-list">${rows.map(x => `<div class="mp-row${x.final ? ' done' : ''}">${img(x.id, 'mp-ico') || '<i class="mp-ico"></i>'}<b>${esc(nameOf(x.id))}</b>
      <div class="mp-rbar"><i style="width:${x.load}%"></i></div><span class="mp-pct">${x.load} %</span>
      <span class="mp-reta ${x.final ? 'ok' : ''}" data-tip="${esc(slow(x))}">${x.final ? 'Définitive' : etaTxt(x.eta)}${!x.final && etaDate(x.eta) ? `<small>${esc(etaDate(x.eta))}</small>` : ''}</span></div>`).join('')}</div>`;
}


// ======================================================================== FOND D'AMBIANCE (1.6.59)
// Au lieu d'un noir uni : le splash du champion, très flouté et assombri, qui dérive lentement.
// Joueur : son champion le plus joué, sur son skin préféré. Coach : le champion principal de chaque joueur, à tour de rôle.
const mainChamp = p => { const t = Stats.groupBy(roleGames(p).slice(-30), 'champion')[0]; return t ? t.name : null; };
let ambientKey = '', ambientTimer = null;
function renderAmbient() {
  const d = D();
  const box = $('#ambient');
  if (!box) return;
  let list = [];
  if (d && !d.locked && d.settings && d.settings.ddVersion) {
    const ps = isCoach() ? (d.players || []) : [player()].filter(Boolean);
    list = [...new Set(ps.map(p => { const c = mainChamp(p); return c ? splashUrl(c, favSkin(c, p)) : null; }).filter(Boolean))].slice(0, 8);
  }
  const key = list.join('|');
  if (key === ambientKey) return;
  ambientKey = key;
  box.innerHTML = list.map((u, i) => `<img src="${u}" data-fb="${u.replace(/_\d+\.jpg$/, '_0.jpg')}" alt=""${i === 0 ? ' class="on"' : ''}>`).join('');
  document.body.classList.toggle('has-ambient', list.length > 0);
  hookImages();
  clearInterval(ambientTimer);
  if (list.length > 1) ambientTimer = setInterval(() => {
    const imgs = [...box.querySelectorAll('img')];
    const i = imgs.findIndex(x => x.classList.contains('on'));
    imgs.forEach((x, j) => x.classList.toggle('on', j === (i + 1) % imgs.length));
  }, 25000);
}

// ======================================================================== ACCUEIL DU JOUEUR « Splash » (1.6.59)
// Tout sur un écran : son champion le plus joué en grand (splash de son skin le plus joué), ses stats,
// son rang, ses dernières parties (chacune sur le skin joué), les matchups de son champion, son top 3,
// sa prochaine séance et la réservation, et « Lire ton ADC » pour les ADC et les supports.
const DD_SPLASH = 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/';
const champIdOf = c => { const ci = champInfo(c); return ci ? ci[0] : String(c || '').replace(/[ '.&]/g, ''); };
const champLabel = c => { const ci = champInfo(c); return ci ? ci[1] : String(c || ''); };
const splashUrl = (c, n) => DD_SPLASH + champIdOf(c) + '_' + (n || 0) + '.jpg';
// skins joués (1.6.60) : relevés sur cet ordinateur (journaux de LoL, client ouvert) ou envoyés au serveur par l'app du joueur (ligne « skins »)
const riotKey = r => String(r || '').toLowerCase().replace(/\s+/g, '');
const srvSkins = p => (p && p.courses && p.courses.skins) || null;
// skin le plus joué d'un champion par ce joueur, sinon son fond de profil LoL s'il est sur ce champion, sinon le skin de base
const favSkin = (c, p = player()) => {
  const sk = D().skins || {}, id = champIdOf(c), who = p ? riotKey(p.riotId) : '', srv = srvSkins(p);
  const loc = sk.fav && sk.fav[who];
  if (loc && loc[id] !== undefined) return loc[id];
  if (srv && srv.f && srv.f[id] !== undefined) return Number(srv.f[id]) || 0;
  const pr = (sk.profile && sk.profile[who]) || (srv && srv.p ? { c: String(srv.p).split(':')[0], n: Number(String(srv.p).split(':')[1]) || 0 } : null);
  return pr && pr.c === id ? pr.n : 0;
};
// skin joué dans une partie : la partie « EUW1_123 » est la partie 123 du jeu
const gameSkin = g => {
  const p = (D().players || []).find(x => x.id === g.playerId) || player();
  const who = p ? riotKey(p.riotId) : '', gid = String(g.matchId || '').split('_').pop(), id = champIdOf(g.champion);
  const sk = D().skins || {}, x = sk.games && sk.games[gid + '|' + who];
  if (x && x.c === id) return x.n;
  const srv = srvSkins(p), y = srv && srv.g && srv.g[gid];
  if (y && String(y).split(':')[0] === id) return Number(String(y).split(':')[1]) || 0;
  return favSkin(g.champion, p);
};
// image de fond ; un skin sans image (chroma) retombe sur le skin de base
const splashImg = (c, n, cls) => (D().settings.ddVersion && c ? `<img class="${cls}" src="${splashUrl(c, n)}" data-fb="${splashUrl(c, 0)}" alt="">` : '');
window.splashImgFn = splashImg; // pour cours.js (1.6.73)
const DASH_KPIS = { Support: ['KDA', 'KP', 'Vision/min', 'Dégâts/min', 'Wards posées', 'Wards détruites', 'Morts avant 15 min', 'Écart or à 15 min'],
  def: ['KDA', 'KP', 'CS/min', 'Dégâts/min', 'CS à 10 min', 'Écart or à 15 min', 'Morts avant 15 min', 'Vision/min'] };
const DASH_LABEL = { KP: 'Participation aux kills', 'CS/min': 'CS par minute', 'Dégâts/min': 'Dégâts par minute', 'Vision/min': 'Vision par minute', 'Écart or à 15 min': 'Écart de gold à 15 min' };
const shortAgo = t => { const h = (Date.now() - t) / 36e5; return h < 1 ? Math.max(1, Math.round(h * 60)) + ' min' : h < 24 ? Math.round(h) + ' h' : h < 48 ? 'hier' : Math.round(h / 24) + ' j'; };

// une stat : moyenne des 20 dernières parties, écart avec les 20 d'avant, courbe (moyenne glissante sur 5 parties)
function dashStat(label, cur, prev) {
  const k = Stats.KPIS.find(x => x[0] === label);
  if (!k) return '';
  const [, calc, f, metric] = k;
  const v = cur.length ? calc(cur) : null;
  const pv = prev.length >= 5 ? calc(prev) : null;
  const low = Stats.METRIC_SENS[metric] === '≤';
  const d = v === null || pv === null ? null : v - pv;
  const good = d === null ? null : low ? d < 0 : d > 0;
  const dTxt = d === null ? '' : f === 'pct' ? (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(Math.round(d * 100)) + ' pts' : f === 'diff' || f === 'int' ? (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(Math.round(d)).toLocaleString('fr-FR') : (d > 0 ? '+' : d < 0 ? '−' : '') + Math.abs(d).toFixed(f === 'dec2' ? 2 : 1).replace('.', ',');
  const per = cur.map(Stats.METRICS[metric]);
  const roll = per.map((_, i) => { const w = per.slice(Math.max(0, i - 4), i + 1).filter(x => x !== null && x !== undefined && !Number.isNaN(x)); return w.length ? w.reduce((a, b) => a + b, 0) / w.length : null; });
  const col = good === null ? '#8f989d' : good ? '#c3ec7f' : '#ef8d91';
  return `<div class="dash-stat" data-tip="${esc((DASH_LABEL[label] || label) + ' : moyenne de tes ' + cur.length + ' dernières parties' + (d === null ? '' : ', comparée aux ' + prev.length + ' d\'avant'))}">
    <span class="dash-sk">${esc(DASH_LABEL[label] || label)}</span>
    <div><b class="dash-sv">${Stats.fmt(v, f === 'dec2' && label === 'KDA' ? 'dec1' : f).replace('%', ' %')}</b><span class="dash-sd ${good === null ? '' : good ? 'ok' : 'red'}">${dTxt || '&nbsp;'}</span></div>
    ${Charts.sparkline(roll, col, 78, 30)}</div>`;
}

// matchups du champion le plus joué, de son côté : contre qui il gagne, à qui faire attention (Counterpicks lus dans l'autre sens)
function dashMatchups(p, main) {
  const s = D().settings || {};
  const mu = s.matchups && s.matchups.pairs ? s.matchups : null;
  const pos = AdcMemo.posOf(p.role);
  const L = AdcMemo.lane(mu, pos);
  const adc = L.pos === 'BOTTOM';
  const id = main ? L.ids.find(x => champNorm(x) === champNorm(main.name) || champNorm(champLabel(x)) === champNorm(main.name)) : null;
  const n = main ? champLabel(main.name) : '';
  const pk = id ? AdcMemo.picks(id, L.pairs, L.ids) : null;
  const r = adc && id ? (s.ranges || {})[AdcMemo.key(id)] : null;
  const st = !pk ? 'wait' : pk.final ? 'ok' : pk.ready ? 'prov' : 'wait';
  const chip = !pk ? '' : `<span class="dash-chip ${st}">${pk.final ? 'Définitif' : (pk.ready ? 'Provisoire' : 'En attente') + ' · ' + pk.load + ' %'}</span>`;
  const row = (x, win) => `<button class="dm-row${x.prov ? ' prov' : ''}" data-action="dash-memo" data-id="${esc(x.id)}" data-tip="${esc(champLabel(x.id) + ' : ' + Number(x.g || 0).toLocaleString('fr-FR') + ' parties contre ' + n)}">${img(x.id, 'dm-ico') || '<i class="dm-ico"></i>'}<span>${esc(champLabel(x.id))}</span><b class="${win ? 'ok' : 'red'}">${AdcMemo.pct(10000 - x.h)}</b></button>`;
  const usable = pk && pk.ready && (adc || pk.final);
  const easy = usable ? pk.bad.filter(x => !x.fill).slice(0, 3) : [];
  const hard = usable ? pk.good.filter(x => !x.fill).slice(0, 3) : [];
  const body = !main ? '<div class="dash-none">Ton champion le plus joué apparaîtra ici après tes premières parties.</div>'
    : !mu ? '<div class="dash-none">Matchups en cours de calcul.</div>'
    : !id ? `<div class="dash-none">Pas encore assez de duels de ${esc(n)} à ce poste.</div>`
    : !usable ? `<div class="dash-none">Fiche de ${esc(n)} en cours de chargement (${pk.load} %).</div>`
    : `<div class="dm-cols"><div><h4 class="ok">Tu gagnes contre</h4>${easy.map(x => row(x, true)).join('') || '<div class="dash-none">Aucun matchup marqué.</div>'}</div>
        <div><h4 class="red">Attention à</h4>${hard.map(x => row(x, false)).join('') || '<div class="dash-none">Aucun matchup marqué.</div>'}</div></div>`;
  return `<section class="dash-card dash-mu">${main ? splashImg(main.name, favSkin(main.name), 'dm-bg') : ''}
    <div class="dm-head">${main ? `<span class="am-ring ${st}">${img(main.name, 'am-tface') || '<i class="am-tface"></i>'}</span>` : ''}
      <div class="dm-t"><div class="dm-h"><h3>Matchups de ${esc(n || 'ton champion')}</h3>${chip}</div><span>Counterpicks · Diamant+ · 30 jours${r ? ' · range ' + r : ''}</span></div></div>
    ${body}
    <button class="dash-link" data-action="dash-memo" data-id="${esc(id || '')}">Tous les Counterpicks ${icon('arrow', 14)}</button></section>`;
}

// réservations : ses demandes en cours, les prochains créneaux libres (mêmes règles que la grille), la grille complète en fenêtre
function bookingBlock() {
  const bk = BK();
  const myList = (bk.mine || []).filter(b => ['en_attente', 'proposee', 'acceptee'].includes(b.status) || (['annulee', 'refusee'].includes(b.status) && bSlot(b) > Date.now())).sort((a, b) => bSlot(a) - bSlot(b));
  return `${bk.error ? `<div class="bk-alert muted-alert">${icon('alert', 16)}<span>${esc(bk.error)}</span></div>` : ''}
    ${myList.length ? `<div class="bk-list">${myList.map(b => `<div class="bk-alert ${b.status === 'proposee' ? '' : 'muted-alert'}">${icon('calendar', 16)}
        <span><b>${esc(slotText(bSlot(b)))}</b>${b.status === 'proposee' ? ` · ton coach propose cet horaire à la place de ${esc(hourOf(new Date(b.start).getTime()) + ' h')}` : ''}</span><span class="spacer"></span>
        <span class="chip ${BK_CHIP[b.status] || ''}">${esc(BK_LABEL[b.status] || b.status)}</span>
        ${b.status === 'proposee' ? `<button class="btn primary" data-action="bk" data-act="accepter_proposition" data-id="${b.id}">Accepter</button><button class="btn" data-action="bk" data-act="refuser_proposition" data-id="${b.id}">Refuser</button>` : ''}
        ${b.status === 'en_attente' || b.status === 'acceptee' ? `<button class="btn ghost" data-action="bk" data-act="annuler" data-id="${b.id}">Annuler</button>` : ''}</div>`).join('')}</div>` : ''}
    ${slotGrid({ mode: 'joueur' })}`;
}
function freeSlots(max) {
  const bk = BK();
  if (!bk || bk.error) return [];
  const now = Date.now();
  const busy = (bk.busy || []).map(x => new Date(x).getTime());
  const mine = (bk.mine || []).filter(b => ACTIVE.includes(b.status));
  const perDay = {};
  for (const b of mine) perDay[parisDay(bSlot(b))] = (perDay[parisDay(bSlot(b))] || 0) + 1;
  const out = [];
  for (let d = 0; d < 14 && out.length < max; d++) for (const h of HOURS) {
    const t = slotTime(d, h);
    if (t <= now + 36e5 || busy.includes(t) || mine.some(b => bSlot(b) === t) || (perDay[parisDay(t)] || 0) >= 2) continue;
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}
const openPlanning = () => { openModal(`<div class="mo-head dash-plan"><h2>${icon('calendar', 17)} Réserver un coaching</h2><span class="spacer"></span><button class="icon-btn" data-action="close-modal" aria-label="Fermer">${icon('close', 18)}</button></div>${bookingBlock()}`); };
const openLire = () => { const p = player(); openModal(`<div class="mo-head dash-lire"><span class="spacer"></span><button class="icon-btn" data-action="close-modal" aria-label="Fermer">${icon('close', 18)}</button></div>${Cours.homeAdc(p)}`); hookImages(); };

function accueilJoueur() {
  const p = player();
  if (!p) return '<div class="empty">Ton coach n\'a pas encore préparé ton espace.</div>';
  const gs = roleGames(p);
  const cur = gs.slice(-20), prev = gs.slice(-40, -20);
  const rk = lastRank(p);
  const wins = cur.filter(g => g.win).length;
  const snaps = ranksOf(p);
  const lpJ = snaps.length ? snaps[snaps.length - 1].score - snaps[0].score : null;
  const top = Stats.groupBy(gs.slice(-30), 'champion').slice(0, 3);
  const main = top[0] || null;
  const next = (D().sessions || []).filter(s => s.playerId === p.id && s.next).map(s => s.next).sort().filter(x => x >= isoDay(Date.now()))[0];
  const bk = BK();
  const live = bk && (bk.mine || []).some(b => b.status === 'en_cours');
  const nextBk = bk ? (bk.mine || []).filter(b => b.status === 'acceptee' && bSlot(b) + 36e5 > Date.now()).sort((a, b) => bSlot(a) - bSlot(b))[0] : null;
  const waiting = bk ? (bk.mine || []).filter(b => ['en_attente', 'proposee'].includes(b.status) && bSlot(b) > Date.now()).sort((a, b) => bSlot(a) - bSlot(b)) : [];
  const todo = (D().sessions || []).filter(s => s.playerId === p.id && sessionExs(s).length && !reportOf(s, p)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const kpis = DASH_KPIS[p.role] || DASH_KPIS.def;
  const lire = ['ADC', 'Support'].includes(p.role);
  const lireAdc = lire && p.role === 'ADC' && main ? Courses.ADCS.find(a => champNorm(a.name) === champNorm(champLabel(main.name))) : null;

  const hero = `<section class="dash-hero">${main ? splashImg(main.name, favSkin(main.name), 'dash-splash') : ''}
    <div class="dash-id">${main ? `<span class="dash-port">${img(main.name, 'dash-face') || '<i class="dash-face"></i>'}</span>` : ''}
      <div><h2 class="dash-champ">${main ? esc(champLabel(main.name)) : 'Tes stats'}</h2>
        <span>${main ? `Ton champion le plus joué · ${main.games} partie${main.games > 1 ? 's' : ''} sur tes ${Math.min(30, gs.length)} dernières · ${Math.round(main.winrate * 100)} % de victoires` : 'Tes parties classées arrivent toutes seules après la synchro.'}</span></div>
      <span class="spacer"></span>${cur.length ? `<span class="dash-per">${cur.length} dernière${cur.length > 1 ? 's' : ''} partie${cur.length > 1 ? 's' : ''} en ${esc(p.role)}${prev.length >= 5 ? ` · comparé aux ${prev.length} d'avant` : ''}</span>` : ''}</div>
    <div class="dash-stats">${kpis.map(k => dashStat(k, cur, prev)).join('')}</div></section>`;

  const topCard = `<section class="dash-card dash-top"><h3>Top 3 en ${esc(p.role)}</h3>
    ${top.length ? top.map((t, i) => `<div class="dt-row">${splashImg(t.name, favSkin(t.name), 'dt-bg')}<span class="dt-rk">${i + 1}</span>${img(t.name, 'dt-ico') || '<i class="dt-ico"></i>'}
      <div class="dt-t"><b>${esc(champLabel(t.name))}</b><span>${t.games} partie${t.games > 1 ? 's' : ''}</span></div>
      <div class="dt-w" data-tip="${t.wins} V · ${t.games - t.wins} D"><b class="${t.winrate > 0.5 ? 'ok' : t.winrate < 0.5 ? 'red' : ''}">${Math.round(t.winrate * 100)} %</b><span>KDA ${t.kda.toFixed(1).replace('.', ',')}</span></div></div>`).join('') : '<div class="dash-none">Pas encore de partie à ce poste.</div>'}</section>`;

  const slots = freeSlots(4);
  const nextTxt = nextBk ? slotText(bSlot(nextBk)) : next ? dateLong(next) : null;
  const seance = `<section class="dash-card dash-seance"><h3>Prochaine séance</h3>
    <div class="ds-next${nextTxt ? '' : ' none'}">${nextTxt ? `<b>${esc(nextTxt)}</b><span>${nextBk ? 'Confirmée par ton coach' : 'Prévue par ton coach'}</span>` : '<b>Aucune séance prévue</b><span>Réserve un créneau ci-dessous.</span>'}</div>
    ${waiting.length ? `<button class="ds-wait" data-action="dash-plan">${icon('calendar', 14)}<span>${waiting.length} demande${waiting.length > 1 ? 's' : ''} en cours${waiting.some(b => b.status === 'proposee') ? ' · ton coach propose un horaire' : ''}</span></button>` : ''}
    ${!bk ? '' : bk.error ? `<div class="dash-none">${esc(bk.error)}</div>` : `<span class="ds-lab">Réserver un coaching</span>
      <div class="ds-slots">${slots.map(t => `<button class="ds-slot" data-action="slot-free" data-t="${t}" data-tip="${esc(slotText(t))}">${esc(new Date(t).toLocaleDateString('fr-FR', { timeZone: TZ, weekday: 'short', day: 'numeric' }) + ' · ' + hourOf(t) + ' h')}</button>`).join('') || '<div class="dash-none">Aucun créneau libre sur 2 semaines.</div>'}</div>`}
    ${bk && !bk.error ? `<button class="dash-link" data-action="dash-plan">Tout le planning ${icon('arrow', 14)}</button>` : ''}</section>`;

  const form = gs.slice(-10);
  const rankCard = `<section class="dash-card dash-rank"><span class="dr-q">Solo/Duo</span>
    <div class="dr-tier"><b>${rk ? esc(rk.label.split(' · ')[0]) : 'Pas encore classé'}</b>${rk && rk.label.split(' · ')[1] ? `<span>${esc(rk.label.split(' · ')[1])}</span>` : ''}</div>
    <div class="dr-sub">${cur.length ? `${wins} V · ${cur.length - wins} D · ${Math.round(wins / cur.length * 100)} % sur ${cur.length} partie${cur.length > 1 ? 's' : ''}` : 'Aucune partie classée'}${lpJ === null || !lpJ ? '' : ` · <span class="${lpJ > 0 ? 'ok' : 'red'}">${Stats.fmt(lpJ, 'diff')} LP</span> depuis le début`}</div>
    ${snaps.length > 1 ? Charts.sparkline(snaps.slice(-30).map(x => x.score), '#c3ec7f', 264, 40) : ''}
    ${form.length ? `<div class="dr-form" data-tip="Forme récente : ${form.filter(g => g.win).length} victoires sur les ${form.length} dernières">${form.map(g => `<i class="${g.win ? 'w' : 'l'}"></i>`).join('')}</div>` : ''}</section>`;

  const nGames = lire ? 5 : 7;
  const games = `<section class="dash-card dash-games"><h3>Dernières parties</h3>
    ${gs.slice(-nGames).reverse().map(g => `<button class="dg-row ${g.win ? 'w' : 'l'}" data-action="game" data-id="${esc(g.matchId)}">${splashImg(g.champion, gameSkin(g), 'dg-bg')}
      <b class="dg-lp">${g.lpDelta === null || g.lpDelta === undefined ? (g.win ? 'Victoire' : 'Défaite') : (g.lpEstimated ? '≈ ' : '') + Stats.fmt(g.lpDelta, 'diff') + ' LP'}</b>
      ${img(g.champion, 'dg-ico') || '<i class="dg-ico"></i>'}
      <span class="dg-t"><b>${g.kills} / ${g.deaths} / ${g.assists}</b><span>${g.opponent ? 'contre ' + esc(champLabel(g.opponent)) + ' · ' : ''}${Math.round(g.duration)} min</span></span>
      <span class="dg-ago">${esc(shortAgo(g.date))}</span></button>`).join('') || '<div class="dash-none">Tes parties classées arrivent toutes seules après la synchro.</div>'}</section>`;

  const lireCard = !lire ? '' : `<section class="dash-card dash-lire-c"><h3>Lire ton ADC</h3>
    <p>${lireAdc ? `Avec ${esc(lireAdc.name)}, ton support : <b class="amber">${esc(Courses.ADC_PROFILES[lireAdc.profile].t.toLowerCase())}</b>. ${esc(lireAdc.note)}` : p.role === 'ADC' ? 'Le plan de lane de ton support selon ton champion.' : 'Ton gameplan en lane dépend de ton ADC : choisis-le pendant le loading screen.'}</p>
    <button class="dash-link" data-action="dash-lire">${p.role === 'ADC' ? 'Voir le plan' : 'Choisir mon ADC'} ${icon('arrow', 14)}</button></section>`;

  return `<div class="dash">
    <header class="dash-head">${live ? `<div class="live-banner"><span class="pulse"></span>En coaching</div>` : ''}
      <div><h1>Salut ${esc(gameName(p))}</h1><div class="sub">${esc(p.role)}${p.goal ? ' · objectif : ' + esc(p.goal) : ''}</div></div>
      <span class="spacer"></span>
      ${todo.length ? `<button class="dash-todo" data-action="open-session" data-id="${todo[0].id}">${icon('edit', 15)} ${todo.length} fiche${todo.length > 1 ? 's' : ''} de séance à remplir</button>` : ''}</header>
    <div class="dash-grid">
      <div class="dash-main"><div class="dash-up">${hero}${topCard}</div>${(() => { const sc = streamsCard(p.role); return `<div class="dash-row${sc ? '' : ' two'}">${dashMatchups(p, main)}${sc}${seance}</div>`; })()}</div>
      <aside class="dash-side">${rankCard}${games}${lireCard}</aside>
    </div></div>`;
}

// ======================================================================== COUNTERPICKS (ex-fiche mémoire ADC)
const memoRow = () => `<div class="row-link" data-action="adc-memo"><div class="tile">${icon('book', 20)}</div><div class="t"><b>Counterpicks</b><span>Pour chaque poste, les picks au-dessus de 51 % et en dessous de 49 % contre chaque champion ; la range d'auto des ADC.</span></div><div class="go">${icon('arrow', 18)}</div></div>`;

// Fiche ouverte en fenêtre (coach) ou affichée sur l'accueil du joueur
const memoAgain = () => { if (memoIsOpen()) openMemo(); else render(); };
const memoIsOpen = () => !$('#modal').classList.contains('hidden') && !!$('#modal-box .am-grid');
function openMemo() {
  if (memoIsOpen()) { morph($('#modal-box'), adcMemo()); hookImages(); syncMemoBg(); return; } // déjà ouverte : seulement ce qui change
  openModal(adcMemo());
  syncMemoBg();
}

// fond des Counterpicks : fondu enchaîné d'une image à l'autre, sans saccade (1.6.61)
function syncMemoBg() {
  const box = $('#modal-box .am-bg');
  if (!box) return;
  const src = box.dataset.src, fb = box.dataset.fb, mode = box.dataset.mode;
  const imgs = [...box.querySelectorAll('img')];
  const top = imgs[imgs.length - 1];
  if (!src) { imgs.forEach(x => x.classList.remove('on')); return; }
  if (top && top.dataset.src === src) { if (top.dataset.mode !== mode) { top.dataset.mode = mode; top.classList.toggle('soft', mode === 'soft'); } return; }
  const im = new Image();
  im.className = 'am-bgimg' + (mode === 'soft' ? ' soft' : '');
  im.alt = '';
  im.dataset.src = src; im.dataset.mode = mode;
  im.onload = () => { requestAnimationFrame(() => requestAnimationFrame(() => im.classList.add('on'))); setTimeout(() => imgs.forEach(x => x.remove()), 1000); };
  im.onerror = () => { if (fb && im.getAttribute('src') !== fb) im.src = fb; };
  im.src = src;
  box.appendChild(im);
}

// skin au hasard pour le fond de la fiche (1.6.60) : liste des skins du champion (Data Dragon, demandée une fois)
const skinLists = {};
function chooseSkin(id, other) {
  if (!id) return;
  const list = skinLists[id];
  if (!list) {
    state.memoSkin = { id, n: null, name: '' };
    if (window.api.champSkins) window.api.champSkins(id).then(l => { skinLists[id] = Array.isArray(l) && l.length ? l : [{ n: 0, name: '' }]; if (state.memoRef === id) { chooseSkin(id); memoAgain(); } }).catch(() => {});
    return;
  }
  const cur = state.memoSkin && state.memoSkin.id === id ? state.memoSkin.n : null;
  const pool = other && list.length > 1 ? list.filter(x => x.n !== cur) : list;
  const x = pool[Math.floor(Math.random() * pool.length)] || { n: 0, name: '' };
  state.memoSkin = { id, n: x.n, name: x.name };
}

// Fenêtre (accueil du coach) ; chez le joueur, le corps est affiché directement sur l'accueil.
function adcMemo() {
  return adcMemoBody(`<button class="icon-btn" data-action="close-modal" aria-label="Fermer">${icon('close', 18)}</button>`);
}

function adcMemoBody(closeBtn = '') {
  const s = D().settings || {};
  const ranges = s.ranges || {};
  const mu = s.matchups && s.matchups.pairs ? s.matchups : null;
  // poste affiché : celui choisi, sinon le rôle du joueur (ADC pour le coach)
  const me = isCoach() ? null : player();
  const role = AdcMemo.ROLES.some(r => r[0] === state.memoRole) ? state.memoRole : (me && AdcMemo.ROLES.some(r => r[0] === me.role) ? me.role : 'ADC');
  const L = AdcMemo.lane(mu, AdcMemo.posOf(role));
  const adc = L.pos === 'BOTTOM'; // la range ne sert que pour l'ADC
  const who = adc ? 'ADC' : 'champion';
  const duelsOf = { Top: 'au top', Jungle: 'en jungle', Mid: 'au mid', ADC: "d'ADC", Support: 'de supports' }[role];
  const rangeOf = id => (adc && ranges[AdcMemo.key(id)]) || null;
  const nameOf = id => { const ci = champInfo(id); return ci ? ci[1] : (AdcMemo.byId(id) || { name: id }).name; };
  const nb = n => Number(n || 0).toLocaleString('fr-FR');
  const plain = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  const sort = state.memoSort === 'nom' ? 'nom' : 'jeu'; // 1.6.60 : les plus joués ou par nom, pour tous les postes
  const ref = L.ids.includes(state.memoRef) ? state.memoRef : null;
  const refR = ref ? rangeOf(ref) : null;
  const q = plain(state.memoQ);
  const all = L.ids.map(id => { const pk = AdcMemo.picks(id, L.pairs, L.ids); return { a: AdcMemo.byId(id) || { id, note: '' }, r: rangeOf(id), n: nameOf(id), g: (L.champs ? L.champs[id] : pk && pk.duels) || 0, pk }; })
    .sort((x, y) => (sort === 'jeu' ? y.g - x.g : 0) || x.n.localeCompare(y.n, 'fr'));
  // hors ADC : seulement les fiches complètes (définitives), pas de picks provisoires
  const list = adc ? all : all.filter(x => x.pk && x.pk.final);
  const share = g => L.duels ? (g / L.duels * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) + ' %' : '';
  const lo = 200, hi = 900; // la plus longue range boostée en continu : R de Twitch, 850
  const pos = v => Math.max(0, Math.min(100, Math.round((v - lo) / (hi - lo) * 100)));
  const shown = list.filter(x => !q || plain(x.n).includes(q) || plain(x.a.id).includes(q));

  // grille d'icônes : un clic ouvre la fiche de l'ADC ; écart de range par rapport à l'ADC ouvert
  const tiles = shown.map(({ a, r, n, g, pk }) => {
    const diff = ref && ref !== a.id && r && refR ? r - refR : null;
    const badge = diff === null ? '' : `<span class="am-diff ${diff > 0 ? 'red' : diff < 0 ? 'ok' : ''}" data-tip="${esc(diff > 0 ? n + ' a ' + diff + ' de range de plus que ' + nameOf(ref) : diff < 0 ? n + ' a ' + (-diff) + ' de range de moins que ' + nameOf(ref) : 'Même range que ' + nameOf(ref))}">${diff > 0 ? '+' + diff : diff < 0 ? '−' + (-diff) : '='}</span>`;
    const st = !mu || !pk ? '' : pk.final ? 'ok' : pk.ready ? 'prov' : 'wait';
    const sub = adc ? (r || '—') : share(g);
    return `<button class="am-tile${ref === a.id ? ' sel' : ''}" data-st="${st}" data-action="memo-ref" data-id="${esc(a.id)}" data-tip="${esc(n + (adc ? (r ? ' · range ' + r : '') : ' · ' + nb(g) + ' parties ' + duelsOf.replace("d'ADC", 'en ADC').replace('de supports', 'en support') + ', présent dans ' + share(g) + ' des duels'))}">
      <span class="am-ring ${st || 'none'}">${img(a.id, 'am-tface') || '<i class="am-tface"></i>'}</span>
      <b>${esc(n)}</b><span class="am-tr">${sub}</span>${badge}</button>`;
  }).join('');

  // fiche de l'ADC choisi
  // rang, icône, nom, parties, % de victoire réel du pick contre le champion choisi
  const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '') + nb(Math.abs(v));
  const pick = (p, good, i) => `<button class="am-pick${p.prov ? ' prov' : ''}" ${list.some(x => x.a.id === p.id) ? `data-action="memo-ref" data-id="${esc(p.id)}"` : 'disabled'} data-tip="${esc(nameOf(p.id) + ' gagne ' + AdcMemo.pct(p.h) + ' de ses parties contre ' + nameOf(ref) + ' (' + nb(p.games) + ' parties) : ' + signed(p.net) + ' victoires d\'avance (victoires moins défaites). Le hasard seul peut faire ± ' + nb(p.margin) + ' sur ' + nb(p.games) + ' parties : ' + (p.fill ? 'entre 49 et 51 %, neutre : affiché pour avoir au moins ' + AdcMemo.MIN_LIST + ' picks de ce côté.' : p.sure ? 'l\'écart le dépasse, c\'est sûr.' : 'l\'écart ne le dépasse pas encore, à confirmer.') + (p.prov ? ' Provisoire : moins de ' + nb(AdcMemo.MIN_GAMES) + ' parties.' : '') + (list.some(x => x.a.id === p.id) ? ' Clic : ouvrir sa fiche.' : ''))}"><span class="am-icw"><i class="am-rk">${i + 1}</i>${img(p.id, 'am-ico') || '<i class="am-ico"></i>'}</span><b class="am-pn">${esc(nameOf(p.id))}</b><em class="${p.fill ? 'muted' : good ? 'ok' : 'red'}">${AdcMemo.pct(p.h)}</em><i class="am-pbar ${p.fill ? 'fill' : good ? 'ok' : 'red'}"><i style="width:${Math.max(3, Math.min(100, Math.round((p.h - 4000) / 20)))}%"></i></i><small class="am-ps">${nb(p.games)} parties · ${signed(p.net)}</small><i class="am-badge ${p.fill ? 'neutral' : p.sure ? 'sure ' + (good ? 'ok' : 'red') : 'tbc'}">${p.fill ? 'neutre' : p.sure ? 'sûr' : 'à confirmer'}</i></button>`;
  let detail = `<div class="am-detail am-empty"><span class="am-eye">${brandLogo(56)}</span><b>Choisis un ${who}</b></div>`;
  if (ref) {
    const it = list.find(x => x.a.id === ref);
    const { a, r, n, g, pk } = it;
    const w = r ? Math.max(4, pos(r)) : 0;
    const ex = AdcMemo.extras(a.id, r);
    const far = ex.filter(x => !x.one).reduce((m, x) => Math.max(m, x.total || 0), 0); // seulement les autos boostées en continu
    const extBar = r && far > r ? `<i class="ext" style="left:${w}%;width:${Math.max(2, pos(far) - w)}%"></i>` : '';
    const extTxt = ex.length ? `<div class="am-ext">${ex.map(x => x.one
      ? `<span class="one" data-tip="${esc(x.d + ' Une seule auto : pas comptée dans la barre.')}">1 auto à <b>${nb(x.total)}</b> <em>${esc(x.t)}</em></span>`
      : `<span data-tip="${esc(x.d)}"><b>${x.add !== null ? '+' + nb(x.add) : ''}</b>${x.total ? ' → ' + nb(x.total) : ''} <em>${esc(x.t)}</em></span>`).join('')}</div>` : '';
    const more = r ? list.filter(x => x.r && x.r > r).length : 0, less = r ? list.filter(x => x.r && x.r < r).length : 0;
    const rank = r ? `Plus de range que ${less} ADC, moins que ${more}.` : '';
    const col = (good, l) => l.length ? `<div class="am-picks">${l.map((p, i) => pick(p, good, i)).join('')}</div>`
      : `<div class="am-none">${good ? 'Aucun pick au-dessus de 51 % : pas de vrai contre.' : 'Aucun pick en dessous de 49 %.'}</div>`;
    const picks = !mu ? `<div class="am-none">Matchups en cours de calcul.</div>`
      : pk.ready ? `<div class="am-cols"><div><h4 class="ok" data-tip="${esc('Tous les picks au-dessus de 51 % contre ' + n + ' (au moins ' + AdcMemo.MIN_LIST + ', complétés par les neutres les plus proches).' + (pk.neutral ? ' ' + pk.neutral + ' autre(s) entre 49 et 51 % : pas affiché(s).' : ''))}">Bons picks contre ${esc(n)}</h4>${col(true, pk.good)}</div>
          <div><h4 class="red" data-tip="${esc('Tous les picks en dessous de 49 % contre ' + n + ' (au moins ' + AdcMemo.MIN_LIST + ').')}">Mauvais picks contre ${esc(n)}</h4>${col(false, pk.bad)}</div></div>`
      : `<div class="am-none">${!pk.top ? 'En attente : aucun duel contre un autre ADC pour l\'instant.' : `En attente : pas encore ${nb(AdcMemo.PROV_MIN)} parties sur deux de ses matchups (le plus joué en a ${nb(pk.top)}).`}</div>`;
    const tip = pk && (pk.final ? `Définitif : ses ${AdcMemo.FULL} matchups les plus joués ont chacun au moins ${nb(AdcMemo.MIN_GAMES)} parties.`
      : `La fiche de ${n} devient définitive quand ses ${AdcMemo.FULL} matchups les plus joués ont chacun ${nb(AdcMemo.MIN_GAMES)} parties. Pour l'instant : ${pk.tops.length ? pk.tops.map(nb).join(', ') : 'aucun'}.`);
    const st = !mu ? 'none' : pk.final ? 'ok' : pk.ready ? 'prov' : 'wait';
    const ring = Math.round((!mu ? 0 : pk.final ? 100 : pk.load) * 3.016);
    const chips = !mu ? '' : `<div class="am-chips"><span class="am-chip am-load ${st}" data-tip="${esc(tip)}">${pk.final ? 'Définitif' : (pk.ready ? 'Provisoire' : 'En attente') + ' · ' + pk.load + ' %'}</span><span class="am-chip am-duels">${nb(pk.duels)} duel${pk.duels > 1 ? 's' : ''}</span></div>`;
    const sk = state.memoSkin && state.memoSkin.id === a.id && state.memoSkin.n !== null ? state.memoSkin : { n: 0, name: '' };
    detail = `<div class="am-detail" data-id="${esc(a.id)}" data-skin="${sk.n}">
      <div class="am-dhead">
        <div class="am-port ${st}"><svg viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="48" class="trk"/><circle cx="52" cy="52" r="48" class="val" stroke-dasharray="${ring} 302" transform="rotate(-90 52 52)"/></svg>${img(a.id, 'am-dface') || '<i class="am-dface"></i>'}</div>
        <div class="am-hname"><h3>${esc(n)}</h3>${a.note ? `<span class="am-note">${esc(a.note)}</span>` : ''}${chips}</div>
        ${adc ? `<div class="am-big" data-tip="${esc(rank)}"><b class="am-rnum">${r || '—'}</b><span>range d'auto</span></div>` : `<div class="am-big share" data-tip="${esc(nb(g) + ' parties à ce poste sur ' + nb(L.duels) + ' duels ' + duelsOf)}"><b>${share(g)}</b><span>des duels ${esc(duelsOf)}</span></div>`}
        <div class="am-dbtn"><button class="icon-btn am-close" data-action="memo-ref" data-id="${esc(a.id)}" aria-label="Fermer la fiche" data-tip="Fermer la fiche">${icon('close', 16)}</button>
          <button class="icon-btn am-reskin" data-action="memo-skin" aria-label="Un autre skin" data-tip="${esc((sk.name && sk.name !== 'default' ? 'Skin : ' + sk.name + ' · ' : '') + 'un autre skin au hasard')}">${icon('dice', 15)}</button></div>
      </div>
      ${!adc ? '' : `<div class="am-sec">
        <div class="am-range"><div class="am-bar"><i style="width:${w}%"></i>${extBar}</div>${extTxt}</div>
        <div class="am-legend"><span><i class="lg-base"></i>Range de base</span><span><i class="lg-ext"></i>Autos boostées par un sort</span><span><i class="lg-one"></i>Une seule auto boostée</span></div></div>`}
      <div class="am-sec">${picks}</div>
    </div>`;
  }
  const sub = 'Diamant+ · 30 derniers jours';
  // fond (1.6.61) : le champion choisi sur un skin au hasard ; sans champion choisi, le champion principal du joueur
  // (ou le plus joué du poste), flouté. Le skin tiré n'est affiché qu'une fois connu : pas de passage par le skin de base.
  let bg = null;
  if (s.ddVersion) {
    if (ref) {
      const ms = state.memoSkin;
      if (ms && ms.id === ref && ms.n !== null) bg = { src: splashUrl(ref, ms.n), fb: splashUrl(ref, 0), mode: 'sharp' };
      else bg = state.memoBg || null; // skin pas encore tiré : on garde le fond actuel
    } else {
      const mine = me ? list.find(x => champNorm(x.a.id) === champNorm(mainChamp(me) || '')) : null;
      const c = mine ? mine.a.id : list[0] ? list[0].a.id : null;
      if (c) bg = { src: splashUrl(c, mine ? favSkin(c, me) : 0), fb: splashUrl(c, 0), mode: 'soft' };
    }
    if (bg) state.memoBg = bg;
  }
  return `<div class="am-wrap${bg ? ' has-bg' : ''}"><div class="am-bg" data-keep aria-hidden="true" data-src="${bg ? esc(bg.src) : ''}" data-fb="${bg ? esc(bg.fb) : ''}" data-mode="${bg ? bg.mode : ''}"></div><div class="am-in">
    <div class="am-tools">
      <div class="am-brand">${brandLogo(44)}<div><h2 class="am-title">Counterpicks</h2><span>${sub}</span></div></div>
      <div class="am-roles" role="tablist">${AdcMemo.ROLES.map(([r]) => `<button class="${role === r ? 'on' : ''}" role="tab" aria-selected="${role === r}" data-action="memo-role" data-v="${r}"${me && me.role === r ? ' data-tip="Ton poste"' : ''}>${r}${me && me.role === r ? ' •' : ''}</button>`).join('')}</div>
      <label class="am-search">${icon('search', 15)}<input data-input="memoq" placeholder="Chercher un ${who}…" aria-label="Chercher un ${who}" value="${esc(state.memoQ || '')}">${state.memoQ ? `<button class="icon-btn" data-action="memo-q-clear" aria-label="Effacer" data-tip="Effacer">${icon('close', 14)}</button>` : ''}</label>
      ${closeBtn}
    </div>
    <div class="am-split">
      <div class="am-left">
      <div class="am-glabel"><span class="am-cap">${list.length} ${adc ? 'ADC' : 'champion' + (list.length > 1 ? 's' : '')}</span>
        <div class="am-sort">${[['jeu', 'les plus joués'], ['nom', 'par nom']].map(([v, t]) => `<button class="${sort === v ? 'on' : ''}" data-action="memo-sort" data-v="${v}">${t}</button>`).join('')}</div>
        <span class="spacer"></span>${adc ? '<span class="am-key"><i class="am-dot ok"></i>définitif <i class="am-dot prov"></i>provisoire</span>' : ''}</div>
      <div class="am-grid">${tiles || `<div class="am-none">${q ? `Aucun ${who} ne correspond à « ${esc(state.memoQ)} ».` : !mu ? 'Matchups en cours de calcul.' : 'Aucune fiche complète à ce poste pour l\'instant.'}</div>`}</div>
      </div>
      ${detail}
    </div>
    </div></div>`;
}

// ======================================================================== TABLEAU DE BORD
function periodSeg(p) {
  return `<div class="seg">${PERIODS.filter(([k]) => k !== 'coach' || p.startDate).map(([k, l]) => `<button class="${state.period === k ? 'on' : ''}" data-action="period" data-v="${k}">${l}</button>`).join('')}</div>`;
}

function pageDashboard() {
  const d = D(), p = player();
  if (!p) return `<h1>Tableau de bord</h1><div class="empty">${isCoach() ? 'Ajoute d\'abord un joueur.' : 'Aucune donnée pour l\'instant.'}</div>`;
  const gs = periodGames(p);
  const rows = Stats.kpiTable(d, p, '', gs);
  applyLpNet(p, rows, gs);
  const by = Object.fromEntries(rows.map(r => [r.label, r]));
  const rk = lastRank(p);
  const snaps = ranksOf(p);
  const lpTotal = snaps.length ? snaps[snaps.length - 1].score - snaps[0].score : null;
  const cards = settingsOf(p).cards.filter(l => by[l]);
  if (!state.metric || !by[state.metric]) state.metric = cards.find(l => metricOf(l) && metricOf(l) !== 'Victoire') || cards.find(l => metricOf(l)) || 'CS/min';

  const kpis = cards.map(l => {
    const r = by[l];
    const pr = r.progress === null ? null : r.progress * 10;
    const tr = r.trend === 1 ? icon('up', 16, 'ok') : r.trend === -1 ? icon('down', 16, 'red') : '';
    return `<div class="kpi ${state.metric === l ? 'sel' : ''}" data-action="metric" data-metric="${esc(l)}" title="Voir l'évolution">
      <div class="lab">${esc(l)}</div><div class="trend">${tr}</div>
      <div class="val ${r.ok === false ? 'bad' : ''}">${Stats.fmt(r.value, r.format)}</div>
      <div class="obj">${r.obj.value === null ? 'Pas d\'objectif' : `Objectif ${r.obj.sens} ${Stats.fmt(r.obj.value, r.format)} ${r.ok ? icon('check', 13, 'ok') : icon('alert', 13, 'warn')}`}</div>
      ${r.lpFrom ? `<div class="tiny faint" style="margin-top:4px">${r.lpFrom.sinceAdded ? 'depuis l\'ajout du profil' : 'depuis le'} (${esc(dateFr(r.lpFrom.from))})</div>` : ''}
      ${pr === null ? '' : `<div class="bar ${r.ok === false ? 'bad' : ''}"><i style="width:${pr}%"></i></div>`}
      ${r.series && r.series.filter(v => v !== null && v !== undefined).length > 1 ? `<span class="kpi-sp">${Charts.sparkline(r.series, r.ok === false ? '#dcb67a' : '#c3ec7f', 84, 28)}</span>` : ''}</div>`;
  }).join('');

  // courbe principale, partie par partie
  const metric = metricOf(state.metric);
  const f = fmtOf(state.metric);
  const startT = p.startDate ? new Date(p.startDate).getTime() : null;
  const cumulative = ['Victoire', 'Objectif de partie atteint'].includes(metric);
  let n = 0, tot = 0;
  const pts = gs.map(g => {
    let v = metric ? Stats.METRICS[metric](g) : null;
    if (cumulative && v !== null) { n++; tot += v; v = tot / n; }
    return { v, label: dateFr(g.date).slice(0, 5), tip: gameTip(g, state.metric + (cumulative ? ' (cumulé)' : ''), Stats.fmt(v, f)), id: g.matchId, win: g.win };
  });
  const mk = startT ? gs.findIndex(g => g.date >= startT) : -1;
  const obj = Stats.objectiveFor(d, p, state.metric).value;
  const chart = Charts.lineChart({ points: pts, target: obj, fmt: axisFmt(f), marker: mk, markerLabel: 'début du coaching', bounds: f === 'pct' ? [0, 1] : null });

  const form = roleGames(p).slice(-10);
  const formTiles = form.slice().reverse().map(g => `<button class="db-g ${g.win ? 'w' : 'l'}" data-action="game" data-id="${esc(g.matchId)}" data-tip="${esc(gameTip(g))}">${splashImg(g.champion, gameSkin(g), 'db-gbg')}${img(g.champion, 'db-gico') || '<i class="db-gico"></i>'}<b>${g.lpDelta === null || g.lpDelta === undefined ? (g.win ? 'Victoire' : 'Défaite') : (g.lpEstimated ? '≈ ' : '') + Stats.fmt(g.lpDelta, 'diff') + ' LP'}</b><span>${esc(champLabel(g.champion))}</span></button>`).join('');

  const table = rows.filter(r => r.label !== 'Parties jouées').map(r => {
    const pr = r.progress === null ? null : r.progress * 10;
    return `<tr class="click" data-action="metric" data-metric="${esc(r.label)}">
      <td class="l"><b>${esc(r.label)}</b></td><td><b>${Stats.fmt(r.value, r.format)}</b></td>
      <td class="${r.obj.custom ? 'ok' : 'muted'}">${r.obj.value === null ? '' : r.obj.sens + ' ' + Stats.fmt(r.obj.value, r.format)}</td>
      <td>${r.ok === null ? '' : r.ok ? '<span class="chip accent">Atteint</span>' : '<span class="chip amber">À travailler</span>'}</td>
      <td>${pr === null ? '' : `<span class="mini ${r.ok === false ? 'bad' : ''}"><i style="width:${pr}%"></i></span>`}</td>
      <td>${Stats.fmt(r.v10, r.format)}</td>
      <td>${r.trend === 1 ? icon('up', 15, 'ok') : r.trend === -1 ? icon('down', 15, 'red') : r.trend === 0 ? icon('flat', 15, 'faint') : ''}</td>
      <td>${Charts.sparkline(r.series)}</td></tr>`;
  }).join('');

  const champRows = (list, opp) => list.length ? list.map(c => `<div class="db-crow">${splashImg(c.name, opp ? 0 : favSkin(c.name, p), 'db-cbg')}${img(c.name, 'db-cico') || '<i class="db-cico"></i>'}
      <div class="t"><b>${esc(champLabel(c.name))}</b><span>${c.games} partie${c.games > 1 ? 's' : ''}</span></div>
      <div class="db-cst"><span><b class="${c.winrate >= 0.55 ? 'ok' : c.winrate < 0.45 ? 'red' : ''}">${Stats.fmt(c.winrate, 'pct').replace('%', ' %')}</b>victoires</span><span><b>${Stats.fmt(c.kda, 'dec1')}</b>KDA</span><span><b>${Stats.fmt(c.csmin, 'dec1')}</b>CS/min</span><span><b>${Stats.fmt(c.gd15, 'diff')}</b>gold à 15</span></div></div>`).join('') : '<div class="muted">—</div>';
  const card = html => (html ? `<section class="dash-card db-sec">${html}</section>` : '');

  // 1.6.62 : dans la DA de l'accueil (champion le plus joué en grand, cartes, skins joués)
  const champs = Stats.groupBy(gs, 'champion');
  const main = champs[0] ? champs[0].name : null;
  return `<div class="dash db">
    <section class="dash-hero db-hero">${main ? splashImg(main, favSkin(main, p), 'dash-splash') : ''}
      <div class="dash-id">${main ? `<span class="dash-port">${img(main, 'dash-face') || '<i class="dash-face"></i>'}</span>` : ''}
        <div><h1 class="db-name">${esc(p.riotId)}</h1><div class="row db-chips"><span class="chip">${esc(p.role)}</span>${rk ? `<span class="chip accent">${icon('trophy', 13)} ${esc(rk.label)}</span>` : ''}
          ${lpTotal === null ? '' : `<span class="chip ${lpTotal > 0 ? 'accent' : lpTotal < 0 ? 'red' : ''}" data-tip="Rang actuel comparé au rang relevé à l'ajout du profil (${esc(dateTimeFr(snaps[0].date))})">${icon(lpTotal >= 0 ? 'up' : 'down', 13)} ${Stats.fmt(lpTotal, 'diff')} LP depuis l'ajout du profil</span>`}
          ${p.rankTarget ? `<span class="chip">${icon('target', 13)} ${esc(p.rankTarget)}</span>` : ''}<span class="muted small">${gs.length} partie${gs.length > 1 ? 's' : ''} prise${gs.length > 1 ? 's' : ''} en compte${/^Récupération/.test(p.statusText || '') ? ' · historique en cours de chargement' : ''}</span></div></div>
        <span class="spacer"></span>${periodSeg(p)}</div>
      <div class="kpis db-kpis">${kpis}</div></section>
    <div class="db-grid">
      <section class="dash-card db-chart"><h3>Évolution partie par partie</h3>
        <div class="head"><div class="chips">${cards.filter(metricOf).map(l => `<button class="${state.metric === l ? 'on' : ''}" data-action="metric" data-metric="${esc(l)}">${esc(l)}</button>`).join('')}</div></div>
        ${chart}
        <div class="legend"><span><i style="background:var(--accent)"></i>Victoire</span><span><i style="background:var(--red)"></i>Défaite</span>${obj === null ? '' : '<span><i style="background:var(--red);border-radius:2px;height:2px;width:12px"></i>Objectif</span>'}${mk > 0 ? '<span><i style="background:var(--violet)"></i>Début du coaching</span>' : ''}</div></section>
      <div class="db-side">
        ${snaps.length >= 2 ? `<section class="dash-card"><h3>Rang et LP</h3>${Charts.lineChart({
          points: snaps.slice(-40).map(r => ({ v: r.score, label: dateFr(r.date).slice(0, 5), tip: r.label + '\n' + dateTimeFr(r.date) + (typeof r.wins === 'number' ? '\n' + r.wins + ' V · ' + r.losses + ' D cette saison' : '') })),
          fmt: scoreText, color: '#69c3d8', width: 460, height: 200 })}</section>` : ''}
        <section class="dash-card"><h3>Forme récente</h3>${form.length ? `<div class="db-form">${formTiles}</div>` : '<div class="muted">Pas encore de partie.</div>'}</section>
      </div>
    </div>
    ${card(goalsSection(p))}
    ${card(trendsSection(p))}
    ${card(bilanSection(p))}
    <section class="dash-card db-sec"><h3>Objectifs et indicateurs</h3>
    <table class="table"><tr><th class="l">Indicateur</th><th>Valeur</th><th>Objectif</th><th>Statut</th><th>Progression</th><th>10 dern.</th><th>Tendance</th><th>Évolution</th></tr>${table}</table></section>
    <div class="db-two"><section class="dash-card"><h3>Champions</h3>${champRows(champs.slice(0, 8), false)}</section><section class="dash-card"><h3>Adversaires directs</h3>${champRows(Stats.groupBy(gs, 'opponent').slice(0, 8), true)}</section></div>
  </div>`;
}

// ---- objectifs de travail : priorités d'une analyse ou d'un bilan, suivies sur les parties suivantes
const GOAL_STATE = { atteint: ['accent', 'Atteint'], progres: ['blue', 'En progrès'], travail: ['amber', 'À travailler'], attente: ['', 'En attente de parties'], libre: ['', 'Suivi par le coach'] };
function goalCard(p, g, edit) {
  const pr = Stats.goalProgress(D(), p, g);
  const [cls, lab] = g.status === 'abandonne' ? ['', 'Abandonné'] : GOAL_STATE[pr.state] || ['', ''];
  const f = v => Stats.fmt(v, pr.format);
  const ft = v => (Number.isInteger(v) && pr.format === 'dec1' ? String(v) : f(v)); // cible ronde : sans décimale
  const what = pr.kpi ? `${esc(pr.kpi)}${pr.target === null ? '' : ' ' + pr.sens + ' ' + ft(pr.target)}` : 'Pas d\'indicateur : le coach coche quand c\'est acquis';
  const nums = pr.kpi && pr.measured
    ? `<div class="gl-nums"><span>Avant <b>${f(pr.before)}</b></span><span>Depuis <b>${f(pr.now)}</b></span>${pr.rate === null ? '' : `<span>Réussi <b>${pr.hits}/${pr.measured}</b> parties</span>`}</div>`
    : `<div class="faint small">${pr.games ? pr.games + ' partie' + (pr.games > 1 ? 's' : '') : 'Aucune partie'} depuis le ${dateFr(g.since)}</div>`;
  const dots = pr.series && pr.series.length ? `<div class="gl-dots">${pr.series.map(x => `<i class="${x.ok === null ? '' : x.ok ? 'ok' : 'ko'}" data-tip="${esc(dateFr(x.date) + ' : ' + f(x.v))}"></i>`).join('')}</div>` : '';
  const from = g.source === 'analyse' ? 'issu d\'une analyse' : g.source === 'bilan' ? 'issu d\'un bilan' : '';
  const act = !edit ? '' : `<div class="gl-act">${g.status === 'actif'
    ? `<button class="icon-btn" data-action="goal-done" data-id="${esc(g.id)}" data-tip="Marquer comme atteint">${icon('check', 15)}</button>`
    : `<button class="icon-btn" data-action="goal-reopen" data-id="${esc(g.id)}" data-tip="Remettre en cours">${icon('undo', 15)}</button>`}
    <button class="icon-btn" data-action="goal-del" data-id="${esc(g.id)}" data-tip="Supprimer cet objectif">${icon('trash', 15)}</button></div>`;
  return `<div class="gl-card ${g.status !== 'actif' ? 'done' : ''}" data-id="${esc(g.id)}"><div class="gl-top"><b>${esc(g.text)}</b>${act}</div>
    <div class="gl-meta"><span class="chip ${cls}">${lab}</span><span class="muted small">${what}</span>${from ? `<span class="faint tiny">${from} · ${dateFr(g.since)}</span>` : ''}</div>${nums}${dots}</div>`;
}
function goalForm(p) {
  const f = state.goalForm || {};
  return `<div class="gl-form"><input id="gl-text" placeholder="Nouvel objectif (ex. : 1 mort au plus avant 15 min)" value="${esc(f.text || '')}" maxlength="300">
    <select id="gl-kpi" data-change="goal-kpi"><option value="">Sans indicateur</option>${Stats.GOAL_KPIS.map(k => `<option ${f.kpi === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
    <input id="gl-target" placeholder="Cible" value="${esc(f.target === undefined || f.target === null ? '' : f.target)}" style="width:80px">
    <button class="btn primary" data-action="goal-add">${icon('plus', 14)} Ajouter</button></div>`;
}
function goalsSection(p) {
  const edit = isCoach() && canEdit();
  const goals = (p.goals || []).slice().sort((a, b) => (a.status === 'actif' ? 0 : 1) - (b.status === 'actif' ? 0 : 1) || b.since - a.since);
  if (!goals.length && !edit) return '';
  const active = goals.filter(g => g.status === 'actif'), old = goals.filter(g => g.status !== 'actif');
  return `<h2>${icon('target', 16)} Objectifs de travail <span class="muted small" style="font-weight:400">suivis automatiquement sur les parties suivantes</span></h2>
    ${active.length ? `<div class="gl-grid">${active.map(g => goalCard(p, g, edit)).join('')}</div>` : `<div class="muted small" style="margin-bottom:10px">${edit ? 'Aucun objectif en cours. Ajoute-en un ici, ou depuis une analyse (« Suivre des objectifs ») ou un bilan.' : 'Aucun objectif en cours.'}</div>`}
    ${edit ? goalForm(p) : ''}
    ${old.length ? `<details class="gl-old"><summary class="muted small">${old.length} objectif${old.length > 1 ? 's' : ''} terminé${old.length > 1 ? 's' : ''}</summary><div class="gl-grid">${old.map(g => goalCard(p, g, edit)).join('')}</div></details>` : ''}`;
}

// ---- erreurs récurrentes : carte des morts et ce qui revient, sur les 20 dernières parties
function trendsSection(p) {
  const tr = p.trends;
  if (!tr || tr.games < 3) return '';
  const v = D().settings.ddVersion;
  const tip = d => mmss(d.t) + ' · ' + d.zone + ' · ' + dateFr(d.date) + (d.tags.length ? ' · ' + d.tags.join(', ') : '');
  const dots = tr.points.map(d => { const [l, t] = mapPct(d.x, d.y); return `<i class="tr-dot ${d.t < 15 * 60000 ? 'early' : ''}" style="left:${l}%;top:${t}%" data-tip="${esc(tip(d))}"></i>`; }).join('');
  const bars = (list, max) => list.slice(0, 5).map(x => `<div class="tr-bar"><span>${esc(x.label)}</span><i><b style="width:${Math.round(100 * x.n / max)}%"></b></i><em>${x.n}</em></div>`).join('');
  const maxZ = Math.max(1, ...tr.zones.map(z => z.n));
  const maxW = Math.max(1, ...tr.windows.map(w => w.n));
  return `<h2>${icon('skull', 16)} Erreurs récurrentes <span class="muted small" style="font-weight:400">${tr.games} dernières parties · ${tr.deaths} morts (${String(tr.perGame.toFixed(1)).replace('.', ',')} par partie)</span></h2>
    <div class="tr-box"><div class="tr-map" ${v ? `style="background-image:url(https://ddragon.leagueoflegends.com/cdn/${v}/img/map/map11.png)"` : ''}>${dots}
      <div class="tr-legend"><span><i class="tr-dot early"></i> avant 15 min</span><span><i class="tr-dot"></i> après</span><span class="faint">vue depuis ta base (en bas à gauche)</span></div></div>
      <div class="tr-side">${tr.sentences.length ? `<ul class="tr-said">${tr.sentences.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<div class="muted small">Rien qui revient nettement pour l\'instant.</div>'}
        <div class="two tr-bars"><div><h3>Où</h3>${bars(tr.zones, maxZ)}</div><div><h3>Quand</h3>${bars(tr.windows.slice().sort((a, b) => a.from - b.from), maxW)}</div></div>
        ${tr.objectives.lost ? `<div class="faint small">Objectifs perdus par l'équipe : absent sur ${Math.round(100 * tr.objectives.absent / tr.objectives.lost)} % (${tr.objectives.absent} sur ${tr.objectives.lost})${tr.objectives.absent ? ` · compensés dans ${Math.round(100 * (tr.objectives.compensated || 0) / tr.objectives.absent)} % de ces cas (${tr.objectives.compensated || 0} sur ${tr.objectives.absent} : ${tr.objectives.towers || 0} tower${tr.objectives.towers > 1 ? 's' : ''}, ${tr.objectives.kills || 0} kill${tr.objectives.kills > 1 ? 's' : ''} au même moment)` : ''}.</div>` : ''}</div></div>`;
}

// ---- bilans du mois : préparés pour Claude, relus par le coach, envoyés au joueur
function bilanSection(p) {
  const coach = isCoach() && canEdit();
  const sent = p.bilans || [];
  const dr = coach && D().bilanDrafts ? D().bilanDrafts[p.id] : null;
  if (!coach && !sent.length) return '';
  let card = '';
  if (coach && D().claude) {
    if (!dr) card = `<div class="bl-card"><div>${icon('sparkles', 15)} <b>Bilan du mois avec Claude</b><div class="muted small">L'app prépare un dossier (statistiques des 30 derniers jours, erreurs récurrentes, objectifs et leur suivi, analyses, séances) ; Claude écrit le bilan, tu le relis puis tu l'envoies à ${esc(gameNameOf(p.riotId))}.</div></div>
      <button class="btn" data-action="bilan-prepare">${icon('file-text', 15)} Préparer le bilan</button></div>`;
    else if (dr.state === 'attente') card = `<div class="bl-card"><div>${icon('clock', 15)} <b>Bilan de ${esc(dr.monthLabel)} prêt pour Claude</b><div class="muted small">Dans une conversation Claude reliée à cet ordinateur, demande « fais les bilans ». Sa proposition arrivera ici.</div></div>
      <button class="btn ghost" data-action="bilan-open">${icon('folder', 15)} Ouvrir le dossier</button><button class="icon-btn" data-action="bilan-dismiss" data-tip="Annuler ce bilan">${icon('close', 15)}</button></div>`;
    else if (dr.state === 'erreur') card = `<div class="bl-card bad"><div>${icon('alert', 15)} <b>La réponse de Claude n'a pas pu être lue</b><div class="muted small">${esc(dr.error)}</div></div><button class="btn" data-action="bilan-prepare">Préparer à nouveau</button></div>`;
    else {
      const txt = (state.bilanEdit || {})[p.id] !== undefined ? state.bilanEdit[p.id] : dr.text;
      const goals = dr.draft.objectifs || [];
      card = `<div class="bl-draft"><div class="an-ai">${icon('sparkles', 14)}<span><b>Bilan de ${esc(dr.monthLabel)} proposé par Claude</b> : relis-le, corrige-le, puis envoie-le à ${esc(gameNameOf(p.riotId))}.</span></div>
        <textarea id="bl-text" data-pid="${esc(p.id)}" rows="12">${esc(txt)}</textarea>
        ${goals.length ? `<div class="bl-goals"><div class="small muted">Objectifs proposés pour le mois prochain (cochés : ajoutés au suivi à l'envoi)</div>${goals.map((g, i) => `<label class="bl-goal"><input type="checkbox" data-bl-goal="${i}" checked> <span>${esc(g.text)}</span>${g.kpi ? `<span class="faint small">${esc(g.kpi)}${g.target === null ? '' : ' ' + Stats.goalSens(g.kpi) + ' ' + esc(Stats.fmt(g.target, Stats.METRIC_FMT[g.kpi] || 'dec1'))}</span>` : ''}</label>`).join('')}</div>` : ''}
        <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn ghost" data-action="bilan-dismiss">Effacer</button><button class="btn primary" data-action="bilan-send">${icon('send', 15)} Envoyer à ${esc(gameNameOf(p.riotId))}</button></div></div>`;
    }
  }
  const list = sent.map((b, i) => `<details class="bl-sent" ${i === 0 && !coach ? 'open' : ''}><summary><b>Bilan de ${esc(b.label || b.month)}</b><span class="faint small">envoyé le ${dateFr(b.at)}</span>${coach ? `<button class="icon-btn" data-action="bilan-del" data-id="${esc(b.id)}" data-tip="Supprimer ce bilan (aussi chez le joueur)">${icon('trash', 14)}</button>` : ''}</summary><div class="bl-text">${esc(b.text)}</div></details>`).join('');
  return `<h2>${icon('file-text', 16)} ${coach ? 'Bilans du mois' : 'Bilans de ton coach'}</h2>${card}${list}`;
}

// ======================================================================== PARTIES
function pageParties() {
  const d = D(), p = player();
  if (!p) return `<h1>Parties</h1><div class="empty">Aucune donnée pour l'instant.</div>`;
  const mine = d.games.filter(g => g.playerId === p.id).sort((a, b) => b.date - a.date);
  // rôle de chaque partie (partie perso au poste inconnu : comptée au rôle du joueur)
  const roleOf = g => g.role || p.role;
  const counts = {};
  for (const g of mine) counts[roleOf(g)] = (counts[roleOf(g)] || 0) + 1;
  const others = ROLES.filter(r => r !== p.role && counts[r]);
  // par défaut : seulement les parties à son rôle ; les autres se choisissent en haut
  let sel = p.role ? state.gameRoles[p.id] || '' : 'all';
  if (sel && sel !== 'all' && !counts[sel]) sel = '';
  const shown = sel === 'all' ? mine : mine.filter(g => roleOf(g) === (sel || p.role));
  let gs = shown;
  const total = gs.length;
  const persos = gs.filter(g => g.custom).length;
  if (state.gameFilter === 'w') gs = gs.filter(g => g.win);
  if (state.gameFilter === 'l') gs = gs.filter(g => !g.win);
  const q = state.q.trim().toLowerCase();
  if (q) gs = gs.filter(g => [g.champion, g.opponent, champInfo(g.champion) && champInfo(g.champion)[1], champInfo(g.opponent) && champInfo(g.opponent)[1]].some(x => String(x || '').toLowerCase().includes(q)));
  const tag = g => {
    if (g.custom) return `<span class="chip accent" data-tip="${g.pending ? 'Partie personnalisée ajoutée : ton coach la reprend à sa prochaine ouverture de l\'app. ' : 'Partie personnalisée : '}pas comptée dans les statistiques ni les LP">Perso</span>`;
    if (sel === 'all' && roleOf(g) !== p.role) return `<span class="chip" data-tip="Jouée ${esc(roleOf(g))} : hors rôle, pas comptée dans les statistiques">${esc(roleOf(g))}</span>`;
    return g.comment || g.mental ? icon('book', 15, 'muted') : '';
  };
  const rows = gs.map(g => `<tr class="click" data-action="game" data-id="${esc(g.matchId)}">
      <td class="l muted">${dateTimeFr(g.date)}</td>
      <td class="l">${img(g.champion)}${champ(g.champion)} <span class="faint">contre</span> ${champ(g.opponent) || '?'}</td>
      <td><span class="res ${g.win ? 'V' : 'D'}">${g.win ? 'V' : 'D'}</span></td>
      <td>${g.kills}/${g.deaths}/${g.assists}</td><td>${Stats.fmt(Stats.METRICS.KP(g), 'pct')}</td>
      <td>${Stats.fmt(Stats.METRICS['CS/min'](g), 'dec2')}</td><td>${Stats.fmt(Stats.METRICS['Vision/min'](g), 'dec2')}</td>
      <td class="${g.goldDiff15 > 0 ? 'ok' : g.goldDiff15 < 0 ? 'red' : ''}">${Stats.fmt(g.goldDiff15, 'diff')}</td>
      <td>${g.deaths15 === null || g.deaths15 === undefined ? '—' : g.deaths15}</td>
      <td>${g.custom ? '<span class="faint">—</span>' : lpCell(g)}</td>
      <td>${tag(g)}</td></tr>`).join('');
  const roleBtn = (v, label, n, tip) => `<button class="${sel === v ? 'on' : ''}" data-action="grole" data-v="${v}" data-tip="${esc(tip)}">${label}<span class="seg-n">${n}</span></button>`;
  const me = isPlayerSpace();
  const roleSeg = p.role ? `<div class="seg role-seg">${roleBtn('', esc(p.role), counts[p.role] || 0, `Parties à ${me ? 'ton' : 'son'} rôle : celles comptées dans les statistiques`)}${others.map(r => roleBtn(r, esc(r), counts[r], 'Parties jouées ' + r + ' : hors rôle, pas comptées dans les statistiques')).join('')}${roleBtn('all', 'Tous les rôles', mine.length, 'Toutes les parties, quel que soit le rôle')}</div>` : '';
  const ranked = total - persos, pl = n => (n > 1 ? 's' : '');
  const scope = sel === 'all' ? 'à tous les rôles' : 'au rôle ' + esc(sel || p.role);
  const hint = sel ? ` Seules les parties au rôle ${esc(p.role)} comptent dans les statistiques.` : others.length ? ` ${me ? 'Tes' : 'Ses'} parties à un autre rôle se choisissent en haut à droite.` : '';
  return `<div class="row parties-head"><h1>Parties</h1><span class="spacer"></span>${roleSeg}</div>
    <div class="sub">${ranked} partie${pl(ranked)} classée${pl(ranked)} en solo ${scope}${persos ? ` et ${persos} personnalisée${pl(persos)} (pas comptée${pl(persos)} dans les statistiques)` : ''}.${hint} Clique sur une partie pour voir le détail${canEdit() ? ' et ajouter ton suivi' : ''}.
      <br><span class="small">LP : calculés automatiquement à partir du rang relevé toutes les 5 minutes (≈ = estimation). Inconnus pour les parties jouées avant le début du suivi.</span></div>
    <div class="row" style="margin-bottom:14px">
      <div class="seg">${[['all', 'Toutes'], ['w', 'Victoires'], ['l', 'Défaites']].map(([k, l]) => `<button class="${state.gameFilter === k ? 'on' : ''}" data-action="gfilter" data-v="${k}">${l}</button>`).join('')}</div>
      <span class="spacer"></span>${isPlayerSpace() ? `<button class="btn" data-action="custom-open" data-tip="Importer une partie personnalisée (scrim) depuis l'historique de ton client LoL">${icon('plus', 15)} Partie perso</button>` : ''}<input id="q" data-input="q" placeholder="Chercher un champion…" value="${esc(state.q)}" style="width:240px"></div>
    ${rows ? `<table class="table"><tr><th class="l">Date</th><th class="l">Partie</th><th>Rés.</th><th>K/D/A</th><th>KP</th><th>CS/min</th><th>Vision/min</th><th>Écart or 15</th><th>Morts &lt;15</th><th>LP</th><th></th></tr>${rows}</table>`
      : `<div class="empty">${total ? 'Aucune partie ne correspond.' : mine.length ? `Aucune partie ${scope} pour l'instant.` : 'Les parties arrivent automatiquement après chaque partie classée.'}</div>`}`;
}

// ======================================================================== détail d'une partie (panneau latéral)
function openGame(matchId) { state.drawer = { matchId }; renderDrawer(); }
function closeDrawer(silent) {
  state.drawer = null;
  $('#drawer').classList.add('hidden');
  $('#drawer-back').classList.add('hidden');
  if (!silent) hideTip();
}
function renderDrawer() {
  const p = player();
  const g = p && D().games.find(x => x.matchId === state.drawer.matchId && x.playerId === p.id);
  if (!g) return closeDrawer();
  const M = Stats.METRICS;
  const cell = (k, v) => `<div><span>${k}</span><b>${v}</b></div>`;
  const edit = canEdit();
  const pills = (field, options, cur) => `<div class="pills">${options.map(([v, l]) => `<button class="${String(cur) === String(v) ? 'on' : ''}" data-action="gset" data-field="${field}" data-v="${v}">${l}</button>`).join('')}</div>`;
  const suivi = edit ? `
      <label>Note mentale</label>${pills('mental', [[1, '1'], [2, '2'], [3, '3'], [4, '4'], [5, '5']], g.mental)}
      <label>Objectif de la partie atteint</label>${pills('objectiveMet', [[true, 'Oui'], [false, 'Non'], ['', '—']], g.objectiveMet === null || g.objectiveMet === undefined ? '' : g.objectiveMet)}
      <label>LP gagnés ou perdus <span class="faint">${g.lpManual ? '(saisi à la main)' : g.lpEstimated ? '(estimation automatique, corrigeable)' : g.lpDelta !== null && g.lpDelta !== undefined ? '(calcul automatique)' : '(vide = calcul automatique)'}</span></label>
      <input id="lp" type="number" data-gfield="lpDelta" value="${g.lpDelta === null || g.lpDelta === undefined ? '' : g.lpDelta}" style="width:120px">
      <label>Commentaire</label><textarea id="cm" data-gfield="comment" rows="4" style="width:100%" placeholder="Ce qui a marché, ce qui est à revoir…">${esc(g.comment || '')}</textarea>
      <div class="actions"><button class="btn danger" data-action="delete-game" data-id="${esc(g.matchId)}">${icon('trash', 15)} Retirer la partie</button></div>`
    : `${g.mental ? `<label>Note mentale</label><div>${g.mental} / 5</div>` : ''}
       ${g.objectiveMet === true || g.objectiveMet === false ? `<label>Objectif de la partie</label><div>${g.objectiveMet ? 'Atteint' : 'Pas atteint'}</div>` : ''}
       ${g.comment ? `<label>Commentaire du coach</label><div class="note">${esc(g.comment)}</div>` : ''}
       ${!g.mental && !g.comment && g.objectiveMet !== true && g.objectiveMet !== false ? '<div class="muted small">Pas encore de commentaire du coach sur cette partie.</div>' : ''}`;
  morph($('#drawer'), `<div class="row"><span class="chip ${g.win ? 'accent' : 'red'}">${g.win ? 'Victoire' : 'Défaite'}</span><span class="muted small">${dateTimeFr(g.date)} · ${g.duration} min</span>${g.custom ? '<span class="chip" data-tip="Partie personnalisée : pas comptée dans les statistiques ni les LP">Perso</span>' : g.role && g.role !== p.role ? `<span class="chip" data-tip="Jouée ${esc(g.role)} alors que son rôle est ${esc(p.role)} : pas comptée dans les statistiques">hors rôle</span>` : ''}<span class="spacer"></span><button class="icon-btn" data-action="close-drawer">${icon('close', 18)}</button></div>
    <div class="game-head">${img(g.champion, '')}<div><h2 style="margin:0">${champ(g.champion)}</h2><div class="muted small">${esc(g.role)} · côté ${esc(g.side || '?')} · niveau ${g.level || '?'}</div></div><span class="spacer"></span>
      ${g.opponent ? `<div class="vs" style="text-align:center"><div class="faint tiny">contre</div>${img(g.opponent, '')}<div class="small">${champ(g.opponent)}</div></div>` : ''}</div>
    ${(edit && isCoach()) || isPlayerSpace() ? `<button class="btn primary mo-open" data-action="moments" data-id="${esc(g.matchId)}">${icon('target', 15)} Moments clés de la partie</button>` : ''}
    <div class="statgrid">
      ${cell('K / D / A', `${g.kills} / ${g.deaths} / ${g.assists}`)}${cell('KDA', Stats.fmt(M.KDA(g), 'dec2'))}${cell('Kill participation', Stats.fmt(M.KP(g), 'pct'))}
      ${cell('CS', `${g.cs} <span class="muted small">(${Stats.fmt(M['CS/min'](g), 'dec2')}/min)</span>`)}${cell('CS à 10 min', Stats.fmt(g.cs10, 'int'))}${cell('Morts avant 15 min', g.deaths15 === null || g.deaths15 === undefined ? '—' : g.deaths15)}
      ${cell('Écart or à 10 min', Stats.fmt(g.goldDiff10, 'diff'))}${cell('Écart XP à 10 min', Stats.fmt(g.xpDiff10, 'diff'))}${cell('Écart or à 15 min', Stats.fmt(g.goldDiff15, 'diff'))}
      ${cell('Vision', `${g.vision} <span class="muted small">(${Stats.fmt(M['Vision/min'](g), 'dec2')}/min)</span>`)}${cell('Wards posées / détruites', `${g.wardsPlaced ?? '—'} / ${g.wardsKilled ?? '—'}`)}${cell('Pinks', g.pinks ?? '—')}
      ${cell('Dégâts/min', Stats.fmt(M['Dégâts/min'](g), 'int'))}${cell('Or/min', Stats.fmt(M['Or/min'](g), 'int'))}${cell('LP', lpCell(g))}
    </div>
    <h2>Suivi</h2>${suivi}`);
  $('#drawer').classList.remove('hidden');
  $('#drawer-back').classList.remove('hidden');
  hookImages();
}

// ======================================================================== MOMENTS CLÉS d'une partie (coach)
const MAPB = { min: -120, w: 14990, h: 15100 }; // bornes de la mini-carte de Riot
const mapPct = (x, y) => [(x - MAPB.min) / MAPB.w * 100, 100 - (y - MAPB.min) / MAPB.h * 100];
const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const MO_ICON = { mort: 'skull', kill: 'sword', objectif: 'target', retour: 'home', niveau: 'up' };
const moTitle = x => esc(x.title).replace(/(tué par|Kill sur) (\w+)/, (a, b, c) => b + ' ' + champ(c));
function trackAt(m, id, t) {
  const tr = m.track || [];
  const i = Math.max(0, Math.min(tr.length - 1, Math.floor(t / 60000)));
  const a = tr[i] && tr[i].p[id], b = tr[i + 1] && tr[i + 1].p[id];
  if (a && b && tr[i + 1].t > tr[i].t) { const k = Math.max(0, Math.min(1, (t - tr[i].t) / (tr[i + 1].t - tr[i].t))); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; }
  return a || b || null;
}
function momentsMap(m, mo) {
  const t = mo ? mo.t : 0;
  const v = D().settings.ddVersion;
  const pins = m.participants.map(pp => {
    const q = trackAt(m, pp.id, t);
    if (!q) return '';
    const [l, tp] = mapPct(q[0], q[1]);
    return `<div class="mo-pin ${pp.teamId === m.teamId ? 'ally' : 'enemy'} ${pp.id === m.me ? 'me' : ''}" style="left:${l}%;top:${tp}%" data-tip="${esc(champInfo(pp.champion) ? champInfo(pp.champion)[1] : pp.champion)}${pp.name ? ' · ' + esc(pp.name) : ''}">${img(pp.champion, '')}</div>`;
  }).join('');
  let ev = '';
  if (mo && mo.x !== null && mo.x !== undefined) { const [l, tp] = mapPct(mo.x, mo.y); ev = `<div class="mo-ev ${mo.tone}" style="left:${l}%;top:${tp}%"></div>`; }
  return `<div class="mo-map" ${v ? `style="background-image:url(https://ddragon.leagueoflegends.com/cdn/${v}/img/map/map11.png)"` : ''}>${pins}${ev}
    <div class="mo-maptime"><b>${mmss(t)}</b> positions approximatives (Riot en donne une par minute)</div></div>`;
}
function momentDetail(x) {
  const cl = list => list.map(c => champ(c)).join(', ');
  if (x.type === 'mort') return [x.zone, x.involved && x.involved.length ? 'Ennemis : ' + cl(x.involved) : '', 'Alliés à côté : ' + (x.allies && x.allies.length ? cl(x.allies) : 'aucun'),
    x.after && x.after.length ? 'Ensuite : ' + x.after.map(a => esc(a.what) + ' ' + a.s + ' s après').join(', ') : ''].filter(Boolean).join(' · ');
  if (x.type === 'objectif') return x.tags.includes('présent') ? 'Il était là' : 'Absent' + (x.where ? ' (' + esc(x.where) + ')' : '');
  if (x.type === 'retour') return x.items && x.items.length ? esc(x.items.join(', ')) : '';
  if (x.type === 'niveau') return x.vs ? 'Son vis-à-vis : niveau 6 à ' + esc(x.vs) : '';
  return x.zone ? esc(x.zone) : '';
}
const clipFor = (m, x) => (x && m.clips ? m.clips.find(c => x.t / 1000 >= c.start - 1 && x.t / 1000 <= c.end + 1) : null);
const isPlayerSpace = () => { const s = D().session; return !!(s && s.role === 'joueur'); };
const fmtMo = b => (b / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: b < 10 * 1048576 ? 1 : 0 }) + ' Mo';
const excerpt = (t, n = 90) => (String(t).length > n ? String(t).slice(0, n - 1) + '…' : String(t));
// Seconde de la vidéo qui montre l'instant g (secondes de jeu) : copie de videoAt (src/replay.js)
function videoAt(c, g) {
  const s = Array.isArray(c && c.sync) ? c.sync.filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) : [];
  if (s.length >= 2) {
    const last = s[s.length - 1];
    if (g <= s[0][1]) return Math.max(0, s[0][0] - (s[0][1] - g)); // hors des points mesurés : 1 s de jeu = 1 s de vidéo
    if (g >= last[1]) return Math.max(0, last[0] + (g - last[1]));
    let i = 1;
    while (s[i][1] < g) i++;
    const [v0, g0] = s[i - 1], [v1, g1] = s[i];
    return Math.max(0, v0 + (g - g0) * (v1 - v0) / (g1 - g0));
  }
  return Math.max(0, (Number(c && c.lead) || 0) + (g - ((c && c.start) || 0)));
}
// Temps de jeu montré à la seconde v d'un extrait (inverse de videoAt)
function gameAt(c, v) {
  const s = Array.isArray(c && c.sync) ? c.sync.filter(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) : [];
  if (s.length >= 2) {
    const last = s[s.length - 1];
    if (v <= s[0][0]) return s[0][1] - (s[0][0] - v);
    if (v >= last[0]) return last[1] + (v - last[0]);
    let i = 1;
    while (s[i][0] < v) i++;
    const [v0, g0] = s[i - 1], [v1, g1] = s[i];
    return v1 > v0 ? g0 + (v - v0) * (g1 - g0) / (v1 - v0) : g0;
  }
  return ((c && c.start) || 0) + v - (Number(c && c.lead) || 0);
}
// at : temps de jeu cité dans un message (lien « 6:10 ») ; sinon 30 s avant le moment, pour voir ce qui l'amène
function momentsVideo(m, x, c, at) {
  const S = state.moments;
  const pend = S.pendingDrawing && S.pendingDrawing.file === c.file ? S.pendingDrawing : null;
  const from = pend ? pend.v : Math.round(videoAt(c, at !== undefined && at !== null ? at - 1 : x.t / 1000 - 30) * 10) / 10;
  const src = S.mode === 'analysis' ? `clip://r/${esc(S.analysis.id)}/${esc(c.file)}` : `clip://v/${esc(S.videoKey)}/${esc(c.file)}`;
  const draw = S.mode === 'analysis' && S.analysis.status === 'ouverte' ? `<button class="btn ghost an-drawbtn" data-action="an-draw" data-tip="Met la vidéo en pause : dessine des flèches ou des cercles sur l'image, puis joins le dessin à ton message">${icon('pen', 13)} Dessiner</button>` : '';
  return `<div class="mo-video"><video src="${src}" data-file="${esc(c.file)}" data-from="${from}" ${pend ? 'data-pause="1"' : ''} controls ${pend ? '' : 'autoplay'} muted playsinline></video>
    <div class="mo-maptime">${at !== undefined && at !== null ? `<b>${mmss(at * 1000)}</b> moment cité dans la discussion` : `<b>${mmss(c.start * 1000)} → ${mmss(c.end * 1000)}</b> extrait du replay · caméra sur le joueur`}${draw}</div></div>`;
}
function momentsButtons(S) {
  const m = S.data;
  if (!m || S.loading) return '';
  if (S.mode === 'analysis') {
    if (S.me === 'coach') {
      return (canEdit() ? `<button class="btn ghost" data-action="an-goals" data-tip="Transforme les priorités de cette analyse en objectifs suivis automatiquement sur les prochaines parties">${icon('target', 15)} Suivre des objectifs</button>` : '') + (S.analysis.status === 'ouverte'
        ? `<button class="btn" data-action="an-close" data-tip="Ferme la discussion ; le joueur pourra exporter vidéos + débrief sur son ordinateur">${icon('check', 15)} Terminer l'analyse</button>` : '')
        + `<button class="icon-btn" data-action="an-delete" data-id="${esc(S.analysis.id)}" data-tip="Supprimer l'analyse (discussion et vidéos), pour toi et pour le joueur">${icon('trash', 16)}</button>`;
    }
    return S.analysis.status === 'terminee' && !S.xstatus
      ? `<button class="btn primary" data-action="an-export" data-tip="Enregistre les vidéos et le débrief dans un dossier de ton ordinateur, puis supprime l'analyse de l'app">${icon('download', 15)} Exporter sur mon ordinateur</button>` : '';
  }
  if (S.mode === 'send') return `<button class="btn ghost" data-action="mo-back">Retour aux moments</button>`;
  const see = S.analysisId ? `<button class="btn primary" data-action="analysis-open" data-id="${esc(S.analysisId)}">${icon('chat', 15)} Voir l'analyse</button>` : '';
  if (!S.canFilm) return see + `<button class="btn" data-action="mo-copy">${icon('copy', 15)} Copier pour l'analyse</button>`;
  if (S.vstatus || S.sstatus || (S.analysisId && !S.analysisClosed)) return see;
  if (m.clips && m.clips.length) {
    return see.replace('btn primary', 'btn') + `<button class="btn primary" data-action="mo-send">${icon('send', 15)} Envoyer au coach</button>
      <button class="btn ghost" data-action="mo-film" data-tip="Filmer à nouveau depuis le replay">${icon('play', 15)} Refilmer</button>
      <button class="icon-btn" data-action="mo-unfilm" data-tip="Supprimer les vidéos de cette partie">${icon('trash', 16)}</button>`;
  }
  return see.replace('btn primary', 'btn') + `<button class="btn primary" data-action="mo-film" data-tip="Le client LoL télécharge le replay, l'ouvre, et l'app filme 30 s autour de chaque moment (morts, objectifs, kills)">${icon('play', 15)} Filmer les moments <span class="chip" style="padding:0 7px">bêta</span></button>`;
}
function momentsHead(S, sub) {
  const title = S.mode === 'analysis' ? 'Analyse' : S.mode === 'send' ? 'Envoyer au coach' : 'Moments clés';
  const busy = S.vstatus || S.sstatus || S.xstatus;
  const prog = S.vstatus ? S.vprogress : S.sstatus ? S.sprogress : S.xprogress;
  const lol = S.canFilm && S.lol && !S.lol.found && S.mode === 'moments' && !(S.data && S.data.clips && S.data.clips.length) && !busy;
  return `<div class="mo-head"><h2>${title}</h2>${sub || ''}<span class="spacer"></span>${momentsButtons(S)}<button class="icon-btn" data-action="close-modal">${icon('close', 18)}</button></div>
    ${busy ? `<div class="mo-vstatus"><div class="mo-vline"><span class="spinner"></span><span class="mo-vtext">${esc(busy)}</span><span class="faint small">${S.vstatus ? (S.vcancel ? 'Fermeture du replay…' : 'Ne touche pas au jeu : l\'app pilote le replay, puis le referme.') : S.xstatus ? 'Ne ferme pas l\'app pendant l\'export.' : 'Garde l\'app ouverte pendant l\'envoi.'}</span><b class="mo-vpct">${Math.round((prog || 0) * 100)} %</b>${S.vstatus
      ? `<button class="btn ghost mo-vcancel" data-action="mo-film-cancel" ${S.vcancel ? 'disabled' : ''} data-tip="Arrête l'enregistrement et ferme le replay (en cas de bug). Les vidéos déjà filmées avant restent : tu peux relancer « Filmer les moments » juste après.">${icon('close', 14)} ${S.vcancel ? 'Annulation…' : 'Annuler l\'enregistrement'}</button>` : ''}</div>
      <div class="mo-bar"><i style="width:${Math.max(2, Math.round((prog || 0) * 100))}%"></i></div></div>` : ''}
    ${S.perm && !busy ? `<div class="mo-lol mo-perm">${icon('alert', 15)}<div>${S.perm === 'acces'
      ? `<b>macOS bloque l'usage du clavier dans le replay</b> (l'app appuie sur la touche de ton joueur pour que la caméra le suive).
      <ol><li>Ouvre les réglages (bouton à droite) : <i>Accessibilité</i>.</li>
      <li>Coche <b>Coaching LoL</b> (s'il n'y est pas, ajoute-le avec <b>+</b> depuis Applications). S'il y est déjà mais que ça ne marche pas, enlève-le avec <b>−</b> puis rajoute-le.</li>
      <li>Si macOS demande aussi d'autoriser Coaching LoL à contrôler « System Events », accepte.</li>
      <li>Relance l'app, puis clique de nouveau sur « Filmer les moments ».</li></ol>`
      : `<b>macOS bloque l'enregistrement de l'écran.</b>
      <ol><li>Ouvre les réglages (bouton à droite) : <i>Enregistrement de l'écran</i>.</li>
      <li>Si Coaching LoL est déjà dans la liste, sélectionne-le et enlève-le avec le bouton <b>−</b>.</li>
      <li>Relance l'app, puis clique de nouveau sur « Filmer les moments » et choisis <b>Autoriser</b> (ou coche Coaching LoL dans la liste).</li>
      <li>Relance l'app une dernière fois : macOS ne prend l'autorisation en compte qu'au redémarrage.</li></ol>`}</div>
      <div class="mo-perm-btns"><button class="btn" data-action="mo-screen-settings">Ouvrir les réglages</button><button class="btn primary" data-action="mo-relaunch">Relancer l'app</button></div></div>` : ''}
    ${S.verror && !busy ? `<div class="mo-lol mo-err">${icon('alert', 15)}<span>${esc(S.verror)}</span><button class="btn" data-action="mo-journal" data-tip="Le détail des étapes du dernier tournage : à envoyer au coach si ça bloque">Voir le journal</button></div>` : ''}
    ${lol ? `<div class="mo-lol">${icon('alert', 15)}<span>League of Legends introuvable sur cet ordinateur. Emplacement :</span>
      <input id="mo-lolpath" value="${esc(S.lol.custom || '')}" placeholder="${/^Win/.test(navigator.platform) ? 'C:\\Riot Games\\League of Legends' : '/Applications/League of Legends.app'}">
      <button class="btn" data-action="mo-lolpath">Enregistrer</button></div>` : ''}`;
}
function threadHtml(S) {
  const A = S.analysis;
  const mo = S.sel >= 0 ? S.data.moments[S.sel] : null;
  const t = mo ? mo.t : null;
  const list = A.comments.filter(c => c.t === t);
  const items = (t === null && A.note ? [{ author: 'joueur', text: A.note, at: A.createdAt }] : []).concat(list);
  const who = c => (c.author === 'coach' ? (S.me === 'coach' ? 'Toi (coach)' : 'Coach') : S.me === 'coach' ? esc(gameNameOf(S.playerName)) : 'Toi');
  const draft = (S.drafts || {})[S.sel] || '';
  return `<div class="an-thread"><div class="an-title">${icon('chat', 15)} ${mo ? 'Discussion sur ' + mmss(mo.t) + ' · ' + moTitle(mo) : 'Discussion générale'}</div>
    <div class="an-msgs">${items.length ? items.map(c => `<div class="an-msg ${c.author}${c.author === S.me ? ' mine' : ''}"><div class="an-who">${who(c)} <span class="faint">${dateTimeFr(c.at)}</span></div>${c.text ? `<div class="an-txt">${linkTimes(esc(c.text), S)}</div>` : ''}${c.drawing ? `<button class="an-draw-chip" data-action="an-drawing" data-cid="${esc(String(c.id))}" data-tip="Voir le dessin sur la vidéo">${icon('pen', 13)} Dessin à ${mmss(c.drawing.g * 1000)}</button>` : ''}</div>`).join('')
      : `<div class="faint small">Pas encore de message${mo ? ' sur ce moment' : ''}.</div>`}</div>
    ${A.status === 'ouverte'
      ? `${(S.fromClaude || {})[S.sel] ? `<div class="an-ai">${icon('sparkles', 14)}<span><b>Proposition de Claude</b> : relis-la, corrige-la si besoin, puis envoie-la au joueur.</span><button class="btn ghost" data-action="an-ai-clear" data-tip="Retirer cette proposition">Effacer</button></div>` : ''}${S.drawing ? `<div class="an-attach">${icon('pen', 13)} Dessin joint : ${mmss(S.drawing.g * 1000)}, ${S.drawing.shapes.length} forme${S.drawing.shapes.length > 1 ? 's' : ''}<button class="icon-btn" data-action="an-draw-drop" data-tip="Retirer le dessin">${icon('close', 13)}</button></div>` : ''}<div class="an-reply"><textarea id="an-text" rows="${(S.fromClaude || {})[S.sel] ? 8 : 2}" placeholder="${S.me === 'coach' ? 'Ta réponse au joueur…' : 'Ta réponse ou ta question au coach…'}">${esc(draft)}</textarea><button class="btn primary" data-action="an-send">${icon('send', 15)} Envoyer</button></div>`
      : `<div class="an-closed">${icon('check', 14)} Analyse terminée${A.closedAt ? ' le ' + dateFr(A.closedAt) : ''} : la discussion est fermée.
        ${S.me === 'coach'
          ? 'Le joueur peut l\'exporter sur son ordinateur (vidéos + débrief) ; elle sera alors supprimée du serveur. Sans export, les vidéos sont effacées 7 jours après la fin.'
          : 'Exporte-la sur ton ordinateur avec le bouton « Exporter sur mon ordinateur » : vidéos + débrief dans un dossier, puis l\'analyse est supprimée de l\'app. Sans export, les vidéos sont effacées 7 jours après la fin.'}</div>`}</div>`;
}
const gameNameOf = riotId => String(riotId || 'Joueur').split('#')[0];
// « 6:10 » dans un message → lien qui montre ce moment dans la vidéo
function linkTimes(html, S) {
  const max = ((S.data && S.data.duration) || 3600) + 30;
  return html.replace(/(^|[^\d:])(\d{1,2}):([0-5]\d)(?![\d:])/g, (all, pre, mm, ss) => {
    const t = Number(mm) * 60 + Number(ss);
    return t > max ? all : `${pre}<a class="an-time" data-action="an-seek" data-t="${t}" data-tip="Voir ce moment dans la vidéo">${mm}:${ss}</a>`;
  });
}
// objectifs à suivre, depuis les priorités de l'analyse (propositions de Claude, ou texte libre)
function analysisGoalRows(S) {
  const A = S.analysis, p = (D().players || []).find(x => x.id === A.playerId);
  let rows = (S.claudePriorities || []).map(x => ({ text: x.text, kpi: x.kpi || null, target: x.target }));
  if (!rows.length) {
    const txt = [(S.drafts || {})[-1] || ''].concat(A.comments.filter(c => c.author === 'coach' && c.t === null).map(c => c.text)).join('\n');
    const m = /Priorités de travail\s*:?\s*\n([\s\S]+)/i.exec(txt);
    rows = (m ? m[1].split('\n').map(l => l.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean).slice(0, 4) : []).map(t => ({ text: t, kpi: Stats.suggestKpi(t), target: null }));
  }
  while (rows.length < 3) rows.push({ text: '', kpi: null, target: null });
  return rows.map(r => Object.assign(r, { on: !!r.text, target: r.target !== null && r.target !== undefined ? r.target : p ? Stats.goalTarget(D(), p, r.kpi) : null }));
}
function analysisGoalsHtml(S) {
  const A = S.analysis, p = (D().players || []).find(x => x.id === A.playerId);
  if (!S.goalRows) S.goalRows = analysisGoalRows(S);
  const done = p ? (p.goals || []).filter(g => g.analysisId === A.id) : [];
  const fmtT = v => (v === null || v === undefined || v === '' ? '' : String(v).replace('.', ','));
  return `<div class="an-goals"><div class="an-goals-head">${icon('target', 15)} <b>Objectifs de travail pour ${esc(gameNameOf(S.playerName))}</b><span class="spacer"></span><button class="icon-btn" data-action="an-goals" data-tip="Fermer">${icon('close', 15)}</button></div>
    <div class="faint small">Cochés : ajoutés à son tableau de bord et suivis automatiquement sur ses prochaines parties (avant / après, partie par partie).${(S.claudePriorities || []).length ? ' Proposés par Claude d\'après son analyse.' : ''}</div>
    ${S.goalRows.map((r, i) => `<div class="an-goal-row"><input type="checkbox" data-gr="${i}" data-gf="on" ${r.on ? 'checked' : ''}><input data-gr="${i}" data-gf="text" value="${esc(r.text || '')}" placeholder="Priorité ${i + 1}" maxlength="300">
      <select data-gr="${i}" data-gf="kpi"><option value="">Sans indicateur</option>${Stats.GOAL_KPIS.map(k => `<option ${r.kpi === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
      <input data-gr="${i}" data-gf="target" value="${esc(fmtT(r.target))}" placeholder="Cible" class="an-goal-t"></div>`).join('')}
    <div class="row" style="justify-content:flex-end;gap:8px;margin-top:8px">${done.length ? `<span class="muted small" style="margin-right:auto">Déjà suivis : ${done.map(g => esc(g.text)).join(' · ')}</span>` : ''}<button class="btn primary" data-action="an-goals-save">${icon('check', 14)} Ajouter au suivi</button></div></div>`;
}

// ---- dessins sur la vidéo : flèches, cercles, traits sur l'image en pause, joints à un message
const DRAW_COLORS = ['#ff5c5c', '#f5d547', '#c3ec7f', '#69c3d8'];
const Draw = { mode: null, d: null, cur: null, tool: 'fleche', color: DRAW_COLORS[0] };
function videoBox(v) { // image dans l'élément vidéo (sans les bandes noires), relative au conteneur
  const W = v.clientWidth, H = v.clientHeight, vw = v.videoWidth || 16, vh = v.videoHeight || 9;
  const k = Math.min(W / vw, H / vh), w = vw * k, h = vh * k;
  return { left: v.offsetLeft + (W - w) / 2, top: v.offsetTop + (H - h) / 2, width: w, height: h };
}
function shapeSvg(sh, w, h) {
  const sw = Math.max(2.5, w / 150), X = x => (x * w).toFixed(1), Y = y => (y * h).toFixed(1);
  if (sh.k === 'trait') return `<polyline points="${sh.pts.map(q => X(q[0]) + ',' + Y(q[1])).join(' ')}" fill="none" stroke="${sh.c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const x1 = sh.p[0] * w, y1 = sh.p[1] * h, x2 = sh.p[2] * w, y2 = sh.p[3] * h;
  if (sh.k === 'cercle') return `<ellipse cx="${(x1 + x2) / 2}" cy="${(y1 + y2) / 2}" rx="${Math.abs(x2 - x1) / 2}" ry="${Math.abs(y2 - y1) / 2}" fill="none" stroke="${sh.c}" stroke-width="${sw}"/>`;
  const a = Math.atan2(y2 - y1, x2 - x1), L = Math.max(10, sw * 4);
  const h1 = [x2 - L * Math.cos(a - 0.45), y2 - L * Math.sin(a - 0.45)], h2 = [x2 - L * Math.cos(a + 0.45), y2 - L * Math.sin(a + 0.45)];
  return `<g stroke="${sh.c}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" fill="none"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><polyline points="${h1.join(',')} ${x2},${y2} ${h2.join(',')}"/></g>`;
}
function drawPaint() {
  const box = $('.mo-video'), v = box && box.querySelector('video'), ov = box && box.querySelector('.an-ov');
  if (!v || !ov || !Draw.d) return;
  const r = videoBox(v);
  Object.assign(ov.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  const svg = ov.querySelector('svg');
  svg.setAttribute('viewBox', `0 0 ${r.width} ${r.height}`);
  svg.innerHTML = Draw.d.shapes.concat(Draw.cur ? [Draw.cur] : []).map(x => shapeSvg(x, r.width, r.height)).join('');
}
function drawBarHtml() {
  return `<div class="seg">${[['fleche', 'arrow-up-right', 'Flèche'], ['cercle', 'circle', 'Cercle'], ['trait', 'pen', 'Trait libre']].map(([k, ic, l]) => `<button class="${Draw.tool === k ? 'on' : ''}" data-action="draw-tool" data-v="${k}" data-tip="${l}">${icon(ic, 14)}</button>`).join('')}</div>
    <div class="an-colors">${DRAW_COLORS.map(c => `<button class="${Draw.color === c ? 'on' : ''}" style="background:${c}" data-action="draw-color" data-v="${c}"></button>`).join('')}</div>
    <button class="icon-btn" data-action="draw-undo" data-tip="Retirer la dernière forme">${icon('undo', 15)}</button><span class="spacer"></span>
    <button class="btn ghost" data-action="draw-close">Annuler</button><button class="btn primary" data-action="draw-attach">${icon('check', 14)} Joindre au message</button>`;
}
function drawClose() {
  document.querySelectorAll('.mo-video .an-ov, .an-drawbar').forEach(x => x.remove());
  Object.assign(Draw, { mode: null, d: null, cur: null });
}
// mode « edit » : dessiner ; « view » : voir un dessin reçu (se ferme quand la vidéo repart)
function drawOpen(d, mode) {
  const box = $('.mo-video'), v = box && box.querySelector('video');
  if (!v) return false;
  drawClose();
  v.pause();
  Object.assign(Draw, { mode, d, cur: null });
  const ov = document.createElement('div');
  ov.className = 'an-ov ' + mode;
  ov.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
  box.appendChild(ov);
  const bar = document.createElement('div');
  bar.className = 'an-drawbar';
  bar.innerHTML = mode === 'edit' ? drawBarHtml() : `<span class="small">${icon('pen', 13)} Dessin à <b>${mmss(d.g * 1000)}</b></span><span class="spacer"></span><button class="btn ghost" data-action="draw-close">${icon('close', 13)} Fermer</button>`;
  box.after(bar);
  if (mode === 'edit') {
    ov.addEventListener('pointerdown', e => {
      const r = ov.getBoundingClientRect();
      const P = ev => [Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))];
      const p0 = P(e);
      try { ov.setPointerCapture(e.pointerId); } catch (err) { /* pointeur simulé */ }
      Draw.cur = Draw.tool === 'trait' ? { k: 'trait', c: Draw.color, pts: [p0] } : { k: Draw.tool, c: Draw.color, p: [p0[0], p0[1], p0[0], p0[1]] };
      const move = ev => {
        if (!Draw.cur) return;
        const q = P(ev);
        if (Draw.cur.k === 'trait') { const l = Draw.cur.pts[Draw.cur.pts.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.01) Draw.cur.pts.push(q); } else { Draw.cur.p[2] = q[0]; Draw.cur.p[3] = q[1]; }
        drawPaint();
      };
      const up = () => {
        ov.removeEventListener('pointermove', move); ov.removeEventListener('pointerup', up);
        const c = Draw.cur; Draw.cur = null;
        if (!c || !Draw.d) return;
        if (c.k === 'trait' && c.pts.length > 60) { const k = Math.ceil(c.pts.length / 60); c.pts = c.pts.filter((q, i) => i % k === 0 || i === c.pts.length - 1).slice(-60); }
        const big = c.k === 'trait' ? c.pts.length >= 2 : Math.hypot(c.p[2] - c.p[0], c.p[3] - c.p[1]) > 0.02;
        if (big && Draw.d.shapes.length < 20) Draw.d.shapes.push(c);
        drawPaint();
      };
      ov.addEventListener('pointermove', move); ov.addEventListener('pointerup', up);
    });
  } else v.addEventListener('play', drawClose, { once: true });
  drawPaint();
  return true;
}
window.addEventListener('resize', () => { if (Draw.d) drawPaint(); });
function momentsRows(S) {
  const m = S.data, A = S.mode === 'analysis' ? S.analysis : null;
  const badge = n => (n ? `<i class="mo-cnt">${icon('chat', 10)}${n}</i>` : '');
  const ai = i => (A && (S.fromClaude || {})[i] ? `<i class="mo-ai" data-tip="Réponse proposée par Claude, en brouillon">${icon('sparkles', 10)}Claude</i>` : '');
  const general = A ? `<div class="mo-row ${S.sel === -1 ? 'on' : ''}" data-action="mo-sel" data-v="-1">
      <span class="mo-t">—</span><span class="mo-ico">${icon('chat', 14)}</span>
      <div class="mo-txt"><b>Discussion générale</b>${badge(A.comments.filter(c => c.t === null).length + (A.note ? 1 : 0))}${ai(-1)}<div class="small muted">${A.note ? esc(excerpt(A.note)) : 'La partie dans son ensemble'}</div></div></div>` : '';
  return general + m.moments.map((x, i) => `<div class="mo-row ${i === S.sel ? 'on' : ''}" data-action="mo-sel" data-v="${i}">
      <span class="mo-t">${mmss(x.t)}${clipFor(m, x) ? `<i class="mo-has">${icon('play', 10)}</i>` : ''}</span><span class="mo-ico ${x.tone}">${icon(MO_ICON[x.type] || 'info', 14)}</span>
      <div class="mo-txt"><b>${moTitle(x)}</b>${A ? badge(A.comments.filter(c => c.t === x.t).length) + ai(i) : ''}<div class="small muted">${momentDetail(x)}</div>${x.tags && x.tags.length && x.type !== 'objectif' ? `<div class="mo-tags">${x.tags.map(t => `<span>${esc(t)}</span>`).join('')}</div>` : ''}</div></div>`).join('');
}
function momentsHtml() {
  const S = state.moments;
  if (S.loading) return momentsHead(S) + `<div class="empty"><span class="spinner"></span> ${S.mode === 'analysis' ? 'Chargement de l\'analyse…' : 'Lecture de la partie…'}</div>`;
  if (S.error) return momentsHead(S) + `<div class="empty">${esc(S.error)}</div>`;
  if (S.mode === 'send') return sendHtml();
  const m = S.data, A = S.mode === 'analysis' ? S.analysis : null;
  const me = m.participants.find(p => p.id === m.me), opp = m.participants.find(p => p.id === m.opp);
  const mo = S.sel >= 0 ? m.moments[S.sel] || null : null;
  const focusClip = S.focus !== undefined && S.focus !== null ? clipFor(m, { t: S.focus * 1000 }) : null;
  const clip = focusClip || clipFor(m, mo);
  const view = clip && (focusClip || S.view !== 'carte') ? 'video' : 'carte';
  const fmtN = n => Number(n).toLocaleString('fr-FR');
  const lane = (k, l) => { const a = m.lane[k]; if (!a) return ''; const d = a.opp ? a.me.gold - a.opp.gold : null; return `<div><span>À ${l} min</span><b>${a.me.cs} CS · ${fmtN(a.me.gold)} or</b>${d === null ? '' : `<em class="${d >= 0 ? 'ok' : 'red'}">${d >= 0 ? '+' : ''}${fmtN(d)} or</em>`}</div>`; };
  const game = `${champ(me.champion)}${opp ? ' contre ' + champ(opp.champion) : ''} · ${m.win ? 'Victoire' : 'Défaite'} · ${m.kda.join('/')} · ${mmss(m.duration * 1000)}`;
  const sub = A
    ? `<span class="muted small">${S.me === 'coach' ? esc(gameNameOf(S.playerName)) + ' · ' : ''}${game} · envoyée le ${dateFr(A.createdAt)}</span><span class="chip ${A.status === 'ouverte' ? 'accent' : ''}">${A.status === 'ouverte' ? 'En cours' : 'Terminée'}</span>`
    : `<span class="muted small">${game}</span>`;
  const seg = clip && mo && !focusClip ? `<div class="seg mo-seg"><button class="${view === 'video' ? 'on' : ''}" data-action="mo-view" data-v="video">${icon('play', 13)} Vidéo</button><button class="${view === 'carte' ? 'on' : ''}" data-action="mo-view" data-v="carte">Carte</button></div>` : '';
  const visual = focusClip ? momentsVideo(m, mo || { t: S.focus * 1000 }, focusClip, S.focus) : !mo ? '' : view === 'video' ? momentsVideo(m, mo, clip) : momentsMap(m, mo);
  const gone = A && A.clipsState !== 'en_ligne' ? `<div class="faint small" style="margin:6px 0">${icon('video', 13)} Vidéos effacées du serveur (analyse terminée ou de plus de 30 jours).</div>` : '';
  const foot = A ? '' : S.canFilm
    ? `<div class="faint tiny" style="margin-top:8px">Filme les moments, choisis ceux dont tu veux parler et envoie la partie au coach : vous en discutez moment par moment dans « Analyses ».</div>`
    : `<div class="faint tiny" style="margin-top:8px">« Copier pour l'analyse » met tout le dossier dans le presse-papiers : colle-le dans ta conversation avec Claude.</div>`;
  const sum = `<div class="mo-sum">${lane('at10', 10)}${lane('at15', 15)}<div><span>Vision</span><b>${m.vision.placed} wards · ${m.vision.control} pink${m.vision.control > 1 ? 's' : ''}</b><em class="muted">${m.vision.killed} détruite${m.vision.killed > 1 ? 's' : ''}</em></div></div>`;
  return momentsHead(S, sub) + `
    <div class="mo-body">
      <div>${A && S.goalsOpen ? `<div id="an-goals-box">${analysisGoalsHtml(S)}</div>` : ''}${seg}${visual}${gone}${A ? `<div id="an-thread-box">${threadHtml(S)}</div>` : ''}${liveNotesHtml(m)}${!A || !mo ? sum : ''}${foot}</div>
      <div class="mo-list">${m.moments.length || A ? momentsRows(S) : '<div class="empty">Aucun moment notable.</div>'}</div>
    </div>`;
}
// notes du coach prises pendant le direct de cette partie perso (1.6.78)
function liveNotesHtml(m) {
  const L = (m && m.liveNotes) || [];
  if (!L.length) return '';
  const f = t => { const n = Math.max(0, Math.floor(t)); return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); };
  return `<div class="mo-live"><h4>${icon('target', 14)} Notes du coach pendant le direct</h4>${L.map(n => `<div class="mo-ln"><b>${n.approx ? '≈' : ''}${f(n.t)}</b><span>${esc(n.text)}</span></div>`).join('')}</div>`;
}
// ---- envoi au coach (joueur) : choix des vidéos et commentaires
function sendPicks() {
  const S = state.moments, P = S.sendDraft.picks;
  return S.data.clips.filter(c => !P[c.file] || P[c.file].on !== false).map(c => ({ file: c.file, comment: (P[c.file] || {}).comment || '' }));
}
function sendTotal() {
  const S = state.moments, p = sendPicks();
  const b = p.reduce((n, x) => n + ((S.data.clips.find(c => c.file === x.file) || {}).bytes || 0), 0);
  return p.length + ' vidéo' + (p.length > 1 ? 's' : '') + ' choisie' + (p.length > 1 ? 's' : '') + (b ? ' · ' + fmtMo(b) : '');
}
function sendHtml() {
  const S = state.moments, m = S.data;
  const DR = S.sendDraft || (S.sendDraft = { picks: {}, note: '' });
  const cards = m.clips.map(c => {
    const pk = DR.picks[c.file] || {};
    const on = pk.on !== false;
    const inside = m.moments.filter(x => x.t / 1000 >= c.start - 1 && x.t / 1000 <= c.end + 1);
    return `<div class="sd-card ${on ? '' : 'off'}">
      <label class="sd-pick"><input type="checkbox" data-change="send-pick" data-file="${esc(c.file)}" ${on ? 'checked' : ''}><b>${mmss(c.start * 1000)} → ${mmss(c.end * 1000)}</b><span class="faint small">${c.bytes ? fmtMo(c.bytes) : ''}</span></label>
      <div class="small muted sd-mo">${inside.map(x => `<span>${mmss(x.t)} ${moTitle(x)}</span>`).join('')}</div>
      <textarea rows="2" data-input="send-c" data-file="${esc(c.file)}" placeholder="Ce que tu as pensé à ce moment, ta question au coach…">${esc(pk.comment || '')}</textarea></div>`;
  }).join('');
  return momentsHead(S, `<span class="muted small">${esc(S.sendLabel || '')}</span>`) + `
    <div class="muted small" style="margin-bottom:12px">Coche les vidéos dont tu veux parler et explique ce que tu as vu ou pensé. Le coach est prévenu et te répond moment par moment dans « Analyses ». Les vidéos sont effacées du serveur quand l'analyse est terminée (ou au bout de 30 jours).</div>
    <div class="sd-list">${cards}</div>
    <label class="small muted" style="display:block;margin-top:12px">Ce que tu veux travailler sur cette partie <span class="faint">(facultatif)</span></label>
    <textarea id="sd-note" rows="2" data-input="send-note" style="width:100%">${esc(DR.note)}</textarea>
    <div class="row" style="margin-top:12px"><span class="muted small" id="sd-total">${sendTotal()}</span><span class="spacer"></span>
      <button class="btn primary" data-action="send-go" ${S.sstatus ? 'disabled' : ''}>${icon('send', 15)} Envoyer au coach</button></div>`;
}
async function openMoments(matchId) {
  const p = player();
  if (!p) return;
  state.moments = { mode: 'moments', matchId, loading: true };
  showMoments();
  const r = await window.api.getMoments(p.id, matchId);
  if (!state.moments || state.moments.matchId !== matchId || state.moments.mode !== 'moments') return;
  state.moments.loading = false;
  if (!r || !r.ok) state.moments.error = r ? r.message : 'Erreur inconnue.';
  else {
    const first = r.moments.moments.findIndex(x => x.type === 'mort');
    Object.assign(state.moments, {
      data: r.moments, text: r.text, videoKey: r.videoKey, canFilm: !!r.canFilm, lol: r.lol, analysisId: r.analysisId || null, analysisClosed: !!r.analysisClosed,
      vstatus: r.filming || null, vprogress: r.filmingProgress || 0, vcancel: !!r.filmingCancelling, sstatus: r.sending || null, sel: first >= 0 ? first : 0
    });
  }
  showMoments();
}
async function openAnalysis(id) {
  state.moments = { mode: 'analysis', id, loading: true, drafts: {} };
  showMoments();
  const r = await window.api.getAnalysis(id);
  if (!state.moments || state.moments.id !== id) return;
  state.moments.loading = false;
  if (!r || !r.ok) state.moments.error = r ? r.message : 'Erreur inconnue.';
  else {
    setAnalysis(r);
    const S = state.moments, A = S.analysis, m = S.data;
    applyClaude(S, r.claude);
    const firstC = A.comments.find(c => c.t !== null);
    const iC = firstC ? m.moments.findIndex(x => x.t === firstC.t) : -1;
    const iV = m.moments.findIndex(x => clipFor(m, x));
    S.sel = A.note || A.comments.some(c => c.t === null) ? -1 : iC >= 0 ? iC : iV >= 0 ? iV : -1;
  }
  showMoments();
}
// propositions de Claude (dossier « Analyses pour Claude ») : brouillons des réponses, à relire avant d'envoyer
function applyClaude(S, c) {
  S.fromClaude = {};
  S.claudePriorities = c && Array.isArray(c.priorities) ? c.priorities : [];
  if (!c || S.analysis.status !== 'ouverte') return;
  const used = c.used || {};
  if (c.general && !used.g && !S.drafts[-1]) { S.drafts[-1] = c.general; S.fromClaude[-1] = true; }
  S.data.moments.forEach((x, i) => {
    const txt = (c.moments || {})[x.t];
    if (txt && !used[x.t] && !S.drafts[i]) { S.drafts[i] = txt; S.fromClaude[i] = true; }
  });
}
function setAnalysis(r) {
  const S = state.moments, a = r.analysis;
  const keep = S.analysis && S.analysis.moments;
  const moments = a.moments || keep;
  Object.assign(S, {
    analysis: Object.assign({}, a, { moments }), me: r.me || S.me, label: r.label || S.label, playerName: r.playerName || S.playerName,
    data: Object.assign({}, moments, { clips: a.clipsState === 'en_ligne' ? a.clips : [] })
  });
}
// nouveaux messages pendant que l'analyse est ouverte : seuls le fil et la liste sont redessinés (la vidéo continue)
function updateAnalysisParts() {
  const S = state.moments;
  if (!S || S.mode !== 'analysis' || !S.analysis || !$('#an-thread-box')) return showMoments();
  const typing = document.activeElement && document.activeElement.id === 'an-text';
  const sc = $('.mo-list').scrollTop;
  $('.mo-list').innerHTML = momentsRows(S);
  $('.mo-list').scrollTop = sc;
  $('#an-thread-box').innerHTML = threadHtml(S);
  const msgs = $('.an-msgs');
  if (msgs) msgs.scrollTop = msgs.scrollHeight;
  if (typing && $('#an-text')) { const t = $('#an-text'); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
}
function showMoments() {
  const sc = $('.mo-list') ? $('.mo-list').scrollTop : 0;
  openModal(momentsHtml());
  $('#modal-box').style.width = 'min(1120px, 95vw)';
  if ($('.mo-list')) $('.mo-list').scrollTop = sc;
  const msgs = $('.an-msgs');
  if (msgs) msgs.scrollTop = msgs.scrollHeight;
  Object.assign(Draw, { mode: null, d: null, cur: null }); // la fenêtre est redessinée : plus de dessin en cours
  const v = $('.mo-video video');
  if (v) v.addEventListener('loadedmetadata', () => {
    try { v.currentTime = Number(v.dataset.from) || 0; } catch (e) { /* vidéo non positionnable */ }
    const S = state.moments, d = S && S.pendingDrawing;
    if (v.dataset.pause && d) { v.pause(); S.pendingDrawing = null; v.addEventListener('seeked', () => drawOpen(d, 'view'), { once: true }); }
  }, { once: true });
}
const momentsOpen = () => !!(state.moments && $('#modal-box .mo-head'));
// avancement de l'enregistrement des vidéos (envoyé par l'app pendant qu'elle pilote le replay)
window.api.onVideoStatus(async v => {
  const S = state.moments;
  const here = momentsOpen() && S.mode === 'moments' && S.data && S.matchId === v.matchId && player() && player().id === v.playerId;
  if (v.error) {
    if (here) {
      S.vstatus = null;
      S.vcancel = false;
      if (/^ACCES:/.test(v.error)) S.perm = 'acces'; else S.verror = v.error + (v.reported ? ' (Le journal a été envoyé au coach.)' : '');
      showMoments();
    }
    if (!/^ACCES:/.test(v.error)) toast('Vidéos : ' + v.error + (v.reported ? ' Le journal du tournage a été envoyé au coach.' : ''), 'err', 9000);
    return;
  }
  if (v.cancelled) {
    if (here) { S.vstatus = null; S.vcancel = false; showMoments(); }
    toast('Enregistrement annulé : tu peux relancer « Filmer les moments ».', 'ok', 7000);
    return;
  }
  if (v.done) {
    toast('Vidéos : ' + v.text, 'ok', 7000);
    if (here) {
      const r = await window.api.getMoments(v.playerId, v.matchId);
      if (r && r.ok) Object.assign(S, { data: r.moments, vstatus: null, view: 'video' });
      showMoments();
    }
    return;
  }
  if (here) {
    if (v.cancelling && !S.vcancel) { S.vcancel = true; S.vstatus = v.text; showMoments(); return; }
    if (S.vcancel) return; // on attend la fin de l'annulation
    S.vstatus = v.text; S.vprogress = v.progress || S.vprogress || 0; if (!updateBar(v.text, S.vprogress)) showMoments();
  }
});
function updateBar(text, p) {
  const t = $('.mo-vtext'), bar = $('.mo-bar i'), pct = $('.mo-vpct');
  if (!t || !bar) return false;
  t.textContent = text;
  bar.style.width = Math.max(2, Math.round((p || 0) * 100)) + '%';
  if (pct) pct.textContent = Math.round((p || 0) * 100) + ' %';
  return true;
}
// avancement de l'envoi d'une partie au coach
window.api.onAnalysisStatus(v => {
  const S = state.moments;
  const here = momentsOpen() && (S.mode === 'send' || S.mode === 'moments') && S.matchId === v.matchId;
  if (v.error) { if (here) { S.sstatus = null; showMoments(); } toast('Envoi : ' + v.error, 'err', 10000); return; }
  if (v.done) {
    toast(v.text, 'ok', 7000);
    if (here) openAnalysis(v.id);
    return;
  }
  if (here) { S.sstatus = v.text; S.sprogress = v.progress || S.sprogress || 0; if (!updateBar(v.text, S.sprogress)) showMoments(); }
});
// avancement de l'export d'une analyse (joueur)
window.api.onExportStatus(v => {
  const S = state.moments;
  if (!momentsOpen() || S.mode !== 'analysis' || !S.analysis || S.analysis.id !== v.id || !S.xstatus) return;
  S.xstatus = v.text;
  S.xprogress = v.progress || S.xprogress || 0;
  if (!updateBar(v.text, S.xprogress)) showMoments();
});
// liste des analyses à jour : si l'analyse ouverte a changé (message de l'autre, fin), on la relit
async function analysisLiveUpdate() {
  const S = state.moments;
  if (!momentsOpen() || S.mode !== 'analysis' || !S.analysis || S.refreshing) return;
  const a = D().analyses && D().analyses.list.find(x => x.id === S.analysis.id);
  if (!a && S.deleting) return;
  if (!a && D().analyses && D().analyses.loaded && !S.xstatus && S.me === 'coach') { closeModal(); toast('Le joueur a exporté cette analyse sur son ordinateur : elle est supprimée de l\'app.', 'ok', 8000); return; }
  if (!a && D().analyses && D().analyses.loaded && !S.xstatus && S.me === 'joueur') { closeModal(); toast('Le coach a supprimé cette analyse.', 'ok', 8000); return; }
  if (!a || (a.comments.length === S.analysis.comments.length && a.status === S.analysis.status)) return;
  S.refreshing = true;
  const r = await window.api.getAnalysis(S.analysis.id);
  S.refreshing = false;
  if (!r || !r.ok || state.moments !== S) return;
  const statusChanged = r.analysis.status !== S.analysis.status;
  setAnalysis(r);
  if (statusChanged) showMoments(); else updateAnalysisParts();
}

// ======================================================================== ANALYSES (joueur ↔ coach)
function analysisState(a, me) {
  if (a.status === 'terminee') return me === 'coach' ? ['', 'Terminée'] : ['amber', 'À exporter'];
  if (a.unread) return ['accent', me === 'coach' ? (a.comments.some(c => c.author === 'coach') ? 'Réponse du joueur' : 'Nouvelle') : 'Réponse du coach'];
  const coachSaid = a.comments.some(c => c.author === 'coach');
  if (me === 'coach') return coachSaid ? ['', 'En attente du joueur'] : ['amber', 'À analyser'];
  return coachSaid ? ['', 'En discussion'] : ['', 'Envoyée'];
}
function pageAnalyses() {
  const A = D().analyses;
  if (!A) return `<h1>Analyses</h1><div class="empty">Les analyses se font depuis l'ordinateur du joueur.</div>`;
  const coach = A.me === 'coach';
  const C = coach ? D().claude : null;
  const rows = A.list.map(a => {
    const [cls, txt] = analysisState(a, A.me);
    const nV = a.clips.length;
    const players = D().players || [];
    const pl = players.find(p => p.id === a.playerId);
    return `<tr class="click ${a.unread ? 'unread' : ''}" data-action="analysis-open" data-id="${esc(a.id)}">
      ${coach ? `<td class="l"><b>${esc(gameNameOf(pl ? pl.riotId : a.playerId))}</b></td>` : ''}
      <td class="l">${esc(a.label)}</td>
      <td class="l muted">${dateTimeFr(a.createdAt)}</td>
      <td>${a.clipsState === 'en_ligne' ? nV + ' ' + icon('video', 13, 'muted') : '<span class="faint">effacées</span>'}</td>
      <td>${a.comments.length + (a.note ? 1 : 0)} ${icon('chat', 13, 'muted')}</td>
      <td><span class="chip ${cls}">${txt}</span>${C && C.ready[a.id] ? ` <span class="chip accent" data-tip="Claude a proposé des réponses : elles t'attendent en brouillon">${icon('sparkles', 12)} Claude</span>` : ''}</td>
      ${coach ? `<td class="an-del"><button class="icon-btn" data-action="an-delete" data-id="${esc(a.id)}" title="Supprimer l'analyse" aria-label="Supprimer l'analyse">${icon('trash', 15)}</button></td>` : ''}</tr>`;
  }).join('');
  const intro = coach
    ? 'Parties envoyées par les joueurs : regarde leurs vidéos et réponds sur chaque moment. « Terminer l\'analyse » garde la discussion et efface les vidéos du serveur.'
    : 'Parties que tu as envoyées au coach. Pour en envoyer une : Parties › une partie › « Moments clés de la partie » › Filmer les moments, puis « Envoyer au coach ».';
  const claudeBox = C ? `<div class="an-claude">${icon('sparkles', 16)}<div><b>Analyse par Claude</b> · ${C.waiting
      ? `${C.waiting} partie${C.waiting > 1 ? 's' : ''} prête${C.waiting > 1 ? 's' : ''} pour Claude. Dans une conversation Claude reliée à cet ordinateur, demande « analyse les nouvelles parties » : ses propositions arrivent ici en brouillon, tu les relis avant de les envoyer.`
      : 'Chaque partie envoyée est préparée pour Claude dans un dossier de ton ordinateur (vidéos, données, ta méthode dans methode-coach.md).'}
      ${C.error ? `<div class="red small" style="margin-top:4px">${esc(C.error)}</div>` : ''}</div><button class="btn" data-action="claude-folder">${icon('folder', 15)} Ouvrir le dossier</button></div>` : '';
  // place des vidéos sur le serveur (900 Mo) et tournages en échec chez les joueurs
  const st = A.storage;
  const pct = st ? st.used / st.limit : 0;
  const gauge = st ? `<div class="st-gauge ${pct >= 0.95 ? 'red' : pct >= 0.8 ? 'amber' : ''}">${icon('hard-drive', 15)}<span>Vidéos sur le serveur : <b>${fmtMo(st.used)}</b> sur ${fmtMo(st.limit)}</span><i><b style="width:${Math.min(100, Math.round(pct * 100))}%"></b></i><em>${Math.round(pct * 100)} %</em>
    ${pct >= 0.8 ? `<span class="small">${pct >= 0.95 ? 'Plein : les prochains envois seront refusés.' : 'Presque plein.'} Termine des analyses (le joueur les exporte) ou supprimes-en.</span>` : ''}</div>` : '';
  const fr = (A.filmReports || []).map(r => `<div class="fr-row">${icon('alert', 15, 'warn')}<div><b>${esc(gameNameOf(r.playerName))}</b> · ${esc(r.label)} <span class="faint small">${dateTimeFr(r.at)}${r.version ? ' · app ' + esc(r.version) : ''}</span><div class="muted small">${esc(r.error)}</div></div>
    <button class="btn ghost" data-action="fr-open" data-id="${esc(String(r.id))}">${icon('file-text', 14)} Lire le journal</button><button class="icon-btn" data-action="fr-done" data-id="${esc(String(r.id))}" data-tip="Effacer ce journal">${icon('check', 15)}</button></div>`).join('');
  const reports = fr ? `<h2>${icon('alert', 16)} Tournages en échec <span class="muted small" style="font-weight:400">le journal est envoyé automatiquement par l'app du joueur</span></h2><div class="fr-list">${fr}</div>` : '';
  return `<h1>Analyses</h1><div class="sub">${intro}</div>
    ${A.error ? `<div class="note" style="margin-bottom:12px">${icon('alert', 14)} ${esc(A.error)}</div>` : ''}${gauge}${claudeBox}
    ${rows ? `<table class="table"><tr>${coach ? '<th class="l">Joueur</th>' : ''}<th class="l">Partie</th><th class="l">Envoyée le</th><th>Vidéos</th><th>Messages</th><th>Statut</th>${coach ? '<th></th>' : ''}</tr>${rows}</table>`
      : `<div class="empty">${A.loaded ? (coach ? 'Aucune partie envoyée pour l\'instant.' : 'Tu n\'as pas encore envoyé de partie.') : '<span class="spinner"></span> Chargement…'}</div>`}${reports}`;
}

async function setGameField(field, value) {
  const g = state.drawer && D().games.find(x => x.matchId === state.drawer.matchId);
  if (!g) return;
  const r = await window.api.updateGame(g.matchId, g.playerId, { [field]: value });
  if (r && r.data) state.data = r.data;
  if (r && !r.ok) toast(r.message, 'err');
  renderDrawer();
}

// ======================================================================== SÉANCES
function pageSeances() {
  const d = D(), p = player();
  const tabs = canEdit() ? `<div class="seg"><button class="${state.seancesTab !== 'banque' ? 'on' : ''}" data-action="seances-tab" data-v="seances">Séances du joueur</button><button class="${state.seancesTab === 'banque' ? 'on' : ''}" data-action="seances-tab" data-v="banque">${icon('book', 14)} Banque d'exercices</button></div>` : '';
  if (canEdit() && state.seancesTab === 'banque') return pageBanque(tabs);
  if (!p) return `<div class="row"><h1>Séances</h1><span class="spacer"></span>${tabs}</div><div class="empty">Aucune donnée pour l'instant.</div>`;
  const list = (d.sessions || []).filter(s => s.playerId === p.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const n = list.length;
  const cards = list.map((s, i) => {
    const r = Stats.sessionResult(d, s, p);
    const f = Stats.METRIC_FMT[s.kpi] || 'dec2';
    const open = state.sessionOpen === s.id;
    let detail = '';
    if (open) {
      const gs = roleGames(p).slice(-30);
      const t = new Date(s.date).getTime();
      const metric = Stats.METRICS[s.kpi];
      const pts = gs.map(g => ({ v: metric ? metric(g) : null, label: dateFr(g.date).slice(0, 5), tip: gameTip(g, s.kpi, Stats.fmt(metric ? metric(g) : null, f)), id: g.matchId, win: g.win }));
      detail = `<div class="detail" data-stop="1">
        <div class="grid3">
          <div><label>Points abordés</label><div class="note">${esc(s.points) || '—'}</div></div>
          <div><label>Constats</label><div class="note">${esc(s.findings) || '—'}</div></div>
          <div><label>Devoirs</label><div class="note">${esc(s.homework) || '—'}</div></div></div>
        ${sessionExercises(s, p)}
        ${s.kpi ? `<label>${esc(s.kpi)}, partie par partie</label>${Charts.lineChart({ points: pts, target: s.target === '' || s.target === undefined ? null : Number(s.target), fmt: axisFmt(f), marker: gs.findIndex(g => g.date >= t), markerLabel: 'séance', targetLabel: 'cible' })}` : ''}
        ${canEdit() ? `<div class="actions"><button class="btn danger" data-action="delete-session" data-id="${s.id}">${icon('trash', 15)} Supprimer</button><button class="btn" data-action="edit-session" data-id="${s.id}">${icon('edit', 15)} Modifier</button></div>` : ''}</div>`;
    }
    const better = r.delta === null ? '' : (r.delta > 0) === (r.sens !== '≤') ? 'ok' : 'red';
    return `<div class="scard" data-action="toggle-session" data-id="${s.id}">
      <div class="head"><span class="num">#${n - i}</span><b>${esc(dateLong(s.date))}</b><span class="muted">${esc(s.axis || '')}${s.axis2 ? ' · ' + esc(s.axis2) : ''}</span><span class="spacer"></span>
        ${ficheChip(s, p)}${s.status ? `<span class="chip ${STATUT_CHIP[s.status] || ''}">${esc(s.status)}</span>` : ''}${icon(open ? 'chevronDown' : 'chevron', 16, 'faint')}</div>
      <div class="metrics">
        <div class="metric"><span>Indicateur suivi</span><b>${esc(s.kpi || '—')}</b></div>
        <div class="metric"><span>Cible</span><b>${s.target === '' || s.target === undefined ? '—' : Stats.fmt(Number(s.target), f)}</b></div>
        <div class="metric"><span>Avant → depuis</span><b>${Stats.fmt(r.before, f)} → ${Stats.fmt(r.after, f)}</b></div>
        <div class="metric"><span>Évolution</span><b class="${better}">${fmtDelta(r.delta, f)}</b></div>
      </div>${detail}</div>`;
  }).join('');
  return `<div class="row"><h1>Séances</h1><span class="spacer"></span>${tabs}${canEdit() ? `<button class="btn primary" data-action="new-session">${icon('plus', 16)} Nouvelle séance</button>` : ''}</div>
    <div class="sub">${canEdit() ? 'Pour chaque séance : l\'axe travaillé, les exercices, un indicateur à suivre et une cible. Le joueur remplit sa fiche une fois les exercices faits.' : 'Tes séances, les exercices à faire et ta fiche à remplir une fois qu\'ils sont faits.'}</div>
    ${isPlayerSpace() ? povCard() + vodCard() : ''}
    ${cards || `<div class="empty">${canEdit() ? 'Aucune séance pour ce joueur. Crée la première après votre prochain échange.' : 'Pas encore de séance.'}</div>`}`;
}
function fmtDelta(v, f) {
  if (v === null || v === undefined) return '—';
  if (f === 'pct') return (v > 0 ? '+' : '') + Math.round(v * 100) + ' pts';
  if (f === 'diff' || f === 'int') return (v > 0 ? '+' : '') + Math.round(v);
  return (v > 0 ? '+' : '') + v.toFixed(2).replace('.', ',');
}

function sessionForm(s) {
  const p = player();
  s = s || { date: isoDay(Date.now()), status: 'En cours' };
  const axes = settingsOf(p).axes;
  const kpis = Object.keys(Stats.METRICS);
  return `<h1>${s.id ? 'Modifier la séance' : 'Nouvelle séance'}</h1><div class="muted">${esc(p ? p.riotId : '')}</div>
  <form id="session-form"><input type="hidden" name="sid" value="${esc(s.id || '')}">
    <div class="grid3">
      <div class="field"><label>Date</label><input type="date" name="date" required value="${esc(s.date)}"></div>
      <div class="field"><label>Statut</label><select name="status">${STATUTS.map(x => opt(x, s.status)).join('')}</select></div>
      <div class="field"><label>Prochaine séance</label><input type="date" name="next" value="${esc(s.next || '')}"></div>
    </div>
    <div class="grid2">
      <div class="field"><label>Axe principal</label><select name="axis">${axes.map(a => opt(a, s.axis)).join('')}</select></div>
      <div class="field"><label>Axe secondaire</label><select name="axis2"><option value="">—</option>${axes.map(a => opt(a, s.axis2)).join('')}</select></div>
    </div>
    <div class="field"><label>Points abordés</label><textarea name="points" rows="2">${esc(s.points || '')}</textarea></div>
    <div class="field"><label>Constats</label><textarea name="findings" rows="2">${esc(s.findings || '')}</textarea></div>
    <div class="field"><label>Devoirs (texte libre)</label><textarea name="homework" rows="2">${esc(s.homework || '')}</textarea></div>
    ${exercisePicker(s, p)}
    <div class="grid2">
      <div class="field"><label>Indicateur suivi</label><select name="kpi"><option value="">—</option>${kpis.map(k => opt(k, s.kpi)).join('')}</select></div>
      <div class="field"><label>Cible (pourcentages en décimal : 0,55 = 55 %)</label><input name="target" type="number" step="any" value="${esc(s.target === undefined ? '' : s.target)}"></div>
    </div>
    <div class="actions"><button type="button" class="btn ghost" data-action="close-modal">Annuler</button><button type="submit" class="btn primary">Enregistrer</button></div>
  </form>`;
}

// ======================================================================== EXERCICES ET FICHES DE SÉANCE
const reportOf = (s, p) => (D().reports || []).find(r => r.sessionId === s.id && r.playerId === (p ? p.id : s.playerId)) || null;
const themeOf = ex => Exercises.THEMES.find(t => t.id === ex.theme) || { t: '', icon: 'target' };
const sessionExs = s => (s.exercises || []).map(e => ({ e, ex: Exercises.byId(e.id) })).filter(x => x.ex);
const targetText = (ex, target) => (ex.target && target !== '' && target !== undefined && target !== null ? `${ex.target.label} ${ex.target.sens} ${String(target).replace('.', ',')}` : '');

function ficheChip(s, p) {
  if (!sessionExs(s).length) return '';
  return reportOf(s, p) ? `<span class="chip accent">${icon('check', 13)} Fiche remplie</span>` : `<span class="chip amber">Fiche à remplir</span>`;
}

// moyenne mesurée automatiquement sur les parties classées jouées depuis la séance
// règle de stop : parties classées jouées après 2 défaites d'affilée le même jour, depuis une date
function stopSince(p, since) {
  const t = new Date(since).getTime();
  const r = Stats.stopRule(D().games.filter(g => g.playerId === p.id));
  return { after: r.after.filter(g => g.date >= t).length, games: D().games.filter(g => g.playerId === p.id && !g.custom && g.date >= t).length };
}
function autoMeasure(ex, p, since, target) {
  if (ex.kpi === 'Parties après 2 défaites' && p) {
    const s = stopSince(p, since);
    if (!s.games) return `<div class="exauto">${icon('sync', 14)} Règle de stop : mesurée automatiquement sur les parties classées jouées après la séance.</div>`;
    const ok = Exercises.meets(ex, s.after, target);
    return `<div class="exauto">${icon('sync', 14)} Depuis la séance : <b>${s.after} partie${s.after > 1 ? 's' : ''} jouée${s.after > 1 ? 's' : ''} après 2 défaites d'affilée</b>, sur ${s.games} partie${s.games > 1 ? 's' : ''} classée${s.games > 1 ? 's' : ''}${ok === null ? '' : ` · cible ${esc(ex.target.sens)} ${esc(String(target))} ${icon(ok ? 'check' : 'alert', 13, ok ? 'ok' : 'warn')}`}.</div>`;
  }
  if (!ex.kpi || !p || !Stats.METRICS[ex.kpi]) return '';
  const t = new Date(since).getTime();
  const vals = roleGames(p).filter(g => g.date >= t).map(Stats.METRICS[ex.kpi]).filter(v => v !== null && v !== undefined && !isNaN(v));
  if (!vals.length) return `<div class="exauto">${icon('sync', 14)} ${esc(ex.kpi)} : mesuré automatiquement sur les parties classées jouées après la séance.</div>`;
  const f = Stats.METRIC_FMT[ex.kpi] || 'dec2';
  const m = Stats.mean(vals);
  // cible sans case dans la fiche (ex. score de vision) : comparée à la mesure automatique
  const ok = ex.target && !ex.fields.some(fd => fd.target) ? Exercises.meets(ex, m, target) : null;
  return `<div class="exauto">${icon('sync', 14)} Depuis la séance : <b>${esc(ex.kpi)} ${Stats.fmt(m, f)}</b> en moyenne sur ${vals.length} partie${vals.length > 1 ? 's' : ''} classée${vals.length > 1 ? 's' : ''}${ok === null ? '' : ` · cible ${esc(ex.target.sens)} ${esc(String(target).replace('.', ','))} ${icon(ok ? 'check' : 'alert', 13, ok ? 'ok' : 'warn')}`}.</div>`;
}

// un exercice détaillé : consigne du coach, étapes, lien, schéma
function exerciseCard(ex, o = {}) {
  const th = themeOf(ex);
  const target = o.target !== undefined && o.target !== '' ? o.target : Exercises.targetFor(ex, o.role);
  const tt = targetText(ex, target);
  const head = `<div class="exhead" ${o.toggle ? `data-action="ex-toggle" data-id="${ex.id}"` : ''}><div class="tile">${icon(th.icon, 18)}</div>
    <div class="t"><b>${esc(ex.title)}</b><span>${esc(th.t)} · ${esc(ex.where)} · ${esc(ex.duration)}</span></div>
    ${tt ? `<span class="chip accent">${esc(tt)}</span>` : ''}${o.toggle ? icon(o.open ? 'chevronDown' : 'chevron', 16, 'faint') : ''}</div>`;
  if (o.toggle && !o.open) return `<div class="excard">${head}</div>`;
  return `<div class="excard open">${head}
    <div class="exbody">
      <div class="muted">${esc(ex.why)}</div>
      ${o.note ? `<div class="exnote">${icon('send', 14)} <span><b>Consigne du coach :</b> ${esc(o.note)}</span></div>` : ''}
      <ol class="exsteps">${ex.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
      ${ex.link ? `<button class="btn" data-action="ext" data-url="${esc(ex.link.url)}">${icon('external', 15)} ${esc(ex.link.label)}</button>` : ''}
      ${ex.game && Drills.byId(ex.game) ? `<div class="row drill-go">${drillButtons(Drills.byId(ex.game), target)}<span class="muted small">${isPlayerSpace() ? 'Le practice tool s\'ouvre dans ton client LoL, la note s\'affiche à côté du jeu et ta fiche se remplit toute seule.' : 'Le joueur le lance depuis son app : ses résultats arrivent ici.'}</span></div>` : ''}
      ${Schemas.render(ex.schema, { target })}
      ${o.since ? autoMeasure(ex, o.player, o.since, target) : ''}
      ${o.since && ex.game ? drillMeasure(ex, o.player, o.since) : ''}
    </div></div>`;
}

// exercices d'une séance, puis la fiche du joueur
function sessionExercises(s, p) {
  const list = sessionExs(s);
  if (!list.length) return '';
  const rep = reportOf(s, p);
  const isPlayer = D().session.role === 'joueur';
  const cards = list.map(({ e, ex }) => exerciseCard(ex, { target: e.target, note: e.note, role: p && p.role, since: s.date, player: p })).join('');
  let fiche;
  if (rep) fiche = reportView(s, rep) + (isPlayer ? `<div class="actions"><button class="btn" data-action="report-open" data-id="${s.id}">${icon('edit', 15)} Modifier ma fiche</button></div>` : '');
  else if (isPlayer) fiche = `<div class="bk-alert">${icon('edit', 16)}<span><b>Ta fiche est à remplir</b> une fois les exercices faits : tes scores, ton ressenti, ce que tu retiens.</span><span class="spacer"></span><button class="btn primary" data-action="report-open" data-id="${s.id}">Remplir ma fiche</button></div>`;
  else fiche = `<div class="bk-alert muted-alert">${icon('clock', 16)}<span>Le joueur n'a pas encore rempli sa fiche. Tu seras prévenu dès qu'il l'envoie.</span></div>`;
  return `<h3 class="exh">${icon('target', 15)} Exercices (${list.length})</h3>${cards}<h3 class="exh">${icon('edit', 15)} ${isPlayer ? 'Ma fiche' : 'Fiche du joueur'}</h3>${fiche}`;
}

const fmtVal = (fd, v) => (v === undefined || v === null || v === '' ? '—' : fd.type === 'score' ? v + ' / 5' : fd.type === 'yesno' ? (v === 'oui' ? 'Oui' : 'Non') : String(v).replace('.', ','));
function reportView(s, rep) {
  const d = rep.data || {};
  const blocks = sessionExs(s).map(({ e, ex }) => {
    const vals = (d.ex || {})[ex.id] || {};
    const target = e.target !== '' && e.target !== undefined ? e.target : '';
    const rows = ex.fields.map(fd => {
      const v = vals[fd.k];
      const ok = fd.target ? Exercises.meets(ex, v, target) : null;
      return `<div class="rv"><span>${esc(fd.label)}</span><b class="${ok === true ? 'ok' : ok === false ? 'red' : ''}">${fd.type === 'text' ? `<span class="note">${esc(fmtVal(fd, v))}</span>` : esc(fmtVal(fd, v))}${ok === null ? '' : ' ' + icon(ok ? 'check' : 'alert', 13)}</b></div>`;
    }).join('');
    return `<div class="rvblock"><div class="rvt">${esc(ex.title)}${target !== '' ? ` <span class="muted small">· cible ${esc(targetText(ex, target))}</span>` : ''}</div>${rows}</div>`;
  }).join('');
  const general = `<div class="rvblock"><div class="rvt">Bilan</div>
    <div class="rv"><span>Ressenti global</span><b>${d.ressenti ? d.ressenti + ' / 5' : '—'}</b></div>
    <div class="rv"><span>Ce qui a été difficile</span><b><span class="note">${esc(d.difficile || '—')}</span></b></div>
    <div class="rv"><span>Ce que je retiens</span><b><span class="note">${esc(d.retiens || '—')}</span></b></div></div>`;
  return `<div class="report"><div class="muted small">Remplie le ${esc(new Date(rep.updatedAt).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</div>${blocks}${general}</div>`;
}

// champ de fiche selon son type
function ficheInput(name, fd, v) {
  if (fd.type === 'text') return `<textarea name="${name}" rows="2" maxlength="1000">${esc(v || '')}</textarea>`;
  if (fd.type === 'score') return `<div class="pick">${[1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="${name}" value="${n}" ${Number(v) === n ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>`;
  if (fd.type === 'yesno') return `<div class="pick">${['oui', 'non'].map(n => `<label><input type="radio" name="${name}" value="${n}" ${v === n ? 'checked' : ''}><span>${n === 'oui' ? 'Oui' : 'Non'}</span></label>`).join('')}</div>`;
  if (fd.type === 'time') return `<input name="${name}" placeholder="ex. 3:25" value="${esc(v || '')}" style="max-width:160px">`;
  return `<input name="${name}" type="number" step="any" min="0" value="${esc(v === undefined ? '' : v)}" style="max-width:160px">`;
}
function reportForm(s) {
  const p = player();
  const d = (reportOf(s, p) || {}).data || {};
  const exs = sessionExs(s).map(({ e, ex }) => {
    const saved = (d.ex || {})[ex.id];
    let auto = ex.game && !saved ? Drills.ficheValues(ex.game, drillRunsSince(p, ex.game, s.date)) : {};
    if (ex.kpi === 'Parties après 2 défaites' && !saved && p) { const st = stopSince(p, s.date); if (st.games) auto = { apres: st.after, respectee: st.after ? 'non' : 'oui' }; }
    const vals = saved || auto;
    const target = e.target !== '' && e.target !== undefined ? e.target : '';
    return `<div class="rfex"><div class="rvt">${esc(ex.title)}${target !== '' ? ` <span class="chip accent">${esc(targetText(ex, target))}</span>` : ''}</div>
      ${Object.keys(auto).length ? `<div class="exauto">${icon(ex.game ? 'play' : 'sync', 14)} ${ex.game ? 'Rempli avec tes essais en jeu depuis la séance' : 'Rempli avec tes parties classées depuis la séance'} : vérifie et complète si besoin.</div>` : ''}
      ${ex.fields.map(fd => `<div class="field"><label>${esc(fd.label)}${fd.target && target !== '' ? ` <span class="sens">(cible ${esc(ex.target.sens)} ${esc(String(target).replace('.', ','))})</span>` : ''}</label>${ficheInput(`f|${ex.id}|${fd.k}`, fd, vals[fd.k])}</div>`).join('')}</div>`;
  }).join('');
  return `<h1>Ma fiche de séance</h1><div class="muted">Séance du ${esc(dateLong(s.date))}${s.axis ? ' · ' + esc(s.axis) : ''}. Remplis-la une fois les exercices faits : ton coach la verra.</div>
  <form id="report-form"><input type="hidden" name="sid" value="${esc(s.id)}">
    ${exs}
    <div class="rfex"><div class="rvt">Bilan</div>
      <div class="field"><label>Ressenti global (1 = difficile, 5 = très bien)</label>${ficheInput('g|ressenti', { type: 'score' }, d.ressenti)}</div>
      <div class="field"><label>Ce qui a été difficile</label>${ficheInput('g|difficile', { type: 'text' }, d.difficile)}</div>
      <div class="field"><label>Ce que je retiens</label>${ficheInput('g|retiens', { type: 'text' }, d.retiens)}</div></div>
    <div class="actions"><button type="button" class="btn ghost" data-action="close-modal">Annuler</button><button type="submit" class="btn primary">${icon('send', 15)} Envoyer ma fiche</button></div>
  </form>`;
}

// choix des exercices dans le formulaire de séance (rôle du joueur)
function exercisePicker(s, p) {
  const role = p && p.role;
  const chosen = Object.fromEntries((s.exercises || []).map(e => [e.id, e]));
  const groups = Exercises.THEMES.map(th => {
    const items = Exercises.LIST.filter(x => x.theme === th.id && (!x.roles || !role || x.roles.includes(role) || chosen[x.id]));
    if (!items.length) return '';
    return `<div class="pkgroup"><div class="pkt">${icon(th.icon, 14)} ${esc(th.t)}</div>${items.map(x => {
      const c = chosen[x.id];
      const target = c ? c.target : Exercises.targetFor(x, role);
      return `<div class="exitem"><label class="exrow"><input type="checkbox" name="ex|${x.id}" ${c ? 'checked' : ''}><span><b>${esc(x.title)}</b><span class="muted small"> · ${esc(x.where)}</span></span></label>
        <div class="exmore">${x.target ? `<div class="field"><label>${esc(x.target.label)} <span class="sens">${esc(x.target.sens)}</span></label><input name="ext|${x.id}" value="${esc(target)}" ${x.target.type === 'time' ? 'placeholder="3:30"' : ''}></div>` : ''}
          <div class="field" style="grid-column: span ${x.target ? 1 : 2}"><label>Consigne pour le joueur (facultatif)</label><input name="exn|${x.id}" value="${esc(c ? c.note : '')}" placeholder="ex. champion, combo, nombre de parties…"></div></div></div>`;
    }).join('')}</div>`;
  }).join('');
  return `<div class="field"><label>Exercices de la séance <span class="sens">${role ? '(adaptés au rôle ' + esc(role) + ')' : ''}</span></label><div class="picker">${groups}</div></div>`;
}

// rappel sur l'accueil du joueur
function ficheReminder(p) {
  const todo = (D().sessions || []).filter(s => s.playerId === p.id && sessionExs(s).length && !reportOf(s, p)).sort((a, b) => String(b.date).localeCompare(String(a.date)));
  if (!todo.length) return '';
  return `<h2>${icon('edit', 18)} Fiches à remplir</h2><div class="bk-list">${todo.map(s => `<div class="bk-alert">${icon('target', 16)}<span><b>Séance du ${esc(dateLong(s.date))}</b> · ${sessionExs(s).length} exercice${sessionExs(s).length > 1 ? 's' : ''}${s.axis ? ' · ' + esc(s.axis) : ''}</span><span class="spacer"></span><button class="btn primary" data-action="open-session" data-id="${s.id}">Voir les exercices</button></div>`).join('')}</div>`;
}

// banque d'exercices (coach)
function pageBanque(tabs) {
  const p = player();
  const role = p && !state.exAllRoles ? p.role : null;
  const theme = state.exTheme || 'all';
  const list = Exercises.LIST.filter(x => (theme === 'all' || x.theme === theme) && (!role || !x.roles || x.roles.includes(role)));
  const chips = [{ id: 'all', t: 'Tous' }].concat(Exercises.THEMES).map(t => `<button class="${theme === t.id ? 'on' : ''}" data-action="ex-theme" data-v="${t.id}">${esc(t.t)}</button>`).join('');
  return `<div class="row"><h1>Séances</h1><span class="spacer"></span>${tabs}</div>
    <div class="sub">${Exercises.LIST.length} exercices tirés de ton programme, avec leur schéma. Choisis-les dans une séance (« Nouvelle séance ») : le joueur les retrouve chez lui et remplit sa fiche.</div>
    <div class="row" style="margin-bottom:14px"><div class="chips">${chips}</div><span class="spacer"></span>
      ${p ? `<button class="btn ghost" data-action="ex-roles">${state.exAllRoles ? 'Tous les rôles' : 'Rôle ' + esc(p.role)} ${icon('filter', 14)}</button>` : ''}</div>
    ${list.map(x => exerciseCard(x, { role: p && p.role, toggle: true, open: state.exOpen === x.id })).join('') || '<div class="empty">Aucun exercice pour ce filtre.</div>'}`;
}

// ======================================================================== ENTRAÎNEMENT EN JEU
const drillRuns = (p, id) => ((((p && p.courses) || {})['jeu-' + id] || {}).runs || []);
const drillRunsSince = (p, id, since) => { const t = new Date(since).getTime(); return drillRuns(p, id).filter(x => x.at >= t); };
const drillOk = r => (!r || r.inc ? null : r.w !== undefined ? r.w : r.ok === undefined ? null : r.ok);
// cible : celle de la dernière séance qui contient l'exercice, sinon celle de la Banque pour le rôle du joueur
function drillTarget(dr, p) {
  const ex = Exercises.byId(dr.bank);
  if (!ex) return { value: '', text: '' };
  const s = (D().sessions || []).filter(x => p && x.playerId === p.id && (x.exercises || []).some(e => e.id === dr.bank)).sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
  const e = s && s.exercises.find(x => x.id === dr.bank);
  const v = e && e.target !== '' && e.target !== undefined && e.target !== null ? e.target : Exercises.targetFor(ex, p && p.role);
  return { value: v, text: ex.target && v !== '' ? targetText(ex, v) : '' };
}
function drillButtons(dr, target) {
  const busy = !!(D().drill && D().drill.running);
  const tg = esc(String(target === undefined || target === null ? '' : target));
  const tip = isPlayerSpace() ? '' : ' data-tip="Essai depuis l\'espace coach : rien n\'est enregistré"';
  if (!dr.duo) return `<button class="btn primary" data-action="drill-start" data-id="${dr.id}" data-target="${tg}" ${busy ? 'disabled' : ''}${tip}>${icon('play', 15)} ${isPlayerSpace() ? 'Lancer dans LoL' : 'Essayer dans LoL'}</button>`;
  return `<button class="btn primary" data-action="drill-start" data-id="${dr.id}" data-target="${tg}" ${busy ? 'disabled' : ''}${tip}>${icon('play', 15)} Créer le salon</button><button class="btn" data-action="drill-start" data-id="${dr.id}" data-target="${tg}" data-join="1" ${busy ? 'disabled' : ''}${tip}>${icon('players', 15)} Rejoindre mon partenaire</button>`;
}
function drillRunRow(dr, x) {
  const ok = drillOk(x.r);
  const duo = x.r && x.r.j ? ` data-tip="${esc(x.r.j[0] + ' contre ' + x.r.j[1] + ' · gagnant : ' + (x.r.g || 'égalité'))}"` : '';
  return `<div class="dr-run ${ok === true ? 'ok' : ok === false ? 'ko' : ''}"${duo}><span class="muted">${esc(dateTimeFr(x.at))}</span>${x.r && x.r.c ? `<span class="dr-champ">${img(x.r.c)}${champ(x.r.c)}</span>` : '<span></span>'}<b>${esc(Drills.runText(dr.id, x.r))}</b>${ok === null ? '<span></span>' : icon(ok ? 'check' : 'alert', 14, ok ? 'ok' : 'warn')}</div>`;
}
// essais mesurés en jeu depuis une séance (carte d'exercice de la séance)
function drillMeasure(ex, p, since) {
  const dr = Drills.byId(ex.game);
  const runs = drillRunsSince(p, ex.game, since).filter(x => x.r && !x.r.inc);
  if (!dr) return '';
  if (!runs.length) return `<div class="exauto">${icon('play', 14)} Essais en jeu : aucun depuis la séance.</div>`;
  const best = Drills.ficheValues(ex.game, runs);
  const bestTxt = ex.game === 'farm' ? `meilleur score ${best.cs} CS ou plus à 10:00` : ex.game === 'clear' ? (best.temps ? `meilleur temps ${best.temps}` : 'pas encore de clear complet') : ex.game === 'esquive' ? `meilleur essai ${best.touches} touche${best.touches > 1 ? 's' : ''}` : `${best.victoires} victoire${best.victoires > 1 ? 's' : ''}`;
  return `<div class="exauto">${icon('play', 14)} Essais en jeu depuis la séance : <b>${runs.length}</b>, ${esc(bestTxt)}.</div>`;
}
function drillBanner(st) {
  if (!st) return '';
  const dr = Drills.byId(st.id);
  const steps = (st.join ? ['attente'] : dr.duo ? ['salon', 'attente'] : ['salon']).concat(['champion', 'chargement', 'jeu', 'fini']);
  const LAB = { salon: 'Practice tool', attente: 'Partenaire', champion: 'Champion', chargement: 'Chargement', jeu: 'En partie', fini: 'Terminé' };
  const cur = st.step === 'erreur' ? -1 : steps.indexOf(st.step);
  const savedTxt = { serveur: 'Enregistré : ton coach le voit.', local: 'Gardé sur l\'ordinateur : il part au serveur dès qu\'il répond.', essai: 'Essai depuis l\'espace coach : rien n\'est enregistré.' }[st.saved] || '';
  return `<div class="dr-banner ${st.step === 'erreur' ? 'ko' : st.step === 'fini' ? 'ok' : ''}">
    <div class="row"><b>${icon(st.step === 'erreur' ? 'alert' : st.step === 'fini' ? 'check' : 'play', 16)} ${esc(dr.t)}${dr.duo ? ` <span class="chip">${st.join ? 'Partenaire' : 'Créateur du salon'}</span>` : ''}</b><span class="spacer"></span>
      <button class="btn ${st.running ? '' : 'ghost'} sm" data-action="drill-stop">${st.running ? 'Arrêter l\'exercice' : 'Fermer'}</button></div>
    ${st.step === 'erreur' ? '' : `<div class="dr-steps">${steps.map((k, i) => `<span class="${i < cur ? 'done' : i === cur ? 'on' : ''}">${i < cur ? icon('check', 12) : `<i>${i + 1}</i>`} ${LAB[k]}</span>`).join('')}</div>`}
    <div class="dr-msg">${esc(st.msg || '')}${savedTxt ? ` <span class="muted">${esc(savedTxt)}</span>` : ''}</div>
    ${st.undo ? `<div class="row" style="margin-top:10px"><button class="btn sm" data-action="drill-undo">${icon('close', 14)} Annuler la dernière touche (carte du milieu)</button><span class="muted small">En jeu : Ctrl+Maj+Z.${st.undone ? ` ${st.undone} touche${st.undone > 1 ? 's' : ''} annulée${st.undone > 1 ? 's' : ''}.` : ''}</span></div>` : ''}</div>`;
}
// fond des cartes d'Entraînement et de Cours (1.6.74) : grande icône en filigrane et lueur de la couleur du thème
// (plus de splash de champion : il ne correspondait pas toujours à l'exercice)
const themeBg = (ico, col, size = 170) => `<span class="th-bg" style="--c:${col}" aria-hidden="true"><i></i>${icon(ico, size)}</span>`;
window.themeBgFn = themeBg; // pour cours.js
const DRILL_COL = { farm: '#e7c35a', clear: '#7fd1b9', esquive: '#b89cff', mundo: '#ef8d91', duel: '#6fa8dc' };
// meilleur résultat d'un exercice, en une ligne
function drillBest(dr, runs) {
  const b = Drills.ficheValues(dr.id, runs);
  if (dr.id === 'farm') return b.cs !== undefined ? `meilleur score ${b.cs} CS à 10:00` : '';
  if (dr.id === 'clear') return b.temps ? `meilleur temps ${b.temps}` : '';
  return b.duels ? `${b.victoires} victoire${b.victoires > 1 ? 's' : ''} sur ${b.duels}` : '';
}
function pageEntrainement() {
  const p = player();
  const me = isPlayerSpace();
  const st = D().drill;
  const fits = dr => !dr.roles || !p || dr.roles.includes(p.role);
  const all = Drills.DRILLS.map(dr => ({ dr, runs: drillRuns(p, dr.id) }));
  const done = all.flatMap(x => x.runs.filter(r => r.r && !r.r.inc));
  const week = done.filter(r => r.at >= Date.now() - 7 * 864e5);
  const judged = done.filter(r => drillOk(r.r) !== null), okN = judged.filter(r => drillOk(r.r) === true).length;
  const duelRuns = all.filter(x => ['esquive', 'mundo', 'duel'].includes(x.dr.id)).flatMap(x => x.runs.filter(r => r.r && !r.r.inc));
  const duelW = duelRuns.filter(r => r.r.w).length;
  const jungle = p && p.role === 'Jungle';
  const bestOf = id => Drills.ficheValues(id, (all.find(x => x.dr.id === id) || { runs: [] }).runs);
  const tile = (lab, val, sub, cls = '') => `<div class="tr-stat ${cls}"><span>${esc(lab)}</span><b>${val}</b><em>${esc(sub)}</em></div>`;
  // conseillé : un exercice de son poste, le moins fait ces 7 derniers jours
  const rec = all.filter(x => fits(x.dr)).sort((a, b) => a.runs.filter(r => r.at >= Date.now() - 7 * 864e5).length - b.runs.filter(r => r.at >= Date.now() - 7 * 864e5).length)[0];
  const recTg = rec ? drillTarget(rec.dr, p) : null;
  const hero = `<section class="dash-hero tr-hero th-hero">${themeBg('play', '#c3ec7f', 280)}
    <div class="tr-hl">
      <div class="dash-id"><span class="tr-hico">${icon('play', 30)}</span>
        <div><h2 class="dash-champ">${me ? 'Ton entraînement' : 'Son entraînement'}</h2><span>${done.length ? `${done.length} essai${done.length > 1 ? 's' : ''} enregistré${done.length > 1 ? 's' : ''} · dernier ${esc(ago(Math.max(...done.map(r => r.at))))}` : 'Aucun essai pour l\'instant : lance un exercice, l\'app note tout.'}</span></div></div>
      <div class="tr-stats">
        ${tile('Essais · 7 jours', String(week.length), `${done.length} au total`)}
        ${tile('Objectifs atteints', judged.length ? Math.round(okN / judged.length * 100) + ' %' : '—', judged.length ? `${okN} sur ${judged.length}` : 'pas encore d\'essai', judged.length ? (okN / judged.length >= 0.5 ? 'ok' : 'ko') : '')}
        ${jungle ? tile('Meilleur full clear', esc(bestOf('clear').temps || '—'), 'objectif ≤ 2:55') : tile('Meilleur farm', bestOf('farm').cs !== undefined ? bestOf('farm').cs + ' CS' : '—', 'à 10:00')}
        ${tile('Duels gagnés', duelRuns.length ? `${duelW}<small> / ${duelRuns.length}</small>` : '—', duelRuns.length ? 'TF, Mundo et 1v1' : 'à deux')}
      </div></div>
    ${rec ? `<div class="tr-rec" style="--c:${DRILL_COL[rec.dr.id] || '#c3ec7f'}">${themeBg(rec.dr.icon, DRILL_COL[rec.dr.id] || '#c3ec7f', 150)}<span class="tr-lab">Conseillé pour ${me ? 'toi' : 'lui'}</span>
      <div class="tr-rect"><span class="tr-ico">${icon(rec.dr.icon, 18)}</span><div><b>${esc(rec.dr.t)}</b><span>${rec.dr.duo ? 'À deux' : 'Seul'}${recTg && recTg.text ? ' · ' + esc(recTg.text) : ''}</span></div></div>
      <div class="row drill-go">${drillButtons(rec.dr, recTg ? recTg.value : '')}</div></div>` : ''}
  </section>`;
  const cards = all.map(({ dr, runs }) => {
    const ex = Exercises.byId(dr.bank);
    const tg = drillTarget(dr, p);
    const ok = runs.filter(x => x.r && !x.r.inc);
    const best = drillBest(dr, runs);
    const dots = runs.slice(0, 10).reverse().map(x => { const o = drillOk(x.r); return `<i class="${x.r && x.r.inc ? 'inc' : o === true ? 'ok' : o === false ? 'ko' : ''}" data-tip="${esc(dateTimeFr(x.at) + ' · ' + Drills.runText(dr.id, x.r))}"></i>`; }).join('');
    return `<article class="dr-card tr-card ${fits(dr) ? '' : 'dim'}" style="--c:${DRILL_COL[dr.id] || '#c3ec7f'}">${themeBg(dr.icon, DRILL_COL[dr.id] || '#c3ec7f')}
      <div class="dr-head"><span class="tr-ico">${icon(dr.icon, 18)}</span><div class="t"><b>${esc(dr.t)}</b><span>${dr.duo ? 'À deux' : 'Seul'} · practice tool${dr.roles ? ' · ' + esc(dr.roles.join(', ')) : ''}${dr.minutes ? ' · ' + dr.minutes + ' min' : ''}</span></div>${tg.text ? `<span class="chip accent tr-goal">${icon('target', 12)} ${esc(tg.text)}</span>` : ''}</div>
      <p class="tr-res">${esc(dr.resume)}</p>
      <div class="tr-perf">${runs.length ? `<span class="tr-dots">${dots}</span>` : ''}<span>${ok.length ? `<b>${ok.length} essai${ok.length > 1 ? 's' : ''}</b>${best ? ' · ' + esc(best) : ''}` : runs.length ? 'Aucun essai complet' : 'Pas encore essayé'}</span></div>
      ${ex && ex.steps ? `<details class="dr-how"><summary>Comment ça se passe</summary><ol class="exsteps">${ex.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol></details>` : ''}
      <div class="row drill-go">${drillButtons(dr, tg.value)}</div>
      <div class="dr-runs"><div class="tiny muted">${ok.length ? `${ok.length} essai${ok.length > 1 ? 's' : ''} enregistré${ok.length > 1 ? 's' : ''}` : runs.length ? 'Aucun essai complet' : 'Aucun essai pour l\'instant'}</div>${runs.slice(0, 3).map(x => drillRunRow(dr, x)).join('')}</div>
    </article>`;
  }).join('');
  return `<header class="dash-head tr-head"><div><h1>Entraînement</h1><div class="sub">${me ? 'Exercices dans le practice tool, seul ou à deux : l\'app crée la partie, affiche ta consigne par-dessus le jeu et enregistre tes résultats.' : `Les exercices de ${esc(p ? p.riotId : 'ton joueur')} et ses résultats. Il les lance depuis son app ; tu peux les essayer ici, sans rien enregistrer.`}</div></div><span class="spacer"></span>
      <span class="dr-info tr-info" data-tip="Client League of Legends ouvert et connecté. La note s'affiche par-dessus le jeu et s'adapte à ton écran ; si elle n'apparaît pas en plein écran, mets le jeu en Sans bordure (Paramètres › Vidéo).">${icon('info', 15)} Avant de lancer</span>
      ${me ? `<button class="btn dr-place" data-action="overlay-calib" data-tip="Glisse la note où tu veux sur l'écran du jeu et choisis sa taille : elle s'y mettra à chaque exercice, quel que soit le format de l'écran.">${icon('target', 14)}${(D().settings || {}).overlayPos ? 'Note placée · changer' : 'Placer la note'}</button>` : ''}</header>
    ${drillBanner(st)}
    ${hero}
    <div class="tr-grid">${cards}</div>`;
}

// ======================================================================== MES OBJECTIFS (joueur)
function pageObjectifs() {
  const d = D(), p = player();
  if (!p) return '<h1>Mes objectifs</h1><div class="empty">Aucune donnée.</div>';
  const gs = roleGames(p).slice(-20);
  const rows = Stats.kpiTable(d, p, '', gs);
  applyLpNet(p, rows, gs);
  const by = Object.fromEntries(rows.map(r => [r.label, r]));
  const groups = OBJ_GROUPS.map(([title, keys]) => {
    const items = keys.map(k => by[k]).filter(r => r && r.obj.value !== null).map(r => {
      const pr = r.progress === null ? 0 : r.progress * 10;
      return `<div class="kpi" style="cursor:default"><div class="lab">${esc(r.label)}</div>
        <div class="val ${r.ok === false ? 'bad' : ''}">${Stats.fmt(r.value, r.format)}</div>
        <div class="obj">Objectif ${r.obj.sens === '≤' ? 'maximum' : 'minimum'} : ${Stats.fmt(r.obj.value, r.format)} ${r.ok === null ? '' : r.ok ? icon('check', 13, 'ok') : icon('alert', 13, 'warn')}</div>
        <div class="bar ${r.ok === false ? 'bad' : ''}"><i style="width:${pr}%"></i></div></div>`;
    }).join('');
    return items ? `<h2>${title}</h2><div class="kpis">${items}</div>` : '';
  }).join('');
  return `<h1>Mes objectifs</h1><div class="sub">Fixés par ton coach. Les valeurs sont calculées sur tes 20 dernières parties classées.</div>${groups}`;
}

// ======================================================================== JOUEURS (coach)
function pageJoueurs() {
  const d = D();
  const cards = d.players.map(p => {
    const rk = lastRank(p);
    const gs = roleGames(p);
    const main = Stats.groupBy(gs.slice(-20), 'champion')[0];
    const shown = state.showCodes[p.id];
    return `<div class="pcard">
      <div class="top"><div class="avatar" style="width:46px;height:46px;border-radius:10px">${main && champImg(main.name) ? `<img src="${champImg(main.name)}" alt="">` : esc(initials(gameName(p)))}</div>
        <div style="min-width:0"><b>${esc(p.riotId)}</b><div class="row" style="gap:6px;margin-top:4px"><span class="chip">${esc(p.role || '?')}</span><span class="chip">${esc((p.region || '').toUpperCase())}</span></div></div></div>
      <div class="small">${rk ? `<span class="ok">${esc(rk.label)}</span>` : '<span class="muted">Rang non relevé</span>'} <span class="muted">· ${gs.length} partie${gs.length > 1 ? 's' : ''}</span></div>
      ${p.goal ? `<div class="small muted">${icon('target', 13)} ${esc(p.goal)}</div>` : ''}
      ${(p.smurfs || []).length ? `<div class="small muted">${icon('players', 13)} Smurfs : ${p.smurfs.map(x => `<span class="${x.missing ? 'red' : ''}" ${x.missing ? 'data-tip="Introuvable chez Riot : vérifie le pseudo"' : ''}>${esc(x.riotId)}</span>`).join(', ')}</div>` : ''}
      <div class="row small"><span class="muted">Code d'accès</span><span class="code">${shown ? esc(p.code || '—') : '••••'}</span>
        <button class="icon-btn" data-action="toggle-code" data-id="${p.id}" title="${shown ? 'Masquer' : 'Afficher'}">${icon(shown ? 'eyeOff' : 'eye', 15)}</button></div>
      ${p.status === 'error' ? `<div class="small red">${icon('alert', 13)} ${esc(p.statusText)}</div>` : /^Récupération/.test(p.statusText || '') ? `<div class="small muted"><span class="spinner" style="width:12px;height:12px"></span> ${esc(p.statusText)}</div>` : ''}
      <div class="row" style="margin-top:auto">
        <button class="btn primary" data-action="open-player" data-id="${p.id}">${icon('dashboard', 15)} Tableau de bord</button>
        <button class="btn" data-action="edit-player" data-id="${p.id}">${icon('edit', 15)} Modifier</button>
        <button class="btn danger" data-action="delete-player" data-id="${p.id}">${icon('trash', 15)} Supprimer</button>
        <span class="spacer"></span>
        <button class="icon-btn" data-action="invite" data-id="${p.id}" title="Copier l'invitation (lien de l'app + code)">${icon('send', 16)}</button>
        <button class="icon-btn" data-action="player-settings" data-id="${p.id}" title="Paramètres du joueur">${icon('settings', 16)}</button>
      </div></div>`;
  }).join('');
  return `<h1>Joueurs</h1><div class="sub">Chaque joueur a son code à 4 chiffres pour ouvrir son espace dans l'app, sur son ordinateur.</div>
    ${pinnedLinks()}
    <div class="players">${cards}<div class="pcard add" data-action="new-player">${icon('plus', 26)}<b>Ajouter un joueur</b></div></div>`;
}

function profileFields(p) {
  return `<div class="grid2">
      <div class="field"><label>Pseudo Riot (Nom#TAG)</label><input name="riotId" required placeholder="ex. Faker#KR1" value="${esc(p.riotId || '')}"></div>
      <div class="grid2">
        <div class="field"><label>Région</label><select name="region">${REGIONS.map(r => opt(r, p.region, r.toUpperCase())).join('')}</select></div>
        <div class="field"><label>Rôle coaché</label><select name="role" required><option value="">—</option>${ROLES.map(r => opt(r, p.role)).join('')}</select></div>
      </div>
    </div>
    <div class="grid3">
      <div class="field"><label>Début du coaching</label><input type="date" name="startDate" value="${esc(p.startDate || '')}"></div>
      <div class="field"><label>Rang de départ</label><select name="rankStart"><option value="">—</option>${RANGS.map(r => opt(r, p.rankStart)).join('')}</select></div>
      <div class="field"><label>Rang visé</label><select name="rankTarget"><option value="">—</option>${RANGS.map(r => opt(r, p.rankTarget)).join('')}</select></div>
    </div>
    <div class="field"><label>Objectif du coaching</label><input name="goal" value="${esc(p.goal || '')}" placeholder="ex. Passer Grand Maître"></div>
    <div class="field"><label>Smurfs <span class="faint">(pour la page En direct, pas dans les stats)</span></label>
      <textarea name="smurfs" rows="2" placeholder="Un pseudo par ligne, ex. Mon Smurf#EUW">${esc((p.smurfs || []).map(x => x.riotId).join('\n'))}</textarea></div>`;
}

// Liens de téléchargement épinglés (toujours la dernière version)
function pinnedLinks() {
  return `<div class="section" style="margin-bottom:22px"><h3>${icon('link', 17)} Télécharger l'app</h3>
    <div class="muted small">Liens fixes : ils donnent toujours la dernière version. Le bouton ${icon('send', 13)} d'un joueur copie une invitation complète (liens + son code).</div>
    <div class="row" style="margin-top:12px">
      <button class="btn" data-action="ext" data-url="${DL.mac}">${icon('download', 15)} Mac</button>
      <button class="btn" data-action="ext" data-url="${DL.win}">${icon('download', 15)} Windows</button>
      <button class="btn ghost" data-action="copy-links">${icon('copy', 15)} Copier les liens</button></div></div>`;
}

function playerForm(p) {
  const isNew = !p;
  p = p || { region: 'euw', role: '' };
  return `<h1>${isNew ? 'Nouveau joueur' : 'Modifier le joueur'}</h1>
  <div class="muted">${isNew ? 'Ses parties classées au rôle choisi arrivent toutes seules. Ses objectifs se règlent ensuite dans Paramètres.' : esc(p.riotId)}</div>
  <form id="player-form"><input type="hidden" name="pid" value="${esc(p.id || '')}">
    ${profileFields(p)}
    <div class="field"><label>Code d'accès du joueur (4 chiffres)</label>
      <div class="row"><input name="code" id="code-input" inputmode="numeric" maxlength="4" pattern="\\d{4}" class="codein" placeholder="${isNew ? 'généré automatiquement' : ''}" value="${esc(p.code || '')}" style="width:190px">
      <button type="button" class="btn" data-action="gen-code">${icon('dice', 15)} Générer</button></div></div>
    <div class="actions">${isNew ? '' : `<button type="button" class="btn danger" data-action="delete-player" data-id="${p.id}">${icon('trash', 15)} Supprimer</button><span class="spacer"></span>`}
      <button type="button" class="btn ghost" data-action="close-modal">Annuler</button><button type="submit" class="btn primary">${isNew ? 'Ajouter le joueur' : 'Enregistrer'}</button></div>
  </form>`;
}

// ======================================================================== PARAMÈTRES (coach)
function pageParametres() {
  const tab = state.settingsTab;
  const p = player();
  const tabs = `<div class="tabs"><button class="${tab === 'joueur' ? 'on' : ''}" data-action="stab" data-v="joueur">${icon('user', 16)} ${p ? esc(p.riotId) : 'Joueur'}</button>
    <button class="${tab === 'general' ? 'on' : ''}" data-action="stab" data-v="general">${icon('settings', 16)} Général</button>
    <button class="${tab === 'telephone' ? 'on' : ''}" data-action="stab" data-v="telephone">${icon('phone', 16)} Téléphone</button></div>`;
  const sub = tab === 'joueur' ? 'Réglages propres à ce joueur. Ils s\'appliquent aussi à son espace.' : tab === 'telephone' ? 'Regarde les écrans en direct de tes joueurs et les pros en direct depuis ton iPhone.' : 'Réglages de l\'app et modèles utilisés pour les nouveaux joueurs.';
  return `<h1>Paramètres</h1><div class="sub">${sub}</div>${tabs}
    ${tab === 'joueur' ? settingsJoueur(p) : tab === 'telephone' ? settingsTelephone() : settingsGeneral()}`;
}

// app mobile du coach (1.6.86) : relier un iPhone par un code (et son QR code), voir les téléphones reliés, les délier
function settingsTelephone() {
  const pc = state.phoneCode && state.phoneCode.until > Date.now() ? state.phoneCode : null;
  const phones = state.phones || [];
  const when = t => (t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  return `<section class="card ph-card">
    <div class="ph-head"><span class="tr-ico" style="--c:#c3ec7f">${icon('phone', 18)}</span><div><b>Coaching LoL sur ton iPhone</b><span>Les écrans en direct de tes joueurs (son, mosaïque, notes, replay) et les pros en direct. Le téléphone a son propre accès, limité à regarder : ni ton code ni ta clé Riot n'y vont.</span></div>
      <button class="btn primary" data-action="phone-code">${icon('phone', 15)} ${pc ? 'Nouveau code' : 'Relier un iPhone'}</button></div>
    ${pc ? `<div class="ph-pair"><div class="ph-qr">${pc.qr}</div>
      <div class="ph-steps"><div class="ph-code">${esc(pc.code)}</div><span class="muted small">Valable jusqu'à ${new Date(pc.until).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })} · 3 téléphones au plus</span>
        <ol><li><b>Scanne le QR code</b> avec l'appareil photo de l'iPhone : Safari ouvre Coaching LoL (ou va sur <span class="ph-url">${esc(pc.site.replace(/^https:\/\//, ''))}</span>).</li>
          <li><b>Ajoute-la à l'écran d'accueil</b> : Partager › « Sur l'écran d'accueil ».</li>
          <li><b>Ouvre-la depuis son icône</b> et tape ce code : elle est reliée.</li></ol></div></div>` : ''}
    ${phones.length ? `<div class="ph-list">${phones.map(p => `<div class="ph-row"><span class="ph-ico">${icon('phone', 16)}</span><div><b>${esc(p.label || 'iPhone')}</b><span class="muted small">Relié le ${esc(when(p.createdAt))}${p.seenAt ? ' · vu le ' + esc(when(p.seenAt)) : ''}</span></div><button class="btn" data-action="phone-revoke" data-id="${esc(p.id)}">Délier</button></div>`).join('')}</div>`
      : `<p class="muted small" style="margin:14px 0 0">${state.phones ? 'Aucun téléphone relié.' : 'Chargement…'}</p>`}
    <div class="pov-note" style="margin-top:12px">${icon('info', 14)} En Wi-Fi, l'image passe sans souci ; en 4G, certaines connexions ne passent pas. Les pros en direct ne s'affichent sur le téléphone que si cette app est ouverte. Un seul endroit regarde un joueur à la fois : l'ouvrir sur le téléphone le coupe ici.</div>
  </section>`;
}
async function loadPhones() { const r = await window.api.phoneList(); state.phones = (r && r.phones) || []; if (state.page === 'parametres') render(); }

function roleDefault(k, role) {
  const o = D().settings.objectives[k];
  return o && role && o[role] !== null && o[role] !== undefined ? o[role] : null;
}
const objToInput = (k, v) => (v === null || v === undefined || v === '' ? '' : PCT_KEYS.has(k) ? Math.round(Number(v) * 1000) / 10 : Number(v));
function objFromInput(k, raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const n = Number(String(raw).replace(',', '.'));
  return Number.isFinite(n) ? (PCT_KEYS.has(k) ? n / 100 : n) : null;
}

function settingsJoueur(p) {
  if (!p) return '<div class="empty">Ajoute d\'abord un joueur.</div>';
  const o = p.objectives || {};
  const groups = OBJ_GROUPS.map(([title, keys]) => `<div class="obj-group"><div class="obj-title">${title}</div><div class="grid4">${keys.map(k => {
    const def = roleDefault(k, p.role);
    const custom = o[k] !== undefined && o[k] !== null && o[k] !== '';
    const sens = (D().settings.objectives[k] || {}).sens === '≤' ? 'maxi' : 'mini';
    return `<div class="field"><label>${esc(k)}${PCT_KEYS.has(k) ? ' (%)' : ''}<span class="sens">${sens}</span></label>
      <input id="obj-${OBJ_KEYS.indexOf(k)}" type="number" step="any" data-obj="${esc(k)}" class="${custom ? 'custom' : ''}" value="${esc(objToInput(k, custom ? o[k] : def))}" placeholder="${def === null ? 'aucun' : ''}" title="${custom ? 'Personnalisé (rôle : ' + esc(objToInput(k, def)) + ')' : 'Valeur du rôle ' + esc(p.role)}"></div>`;
  }).join('')}</div></div>`).join('');
  const cards = settingsOf(p).cards;
  const labels = Stats.KPIS.map(k => k[0]);
  return `
    <div class="section"><h3>${icon('user', 17)} Profil</h3><div class="muted small">Pseudo, rôle et rangs. Changer de compte Riot efface les parties déjà récupérées et les re-télécharge pour le nouveau compte (les séances sont gardées).</div>
      <form id="profile-form"><input type="hidden" name="pid" value="${esc(p.id)}">${profileFields(p)}
        <div class="actions"><button type="submit" class="btn primary">Enregistrer le profil</button></div></form></div>
    <div class="section"><h3>${icon('key', 17)} Code d'accès</h3><div class="muted small">À donner au joueur : il ouvre uniquement son espace, en lecture seule, dans l'app installée chez lui.</div>
      <div class="row" style="margin-top:12px"><input id="pcode" inputmode="numeric" maxlength="4" value="${esc(p.code || '')}" style="width:150px;letter-spacing:.3em;font:800 18px Manrope">
        <button class="btn" data-action="gen-pcode">${icon('dice', 15)} Générer</button><button class="btn primary" data-action="save-pcode">Enregistrer le code</button>
        <span class="spacer"></span><button class="btn" data-action="invite" data-id="${p.id}">${icon('send', 15)} Copier l'invitation</button></div></div>
    <div class="section"><h3>${icon('target', 17)} Objectifs</h3><div class="muted small">Pré-remplis avec les objectifs du rôle ${esc(p.role)}. Ceux que tu changes passent en vert : ils deviennent propres à ce joueur. Enregistré automatiquement.</div>
      ${groups}<div class="actions"><button class="btn ghost" data-action="reset-objectives">Revenir aux objectifs du rôle</button></div></div>
    <div class="section"><h3>${icon('dashboard', 17)} Cartes du tableau de bord</h3><div class="muted small">Les 8 indicateurs affichés en haut de son tableau de bord.</div>
      <div class="grid4">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<div class="field"><label>Carte ${i + 1}</label><select data-change="card" data-i="${i}">${labels.map(l => opt(l, cards[i])).join('')}</select></div>`).join('')}</div></div>
    <div class="section"><h3>${icon('sessions', 17)} Axes de travail des séances</h3><div class="muted small">Un axe par ligne. Proposés dans ses séances.</div>
      <textarea id="paxes" rows="7" style="width:100%;margin-top:10px">${esc(settingsOf(p).axes.join('\n'))}</textarea>
      <div class="actions"><button class="btn primary" data-action="save-paxes">Enregistrer les axes</button></div></div>
    <div class="section" style="border-color:rgba(239,141,145,.3)"><h3 class="red">${icon('trash', 17)} Supprimer ce joueur</h3><div class="muted small">Efface son profil, ses parties, ses rangs et ses séances, ici et sur le serveur. Son code ne fonctionnera plus.</div>
      <div class="actions" style="justify-content:flex-start"><button class="btn danger" data-action="delete-player" data-id="${p.id}">${icon('trash', 15)} Supprimer ${esc(p.riotId)}</button></div></div>`;
}

// Matchups de chaque poste : collecte en fond avec la clé Riot (Counterpicks)
// Limite de parties lues par jour atteinte : la collecte reprend à minuit UTC (heure locale affichée).
function quotaNote(mu) {
  if (!mu || !mu.full || mu.full !== new Date().toISOString().slice(0, 10)) return '';
  const t = new Date(mu.full + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + 1);
  return ` (limite du jour atteinte : ${Number(mu.quota || 0).toLocaleString('fr-FR')} parties lues ; reprise à ${t.getHours()} h)`;
}

// ---------------------------------------------------------------- maintenance (Counterpicks ADC)
const MAINT_OPEN = ['entrainement', 'cours', 'draft', 'streams']; // pages qui n'utilisent pas l'API Riot
const maintenance = () => { const m = (D().settings || {}).maintenance; return m && m.on ? m : null; };
function adcProgress() {
  const mu = (D().settings || {}).matchups;
  const L = AdcMemo.lane(mu && mu.pairs ? mu : null, 'BOTTOM');
  const rows = L.ids.map(id => ({ id, pk: AdcMemo.picks(id, L.pairs, L.ids) })).filter(x => x.pk);
  const done = rows.filter(x => x.pk.final).length;
  const load = rows.length ? Math.round(rows.reduce((t, x) => t + (x.pk.final ? 100 : x.pk.load), 0) / rows.length) : 0;
  const late = rows.filter(x => !x.pk.final).sort((a, b) => a.pk.load - b.pk.load).slice(0, 3);
  return { done, total: AdcMemo.LIST.length, load, late, duels: mu ? mu.games : 0 };
}
function maintGauge() {
  const p = adcProgress();
  const name = id => { const ci = champInfo(id); return ci ? ci[1] : (AdcMemo.byId(id) || { name: id }).name; };
  return `<div class="maint-gauge"><div class="am-lbar"><i style="width:${p.load}%"></i></div><span><b>${p.done} / ${p.total}</b> fiches ADC définitives · chargement ${p.load} %</span></div>
    ${p.late.length ? `<div class="muted small">Les plus en retard : ${p.late.map(x => `${esc(name(x.id))} (${x.pk.load} %)`).join(', ')}.</div>` : ''}`;
}
function pageMaintenance() {
  const m = maintenance();
  return `<div class="maint-page">
    <div class="maint-ico">${icon('clock', 30)}</div>
    <h1>Maintenance en cours</h1>
    <p>Le coach termine le chargement des Counterpicks ADC : en attendant, l'app ne récupère plus tes parties. <b>Entraînement</b> et <b>Cours</b> restent ouverts.</p>
    ${maintGauge()}
    <div class="actions" style="justify-content:center"><button class="btn primary" data-action="go" data-page="entrainement">${icon('play', 15)} Entraînement</button><button class="btn" data-action="go" data-page="cours">${icon('book', 15)} Cours</button></div>
    <div class="muted small">Depuis le ${esc(new Date(m.since).toLocaleDateString('fr-FR'))}. Ça se termine tout seul quand les ${AdcMemo.LIST.length} fiches sont définitives (${MAINT_MAX_DAYS} jours au plus).</div>
  </div>`;
}
const MAINT_MAX_DAYS = 14;
function maintBanner() {
  const p = adcProgress();
  return `<div class="maint-banner">${icon('clock', 16)}<span><b>Maintenance</b> · synchros des joueurs, rangs et « En direct » arrêtés pour finir les Counterpicks ADC : <b>${p.done} / ${p.total}</b> définitives, chargement ${p.load} %. Les joueurs n'ont que Entraînement et Cours.</span><button class="btn" data-action="maint-set" data-on="0">Terminer la maintenance</button></div>`;
}

function matchupsSection() {
  const v = D().matchupsView;
  if (!v) return '';
  const st = v.status;
  const mu = D().settings.matchups;
  const nb = n => Number(n || 0).toLocaleString('fr-FR');
  const errs = st ? st.regions.filter(r => r.error) : [];
  const line = !v.key ? '<span class="dot err"></span>Il faut une clé API Riot (ci-dessus) pour calculer les matchups.'
    : v.off ? '<span class="dot"></span>En pause : les Counterpicks gardent les derniers matchups calculés.'
      : `<span class="dot ${errs.length ? 'err' : 'on'}"></span>En cours${st ? ` · aujourd'hui ${nb(st.today)} parties lues${st.quota && isFinite(st.quota) ? ' sur ' + nb(st.quota) : ' (pas de limite pendant la maintenance)'}` : ''}${mu ? ` · 30 derniers jours : ${nb(mu.matches)} parties (${nb(mu.games)} duels d'ADC${['TOP', 'JUNGLE', 'MIDDLE', 'UTILITY'].map(k => mu.roles && mu.roles[k] ? `, ${nb(mu.roles[k].games)} ${{ TOP: 'au top', JUNGLE: 'en jungle', MIDDLE: 'au mid', UTILITY: 'de supports' }[k]}` : '').join('')}), mis à jour ${esc(ago(mu.at))}${quotaNote(mu)}` : ''}.`;
  return `<div class="section"><h3>${icon('book', 17)} Matchups (Counterpicks)</h3>
    <div class="muted small">L'app lit en fond, avec ta clé Riot, des parties classées de joueurs Diamant+ (EUW, Corée, Amérique du Nord) des 30 derniers jours, et compte victoire ou défaite de chaque duel de poste (top, jungle, mid, ADC bot, support). Les joueurs reçoivent le résultat par le serveur. Hors maintenance, l'EUW tourne à mi-vitesse pour ne pas ralentir les synchros de tes joueurs ; l'app doit rester ouverte.</div>
    <div class="status-line" style="margin-top:10px">${line}</div>
    ${st && st.targets && st.targets.length ? `<div class="muted small" style="margin-top:6px">${icon('search', 13)} Ciblage des ADC rares : ${st.targets.map(id => esc((champInfo(id) || [0, id])[1])).join(', ')}. Les ADC plus joués sont tous définitifs : la moitié des joueurs lus sont maintenant des joueurs vus sur ces ADC (${nb(st.targeted)} lus, ${nb(st.waiting)} en attente).</div>` : ''}
    ${maintenance() ? `<div class="maint-box">${maintGauge()}<div class="muted small">Maintenance en cours : synchros des joueurs, rangs et « En direct » arrêtés, EUW à pleine vitesse et pas de limite par jour, jusqu'aux ${AdcMemo.LIST.length} fiches ADC définitives (${MAINT_MAX_DAYS} jours au plus).</div></div>` : ''}
    ${errs.length && !v.off ? `<div class="muted small" style="margin-top:6px">${errs.map(r => esc(r.label + ' : ' + r.error)).join('<br>')}</div>` : ''}
    <div class="actions" style="justify-content:flex-start">${v.off ? `<button class="btn" data-action="matchups-toggle" data-on="1">${icon('play', 15)} Reprendre</button>` : `<button class="btn" data-action="matchups-toggle" data-on="0">Mettre en pause</button>`}${maintenance() ? `<button class="btn" data-action="maint-set" data-on="0">Terminer la maintenance</button>` : v.key && !v.off && adcProgress().done < AdcMemo.LIST.length ? `<button class="btn" data-action="maint-set" data-on="1">Relancer la maintenance</button>` : ''}</div></div>`;
}

function settingsGeneral() {
  const d = D(), s = d.settings, c = d.coach || {};
  const cl = c.cloud || {};
  const objRows = Object.entries(s.objectives).map(([k, o]) => `<tr><td class="l">${esc(k)}</td><td class="muted">${esc(o.sens)}</td>${ROLES.map(r => `<td><input type="number" step="any" style="width:84px" data-tobj="${esc(k)}" data-role="${r}" value="${o[r] === null || o[r] === undefined ? '' : o[r]}"></td>`).join('')}</tr>`).join('');
  return `
    <div class="section"><h3>${icon('crown', 17)} Code coach</h3><div class="muted small">Il ouvre tous les joueurs, ici et sur n'importe quel ordinateur où l'app est installée (en lecture seule ailleurs).</div>
      <div class="row" style="margin-top:12px"><span class="code">${state.showCodes.coach ? esc(c.coachCode) : '••••'}</span><button class="icon-btn" data-action="toggle-code" data-id="coach">${icon(state.showCodes.coach ? 'eyeOff' : 'eye', 15)}</button>
        <span class="spacer"></span><input id="ccode" class="codein" inputmode="numeric" maxlength="4" placeholder="Nouveau code" style="width:150px"><button class="btn" data-action="save-ccode">Changer</button></div></div>
    <div class="section"><h3>${icon('key', 17)} Clé API Riot</h3>
      <div class="status-line"><span class="dot ${c.hasKey ? 'on' : 'err'}"></span>${c.hasKey ? 'Clé enregistrée (' + esc(c.keyPreview) + '). Les parties arrivent automatiquement.' : 'Aucune clé : les parties ne peuvent pas être récupérées.'}</div>
      <div class="row" style="margin-top:12px"><input id="key" style="width:420px" placeholder="Remplacer la clé : RGAPI-…"><button class="btn" data-action="save-key">Tester et enregistrer</button></div></div>
    ${matchupsSection()}
    <div class="section" id="spectateur"><h3>${icon('folder', 17)} Emplacement de League of Legends</h3>
      <div class="status-line"><span class="dot ${(c.lol || {}).found ? 'on' : 'err'}"></span>${(c.lol || {}).found ? 'League of Legends trouvé : ' + esc(c.lol.path) : 'League of Legends introuvable sur cet ordinateur.'}</div>
      <div class="muted small" style="margin-top:8px">Sert à filmer les moments des parties. Laisse vide pour le chercher tout seul (dossier Applications sur Mac, C:\\Riot Games sur Windows). S'il est ailleurs, colle ici le dossier où il est installé.</div>
      <div class="row" style="margin-top:10px"><input id="lolpath" style="width:420px" placeholder="/Applications/League of Legends.app" value="${esc((c.lol || {}).custom || '')}"><button class="btn" data-action="save-lolpath">Enregistrer</button></div></div>
    <div class="section"><h3>${icon('cloud', 17)} Serveur en ligne (espaces joueurs)</h3>
      ${cl.linked
        ? `<div class="status-line"><span class="dot on"></span>Relié. Dernier envoi ${esc(ago(cl.lastPush))}. Tes joueurs peuvent ouvrir leur espace chez eux avec leur code.</div>`
        : cl.everLinked
        ? `<div class="status-line"><span class="dot warn"></span>Relié, mais le dernier envoi n'est pas passé${cl.lastError ? ' (' + esc(cl.lastError) + ')' : ''}. Tes joueurs ouvrent toujours leur espace : ils voient les données du dernier envoi réussi (${esc(ago(cl.lastPush))}). Nouvel essai automatique dans quelques minutes.</div>`
        : `<div class="status-line"><span class="dot ${cl.lastError ? 'err' : ''}"></span>Pas encore relié${cl.lastError ? ' (' + esc(cl.lastError) + ')' : ''} : les joueurs ne peuvent pas encore ouvrir leur espace chez eux.</div>
           <div class="muted small" style="margin-top:12px">Empreinte de cet ordinateur, à enregistrer une seule fois dans la base (table <b>push_keys</b> de Supabase). Ce n'est pas un secret : elle sert seulement à reconnaître cet ordinateur.</div>
           <div class="row" style="margin-top:8px"><code id="keyhash" style="font-size:12px;background:var(--panel-2);border:1px solid var(--line-2);border-radius:7px;padding:8px 10px;word-break:break-all;flex:1">${esc(cl.keyHash || '')}</code></div>`}
      <div class="row" style="margin-top:12px"><button class="btn ${cl.linked ? '' : 'primary'}" data-action="check-cloud">${icon('sync', 15)} Vérifier la liaison</button></div></div>
    <div class="section"><h3>${icon('sync', 17)} Récupération des parties</h3>
      <div class="row" style="margin-top:8px"><label style="margin:0">Toutes les</label><select data-setting="autoSyncMinutes">${[[15, '15 minutes'], [30, '30 minutes'], [60, 'heures'], [180, '3 heures']].map(([v, l]) => opt(v, s.autoSyncMinutes, l)).join('')}</select>
        <label style="margin:0 0 0 18px">Parties max par joueur à chaque fois</label><select data-setting="maxGamesPerSync">${[10, 20, 30, 50, 100].map(v => opt(v, s.maxGamesPerSync)).join('')}</select></div>
      <div class="muted small" style="margin-top:8px">Dernière récupération ${esc(ago(s.lastSync))}.</div></div>
    <div class="section"><h3>${icon('target', 17)} Objectifs par défaut selon le rôle</h3><div class="muted small">Pourcentages en décimal (0,55 = 55 %). Servent de base à chaque joueur ; ses objectifs personnalisés les remplacent.</div>
      <table class="table" style="margin-top:8px"><tr><th class="l">Indicateur</th><th>Sens</th>${ROLES.map(r => `<th>${r}</th>`).join('')}</tr>${objRows}</table>
      <div class="actions"><button class="btn primary" data-action="save-tobj">Enregistrer</button></div></div>
    <div class="section"><h3>${icon('sessions', 17)} Axes de travail par défaut</h3><textarea id="axes" rows="6" style="width:100%;margin-top:8px">${esc(s.axes.join('\n'))}</textarea>
      <div class="actions"><button class="btn primary" data-action="save-axes">Enregistrer</button></div></div>
    <div class="section"><h3>${icon('download', 17)} Sauvegarde</h3><div class="row" style="margin-top:8px"><button class="btn" data-action="export">${icon('download', 15)} Exporter</button><button class="btn" data-action="import">${icon('upload', 15)} Restaurer</button></div></div>
    ${pinnedLinks()}
    <div class="section"><h3>${icon('info', 17)} À propos</h3><div class="muted small">Version ${esc(d.appVersion)}. L'app vérifie toute seule toutes les 30 secondes et s'installe à un moment calme.</div><div class="upd-box">${updateBox()}</div></div>`;
}

// ======================================================================== mises à jour (coach et joueur)
function updateBox() {
  const d = D(), u = d.update || {};
  const busy = state.updBusy || u.state === 'checking';
  let line, cls = '';
  if (busy) line = `<span class="spinner"></span><span>Recherche d'une nouvelle version…</span>`;
  else if (state.updMsg) { line = `${icon('alert', 15)}<span>${esc(state.updMsg)}</span>`; cls = 'ko'; }
  else if (u.state === 'ready') { line = `${icon('check', 15)}<span>La version <b>${esc(u.version)}</b> est prête. Elle s'installe au redémarrage de l'app.</span>`; cls = 'ok'; }
  else if (u.state === 'downloading') line = `<span class="spinner"></span><span>Version <b>${esc(u.version)}</b> trouvée : téléchargement${u.progress >= 0 ? ' (' + u.progress + ' %)' : ''}…</span>`;
  else if (u.state === 'error') { line = `${icon('alert', 15)}<span>Recherche impossible : ${esc(u.error)}</span>`; cls = 'ko'; }
  else if (u.state === 'uptodate') { line = `${icon('check', 15)}<span>Tu as la dernière version (${esc(d.appVersion)}). Vérifié ${esc(ago(u.checkedAt))}.</span>`; cls = 'ok'; }
  else line = `${icon('info', 15)}<span>Pas encore vérifié depuis l'ouverture de l'app.</span>`;
  const btn = u.state === 'ready'
    ? `<button class="btn primary" data-action="upd-install">${icon('sync', 15)} Redémarrer et installer</button>`
    : `<button class="btn" data-action="upd-check" ${busy || u.state === 'downloading' ? 'disabled' : ''}>${icon('sync', 15)} Rechercher une mise à jour</button>`;
  return `<div class="upd-line ${cls}">${line}</div><div class="upd-btns">${btn}</div>`;
}
function updModal() {
  return `<div class="mo-head"><h2>${icon('download', 17)} Mises à jour</h2><span class="spacer"></span><button class="icon-btn" data-action="close-modal">${icon('close', 18)}</button></div>
    <div class="muted small" style="margin:4px 0 14px">Version installée : <b>${esc(D().appVersion)}</b>. L'app vérifie toute seule toutes les 30 secondes et s'installe à un moment calme ; ici, tu vérifies tout de suite.</div>
    <div class="upd-box">${updateBox()}</div>`;
}
function renderUpd() { document.querySelectorAll('.upd-box').forEach(el => morph(el, updateBox())); }
function pollUpd() {
  clearTimeout(state.updTimer);
  const u = D().update || {};
  if (!['checking', 'downloading'].includes(u.state) || !document.querySelector('.upd-box')) return;
  state.updTimer = setTimeout(async () => { state.data = await window.api.getData(); renderUpd(); if (!$('#app').classList.contains('hidden')) renderSidebar(); pollUpd(); }, 1500);
}
async function updCheck() {
  if (state.updBusy) return;
  state.updBusy = true; state.updMsg = '';
  renderUpd();
  const r = await window.api.checkUpdate();
  state.updBusy = false;
  if (r && r.data) state.data = r.data;
  state.updMsg = r && r.ok ? '' : ((r && r.message) || 'Recherche impossible.');
  renderUpd();
  if (!$('#app').classList.contains('hidden')) renderSidebar();
  pollUpd();
}
async function updInstall() {
  const r = await window.api.installUpdate();
  if (r && r.ok) toast('Redémarrage pour installer la mise à jour…', 'ok', 4000);
  else { state.updMsg = (r && r.message) || 'Installation impossible.'; renderUpd(); }
}

// ======================================================================== EN DIRECT (coach, sur son ordinateur)
const LIVE = () => (D() && D().live) || null;
const liveGames = () => (LIVE() && LIVE().games) || [];
const liveOf = pid => liveGames().find(g => g.playerIds.includes(pid)) || null;
const gameSecs = (start, len, at) => (start ? Math.max(0, Math.round((Date.now() - start) / 1000)) : Math.max(0, Math.round(len + (Date.now() - at) / 1000)));
const fmtGame = s => Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
const clockAttrs = g => `data-gstart="${g.startTime || ''}" data-glen="${g.length}" data-gat="${g.fetchedAt}"`;
// sort du champion (Q, W, E, R) : son image avec la lettre dessus (1.6.71) ; sans données, la lettre seule
function abilityIco(champ, k) {
  const s = D().settings || {};
  const all = s.champSpells || {};
  const cid = all[champ] ? champ : ((s.champs || {})[String(champ || '').toLowerCase()] || [])[0];
  const sp = cid && all[cid] ? all[cid]['QWER'.indexOf(k)] : null;
  if (!sp || !s.ddVersion) return `<kbd class="k${k}">${k}</kbd>`;
  return `<span class="sel-ab k${k}" data-tip="${esc(k + ' · ' + sp[1])}"><img src="https://ddragon.leagueoflegends.com/cdn/${s.ddVersion}/img/spell/${esc(sp[0])}" alt="${esc(sp[1])}"><kbd>${k}</kbd></span>`;
}
function spellImg(id) {
  const s = D().settings, sp = s.spellKeys && s.spellKeys[id];
  return sp && s.ddVersion ? `<img class="lv-spell" src="https://ddragon.leagueoflegends.com/cdn/${s.ddVersion}/img/spell/${sp[0]}.png" alt="" data-tip="${esc(sp[1])}">` : '<span class="lv-spell"></span>';
}
function perkImg(id, cls) {
  const pk = D().settings.perkIcons && D().settings.perkIcons[id];
  return pk ? `<img class="${cls}" src="https://ddragon.leagueoflegends.com/cdn/img/${pk[0]}" alt="" data-tip="${esc(pk[1])}">` : '';
}
function liveChip(p) {
  const g = isCoach() && canEdit() ? liveOf(p.id) : null;
  return g ? `<span class="live-chip" data-action="go" data-page="direct" data-tip="Partie classée en cours : clique pour la voir"><span class="pulse"></span>En partie <span class="lv-tick" ${clockAttrs(g)}>${fmtGame(gameSecs(g.startTime, g.length, g.fetchedAt))}</span></span>` : '';
}
const ownerName = pid => { const p = D().players.find(y => y.id === pid); return p ? gameName(p) : '?'; };
// chaque joueur en carte (1.6.67) : le champion en fond (écran de chargement), les infos par-dessus
function liveRow(x, mirror = false, o = null) {
  const games = x.rank ? x.rank.wins + x.rank.losses : 0;
  const wr = games ? Math.round(x.rank.wins / games * 100) : null;
  const name = x.hidden ? '<span class="faint">Joueur masqué</span>' : `${esc(x.gameName)}`;
  // o (pros en direct, 1.6.72) : { tag, me, attrs } à la place de « Ton joueur »
  const tag = o ? o.tag || '' : x.smurf ? `Smurf de ${esc(ownerName(x.playerId))}` : x.playerId ? 'Ton joueur' : '';
  const me = o ? !!o.me : !!x.playerId;
  const attrs = o && o.attrs ? o.attrs : x.playerId ? `data-action="open-player" data-id="${x.playerId}" data-tip="Ouvrir son tableau de bord"` : `data-tip="${esc(x.hidden ? 'Joueur masqué' : x.gameName + '#' + x.tagLine)}"`;
  return `<div class="lv-row lvc-card ${me ? 'me' : ''} ${o && o.tag ? 'pro' : ''} ${mirror ? 'mirror' : ''}" ${attrs}>
    ${x.champion ? `<img class="lvc-img" src="${loadingUrl(x.champion, 0)}" alt="">` : '<span class="lvc-img"></span>'}
    ${tag ? `<span class="lvc-me" data-tip="${esc(tag)}">${esc(tag)}</span>` : ''}
    <div class="lvc-info">
      <div class="lvc-kit">${perkImg(x.keystone, 'lvc-key')}${perkImg(x.subStyle, 'lvc-sub')}<span class="spacer"></span>${spellImg(x.spells[0])}${spellImg(x.spells[1])}</div>
      ${x.position ? `<span class="lv-pos">${LANE[x.position] || ''}</span>` : ''}
      <b class="lvc-name">${name}</b>
      <span class="lv-cname">${x.champion ? champ(x.champion) : 'Champion inconnu'}</span>
      <span class="lvc-rank">${x.rank ? `<b>${esc(x.rank.label)}</b>` : 'Non classé'}</span>
      ${x.rank ? `<span class="lvc-wr" data-tip="${games} parties classées cette saison">${x.rank.lp} LP${wr !== null ? ` · <b class="${wr >= 50 ? 'ok' : 'red'}">${wr} %</b>` : ''}</span>` : ''}</div>
  </div>`;
}
const LANE = { TOP: 'Top', JUNGLE: 'Jungle', MIDDLE: 'Mid', BOTTOM: 'ADC', UTILITY: 'Support' };
// une partie : les deux équipes en cartes de gauche à droite (comme la Sélection), son équipe en bleu à gauche
// classée en cours : « Voir son écran » quand le joueur partage aussi cette file classée
function liveScreenBtn(g) {
  const ids = g.allies.concat(g.enemies).filter(x => x.playerId).map(x => x.playerId);
  const on = POVL().filter(p => ids.includes(p.playerId));
  if (!on.length) return '';
  return on.length > 1
    ? `<button class="btn primary" data-action="pov-open-game" data-id="${esc(on[0].playerId)}">${icon('video', 15)} Voir leurs écrans</button>`
    : `<button class="btn primary" data-action="pov-open" data-id="${esc(on[0].playerId)}">${icon('video', 15)} Voir son écran</button>`;
}
function liveCard(g) {
  const who = x => (x.smurf ? `${esc(ownerName(x.playerId))} <span class="muted">sur son smurf</span> ${esc(x.gameName)}` : esc(x.gameName));
  const allyOurs = g.allies.filter(x => x.playerId).map(who);
  const enemyOurs = g.enemies.filter(x => x.playerId).map(who);
  const title = allyOurs.join(' et ') + (enemyOurs.length ? ' <span class="muted">contre</span> ' + enemyOurs.join(' et ') : '');
  const side = t => (t === 100 ? 'bleu' : 'rouge');
  const bans = list => (list.length ? list.map(c => img(c, 'lv-ban')).join('') : '<span class="faint tiny">aucun ban</span>');
  const facing = g.allies.length === 5 && g.enemies.length === 5 && g.allies.concat(g.enemies).every(x => x.position);
  const enemySide = g.teamId === 100 ? 200 : 100;
  const allyTeam = allyOurs.length > 1 ? 'Leur équipe' : 'Son équipe';
  const started = g.startTime ? 'commencée à ' + new Date(g.startTime).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : 'écran de chargement';
  const ours = g.allies.concat(g.enemies).find(x => x.playerId && x.champion);
  return `<div class="lv-card lvc">${ours ? `<div class="lvc-bg" aria-hidden="true"><img src="${splashUrl(ours.champion, 0)}" alt=""></div>` : ''}
    <div class="lv-head">
      <span class="pulse"></span>
      <div><div class="lv-title">${title}</div><div class="muted small">Classée Solo/Duo · ${esc(g.platformId)} · ${started}</div></div>
      <span class="spacer"></span>${liveScreenBtn(g)}
      <div class="lv-clock" ${clockAttrs(g)}>${fmtGame(gameSecs(g.startTime, g.length, g.fetchedAt))}</div>
    </div>
    <div class="lvc-top"><span class="lv-bans" data-tip="Champions bannis par son équipe">${bans(g.bans.allies)}</span>
      <div><div class="lvc-sides"><span class="b ${side(g.teamId)}">${allyTeam} · côté ${side(g.teamId)}</span><span class="r ${side(enemySide)}">Adversaires · côté ${side(enemySide)}</span></div><div class="lvc-bar ${side(g.teamId)}"></div></div>
      <span class="lv-bans" data-tip="Champions bannis par les adversaires">${bans(g.bans.enemies)}</span></div>
    <div class="lvc-teams"><div class="lvc-team lvc-blue">${g.allies.map(x => liveRow(x)).join('')}</div><div class="lvc-vs">VS</div><div class="lvc-team lvc-red">${g.enemies.map(x => liveRow(x, true)).join('')}</div></div>
    <div class="faint tiny lv-foot">${facing ? 'Postes devinés d\'après les champions et les sorts (Riot ne les donne pas pendant la partie). ' : ''}À la fin de la partie, le résultat (victoire ou défaite, K/D/A) s'affiche en pop-up dès que Riot le publie, en général quelques minutes après.</div>
  </div>`;
}
// ======================================================================== écran du joueur en direct (1.6.77)
const POVL = () => D().povLive || [];
// files classées partagées (1.6.83 : Flex et 5v5 classée en plus de la SoloQ), chacune avec l'accord du joueur
const POV_Q = { soloq: 'SoloQ', flex: 'Flex', '5v5': '5v5 classée' };
const povRk = q => !!POV_Q[q];
const povQ = q => POV_Q[q] || 'perso';
const povMode = x => (povRk(x.queue) ? POV_Q[x.queue] : 'Perso' + (x.size && x.size !== '0v0' ? ' · ' + esc(x.size) : ''));
function povSection() {
  const list = POVL();
  if (!list.length) return '';
  const mins = x => (x.since ? Math.max(0, Math.floor((Date.now() - x.since) / 60e3)) + ' min' : 'en cours');
  const card = x => `<div class="pov-card ${x.watching ? 'on' : ''}">${x.champ ? splashImg(x.champ, 0, 'pov-bg') : ''}
      <div class="pov-top"><span class="pov-live"><i></i>EN PARTIE</span>${x.wm === 0 ? `<span class="pov-fs" data-tip="Son jeu est en « Plein écran » : image noire probable. Demande-lui « Sans bordure » (Échap › Vidéo › Mode fenêtre).">${icon('alert', 12)} Plein écran</span>` : ''}<span class="pov-mode ${povRk(x.queue) ? 'soloq' : ''}">${povMode(x)}</span></div>
      <div class="pov-who">${x.champ ? img(x.champ, 'pov-face') : `<span class="pov-face">${icon('players', 18)}</span>`}<div><b>${esc(x.name)}</b><span>${x.champ ? champ(x.champ) + ' · ' : ''}${esc(x.role || '')}${x.role ? ' · ' : ''}${mins(x)}</span></div></div>
      <button class="btn ${x.watching ? '' : 'primary'} pov-go" data-action="pov-open" data-id="${esc(x.playerId)}">${icon('video', 15)} ${x.watching ? 'Tu regardes · ramener la fenêtre' : 'Voir son écran'}</button></div>`;
  // regroupés par partie : même identifiant de partie côté client LoL
  const games = [];
  for (const x of list) { let g = games.find(y => y.id === x.gameId); if (!g) games.push(g = { id: x.gameId, players: [] }); g.players.push(x); }
  const solo = games.filter(g => g.players.length === 1).map(g => g.players[0]);
  const multi = games.filter(g => g.players.length > 1);
  const rk = list.filter(x => povRk(x.queue)), qs = [...new Set(rk.map(x => x.queue))];
  const qTxt = qs.length === 1 ? POV_Q[qs[0]] : 'classée';
  return `<section class="pov-sec"><h2>${icon('video', 17)} Écrans en direct <span class="pov-cnt"><i></i>${list.length} en partie${rk.length && rk.length < list.length ? ` (${rk.length} en ${qTxt})` : rk.length ? ' ' + qTxt : ' perso'}</span></h2>
    ${multi.map(g => `<div class="pov-game"><div class="pov-ghead"><b>${icon('players', 15)} Même partie · ${g.players.length} de tes joueurs</b><span class="muted small">${povMode(g.players[0])} · depuis ${mins(g.players[0])}</span><span class="spacer"></span>
      <button class="btn primary" data-action="pov-open-game" data-id="${esc(g.players[0].playerId)}">${icon('dashboard', 15)} Tout voir (mosaïque)</button></div>
      <div class="pov-cards">${g.players.map(card).join('')}</div></div>`).join('')}
    ${solo.length ? `<div class="pov-cards">${solo.map(card).join('')}</div>` : ''}
    <div class="pov-note">${icon('info', 14)} Seuls les joueurs qui l'ont accepté apparaissent ici : en partie personnalisée, et en classée (SoloQ, Flex, 5v5 classée) pour ceux qui l'ont aussi activé, file par file (jamais en normale). Les joueurs d'une même partie s'ouvrent ensemble. Ils doivent jouer en « Sans bordure » ou en fenêtré : en « Plein écran », l'image est noire.</div></section>`;
}
// directs enregistrés (multi-VOD) : sur cet ordinateur, jamais sur le serveur
const humanSize = n => (n >= 1e9 ? (n / 1e9).toFixed(1).replace('.', ',') + ' Go' : Math.max(1, Math.round(n / 1e6)) + ' Mo');
const durTxt = s => (s >= 3600 ? Math.floor(s / 3600) + ' h ' + String(Math.floor((s % 3600) / 60)).padStart(2, '0') : Math.max(1, Math.round(s / 60)) + ' min');
function vodFaces(v) { return `<div class="vod-faces">${v.players.slice(0, 5).map(p => (p.champ ? img(p.champ, 'vod-face') : `<span class="vod-face">${icon('players', 14)}</span>`)).join('')}</div>`; }
function vodSection() {
  const vods = (D().povVods || []).filter(v => !v.received);
  if (!vods.length) return '';
  const X = D().xfers || [];
  const st = { attente: 'en attente', en_cours: 'envoi', pause: 'en pause', fini: 'reçu', refuse: 'refusé', annule: 'annulé' };
  return `<section class="pov-sec"><h2>${icon('folder', 17)} Directs enregistrés <span class="muted small" style="font-weight:500">sur cet ordinateur · ${esc(D().vodWhere || 'Vidéos › Coaching LoL › Directs')}</span></h2>
    <div class="vod-list">${vods.slice(0, 8).map(v => {
      const xs = X.filter(x => x.vodId === v.id && x.status !== 'annule');
      return `<div class="vod-row">${vodFaces(v)}<div class="vod-main"><b>Partie ${povQ(v.queue)} du ${dateTimeFr(v.date)}</b>
        <span class="muted small">${esc(v.players.map(p => p.name).join(', '))} · ${durTxt(v.duration)} · ${humanSize(v.bytes)}${v.notes ? ` · ${v.notes} note${v.notes > 1 ? 's' : ''}` : ''}</span>
        ${xs.length ? `<span class="vod-xfs">${xs.map(x => `<span class="chip ${x.status === 'fini' ? 'accent' : ''}">${esc(x.name)} · ${x.status === 'en_cours' ? Math.round(x.progress * 100) + ' %' : st[x.status]}${['attente', 'en_cours', 'pause'].includes(x.status) ? ` <button class="vod-x" data-action="vod-cancel" data-id="${x.id}" data-tip="Annuler l'envoi">×</button>` : ''}</span>`).join('')}</span>` : ''}</div>
        <button class="btn primary" data-action="vod-open" data-id="${esc(v.id)}">${icon('play', 14)} Revoir</button>
        <button class="btn" data-action="vod-send" data-id="${esc(v.id)}" data-tip="D'ordinateur à ordinateur : rien ne passe par le serveur">${icon('send', 14)} Envoyer</button>
        <button class="icon-btn" data-action="vod-folder" data-id="${esc(v.id)}" data-tip="Ouvrir le dossier">${icon('folder', 16)}</button>
        <button class="icon-btn" data-action="vod-delete" data-id="${esc(v.id)}" data-tip="Supprimer de cet ordinateur">${icon('trash', 16)}</button></div>`;
    }).join('')}</div></section>`;
}
function openVodSend(id) {
  const v = (D().povVods || []).find(x => x.id === id);
  if (!v) return;
  const known = v.players.filter(p => (D().players || []).some(q => q.id === p.playerId));
  openModal(`<div class="mo-head"><h2>${icon('send', 17)} Envoyer la partie</h2><span class="spacer"></span><button class="icon-btn" data-action="close-modal">${icon('close', 18)}</button></div>
    <div class="vod-send"><p class="muted small">La vidéo part directement de ton ordinateur à celui du joueur, sans passer par le serveur. Il la reçoit quand il clique sur « Recevoir » ; vos deux apps doivent être ouvertes pendant l'envoi (reprise automatique si ça coupe).</p>
    ${known.map(p => `<label class="vod-pick"><input type="checkbox" class="vod-p" value="${esc(p.playerId)}" checked>${p.champ ? img(p.champ, 'vod-face') : ''}<b>${esc(p.name)}</b><span class="muted small">son écran et tes notes</span></label>`).join('') || '<div class="empty">Aucun de tes joueurs dans cette partie.</div>'}
    <label class="vod-pick"><input type="checkbox" id="vod-all"><span>Envoyer aussi <b>les écrans des autres joueurs</b> de la partie (multi-VOD, ${humanSize(v.bytes)})</span></label>
    <div class="row" style="justify-content:flex-end;margin-top:12px"><button class="btn" data-action="close-modal">Annuler</button><button class="btn primary" data-action="vod-send-go" data-id="${esc(v.id)}">${icon('send', 15)} Envoyer</button></div></div>`);
}
// chez le joueur : vidéos proposées et reçues
function vodCard() {
  const offers = D().xfers || [], got = (D().vods || []).filter(v => v.received);
  if (!offers.length && !got.length) return '';
  return `<section class="pov-set vod-card"><span class="th-bg" style="--c:#c3ec7f" aria-hidden="true"><i></i>${icon('play', 160)}</span>
    <div class="pov-row"><span class="tr-ico" style="--c:#c3ec7f">${icon('play', 18)}</span><div><b>Vidéos de ton coach</b><span>Tes parties enregistrées par ton coach, avec ses notes</span></div></div>
    ${offers.map(x => `<div class="vod-row">${icon('video', 18)}<div class="vod-main"><b>${esc(x.title)}</b><span class="muted small">${x.all ? 'tous les écrans de la partie' : 'ton écran'}${x.notes ? ` · ${x.notes} note${x.notes > 1 ? 's' : ''} du coach` : ''} · ${humanSize(x.bytes)}</span>
      ${x.status === 'attente' ? '' : `<div class="vod-bar"><i style="width:${Math.round(x.progress * 100)}%"></i></div><span class="muted tiny">${x.err ? esc(x.err) : x.waiting ? 'En attente de l\'app de ton coach : elle doit être ouverte.' : 'Réception… ' + Math.round(x.progress * 100) + ' %'} · garde l'app ouverte</span>`}</div>
      ${x.status === 'attente' ? `<button class="btn primary" data-action="vod-accept" data-id="${x.id}">${icon('download', 14)} Recevoir</button><button class="btn ghost" data-action="vod-refuse" data-id="${x.id}">Refuser</button>` : ''}</div>`).join('')}
    ${got.map(v => `<div class="vod-row">${vodFaces(v)}<div class="vod-main"><b>Partie ${povQ(v.queue)} du ${dateTimeFr(v.date)}</b><span class="muted small">${durTxt(v.duration)} · ${humanSize(v.bytes)}${v.notes ? ` · ${v.notes} note${v.notes > 1 ? 's' : ''} du coach` : ''}</span></div>
      <button class="btn primary" data-action="vod-open" data-id="${esc(v.id)}">${icon('play', 14)} Revoir</button><button class="icon-btn" data-action="vod-folder" data-id="${esc(v.id)}" data-tip="Ouvrir le dossier">${icon('folder', 16)}</button><button class="icon-btn" data-action="vod-delete" data-id="${esc(v.id)}" data-tip="Supprimer de cet ordinateur">${icon('trash', 16)}</button></div>`).join('')}
  </section>`;
}
// bandeau du joueur : son coach regarde
function povBanner() {
  const v = D().pov;
  if (!v || !v.watched) return '';
  return `<div class="pov-banner"><span class="pov-dot"></span><span><b>Ton coach regarde ton écran</b> · ${povRk(v.queue) ? POV_Q[v.queue] : 'partie personnalisée'}</span><span class="spacer"></span><button class="btn" data-action="pov-stop">Couper</button></div>`;
}
// mode d'affichage du jeu : « Sans bordure » (ou fenêtré) pour que l'image passe (1.6.82)
function povWmLine(v) {
  const how = 'Échap › Vidéo › Mode fenêtre › Sans bordure';
  if (v.wm === 2) return `<div class="pov-ok">${icon('check', 15)} Jeu en « Sans bordure » : ton coach voit bien ton écran.</div>`;
  if (v.wm === 1) return `<div class="pov-ok">${icon('check', 15)} Jeu en fenêtré : ça marche (« Sans bordure » est plus confortable).</div>`;
  if (v.wm === 0) return `<div class="pov-warn pov-wm">${icon('alert', 15)}<span><b>Ton jeu est en « Plein écran » : ton coach verra un écran noir${v.win ? ' et ta souris peut disparaître' : ''}.</b> Joue en « Sans bordure » (${how}).</span><button class="btn primary" data-action="pov-borderless">Passer en Sans bordure</button></div>`;
  return `<div class="pov-note">${icon('info', 14)} Joue en « Sans bordure » ou en fenêtré (${how}) : en « Plein écran », ton coach voit un écran noir.</div>`;
}
// classées : un accord à part par file, désactivé par défaut (SoloQ 1.6.79 ; Flex et 5v5 classée 1.6.83)
const POV_QOPT = [['soloq', 'SoloQ', 'Classée Solo/Duo'], ['flex', 'Flex', 'Classée Flex'], ['5v5', '5v5 classée', 'Équipe complète de 5 (Ranked 5s), le week-end']];
function povRankedOpt(v) {
  const rq = v.rq || { soloq: !!v.ranked };
  return `<div class="pov-sub"><div class="pov-row"><span class="tr-ico" style="--c:#69c3d8">${icon('trophy', 16)}</span><div><b>Aussi en classée</b><span>Désactivé par défaut, file par file · jamais en normale</span></div></div>
    <div class="pov-qs">${POV_QOPT.map(([q, n, d]) => `<div class="pov-q"><div><b>${n}</b><span>${d}</span></div>
      <button class="pov-tg ${rq[q] ? 'on' : ''}" data-action="pov-ranked" data-q="${q}" data-v="${rq[q] ? '0' : '1'}" role="switch" aria-checked="${!!rq[q]}" aria-label="Mon coach peut aussi voir mon écran en ${n}"></button></div>`).join('')}</div>
    <div class="pov-note">${icon('info', 14)} Ton coach peut alors suivre ces parties en direct, les enregistrer et y prendre des notes, comme pour tes persos. En Flex et en 5v5 classée, s'il suit plusieurs joueurs de la même partie, il les voit ensemble.</div></div>`;
}
// files classées acceptées, en toutes lettres (« la SoloQ et la Flex »)
const povRkList = v => { const rq = v.rq || { soloq: !!v.ranked }; const n = POV_QOPT.filter(([q]) => rq[q]).map(([, x]) => x); return n.length > 1 ? n.slice(0, -1).join(', ') + ' et ' + n[n.length - 1] : n[0] || ''; };
// un seul bouton pour tout accepter (1.6.84) : persos, les 3 files classées et le son ; les réglages un par un restent dessous
function povAllRow(v) {
  const rq = v.rq || {};
  const all = v.share && rq.soloq && rq.flex && rq['5v5'] && v.audio && v.mic;
  return all
    ? `<div class="pov-all on"><span class="pov-all-ico">${icon('check', 16)}</span><div><b>Tout est activé</b><span>Persos, SoloQ, Flex, 5v5 classée, son de l'ordinateur et ta voix</span></div><button class="btn" data-action="pov-all" data-v="0">Tout couper</button></div>`
    : `<div class="pov-all"><span class="pov-all-ico">${icon('video', 16)}</span><div><b>Tout activer en un clic</b><span>Persos, SoloQ, Flex, 5v5 classée, son de l'ordinateur et ta voix · <b>Discord et ton micro compris</b></span></div><button class="btn primary" data-action="pov-all" data-v="1">Tout activer</button></div>`;
}
function povAudioOpt(v) {
  return `<div class="pov-sub"><div class="pov-row"><span class="tr-ico" style="--c:#c3ec7f">${icon('waves', 16)}</span><div><b>Partager aussi le son du jeu</b><span>Désactivé par défaut</span></div>
    <button class="pov-tg ${v.audio ? 'on' : ''}" data-action="pov-audio" data-v="${v.audio ? '0' : '1'}" role="switch" aria-checked="${v.audio}" aria-label="Partager aussi le son du jeu"></button></div>
    <div class="pov-warn">${icon('alert', 15)} Tout le son de ton ordinateur part avec l'image, <b>Discord compris</b> : ton coach entend ton vocal.</div>
    ${v.audioOk ? '' : `<div class="pov-note">${v.mac ? 'Ton Mac a besoin de macOS 13 ou plus pour envoyer le son : l\'image partira sans le son.' : 'Sur cet ordinateur, l\'image part sans le son.'}</div>`}
    <div class="pov-row pov-mic"><span class="tr-ico" style="--c:#f0a35e">${icon('mic', 16)}</span><div><b>Partager aussi ta voix (ton micro)</b><span>Le son de l'ordinateur ne contient pas ta voix : sans ça, ton coach entend tes mates sur Discord mais pas toi</span></div>
    <button class="pov-tg ${v.mic ? 'on' : ''}" data-action="pov-mic" data-v="${v.mic ? '0' : '1'}" role="switch" aria-checked="${!!v.mic}" aria-label="Partager aussi ma voix"></button></div>
    <div class="pov-warn">${icon('alert', 15)} Ton coach t'entend <b>même si tu es muet sur Discord</b>. Coupe ici si tu ne veux plus.</div></div>`;
}
// carte du joueur (page Séances) : son accord, l'autorisation de macOS
function povCard() {
  const v = D().pov;
  if (!v) return '';
  const perm = v.mac ? (v.perm === 'granted'
    ? `<div class="pov-ok">${icon('check', 15)} macOS autorise Coaching LoL à filmer l'écran</div>`
    : `<div class="pov-warn">${icon('alert', 15)} macOS n'autorise pas encore Coaching LoL à filmer l'écran.<button class="btn" data-action="pov-perm">Ouvrir les réglages</button></div><div class="pov-note">Réglages Système › Confidentialité et sécurité › Enregistrement de l'écran › coche Coaching LoL, puis relance l'app.</div>`) : '';
  return `<section class="pov-set ${v.share ? 'on' : ''}"><span class="th-bg" style="--c:#69c3d8" aria-hidden="true"><i></i>${icon('video', 160)}</span>
    <div class="pov-row"><span class="tr-ico" style="--c:#69c3d8">${icon('video', 18)}</span><div><b>Ton écran en direct pour ton coach</b><span>Pour que ton coach suive tes parties perso${v.ranked ? ' et ' + povRkList(v) : ''} en direct</span></div>
      <button class="pov-tg ${v.share ? 'on' : ''}" data-action="pov-share" data-v="${v.share ? '0' : '1'}" role="switch" aria-checked="${v.share}" aria-label="Mon coach peut voir mon écran en partie personnalisée"></button></div>
    ${povAllRow(v)}
    <p>Pendant tes parties personnalisées${v.ranked ? ' et en ' + povRkList(v) : ''}, ton coach peut ouvrir ton écran depuis son app, comme un stream : ${v.win ? 'l\'écran où tu joues (sur PC, tout l\'écran : ce que tu ouvres par-dessus le jeu, il le voit aussi)' : 'la fenêtre du jeu seulement'}, en direct de ton ordinateur au sien. ${v.ranked ? 'Jamais en normale, ni dans les files classées que tu n\'as pas cochées.' : 'Jamais en classée ni en normale, sauf dans les files que tu coches dans « Aussi en classée ».'} Tu vois quand il regarde, et tu peux couper à tout moment.</p>
    ${v.share ? povWmLine(v) : ''}
    ${v.share ? (v.live ? (v.stopped ? `<div class="pov-warn">${icon('alert', 15)} Partage coupé pour cette partie.<button class="btn" data-action="pov-resume">Remettre le partage</button></div>` : `<div class="pov-ok">${icon('radio', 15)} ${povRk(v.queue) ? 'En ' + POV_Q[v.queue] : 'En partie personnalisée'} : ton coach te voit dans « En direct »</div>`) : '') + (v.err && v.err !== 'noperm' && !v.live ? `<div class="pov-warn">${icon('alert', 15)} Le serveur ne répond pas encore pour le partage (${esc(v.err)}). Nouvel essai chaque minute.</div>` : '') + perm + povRankedOpt(v) + povAudioOpt(v) : ''}
  </section>`;
}
function pageDirect() {
  const L = LIVE();
  const head = '<h1>En direct</h1><div class="sub">Les parties classées Solo/Duo en cours de tes joueurs, avec leurs adversaires. Vérification automatique chaque minute.</div>' + povSection() + vodSection();
  if (!L || !L.enabled) return head + `<div class="empty">Ajoute ta clé API Riot dans Paramètres › Général pour voir les parties en direct.</div>`;
  const games = L.games || [];
  const status = `<div class="lv-status"><span class="dot ${L.error ? 'err' : 'on'}"></span><span>${L.error ? 'Dernière vérification impossible : ' + esc(L.error) : L.checkedAt ? 'Vérifié ' + esc(ago(L.checkedAt)) : 'Première vérification en cours…'}</span><span class="spacer"></span><button class="btn" data-action="live-refresh">${icon('sync', 15)} Vérifier maintenant</button></div>`;
  const playing = new Set(games.flatMap(g => g.playerIds));
  const idle = D().players.filter(p => !playing.has(p.id));
  const idleList = idle.length && games.length ? `<h2>${icon('players', 17)} Pas en partie classée</h2><div class="lv-idle">${idle.map(p => `<span class="chip" data-action="open-player" data-id="${p.id}">${esc(gameName(p))}</span>`).join('')}</div>` : '';
  return head + status + (games.length ? games.map(liveCard).join('')
    : `<div class="empty lv-empty">${icon('radio', 26)}<b>Aucun de tes joueurs n'est en partie classée Solo/Duo.</b><span>Dès que l'un d'eux lance une partie, elle s'affiche ici avec ses adversaires (et tu reçois une notification).</span></div>`) + idleList;
}

// ---------------------------------------------------------------- Sélection des champions (1.6.65)
// Client LoL ouvert : pendant la sélection, l'app lit les picks et les bans (src/champselect.js) et propose 6 picks
// classés du meilleur au moins bon (moteur de Draft Lab, renderer/draft.js), puis les builds et les runes Diamant+.
const BUILD_STYLES = { crit: 'Crit', onhit: 'On-hit', leta: 'Létalité', ap: 'AP', bruiser: 'Bruiser', ad: 'AD', tank: 'Tank', enchant: 'Enchanteur', autre: 'Autre' };
const SHARDS = { 5005: 'Vitesse d’attaque', 5008: 'Force adaptative', 5007: 'Accélération de compétence', 5011: 'PV', 5001: 'PV croissants', 5013: 'Ténacité', 5010: 'Vitesse de déplacement', 5002: 'Armure', 5003: 'Résistance magique' };
const PHASES = { None: 'Client ouvert', Lobby: 'Dans un salon', Matchmaking: 'Recherche de partie', ReadyCheck: 'Partie trouvée', GameStart: 'Chargement de la partie', InProgress: 'Partie en cours', WaitingForStats: 'Fin de partie', PreEndOfGame: 'Fin de partie', EndOfGame: 'Fin de partie', Reconnect: 'Reconnexion' };
const loadingUrl = (c, n) => 'https://ddragon.leagueoflegends.com/cdn/img/champion/loading/' + champIdOf(c) + '_' + (n || 0) + '.jpg';
const pct1 = v => (v === null || v === undefined || Number.isNaN(v) ? '—' : (Math.round(v * 10) / 10).toFixed(1).replace('.', ',') + '\u00a0%');
const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(1).replace('.', ',');
const nbFr = n => Number(n || 0).toLocaleString('fr-FR');
const inChampSelect = () => { const c = D() && D().champSelect; return !!(c && c.cs); };
// le joueur de l'app connecté au client (compte du client), sinon le joueur de la session
function draftPlayer(st) {
  const rid = st && st.riotId ? riotKey(st.riotId) : '';
  return (rid && (D().players || []).find(p => riotKey(p.riotId) === rid)) || (isCoach() ? null : player());
}
// ses champions à ce poste : parties et victoires dans l'app
function draftPool(p, lane) {
  const pool = {};
  if (!p) return pool;
  const role = Draft.LANE_FR[lane];
  for (const g of D().games) {
    if (g.playerId !== p.id || g.custom || (role && g.role !== role)) continue;
    const id = champIdOf(g.champion);
    const t = pool[id] || (pool[id] = { g: 0, w: 0 });
    t.g++; if (g.win) t.w++;
  }
  return pool;
}
function itemIco(id, cls = 'sel-item', extra = '') {
  const s = D().settings, it = s.items && s.items[id];
  return s.ddVersion ? `<img class="${cls}" src="https://ddragon.leagueoflegends.com/cdn/${s.ddVersion}/img/item/${id}.png" alt="" data-tip="${esc((it ? it[0] : '') + extra)}">` : '';
}
function spellIco(id) {
  const s = D().settings, sp = s.spellKeys && s.spellKeys[id];
  return sp && s.ddVersion ? `<img class="sel-spell" src="https://ddragon.leagueoflegends.com/cdn/${s.ddVersion}/img/spell/${sp[0]}.png" alt="" data-tip="${esc(sp[1])}">` : '';
}
// couleurs (1.6.66) : styles de build et arbres de runes
const STYLE_COLORS = { crit: '#f0a35e', onhit: '#b7a3f0', leta: '#ef6b6b', ap: '#6fb6ff', bruiser: '#e8c15a', ad: '#ff8a5c', tank: '#7fd18b', enchant: '#5fd6c6', autre: '#9aa3ab' };
const TREE_COLORS = { 8000: '#d8b56a', 8100: '#e0525a', 8200: '#9f9bff', 8300: '#4cc3d4', 8400: '#9fd67f' };
const TEAM_COLORS = ['#69c3d8', '#c3ec7f', '#f0a35e', '#b7a3f0', '#ef8d91', '#e8c15a', '#5fd6c6'];
const teamColor = t => TEAM_COLORS[[...String(t || '')].reduce((h, ch) => h + ch.charCodeAt(0), 0) % TEAM_COLORS.length];
const agoFr = t => { const m = Math.max(1, Math.round((Date.now() - t) / 60e3)); return m < 60 ? 'il y a ' + m + ' min' : m < 1440 ? 'il y a ' + Math.round(m / 60) + ' h' : m < 2880 ? 'hier' : 'il y a ' + Math.round(m / 1440) + ' j'; };
const REG_FR = { kr: 'KR', euw: 'EUW', na: 'NA' };
// page de runes : les arbres complets, runes jouées en clair, aux couleurs de leur arbre
function runePage(pg) {
  const T = D().settings.runeTrees || {}, P = D().settings.perkIcons || {};
  if (!pg || !T[pg.p]) return '';
  const rows = (ids, picked, start) => (ids || []).slice(start).map((r, i) => `<div class="sel-rrow${!start && !i ? ' key' : ''}">${r.map(k => perkImg(k, 'sel-rune' + (picked.includes(k) ? ' on' : ''))).join('')}</div>`).join('');
  const tree = (id, body, sec) => `<div class="sel-tree${sec ? ' sec' : ''}" style="--c:${TREE_COLORS[id] || '#c3ec7f'}"><div class="sel-tname">${perkImg(id, 'sel-treeico')}<span>${esc((P[id] || [])[1] || '')}</span></div>${body}</div>`;
  return `<div class="sel-runes">
    ${tree(pg.p, rows(T[pg.p], [pg.k].concat(pg.pr || []), 0) + (pg.kp ? `<div class="faint tiny">Clé de voûte prise dans ${pct1(pg.kp)} des parties de ce build</div>` : ''))}
    ${tree(pg.s, rows(T[pg.s], pg.sr || [], 1) + `<div class="sel-shards">${(pg.sh || []).filter(Boolean).map(id => `<span>${esc(SHARDS[id] || 'Fragment')}</span>`).join('')}</div>`, true)}
  </div>`;
}
// parties des pros (et des meilleurs Challenger) sur ce champion, à ce poste d'abord
// emblèmes des rangs du haut (1.6.72) : Challenger, Grand Maître, Maître (images de Riot, dans l'app)
const APEX = { C: { n: 'Challenger', f: 'challenger' }, G: { n: 'Grand Maître', f: 'grandmaster' }, M: { n: 'Maître', f: 'master' } };
const APEX_OF = { CHALLENGER: 'C', GRANDMASTER: 'G', MASTER: 'M' };
function rankEmblem(t, cls = '') { const a = APEX[t]; return a ? `<span class="rk-emb ${cls}" data-tip="${esc(a.n)}"><img src="img/rang-${a.f}.png" alt="${esc(a.n)}"></span>` : ''; }
function proGames(id, lane) {
  const all = ((D().settings.pros || {}).games || {})[id] || [];
  const here = all.filter(g => !g.ro || g.ro === Draft.ROLE_KEY[lane]);
  return here.length ? here : all;
}
// panneau des builds (présentation de DPM) : à gauche les builds Diamant+ et ceux des pros, au centre les runes,
// à droite les sorts, les objets (ordre d'achat pour un pro) et les compétences ; mine : mes objets pendant la partie
function buildsPanel(id, lane, mine) {
  const s = D().settings, b = id && ((s.builds || {})[Draft.ROLE_KEY[lane]] || {})[id];
  const pros = id ? proGames(id, lane) : [];
  const own = new Set(mine || []);
  const head = `<div class="sel-bh">${img(id, 'sel-bico')}<div><h2>Builds et runes ${id ? 'de ' + champ(id) : ''}</h2><span class="muted small">${Draft.LANE_FR[lane]} · Diamant+ · 30 derniers jours${b ? ' · ' + nbFr(b.g) + ' parties' : ''}</span></div></div>`;
  if (!id || ((!b || !b.st || !b.st.length) && !pros.length)) {
    return `<section class="sel-sec sel-builds">${head}<p class="muted">${id ? 'Pas encore assez de parties Diamant+ de ce champion à ce poste : l’app du coach compte les builds au fil des parties lues (il en faut 30).' : 'Choisis un champion pour voir ses builds.'}</p></section>`;
  }
  const styles = b && b.st ? b.st : [];
  // style choisi : celui cliqué ; pendant la partie, celui qui ressemble le plus à mes objets
  let i = Math.min(state.draftStyle || 0, Math.max(0, styles.length - 1));
  if (state.draftStyle == null && own.size && styles.length) {
    const sc = styles.map(y => y.it.filter(([it]) => own.has(it)).length);
    i = sc.indexOf(Math.max(...sc));
  }
  const pro = state.draftPro ? pros.find(g => g.m + '|' + g.rid === state.draftPro) : null;
  const x = pro ? null : styles[i] || null;
  const wr = (w, g) => `<b class="sel-wr ${w / g >= 0.5 ? 'ok' : 'red'}">${pct1((100 * w) / g)}</b>`;
  const has = it => (own.has(it) ? ' has' : '');
  const left = `<div class="sel-bl">
      ${styles.length ? `<h3>Builds <span class="faint">Diamant+</span></h3>${styles.map((y, j) => `<button class="sel-style${!pro && j === i ? ' on' : ''}" style="--c:${STYLE_COLORS[y.k] || '#9aa3ab'}" data-action="draft-style" data-v="${j}">
        <span class="sel-stxt"><b>${esc(BUILD_STYLES[y.k] || y.k)}</b><span>${nbFr(y.g)} parties</span></span>
        <span class="sel-sitems">${y.it.slice(0, 3).map(([it]) => itemIco(it, 'sel-mini')).join('')}</span>${wr(y.w, y.g)}</button>`).join('')}` : ''}
      <h3>Builds des pros <span class="faint">${(s.pros && s.pros.pros) ? s.pros.pros + ' pros suivis' : 'parties classées'}</span></h3>
      ${pros.length ? pros.map(g => {
        const key = g.m + '|' + g.rid;
        return `<button class="sel-pro${state.draftPro === key ? ' on' : ''} ${g.w ? 'win' : 'loss'}" data-action="draft-pro" data-id="${esc(key)}" data-tip="${esc((g.rid || '') + ' · ' + (g.w ? 'victoire' : 'défaite') + ' · ' + g.dur + ' min' + (g.vs ? ' contre ' + champLabel(g.vs) : ''))}">
          ${g.pro ? teamBadge(g.team, 'sel-pav') : rankEmblem(g.tier || 'C', 'sel-pav')}
          <span class="sel-ptxt"><b>${esc(g.who)}${g.pro && APEX[g.tier] ? rankEmblem(g.tier, 'sel-prk') : ''}</b><span>${agoFr(g.at)} · ${REG_FR[g.r] || ''}${g.pro ? (g.lg ? ' · ' + esc(g.lg) : '') : ' · ' + APEX[g.tier || 'C'].n}</span></span>
          <span class="sel-pkda">${g.k}/${g.d}/${g.a}</span>
          <span class="sel-sitems">${g.pg ? perkImg(g.pg.k, 'sel-mini round') : ''}${(g.o && g.o.length ? g.o : g.it).filter(it => (s.itemCats || {})[it] !== 'boots').slice(0, 3).map(it => itemIco(it, 'sel-mini')).join('')}</span></button>`;
      }).join('') : `<p class="muted small">Pas encore de partie de pro ou de Challenger sur ${esc(champLabel(id))} : l’app du coach relit leurs parties classées toutes les 3 h.</p>`}
    </div>`;
  const pg = pro ? pro.pg : x ? x.pg : null;
  const center = `<div class="sel-bc"><h3>Runes ${pro ? `<span class="faint">de ${esc(pro.who)}</span>` : ''}</h3>${runePage(pg) || '<p class="muted small">Page de runes indisponible.</p>'}</div>`;
  const sp = pro ? pro.sp : b && b.su ? b.su[0] : null;
  const arrow = '<i class="sel-arrow">›</i>';
  const right = pro ? `<div class="sel-br">
      <h3>Sorts d’invocateur</h3><div class="sel-row">${(sp || []).map(spellIco).join('')}</div>
      ${pro.s0 && pro.s0.length ? `<h3>Départ</h3><div class="sel-row">${pro.s0.map(it => itemIco(it, 'sel-item' + has(it))).join('')}</div>` : ''}
      ${pro.o && pro.o.length ? `<h3>Ordre des objets</h3><div class="sel-row">${pro.o.map(it => itemIco(it, 'sel-item' + has(it))).join(arrow)}</div>` : ''}
      <h3>Objets en fin de partie</h3><div class="sel-row">${pro.it.map(it => itemIco(it, 'sel-item' + has(it))).join('')}</div>
      ${pro.sk ? `<h3>Ordre des compétences</h3><div class="sel-row sel-keys">${[...pro.sk].map(k => abilityIco(id, k)).join(arrow)}</div>` : ''}
      <p class="faint tiny">${esc(pro.rid || '')} · ${pro.w ? 'Victoire' : 'Défaite'} en ${pro.dur} min${pro.vs ? ' contre ' + esc(champLabel(pro.vs)) : ''} · ${pro.cs} CS</p></div>`
    : `<div class="sel-br">
      <h3>Sorts d’invocateur</h3><div class="sel-row">${(sp || []).map(spellIco).join('')}${b && b.su ? `<span class="muted small">${pct1(b.su[1])}</span>` : ''}</div>
      ${x ? `<h3>Objets les plus finis</h3><div class="sel-items">${x.it.map(([it, pc]) => `<div class="sel-it">${itemIco(it, 'sel-item' + has(it))}<span>${Math.round(pc)}&nbsp;%</span></div>`).join('')}</div>
      ${x.bo ? `<h3>Bottes</h3><div class="sel-items"><div class="sel-it">${itemIco(x.bo[0], 'sel-item' + has(x.bo[0]))}<span>${Math.round(x.bo[1])}&nbsp;%</span></div></div>` : ''}
      <p class="faint tiny">Part des parties de ce build où l’objet est fini à la fin de la partie.${own.size ? ' Objets cerclés : tu les as.' : ''}</p>` : ''}</div>`;
  return `<section class="sel-sec sel-builds">${head}<div class="sel-bgrid">${left}${center}${right}</div></section>`;
}
const TIER_RANK = { 'S+': 0, S: 1, A: 2, B: 3, C: 4, D: 5, '': 6 };
// hors sélection (1.6.67) : présentation de l'accueil. Bannière du champion choisi (le plus joué par défaut) avec ses
// chiffres Diamant+, état du client, ton pool et la méta du poste (un clic montre les builds), puis ses builds et runes.
function draftWaiting(st, p) {
  const s = D().settings;
  const m = Draft.model(s);
  const B = s.builds || {};
  const lane0 = state.draftLane || (p && Draft.FR_LANE[p.role]) || 'A';
  const main = p && mainChamp(p) ? champIdOf(mainChamp(p)) : null;
  const sel = state.draftSel || main || null;
  // poste du champion choisi : le poste choisi s'il y est joué, sinon celui où il est le plus joué
  const laneOf = id => {
    if (!id || (B[Draft.ROLE_KEY[lane0]] || {})[id] || Draft.stat(m, id, lane0)) return lane0;
    const best = Draft.LANES.map(L => [L, (Draft.stat(m, id, L) || {}).g || 0]).sort((x, y) => y[1] - x[1])[0];
    return best[1] ? best[0] : lane0;
  };
  const lane = laneOf(sel);
  const stt = sel ? Draft.stat(m, sel, lane) : null, tier = Draft.tier(stt);
  const bb = sel ? (B[Draft.ROLE_KEY[lane]] || {})[sel] : null;
  const pros = sel ? proGames(sel, lane) : [];
  const pool = p ? Object.entries(draftPool(p, lane0)).sort((x, y) => y[1].g - x[1].g).slice(0, 5) : [];
  // méta du poste : les champions les mieux classés (tier, puis winrate), assez joués
  const meta = Object.keys(m.lanes[lane0] || {}).map(id => ({ id, st: Draft.stat(m, id, lane0) })).filter(x => x.st && x.st.g >= 200 && x.st.pr >= 1)
    .map(x => Object.assign(x, { t: Draft.tier(x.st) })).sort((x, y) => TIER_RANK[x.t] - TIER_RANK[y.t] || (y.st.wr || 0) - (x.st.wr || 0) || y.st.pr - x.st.pr).slice(0, 5);
  const q = String(state.draftQ || '').trim().toLowerCase();
  const hits = q ? Object.values(s.champs || {}).filter(v => v[0].toLowerCase().includes(q) || v[1].toLowerCase().includes(q)).sort((x, y) => x[1].localeCompare(y[1])).slice(0, 10) : [];
  const status = st.client
    ? `<span class="selw-status on"><span class="pulse"></span>${esc(PHASES[st.phase] || 'Client ouvert')}</span>`
    : `<span class="selw-status">${icon('radio', 14)} Client LoL non détecté</span>`;
  const tile = (k, v, sub, cls = '') => `<div class="dash-stat selw-stat ${cls}"><span class="dash-sk">${esc(k)}</span><div><span class="dash-sv">${v}</span>${sub ? `<span class="dash-sd">${sub}</span>` : ''}</div></div>`;
  const hero = `<section class="dash-hero selw-hero">${sel ? splashImg(sel, favSkin(sel, p || undefined), 'dash-splash') : ''}
    <div class="dash-id">${sel ? `<span class="dash-port">${img(sel, 'dash-face') || '<i class="dash-face"></i>'}</span>` : ''}
      <div><h2 class="dash-champ">${sel ? esc(champLabel(sel)) : 'Prêt pour la draft'}</h2>
        <span>${sel ? `${sel === main ? 'Ton champion le plus joué' : 'Champion choisi'} · ${Draft.LANE_FR[lane]} · Diamant+, 30 derniers jours` : 'Choisis un champion pour voir ses builds.'}</span></div>
      <span class="spacer"></span>${status}</div>
    <div class="dash-stats">
      ${tile('Tier au poste', tier ? `<b class="selw-tier t${tier.replace('+', 'p')}">${tier}</b>` : '—', stt ? Draft.LANE_FR[lane] : 'pas assez de parties')}
      ${tile('Victoires', stt ? pct1(stt.wr) : '—', stt ? nbFr(stt.g) + ' parties' : '', stt && stt.wr !== null ? (stt.wr >= 50 ? 'ok' : 'bad') : '')}
      ${tile('Joué', stt ? pct1(stt.pr) : '—', stt ? 'des parties du poste' : '')}
      ${tile('Builds des pros', pros.length ? String(pros.length) : '—', pros.length ? `dernière ${esc(agoFr(pros[0].at))}` : bb ? nbFr(bb.g) + ' builds Diamant+' : 'en cours de collecte')}
    </div></section>`;
  const steps = `<section class="dash-card selw-how"><h3>Pendant ta partie</h3>
    ${[['radio', 'Ouvre le client', 'La page s’ouvre toute seule au début de la sélection.'], ['sword', '6 picks proposés', 'Contre l’équipe d’en face : face-à-face, synergies, tes parties.'], ['book', 'Builds et runes', 'Diamant+ et pros, puis tes objets pendant la partie.']]
      .map(([ic, t, d], i) => `<div class="selw-step${st.client && i === 0 ? ' done' : ''}"><span class="selw-num">${st.client && i === 0 ? icon('check', 14) : i + 1}</span><div><b>${esc(t)}</b><span>${esc(d)}</span></div></div>`).join('')}</section>`;
  const row = (id, right, sub) => `<button class="dt-row selw-row${id === sel ? ' on' : ''}" data-action="draft-pick" data-id="${esc(id)}">${splashImg(id, favSkin(id, p || undefined), 'dt-bg')}${img(id, 'dt-ico') || '<i class="dt-ico"></i>'}
      <div class="dt-t"><b>${esc(champLabel(id))}</b><span>${sub}</span></div><div class="dt-w">${right}</div></button>`;
  const poolCard = `<section class="dash-card selw-pool"><h3>Ton pool <span class="faint small">${esc(Draft.LANE_FR[lane0])}</span></h3>
    ${pool.length ? pool.map(([id, t]) => { const x = Draft.stat(m, id, lane0), tt = Draft.tier(x); return row(id, `<b class="${t.w / t.g >= 0.5 ? 'ok' : 'red'}">${Math.round((100 * t.w) / t.g)} %</b><span>${tt ? 'Tier ' + tt : ''}</span>`, `${t.g} partie${t.g > 1 ? 's' : ''} dans l’app`); }).join('')
      : `<div class="dash-none">${p ? 'Pas encore de partie à ce poste dans l’app.' : 'Le pool d’un joueur s’affiche sur son espace.'}</div>`}</section>`;
  const metaCard = `<section class="dash-card selw-meta"><h3>Méta Diamant+</h3>
    <div class="am-roles selw-lanes">${Draft.LANES.map(L => `<button class="${L === lane0 ? 'on' : ''}" data-action="draft-lane" data-v="${L}">${Draft.LANE_FR[L]}</button>`).join('')}</div>
    ${meta.length ? meta.map(x => row(x.id, `${x.t ? `<b class="selw-tier t${x.t.replace('+', 'p')}">${x.t}</b>` : ''}<span>${x.st.wr === null ? '' : pct1(x.st.wr)}</span>`, `${pct1(x.st.pr)} des parties`)).join('')
      : '<div class="dash-none">Winrates Diamant+ pas encore reçus (collecte des Counterpicks).</div>'}</section>`;
  return `<div class="sel-page">${sel ? `<div class="sel-bg" aria-hidden="true"><img src="${splashUrl(sel, favSkin(sel, p || undefined))}" data-fb="${splashUrl(sel, 0)}" alt=""></div>` : ''}
    <header class="dash-head"><div><h1>Sélection</h1><div class="sub">Tes picks, builds et runes en direct, de la sélection des champions à la fin de la partie</div></div>
      <span class="spacer"></span><div class="selw-search">${icon('search', 15)}<input id="draft-q" data-input="draftq" placeholder="Chercher un champion" value="${esc(state.draftQ || '')}"></div></header>
    ${hits.length ? `<div class="sel-hits">${hits.map(v => `<button class="sel-hit${v[0] === sel ? ' on' : ''}" data-action="draft-pick" data-id="${esc(v[0])}">${img(v[0], 'sel-hico')}<span>${esc(v[1])}</span></button>`).join('')}</div>` : ''}
    ${hero}
    <div class="selw-row3">${poolCard}${metaCard}${steps}</div>
    ${buildsPanel(sel, lane)}</div>`;
}
function pageDraft() {
  const st = D().champSelect || { client: false };
  const p = draftPlayer(st);
  const head = (sub, live) => `<div class="sel-head"><div><h1>Sélection</h1><p class="sub">${sub}</p></div>${live ? `<span class="live-chip"><span class="pulse"></span>${esc(live)}</span>` : ''}</div>`;
  if (!st.cs) return draftWaiting(st, p);
  const me = st.cs.mine.find(x => x.me) || {};
  const lane = me.lane || (p && Draft.FR_LANE[p.role]) || 'M';
  const pool = draftPool(p, lane);
  const a = Draft.analyse(D().settings, st.cs, { lane, pool, poolOnly: !!state.draftPool, query: state.draftQ });
  const m = Draft.model(D().settings);
  const prof = {};
  for (const x of a.allies.concat(a.enemies)) prof[x.id] = x;
  const LANE_AB = { T: 'Top', J: 'Jgl', M: 'Mid', A: 'Adc', S: 'Sup' };
  // équipes : grandes cartes, tier au poste en bas à gauche ; dessous, le poste et le face-à-face de la lane
  const tc = (id, ln, cls) => {
    if (!id) return `<div class="sel-tc empty ${cls}"><span class="sel-tph">${ln ? LANE_AB[ln] : '?'}</span></div>`;
    const stt = ln ? Draft.stat(m, id, ln) : null, t = Draft.tier(stt);
    const n = cls.includes('me') ? favSkin(id, p || undefined) : 0;
    return `<div class="sel-tc ${cls}" data-tip="${esc(champLabel(id) + (stt && stt.g >= 60 && stt.wr !== null ? ' · ' + pct1(stt.wr) + ' de victoires au poste' : ''))}"><img class="sel-tcimg" src="${loadingUrl(id, n)}" data-fb="${loadingUrl(id, 0)}" alt="">
      ${t ? `<span class="sel-tier t${t.replace('+', 'p')}"><b>${t}</b><i>tier</i></span>` : ''}</div>`;
  };
  const laneCell = (ln, sgn) => {
    const v = ln && a.lanes[ln] !== undefined ? a.lanes[ln] * sgn : null;
    return `<span class="sel-tl"><i>${ln ? LANE_AB[ln] : ''}</i>${v !== null ? `<b class="${v >= 0 ? 'ok' : 'red'}">${signed(v)}</b>` : ''}</span>`;
  };
  const mineSlots = st.cs.mine.map(x => { const id = x.champ || x.hover; return { id, ln: x.me ? lane : (prof[id] || {}).lane || x.lane, cls: (x.me ? 'me ' : '') + (x.champ || !id ? '' : 'hover') }; });
  const theirSlots = (st.cs.theirs.length ? st.cs.theirs : [{}, {}, {}, {}, {}]).map(x => ({ id: x.champ, ln: x.champ ? (prof[x.champ] || {}).lane : '', cls: 'red' }));
  const team = (slots, sgn) => `<div class="sel-team"><div class="sel-tcs">${slots.map(x => tc(x.id, x.ln, x.cls)).join('')}</div><div class="sel-tls">${slots.map(x => laneCell(x.ln, sgn)).join('')}</div></div>`;
  const bans = list => `<div class="sel-bans">${(list || []).slice(0, 5).map(id => img(id, 'sel-ban')).join('')}${'<i class="sel-ban"></i>'.repeat(Math.max(0, 5 - (list || []).length))}</div>`;
  // pentagone des compos de Draft Lab (Engage › Split › Poke › Peeling › Catch) : les deux équipes superposées
  const penta = () => {
    const [sb, sr] = a.shares, R = 46, C = 60;
    const max = Math.max(0.3, ...[sb, sr].filter(Boolean).flatMap(sh => Draft.ORDER.map(k => sh[k])));
    const pt = (i, r) => { const ang = -Math.PI / 2 + (i * 2 * Math.PI) / 5; return (C + r * Math.cos(ang)).toFixed(1) + ',' + (C + r * Math.sin(ang)).toFixed(1); };
    const poly = (sh, cls) => (sh ? `<polygon class="${cls}" points="${Draft.ORDER.map((k, i) => pt(i, R * Math.max(0.08, sh[k] / max))).join(' ')}"/>` : '');
    const lab = Draft.ORDER.map((k, i) => { const [x, y] = pt(i, R + 10).split(','); return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle">${Draft.ARCH[k]}</text>`; }).join('');
    return `<svg class="sel-penta" viewBox="-6 0 132 120" aria-hidden="true">${[1, 0.66, 0.33].map(f => `<polygon class="g" points="${Draft.ORDER.map((k, i) => pt(i, R * f)).join(' ')}"/>`).join('')}${poly(sb, 'b')}${poly(sr, 'r')}${lab}</svg>`;
  };
  const sel = state.draftSel || a.mine || (a.picks[0] && a.picks[0].id) || null;
  const selPick = a.picks.find(x => x.id === sel) || null;
  const dmg = x => (x.dmg === 'M' ? 0 : x.dmg === 'X' ? 50 : 100);
  // picks proposés : cartes en escalier, du meilleur au moins bon, l'écart de victoire au-dessus
  const card = (x, i) => `<button class="sel-pk${x.id === sel ? ' on' : ''}" style="--i:${i}" data-action="draft-pick" data-id="${esc(x.id)}" data-tip="${esc(x.name)}">
      <span class="sel-delta ${x.delta >= 0 ? 'up' : 'down'}">${signed(x.delta)}<small>%</small></span>
      <span class="sel-pkart"><img class="sel-pkimg" src="${loadingUrl(x.id, 0)}" alt="">
        <span class="sel-pkin"><b class="sel-pkname">${esc(x.name)}</b>
          ${x.st ? `<span class="sel-pkst"><span><i>Victoires</i>${pct1(x.st.wr)}</span><span><i>Joué</i>${pct1(x.st.pr)}</span></span>` : '<span class="sel-pkst"><i>Peu joué en Diamant+</i></span>'}
          <span class="sel-dmg"><i>AD</i><i>AP</i></span><span class="sel-dmgbar"><b style="width:${dmg(x)}%"></b></span></span></span></button>`;
  const enemyLeft = 5 - st.cs.theirs.filter(x => x.champ).length;
  const nPool = Object.keys(pool).length;
  const wr = Math.round(a.wr);
  const inGame = !!st.game;
  const myChamp = a.mine;
  // fond (1.6.66) : le splash du champion choisi (ou le mien), très flouté, pour colorer la page
  const bgId = inGame ? myChamp : sel;
  const bg = bgId ? `<div class="sel-bg" aria-hidden="true"><img src="${splashUrl(bgId, inGame || bgId === myChamp ? favSkin(bgId, p || undefined) : 0)}" data-fb="${splashUrl(bgId, 0)}" alt=""></div>` : '';
  // pendant la partie : la draft gardée, puis mon champion, ses builds et ceux des pros
  const opp = a.opp, vs = opp && myChamp ? Draft.laneEdge(m, myChamp, opp.id, lane) : null;
  const gameSec = !inGame ? '' : `<section class="sel-ingame">
      <div class="sel-me">${myChamp ? `<img class="sel-meimg" src="${loadingUrl(myChamp, favSkin(myChamp, p || undefined))}" data-fb="${loadingUrl(myChamp, 0)}" alt="">` : ''}
        <div class="sel-metxt"><span class="sel-kicker">Ton champion</span><b>${myChamp ? esc(champLabel(myChamp)) : '?'}</b><span class="muted">${Draft.LANE_FR[lane]}${opp ? ' · contre ' + esc(champLabel(opp.id)) : ''}</span>
          ${vs && vs.n >= 20 ? `<span class="sel-vs ${vs.wr >= 50 ? 'up' : 'down'}">${pct1(vs.wr)} <i>de victoires dans ce face-à-face (Diamant+, ${nbFr(vs.n)} parties)</i></span>` : ''}
          ${(st.items || []).length ? `<span class="sel-kicker">Tes objets</span><div class="sel-row">${st.items.filter(it => (D().settings.itemCats || {})[it] || (D().settings.items || {})[it]).map(it => itemIco(it, 'sel-item has')).join('')}</div>` : ''}</div></div>
    </section>`;
  const picksSec = inGame ? '' : `<section class="sel-picksec">
      <div class="sel-bar"><h2>Ton pick <span class="muted small">${Draft.LANE_FR[lane]} · du meilleur au moins bon</span></h2><span class="spacer"></span>
        <button class="sel-switch${state.draftPool ? ' on' : ''}" data-action="draft-pool" data-v="${state.draftPool ? '0' : '1'}" data-tip="Seulement tes champions à ce poste">Mon pool <span class="muted">(${nPool})</span><i></i></button>
        <input id="draft-q" class="sel-q" data-input="draftq" placeholder="Chercher un champion" value="${esc(state.draftQ || '')}"></div>
      ${a.picks.length ? `<div class="sel-cards">${a.picks.map(card).join('')}</div>` : `<p class="muted">${state.draftPool ? 'Aucun champion de ton pool à ce poste (encore disponible).' : 'Aucun champion trouvé.'}</p>`}
      ${selPick && selPick.why.length ? `<div class="sel-why"><b>${esc(selPick.name)}</b>${selPick.why.map(w => `<span class="${w.k}">${esc(w.t)}</span>`).join('')}</div>` : ''}
      ${a.data.games ? '' : '<p class="faint tiny">Winrates Diamant+ pas encore reçus : le score se fonde sur les compos, les synergies et tes parties.</p>'}
    </section>`;
  const live = inGame ? 'Partie en cours' + (st.min ? ' · ' + st.min + ' min' : '') : a.locked ? 'Champion verrouillé' : 'Sélection en cours';
  return `<div class="sel-page${inGame ? ' ingame' : ''}">${bg}${head(`${Draft.LANE_FR[lane]}${a.ranked ? ' · poste donné par le client' : ' · poste de ton profil'}${p ? ' · ' + esc(gameName(p)) : ''}`, live)}
    <section class="sel-board">
      <div class="sel-top">${bans(st.cs.bansMine)}
        <div class="sel-win" data-tip="Estimation de Draft Lab${inGame ? ' faite sur la draft' : ''} : pentagone des compos, face-à-face des lanes (Diamant+), synergies, maîtrise de tes champions${!inGame && enemyLeft ? ' · ' + enemyLeft + ' pick' + (enemyLeft > 1 ? 's' : '') + ' adverse' + (enemyLeft > 1 ? 's' : '') + ' à venir' : ''}">
          <div class="sel-wnum"><b class="blue">${wr}&nbsp;%</b><span>Probabilité de victoire${inGame ? ' (draft)' : ''}</span><b class="red">${100 - wr}&nbsp;%</b></div>
          <div class="sel-wbar"><i style="width:${a.wr}%"></i></div></div>
        ${bans(st.cs.bansTheirs)}</div>
      <div class="sel-teams">${team(mineSlots, 1).replace('class="sel-team"', 'class="sel-team blue"')}<div class="sel-mid" data-tip="Profil des deux compos (pentagone de Draft Lab) : bleu, ton équipe ; rouge, l’équipe d’en face">${penta()}</div>${team(theirSlots, -1).replace('class="sel-team"', 'class="sel-team red"')}</div>
    </section>
    ${gameSec}${picksSec}
    ${buildsPanel(inGame ? myChamp : sel, lane, inGame ? st.items : null)}</div>`;
}

// ======================================================================== PROS EN LIVE (1.6.68)
// Chaînes Twitch des joueurs pros (Leaguepedia) en live en ce moment (src/streams.js) : sur l'accueil, les pros du
// poste du joueur en petit format ; la page « Pros en live » les montre tous, par poste. Un clic ouvre le stream.
const STREAMS = () => (D() && D().streams) || { at: 0, n: 0, live: [] };
const twPreview = (login, w = 440, h = 248) => `https://static-cdn.jtvnw.net/previews-ttv/live_user_${encodeURIComponent(login)}-${w}x${h}.jpg?t=${Math.floor(Date.now() / 120000)}`;
const ST_LANES = ['Top', 'Jungle', 'Mid', 'ADC', 'Support'];
// lecteur Twitch, sans le son, qui tourne en continu (1.6.70) ; un clic dessus ouvre le stream sur Twitch (chat, son)
const twPlayer = login => `https://player.twitch.tv/?channel=${encodeURIComponent(login)}&parent=twitch.tv&muted=true&autoplay=true`;
// coupé quand l'app est cachée (jeu en plein écran, fenêtre réduite) et pendant une partie : ça ne pèse pas sur le jeu
const STREAM_GAME = new Set(['GameStart', 'InProgress', 'Reconnect']);
function syncStreamPlayers() {
  const c = D() && D().champSelect;
  const on = document.visibilityState === 'visible' && !(c && STREAM_GAME.has(c.phase));
  for (const box of document.querySelectorAll('#page .st-frame[data-src]')) {
    const src = box.dataset.src;
    const wv = box.querySelector('webview');
    if (wv && (!on || wv.dataset.src !== src)) wv.remove(); // autre pro : nouveau lecteur (pas de chargement interrompu)
    if (on && !box.querySelector('webview')) {
      const w = document.createElement('webview');
      w.dataset.src = src;
      w.setAttribute('partition', 'twitch');
      w.setAttribute('src', src);
      box.appendChild(w);
    }
  }
}
document.addEventListener('visibilitychange', () => syncStreamPlayers());
// logo de l'équipe, sinon son sigle sur une pastille de couleur. 1.6.83 : logos embarqués dans l'app (renderer/teams,
// pris sur les sites officiels des équipes, sinon Leaguepedia ; tools/logos-equipes), puis ceux que l'app lit sur Leaguepedia
const teamKey = s => String(s || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
const teamLogo = t => {
  const T = window.TEAM_LOGOS, f = T && t && T.k[teamKey(t)];
  if (f) { const v = T.f[f] || []; return { u: 'teams/' + f + '.webp', d: v[0], w: v[1] }; }
  const u = (STREAMS().logos || {})[t] || '';
  if (!u) return null;
  const tn = (STREAMS().tones || {})[u] || {};
  return { u, d: tn.d, w: tn.w };
};
const teamLogoUrl = t => (teamLogo(t) || {}).u || '';
// sigle affiché sans logo : le sigle tel quel, sinon les initiales du nom (« The Agency (North American Team) » → « TA »)
const teamInit = t => { const s = String(t || '').trim(); if (!s) return '?'; if (s.length <= 5 && !/\s/.test(s)) return s; return s.replace(/\(.*?\)/g, ' ').split(/\s+/).filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 4) || s.slice(0, 4); };
// 1.6.73 : logo sombre → pastille claire ; logo large → agrandi (réglage de chaque logo, calculé par l'app une fois par jour)
const teamBadge = (t, cls = 'st-team') => { const L = teamLogo(t); return L ? `<span class="${cls} logo${L.d ? ' dark' : ''}${L.w ? ' wide' : ''}" data-tip="${esc(t)}" data-t="${esc(teamInit(t))}" style="--c:${teamColor(t)}"><img src="${esc(L.u)}" alt="${esc(t)}"></span>` : `<span class="${cls}" style="--c:${teamColor(t)}">${esc(teamInit(t))}</span>`; };
function streamTile(x, big) {
  return `<button class="st-tile${big ? ' big' : ''}" data-action="open-stream" data-v="${esc(x.login)}" data-tip="${esc('Ouvrir le stream de ' + x.id + ' sur Twitch')}">
    <span class="st-thumb"><img src="${twPreview(x.login, big ? 640 : 440, big ? 360 : 248)}" alt="" loading="lazy"><span class="st-live"><i></i>Live</span><span class="st-play">${icon('play', 22)}</span></span>
    <span class="st-meta">${teamBadge(x.team)}
      <span class="st-txt"><b>${esc(x.id)}</b><span>${esc(x.role)}${x.league ? ` · <b class="st-lg">${esc(x.league)}</b>` : ''} · twitch.tv/${esc(x.login)}</span></span></span></button>`;
}
// accueil du joueur (1.6.68) : carte « Pros en live » à la place du top 3 (monté à côté des stats) : un stream en petit
// format (un pro de son poste d'abord), les autres en dessous ; « Tous les streams » ouvre la page
function streamsCard(role) {
  const S = STREAMS(), live = S.live || [];
  const games = proInGame(role);
  const inGame = games.concat(proInGame(null).filter(it => !games.some(y => y.key === it.key))).slice(0, 3); // son poste d'abord
  if (!live.length && !inGame.length) return ''; // personne en live ni en partie : pas de carte (1.6.70)
  const x = live.find(y => y.role === role) || live[0] || null;
  const others = x ? live.filter(y => y !== x).sort((a, b) => (b.role === role) - (a.role === role)).slice(0, 3) : [];
  const mins = it => Math.floor(gameSecs(it.g.startTime, it.g.length, it.g.fetchedAt) / 60);
  // 1.6.72 : sous le stream, les pros du poste en partie classée (comme la maquette « Pros en direct »)
  const rows = inGame.length ? `<div class="st-others pl-mini">${inGame.map(it => { const st = proStream(it.x.pro); return `<button class="pl-row" data-action="pl-open" data-id="${esc(it.key)}" data-v="${esc(it.x.pro.role)}" data-tip="${esc('Voir la partie de ' + it.x.pro.id + ' (' + (it.g.reg || '') + ')')}">
        ${it.x.champion ? `<span class="pl-rbg" aria-hidden="true"><img src="${splashUrl(it.x.champion, 0)}" alt=""></span>${img(it.x.champion, 'pl-rico')}` : ''}
        <span class="pl-rt"><b>${esc(it.x.pro.id)} ${teamBadge(it.x.pro.short || it.x.pro.team, 'st-mini')}</b><span>${it.x.champion ? champ(it.x.champion) + ' · ' : ''}${mins(it)} min</span></span>
        <span class="pl-rtag" data-tip="${st ? 'En partie classée et en stream sur Twitch' : 'En partie classée'}"><i class="st-dot" aria-label="En partie"></i>${st ? `<b class="pl-tw" aria-label="Stream">${icon('video', 12)}</b>` : ''}</span></button>`; }).join('')}</div>`
    : others.length ? `<div class="st-others">${others.map(y => `<button class="st-o" data-action="open-stream" data-v="${esc(y.login)}" data-tip="${esc('Ouvrir le stream de ' + y.id + ' sur Twitch')}"><i class="st-dot"></i>${teamBadge(y.team, 'st-mini')}<b>${esc(y.id)}</b><span>${esc(y.role)}</span></button>`).join('')}</div>` : '';
  return `<section class="dash-card st-card"><div class="st-h"><h3>${icon('video', 16)} Pros en direct</h3><span class="spacer"></span><span class="st-count"><span class="pulse"></span>${live.length + inGame.length}</span></div>
    ${x ? `<div class="st-pip st-livebox" style="background-image:url('${twPreview(x.login, 440, 248)}')">
        <div class="st-frame" data-keep data-src="${esc(twPlayer(x.login))}"></div>
        <button class="st-click" data-action="open-stream" data-v="${esc(x.login)}" data-tip="${esc('Ouvrir le stream de ' + x.id + ' sur Twitch (chat, son)')}" aria-label="${esc('Ouvrir le stream de ' + x.id)}"></button>
        <span class="st-live"><i></i>Live</span>
        <span class="st-pipmeta">${teamBadge(x.team)}<span><b>${esc(x.id)}</b><span>${esc(x.role)}${x.league ? ' · ' + esc(x.league) : ''}</span></span></span></div>` : ''}
    ${rows}
    <button class="dash-link" data-action="go" data-page="streams">Tous les pros en direct ${icon('arrow', 14)}</button></section>`;
}
// sur l'accueil du coach : les pros en live, 4 au plus
function streamsStrip(role) {
  const S = STREAMS(), live = S.live || [];
  if (!S.n || !live.length) return ''; // personne en live : rien sur l'accueil (1.6.70)
  const mine = role ? live.filter(x => x.role === role) : live;
  const list = (mine.length ? mine : live).slice(0, 4);
  return `<section class="dash-card st-home"><div class="st-h"><h3>${icon('video', 16)} Pros en live${role && mine.length ? ` <span class="faint small">${esc(role)}</span>` : ''}</h3><span class="spacer"></span>
      <span class="st-count"><span class="pulse"></span>${live.length} en live</span><button class="dash-link" data-action="go" data-page="streams">Tous les streams ${icon('arrow', 14)}</button></div>
    ${list.length ? `<div class="st-row">${list.map(x => streamTile(x)).join('')}</div>` : `<div class="dash-none">Aucun pro en live sur Twitch pour le moment (${S.n} chaînes suivies).</div>`}</section>`;
}
// ======================================================================== pros en direct (1.6.72)
// Les parties classées en cours des pros (vues par l'app du coach, clé Riot) ; en dessous, leurs streams Twitch.
const PL = () => D().prosLive || null;
const PL_ROLE = { Top: 'Top', Jungle: 'Jungle', Mid: 'Mid', ADC: 'ADC', Support: 'Support' };
const PL_LANE_FR = { Top: 'tops', Jungle: 'junglers', Mid: 'mids', ADC: 'ADC', Support: 'supports' };
// pros en partie : [{ key, g, x }] (x : le pro dans la partie), les parties les plus récentes d'abord
function proInGame(role) {
  const L = PL();
  const out = [];
  for (const g of (L && L.games) || []) {
    if (gameSecs(g.startTime, g.length, g.fetchedAt) > 75 * 60) continue; // vue trop ancienne : partie sûrement finie
    for (const x of g.allies.concat(g.enemies)) if (x.pro && (!role || x.pro.role === role)) out.push({ key: g.gameId + '|' + x.puuid, g, x });
  }
  return out;
}
const proStream = pr => (STREAMS().live || []).find(s => s.id === pr.id) || null;
// la partie vue depuis l'équipe du pro choisi (son équipe à gauche)
function proSide(g, x) {
  if (x.teamId === g.teamId) return g;
  return Object.assign({}, g, { teamId: x.teamId, allies: g.enemies, enemies: g.allies, bans: { allies: g.bans.enemies, enemies: g.bans.allies } });
}
function proLiveCard(it) {
  const g = proSide(it.g, it.x), x = it.x, pr = x.pro, st = proStream(pr);
  const side = t => (t === 100 ? 'bleu' : 'rouge');
  const bans = list => (list.length ? list.map(c => img(c, 'lv-ban')).join('') : '<span class="faint tiny">aucun ban</span>');
  const enemySide = g.teamId === 100 ? 200 : 100;
  const started = g.startTime ? 'commencée à ' + new Date(g.startTime).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : 'écran de chargement';
  const row = (y, mirror) => liveRow(y, mirror, y.pro
    ? { tag: (y.pro.id + (y.pro.short ? ' · ' + y.pro.short : '')).toUpperCase(), me: y.puuid === x.puuid, attrs: y.puuid === x.puuid ? `data-tip="${esc(y.gameName + '#' + y.tagLine)}"` : `data-action="pl-sel" data-id="${esc(g.gameId + '|' + y.puuid)}" data-tip="${esc('Voir la partie du côté de ' + y.pro.id)}"` }
    : { attrs: `data-tip="${esc(y.hidden ? 'Joueur masqué' : y.gameName + '#' + y.tagLine)}"` });
  return `<div class="lv-card lvc pl-card">${x.champion ? `<div class="lvc-bg" aria-hidden="true"><img src="${splashUrl(x.champion, 0)}" alt=""></div>` : ''}
    <div class="lv-head pl-head">
      ${teamBadge(pr.short || pr.team, 'pl-team')}
      <div><div class="lv-title pl-title"><b>${esc(pr.id)}</b><span>${pr.team ? ' · ' + esc(pr.team) : ''} · ${esc(pr.role)}</span></div>
        <div class="muted small">Classée Solo/Duo · ${esc(g.reg || g.platformId)}${x.champion ? ' · ' + champ(x.champion) : ''} · ${started}</div></div>
      <span class="spacer"></span>
      ${st ? `<button class="btn pl-stream" data-action="open-stream" data-v="${esc(st.login)}" data-tip="${esc('Ouvrir le stream de ' + pr.id + ' sur Twitch')}">${icon('video', 15)} Voir son stream</button>` : ''}
      <div class="lv-clock pl-clock" ${clockAttrs(g)}>${fmtGame(gameSecs(g.startTime, g.length, g.fetchedAt))}</div>
    </div>
    <div class="lvc-top"><span class="lv-bans" data-tip="Champions bannis par son équipe">${bans(g.bans.allies)}</span>
      <div><div class="lvc-sides"><span class="b ${side(g.teamId)}">Son équipe · côté ${side(g.teamId)}</span><span class="r ${side(enemySide)}">Adversaires · côté ${side(enemySide)}</span></div><div class="lvc-bar ${side(g.teamId)}"></div></div>
      <span class="lv-bans" data-tip="Champions bannis par les adversaires">${bans(g.bans.enemies)}</span></div>
    <div class="lvc-teams"><div class="lvc-team lvc-blue">${g.allies.map(y => row(y)).join('')}</div><div class="lvc-vs">VS</div><div class="lvc-team lvc-red">${g.enemies.map(y => row(y, true)).join('')}</div></div>
  </div>`;
}
function pageStreams() {
  const L = PL(), S = STREAMS(), live = S.live || [];
  const p = isCoach() ? null : player();
  const all = proInGame(null);
  const n = r => all.filter(it => it.x.pro.role === r).length;
  const mine = p && PL_ROLE[p.role] ? p.role : null;
  const cur = state.stLane && ST_LANES.includes(state.stLane) ? state.stLane : mine && n(mine) ? mine : ST_LANES.find(r => n(r)) || mine || 'Support';
  const here = all.filter(it => it.x.pro.role === cur);
  const sel = here.find(it => it.key === state.plSel) || here[0] || null;
  const others = here.filter(it => it !== sel);
  const followed = L && L.n ? L.n[cur] || 0 : 0;
  const upd = L && L.at ? 'mis à jour ' + ago(L.at) : 'mis à jour toutes les 2 min';
  const streams = live.filter(x => x.role === cur);
  const streamsOther = streams.length ? [] : live;
  return `<div class="st-page pl-page"><header class="dash-head"><div><h1>Pros en direct</h1><div class="sub">Les pros des ligues majeures et secondaires (LEC, LFL, LCK CL…) en partie classée en ce moment, poste par poste · ${esc(upd)}</div></div><span class="spacer"></span>
      <div class="am-roles">${ST_LANES.map(r => `<button class="${r === cur ? 'on' : ''}" data-action="st-lane" data-v="${r}">${r} <span class="st-n">${n(r)}</span></button>`).join('')}</div></header>
    ${!L ? `<div class="empty lv-empty">${icon('video', 26)}<b>Les parties des pros arrivent de l'app du coach.</b><span>Elle les cherche avec sa clé Riot (comptes des pros reconnus parmi les Challenger et Grand Maître) et les envoie toutes les 2 min. Les streams Twitch sont dessous.</span></div>`
      : sel ? proLiveCard(sel)
      : `<div class="empty lv-empty">${icon('video', 26)}<b>Aucun pro ${esc(cur)} en partie classée en ce moment.</b><span>${all.length ? `En partie sur d'autres postes : ${ST_LANES.filter(r => n(r)).map(r => `${n(r)} ${esc(r)}`).join(', ')}.` : 'La page se met à jour toute seule dès qu\'un pro lance une partie.'}</span></div>`}
    ${L ? `<div class="pl-foot"><span class="faint small">Aussi en partie au poste ${esc(cur)} :</span>${others.length ? others.map(it => `<button class="chip pl-chip" data-action="pl-sel" data-id="${esc(it.key)}">${teamBadge(it.x.pro.short || it.x.pro.team, 'st-mini')}<b>${esc(it.x.pro.id)}</b>${it.x.champion ? `<span class="faint">${champ(it.x.champion)}</span>` : ''}</button>`).join('') : '<span class="chip">aucun autre pour le moment</span>'}
      <span class="spacer"></span><span class="faint small">${followed} ${esc(PL_LANE_FR[cur] || cur)} pros suivis${L.regions && L.regions.length ? ' (' + L.regions.map(esc).join(', ') + ')' : ''}</span></div>` : ''}
    <h2 class="pl-h2">${icon('video', 18)} En stream sur Twitch <span class="faint small">${streams.length ? esc(cur) : 'tous les postes'} · ${S.n ? S.n + ' chaînes suivies, vérifiées toutes les 4 min' : 'chargement'}</span></h2>
    ${!S.n ? `<div class="empty lv-empty">${icon('video', 26)}<b>Liste des streams en cours de chargement.</b><span>Les chaînes Twitch des joueurs pros viennent de Leaguepedia ; il faut une connexion à Internet.</span></div>`
      : (streams.length || streamsOther.length) ? `<div class="st-grid">${(streams.length ? streams : streamsOther).map(x => streamTile(x, true)).join('')}</div>`
      : `<div class="empty lv-empty">${icon('video', 26)}<b>Aucun pro en live sur Twitch pour le moment.</b><span>Les joueurs de LCK et de LPL streament surtout sur des sites coréens et chinois, pas sur Twitch.</span></div>`}</div>`;
}

const PAGES = { cours: () => Cours.page(), streams: pageStreams, draft: pageDraft, entrainement: pageEntrainement, accueil: pageAccueil, direct: pageDirect, analyses: pageAnalyses, dashboard: pageDashboard, parties: pageParties, seances: pageSeances, objectifs: pageObjectifs, joueurs: pageJoueurs, parametres: pageParametres };

// le coach refuse un horaire en en proposant un autre
function openProposeModal(bookingId) {
  const b = (BK().all || []).find(x => x.id === bookingId);
  if (!b) return;
  state.proposing = bookingId;
  const who = (D().players.find(x => x.id === b.playerId) || {}).riotId || '';
  openModal(`<h1>Proposer un autre horaire</h1>
    <div class="muted" style="margin:6px 0 4px">${esc(who)} a demandé ${esc(slotText(bSlot(b)))}. Choisis un créneau libre : il recevra ta proposition et pourra l'accepter.</div>
    ${slotGrid({ mode: 'proposer', playerId: b.playerId, bookingId })}
    <div class="actions"><button class="btn ghost" data-action="close-modal">Fermer</button></div>`);
  $('#modal-box').style.width = '920px';
}

// ======================================================================== parties personnalisées (import)
function customsHtml() {
  const C = state.customs || {};
  let body;
  if (C.loading) body = `<div class="cu-wait"><span class="spinner"></span> Lecture de ton historique dans le client LoL…</div>`;
  else if (C.error) body = `<div class="mo-err">${icon('alert', 15)}<span>${esc(C.error)}</span></div><div class="actions" style="justify-content:flex-start"><button class="btn" data-action="custom-open">${icon('sync', 15)} Réessayer</button></div>`;
  else if (!C.games.length) body = `<div class="empty">Aucune partie personnalisée dans tes 50 dernières parties.</div>`;
  else {
    body = `<table class="table cu-table"><tr><th class="l">Date</th><th class="l">Champion</th><th>Rés.</th><th>K/D/A</th><th>Durée</th><th></th></tr>${C.games.map(g => `<tr>
      <td class="l muted">${dateTimeFr(g.date)}</td>
      <td class="l">${g.champion ? img(g.champion) + champ(g.champion) : '<span class="faint">?</span>'}${g.sr ? '' : ` <span class="faint small">${esc(g.mode === 'ARAM' ? 'ARAM' : 'autre carte')}</span>`}</td>
      <td><span class="res ${g.win ? 'V' : 'D'}">${g.win ? 'V' : 'D'}</span></td>
      <td>${g.kda.join('/')}</td><td>${Math.floor(g.duration / 60)} min</td>
      <td class="cu-act">${g.added ? '<span class="chip ok">Ajoutée</span>' : !g.sr ? '<span class="faint small" data-tip="Seules les parties sur la Faille de l\'invocateur sont prises en charge">non prise en charge</span>'
        : C.adding === g.gameId ? '<span class="spinner"></span>' : `<button class="btn primary" data-action="custom-add" data-id="${g.gameId}" ${C.adding ? 'disabled' : ''}>Ajouter</button>`}</td></tr>`).join('')}</table>`;
  }
  return `<h1>Ajouter une partie personnalisée</h1>
    <div class="muted" style="margin:6px 0 14px">Tes parties personnalisées (scrims) prises dans l'historique de ton client LoL. Une fois ajoutée, la partie apparaît dans « Parties » avec ses moments clés : tu peux la filmer et l'envoyer en analyse comme une classée. Ton coach la voit aussi. Elle ne compte pas dans tes statistiques.</div>
    ${body}
    <div class="faint small" style="margin-top:12px">Le client League of Legends doit être ouvert et connecté à ton compte.</div>
    <div class="actions"><button class="btn ghost" data-action="close-modal">Fermer</button></div>`;
}
const customsShown = () => !$('#modal').classList.contains('hidden') && !!$('#modal-box .cu-marker');
function showCustoms() {
  const html = customsHtml() + '<i class="cu-marker"></i>';
  if (customsShown()) { morph($('#modal-box'), html); hookImages(); } else openModal(html);
  $('#modal-box').style.width = '760px';
}
async function openCustoms() {
  state.customs = { loading: true };
  showCustoms();
  const r = await window.api.listCustomGames();
  state.customs = r && r.ok ? { games: r.games || [] } : { error: r ? r.message : 'Erreur inconnue.' };
  if (customsShown()) showCustoms();
}

// ======================================================================== modale
function openModal(html) { $('#modal-box').innerHTML = html; $('#modal').classList.remove('hidden'); hookImages(); }
function closeModal() {
  const wasOpen = !$('#modal').classList.contains('hidden');
  $('#modal').classList.add('hidden'); $('#modal-box').innerHTML = ''; $('#modal-box').style.width = ''; state.proposing = null;
  Object.assign(Draw, { mode: null, d: null, cur: null });
  if (wasOpen && state.pending && !isTyping()) { state.pending = false; setTimeout(render, 0); } // données arrivées pendant la fenêtre
}

// chronos des parties en direct
setInterval(() => {
  document.querySelectorAll('[data-glen]').forEach(el => { el.textContent = fmtGame(gameSecs(Number(el.dataset.gstart) || 0, Number(el.dataset.glen), Number(el.dataset.gat))); });
}, 1000);

// minuteur du coaching : mis à jour chaque seconde sans redessiner la page
setInterval(() => {
  const live = document.getElementById('live');
  if (!live || !live.dataset.ends) return;
  const left = Number(live.dataset.ends) - Date.now();
  const c = document.getElementById('live-clock');
  if (c) c.textContent = fmtClock(left);
  live.classList.toggle('warn', left <= 5 * 60000);
}, 1000);

// ======================================================================== infobulles
function showTip(el, e) {
  const t = $('#tooltip');
  t.textContent = el.dataset.tip;
  t.classList.remove('hidden');
  moveTip(e);
}
function moveTip(e) {
  const t = $('#tooltip');
  const x = Math.min(window.innerWidth - t.offsetWidth - 12, e.clientX + 14);
  const y = e.clientY + 16 + t.offsetHeight > window.innerHeight ? e.clientY - t.offsetHeight - 12 : e.clientY + 16;
  t.style.left = x + 'px'; t.style.top = y + 'px';
}
function hideTip() { const t = $('#tooltip'); if (t) t.classList.add('hidden'); }
document.addEventListener('mouseover', e => { const el = e.target.closest('[data-tip]'); if (el && el.dataset.tip) showTip(el, e); });
document.addEventListener('mousemove', e => { if (!$('#tooltip').classList.contains('hidden')) moveTip(e); });
document.addEventListener('mouseout', e => { const el = e.target.closest('[data-tip]'); if (el && !el.contains(e.relatedTarget)) hideTip(); });

// ======================================================================== actions
let objTimer = null;
async function saveObjectives() {
  const p = player();
  if (!p) return;
  const objectives = {};
  document.querySelectorAll('[data-obj]').forEach(i => {
    const k = i.dataset.obj;
    const v = objFromInput(k, i.value);
    const def = roleDefault(k, p.role);
    if (v !== null && (def === null || Math.abs(v - def) > 1e-6)) objectives[k] = v;
  });
  const r = await window.api.savePlayer({ id: p.id, objectives });
  if (r && r.data) state.data = r.data;
  toast(r && r.ok ? 'Objectifs enregistrés.' : (r && r.message) || 'Erreur', r && r.ok ? 'ok' : 'err', 1600);
}

document.addEventListener('click', async e => {
  if (!$('#login').classList.contains('hidden')) {
    const key = e.target.closest('[data-key]');
    if (key) { pressKey(key.dataset.key); return; }
    if (e.target.closest('[data-login="open"]')) { openCode(); return; }
    if (e.target.closest('[data-login="back"]') || (state.loginView === 'code' && !e.target.closest('.login-card'))) { backToWelcome(); return; }
    return;
  }
  if (e.target.id === 'modal') { closeModal(); return; }
  if (e.target.id === 'drawer-back') { closeDrawer(); return; }
  const el = e.target.closest('[data-action]');
  if (!el) return;
  if (el.closest('[data-stop]') && el.dataset.action === 'toggle-session') return;
  const a = el.dataset.action, id = el.dataset.id;
  const p = player();
  if (a.startsWith('c-')) { await Cours.click(el); if ($('#modal-box .dash-lire')) openLire(); return; } // « Lire ton ADC » ouvert depuis l'accueil
  switch (a) {
    case 'go': if (el.dataset.page === 'cours') state.cours = null; state.page = el.dataset.page; if (state.page !== 'parametres') state.settingsTab = state.settingsTab || 'joueur'; render(); $('#page').scrollTop = 0; if (state.page === 'analyses') window.api.refreshAnalyses(); break;
    case 'collapse': state.collapsed = !state.collapsed; try { localStorage.setItem('collapsed', state.collapsed ? '1' : '0'); } catch (err) { /* rien */ } render(); break;
    case 'logout': logout(); break;
    case 'upd-open': state.updMsg = ''; openModal(updModal()); $('#modal-box').style.width = 'min(560px, 94vw)'; pollUpd(); break;
    case 'adc-memo': openMemo(); break;
    case 'dash-memo': { const p = player(); state.memoRole = p ? p.role : null; state.memoRef = id || null; state.memoSort = null; state.memoQ = ''; chooseSkin(state.memoRef); openMemo(); break; }
    case 'dash-plan': state.bookWeek = 0; openPlanning(); break;
    case 'dash-lire': openLire(); break;
    case 'matchups-toggle': apply(await window.api.toggleMatchups(el.dataset.on === '1')); break;
    case 'maint-set': apply(await window.api.setMaintenance(el.dataset.on === '1')); break;
    case 'drill-undo': apply(await window.api.undoDrillHit()); break;
    case 'overlay-calib': apply(await window.api.calibrateOverlay()); break;
    case 'pov-share': apply(await window.api.povShare(el.dataset.v === '1')); break;
    case 'pov-stop': apply(await window.api.povStop()); break;
    case 'pov-resume': apply(await window.api.povResume()); break;
    case 'pov-perm': await window.api.povPerm(); break;
    case 'pov-open': apply(await window.api.povOpen(el.dataset.id)); break;
    case 'pov-open-game': apply(await window.api.povOpenGame(el.dataset.id)); break;
    case 'pov-audio': apply(await window.api.povAudio(el.dataset.v === '1')); break;
    case 'pov-all': apply(await window.api.povAll(el.dataset.v === '1')); break;
    case 'pov-mic': apply(await window.api.povMic(el.dataset.v === '1')); break;
    case 'pov-ranked': apply(await window.api.povRanked(el.dataset.v === '1', el.dataset.q || 'soloq')); break;
    case 'pov-borderless': apply(await window.api.povBorderless()); break;
    case 'vod-open': apply(await window.api.vodOpen(el.dataset.id)); break;
    case 'vod-folder': apply(await window.api.vodFolder(el.dataset.id)); break;
    case 'vod-delete': apply(await window.api.vodDelete(el.dataset.id)); break;
    case 'vod-send': openVodSend(el.dataset.id); break;
    case 'vod-send-go': {
      const ids = [...document.querySelectorAll('.vod-p:checked')].map(x => x.value);
      el.disabled = true;
      el.innerHTML = '<span class="spinner"></span> Préparation…';
      const r = await window.api.vodOffer({ vodId: el.dataset.id, playerIds: ids, all: !!($('#vod-all') && $('#vod-all').checked) });
      if (r && r.ok) closeModal();
      apply(r);
      break;
    }
    case 'vod-cancel': apply(await window.api.vodCancel(el.dataset.id)); break;
    case 'vod-accept': apply(await window.api.vodAccept(el.dataset.id)); break;
    case 'vod-refuse': apply(await window.api.vodRefuse(el.dataset.id)); break;
    case 'memo-sort': state.memoSort = el.dataset.v; memoAgain(); break;
    case 'memo-role': state.memoRole = el.dataset.v; state.memoRef = null; if (state.memoSort !== 'nom') state.memoSort = null; memoAgain(); break;
    case 'memo-q-clear': state.memoQ = ''; memoAgain(); break;
    case 'memo-ref': state.memoRef = state.memoRef === el.dataset.id ? null : el.dataset.id; chooseSkin(state.memoRef); memoAgain(); break;
    case 'memo-skin': chooseSkin(state.memoRef, true); memoAgain(); break;
    case 'open-stream': window.api.openExternal('https://www.twitch.tv/' + encodeURIComponent(el.dataset.v)); break;
    case 'st-lane': state.stLane = el.dataset.v; state.plSel = null; render(); break;
    case 'pl-sel': state.plSel = el.dataset.id; render(); break;
    case 'pl-open': state.stLane = el.dataset.v; state.plSel = el.dataset.id; state.page = 'streams'; render(); $('#page').scrollTop = 0; break;
    case 'mp-lane': state.mpLane = el.dataset.v; if ($('#modal').classList.contains('hidden') || !$('#modal-box .mp-list')) { openModal(memoProgressModal()); $('#modal-box').style.width = '820px'; } else { morph($('#modal-box'), memoProgressModal()); hookImages(); } break;
    case 'draft-pick': state.draftSel = id; state.draftStyle = null; state.draftPro = null; if (!inChampSelect()) state.draftQ = ''; render(); break;
    case 'draft-lane': state.draftLane = el.dataset.v; render(); break;
    case 'draft-style': state.draftStyle = Number(el.dataset.v) || 0; state.draftPro = null; render(); break;
    case 'draft-pro': state.draftPro = state.draftPro === id ? null : id; render(); break;
    case 'draft-pool': state.draftPool = el.dataset.v === '1'; render(); break;
    case 'upd-check': updCheck(); break;
    case 'upd-install': updInstall(); break;
    case 'open-player': state.playerId = id; state.page = 'dashboard'; state.metric = null; render(); $('#page').scrollTop = 0; break;
    case 'res-close': el.closest('.res-card').remove(); break;
    case 'res-see': {
      el.closest('.res-card').remove();
      state.playerId = id; state.page = 'parties';
      // partie jouée à un autre rôle : la page s'ouvre sur ce rôle pour qu'elle soit visible
      const pl = D().players.find(x => x.id === id), role = el.dataset.role;
      if (pl && role && state.gameRoles[id] !== 'all') state.gameRoles[id] = role === pl.role ? '' : role;
      render(); $('#page').scrollTop = 0; break;
    }
    case 'player-settings': state.playerId = id; state.page = 'parametres'; state.settingsTab = 'joueur'; render(); break;
    case 'period': state.period = el.dataset.v; render(); break;
    case 'metric': state.metric = el.dataset.metric; render(); break;
    case 'fr-open': {
      const r = ((D().analyses || {}).filmReports || []).find(x => String(x.id) === id);
      if (!r) break;
      openModal(`<div class="mo-head"><h2>${icon('file-text', 17)} Journal du tournage</h2><span class="muted small">${esc(gameNameOf(r.playerName))} · ${esc(r.label)} · ${dateTimeFr(r.at)}</span><span class="spacer"></span><button class="btn" data-action="fr-copy" data-id="${esc(String(r.id))}">${icon('copy', 14)} Copier</button><button class="icon-btn" data-action="close-modal">${icon('close', 18)}</button></div>
        <div class="note" style="margin:10px 0">${icon('alert', 14)} ${esc(r.error)}</div><pre class="fr-journal">${esc(r.journal)}</pre>`);
      $('#modal-box').style.width = 'min(980px, 94vw)';
      break;
    }
    case 'fr-copy': { const r = ((D().analyses || {}).filmReports || []).find(x => String(x.id) === id); if (r) copyText('Erreur : ' + r.error + '\n\n' + r.journal, 'Journal copié : colle-le dans ta conversation avec Claude.'); break; }
    case 'fr-done': { const r = await window.api.filmReportsDone([Number(id)]); if (r && r.ok === false) toast(r.message, 'err'); break; }
    case 'goal-add': {
      const p = player();
      const text = ($('#gl-text') || {}).value || '', kpi = ($('#gl-kpi') || {}).value || null, target = ($('#gl-target') || {}).value || '';
      state.goalForm = { text, kpi, target };
      if (!text.trim()) { toast('Écris l\'objectif.', 'err'); break; }
      const r = await window.api.addGoals(p.id, [{ text, kpi, target }], 'coach');
      if (r && r.ok) { state.goalForm = null; apply(r, 'Objectif ajouté : il est suivi sur les prochaines parties.'); } else toast(r ? r.message : 'Erreur', 'err');
      break;
    }
    case 'goal-done': case 'goal-reopen': { const r = await window.api.updateGoal(player().id, id, { status: a === 'goal-done' ? 'atteint' : 'actif' }); apply(r); break; }
    case 'goal-del': { if (!confirm('Supprimer cet objectif ?')) break; apply(await window.api.deleteGoal(player().id, id)); break; }
    case 'bilan-prepare': {
      const old = el.innerHTML; el.disabled = true; el.innerHTML = '<span class="spinner"></span> Préparation…';
      const r = await window.api.prepareBilan(player().id);
      if (r && r.ok) apply(r, 'Dossier du bilan prêt : demande à Claude « fais les bilans ».'); else { el.disabled = false; el.innerHTML = old; toast(r ? r.message : 'Erreur', 'err', 7000); }
      break;
    }
    case 'bilan-open': { const r = await window.api.openBilanFolder(player().id); if (r && r.ok === false) toast(r.message, 'err'); break; }
    case 'bilan-dismiss': { if (!confirm('Effacer ce bilan en préparation ?')) break; if (state.bilanEdit) delete state.bilanEdit[player().id]; apply(await window.api.dismissBilan(player().id)); break; }
    case 'bilan-send': {
      const p = player(), dr = D().bilanDrafts && D().bilanDrafts[p.id];
      if (!dr || !dr.draft) break;
      const text = ($('#bl-text') || {}).value || '';
      const goals = (dr.draft.objectifs || []).filter((g, i) => { const c = document.querySelector('[data-bl-goal="' + i + '"]'); return c && c.checked; });
      const r = await window.api.sendBilan(p.id, text, goals);
      if (r && r.ok) { if (state.bilanEdit) delete state.bilanEdit[p.id]; apply(r, 'Bilan envoyé à ' + gameNameOf(p.riotId) + (goals.length ? ' · ' + goals.length + ' objectif' + (goals.length > 1 ? 's' : '') + ' ajouté' + (goals.length > 1 ? 's' : '') + ' au suivi' : '') + '.'); } else toast(r ? r.message : 'Erreur', 'err');
      break;
    }
    case 'bilan-del': { e.preventDefault(); if (!confirm('Supprimer ce bilan (aussi chez le joueur) ?')) break; apply(await window.api.deleteBilan(player().id, id)); break; }
    case 'gfilter': state.gameFilter = el.dataset.v; render(); break;
    case 'grole': if (state.playerId) state.gameRoles[state.playerId] = el.dataset.v; render(); break;
    case 'game': openGame(id); break;
    case 'close-drawer': closeDrawer(); break;
    case 'gset': {
      let v = el.dataset.v;
      if (el.dataset.field === 'mental') v = Number(v);
      if (el.dataset.field === 'objectiveMet') v = v === '' ? null : v === 'true';
      setGameField(el.dataset.field, v);
      break;
    }
    case 'delete-game': {
      const g = D().games.find(x => x.matchId === id && x.playerId === state.playerId);
      if (g && confirm('Retirer cette partie des stats ? Elle ne sera plus récupérée.')) { closeDrawer(); apply(await window.api.deleteGame(g.matchId, g.playerId), 'Partie retirée.'); }
      break;
    }
    case 'toggle-session': state.sessionOpen = state.sessionOpen === id ? null : id; render(); break;
    case 'new-session': openModal(sessionForm()); $('#modal-box').style.width = '880px'; break;
    case 'edit-session': openModal(sessionForm(D().sessions.find(s => s.id === id))); $('#modal-box').style.width = '880px'; break;
    case 'seances-tab': state.seancesTab = el.dataset.v; render(); break;
    case 'ex-theme': state.exTheme = el.dataset.v; render(); break;
    case 'ex-roles': state.exAllRoles = !state.exAllRoles; render(); break;
    case 'ex-toggle': state.exOpen = state.exOpen === id ? null : id; render(); break;
    case 'report-open': {
      const s = D().sessions.find(x => x.id === id);
      if (s) { openModal(reportForm(s)); $('#modal-box').style.width = '760px'; }
      break;
    }
    case 'open-session': state.page = 'seances'; state.seancesTab = 'seances'; state.sessionOpen = id; render(); break;
    case 'delete-session': if (confirm('Supprimer cette séance ?')) apply(await window.api.deleteSession(id), 'Séance supprimée.'); break;
    case 'new-player': openModal(playerForm()); break;
    case 'edit-player': openModal(playerForm(D().players.find(x => x.id === id))); break;
    case 'delete-player': {
      const dp = D().players.find(x => x.id === id);
      if (!dp) break;
      openModal(`<h1>Supprimer ${esc(dp.riotId)} ?</h1>
        <div class="muted" style="margin-top:8px">Son profil, ses parties, ses rangs et ses séances seront effacés de l'app et du serveur. Son code d'accès ne fonctionnera plus. C'est définitif.</div>
        <div class="actions"><button class="btn ghost" data-action="close-modal">Annuler</button><button class="btn danger" data-action="confirm-delete" data-id="${dp.id}">${icon('trash', 15)} Supprimer définitivement</button></div>`);
      break;
    }
    case 'confirm-delete': closeModal(); if (state.playerId === id) state.playerId = null; apply(await window.api.deletePlayer(id), 'Joueur supprimé.'); break;
    case 'gen-code': { const r = await window.api.newCode(); if (r.ok) $('#code-input').value = r.code; break; }
    case 'toggle-code': state.showCodes[id] = !state.showCodes[id]; render(); break;
    case 'close-modal': closeModal(); break;
    case 'stab': state.settingsTab = el.dataset.v; render(); if (el.dataset.v === 'telephone') loadPhones(); break;
    case 'phone-code': { const r = await window.api.phoneCode(); if (r && r.ok) { state.phoneCode = r; render(); loadPhones(); } else apply(r); break; }
    case 'phone-revoke': { const r = await window.api.phoneRevoke(el.dataset.id); if (r && r.phones) state.phones = r.phones; apply(r); break; }
    case 'gen-pcode': { const r = await window.api.newCode(); if (r.ok) $('#pcode').value = r.code; break; }
    case 'save-pcode': if (p) apply(await window.api.savePlayer({ id: p.id, code: $('#pcode').value.trim() }), 'Code enregistré. Donne-le à ' + gameName(p) + '.'); break;
    case 'reset-objectives': if (p && confirm('Revenir aux objectifs du rôle pour ce joueur ?')) apply(await window.api.savePlayer({ id: p.id, objectives: {} }), 'Objectifs du rôle rétablis.'); break;
    case 'save-paxes': if (p) apply(await window.api.savePlayer({ id: p.id, axes: $('#paxes').value.split('\n').map(x => x.trim()).filter(Boolean) }), 'Axes enregistrés.'); break;
    case 'save-ccode': apply(await window.api.setCoachCode($('#ccode').value.trim()), 'Code coach changé.'); break;
    case 'save-key': { const r = await window.api.saveKey($('#key').value); apply(r); break; }
    case 'save-secret': { el.disabled = true; el.innerHTML = '<span class="spinner"></span>'; const r = await window.api.saveCloudSecret($('#csecret').value); apply(r); break; }
    case 'check-cloud': { el.disabled = true; el.innerHTML = '<span class="spinner"></span> Vérification…'; apply(await window.api.checkCloud()); break; }
    case 'save-tobj': {
      const objectives = JSON.parse(JSON.stringify(D().settings.objectives));
      document.querySelectorAll('[data-tobj]').forEach(i => { objectives[i.dataset.tobj][i.dataset.role] = i.value === '' ? null : Number(i.value); });
      apply(await window.api.saveSettings({ objectives }), 'Objectifs par défaut enregistrés.');
      break;
    }
    case 'save-axes': apply(await window.api.saveSettings({ axes: $('#axes').value.split('\n').map(x => x.trim()).filter(Boolean) }), 'Axes par défaut enregistrés.'); break;
    case 'invite': { const ip = D().players.find(x => x.id === id); if (ip) copyText(inviteText(ip), 'Invitation copiée : colle-la à ' + gameName(ip) + ' (Discord, SMS…).'); break; }
    case 'copy-links': copyText(linksText(), 'Liens de téléchargement copiés.'); break;
    case 'ext': window.api.openExternal(el.dataset.url); break;
    case 'book-week': state.bookWeek = Number(el.dataset.v); if (!$('#modal').classList.contains('hidden') && state.proposing) openProposeModal(state.proposing); else if ($('#modal-box .dash-plan')) openPlanning(); else render(); break;
    case 'slot-free': {
      const t = Number(el.dataset.t);
      openModal(`<h1>Réserver ce créneau ?</h1><div class="sub" style="margin:8px 0 0">${esc(slotText(t))} (1 h, heure de Paris).</div>
        <div class="muted small">Ton coach doit accepter : tu verras sa réponse ici. S'il n'est pas disponible, il te proposera un autre horaire.</div>
        <div class="actions"><button class="btn ghost" data-action="close-modal">Annuler</button><button class="btn primary" data-action="bk" data-act="demander" data-t="${t}">${icon('calendar', 15)} Demander ce créneau</button></div>`);
      break;
    }
    case 'slot-mine': {
      const b = (BK().mine || []).find(x => x.id === id);
      if (!b) break;
      openModal(`<h1>${esc(slotText(bSlot(b)))}</h1><div class="row" style="margin:10px 0"><span class="chip ${BK_CHIP[b.status] || ''}">${esc(BK_LABEL[b.status])}</span></div>
        <div class="actions">${b.status === 'proposee' ? `<button class="btn" data-action="bk" data-act="refuser_proposition" data-id="${b.id}">Refuser</button><button class="btn primary" data-action="bk" data-act="accepter_proposition" data-id="${b.id}">Accepter cet horaire</button>`
          : `<button class="btn ghost" data-action="close-modal">Fermer</button>${b.status === 'en_attente' || b.status === 'acceptee' ? `<button class="btn danger" data-action="bk" data-act="annuler" data-id="${b.id}">Annuler la réservation</button>` : ''}`}</div>`);
      break;
    }
    case 'bk-propose': state.bookWeek = 0; openProposeModal(id); break;
    case 'slot-propose': {
      const t = Number(el.dataset.t);
      state.proposing = null;
      closeModal();
      apply(await window.api.booking('proposer', id, new Date(t).toISOString()), 'Nouvel horaire proposé : ' + slotText(t) + '.');
      break;
    }
    case 'bk': {
      const act = el.dataset.act;
      const start = el.dataset.t ? new Date(Number(el.dataset.t)).toISOString() : undefined;
      if (act === 'annuler' && !confirm('Annuler cette réservation ?')) break;
      if (act === 'terminer' && !confirm('Terminer le coaching maintenant ?')) break;
      el.disabled = true;
      const msg = { demander: 'Demande envoyée à ton coach.', accepter: 'Créneau accepté.', annuler: 'Réservation annulée.', accepter_proposition: 'Horaire accepté.', refuser_proposition: 'Horaire refusé : tu peux choisir un autre créneau.', demarrer: 'Coaching démarré.', terminer: 'Coaching terminé.' }[act];
      closeModal();
      apply(await window.api.booking(act, id, start), msg);
      break;
    }
    case 'moments': openMoments(id); break;
    case 'mo-sel': if (state.moments && state.moments.data) { state.moments.sel = Number(el.dataset.v); state.moments.focus = null; state.moments.pendingDrawing = null; showMoments(); } break;
    case 'an-seek': { // « 6:10 » cité dans un message
      const S = state.moments;
      if (!S || !S.data) break;
      const t = Number(el.dataset.t);
      const c = (S.data.clips || []).find(x => t >= x.start - 1 && t <= x.end + 1);
      if (!c) { toast('Pas de vidéo filmée à ' + mmss(t * 1000) + ' : regarde la carte du moment le plus proche.', 'err', 5000); break; }
      const v = $('.mo-video video');
      if (v && v.dataset.file === c.file) { drawClose(); v.currentTime = Math.max(0, videoAt(c, t) - 1); v.play().catch(() => {}); break; }
      S.focus = t; S.pendingDrawing = null; showMoments();
      break;
    }
    case 'an-draw': {
      const S = state.moments, v = $('.mo-video video');
      if (!S || !v || !S.data) break;
      const c = (S.data.clips || []).find(x => x.file === v.dataset.file);
      if (!c || !v.videoWidth) { toast('La vidéo n\'est pas encore chargée.', 'err'); break; }
      drawOpen({ file: c.file, v: Math.round(v.currentTime * 10) / 10, g: Math.round(gameAt(c, v.currentTime) * 10) / 10, w: v.videoWidth, h: v.videoHeight, shapes: [] }, 'edit');
      break;
    }
    case 'draw-tool': Draw.tool = el.dataset.v; if ($('.an-drawbar') && Draw.mode === 'edit') $('.an-drawbar').innerHTML = drawBarHtml(); break;
    case 'draw-color': Draw.color = el.dataset.v; if ($('.an-drawbar') && Draw.mode === 'edit') $('.an-drawbar').innerHTML = drawBarHtml(); break;
    case 'draw-undo': if (Draw.d) { Draw.d.shapes.pop(); drawPaint(); } break;
    case 'draw-close': drawClose(); break;
    case 'draw-attach': {
      const S = state.moments;
      if (!S || !Draw.d) break;
      if (!Draw.d.shapes.length) { toast('Dessine d\'abord une flèche, un cercle ou un trait sur l\'image.', 'err'); break; }
      S.drawing = JSON.parse(JSON.stringify(Draw.d));
      drawClose();
      updateAnalysisParts();
      if ($('#an-text')) $('#an-text').focus();
      break;
    }
    case 'an-draw-drop': if (state.moments) { state.moments.drawing = null; updateAnalysisParts(); } break;
    case 'an-drawing': { // voir le dessin d'un message
      const S = state.moments;
      const c = S && S.analysis && S.analysis.comments.find(x => String(x.id) === el.dataset.cid);
      const d = c && c.drawing;
      if (!d) break;
      if (!(S.data.clips || []).some(x => x.file === d.file)) { toast('La vidéo de ce dessin n\'est plus disponible.', 'err'); break; }
      const v = $('.mo-video video');
      if (v && v.dataset.file === d.file && v.readyState >= 1) {
        drawClose();
        v.pause();
        if (Math.abs(v.currentTime - d.v) < 0.05) drawOpen(d, 'view');
        else { v.addEventListener('seeked', () => drawOpen(d, 'view'), { once: true }); v.currentTime = d.v; }
        break;
      }
      S.focus = d.g; S.pendingDrawing = d; showMoments();
      break;
    }
    case 'an-goals': { const S = state.moments; if (!S) break; S.goalsOpen = !S.goalsOpen; if (S.goalsOpen) S.goalRows = null; showMoments(); break; }
    case 'an-goals-save': {
      const S = state.moments;
      if (!S || !S.goalRows) break;
      const goals = S.goalRows.filter(r => r.on && String(r.text || '').trim()).map(r => ({ text: r.text, kpi: r.kpi || null, target: r.target }));
      if (!goals.length) { toast('Coche au moins une priorité à suivre.', 'err'); break; }
      const r = await window.api.addGoals(S.analysis.playerId, goals, 'analyse', S.analysis.id);
      if (!r || !r.ok) { toast(r ? r.message : 'Erreur', 'err', 6000); break; }
      if (r.data) state.data = r.data;
      state.pending = true; // le tableau de bord sera redessiné à la fermeture de la fenêtre
      S.goalsOpen = false;
      if ($('#an-goals-box')) $('#an-goals-box').remove();
      toast(goals.length + ' objectif' + (goals.length > 1 ? 's' : '') + ' ajouté' + (goals.length > 1 ? 's' : '') + ' au tableau de bord de ' + gameNameOf(S.playerName) + ' : suivi automatique sur ses prochaines parties.', 'ok', 6000);
      break;
    }
    case 'analysis-open': openAnalysis(id); break;
    case 'mo-send': if (state.moments && state.moments.data) { const S = state.moments; S.mode = 'send'; S.sendLabel = $('.mo-head .muted') ? $('.mo-head .muted').textContent : ''; showMoments(); } break;
    case 'mo-back': if (state.moments) { state.moments.mode = 'moments'; showMoments(); } break;
    case 'mo-screen-settings': window.api.openScreenSettings(state.moments && state.moments.perm); break;
    case 'mo-journal': { const r = await window.api.showJournal(); if (r && r.ok === false) toast(r.message, 'err'); break; }
    case 'mo-relaunch': window.api.relaunch(); break;
    case 'mo-lolpath': {
      const S = state.moments;
      const r = await window.api.setLolPath($('#mo-lolpath').value);
      if (!r || !r.ok) { toast(r ? r.message : 'Erreur inconnue.', 'err'); break; }
      S.lol = r.lol;
      toast(r.lol.found ? 'League of Legends trouvé.' : 'Toujours introuvable à cet emplacement : vérifie le dossier d\'installation.', r.lol.found ? 'ok' : 'err', 6000);
      showMoments();
      break;
    }
    case 'send-go': {
      const S = state.moments;
      if (!S || S.mode !== 'send' || S.sstatus) break;
      const picks = sendPicks();
      if (!picks.length) { toast('Coche au moins une vidéo.', 'err'); break; }
      S.sstatus = 'Préparation de l\'envoi…';
      S.sprogress = 0.02;
      showMoments();
      const r = await window.api.sendAnalysis(S.matchId, picks, S.sendDraft.note);
      if (!r || !r.ok) { S.sstatus = null; showMoments(); toast(r ? r.message : 'Erreur inconnue.', 'err', 9000); }
      break;
    }
    case 'an-send': {
      const S = state.moments;
      const text = $('#an-text') ? $('#an-text').value.trim() : '';
      if (!S || !S.analysis || (!text && !S.drawing)) break;
      el.disabled = true;
      const mo = S.sel >= 0 ? S.data.moments[S.sel] : null;
      const r = await window.api.commentAnalysis(S.analysis.id, mo ? mo.t : null, text, S.drawing || null);
      el.disabled = false;
      if (!r || !r.ok) { toast(r ? r.message : 'Erreur inconnue.', 'err', 7000); break; }
      S.drafts[S.sel] = '';
      S.drawing = null;
      if (S.fromClaude) S.fromClaude[S.sel] = false;
      setAnalysis(r);
      updateAnalysisParts();
      break;
    }
    case 'an-delete': {
      const id = el.dataset.id;
      const a = D().analyses && D().analyses.list.find(x => x.id === id);
      const pl = a && (D().players || []).find(p => p.id === a.playerId);
      if (!id || !confirm('Supprimer l\'analyse' + (a ? ' « ' + a.label + ' »' + (pl ? ' de ' + gameNameOf(pl.riotId) : '') : '') + ' ?\n\nLa discussion et les vidéos sont effacées, pour toi et pour le joueur. C\'est définitif.')) break;
      const S = state.moments;
      const inside = !!(S && S.analysis && S.analysis.id === id && momentsOpen());
      if (inside) S.deleting = true;
      el.disabled = true;
      const r = await window.api.deleteAnalysis(id);
      if (!r || !r.ok) { el.disabled = false; if (inside) S.deleting = false; toast(r ? r.message : 'Erreur inconnue.', 'err', 9000); break; }
      if (inside) closeModal();
      apply(r, 'Analyse supprimée : elle disparaît aussi chez le joueur.');
      break;
    }
    case 'custom-open': openCustoms(); break;
    case 'drill-start': {
      el.disabled = true;
      const r = await window.api.startDrill({ id: el.dataset.id, target: el.dataset.target, join: el.dataset.join === '1' });
      if (r && r.ok) { state.data = r.data; if (state.page !== 'entrainement') { state.page = 'entrainement'; $('#page').scrollTop = 0; } render(); } else apply(r);
      break;
    }
    case 'drill-stop': apply(await window.api.stopDrill()); break;
    case 'custom-add': {
      const C = state.customs;
      if (!C || !C.games || C.adding) break;
      const id = Number(el.dataset.id);
      C.adding = id;
      showCustoms();
      const r = await window.api.addCustomGame(id);
      C.adding = null;
      if (!r || !r.ok) { toast(r ? r.message : 'Erreur inconnue.', 'err', 9000); showCustoms(); break; }
      const g = C.games.find(x => x.gameId === id);
      if (g) g.added = true;
      state.data = r.data;
      render();
      showCustoms();
      toast(r.moments ? 'Partie ajoutée avec ses moments clés : elle est dans « Parties ».' : 'Partie ajoutée (sans moments clés : le client LoL n\'a pas donné sa chronologie).', 'ok', 7000);
      break;
    }
    case 'an-ai-clear': {
      const S = state.moments;
      if (!S || !S.analysis) break;
      const mo = S.sel >= 0 ? S.data.moments[S.sel] : null;
      S.drafts[S.sel] = '';
      S.drawing = null;
      if (S.fromClaude) S.fromClaude[S.sel] = false;
      window.api.claudeDismiss(S.analysis.id, mo ? mo.t : null);
      updateAnalysisParts();
      break;
    }
    case 'claude-folder': {
      const r = await window.api.openClaudeFolder();
      if (r && !r.ok) toast(r.message, 'err', 7000);
      break;
    }
    case 'an-close': {
      const S = state.moments;
      if (!S || !S.analysis || !confirm('Terminer l\'analyse ? La discussion sera fermée. Le joueur pourra exporter les vidéos et le débrief sur son ordinateur ; l\'analyse sera alors supprimée du serveur (sans export, vidéos effacées 7 jours après).')) break;
      const r = await window.api.closeAnalysis(S.analysis.id);
      if (!r || !r.ok) { toast(r ? r.message : 'Erreur inconnue.', 'err', 7000); break; }
      setAnalysis(r);
      showMoments();
      toast('Analyse terminée : le joueur est prévenu.', 'ok');
      break;
    }
    case 'an-export': {
      const S = state.moments;
      if (!S || !S.analysis || S.xstatus) break;
      S.xstatus = 'Préparation de l\'export…';
      S.xprogress = 0.02;
      showMoments();
      const r = await window.api.exportAnalysis(S.analysis.id);
      if (r && r.canceled) { S.xstatus = null; showMoments(); break; }
      if (!r || !r.ok) { S.xstatus = null; showMoments(); toast(r ? r.message : 'Erreur inconnue.', 'err', 9000); break; }
      closeModal();
      state.page = 'analyses';
      render();
      toast('Analyse exportée (' + r.files + ' vidéo' + (r.files > 1 ? 's' : '') + ' + débrief) dans « ' + r.dir + ' ». Elle est supprimée de l\'app.', 'ok', 12000);
      break;
    }
    case 'mo-view': if (state.moments) { state.moments.view = el.dataset.v; state.moments.focus = null; showMoments(); } break;
    case 'mo-film': {
      const S = state.moments, p = player();
      if (!S || !p) break;
      S.vstatus = 'Préparation…';
      S.vprogress = 0.01;
      S.vcancel = false;
      S.perm = null;
      S.verror = null;
      showMoments();
      const r = await window.api.recordVideos(p.id, S.matchId);
      if (!r || !r.ok) {
        S.vstatus = null;
        if (r && /^(ECRAN|ACCES):/.test(r.message)) { S.perm = /^ACCES/.test(r.message) ? 'acces' : 'ecran'; showMoments(); break; }
        const g = await window.api.getMoments(p.id, S.matchId);
        if (g && g.ok) S.lol = g.lol;
        showMoments();
        toast(r ? r.message : 'Erreur inconnue.', 'err', 9000);
      }
      break;
    }
    case 'mo-film-cancel': {
      const S = state.moments, p = player();
      if (!S || !p || S.vcancel) break;
      S.vcancel = true;
      S.vstatus = 'Annulation…';
      showMoments();
      const r = await window.api.cancelVideos(p.id, S.matchId);
      if (r && r.ok === false) { S.vcancel = false; toast(r.message, 'err'); showMoments(); }
      else if (r && r.none) { S.vcancel = false; S.vstatus = null; showMoments(); }
      break;
    }
    case 'mo-unfilm': {
      const S = state.moments, p = player();
      if (!S || !p || !confirm('Supprimer les vidéos de cette partie ?')) break;
      const d = await window.api.deleteVideos(p.id, S.matchId);
      if (d && d.ok === false) { toast(d.message, 'err'); break; }
      const r = await window.api.getMoments(p.id, S.matchId);
      if (r && r.ok) Object.assign(S, { data: r.moments, view: 'carte' });
      showMoments();
      break;
    }
    case 'mo-copy': if (state.moments && state.moments.text) copyText(state.moments.text, 'Dossier de la partie copié : colle-le dans ta conversation avec Claude.'); break;
    case 'live-refresh': { el.disabled = true; el.innerHTML = '<span class="spinner"></span> Vérification…'; apply(await window.api.refreshLive()); break; }
    case 'save-lolpath': apply(await window.api.saveSettings({ lolPath: $('#lolpath').value }), 'Emplacement enregistré.'); break;
    case 'export': { const r = await window.api.exportBackup(); if (r.ok) toast(r.message); break; }
    case 'import': if (confirm('Remplacer toutes les données par la sauvegarde ?')) apply(await window.api.importBackup()); break;
  }
});

document.addEventListener('change', async e => {
  const el = e.target;
  if (Cours.change(e)) return;
  if (el.dataset.change === 'send-pick' && state.moments && state.moments.sendDraft) {
    const P = state.moments.sendDraft.picks;
    P[el.dataset.file] = Object.assign(P[el.dataset.file] || {}, { on: el.checked });
    el.closest('.sd-card').classList.toggle('off', !el.checked);
    if ($('#sd-total')) $('#sd-total').textContent = sendTotal();
    return;
  }
  if (el.dataset.change === 'goal-kpi') { // cible proposée : l'objectif du joueur pour cet indicateur
    const p = player(), t = $('#gl-target'), k = el.value || null;
    state.goalForm = Object.assign(state.goalForm || {}, { kpi: k });
    if (t && !t.value.trim() && k) { const v = Stats.goalTarget(D(), p, k); if (v !== null) { t.value = String(v).replace('.', ','); state.goalForm.target = t.value; } }
    return;
  }
  if (el.dataset.change === 'player') { state.playerId = el.value; state.metric = null; state.sessionOpen = null; closeDrawer(true); render(); return; }
  if (el.dataset.change === 'card') {
    const p = player();
    const cards = settingsOf(p).cards.slice();
    cards[Number(el.dataset.i)] = el.value;
    apply(await window.api.savePlayer({ id: p.id, cards }), 'Carte modifiée.');
    return;
  }
  if (el.dataset.setting) { apply(await window.api.saveSettings({ [el.dataset.setting]: Number(el.value) }), 'Réglage enregistré.'); return; }
  if (el.dataset.gfield) {
    const v = el.dataset.gfield === 'lpDelta' ? (el.value === '' ? null : Number(el.value)) : el.value;
    await setGameField(el.dataset.gfield, v);
    toast('Enregistré.', 'ok', 1200);
  }
});

document.addEventListener('input', e => {
  const el = e.target;
  if (Cours.input(e)) return;
  if (el.dataset.input === 'q') { state.q = el.value; render(); return; }
  if (el.dataset.input === 'memoq') { state.memoQ = el.value; memoAgain(); return; }
  if (el.dataset.input === 'draftq') { state.draftQ = el.value; render(); return; }
  if (el.id === 'an-text' && state.moments && state.moments.drafts) { state.moments.drafts[state.moments.sel] = el.value; return; }
  if (el.dataset.gr !== undefined && state.moments && state.moments.goalRows) {
    const r = state.moments.goalRows[Number(el.dataset.gr)];
    if (!r) return;
    const f = el.dataset.gf;
    if (f === 'on') r.on = el.checked;
    else if (f === 'kpi') {
      r.kpi = el.value || null;
      const pl = (D().players || []).find(x => x.id === state.moments.analysis.playerId);
      const t = document.querySelector('[data-gr="' + el.dataset.gr + '"][data-gf="target"]');
      const v = pl ? Stats.goalTarget(D(), pl, r.kpi) : null;
      r.target = v; if (t) t.value = v === null ? '' : String(v).replace('.', ',');
    } else { r[f] = el.value; if (f === 'text' && el.value.trim()) { r.on = true; const cb = document.querySelector('[data-gr="' + el.dataset.gr + '"][data-gf="on"]'); if (cb) cb.checked = true; } }
    return;
  }
  if (el.id === 'bl-text') { (state.bilanEdit || (state.bilanEdit = {}))[el.dataset.pid] = el.value; return; }
  if (el.id === 'gl-text' || el.id === 'gl-target') { state.goalForm = Object.assign(state.goalForm || {}, { [el.id === 'gl-text' ? 'text' : 'target']: el.value }); return; }
  if (el.dataset.input === 'send-c' && state.moments && state.moments.sendDraft) {
    const P = state.moments.sendDraft.picks;
    P[el.dataset.file] = Object.assign(P[el.dataset.file] || {}, { comment: el.value });
    return;
  }
  if (el.dataset.input === 'send-note' && state.moments && state.moments.sendDraft) { state.moments.sendDraft.note = el.value; return; }
  if (el.dataset.obj) {
    const p = player();
    const v = objFromInput(el.dataset.obj, el.value);
    const def = roleDefault(el.dataset.obj, p && p.role);
    el.classList.toggle('custom', v !== null && (def === null || Math.abs(v - def) > 1e-6));
    clearTimeout(objTimer);
    objTimer = setTimeout(saveObjectives, 700);
  }
});

document.addEventListener('submit', async e => {
  e.preventDefault();
  const formId = e.target.getAttribute('id'); // un champ nommé « id » masquerait form.id
  const f = Object.fromEntries(new FormData(e.target).entries());
  if (formId === 'player-form' || formId === 'profile-form') {
    const riotId = String(f.riotId || '').trim();
    if (!/^[^#]+#[^#]+$/.test(riotId)) return toast('Le pseudo doit être au format Nom#TAG.', 'err');
    if (f.code && !/^\d{4}$/.test(f.code)) return toast('Le code doit faire 4 chiffres.', 'err');
    const isNew = !f.pid;
    const p = { riotId, region: f.region, role: f.role, startDate: f.startDate, rankStart: f.rankStart, rankTarget: f.rankTarget, goal: f.goal };
    if ('smurfs' in f) p.smurfs = f.smurfs;
    if (f.code) p.code = f.code;
    if (!isNew) {
      p.id = f.pid;
      const cur = D().players.find(x => x.id === f.pid);
      const accountChanged = cur && (riotId.toLowerCase() !== String(cur.riotId).toLowerCase() || f.region !== cur.region);
      if (accountChanged && !confirm(`Changer de compte Riot pour ce joueur ?\n\nLes parties déjà récupérées pour ${cur.riotId} seront effacées, puis celles de ${riotId} seront téléchargées. Ses séances sont gardées.`)) return;
    }
    const r = await window.api.savePlayer(p);
    if (r && r.ok) {
      closeModal();
      state.playerId = r.id;
      if (isNew) { state.page = 'dashboard'; state.metric = null; }
      apply(r, isNew ? 'Joueur ajouté : ses parties arrivent dans un instant.' : 'Joueur enregistré.');
    } else toast(r ? r.message : 'Erreur', 'err', 5000);
  }
  if (formId === 'report-form') {
    const data = { ex: {} };
    for (const [k, v] of Object.entries(f)) {
      const [kind, a, b] = k.split('|');
      if (kind === 'g') data[a] = v;
      if (kind === 'f') (data.ex[a] = data.ex[a] || {})[b] = v;
    }
    // nombres et temps
    for (const [exId, vals] of Object.entries(data.ex)) {
      const ex = Exercises.byId(exId);
      for (const fd of (ex ? ex.fields : [])) {
        const v = vals[fd.k];
        if (v === undefined || v === '') { delete vals[fd.k]; continue; }
        if (fd.type === 'number' || fd.type === 'score') vals[fd.k] = Number(String(v).replace(',', '.'));
        if (fd.type === 'time' && Exercises.secs(v) === null) return toast('« ' + fd.label + ' » : écris un temps comme 3:25.', 'err');
      }
    }
    if (data.ressenti !== undefined && data.ressenti !== '') data.ressenti = Number(data.ressenti);
    const r = await window.api.saveReport(f.sid, data);
    if (r && r.ok) { closeModal(); apply(r, 'Fiche enregistrée : ton coach la verra.'); } else toast(r ? r.message : 'Erreur', 'err', 5000);
    return;
  }
  if (formId === 'session-form') {
    const s = { playerId: state.playerId };
    for (const [k, v] of Object.entries(f)) if (!k.includes('|')) s[k] = v;
    s.id = f.sid || undefined;
    delete s.sid;
    s.exercises = Exercises.LIST.filter(x => f['ex|' + x.id]).map(x => {
      let target = String(f['ext|' + x.id] === undefined ? '' : f['ext|' + x.id]).trim().replace(',', '.');
      if (target !== '' && !(x.target && x.target.type === 'time') && !isNaN(Number(target))) target = Number(target);
      return { id: x.id, target, note: String(f['exn|' + x.id] || '').trim() };
    });
    const badTime = s.exercises.find(e => { const x = Exercises.byId(e.id); return x.target && x.target.type === 'time' && e.target !== '' && Exercises.secs(e.target) === null; });
    if (badTime) return toast('Cible de « ' + Exercises.byId(badTime.id).title + ' » : écris un temps comme 3:30.', 'err');
    s.target = s.target === '' ? '' : Number(s.target);
    const r = await window.api.saveSession(s);
    if (r && r.ok) { closeModal(); apply(r, 'Séance enregistrée.'); } else toast(r ? r.message : 'Erreur', 'err');
  }
});

document.addEventListener('keydown', e => {
  if (!$('#login').classList.contains('hidden')) {
    if (state.loginView === 'welcome') {
      if (/^\d$/.test(e.key)) { state.loginView = 'code'; state.wlOut = false; pressKey(e.key); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCode(); }
      return;
    }
    if (/^\d$/.test(e.key)) pressKey(e.key);
    else if (e.key === 'Backspace') pressKey('back');
    else if (e.key === 'Escape') backToWelcome();
    return;
  }
  if (e.key === 'Escape') { if (!$('#modal').classList.contains('hidden')) closeModal(); else closeDrawer(); }
});

// nouvelles données venues du processus principal (synchro, serveur) : rafraîchir sans gêner la saisie
document.addEventListener('focusout', () => { if (state.pending) setTimeout(() => { if (!isTyping() && state.pending) { state.pending = false; render(); } }, 50); });
window.api.onAlert(a => toast(a.title + ' — ' + a.body, 'ok', 9000));
// Fin de partie (coach) : pop-up qui reste jusqu'à ce qu'on la ferme ; 3 au plus, la plus récente en haut
function resultCard(r) {
  const offRole = p => { const pl = ((D() && D().players) || []).find(x => x.id === p.playerId); return !!(p.role && pl && pl.role && p.role !== pl.role); };
  const verdict = p => (r.remake ? 'Partie annulée' : p.win ? 'Victoire' : 'Défaite');
  const kind = r.remake ? 'remake' : r.players.every(p => p.win) ? 'win' : r.players.every(p => !p.win) ? 'loss' : 'mixed';
  const mins = Math.round(r.duration / 60);
  const rows = r.players.map(p => `<div class="res-row">
      <div class="res-champ">${img(p.champion, 'res-img') || '<span class="res-img"></span>'}</div>
      <div class="res-main">
        <div class="res-who"><b class="res-verdict ${r.remake ? '' : p.win ? 'ok' : 'ko'}">${verdict(p)}</b> · ${esc(p.name)}${p.smurf ? ` <span class="faint">(smurf ${esc(p.smurf)})</span>` : ''}</div>
        <div class="res-kda"><b>${p.k}</b> / <b class="res-d">${p.d}</b> / <b>${p.a}</b><span class="muted">${champ(p.champion)}</span></div>
        <div class="faint tiny">KDA ${p.kda === null ? 'parfait' : String(p.kda).replace('.', ',')} · ${p.cs} CS · ${mins} min${offRole(p) ? ` · ${esc(p.role)} (hors rôle)` : ''}</div>
      </div>
      <button class="btn sm" data-action="res-see" data-id="${esc(p.playerId)}" data-role="${esc(p.role || '')}">Voir ses parties</button>
    </div>`).join('');
  return `<div class="res-head">${icon(kind === 'loss' ? 'flat' : 'trophy', 16)}<b>Partie terminée</b><span class="spacer"></span><button class="icon-btn" data-action="res-close" aria-label="Fermer">${icon('close', 15)}</button></div>${rows}`;
}
function showResult(r) {
  let box = document.getElementById('results');
  if (!box) { box = document.createElement('div'); box.id = 'results'; document.body.appendChild(box); }
  const card = document.createElement('div');
  card.className = 'res-card ' + (r.remake ? 'remake' : r.players.every(p => p.win) ? 'win' : r.players.every(p => !p.win) ? 'loss' : 'mixed');
  card.innerHTML = resultCard(r);
  box.prepend(card);
  while (box.children.length > 3) box.lastChild.remove();
}
window.api.onLiveResult(r => { if (isCoach()) showResult(r); }); // jamais chez un joueur
// sélection des champions : reçue seule (toutes les 2 s au plus) ; la page s'ouvre une fois par sélection
// streams des pros : la liste en live change (au plus toutes les 4 min)
window.api.onStreams(v => {
  if (!state.data || state.data.locked) return;
  state.data.streams = v;
  if (['accueil', 'streams'].includes(state.page) && !isTyping() && $('#modal').classList.contains('hidden')) render();
});
// pros en direct (1.6.72) : reçus de l'app du coach toutes les 2 min (joueur relié)
window.api.onProsLive(v => {
  if (!state.data || state.data.locked) return;
  state.data.prosLive = v;
  if (['accueil', 'streams'].includes(state.page) && !isTyping() && $('#modal').classList.contains('hidden')) render();
});
// aperçus des streams : rafraîchis toutes les 2 min (Twitch les renouvelle toutes les quelques minutes)
setInterval(() => { if (state.data && ['accueil', 'streams'].includes(state.page) && (STREAMS().live || []).length && !isTyping() && $('#modal').classList.contains('hidden')) render(); }, 120000);
window.api.onChampSelect(st => {
  if (!state.data || state.data.locked) return;
  const was = inChampSelect();
  state.data.champSelect = st;
  syncStreamPlayers();
  if (st && st.cs && st.since && state.draftSince !== st.since) {
    state.draftSince = st.since; state.draftSel = null; state.draftStyle = null; state.draftPro = null; state.draftQ = '';
    state.page = 'draft';
    closeModal(); render(); $('#page').scrollTop = 0;
    return;
  }
  if (state.page === 'draft' && $('#modal').classList.contains('hidden')) render();
  else if (was !== inChampSelect()) renderSidebar();
});
window.api.onData(d => {
  state.data = d;
  analysisLiveUpdate();
  if (memoIsOpen()) openMemo(); // Counterpicks ouverts : ils suivent le chargement des matchups
  if (isTyping() || !$('#modal').classList.contains('hidden')) { state.pending = true; if (!$('#app').classList.contains('hidden')) renderSidebar(); return; }
  render();
});

(async function init() {
  state.data = await window.api.getData();
  // redémarrage après une mise à jour : on rouvre la même page
  const ui = state.data && state.data.resumeUi;
  if (ui) Object.assign(state, { page: ui.page || 'accueil', playerId: ui.playerId || null, settingsTab: ui.settingsTab || 'joueur', period: ui.period || '20' });
  render();
  // décompte quand l'écran de code est bloqué après trop d'essais
  setInterval(async () => { if (D() && D().locked && D().blockedMs) { state.data = await window.api.getData(); renderLogin(); } }, 1000);
})();
