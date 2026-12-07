// Scénario « parties en direct » vu de l'app du coach (lancé par tests/e2e-live.js).
module.exports = async function ({ app, win, fs, path }) {
  const dir = process.env.SYNC_DIR;
  const data = process.env.COACHING_LOL_DATA;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const js = code => win.webContents.executeJavaScript(code);
  const shot = async name => { await wait(700); fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
  const until = async (code, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(code)) return true; await wait(300); } throw new Error('délai dépassé : ' + code); };
  const type = async code => { await js(`(() => { const e = document.querySelector('.wl-eye'); if (e) e.click(); return 1; })()`); await wait(450); for (const k of code) { await js(`document.querySelector('[data-key="${k}"]').click()`); await wait(80); } await wait(900); };
  const riot = p => new Promise((resolve, reject) => require('http').get(process.env.COACHING_LOL_RIOT + p, r => { r.resume(); r.on('end', resolve); }).on('error', reject));
  const toastText = async () => { await until(`!document.querySelector('#toast').classList.contains('hidden')`, 15000); return js(`document.querySelector('#toast').textContent.trim()`); };
  const hideToast = () => js(`document.querySelector('#toast').classList.add('hidden'); 0`);
  const out = { console: [] };
  win.webContents.on('console-message', (e, level, msg, line) => { if (level >= 2 || /error/i.test(String(msg))) out.console.push(String(msg).slice(0, 400) + ' @' + line); });
  try {
    win.setSize(1440, 900);
    await wait(1200);
    await type('4821');
    // espion des messages affichés (certains passent vite)
    await js(`window.__toasts = []; { const t0 = toast; toast = function (m) { window.__toasts.push(String(m)); return t0.apply(this, arguments); }; } 0`);
    await until(`state.data.live && state.data.live.games && state.data.live.games.length === 2`, 40000);
    out.parties = await js(`state.data.live.games.length`);
    await wait(500);
    // accueil : pastille « En partie » à côté des joueurs en classée
    out.pastilles = await js(`[...document.querySelectorAll('.row-link')].filter(r => r.querySelector('.live-chip')).map(r => r.querySelector('.t b').textContent)`);
    out.badge = await js(`document.querySelector('.nav-badge') ? document.querySelector('.nav-badge').textContent : null`);
    await shot('l1-accueil');
    // page « En direct »
    await js(`document.querySelector('.live-chip').click(); 0`);
    await wait(600);
    out.page = await js(`state.page`);
    out.cartes = await js(`[...document.querySelectorAll('.lv-card')].map(c => ({
      titre: c.querySelector('.lv-title').textContent.replace(/\\s+/g, ' ').trim(),
      lignes: c.querySelectorAll('.lv-row').length, nous: c.querySelectorAll('.lv-row.me').length,
      bans: c.querySelectorAll('.lv-ban').length, chrono: c.querySelector('.lv-clock').textContent.trim(),
      postes: [...c.querySelectorAll('.lvc-blue .lv-pos')].map(x => x.textContent.trim()),
      postesEnFace: [...c.querySelectorAll('.lvc-red .lv-pos')].map(x => x.textContent.trim()),
      allies: [...c.querySelectorAll('.lvc-blue .lv-row .lv-cname')].map(x => x.textContent.trim()),
      adversaires: [...c.querySelectorAll('.lvc-red .lv-row.mirror .lv-cname')].map(x => x.textContent.trim()),
      fonds: c.querySelectorAll('.lvc-card img.lvc-img').length, infos: c.querySelectorAll('.lvc-card .lvc-info .lvc-rank').length,
      texte: c.textContent.replace(/\\s+/g, ' ').trim() }))`);
    await shot('l2-en-direct');
    await js(`document.querySelectorAll('.lv-card')[1].scrollIntoView({ block: 'start' }); 0`);
    await shot('l3-en-direct-2e-partie');
    await js(`document.querySelector('#page').scrollTop = 0; 0`);
    // plus de bouton « Regarder »
    out.boutonsRegarder = await js(`document.querySelectorAll('[data-action="live-watch"]').length`);
    // réglage dans Paramètres
    await js(`state.page = 'parametres'; state.settingsTab = 'general'; render(); document.getElementById('spectateur').scrollIntoView({ block: 'start' }); 0`);
    out.reglage = await js(`document.getElementById('spectateur').textContent.replace(/\\s+/g, ' ').trim()`);
    await shot('l6-parametres');
    // smurf de Questinou : pseudo inconnu refusé, puis le bon
    const editSmurf = async v => {
      await js(`state.page = 'joueurs'; render(); document.querySelector('[data-action="edit-player"][data-id="p4"]').click(); 0`);
      await wait(500);
      await js(`document.querySelector('#player-form [name="smurfs"]').value = ${JSON.stringify(v)}; document.querySelector('#player-form').requestSubmit(); 0`);
    };
    await editSmurf('Inconnu#XXX');
    out.toastSmurfInconnu = await toastText();
    await hideToast();
    await js(`closeModal(); 0`);
    await editSmurf('Quest Smurf#EUW');
    await until(`(state.data.players.find(p => p.id === 'p4').smurfs || []).length === 1`);
    out.smurfsEnregistres = await js(`state.data.players.find(p => p.id === 'p4').smurfs`);
    await hideToast();
    await js(`state.page = 'joueurs'; render(); 0`);
    out.ficheJoueur = await js(`[...document.querySelectorAll('.pcard')].find(c => c.textContent.includes('UCE Questinou')).textContent.replace(/\\s+/g, ' ')`);
    await shot('l6b-joueurs-smurf');
    await until(`state.data.live.games.length === 3`, 20000);
    out.partiesAvecSmurf = 3;
    await js(`state.page = 'direct'; render(); 0`);
    await wait(500);
    out.carteSmurf = await js(`(() => { const c = [...document.querySelectorAll('.lv-card')].find(x => x.textContent.includes('smurf')); return { titre: c.querySelector('.lv-title').textContent.replace(/\\s+/g, ' ').trim(), texte: c.textContent.replace(/\\s+/g, ' ') }; })()`);
    await js(`[...document.querySelectorAll('.lv-card')].find(x => x.textContent.includes('smurf')).scrollIntoView({ block: 'start' }); 0`);
    await shot('l6c-en-direct-smurf');
    await js(`document.querySelector('#page').scrollTop = 0; 0`);
    // nouvelles données (synchro) sur la même page : rien n'est recréé, seul ce qui change bouge (pas de saut)
    await js(`state.page = 'accueil'; render(); 0`);
    await wait(500);
    await js(`window.__n = { wrap: document.querySelector('#page .wrap'), row: document.querySelector('#page .row-link'), img: document.querySelector('#page img'), logo: document.querySelector('#sidebar .brand-logo'), nav: document.querySelector('#sidebar .nav.active') }; 0`);
    const avant = await js(`JSON.parse(JSON.stringify(state.data))`);
    const apres = JSON.parse(JSON.stringify(avant));
    apres.players[0].riotId = 'Renommé Pendant#SYNC';
    // l'app peut recevoir ses propres données au même moment : jusqu'à 3 essais
    for (let i = 0; i < 3; i++) {
      win.webContents.send('data:changed', apres);
      const t0 = Date.now();
      while (Date.now() - t0 < 1500 && !(await js(`document.querySelector('#page').textContent.includes('Renommé Pendant')`))) await wait(100);
      if (await js(`document.querySelector('#page').textContent.includes('Renommé Pendant')`)) break;
    }
    out.stable = await js(`({ wrap: document.querySelector('#page .wrap') === __n.wrap, img: !__n.img || document.querySelector('#page img') === __n.img || document.contains(__n.img),
      logo: document.querySelector('#sidebar .brand-logo') === __n.logo, nav: document.querySelector('#sidebar .nav.active') === __n.nav,
      lignes: !!__n.row && document.contains(__n.row),
      nom: document.querySelector('#page').textContent.includes('Renommé Pendant') })`);
    win.webContents.send('data:changed', avant);
    await wait(400);
    out.stableRetour = await js(`({ wrap: document.querySelector('#page .wrap') === __n.wrap, nom: !document.querySelector('#page').textContent.includes('Renommé Pendant') })`);
    // la partie de Kioga et HaveHope se termine ; Uawawa lance une partie (notification)
    await js(`state.page = 'direct'; render(); 0`);
    await riot('/__fin');
    await until(`state.data.live.games.length === 2`, 20000);
    out.apresFin = await js(`state.data.live.games.length`);
    // fin de partie : pop-up avec le résultat dès que Riot publie la partie
    await until(`!!document.querySelector('#results .res-card')`, 30000);
    out.popup = await js(`(() => { const c = document.querySelector('#results .res-card'); return { classe: c.className, texte: c.innerText.replace(/\\s+/g, ' ').trim() }; })()`);
    await shot('l6b-fin-de-partie');
    // « Voir ses parties » sur la 2e ligne, puis fermeture d'une nouvelle pop-up
    await js(`document.querySelector('#results .res-card [data-action="res-see"]').click(); 0`);
    await wait(400);
    out.voirSesParties = await js(`state.page`);
    // partie jouée à un autre rôle : la pop-up le dit et « Voir ses parties » ouvre ce rôle
    await js(`showResult({ gameId: 2, duration: 1500, remake: false, players: [{ playerId: 'p1', name: 'UCE Uawawa', champion: 'Ahri', role: 'Mid', win: true, k: 6, d: 1, a: 7, kda: 13, cs: 210 }] }); 0`);
    out.popupHorsRole = await js(`document.querySelector('#results .res-card').innerText.replace(/\\s+/g, ' ').trim()`);
    await js(`document.querySelector('#results .res-card [data-action="res-see"]').click(); 0`);
    await wait(400);
    out.voirHorsRole = await js(`({ page: state.page, role: state.gameRoles.p1, lignes: [...document.querySelectorAll('tr[data-action="game"] td:nth-child(2)')].map(td => td.innerText.split(' contre ')[0].trim()) })`);
    await js(`document.querySelector('.role-seg [data-v=""]').click(); 0`);
    await js(`showResult({ gameId: 1, duration: 600, remake: false, players: [{ playerId: 'p1', name: 'Test', champion: 'Ahri', win: false, k: 1, d: 5, a: 2, kda: 0.6, cs: 80 }] }); 0`);
    await js(`document.querySelector('#results .res-card [data-action="res-close"]').click(); 0`);
    await wait(200);
    out.popupApresFermeture = await js(`document.querySelectorAll('#results .res-card').length`);
    await js(`state.page = 'direct'; render(); 0`);
    await riot('/__nouvelle');
    await until(`window.__toasts.some(t => /Partie classée en cours/.test(t) && /UCE Uawawa/.test(t))`, 20000);
    out.notification = await js(`window.__toasts.find(t => /Partie classée en cours/.test(t) && /UCE Uawawa/.test(t))`);
    out.notificationSmurf = await js(`window.__toasts.find(t => /sur son smurf/.test(t)) || ''`);
    await shot('l7-notification');
    // plus personne en partie
    await riot('/__plus-rien');
    await until(`state.data.live.games.length === 0`, 20000);
    await wait(500);
    out.vide = await js(`document.querySelector('.lv-empty') ? document.querySelector('.lv-empty').textContent.replace(/\\s+/g, ' ').trim() : ''`);
    out.badgeVide = await js(`document.querySelector('.nav-badge') ? document.querySelector('.nav-badge').textContent : null`);
    await shot('l8-personne');
    // moments clés d'une partie (fenêtre ouverte depuis le détail de la partie)
    await js(`state.playerId = 'p1'; state.page = 'parties'; render(); 0`);
    await wait(600);
    await shot('l8a-parties');
    // choix du rôle en haut : son rôle par défaut, puis Mid, tous les rôles, et retour
    const lignes = `[...document.querySelectorAll('tr[data-action="game"] td:nth-child(2)')].map(td => td.innerText.split(' contre ')[0].trim())`;
    out.pageParties = {};
    out.pageParties.defaut = await js(`({ lignes: ${lignes}, boutons: [...document.querySelectorAll('.role-seg button')].map(b => b.innerText.replace(/\\s+/g, '')), actif: document.querySelector('.role-seg button.on').innerText.replace(/\\s+/g, '') })`);
    out.pageParties.defaut.boutons = out.pageParties.defaut.boutons.map(x => x.replace('Touslesrôles', 'Tous les rôles'));
    out.pageParties.texte = await js(`document.querySelector('.sub').innerText.replace(/\\s+/g, ' ')`);
    await js(`document.querySelector('.role-seg [data-v="Mid"]').click(); 0`);
    await wait(300);
    out.pageParties.mid = await js(lignes);
    await js(`document.querySelector('.role-seg [data-v="all"]').click(); 0`);
    await wait(300);
    out.pageParties.tous = await js(`({ lignes: ${lignes}, etiquettes: [...document.querySelectorAll('tr[data-action="game"] td:last-child')].map(td => td.innerText.trim()) })`);
    out.pageParties.texteTous = await js(`document.querySelector('.sub').innerText.replace(/\\s+/g, ' ')`);
    await shot('l8a2-parties-tous-les-roles');
    await js(`document.querySelector('.role-seg [data-v=""]').click(); 0`);
    await wait(300);
    out.pageParties.retour = await js(lignes);
    await js(`document.querySelector('[data-action="game"]').click(); 0`);
    await wait(600);
    await shot('l8b-panneau-partie');
    await wait(500);
    await js(`document.querySelector('[data-action="moments"]').click(); 0`);
    await until(`document.querySelectorAll('.mo-row').length > 0`, 20000);
    await wait(800);
    const mo = {};
    mo.lignes = await js(`document.querySelectorAll('.mo-row').length`);
    mo.titres = await js(`[...document.querySelectorAll('.mo-row b')].map(b => b.textContent.trim())`);
    mo.premier = await js(`document.querySelector('.mo-row.on .mo-t').textContent.trim()`);
    mo.pins = await js(`document.querySelectorAll('.mo-pin').length`);
    await shot('l9-moments');
    await js(`[...document.querySelectorAll('.mo-row')].find(r => r.querySelector('.mo-t').textContent.trim() === '12:00').click(); 0`);
    await wait(700);
    mo.carteApresClic = await js(`document.querySelector('.mo-maptime b').textContent.trim()`);
    await shot('l10-moments-dragon');
    await js(`document.querySelector('[data-action="mo-copy"]').click(); 0`);
    await wait(600);
    mo.copie = require('electron').clipboard.readText();
    // deuxième ouverture : lue sur le disque
    await js(`closeModal(); document.querySelector('[data-action="moments"]').click(); 0`);
    await until(`document.querySelectorAll('.mo-row').length > 0`, 20000);
    mo.fichier = fs.existsSync(path.join(data, 'moments', 'p1_EUW1_7300000099.json'));
    out.moments = mo;
    // le tournage est réservé au joueur (sur son ordinateur) : pas de bouton chez le coach
    out.boutonFilmer = await js(`!!document.querySelector('[data-action="mo-film"]')`);
  } catch (e) {
    out.exception = e.stack || String(e);
    try { await shot('erreur'); } catch (x) { /* rien */ }
  }
  fs.writeFileSync(path.join(dir, 'resultat.json'), JSON.stringify(out, null, 1));
  app.quit();
};
