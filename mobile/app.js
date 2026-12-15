// Coaching LoL mobile (1.6.86) : la web app du coach sur iPhone. Elle regarde les écrans en direct de ses joueurs
// (comme la fenêtre « Écrans en direct » de l'app Mac : image et son en direct d'ordinateur à téléphone, WebRTC)
// et les pros en direct (envoyés par l'app Mac). Le téléphone a son propre jeton, relié par un code du Mac :
// jamais le code ni la clé du coach. Aucune dépendance : un fichier, sans compilation.
'use strict';
(function () {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const VERSION = '1.6.86';

  // adresse du serveur et clé publique (publiques par conception) ; en test (fichier local) : ?api=…&key=…
  const local = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const qs = new URLSearchParams(location.search);
  const CFG = Object.assign({}, window.CLOL_CONFIG || {}, local && qs.get('api') ? { url: qs.get('api'), key: qs.get('key') || 'test' } : {});
  const RTC = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
  const LS = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { /* navigation privée */ } }
  };
  const S = { token: LS.get('clol-tel'), vid: LS.get('clol-tel-v'), label: '', players: {}, tab: 'joueurs', live: [], liveAt: 0, liveErr: '', view: null, pros: null, prosAt: 0, prosErr: '', role: null, proSel: null, dd: null, unpairMsg: '', confirmUnpair: false };
  window.__CLOL = S; // tests

  const svg = (d, s = 20, w = 2) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    eye: s => svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', s),
    radio: s => svg('<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4"/><path d="M7.8 16.2a6 6 0 0 1 0-8.4"/>', s),
    trophy: s => svg('<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2z"/>', s),
    gear: s => svg('<circle cx="12" cy="12" r="3"/><path d="M12 2v3"/><path d="M12 19v3"/><path d="M2 12h3"/><path d="M19 12h3"/><path d="m4.9 4.9 2.1 2.1"/><path d="m17 17 2.1 2.1"/><path d="m4.9 19.1 2.1-2.1"/><path d="m17 7 2.1-2.1"/>', s),
    back: s => svg('<path d="m15 18-6-6 6-6"/>', s),
    grid: s => svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>', s),
    vol: s => svg('<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>', s),
    mute: s => svg('<path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="m22 9-6 6M16 9l6 6"/>', s),
    pen: s => svg('<path d="M12 20h9"/><path d="M16.4 3.6a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z"/>', s),
    undo: s => svg('<path d="M3 12a9 9 0 1 0 9-9 9.8 9.8 0 0 0-6.7 2.7L3 8"/><path d="M3 3v5h5"/>', s),
    gauge: s => svg('<path d="m12 14 4-4"/><path d="M3.3 19a10 10 0 1 1 17.4 0"/>', s),
    full: s => svg('<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>', s),
    plus: s => svg('<path d="M5 12h14"/><path d="M12 5v14"/>', s, 2.2),
    video: s => svg('<path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 11"/><rect x="2" y="6" width="14" height="12" rx="2"/>', s),
    chev: s => svg('<path d="m9 18 6-6-6-6"/>', s),
    twitch: s => svg('<path d="M21 2H3v16h5v4l4-4h5l4-4V2zm-10 9V7m5 4V7"/>', s)
  };

  let toastT = null;
  function toast(msg) { const el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, 3500); }

  // ------------------------------------------------------------------ serveur (fonctions SQL de mobile.sql)
  async function rpc(fn, args) {
    if (!CFG.url || !CFG.key) throw new Error('Adresse du serveur absente (config.js).');
    const h = { 'Content-Type': 'application/json', apikey: CFG.key };
    if (/^eyJ/.test(CFG.key)) h.Authorization = 'Bearer ' + CFG.key;
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(CFG.url.replace(/\/+$/, '') + '/rest/v1/rpc/' + fn, { method: 'POST', headers: h, body: JSON.stringify(args), signal: ctl.signal, cache: 'no-store' });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error((j && (j.message || j.hint)) || 'Serveur : erreur ' + r.status);
      if (j && j.error === 'telephone_inconnu') { unpaired('Ce téléphone a été délié depuis ton Mac.'); throw new Error('telephone_inconnu'); }
      return j || {};
    } catch (e) {
      if (e.name === 'AbortError') throw new Error('Le serveur ne répond pas (réseau ?).');
      throw e;
    } finally { clearTimeout(tm); }
  }
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const sha = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  function unpaired(msg) {
    if (S.view) closeWatch(true);
    S.token = null; S.vid = null; LS.set('clol-tel', null); LS.set('clol-tel-v', null);
    S.unpairMsg = msg || ''; render();
  }

  // ------------------------------------------------------------------ relier (code de 8 caractères affiché par l'app Mac)
  const PAIR_ERR = {
    code_telephone: 'Code inconnu ou expiré : demandes-en un nouveau sur ton Mac (Paramètres › Téléphone).',
    trop_essais: 'Trop d\'essais : réessaie dans 15 minutes.',
    trop_de_telephones: '8 téléphones sont déjà reliés : délie-en un sur ton Mac.',
    requete_invalide: 'Code invalide.'
  };
  async function pair(code) {
    const tok = hex(crypto.getRandomValues(new Uint8Array(32)));
    const ua = navigator.userAgent;
    const label = /iPad/.test(ua) ? 'iPad' : /iPhone/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : 'Téléphone';
    const r = await rpc('phone_pair', { p_code: code, p_token_hash: await sha(tok), p_label: label });
    if (r.error) return PAIR_ERR[r.error] || r.error;
    S.token = tok; S.vid = 'tel-' + (await sha('v' + tok)).slice(0, 10);
    LS.set('clol-tel', tok); LS.set('clol-tel-v', S.vid);
    S.unpairMsg = '';
    await hello();
    return '';
  }
  async function hello() {
    try {
      const r = await rpc('phone_hello', { p_token: S.token });
      if (r.ok) { S.label = r.label || ''; S.players = {}; for (const p of r.players || []) S.players[p.id] = p.name; }
    } catch (e) { /* hors ligne : on garde le jeton */ }
  }
  const standalone = () => window.navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);

  function renderPair() {
    const fromUrl = (location.hash.match(/code=([A-Za-z0-9-]{6,12})/) || [])[1] || '';
    $('#app').innerHTML = `<div class="pair">
      <div class="logo">${I.eye(32)}</div>
      <h1>Relie ton iPhone à ton app Mac</h1>
      <p class="sub">À faire une seule fois. Ton code coach n'est jamais demandé sur le téléphone.</p>
      ${S.unpairMsg ? `<p class="err">${esc(S.unpairMsg)}</p>` : ''}
      <div class="step"><span class="n">1</span><div><b>Sur ton Mac</b><span>Paramètres › Téléphone › « Relier un iPhone » : un code s'affiche, avec un QR code.</span></div></div>
      ${standalone() ? '' : `<div class="step"><span class="n">2</span><div><b>Ajoute d'abord l'app à l'écran d'accueil</b><span>Partager › « Sur l'écran d'accueil », puis ouvre Coaching LoL depuis son icône et tape le code là-bas : elle s'ouvrira en plein écran, comme une app.</span></div></div>`}
      <form class="code" id="pairf"><input id="code" inputmode="text" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" maxlength="9" placeholder="XXXX-XXXX" aria-label="Code affiché sur ton Mac" value="${esc(fromUrl)}"><button class="btn primary" type="submit">Relier</button></form>
      <p class="err" id="perr"></p>
    </div>`;
    const inp = $('#code');
    inp.addEventListener('input', () => {
      const v = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      inp.value = v.length > 4 ? v.slice(0, 4) + '-' + v.slice(4) : v;
    });
    $('#pairf').addEventListener('submit', async e => {
      e.preventDefault();
      const code = inp.value.replace(/[^A-Za-z0-9]/g, '');
      if (code.length !== 8) { $('#perr').textContent = 'Le code a 8 caractères.'; return; }
      $('#perr').textContent = 'Connexion…';
      try {
        const err = await pair(code);
        if (err) { $('#perr').textContent = err; return; }
        if (location.hash) history.replaceState(null, '', location.pathname + location.search);
        toast('Téléphone relié à ton app Mac.');
        render(); refreshLive(); refreshPros();
      } catch (x) { $('#perr').textContent = x.message; }
    });
  }

  // ------------------------------------------------------------------ données Riot (champions)
  async function ddragon() {
    if (S.dd) return S.dd;
    try {
      const cached = JSON.parse(LS.get('clol-dd') || 'null');
      if (cached && Date.now() - cached.at < 3 * 864e5) { S.dd = cached; return S.dd; }
    } catch (e) { /* cache illisible */ }
    try {
      const v = (await (await fetch('https://ddragon.leagueoflegends.com/api/versions.json')).json())[0];
      const c = await (await fetch(`https://ddragon.leagueoflegends.com/cdn/${v}/data/fr_FR/champion.json`)).json();
      const byKey = {}, byName = {};
      for (const ch of Object.values(c.data)) { byKey[ch.key] = [ch.id, ch.name]; byName[ch.id.toLowerCase()] = [ch.id, ch.name]; byName[ch.name.toLowerCase()] = [ch.id, ch.name]; }
      S.dd = { v, byKey, byName, at: Date.now() };
      LS.set('clol-dd', JSON.stringify(S.dd));
    } catch (e) { S.dd = { v: '', byKey: {}, byName: {}, at: 0 }; }
    return S.dd;
  }
  function champ(x) { // x : { champion (nom), championId } ou un nom
    const d = S.dd || { byKey: {}, byName: {} };
    const ci = (x && typeof x === 'object' && d.byKey[String(x.championId)]) || d.byName[String((x && x.champion) || x || '').toLowerCase()];
    const name = ci ? ci[1] : String((x && typeof x === 'object' ? x.champion : x) || '');
    return { name, icon: ci && d.v ? `https://ddragon.leagueoflegends.com/cdn/${d.v}/img/champion/${ci[0]}.png` : '' };
  }

  // logos des équipes : ceux embarqués dans l'app Mac (teams.js, 1.6.83)
  const teamKey = s => String(s || '').normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
  const teamInit = t => { const s = String(t || '').trim(); if (!s) return '?'; if (s.length <= 5 && !/\s/.test(s)) return s; return s.replace(/\(.*?\)/g, ' ').split(/\s+/).filter(Boolean).map(w => w[0]).join('').toUpperCase().slice(0, 4); };
  function teamBadge(t, cls = '') {
    const T = window.TEAM_LOGOS, f = T && t && T.k[teamKey(t)];
    if (f) { const v = T.f[f] || []; return `<span class="team logo ${cls}${v[0] ? ' dark' : ''}${v[1] ? ' wide' : ''}"><img src="teams/${esc(f)}.webp" alt="${esc(t)}"></span>`; }
    let h = 0; for (const c of String(t || '')) h = (h * 31 + c.charCodeAt(0)) % 360;
    return `<span class="team ${cls}" style="--c:hsl(${h} 28% 26%)">${esc(teamInit(t))}</span>`;
  }

  // ------------------------------------------------------------------ onglets
  function render() {
    if (!S.token) { renderPair(); return; }
    if (S.view) return; // l'écran d'un joueur garde ses vidéos : pas de rendu complet
    const page = S.tab === 'pros' ? pagePros() : S.tab === 'reglages' ? pageSettings() : pagePlayers();
    $('#app').innerHTML = page + `<nav class="tabs">
      <button class="${S.tab === 'joueurs' ? 'on' : ''}" data-tab="joueurs">${I.radio(22)}Joueurs</button>
      <button class="${S.tab === 'pros' ? 'on' : ''}" data-tab="pros">${I.trophy(22)}Pros</button>
      <button class="${S.tab === 'reglages' ? 'on' : ''}" data-tab="reglages">${I.gear(22)}Réglages</button></nav>`;
  }
  const QL = { soloq: 'SoloQ', flex: 'Flex', '5v5': '5v5 classée' };
  const qLabel = i => QL[i.queue] || ('Partie perso' + (i.size && i.size !== '0v0' ? ' · ' + i.size : ''));
  const nameOf = id => S.players[id] || id;
  function groups() {
    const by = new Map();
    for (const x of S.live) {
      const i = x.info || {};
      const g = i.gameId ? String(i.gameId) : 'p-' + x.playerId;
      if (!by.has(g)) by.set(g, []);
      by.get(g).push(x);
    }
    return [...by.values()];
  }
  function sinceTxt(i) { return i.since ? fmt((Date.now() - i.since) / 1000) : ''; }
  function pagePlayers() {
    const gs = groups();
    const n = S.live.length;
    const head = `<div class="head"><div class="brand">${I.eye(18)} Coaching LoL · Coach</div><h1>En direct</h1>
      <p class="sub">${n ? (n === 1 ? '1 de tes joueurs partage son écran' : n + ' de tes joueurs partagent leur écran') : 'Personne ne partage son écran pour l\'instant'}</p></div>`;
    const cards = gs.map(list => {
      const i0 = list[0].info || {};
      const many = list.length > 1;
      const rows = list.map(x => {
        const i = x.info || {}, c = champ(i.champ);
        return `<div class="row"><span class="av">${c.icon ? `<img src="${esc(c.icon)}" alt="">` : esc(nameOf(x.playerId).slice(0, 1).toUpperCase())}</span>
          <div class="txt"><b>${esc(nameOf(x.playerId))}</b><span>${esc([c.name, sinceTxt(i)].filter(Boolean).join(' · '))}</span></div>
          ${i.wm === 0 ? '<span class="chip warn">plein écran</span>' : ''}
          <button class="btn" data-watch="${esc(x.playerId)}">Regarder</button></div>`;
      }).join('');
      return `<section class="card"><div class="card-h"><span class="dot"></span><b>${many ? 'Même partie · ' : ''}${esc(qLabel(i0))}</b>${many ? `<span class="r">${list.length} de tes joueurs</span>` : ''}</div>${rows}
        ${many ? `<div class="btns"><button class="btn primary wide" data-watchall="${esc(list.map(x => x.playerId).join(','))}">${I.grid(16)} Tout voir</button></div>` : ''}</section>`;
    }).join('');
    const empty = n ? '' : `<div class="empty">${I.radio(28)}<b>Aucun joueur en partie partagée.</b><span>Ils apparaissent ici dès qu'ils lancent une partie perso, ou une classée s'ils l'ont accepté dans leur app.</span>${S.liveErr ? `<span class="danger">${esc(S.liveErr)}</span>` : ''}</div>`;
    const pv = S.pros, np = pv ? proItems().length : 0;
    return `<div class="page">${head}${cards}${empty}
      <button class="link" data-tab="pros"><span class="ic">${I.video(20)}</span><span class="txt" style="display:flex;flex-direction:column;flex:1"><b>Pros en direct</b><span class="small">${pv ? np + ' pros en classée' : 'Envoyés par ton app Mac'}</span></span>${I.chev(18)}</button>
      ${n ? '<p class="note">Un seul endroit regarde un joueur à la fois : l\'ouvrir ici le coupe sur ton Mac.</p>' : ''}</div>`;
  }
  async function refreshLive() {
    if (!S.token || document.hidden) return;
    try {
      const r = await rpc('phone_pov_list', { p_token: S.token });
      S.live = (r.live || []).filter(x => x && x.playerId);
      S.liveAt = Date.now(); S.liveErr = '';
      for (const x of S.live) if (!S.players[x.playerId]) { await hello(); break; }
    } catch (e) { S.liveErr = e.message === 'telephone_inconnu' ? '' : e.message; }
    if (!S.view && S.tab === 'joueurs') render();
    if (S.view) syncWatch();
  }

  // ------------------------------------------------------------------ pros en direct (vue envoyée par l'app Mac)
  const ROLES = ['Top', 'Jungle', 'Mid', 'ADC', 'Support'];
  const gameSecs = g => (g.startTime ? Math.max(0, Math.round((Date.now() - g.startTime) / 1000)) : Math.max(0, Math.round((g.length || 0) + (Date.now() - (g.fetchedAt || Date.now())) / 1000)));
  function proItems() {
    const out = [];
    for (const g of (S.pros && S.pros.games) || []) {
      if (gameSecs(g) > 75 * 60) continue;
      for (const x of (g.allies || []).concat(g.enemies || [])) if (x.pro) out.push({ key: g.gameId + '|' + x.puuid, g, x });
    }
    return out;
  }
  function proSide(g, x) {
    if (x.teamId === g.teamId) return g;
    return Object.assign({}, g, { teamId: x.teamId, allies: g.enemies, enemies: g.allies });
  }
  const ago = t => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? 'à l\'instant' : m < 60 ? 'il y a ' + m + ' min' : 'il y a ' + Math.round(m / 60) + ' h'; };
  function pagePros() {
    const all = proItems();
    const n = r => all.filter(it => it.x.pro.role === r).length;
    const cur = S.role && ROLES.includes(S.role) ? S.role : ROLES.find(r => n(r)) || 'Mid';
    const here = all.filter(it => it.x.pro.role === cur);
    const sel = here.find(it => it.key === S.proSel) || here[0] || null;
    const pv = S.pros;
    const stale = pv && pv.at && Date.now() - pv.at > 10 * 60e3;
    let body;
    if (!pv) body = `<div class="empty">${I.trophy(28)}<b>Les pros en direct arrivent de ton app Mac.</b><span>Elle doit être ouverte, avec ta clé Riot : elle les envoie toutes les 2 minutes.</span>${S.prosErr ? `<span class="danger">${esc(S.prosErr)}</span>` : ''}</div>`;
    else if (!sel) body = `<div class="empty">${I.trophy(28)}<b>Aucun pro ${esc(cur)} en partie classée.</b><span>${all.length ? 'En partie sur d\'autres postes : ' + ROLES.filter(r => n(r)).map(r => n(r) + ' ' + r).join(', ') + '.' : 'Reviens dans quelques minutes.'}</span></div>`;
    else body = proCard(sel) + (here.length > 1 ? `<h2 style="margin:4px 4px 0;font-size:15px">Autres ${esc(cur === 'Support' ? 'supports' : cur.toLowerCase() === 'adc' ? 'ADC' : cur.toLowerCase() + 's')} en partie</h2>` + here.filter(it => it !== sel).map(it => {
      const pr = it.x.pro, c = champ(it.x);
      return `<button class="link" data-pro="${esc(it.key)}">${teamBadge(pr.short || pr.team, 'sm')}<span class="txt" style="display:flex;flex-direction:column;flex:1;min-width:0"><b>${esc(pr.id)}</b><span class="small">${esc([pr.team, pr.lg, c.name].filter(Boolean).join(' · '))}</span></span><span class="small" style="font-variant-numeric:tabular-nums">${fmt(gameSecs(it.g))}</span></button>`;
    }).join('') : '');
    return `<div class="page"><div class="head"><h1>Pros en direct</h1><p class="sub">${pv ? 'En classée en ce moment · envoyé par ton Mac ' + ago(pv.at || S.prosAt) : 'En classée en ce moment'}</p>
      ${stale ? '<p class="sub" style="color:var(--amber)">Ton app Mac ne les envoie plus (fermée ?) : la liste peut être ancienne.</p>' : ''}</div>
      <div class="roles">${ROLES.map(r => `<button class="${r === cur ? 'on' : ''}" data-role="${r}">${r === 'Support' ? 'Sup' : r} ${n(r)}</button>`).join('')}</div>${body}</div>`;
  }
  function proCard(it) {
    const g = proSide(it.g, it.x), x = it.x, pr = x.pro, c = champ(x);
    const live = ((S.pros && S.pros.live) || []).find(s => s.id === pr.id);
    const side = g.teamId === 100 ? 'bleu' : 'rouge';
    const pl = (y, mine) => { const cy = champ(y); return `<span class="pl${mine ? ' me' : y.pro ? ' pro' : ''}">${cy.icon ? `<img src="${esc(cy.icon)}" alt="">` : ''}<em>${esc(cy.name)}${y.pro ? ' · ' + esc(y.pro.id) : ''}</em></span>`; };
    return `<section class="card">
      <div class="row">${teamBadge(pr.short || pr.team)}<div class="txt"><b class="h" style="font-size:17px">${esc(pr.id)}</b><span>${esc([pr.team, pr.lg, pr.role].filter(Boolean).join(' · '))}</span></div><span class="gtime">${fmt(gameSecs(it.g))}</span></div>
      <span class="small">Classée Solo/Duo · ${esc(g.reg || g.platformId || '')} · ${esc(c.name)} · côté ${side}</span>
      <div class="sides"><div class="side"><span>SON ÉQUIPE</span>${(g.allies || []).map(y => pl(y, y.puuid === x.puuid)).join('')}</div>
        <div class="side red"><span>ADVERSAIRES</span>${(g.enemies || []).map(y => pl(y, false)).join('')}</div></div>
      ${live && live.login ? `<a class="btn twitch" href="https://www.twitch.tv/${encodeURIComponent(live.login)}" target="_blank" rel="noopener">${I.twitch(18)} Voir son stream</a>` : ''}
    </section>`;
  }
  async function refreshPros() {
    if (!S.token || document.hidden) return;
    try {
      await ddragon();
      const r = await rpc('phone_pros_live', { p_token: S.token });
      S.pros = r.view || null; S.prosAt = Date.now(); S.prosErr = '';
    } catch (e) { S.prosErr = e.message === 'telephone_inconnu' ? '' : e.message; }
    if (!S.view && S.tab !== 'reglages') render();
  }

  // ------------------------------------------------------------------ réglages
  function pageSettings() {
    const ios = /iPhone|iPad/.test(navigator.userAgent);
    return `<div class="page"><div class="head"><h1>Réglages</h1><p class="sub">Coaching LoL mobile ${VERSION}</p></div>
      <section class="card"><div class="set"><b>${esc(S.label || 'Ce téléphone')}</b><span class="small">Relié à ton app Mac. Ce téléphone regarde les directs de tes joueurs et les pros en direct, et prend des notes : il ne voit ni ne change rien d'autre.</span></div>
        <button class="btn ${S.confirmUnpair ? 'primary' : ''}" data-unpair>${S.confirmUnpair ? 'Touche encore pour délier' : 'Délier ce téléphone'}</button></section>
      ${ios && !standalone() ? `<section class="card"><div class="set"><b>Ajoute-la à l'écran d'accueil</b><span class="small">Partager › « Sur l'écran d'accueil » : Coaching LoL s'ouvre alors en plein écran, comme une app. Tu devras la relier une fois de plus depuis l'icône (nouveau code sur ton Mac).</span></div></section>` : ''}
      <section class="card"><div class="set"><b>Bon à savoir</b><span class="small">En Wi-Fi, l'image passe sans souci. En 4G/5G, certaines connexions ne se laissent pas joindre directement : si l'image ne vient pas, passe en Wi-Fi.</span><span class="small">Les pros en direct ne s'affichent que si ton app Mac est ouverte.</span></div></section></div>`;
  }

  // ------------------------------------------------------------------ regarder un ou plusieurs joueurs
  function openWatch(ids, focus) {
    if (S.view) closeWatch(true);
    const xs = ids.map(id => S.live.find(x => x.playerId === id)).filter(Boolean);
    if (!xs.length) { toast('Ce joueur ne partage plus son écran.'); return; }
    S.view = { ids: xs.map(x => x.playerId), focus: focus || xs[0].playerId, tiles: new Map(), sound: false, eco: false, momentAt: null, notes: [] };
    const gid = String((xs[0].info || {}).gameId || '');
    try { S.view.notes = (JSON.parse(LS.get('clol-notes') || '{}')[gid] || []); } catch (e) { S.view.notes = []; }
    const multi = xs.length > 1;
    $('#app').innerHTML = `<div class="watch">
      <div class="wbar"><button class="back" data-close aria-label="Retour">${I.back(22)}</button><div class="txt"><b id="wname"></b><span id="wsub"></span></div><span class="clock" id="wclock" hidden><i></i><span></span></span></div>
      <div class="stage ${multi ? 'multi' : ''}" id="stage"></div>
      <div class="ctrls">
        <button id="bsound">${I.mute(20)}<span>Son</span></button>
        <button id="bmoment">${I.pen(20)}Moment</button>
        <button id="breplay">${I.undo(20)}Replay 30 s</button>
        <button id="beco">${I.gauge(20)}<span>Qualité</span></button>
      </div>
      <div class="notes"><h2>Tes notes sur cette partie</h2><span class="sub small">Ton app Mac les reprend et les envoie au joueur à la fin, avec les siennes.</span><div id="nlist"></div></div>
      <form class="compose" id="compose"><span class="t" id="ntime"></span><input id="ntext" maxlength="500" placeholder="Une note… (le chrono se met tout seul)" aria-label="Nouvelle note" enterkeyhint="send"><button class="ok" type="submit" aria-label="Ajouter la note">${I.plus(20)}</button></form>
    </div>`;
    for (const x of xs) makeTile(x);
    layout(); renderNotes();
    $('#compose').addEventListener('submit', e => { e.preventDefault(); addNote(); });
    $('#ntext').addEventListener('focus', () => { if (!S.view.momentAt) S.view.momentAt = { at: Date.now(), c: gameNow(focusTile()) }; noteTime(); });
    $('#ntext').addEventListener('blur', () => setTimeout(() => { if (S.view && !$('#ntext').value) { S.view.momentAt = null; noteTime(); } }, 200));
  }
  const focusTile = () => S.view && S.view.tiles.get(S.view.focus);
  function makeTile(x) {
    const el = document.createElement('div');
    el.className = 'tile';
    el.innerHTML = '<video playsinline autoplay muted></video><span class="q" hidden></span><span class="lbl"></span><div class="msg"><div><b>Connexion à son écran…</b><span>Son app filme son jeu et te l\'envoie en direct.</span></div></div>';
    $('#stage').appendChild(el);
    const v = el.querySelector('video');
    v.muted = true; v.playsInline = true;
    const t = { id: x.playerId, x, el, v, pc: null, dc: null, stream: null, after: 0, clock: null, audio: null, enc: null, level: '', pending: [], fails: 0, fastUntil: Date.now() + 60e3, gotOffer: false, closed: false, buf: null, rp: null };
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-retake]');
      if (b) { e.stopPropagation(); watch(t); return; }
      if (S.view.focus !== t.id) { S.view.focus = t.id; layout(); }
    });
    S.view.tiles.set(t.id, t);
    fillTile(t);
    start(t);
    return t;
  }
  function fillTile(t) {
    const i = t.x.info || {}, c = champ(i.champ);
    t.el.querySelector('.lbl').textContent = [nameOf(t.id), c.name].filter(Boolean).join(' · ');
  }
  function tileMsg(t, title, sub, retake) {
    const m = t.el.querySelector('.msg');
    m.hidden = !title;
    if (title) m.innerHTML = `<div><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}${retake ? '<button class="btn primary" data-retake>Reprendre ici</button>' : ''}</div>`;
  }
  const sendSig = (t, kind, data) => rpc('phone_pov_send', { p_token: S.token, p_player: t.id, p_sid: t.x.sid, p_kind: kind, p_data: Object.assign({}, data, { v: S.vid }) });
  const sendDc = (t, o) => { try { if (t.dc && t.dc.readyState === 'open') { t.dc.send(JSON.stringify(o)); return true; } } catch (e) { /* fermé */ } return false; };
  async function start(t) {
    // les messages déjà là (pour une autre demande) sont sautés
    try { for (let k = 0; k < 20; k++) { const r = await rpc('phone_pov_recv', { p_token: S.token, p_player: t.id, p_sid: t.x.sid, p_after: t.after }); const ms = r.messages || []; for (const m of ms) t.after = Math.max(t.after, m.id); if (ms.length < 100) break; } } catch (e) { /* on essaiera quand même */ }
    if (t.closed) return;
    watch(t);
    poll(t);
  }
  async function watch(t) {
    t.gotOffer = false; t.fastUntil = Date.now() + 60e3; t.askedAt = Date.now();
    tileMsg(t, 'Connexion à son écran…', 'Son app filme son jeu et te l\'envoie en direct.');
    try { await sendSig(t, 'watch', { at: Date.now(), q: wantLevel(t) }); } catch (e) { tileMsg(t, 'Pas de réseau.', e.message); }
  }
  async function poll(t) {
    if (t.closed) return;
    try {
      const r = await rpc('phone_pov_recv', { p_token: S.token, p_player: t.id, p_sid: t.x.sid, p_after: t.after });
      for (const m of r.messages || []) { t.after = Math.max(t.after, m.id); await onSig(t, m); }
    } catch (e) { /* réseau : on recommence */ }
    if (!t.gotOffer && t.askedAt && Date.now() - t.askedAt > 15000 && !t.noReply) {
      t.noReply = true;
      tileMsg(t, 'Son app ne répond pas.', 'Elle doit être ouverte, à jour (1.6.86 ou plus), et le joueur en partie partagée.', true);
    }
    if (!t.closed) t.pollT = setTimeout(() => poll(t), Date.now() < t.fastUntil ? 700 : 2500);
  }
  async function onSig(t, m) {
    const d = m.data || {};
    if (m.kind === 'offer') {
      if (d.v !== S.vid) return; // offre pour l'app Mac ou un autre téléphone
      t.gotOffer = true; t.noReply = false;
      const pc = newPc(t);
      await pc.setRemoteDescription({ type: d.type, sdp: d.sdp });
      await pc.setLocalDescription(await pc.createAnswer());
      await sendSig(t, 'answer', { type: pc.localDescription.type, sdp: pc.localDescription.sdp });
      for (const c of t.pending) await pc.addIceCandidate(c).catch(() => {});
      t.pending = [];
    } else if (m.kind === 'ice') {
      if (d.v !== S.vid) return;
      const c = { candidate: d.candidate, sdpMid: d.sdpMid, sdpMLineIndex: d.sdpMLineIndex, usernameFragment: d.usernameFragment };
      if (t.pc && t.pc.remoteDescription) await t.pc.addIceCandidate(c).catch(() => {}); else t.pending.push(c);
    } else if (m.kind === 'state') {
      const s = d.s;
      if (s === 'taken') { if (d.v === S.vid) { closePc(t); tileMsg(t, 'Tu le regardes sur ton Mac.', 'L\'image passe sur ton Mac : reprends-la ici si tu veux.', true); } return; }
      if (s === 'stopped') { closePc(t); tileMsg(t, 'Le joueur a coupé le partage.', 'Il peut le remettre depuis sa page Séances.'); }
      if (s === 'ended') { closePc(t); tileMsg(t, 'Partie terminée.', 'Son écran reviendra à sa prochaine partie partagée.'); }
      if (s === 'noperm') { closePc(t); tileMsg(t, 'Son Mac ne laisse pas encore filmer l\'écran.', 'Réglages Système › Confidentialité et sécurité › Enregistrement de l\'écran, puis relancer son app.'); }
    }
  }
  function closePc(t) {
    if (t.buf) { t.buf.stop(); t.buf = null; }
    if (t.pc) { try { t.pc.close(); } catch (e) { /* déjà fermée */ } }
    t.pc = null; t.dc = null; t.stream = null; t.v.srcObject = null; t.level = ''; t.enc = null;
    renderQ(t);
  }
  function newPc(t) {
    closePc(t);
    const pc = new RTCPeerConnection(RTC);
    t.pc = pc;
    pc.onicecandidate = e => { if (e.candidate) sendSig(t, 'ice', e.candidate.toJSON()).catch(() => {}); };
    pc.ontrack = e => {
      if (!t.stream) { t.stream = e.streams[0] || new MediaStream(); t.v.srcObject = t.stream; }
      if (!t.stream.getTracks().includes(e.track)) t.stream.addTrack(e.track);
      t.v.play().catch(() => {});
      applySound();
    };
    pc.ondatachannel = e => {
      t.dc = e.channel;
      t.dc.onopen = () => { t.level = ''; layout(); };
      t.dc.onmessage = ev => {
        let m; try { m = JSON.parse(ev.data); } catch (x) { return; }
        if (m.type === 'clock') t.clock = { t: m.t, at: Date.now() };
        else if (m.type === 'enc') { t.enc = m; renderQ(t); }
        else if (m.type === 'audio') { t.audio = m; renderQ(t); applySound(); }
        else if (m.type === 'black') tileMsg(t, 'Image noire.', 'Son jeu est en « Plein écran » : il doit passer en « Sans bordure » (Échap › Vidéo › Mode fenêtre).');
      };
    };
    pc.onconnectionstatechange = () => {
      if (t.pc !== pc) return;
      const s = pc.connectionState;
      if (s === 'connected') {
        t.fails = 0; tileMsg(t, '');
        setTimeout(() => { if (t.pc === pc && t.stream && !t.buf && window.MediaRecorder) t.buf = RBuf.make(t.stream); }, 1500);
      }
      if (s === 'failed' || s === 'disconnected') {
        t.fails += s === 'failed' ? 1 : 0;
        tileMsg(t, t.fails >= 3 ? 'L\'image ne passe pas.' : 'Connexion perdue…', t.fails >= 3 ? 'Ton réseau et le sien ne se laissent pas joindre directement (4G, box très fermée) : essaie en Wi-Fi.' : 'Nouvelle tentative dans quelques secondes.', t.fails >= 3);
        clearTimeout(t.retryT);
        t.retryT = setTimeout(() => { if (t.pc === pc && ['failed', 'disconnected', 'closed'].includes(pc.connectionState) && t.fails < 3) watch(t); }, s === 'failed' ? 2500 : 8000);
      }
    };
    return pc;
  }
  function renderQ(t) {
    const q = t.el.querySelector('.q');
    const e = t.enc, a = t.audio || {};
    if (!e || !e.w) { q.hidden = true; return; }
    const snd = a.on ? (a.mic && a.sys !== false ? 'son + voix' : a.mic ? 'voix seule' : 'son sans sa voix') : 'sans son';
    q.hidden = false;
    q.textContent = `${e.h}p · ${e.fps} i/s · ${snd}`;
  }
  const wantLevel = t => (S.view && (S.view.eco || (S.view.tiles.size > 1 && S.view.focus !== t.id)) ? 'low' : 'high');
  function layout() {
    if (!S.view) return;
    for (const t of S.view.tiles.values()) {
      t.el.classList.toggle('big', S.view.tiles.size > 1 && t.id === S.view.focus);
      const lvl = wantLevel(t);
      if (t.level !== lvl && sendDc(t, { type: 'quality', level: lvl })) t.level = lvl;
    }
    const f = focusTile();
    if (f) {
      const i = f.x.info || {}, c = champ(i.champ);
      $('#wname').textContent = S.view.tiles.size > 1 ? nameOf(f.id) + ' · même partie' : nameOf(f.id);
      $('#wsub').textContent = [c.name, qLabel(i)].filter(Boolean).join(' · ');
    }
    $('#bsound').classList.toggle('on', S.view.sound);
    $('#bsound').innerHTML = (S.view.sound ? I.vol(20) : I.mute(20)) + `<span>${S.view.sound ? 'Son activé' : 'Son'}</span>`;
    $('#beco').classList.toggle('on', S.view.eco);
    $('#beco').innerHTML = I.gauge(20) + `<span>${S.view.eco ? 'Économie' : 'Qualité'}</span>`;
    applySound();
  }
  function applySound() {
    if (!S.view) return;
    for (const t of S.view.tiles.values()) {
      const on = S.view.sound && t.id === S.view.focus;
      t.v.muted = !on;
      if (on) t.v.play().catch(() => {});
    }
  }
  function gameNow(t) {
    if (!t) return { t: 0, approx: true };
    if (t.clock) return { t: t.clock.t + (Date.now() - t.clock.at) / 1000, approx: false };
    const since = (t.x.info || {}).since;
    return since ? { t: (Date.now() - since) / 1000, approx: true } : { t: 0, approx: true };
  }
  function tick() {
    if (!S.view) return;
    const f = focusTile(), c = gameNow(f);
    const el = $('#wclock');
    if (el) { el.hidden = !c.t; el.querySelector('span').textContent = (c.approx ? '≈ ' : '') + fmt(c.t); }
    noteTime();
  }
  function noteTime() {
    const el = $('#ntime');
    if (!el || !S.view) return;
    const c = S.view.momentAt ? S.view.momentAt.c : null;
    el.textContent = c ? fmt(c.t) : '';
  }
  function syncWatch() { // un joueur relance une partie (nouvelle session) : on le suit
    if (!S.view) return;
    for (const t of S.view.tiles.values()) {
      const x = S.live.find(y => y.playerId === t.id);
      if (!x) continue;
      if (x.sid !== t.x.sid) { t.x = x; t.after = 0; t.clock = null; closePc(t); fillTile(t); start(t); }
      else t.x = x;
    }
  }
  function closeWatch(silent) {
    if (!S.view) return;
    for (const t of S.view.tiles.values()) {
      t.closed = true; clearTimeout(t.pollT); clearTimeout(t.retryT);
      if (t.rp) stopReplay(t);
      if (t.pc) sendSig(t, 'bye', {}).catch(() => {});
      closePc(t);
    }
    S.view = null;
    if (!silent) { render(); refreshLive(); }
  }

  // notes (Moment) : chrono de la partie au moment où tu commences à écrire
  function renderNotes() {
    const el = $('#nlist');
    if (!el) return;
    el.innerHTML = S.view.notes.length ? S.view.notes.map(n => `<div class="nt"><b>${n.approx ? '≈' : ''}${fmt(n.t)}</b><span>${esc(n.text)}</span></div>`).join('') : '<p class="small" style="margin:2px 4px">Touche « Moment » ou écris en bas : la note garde le chrono de la partie.</p>';
  }
  async function addNote() {
    const inp = $('#ntext'), text = inp.value.trim();
    if (!text || !S.view) return;
    const f = focusTile();
    if (!f) return;
    const c = S.view.momentAt && Date.now() - S.view.momentAt.at < 5 * 60e3 ? S.view.momentAt.c : gameNow(f);
    const gid = String((f.x.info || {}).gameId || '');
    const note = { t: Math.round(c.t * 10) / 10, approx: !!c.approx, text, playerId: f.id };
    try {
      const r = await rpc('phone_note_add', { p_token: S.token, p_player: f.id, p_game: gid || 'inconnue', p_t: note.t, p_approx: note.approx, p_text: text });
      if (r.error) { toast(r.error === 'trop_de_messages' ? 'Trop de notes aujourd\'hui.' : 'Note refusée.'); return; }
    } catch (e) { toast('Note non envoyée : ' + e.message); return; }
    S.view.notes.push(note);
    try { const all = JSON.parse(LS.get('clol-notes') || '{}'); all[gid] = S.view.notes; const ks = Object.keys(all); for (const k of ks.slice(0, Math.max(0, ks.length - 20))) delete all[k]; LS.set('clol-notes', JSON.stringify(all)); } catch (e) { /* plein */ }
    inp.value = ''; S.view.momentAt = null; noteTime(); renderNotes();
    toast('Note ajoutée à ' + fmt(note.t) + '.');
  }

  // replay des 30 dernières secondes : deux enregistrements glissants (comme l'app Mac), sur l'écran choisi
  const RBuf = {
    mime() { for (const m of ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm']) { try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (e) { /* non */ } } return ''; },
    make(stream) {
      const mime = RBuf.mime();
      if (!mime) return null;
      const b = { mime, segs: [], timer: null };
      const roll = () => {
        const prev = b.segs[b.segs.length - 1];
        const seg = { chunks: [], start: performance.now(), end: 0 };
        try { seg.rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2.5e6 }); } catch (e) { return; }
        seg.rec.ondataavailable = e => { if (e.data && e.data.size) seg.chunks.push(e.data); };
        seg.rec.start(1000);
        if (prev) { prev.end = performance.now(); try { prev.rec.stop(); } catch (e) { /* arrêté */ } }
        b.segs.push(seg);
        while (b.segs.length > 2) b.segs.shift();
      };
      roll();
      b.timer = setInterval(roll, 40000);
      b.age = () => (b.segs[0] ? (performance.now() - b.segs[0].start) / 1000 : 0);
      b.snap = async back => {
        const cur = b.segs[b.segs.length - 1];
        if (!cur) return [];
        try { cur.rec.requestData(); } catch (e) { /* arrêté */ }
        await wait(350);
        const now = performance.now(), curLen = (now - cur.start) / 1000, parts = [];
        if (curLen < back && b.segs.length > 1) {
          const pv = b.segs[0], pl = ((pv.end || now) - pv.start) / 1000, need = back - curLen;
          parts.push({ blob: new Blob(pv.chunks, { type: mime }), from: Math.max(0, pl - need), len: Math.min(need, pl) });
        }
        parts.push({ blob: new Blob(cur.chunks, { type: mime }), from: Math.max(0, curLen - back), len: Math.min(curLen, back) });
        return parts.filter(p => p.len > 0.2 && p.blob.size);
      };
      b.stop = () => { clearInterval(b.timer); for (const s of b.segs) { try { s.rec.stop(); } catch (e) { /* arrêté */ } } b.segs = []; };
      return b;
    }
  };
  async function replay() {
    const t = focusTile();
    if (!t) return;
    if (t.rp) { stopReplay(t); return; }
    if (!t.buf) { toast(window.MediaRecorder ? 'Le replay démarre avec l\'image : réessaie dans quelques secondes.' : 'Replay impossible sur ce téléphone.'); return; }
    if (t.buf.age() < 3) { toast('Le replay se remplit : réessaie dans quelques secondes.'); return; }
    const parts = await t.buf.snap(30);
    if (!parts.length) { toast('Rien à revoir pour l\'instant.'); return; }
    const box = document.createElement('div');
    box.className = 'rp';
    box.innerHTML = '<video playsinline autoplay></video><span class="badge">REVOIR · touche pour le direct</span>';
    t.el.appendChild(box);
    const v = box.querySelector('video');
    v.muted = !S.view.sound;
    t.rp = { box, parts, i: 0, url: '' };
    box.addEventListener('click', e => { e.stopPropagation(); stopReplay(t); });
    const play = async () => {
      if (!t.rp) return;
      const p = t.rp.parts[t.rp.i];
      if (!p) { stopReplay(t); return; }
      if (t.rp.url) URL.revokeObjectURL(t.rp.url);
      t.rp.url = URL.createObjectURL(p.blob);
      v.src = t.rp.url;
      v.onloadedmetadata = () => { try { v.currentTime = p.from; } catch (e) { /* pas de saut possible : depuis le début */ } v.play().catch(() => {}); };
      v.ontimeupdate = () => { if (v.currentTime >= p.from + p.len - 0.15) { t.rp.i++; play(); } };
      v.onended = () => { if (t.rp) { t.rp.i++; play(); } };
      v.onerror = () => { toast('Ce replay ne se lit pas sur ce téléphone.'); stopReplay(t); };
    };
    play();
    $('#breplay').classList.add('on');
  }
  function stopReplay(t) {
    if (!t.rp) return;
    if (t.rp.url) URL.revokeObjectURL(t.rp.url);
    t.rp.box.remove(); t.rp = null;
    const b = $('#breplay'); if (b) b.classList.remove('on');
  }

  // ------------------------------------------------------------------ clics
  document.addEventListener('click', e => {
    const el = e.target.closest('button, a');
    if (!el) return;
    if (el.dataset.tab) { S.tab = el.dataset.tab; S.confirmUnpair = false; render(); window.scrollTo(0, 0); if (S.tab === 'pros') refreshPros(); return; }
    if (el.dataset.watch) { openWatch([el.dataset.watch]); return; }
    if (el.dataset.watchall) { openWatch(el.dataset.watchall.split(',')); return; }
    if (el.dataset.role) { S.role = el.dataset.role; S.proSel = null; render(); return; }
    if (el.dataset.pro) { S.proSel = el.dataset.pro; render(); window.scrollTo(0, 0); return; }
    if (el.hasAttribute('data-close')) { closeWatch(); return; }
    if (el.hasAttribute('data-unpair')) {
      if (!S.confirmUnpair) { S.confirmUnpair = true; render(); return; }
      rpc('phone_unpair', { p_token: S.token }).catch(() => {}).finally(() => unpaired('Téléphone délié.'));
      return;
    }
    if (!S.view) return;
    if (el.id === 'bsound') { S.view.sound = !S.view.sound; layout(); return; }
    if (el.id === 'beco') { S.view.eco = !S.view.eco; for (const t of S.view.tiles.values()) t.level = ''; layout(); toast(S.view.eco ? 'Économie : image plus légère (4G).' : 'Pleine qualité.'); return; }
    if (el.id === 'bmoment') { S.view.momentAt = { at: Date.now(), c: gameNow(focusTile()) }; noteTime(); $('#ntext').focus(); return; }
    if (el.id === 'breplay') { replay(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshLive(); if (S.tab === 'pros') refreshPros(); } });
  setInterval(() => { if (!S.view && S.tab === 'joueurs') refreshLive(); else if (S.view) refreshLive(); }, 5000);
  setInterval(() => { if (S.tab === 'pros' || !S.pros) refreshPros(); }, 60e3);
  setInterval(tick, 500);
  setInterval(() => { if (!S.view && S.token && S.tab !== 'reglages') render(); }, 15000);

  (async () => {
    render();
    if (!S.token) return;
    await hello();
    await ddragon();
    render();
    refreshLive();
    refreshPros();
  })();
})();
