// Écrans en direct (1.6.77, 1.6.78), vus de trois apps : le coach et deux joueurs dans la même partie perso.
// PHASE=coach, joueurA ou joueurB (lancé par tests/e2e-pov.js).
module.exports = async function ({ app, win, fs, path }) {
  const { BrowserWindow } = require('electron');
  const dir = process.env.SYNC_DIR;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const js = (code, w = win) => w.webContents.executeJavaScript(code);
  const shot = async (name, w = win) => { await wait(400); fs.writeFileSync(path.join(dir, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
  const until = async (code, ms = 40000, w = win) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(code, w)) return true; await wait(300); } throw new Error('délai dépassé : ' + code.slice(0, 160)); };
  const failed = () => fs.readdirSync(dir).some(f => f.startsWith('echec-'));
  const waitFile = async (name, ms = 240000) => { const t = Date.now(); while (!fs.existsSync(path.join(dir, name))) { if (Date.now() - t > ms) throw new Error('attente ' + name); if (failed()) throw new Error('une autre app a échoué'); await wait(200); } };
  const mark = name => fs.writeFileSync(path.join(dir, name), '1');
  const type = async code => { await js(`(() => { const e = document.querySelector('.wl-eye'); if (e) e.click(); return 1; })()`); await wait(450); for (const k of code) { await js(`document.querySelector('[data-key="${k}"]').click()`); await wait(80); } await wait(900); };
  const findWin = async (re, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { const w = BrowserWindow.getAllWindows().find(x => !x.isDestroyed() && re.test(x.getTitle())); if (w) return w; await wait(250); } throw new Error('fenêtre introuvable : ' + re); };
  const out = { phase: process.env.PHASE };
  const P = process.env.PHASE;
  try {
    await wait(1200);
    if (P === 'coach-soloq') {
      await type('4821');
      await until(`state.data.coach && state.data.coach.cloud.linked`);
      mark('coach-pret');
      await waitFile('sq-sans');
      await wait(3000);
      out.avant = await js(`(state.data.povLive || []).length`); // sans son accord SoloQ : rien
      mark('coach-sq-avant');
      await until(`(state.data.povLive || []).length === 1`, 60000);
      await js(`state.page = 'direct'; render(); 0`);
      await until(`!!document.querySelector('.pov-card [data-action="pov-open"]')`);
      out.carte = await js(`document.querySelector('.pov-card').innerText.replace(/\\s+/g, ' ').trim()`);
      out.titre = await js(`document.querySelector('.pov-sec h2').innerText.replace(/\\s+/g, ' ').trim()`);
      await until(`!!document.querySelector('.pov-card .pov-fs')`, 20000);
      out.etiquette = await js(`document.querySelector('.pov-card .pov-fs').innerText.trim()`);
      await shot('s1-coach');
      await js(`document.querySelector('.pov-card [data-action="pov-open"]').click(); 0`);
      const vw = await findWin(/^Écrans en direct$/);
      await until(`[...S.tiles.values()].every(t => t.v.videoWidth > 0 && t.v.currentTime > 1 && t.clock)`, 60000, vw);
      out.tuile = await js(`[...S.tiles.values()].map(t => ({ sub: t.el.querySelector('.ov small').textContent, w: t.v.videoWidth, clock: Math.round(t.clock.t) }))`, vw);
      // fenêtre du jeu noire chez le joueur (simulée) : message, puis son app filme l'écran entier sans couper
      const tb = Date.now();
      let sawBlack = false;
      while (Date.now() - tb < 40000) {
        const st = await js(`(() => { const t = [...S.tiles.values()][0]; return { src: t.src || '', msg: t.el.querySelector('.msg').innerText, lum: t.diag ? t.diag.lum : null, ct: t.v.currentTime }; })()`, vw);
        if (/Image noire/.test(st.msg)) { sawBlack = true; if (!out.msgNoir) { out.msgNoir = st.msg.replace(/\s+/g, ' '); await shot('s2b-noir', vw); } }
        if (st.src === 'screen' && st.lum >= 4 && !st.msg) { out.bascule = Object.assign(st, { sawBlack }); break; }
        await wait(300);
      }
      const ct1 = await js(`[...S.tiles.values()][0].v.currentTime`, vw);
      await wait(2500);
      out.apresBascule = { ct1, ct2: await js(`[...S.tiles.values()][0].v.currentTime`, vw), toast: await js(`document.getElementById('toast').innerText`, vw) };
      await shot('s2-fenetre', vw);
      // liaison perdue : la fenêtre redemande son écran, son app relance l'envoi (nouvelle liaison)
      await js(`(() => { const t = [...S.tiles.values()][0]; window.__oldPc = t.pc; window.pov.state('retry', '', t.id); return 1; })()`, vw);
      await until(`(() => { const t = [...S.tiles.values()][0]; return t.pc !== window.__oldPc && t.connected && t.v.videoWidth > 0; })()`, 40000, vw);
      const r1 = await js(`[...S.tiles.values()][0].v.currentTime`, vw);
      await wait(2000);
      out.reconnexion = { ct1: r1, ct2: await js(`[...S.tiles.values()][0].v.currentTime`, vw) };
      vw.close();
      mark('coach-sq-vu');
    } else if (P === 'joueur-soloq') {
      await waitFile('coach-pret');
      await wait(1500);
      await type('7392');
      await until(`state.data.session && state.data.session.role === 'joueur'`);
      await js(`state.page = 'seances'; render(); 0`);
      await until(`!!document.querySelector('.pov-set [data-action="pov-share"]')`);
      await js(`document.querySelector('.pov-set [data-action="pov-share"]').click(); 0`);
      await until(`state.data.pov && state.data.pov.share`);
      await wait(5000);
      out.sansAccord = await js(`({ live: state.data.pov.live, ranked: state.data.pov.ranked, option: !!document.querySelector('[data-action="pov-ranked"]') })`);
      await shot('s3-joueur-sans');
      mark('sq-sans');
      await waitFile('coach-sq-avant');
      await js(`document.querySelector('[data-action="pov-ranked"]').click(); 0`);
      await until(`state.data.pov.ranked && state.data.pov.live && state.data.pov.queue === 'soloq'`, 30000);
      // jeu en « Plein écran » : averti ; en partie, le bouton renvoie aux réglages du jeu (fichier inchangé)
      await until(`state.data.pov.wm === 0 && !!document.querySelector('.pov-wm [data-action="pov-borderless"]')`, 20000);
      out.wmAvert = await js(`document.querySelector('.pov-wm').innerText.replace(/\\s+/g, ' ').trim()`);
      await js(`document.querySelector('.pov-wm [data-action="pov-borderless"]').click(); 0`);
      await wait(1500);
      out.wmEnPartie = await js(`(document.querySelector('.toast, #toast, .toasts') || document.body).innerText.match(/Tu es en partie[^\\n]*/) ? 'refus' : 'rien'`);
      out.cfgPendant = fs.readFileSync(process.env.COACHING_LOL_GAMECFG, 'utf8').match(/WindowMode=\d/)[0];
      await shot('s5-plein-ecran');
      await js(`render(); 0`);
      out.avecAccord = await js(`document.querySelector('.pov-set').innerText.replace(/\\s+/g, ' ').trim().slice(0, 1200)`);
      await shot('s4-joueur-avec');
      await waitFile('coach-sq-vu');
      // partie finie : un clic passe le jeu en « Sans bordure » (game.cfg, copie de sauvegarde)
      await new Promise(r => require('http').get(process.env.COACHING_LOL_LCU + '/__phase?p=None', res => { res.resume(); res.on('end', r); }));
      await wait(2500);
      await js(`render(); 0`);
      await until(`!!document.querySelector('.pov-wm [data-action="pov-borderless"]')`, 20000);
      await js(`document.querySelector('.pov-wm [data-action="pov-borderless"]').click(); 0`);
      await until(`state.data.pov.wm === 2`, 25000);
      await js(`render(); 0`);
      out.cfgApres = fs.readFileSync(process.env.COACHING_LOL_GAMECFG, 'utf8');
      out.sauvegarde = fs.existsSync(process.env.COACHING_LOL_GAMECFG + '.avant-coaching-lol');
      out.wmOk = await js(`[...document.querySelectorAll('.pov-ok')].map(x => x.innerText).join(' | ')`);
      await shot('s6-sans-bordure');
      // 1.6.84 : « Tout activer » (persos, SoloQ, Flex, 5v5 classée, son), puis « Tout couper »
      await until(`!!document.querySelector('.pov-all [data-action="pov-all"][data-v="1"]')`, 15000);
      out.toutAvant = await js(`document.querySelector('.pov-all').innerText.replace(/\\s+/g, ' ').trim()`);
      await js(`document.querySelector('.pov-all [data-action="pov-all"]').click(); 0`);
      await until(`state.data.pov.share && state.data.pov.rq.soloq && state.data.pov.rq.flex && state.data.pov.rq['5v5'] && state.data.pov.audio`, 15000);
      await js(`render(); 0`);
      out.toutActive = await js(`document.querySelector('.pov-all').innerText.replace(/\\s+/g, ' ').trim()`);
      out.interrupteurs = await js(`[...document.querySelectorAll('.pov-q .pov-tg, [data-action="pov-audio"]')].map(b => b.classList.contains('on'))`);
      await shot('s7-tout-active');
      await js(`document.querySelector('.pov-all [data-action="pov-all"][data-v="0"]').click(); 0`);
      await until(`!state.data.pov.share && !state.data.pov.ranked && !state.data.pov.audio`, 15000);
      out.toutCoupe = true;
    } else if (P === 'coach') {
      await type('4821');
      await until(`state.data.coach && state.data.coach.cloud.linked`);
      mark('coach-pret');
      // les deux joueurs, dans la même partie : regroupés, « Tout voir (mosaïque) »
      await until(`(state.data.povLive || []).length === 2`, 120000);
      await js(`state.page = 'direct'; render(); 0`);
      await until(`!!document.querySelector('.pov-game [data-action="pov-open-game"]')`);
      out.groupe = await js(`document.querySelector('.pov-game .pov-ghead').innerText.replace(/\\s+/g, ' ').trim()`);
      await shot('c1-en-direct');
      await js(`document.querySelector('.pov-game [data-action="pov-open-game"]').click(); 0`);
      const vw = await findWin(/^Écrans en direct$/);
      await until(`S.tiles.size === 2 && S.layout === 'mosaic'`, 20000, vw);
      await until(`[...S.tiles.values()].every(t => t.v.videoWidth > 0 && t.v.currentTime > 1 && t.clock && t.enc)`, 90000, vw);
      out.mosaique = await js(`[...S.tiles.values()].map(t => ({ name: t.p.name, w: t.v.videoWidth, h: t.v.videoHeight, codec: t.enc.codec, impl: t.enc.impl, level: t.enc.level, clock: Math.round(t.clock.t), audio: t.audio }))`, vw);
      await shot('c2-mosaique', vw);
      // 1.6.85 : la voix du joueur A (son micro) arrive chez le coach
      await until(`(() => { const t = [...S.tiles.values()].find(x => x.p.name === 'secretalmasty'); return !!(t.audio && t.stream && t.stream.getAudioTracks().length); })()`, 20000, vw);
      out.voix = await js(`(async () => { const t = [...S.tiles.values()].find(x => x.p.name === 'secretalmasty'); const tr = t.stream.getAudioTracks()[0]; const ctx = new AudioContext(); await ctx.resume(); const an = ctx.createAnalyser(); an.fftSize = 2048; ctx.createMediaStreamSource(new MediaStream([tr])).connect(an); const buf = new Float32Array(an.fftSize); let max = 0; for (let i = 0; i < 60; i++) { await new Promise(r => setTimeout(r, 70)); an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; max = Math.max(max, Math.sqrt(s / buf.length)); } ctx.close(); return { max: Math.round(max * 1000) / 1000, q: t.el.querySelector('.q').innerText }; })()`, vw);
      // un joueur agrandi : pleine qualité pour lui, image légère pour l'autre
      await js(`S.focus = [...S.tiles.values()].find(t => t.p.name === 'secretalmasty').id; S.layout = 'focus'; applyLayout(); 0`, vw);
      await until(`(() => { const a = S.tiles.get(S.focus), b = [...S.tiles.values()].find(t => t !== a); return a.enc && b.enc && a.enc.level === 'high' && b.enc.level === 'low' && a.enc.h > b.enc.h; })()`, 30000, vw);
      out.focus = await js(`[...S.tiles.values()].sort((a, b) => (b.id === S.focus) - (a.id === S.focus)).map(t => ({ name: t.p.name, big: t.el.classList.contains('big'), h: t.enc.h, level: t.enc.level, q: t.el.querySelector('.q').innerText }))`, vw);
      // « Moment » : note au chrono du jeu
      await js(`momentOpen(); document.getElementById('popin').value = 'Push trop tard avant le dragon'; 0`, vw);
      await shot('c3-moment', vw);
      await js(`momentSave(); 0`, vw);
      await until(`(S.notes[String(S.game)] || []).length === 1`, 10000, vw);
      out.note = await js(`S.notes[String(S.game)][0]`, vw);
      // « Revoir 30 s »
      await until(`(() => { const t = S.tiles.get(S.focus); return t && t.buf && t.buf.age() > 7; })()`, 30000, vw);
      await js(`replayStart(); 0`, vw);
      await until(`S.rp && S.rp.v.currentTime > 0.5 && !S.rp.v.paused`, 15000, vw);
      out.replay = await js(`({ total: Math.round(S.rp.total), parts: S.rp.parts.length, t: S.rp.v.currentTime })`, vw);
      await shot('c4-replay', vw);
      await js(`replayStop(); 0`, vw);
      // enregistrement de la partie (disque du coach)
      await js(`recToggle(); 0`, vw);
      await until(`!!S.rec && [...S.tiles.values()].every(t => t.rec && t.rec.part)`, 20000, vw);
      await wait(8000);
      await shot('c5-rec', vw);
      await js(`recToggle(); 0`, vw);
      await until(`!S.rec && document.getElementById('toast').classList.contains('on')`, 30000, vw);
      out.toastRec = await js(`document.getElementById('toast').innerText`, vw);
      // 1.6.86 : l'app mobile du coach (fenêtre de la taille d'un iPhone), reliée par le code du Mac
      const T = out.tel = {};
      const pc = await js(`window.api.phoneCode()`);
      const pagePrev = await js(`state.page`);
      T.code = pc.code; T.qr = /<svg/.test(pc.qr || '');
      await js(`state.page = 'parametres'; state.settingsTab = 'telephone'; state.phoneCode = ${JSON.stringify(pc)}; render(); 0`);
      await shot('c5b-relier');
      const ph = new BrowserWindow({ width: 390, height: 844, show: true, title: 'Téléphone', webPreferences: { contextIsolation: true } });
      ph.webContents.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1');
      await ph.loadFile(path.join(process.env.COACHING_LOL_MOBILE_SITE, 'index.html'), { query: { api: process.env.COACHING_LOL_FAKE_API, key: 'test' } });
      await until(`!!document.getElementById('code')`, 20000, ph);
      await js(`document.getElementById('code').value = ${JSON.stringify(pc.code)}; document.getElementById('pairf').requestSubmit(); 1`, ph);
      await until(`!!(window.__CLOL.token && window.__CLOL.live.length === 2 && document.querySelectorAll('[data-watch]').length === 2)`, 30000, ph);
      T.liste = await js(`window.__CLOL.live.map(x => window.__CLOL.players[x.playerId])`, ph);
      await shot('t1-accueil', ph);
      await js(`(() => { const S = window.__CLOL; const x = S.live.find(y => S.players[y.playerId] === 'secretalmasty'); document.querySelector('[data-watch="' + x.playerId + '"]').click(); return 1; })()`, ph);
      await until(`(() => { const S = window.__CLOL; const t = S.view && [...S.view.tiles.values()][0]; return !!(t && t.v.videoWidth > 0 && t.v.currentTime > 1); })()`, 60000, ph);
      T.image = await js(`(() => { const t = [...window.__CLOL.view.tiles.values()][0]; return { w: t.v.videoWidth, t: t.v.currentTime }; })()`, ph);
      await until(`(() => { const t = [...S.tiles.values()].find(x => x.p.name === 'secretalmasty'); return !!(t && t.taken); })()`, 20000, vw);
      T.pris = true;
      await js(`document.getElementById('ntext').value = 'Ward trop tard au drake'; document.getElementById('compose').requestSubmit(); 1`, ph);
      await until(`window.__CLOL.view.notes.length === 1`, 15000, ph);
      await wait(1500);
      await shot('t2-ecran', ph);
      await shot('c5c-pris', vw);
      await until(`Object.values(S.notes || {}).some(l => l.some(n => n.text === 'Ward trop tard au drake'))`, 20000, vw);
      T.notesMac = await js(`Object.values(S.notes || {}).map(l => l.map(n => n.text))`, vw);
      T.noteMac = true;
      await js(`document.querySelector('[data-close]').click(); 1`, ph);
      await until(`!!document.querySelector('[data-tab="pros"]')`, 10000, ph);
      await js(`document.querySelector('nav.tabs [data-tab="pros"]').click(); 1`, ph);
      await until(`/Canna/.test(document.body.innerText)`, 70000, ph);
      await js(`document.querySelector('[data-role="Jungle"]').click(); 1`, ph);
      await until(`/Elyoya/.test(document.body.innerText)`, 10000, ph);
      await wait(800);
      T.pros = await js(`document.querySelector('.page').innerText.replace(/\\s+/g, ' ').trim()`, ph);
      await shot('t3-pros', ph);
      ph.close();
      await js(`loadPhones(); 0`);
      await until(`(state.phones || []).length === 1`, 15000);
      T.telephones = await js(`state.phones.map(p => p.label)`);
      await shot('c5d-telephones');
      await js(`state.page = ${JSON.stringify(pagePrev)}; render(); 0`);
      vw.close();
      mark('coach-vu');
      // la liste des directs enregistrés, puis la relecture multi-écrans synchronisée
      await until(`(state.data.povVods || []).length === 1`, 20000);
      await js(`render(); 0`);
      await until(`!!document.querySelector('.vod-row [data-action="vod-open"]')`);
      out.vodRow = await js(`document.querySelector('.vod-row').innerText.replace(/\\s+/g, ' ').trim()`);
      await js(`document.querySelector('.vod-row [data-action="vod-open"]').click(); 0`);
      const pw = await findWin(/^Partie perso du /);
      await until(`S.vod && S.tiles.size === 2 && S.vod.end - S.vod.start > 4`, 20000, pw);
      await js(`vodPlay(true); 0`, pw);
      await wait(4000);
      out.vod = await js(`(() => { const V = S.vod; return { span: Math.round(V.end - V.start), g: Math.round((V.g - V.start) * 10) / 10, notes: (S.notes[String(S.game)] || []).length, tiles: [...S.tiles.values()].map(t => ({ name: t.p.name, ct: Math.round(t.v.currentTime * 10) / 10, want: t.part ? Math.round((V.g - t.part.gameStart) * 10) / 10 : null, w: t.v.videoWidth })) }; })()`, pw);
      await shot('c6-vod', pw);
      await js(`vodPlay(false); vodSeek(S.vod.start + 1); 0`, pw);
      await wait(800);
      out.vodSeek = await js(`Math.round((S.vod.g - S.vod.start) * 10) / 10`, pw);
      pw.close();
      // envoi au joueur A : son écran et les notes, d'ordinateur à ordinateur
      await js(`document.querySelector('.vod-row [data-action="vod-send"]').click(); 0`);
      await until(`document.querySelectorAll('.vod-p').length === 2`);
      await shot('c7-envoyer');
      await js(`(() => { const b = [...document.querySelectorAll('.vod-p')].find(x => !/secretalmasty/.test(x.closest('label').innerText)); b.checked = false; document.querySelector('[data-action="vod-send-go"]').click(); return 1; })()`);
      await until(`(state.data.xfers || []).length === 1`, 30000);
      mark('coach-envoye');
      await until(`(state.data.xfers || []).some(x => x.status === 'fini')`, 180000);
      await js(`render(); 0`);
      out.xferCoach = await js(`state.data.xfers.map(x => [x.name, x.status])`);
      await shot('c8-envoye');
      mark('coach-fini');
    } else {
      const A = P === 'joueurA';
      await waitFile('coach-pret');
      await wait(1500);
      await type(A ? '7391' : '7392');
      await until(`state.data.session && state.data.session.role === 'joueur'`);
      await js(`state.page = 'seances'; render(); 0`);
      await until(`!!document.querySelector('.pov-set [data-action="pov-share"]')`);
      await js(`document.querySelector('.pov-set [data-action="pov-share"]').click(); 0`);
      await until(`state.data.pov && state.data.pov.share`);
      if (A) { // 1.6.85 : le joueur A partage sa voix (micro factice de Chromium : un bip)
        await until(`!!document.querySelector('[data-action="pov-mic"]')`);
        await js(`document.querySelector('[data-action="pov-mic"]').click(); 0`);
        await until(`state.data.pov.mic`);
        out.tgMic = await js(`[...document.querySelectorAll('.pov-tg')].map(b => b.dataset.action + (b.dataset.q ? ':' + b.dataset.q : '') + '=' + b.classList.contains('on'))`);
        await wait(800);
        out.tgMic2 = await js(`[...document.querySelectorAll('.pov-tg')].map(b => b.dataset.action + (b.dataset.q ? ':' + b.dataset.q : '') + '=' + b.classList.contains('on'))`);
        await shot('a1-micro');
      }
      if (!A) { // le joueur B veut aussi envoyer le son (sur ce Linux de test : pas de son, l'image part quand même)
        await until(`!!document.querySelector('[data-action="pov-audio"]')`);
        await js(`document.querySelector('[data-action="pov-audio"]').click(); 0`);
        await until(`state.data.pov.audio`);
        await shot('b1-son');
      }
      await until(`state.data.pov.live`, 60000);
      await waitFile('coach-vu');
      if (A) {
        await waitFile('coach-envoye');
        await until(`(state.data.xfers || []).some(x => x.status === 'attente')`, 30000);
        await js(`render(); 0`);
        await until(`!!document.querySelector('[data-action="vod-accept"]')`);
        out.offre = await js(`document.querySelector('.vod-card').innerText.replace(/\\s+/g, ' ').trim().slice(0, 200)`);
        await shot('a1-offre');
        await js(`document.querySelector('[data-action="vod-accept"]').click(); 0`);
        await until(`(state.data.vods || []).some(v => v.received)`, 180000);
        await js(`render(); 0`);
        out.recu = await js(`state.data.vods.filter(v => v.received).map(v => ({ bytes: v.bytes, players: v.players.map(p => p.name), notes: v.notes }))`);
        await shot('a2-recu');
        await js(`document.querySelector('.vod-card [data-action="vod-open"]').click(); 0`);
        const pw = await findWin(/^Partie perso du /);
        await until(`S.vod && S.tiles.size === 1`, 20000, pw);
        await js(`vodPlay(true); 0`, pw);
        await wait(2500);
        out.vodJoueur = await js(`({ ct: [...S.tiles.values()][0].v.currentTime, w: [...S.tiles.values()][0].v.videoWidth, notes: (S.notes[String(S.game)] || []).map(n => n.text), moment: !document.getElementById('moment').hidden })`, pw);
        await shot('a3-vod', pw);
        pw.close();
        mark('joueurA-recu');
      }
      await waitFile('coach-fini');
    }
  } catch (e) {
    out.exception = e.message;
    try { out.etat = await js(`JSON.stringify({ pov: state.data.pov, povLive: (state.data.povLive || []).length, xfers: state.data.xfers, vods: (state.data.vods || state.data.povVods || []).length, page: state.page })`); } catch (x) { /* fenêtre fermée */ }
    for (const w of BrowserWindow.getAllWindows()) { try { if (/Écrans en direct|Partie perso/.test(w.getTitle())) out['fenetre_' + w.getTitle().slice(0, 12)] = await js(`JSON.stringify([...S.tiles.values()].map(t => ({ id: t.id, w: t.v.videoWidth, ct: t.v.currentTime, state: t.pc && t.pc.connectionState, clock: t.clock, enc: t.enc, audio: t.audio })))`, w); } catch (x) { /* ignoré */ } }
    mark('echec-' + P);
  }
  fs.writeFileSync(path.join(dir, 'resultat-' + P + '.json'), JSON.stringify(out, null, 1));
  app.quit();
};
