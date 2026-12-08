// Scénario « exercices en jeu » vu de l'app (lancé par tests/e2e-entrainement.js). PHASE=coach, joueur ou coach2.
module.exports = async function ({ app, win, fs, path }) {
  const { BrowserWindow } = require('electron');
  const dir = process.env.SYNC_DIR;
  const LOL = process.env.LOL_URL;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const js = code => win.webContents.executeJavaScript(code);
  const shot = async name => { await wait(400); fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
  const until = async (code, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(code)) return true; await wait(150); } throw new Error('délai dépassé : ' + code); };
  const type = async code => { await js(`(() => { const e = document.querySelector('.wl-eye'); if (e) e.click(); return 1; })()`); await wait(450); for (const k of code) { await js(`document.querySelector('[data-key="${k}"]').click()`); await wait(80); } await wait(900); };
  const click = async sel => { const ok = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`); if (!ok) throw new Error('absent : ' + sel); await wait(250); };
  const lol = p => new Promise((resolve, reject) => require('http').get(LOL + p, res => { res.resume(); res.on('end', resolve); }).on('error', reject));
  const lolJson = p => new Promise((resolve, reject) => require('http').get(LOL + p, res => { let b = ''; res.on('data', c => { b += c; }); res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { resolve(null); } }); }).on('error', reject));
  const overlay = () => BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && w.getTitle() === 'Coaching LoL · exercice');
  const toastAfter = async sel => { await js(`document.querySelector('#toast').textContent = ''; 0`); await click(sel); await until(`document.querySelector('#toast').textContent.trim().length > 0`, 10000); return js(`document.querySelector('#toast').textContent.trim()`); };
  const out = { phase: process.env.PHASE, console: [] };
  win.webContents.on('console-message', (e, level, msg, line) => { if (level >= 2 || /error/i.test(String(msg))) out.console.push(String(msg).slice(0, 400) + ' @' + line); });
  try {
    await wait(1200);
    if (process.env.PHASE === 'coach') {
      await type('4821');
      await until(`state.data.coach && state.data.coach.cloud.linked`);
    } else if (process.env.PHASE === 'joueur') {
      await type('7391');
      await until(`state.data.session && state.data.session.role === 'joueur'`);
      // Counterpicks ADC (Accueil) : ranges de Data Dragon (téléchargées au lancement), matchups
      await until(`!!(state.data.settings.ranges && state.data.settings.ranges.caitlyn)`, 40000);
      // accueil du joueur « Splash » (1.6.59) : tout sur un écran ; les Counterpicks s'ouvrent en fenêtre depuis la carte « Matchups de … »
      await until(`!!document.querySelector('#page .dash-hero')`);
      out.accueil = await js(`({ cartes: [...document.querySelectorAll('#page .dash h3')].map(h => h.textContent.trim()), stats: [...document.querySelectorAll('#page .dash-sk')].map(k => k.textContent.trim()), liens: [...document.querySelectorAll('#page .row-link[data-action="go"]')].map(r => r.dataset.page), lire: !!document.querySelector('#page .dash-lire-c'), hauteur: Math.round(document.querySelector('#page .dash').getBoundingClientRect().height), fenetre: !$('#modal').classList.contains('hidden') })`);
      await shot('e0-accueil');
      await click('#page .dash-mu [data-action="dash-memo"]');
      await until(`!!document.querySelector('#modal-box .am-tile')`);
      // poste du joueur (Mid) par défaut : pas de range, champions du mid du plus joué au moins joué
      out.mid = { onglet: await js(`(document.querySelector('#modal-box .am-roles button.on') || {}).textContent`), tuiles: (await js(`[...document.querySelectorAll('#modal-box .am-tile')].map(t => t.dataset.id + ':' + t.querySelector('.am-tr').textContent)`)), range: await js(`!!document.querySelector('#modal-box .am-range, #modal-box .am-diff')`), tri: await js(`document.querySelector('#modal-box [data-action="memo-sort"]').textContent`), placeholder: await js(`document.querySelector('#modal-box [data-input="memoq"]').placeholder`) };
      out.mid.fondVide = await js(`(() => { const b = document.querySelector('#modal-box .am-bg'); return b.dataset.mode + ':' + b.dataset.src.split('/').pop(); })()`);
      await click('#modal-box .am-tile[data-id="Ahri"]');
      await wait(1500); // skin tiré au hasard, fondu
      out.mid.ahri = await js(`(() => { const d = document.querySelector('#modal-box .am-detail'); const col = [...d.querySelectorAll('.am-cols > div')].map(c => c.querySelector('.am-picks') || c.querySelector('.am-none') || c).map(x => x.innerText.replace(/\\s+/g, ' ').trim()); return { info: ((d.querySelector('.am-rank') || {}).innerText || '').replace(/\\s+/g, ' '), fond: (([...document.querySelectorAll('#modal-box .am-bgimg')].pop() || { getAttribute: () => '' }).getAttribute('src') || '').split('/').pop(), neutres: (d.querySelector('.am-neutral') || {}).innerText || '', bons: col[0], mauvais: col[1], charge: (d.querySelector('.am-load').innerText + ' · ' + d.querySelector('.am-duels').innerText).replace(/\\s+/g, ' '), range: !!d.querySelector('.am-range'), titres: d.querySelector('.am-cols').innerText.replace(/\\s+/g, ' ') }; })()`);
      out.mid.info = await js(`document.querySelectorAll('#modal-box .dr-info, #modal-box .am-foot, #modal-box .am-help').length`); // 1.6.60 : plus de textes d'information
      await js(`document.querySelector('#modal-box .am-tools').scrollIntoView({ block: 'start' }); 0`);
      await shot('e0-fiche-memoire-mid');
      await click('#modal-box [data-action="memo-role"][data-v="Jungle"]');
      out.mid.jungle = await js(`document.querySelector('#modal-box').innerText.replace(/\\s+/g, ' ').slice(0, 600)`);
      await click('#modal-box [data-action="memo-role"][data-v="ADC"]');
      await until(`document.querySelectorAll('#modal-box .am-tile').length === 24`);
      // grille d'icônes, puis la fiche de l'ADC cliqué
      const tiles = () => js(`[...document.querySelectorAll('#modal-box .am-tile')].map(t => ({ id: t.dataset.id, nom: t.querySelector('b').textContent, range: t.querySelector('.am-tr').textContent, diff: (t.querySelector('.am-diff') || {}).textContent || '', pastille: t.dataset.st || '', img: !!t.querySelector('img') }))`);
      const fiche = async id => {
        if (!(await js(`!!document.querySelector('#modal-box .am-detail[data-id="${id}"]')`))) await click(`#modal-box .am-tile[data-id="${id}"]`);
        return js(`(() => { const d = document.querySelector('#modal-box .am-detail'); const t = sel => ((d.querySelector(sel) || {}).innerText || '').replace(/\\s+/g, ' ').trim(); const col = [...d.querySelectorAll('.am-cols > div')].map(c => c.querySelector('.am-picks') || c.querySelector('.am-none') || c).map(x => x.innerText.replace(/\\s+/g, ' ').trim()); return { id: d.dataset.id, nom: t('h3'), range: t('.am-rnum'), ext: t('.am-ext'), rang: t('.am-rank'), bons: col[0] || '', mauvais: col[1] || '', titres: t('.am-cols'), reste: t('.am-none'), neutres: t('.am-neutral'), charge: t('.am-load') + ' · ' + t('.am-duels') }; })()`);
      };
      out.memo = { lignes: await tiles(), vide: await js(`document.querySelector('#modal-box .am-detail').innerText.replace(/\\s+/g, ' ')`), infos: await js(`[...document.querySelectorAll('#modal-box .dr-info, #modal-box .am-foot')].map(x => x.innerText.replace(/\\s+/g, ' '))`) };
      await shot('e0-fiche-memoire');
      const ez = await fiche('Ezreal');
      await js(`document.querySelector('#modal-box .am-detail .am-cols').scrollIntoView({ block: 'center' }); 0`);
      await shot('e0-fiche-memoire-ezreal');
      out.memo.fiches = { Ezreal: ez, Nilah: await fiche('Nilah'), Caitlyn: await fiche('Caitlyn'), Jinx: await fiche('Jinx') };
      out.memo.jinx = await tiles();
      out.memo.aide = await js(`document.querySelector('#modal-box .am-tile[data-id="Caitlyn"] .am-diff').dataset.tip`);
      out.memo.legende = await js(`document.querySelector('#modal-box .am-detail .am-legend').innerText.replace(/\\s+/g, ' ')`);
      await js(`document.querySelector('#modal-box .am-split').scrollIntoView({ block: 'start' }); 0`);
      await shot('e0-fiche-memoire-jinx');
      // un clic sur un pick ouvre sa fiche
      await click('#modal-box .am-detail .am-pick[data-id="Twitch"]');
      out.memo.viaPick = await js(`document.querySelector('#modal-box .am-detail').dataset.id`);
      // tableau de bord d'un ADC : Kai'Sa en main, parties sur le skin joué (relevé dans le faux client), « Lire ton ADC » en fenêtre
      const dash = () => js(`(() => { const q = s => document.querySelector(s); const src = e => (e && e.getAttribute('src') || '').split('/').pop(); return { champ: (q('#page .dash-champ') || {}).textContent, lire: (q('#page .dash-lire-c p') || {}).innerText, fond: src(q('#page .dash-splash')), parties: [...document.querySelectorAll('#page .dg-row')].map(r => r.dataset.id + ':' + src(r.querySelector('.dg-bg'))), top: [...document.querySelectorAll('#page .dt-t b')].map(b => b.textContent), stats: [...document.querySelectorAll('#page .dash-sk')].map(k => k.textContent), mu: (q('#page .dash-mu h3') || {}).textContent }; })()`);
      const lireW = () => js(`(() => { const w = document.querySelector('#modal-box #w-home-adc'); return { choisi: w && ((w.querySelector('.cs-adc-h b') || {}).textContent || ''), plan: w && ((w.querySelector('.cs-adc h3') || w.querySelector('.cs-adc.empty') || {}).textContent || '') }; })()`);
      await js(`closeModal(); 0`);
      out.lire = { mid: await js(`!!document.querySelector('#page .dash-lire-c')`) };
      await lol('/__classee');
      // Sélection des champions (1.6.65) : la page s'ouvre toute seule pendant la sélection et propose 6 picks
      await until(`state.page === 'draft' && document.querySelectorAll('#page .sel-pk').length > 0`, 15000);
      const draft = () => js(`(() => { const t = sel => [...document.querySelectorAll('#page .sel-teams > .sel-team' + sel + ' .sel-tc')]; const l = sel => [...document.querySelectorAll('#page .sel-teams > .sel-team' + sel + ' .sel-tl i')].map(i => i.textContent); const name = c => (c.dataset.tip || '').split(' · ')[0]; const lm = l(':first-child'); return { page: state.page, menu: !!document.querySelector('.sidebar [data-page="draft"]'), mine: t(':first-child').map((c, i) => c.classList.contains('empty') ? '' : lm[i] + ':' + name(c) + (c.classList.contains('me') ? '*' : '')).filter(Boolean), theirs: t(':last-child').filter(c => !c.classList.contains('empty')).map(name), picks: [...document.querySelectorAll('#page .sel-pk .sel-pkname')].map(b => b.textContent), deltas: [...document.querySelectorAll('#page .sel-pk .sel-delta')].map(x => parseFloat(x.textContent.replace('−', '-').replace(',', '.'))), win: (document.querySelector('#page .sel-wnum b') || {}).textContent, penta: document.querySelectorAll('#page .sel-penta polygon.b, #page .sel-penta polygon.r').length, styles: [...document.querySelectorAll('#page .sel-style .sel-stxt b')].map(b => b.textContent), items: document.querySelectorAll('#page .sel-items .sel-item').length, runes: document.querySelectorAll('#page .sel-rune.on').length, sel: (document.querySelector('#page .sel-builds h2') || {}).textContent, why: [...document.querySelectorAll('#page .sel-why span')].map(x => x.textContent) }; })()`);
      out.draft = await draft();
      // builds Diamant+ de test (comptés par l'app du coach dans la vraie vie) : Kai'Sa on-hit et crit
      const buildsTest = `const s = D().settings; s.builds = { BOTTOM: { Kaisa: { g: 4210, w: 2150, su: [[4, 7], 96.5], st: [
        { k: 'onhit', g: 2300, w: 1190, it: [[3124, 88], [3115, 71], [3091, 40], [3153, 35], [3302, 20], [3026, 18]], bo: [3006, 92], pg: { p: 8000, k: 8008, kp: 81, pr: [9111, 9104, 8017], s: 8100, sr: [8139, 8135], sh: [5005, 5008, 5011] } },
        { k: 'crit', g: 1400, w: 690, it: [[3031, 80], [3036, 60], [3072, 44], [3046, 30], [3026, 20], [3033, 15]], bo: [3006, 95], pg: { p: 8000, k: 8021, kp: 70, pr: [9111, 9103, 8014], s: 8100, sr: [8139, 8135], sh: [5005, 5008, 5011] } }] } } };
        s.matchups = Object.assign({}, s.matchups, { games: 5000, pairs: Object.assign({}, (s.matchups || {}).pairs, { 'Kaisa|MissFortune': [530, 1000], 'Ezreal|MissFortune': [480, 1000], 'Jinx|MissFortune': [510, 1000], 'MissFortune|Varus': [470, 1000], 'Caitlyn|MissFortune': [495, 1000] }) });`;
      await js(`(() => { ${buildsTest}
        const p = player(); for (let i = 0; i < 12; i++) D().games.push({ id: 'draft-' + i, matchId: 'EUW1_76550' + i, playerId: p.id, role: 'ADC', champion: 'Kaisa', opponent: 'Ezreal', kills: 6, deaths: 3, assists: 6, cs: 200, duration: 30, win: i < 8, date: Date.now() - (i + 1) * 864e5, test: 'draft' });
        state.draftSel = null; try { render(); } catch (e) { return String(e.stack); } return 0; })()`).then(r => { if (r) out.erreurRendu = r; });
      if (out.erreurRendu) throw new Error(out.erreurRendu);
      await until(`document.querySelectorAll('#page .sel-style').length === 2`, 5000);
      out.draftBuilds = await draft();
      await wait(2500); // images chargées
      await js(`(() => { ${buildsTest} render(); return 0; })()`);
      await wait(500);
      await shot('e0-selection');
      await js(`(() => { ${buildsTest} render(); return 0; })()`);
      await js(`document.querySelector('#page').scrollTop = 100000; 0`);
      await wait(500);
      await shot('e0-selection-builds');
      await js(`document.querySelector('#page').scrollTop = 0; 0`);
      await click('#page .sel-style:not(.on)');
      out.draftCrit = await draft();
      await click('#page .sel-switch');
      out.draftPool = await draft();
      await click('#page .sel-switch.on');
      await js(`(() => { D().games = D().games.filter(g => g.test !== 'draft'); render(); return 0; })()`);
      await until(`!!(D().skins && D().skins.profile && D().skins.profile['secretalmasty#euw'])`, 15000);
      await lol('/__classee-partie');
      // pendant la partie (1.6.66) : la page reste ouverte, la draft gardée, avec mon champion, ses builds et ceux des pros
      await until(`!!(D().champSelect.game && D().champSelect.cs) && !!document.querySelector('#page .sel-page.ingame .sel-me')`, 15000);
      const prosTest = `(() => { ${buildsTest} const pg = { p: 8000, k: 8008, pr: [9111, 9104, 8017], s: 8100, sr: [8139, 8135], sh: [5005, 5008, 5011] };
        s.pros = { at: Date.now(), pros: 42, dict: 581, games: { Kaisa: [
          { m: 'KR_1', at: Date.now() - 5 * 3600e3, ro: 'BOTTOM', c: 'Kaisa', w: 1, k: 9, d: 2, a: 7, cs: 287, dur: 31, vs: 'Ezreal', it: [3124, 3115, 3006, 3091, 3153, 3302], sp: [4, 7], pg, s0: [1055, 2003], o: [3124, 3006, 3115, 3091, 3153], sk: 'QEW', r: 'kr', rid: 'HLE Gumayusi#KL1', who: 'Gumayusi', team: 'HLE', pro: 1 },
          { m: 'KR_2', at: Date.now() - 30 * 3600e3, ro: 'BOTTOM', c: 'Kaisa', w: 0, k: 4, d: 5, a: 6, cs: 240, dur: 28, vs: 'Varus', it: [3031, 3006, 3036, 3072], sp: [4, 7], pg: Object.assign({}, pg, { k: 8021 }), s0: [1055, 2003], o: [3031, 3006, 3036, 3072], sk: 'QWE', r: 'kr', rid: 'Peyz#KR1', who: 'Peyz', team: 'GEN', pro: 1 }] } };
        D().champSelect.items = [3124, 3006, 1055]; state.draftPro = null; state.draftStyle = null; render(); return 0; })()`;
      // injection et mesure dans le même script : l'app peut recharger ses données à tout moment (synchro)
      const withPros = (pick, measure) => prosTest.replace('render(); return 0; })()', `${pick} render(); return ${measure}; })()`);
      out.partieAvant = await js(withPros('', `({ pros: document.querySelectorAll('#page .sel-pro').length, style: (document.querySelector('#page .sel-style.on .sel-stxt b') || {}).textContent, mesObjets: document.querySelectorAll('#page .sel-me .sel-item').length, cercles: document.querySelectorAll('#page .sel-builds .sel-item.has').length })`));
      out.partie = await js(withPros(`state.draftPro = 'KR_1|HLE Gumayusi#KL1';`, `({ page: state.page, ingame: !!document.querySelector('#page .sel-page.ingame'), me: (document.querySelector('#page .sel-me .sel-metxt > b') || {}).textContent, vs: (document.querySelector('#page .sel-me .sel-vs') || {}).textContent, picks: document.querySelectorAll('#page .sel-pk').length, pros: [...document.querySelectorAll('#page .sel-pro .sel-ptxt b')].map(b => b.textContent), proOn: document.querySelectorAll('#page .sel-pro.on').length, ordre: [...document.querySelectorAll('#page .sel-br h3')].map(h => h.textContent), keys: [...document.querySelectorAll('#page .sel-keys kbd')].map(k => k.textContent).join(''), sorts: [...document.querySelectorAll('#page .sel-keys .sel-ab img')].map(i => i.getAttribute('src').split('/').pop()), runes: document.querySelectorAll('#page .sel-rune.on').length, live: (document.querySelector('#page .sel-head .live-chip') || {}).textContent, fond: !!document.querySelector('#page .sel-bg img'), logos: document.querySelectorAll('#page .sel-pro .sel-pav.logo img').length })`));
      await wait(2500); // images
      await js(withPros(`state.draftPro = 'KR_1|HLE Gumayusi#KL1';`, '0')); // données de test : remises (la synchro les remplace)
      await shot('e0-partie');
      await js(withPros(`state.draftPro = 'KR_1|HLE Gumayusi#KL1';`, `(document.querySelector('#page .sel-keys') || document.body).scrollIntoView({ block: 'center' }), 0`));
      await shot('e0-partie-sorts');
      await js(withPros(`state.draftPro = 'KR_1|HLE Gumayusi#KL1';`, '0'));
      await js(`document.querySelector('#page').scrollTop = 100000; 0`);
      await wait(600);
      await shot('e0-partie-builds');
      await js(`document.querySelector('#page').scrollTop = 0; 0`);
      await until(`!!(D().skins && D().skins.games['7654321|secretalmasty#euw'])`, 15000);
      await until(`!!(D().skins.games['7654004|secretalmasty#euw'] && D().skins.games['7654004|secretalmasty#euw'].n === 2)`, 20000); // journal de partie de LoL (chroma ramené à son skin)
      out.skins = await js(`JSON.parse(JSON.stringify(D().skins))`);
      await until(`(() => { const g = ((player().courses || {}).skins || {}).g || {}; return !!(g['7654321'] && g['7654004'] === 'Jinx:2'); })()`, 20000); // envoyés au serveur puis relus
      await wait(3000); // plus rien à recevoir : les données de test ajoutées ensuite ne seront pas écrasées
      out.skinsServeur = await js(`JSON.parse(JSON.stringify(player().courses.skins))`);
      await lol('/__repos');
      await until(`!D().champSelect.cs`, 10000);
      out.draftFin = await js(`({ page: state.page, vide: (document.querySelector('#page .selw-status') || {}).textContent })`);
      // hors partie (1.6.67) : présentation de l'accueil, builds du champion choisi
      out.attente = await js(withPros(`state.draftSel = 'Kaisa';`, `({ champ: (document.querySelector('#page .selw-hero .dash-champ') || {}).textContent, tuiles: [...document.querySelectorAll('#page .selw-stat')].map(x => x.innerText.replace(/\\s+/g, ' ')), pool: document.querySelectorAll('#page .selw-pool .selw-row').length, etapes: document.querySelectorAll('#page .selw-step').length, pros: document.querySelectorAll('#page .sel-pro').length, styles: document.querySelectorAll('#page .sel-style').length })`));
      await wait(2000);
      await js(withPros(`state.draftSel = 'Kaisa';`, '0'));
      await shot('e0-selection-attente');
      // pros en live (1.6.68) : sur l'accueil (poste du joueur d'abord) et sur leur page
      await js(`state.page = 'accueil'; render(); 0`);
      await until(`!!document.querySelector('#page .st-card .st-pip')`, 10000);
      await shot('e0-accueil-streams');
      // top 3 (1.6.70) : avec trois champions, les lignes remplissent toute la carte
      await js(`window.__og = window.__og || Stats.groupBy; Stats.groupBy = (gs, k) => k === 'champion' ? [{ name: 'Ahri', games: 12, wins: 8, winrate: .67, kda: 3.4 }, { name: 'Syndra', games: 6, wins: 3, winrate: .5, kda: 2.6 }, { name: 'Orianna', games: 3, wins: 3, winrate: 1, kda: 5.7 }] : window.__og(gs, k); render(); 0`);
      await wait(1500);
      out.top3 = await js(`(() => { const c = document.querySelector('#page .dash-up .dash-top'); const rows = [...c.querySelectorAll('.dt-row')]; const cb = c.getBoundingClientRect(), hb = document.querySelector('#page .dash-hero').getBoundingClientRect(); return { lignes: rows.length, rangs: rows.map(r => (r.querySelector('.dt-rk') || {}).textContent), vide: Math.round(cb.bottom - rows[rows.length - 1].getBoundingClientRect().bottom), hauteurs: rows.map(r => Math.round(r.getBoundingClientRect().height)), memeHauteur: Math.abs(cb.height - hb.height) < 2 }; })()`);
      await shot('e0-accueil-top3');
      await js(`Stats.groupBy = window.__og; render(); 0`);
      out.streamsAccueil = await js(`({ pro: document.querySelector('#page .st-card .st-pipmeta b').textContent, autres: [...document.querySelectorAll('#page .st-card .pl-row .pl-rt > b')].map(b => b.firstChild.textContent.trim()), tags: [...document.querySelectorAll('#page .st-card .pl-row .pl-rtag')].map(b => [...b.children].map(c => c.getAttribute('aria-label')).join(' ')), top3: !!document.querySelector('#page .dash-up .dash-top'), logoClair: [...document.querySelectorAll('#page .st-card .pl-row .logo')].map(x => (x.classList.contains('dark') ? 'clair' : 'foncé') + ':' + x.dataset.tip), logo: !!document.querySelector('#page .st-card .st-pipmeta .st-team.logo img'), lecteur: (document.querySelector('#page .st-card .st-frame webview') || { dataset: {} }).dataset.src || '', rangee: [...document.querySelectorAll('#page .dash-row > section')].map(x => x.className.split(' ')[1]), hauteur: document.querySelector('#page .dash').getBoundingClientRect().height })`);
      await wait(2500);
      await shot('e0-streams-accueil');
      await click('#page .st-card [data-action="go"][data-page="streams"]');
      await until(`state.page === 'streams' && document.querySelectorAll('#page .st-grid .st-tile').length > 0`, 5000);
      out.streamsPage = await js(`({ onglet: (document.querySelector('#page .am-roles button.on') || {}).textContent, tuiles: [...document.querySelectorAll('#page .st-grid .st-txt b:first-child')].map(b => b.textContent) })`);
      // pros en direct (1.6.72) : la partie en cours du pro, façon maquette
      const plInfo = `({ onglets: [...document.querySelectorAll('#page .am-roles button')].map(b => b.textContent.replace(/\\s+/g, ' ').trim()), titre: (document.querySelector('#page .pl-title b') || {}).textContent, sous: (document.querySelector('#page .pl-head .muted.small') || {}).textContent, moi: (document.querySelector('#page .lvc-blue .lvc-card.me .lvc-me') || {}).textContent, enFace: [...document.querySelectorAll('#page .lvc-red .lvc-card.pro .lvc-me')].map(b => b.textContent), stream: !!document.querySelector('#page .pl-stream'), cartes: document.querySelectorAll('#page .pl-card .lvc-card').length, chrono: (document.querySelector('#page .pl-clock') || {}).textContent, rangs: [...document.querySelectorAll('#page .lvc-red .lvc-card')].slice(0, 2).map(c => c.querySelector('.lvc-rank').textContent + ' ' + c.querySelector('.lvc-wr').textContent), suivis: (document.querySelector('#page .pl-foot') || {}).textContent, autres: [...document.querySelectorAll('#page .pl-foot .pl-chip b')].map(b => b.textContent), serveur: ((document.querySelector('#page .pl-head .muted.small') || {}).textContent || '').split(' · ')[1] })`;
      out.plMid = await js(plInfo);
      await wait(2000);
      await shot('e0-pros-direct-mid');
      await click('#page .am-roles [data-v="Support"]');
      out.plSup = await js(plInfo);
      out.streamsTous = await js(`document.querySelectorAll('#page .st-grid .st-tile').length`);
      await wait(1500);
      await shot('e0-pros-direct');
      await click('#page .pl-foot .pl-chip');
      out.plKeria = await js(plInfo);
      await shot('e0-pros-direct-keria');
      // Cours dans le style de l'accueil (1.6.73)
      await js(`state.page = 'cours'; state.cours = null; render(); 0`);
      await wait(1500);
      out.coursSplash = await js(`document.querySelectorAll('#page .cs-card .th-bg').length + ':' + !!document.querySelector('#page .cs-hero .th-bg') + ':' + document.querySelectorAll('#page .cs-card img, #page .cs-hero img').length`);
      await shot('e0-cours');
      await js(`state.page = 'accueil'; state.stLane = null; state.plSel = null; render(); 0`);
      await until(`!!document.querySelector('#page .st-card .pl-row')`, 5000);
      await click('#page .st-card .pl-row:nth-child(2)');
      out.plDepuisAccueil = await js(`state.page === 'streams' ? (document.querySelector('#page .pl-title b') || {}).textContent : state.page`);
      await js(`state.page = 'accueil'; state.stLane = null; render(); 0`);
      await js(`(() => { const p = player(); p.role = 'ADC'; const t = Date.now(); for (let i = 0; i < 6; i++) D().games.push({ id: 'lire-' + i, matchId: i === 0 ? 'EUW1_7654321' : 'EUW1_765400' + i, playerId: p.id, role: 'ADC', champion: i < 4 ? 'Kaisa' : 'Jinx', opponent: 'Draven', kills: 5 + i, deaths: 3, assists: 7, teamKills: 25, cs: 200, duration: 30, gold: 11000, damage: 20000, vision: 20, win: i % 2 === 0, lpDelta: i % 2 === 0 ? 29 : -31, date: t - i * 36e5, test: 'lire' }); render(); return 0; })()`);
      await wait(1500);
      out.lire.adc = await dash();
      await wait(3000); // fond d'ambiance chargé
      await shot('e0-accueil-adc');
      await click('#page [data-action="dash-lire"]');
      await until(`!!document.querySelector('#modal-box #w-home-adc')`);
      out.lire.adcFenetre = await lireW();
      await click('#modal-box [data-action="c-adc"][data-v="Draven"]');
      out.lire.adcDraven = await lireW();
      await shot('e0-lire-ton-adc');
      await js(`(() => { closeModal(); const p = player(); p.role = 'Support'; render(); return 0; })()`);
      out.lire.support = await dash();
      await click('#page [data-action="dash-lire"]');
      await until(`!!document.querySelector('#modal-box #w-home-adc')`);
      out.lire.supportFenetre = await lireW();
      await js(`(() => { closeModal(); const p = player(); p.role = 'Mid'; D().games = D().games.filter(g => g.test !== 'lire'); render(); return 0; })()`);
      await click('#page .dash-mu [data-action="dash-memo"]');
      await until(`!!document.querySelector('#modal-box .am-tile')`);
      await click('#modal-box [data-action="memo-role"][data-v="ADC"]');
      await until(`document.querySelectorAll('#modal-box .am-tile').length === 24`);
      await click('#modal-box .am-tile[data-id="Jinx"]');
      // barre de recherche (sans accents ni majuscules), en gardant le focus
      const typeQ = async v => { await js(`(() => { const i = document.querySelector('#modal-box [data-input="memoq"]'); i.focus(); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); return 0; })()`); await wait(300); };
      await typeQ('KAI');
      out.memo.recherche = { kai: (await tiles()).map(t => t.id), focus: await js(`document.activeElement && document.activeElement.dataset.input`) };
      await shot('e0-fiche-memoire-recherche');
      await typeQ('zzz');
      out.memo.recherche.rien = await js(`document.querySelector('#modal-box .am-grid').innerText.replace(/\\s+/g, ' ')`);
      await click('#modal-box [data-action="memo-q-clear"]');
      out.memo.recherche.apres = (await tiles()).length;
      await click('#modal-box [data-action="memo-sort"][data-v="nom"]');
      out.memo.parNom = (await tiles()).map(r => r.nom);
      // maintenance vue par un joueur : seulement Entraînement et Cours
      await js(`closeModal(); state.data.settings.maintenance = { on: true, since: Date.now() }; state.page = 'parties'; render(); 0`);
      await wait(300);
      out.maint = { parties: await js(`document.querySelector('#page').innerText.replace(/\\s+/g, ' ').slice(0, 400)`) };
      await shot('e0-maintenance');
      await js(`state.page = 'cours'; render(); 0`); await wait(200);
      out.maint.cours = await js(`!document.querySelector('.maint-page')`);
      await js(`state.page = 'entrainement'; render(); 0`); await wait(200);
      out.maint.entrainement = await js(`!document.querySelector('.maint-page')`);
      await js(`delete state.data.settings.maintenance; state.page = 'accueil'; render(); 0`); await wait(300);
      out.memo.fenetre = await js(`!$('#modal').classList.contains('hidden')`);
      await click('[data-action="go"][data-page="entrainement"]');
      out.cartes = await js(`[...document.querySelectorAll('.dr-card .dr-head b')].map(b => b.textContent.trim())`);
      out.entrFond = await js(`document.querySelectorAll('#page .tr-card .th-bg').length + ':' + !!document.querySelector('#page .tr-hero .th-bg') + ':' + document.querySelectorAll('#page .tr-card .tr-bg, #page .tr-hero .dash-splash, #page .tr-rec img').length`);
      out.cibleFarm = await js(`document.querySelector('.dr-card .dr-head .chip').textContent`);
      await shot('e1-entrainement');
      // erreurs : client LoL fermé, puis déjà en partie
      const farmBtn = '.dr-card [data-action="drill-start"][data-id="farm"]';
      await lol('/__ferme');
      out.clientFerme = await toastAfter(farmBtn);
      await lol('/__ouvre');
      await lol('/__en-partie');
      out.dejaEnPartie = await toastAfter(farmBtn);
      await lol('/__repos');
      await wait(300);
      // Farm 10 minutes, de bout en bout
      await click(farmBtn);
      const steps = new Set();
      const t0 = Date.now();
      while (Date.now() - t0 < 60000) {
        const st = await js(`state.data.drill && state.data.drill.step`);
        if (st) steps.add(st);
        if (st === 'jeu' && !out.noteFarm) {
          const ov = overlay();
          if (ov) {
            await wait(900);
            const texte = await ov.webContents.executeJavaScript(`document.body.innerText.replace(/\\s+/g, ' ')`);
            if (/Repère/.test(texte)) {
              out.noteFarm = { texte, options: { alwaysOnTop: ov.isAlwaysOnTop(), focusable: ov.isFocusable() } };
              fs.writeFileSync(path.join(dir, 'e2-note-farm.png'), (await ov.webContents.capturePage()).toPNG());
              await shot('e2-page-pendant');
            }
          }
        }
        if (st === 'fini' || st === 'erreur') break;
        await wait(150);
      }
      out.etapesFarm = [...steps];
      out.resultatFarm = await js(`state.data.drill.result`);
      out.enregistreFarm = await js(`state.data.drill.saved`);
      const ov = overlay();
      if (ov) fs.writeFileSync(path.join(dir, 'e3-note-farm-fini.png'), (await ov.webContents.capturePage()).toPNG());
      await lol('/__fin');
      await until(`state.data.drill && !state.data.drill.running`, 20000);
      await wait(500);
      out.noteFermee = !overlay();
      out.historiqueFarm = await js(`document.querySelector('.dr-card .dr-runs').innerText.replace(/\\s+/g, ' ')`);
      await shot('e3-farm-fini');
      // la séance : essais mesurés et fiche remplie toute seule
      await js(`state.page = 'seances'; state.seancesTab = 'seances'; state.sessionOpen = 's-farm'; render(); 0`);
      await wait(400);
      out.mesureSeance = await js(`(() => { const e = [...document.querySelectorAll('.exauto')].find(x => /Essais en jeu/.test(x.textContent)); return e ? e.textContent.replace(/\\s+/g, ' ').trim() : null; })()`);
      await shot('e4-seance');
      await click('[data-action="report-open"][data-id="s-farm"]');
      out.fiche = await js(`({ cs: document.querySelector('[name="f|cs10-perso|cs"]').value, essais: document.querySelector('[name="f|cs10-perso|essais"]').value, auto: /Rempli avec tes essais en jeu/.test(document.querySelector('#modal-box').textContent) })`);
      await shot('e5-fiche');
      await click('[data-action="close-modal"]');
      // « Placer la note » (1.6.71) : glissée, agrandie, validée ; gardée en fraction de l'écran
      await js(`state.page = 'entrainement'; render(); 0`);
      await until(`!!document.querySelector('#page .dr-place')`, 10000);
      out.placer = { avant: await js(`document.querySelector('#page .dr-place').textContent.trim()`) };
      await click('#page .dr-place');
      let ovc = null;
      for (let i = 0; i < 60 && !(ovc = overlay()); i++) await wait(150);
      await wait(1200);
      const b0 = ovc.getBounds();
      out.placer.calib = await ovc.webContents.executeJavaScript(`document.body.classList.contains('calib') && !!document.querySelector('.cal .go')`);
      out.placer.focusable = ovc.isFocusable();
      await ovc.webContents.executeJavaScript(`document.querySelector('.cal [data-a="bigger"]').click(); 0`);
      await wait(500);
      const b1 = ovc.getBounds();
      out.placer.zoom = await ovc.webContents.executeJavaScript(`document.body.style.zoom`);
      ovc.setPosition(Math.max(0, b1.x - 400), b1.y + 60); // comme si le joueur l'avait glissée
      await wait(300);
      fs.writeFileSync(path.join(dir, 'e5-placer-note.png'), (await ovc.webContents.capturePage()).toPNG());
      const b2 = ovc.getBounds();
      const db = require('electron').screen.getDisplayMatching(b2).bounds;
      out.placer.attendu = { fx: (b2.x - db.x) / db.width, fy: (b2.y - db.y) / db.height, x: b2.x, y: b2.y, w: b2.width };
      out.placer.tailles = [b0.width, b1.width];
      await ovc.webContents.executeJavaScript(`document.querySelector('.cal .go').click(); 0`);
      await until(`!!(state.data.settings && state.data.settings.overlayPos)`, 10000);
      out.placer.pos = await js(`state.data.settings.overlayPos`);
      await wait(300);
      out.placer.ferme = !overlay();
      out.placer.apres = await js(`document.querySelector('#page .dr-place').textContent.trim()`);
      // Esquive à deux : on crée le salon, le partenaire arrive, la partie se lance
      await lol('/__repos');
      await js(`state.page = 'entrainement'; render(); 0`);
      await wait(300);
      await click('[data-action="drill-stop"]');
      await click('.dr-card [data-action="drill-start"][data-id="esquive"]:not([data-join])');
      await until(`state.data.drill && state.data.drill.step === 'attente'`, 15000);
      out.attentePartenaire = await js(`state.data.drill.msg`);
      await shot('e6-attente-partenaire');
      await wait(1200);
      await lol('/__partenaire');
      // il arrive dans la même équipe : l'app demande de se séparer, puis lance la partie
      await until(`/chacun dans une équipe/.test(state.data.drill.msg)`, 15000);
      out.memeEquipe = await js(`state.data.drill.msg`);
      await wait(800);
      await lol('/__equipe');
      // en partie : Ctrl+Maj+Z actif ; la touche de 2:10 était la carte du milieu, on l'annule avec le bouton
      await until(`state.data.drill && state.data.drill.step === 'jeu'`, 30000);
      out.raccourciPendant = require('electron').globalShortcut.isRegistered('Control+Shift+Z');
      for (let i = 0; i < 400; i++) { const r = await lolJson('/__temps'); if (r && r.t >= 131) break; await wait(20); }
      await until(`!!document.querySelector('[data-action="drill-undo"]')`, 5000);
      await click('[data-action="drill-undo"]');
      out.annulation = await js(`$('#toast').innerText`);
      out.boutonApres = await js(`(document.querySelector('[data-action="drill-undo"]') || {}).parentElement ? document.querySelector('[data-action="drill-undo"]').parentElement.innerText.replace(/\\s+/g, ' ') : ''`);
      await until(`state.data.drill && (state.data.drill.step === 'fini' || state.data.drill.step === 'erreur')`, 60000);
      out.raccourciApres = require('electron').globalShortcut.isRegistered('Control+Shift+Z');
      const ov2 = overlay();
      if (ov2) fs.writeFileSync(path.join(dir, 'e7-note-esquive.png'), (await ov2.webContents.capturePage()).toPNG());
      if (ov2) { const b = ov2.getBounds(); out.noteEsquivePlace = { x: b.x, y: b.y, w: b.width, zoom: await ov2.webContents.executeJavaScript(`document.body.style.zoom`), clics: ov2.isFocusable() }; }
      out.resultatEsquive = await js(`state.data.drill.result`);
      out.messageEsquive = await js(`state.data.drill.msg`);
      await lol('/__fin');
      await until(`state.data.drill && !state.data.drill.running`, 20000);
      await shot('e7-esquive-fini');
      // le temps que l'essai parte au serveur
      await until(`!!((player().courses || {})['jeu-esquive'])`, 15000);
    } else {
      await type('4821');
      await until(`state.data.coach && state.data.coach.cloud.linked`);
      out.memoCoach = await js(`(() => { const r = document.querySelector('#page [data-action="adc-memo"]'); return r ? r.innerText.replace(/\\s+/g, ' ') : null; })()`);
      out.ambianceCoach = await js(`[...document.querySelectorAll('#ambient img')].map(i => i.getAttribute('src').split('/').pop())`);
      await wait(2500);
      await shot('e8-coach-accueil');
      await js(`state.playerId = state.data.players[0].id; state.page = 'entrainement'; render(); 0`);
      await until(`!!((player().courses || {})['jeu-farm']) && !!((player().courses || {})['jeu-esquive'])`, 30000);
      await js(`render(); 0`);
      await wait(400);
      out.page = await js(`document.querySelector('#page').innerText.replace(/\\s+/g, ' ')`);
      await shot('e8-coach');
    }
  } catch (e) {
    out.exception = e.stack || String(e);
    try { await shot('erreur-' + process.env.PHASE); } catch (x) { /* rien */ }
  }
  fs.writeFileSync(path.join(dir, 'resultat-' + process.env.PHASE + '.json'), JSON.stringify(out, null, 1));
  app.quit();
};
