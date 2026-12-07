// Scénario « matchups ADC par l'API Riot » vu de l'app du coach (lancé par tests/e2e-matchups.js).
module.exports = async function ({ app, win, fs, path }) {
  const dir = process.env.SYNC_DIR;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const js = code => win.webContents.executeJavaScript(code);
  const shot = async name => { await wait(400); fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG()); };
  const until = async (code, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(code)) return true; await wait(200); } throw new Error('délai dépassé : ' + code); };
  const type = async code => { await js(`(() => { const e = document.querySelector('.wl-eye'); if (e) e.click(); return 1; })()`); await wait(450); for (const k of code) { await js(`document.querySelector('[data-key="${k}"]').click()`); await wait(80); } await wait(900); };
  const out = {};
  try {
    await wait(1200);
    await type('4821');
    await until(`state.data.session && state.data.session.role === 'coach'`);
    // la collecte tourne en fond : les totaux arrivent dans les réglages
    await until(`!!(state.data.settings.matchups && state.data.settings.matchups.games >= 40)`, 90000);
    out.matchups = await js(`state.data.settings.matchups`);
    // Paramètres › Général : état de la collecte, pause, reprise
    await js(`state.page = 'parametres'; state.settingsTab = 'general'; render(); 0`);
    await until(`!!document.querySelector('[data-action="matchups-toggle"]')`);
    const section = `[...document.querySelectorAll('#page .section')].find(x => /Matchups \\(Counterpicks\\)/.test(x.innerText))`;
    out.parametres = await js(`${section}.innerText.replace(/\\s+/g, ' ')`);
    await js(`${section}.scrollIntoView(); 0`);
    await shot('m1-parametres');
    await js(`document.querySelector('[data-action="matchups-toggle"]').click(); 0`);
    await until(`state.data.matchupsView && state.data.matchupsView.off`);
    await wait(300);
    out.pause = await js(`${section}.innerText.replace(/\\s+/g, ' ')`);
    const n1 = await js(`state.data.matchupsView.status.today`);
    await wait(1500);
    out.arreteeVraiment = (await js(`(async () => { const r = await window.api.toggleMatchups(false); return r.data.matchupsView.status.today; })()`)) <= n1 + 25;
    await js(`document.querySelector('[data-action="matchups-toggle"]').click(); 0`);
    await until(`state.data.matchupsView && !state.data.matchupsView.off`);
    out.reprise = await js(`${section}.innerText.replace(/\\s+/g, ' ')`);
    // maintenance (fiches ADC pas finies) : bandeau chez le coach, puis on la termine
    out.maint = { avant: await js(`state.data.settings.maintenance`), bandeau: await js(`(document.querySelector('.maint-banner') || {}).innerText || ''`) };
    await shot('m1b-maintenance');
    await js(`document.querySelector('#page .section [data-action="maint-set"][data-on="0"]').click(); 0`);
    await until(`state.data.settings.maintenance && !state.data.settings.maintenance.on`);
    await wait(400);
    out.maint.apres = await js(`${section}.innerText.replace(/\\s+/g, ' ')`);
    out.maint.bandeauApres = await js(`!!document.querySelector('.maint-banner')`);
    out.maint.vitesse = await js(`(async () => (await window.api.toggleMatchups(true)).data.matchupsView.status.quota)()`);
    // Counterpicks sur l'accueil
    await js(`state.page = 'accueil'; render(); 0`);
    await until(`!!document.querySelector('#page [data-action="adc-memo"]')`);
    await js(`document.querySelector('#page [data-action="adc-memo"]').click(); 0`);
    await until(`!!document.querySelector('#modal-box .am-tile')`);
    await js(`document.querySelector('#modal-box .am-tile[data-id="Jinx"]').click(); 0`);
    await until(`!!document.querySelector('#modal-box .am-detail[data-id="Jinx"]')`);
    out.fiche = await js(`[...document.querySelectorAll('#modal-box .dr-info')].map(x => x.innerText.replace(/\\s+/g, ' '))`);
    out.jinx = await js(`document.querySelector('#modal-box .am-detail .am-none, #modal-box .am-detail .am-cols').innerText.replace(/\\s+/g, ' ')`);
    out.chargeJinx = await js(`[...document.querySelectorAll('#modal-box .am-detail[data-id="Jinx"] .am-chip')].map(c => c.innerText).join(' · ').replace(/\\s+/g, ' ')`);
    // la fiche ouverte suit le chargement : le nombre de duels de Jinx augmente sans rouvrir
    const d1 = await js(`[...document.querySelectorAll('#modal-box .am-detail[data-id="Jinx"] .am-chip')].map(c => c.innerText).join(' · ')`);
    await until(`[...document.querySelectorAll('#modal-box .am-detail[data-id="Jinx"] .am-chip')].map(c => c.innerText).join(' · ') !== ${JSON.stringify(d1)}`, 20000).catch(() => null);
    out.chargeJinx2 = await js(`[...document.querySelectorAll('#modal-box .am-detail[data-id="Jinx"] .am-chip')].map(c => c.innerText).join(' · ').replace(/\\s+/g, ' ')`);
    out.ficheOuverte = await js(`!$('#modal').classList.contains('hidden')`);
    await shot('m2-fiche');
    await js(`document.querySelector('[data-action="close-modal"]').click(); 0`);
    // avancement de la collecte (coach, 1.6.66) : chaque poste et sa fin estimée (relevés de 12 h simulés)
    await js(`(() => { const s = state.data.settings, t = AdcMemo.laneTotals(s.matchups), now = Date.now(); s.muHist = [[now - 12 * 3600e3, Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Math.round(v * 0.6)]))], [now, t]]; render(); return 0; })()`);
    await until(`document.querySelectorAll('#page .mp-lane').length === 5`);
    out.avancement = await js(`[...document.querySelectorAll('#page .mp-lane')].map(x => x.innerText.replace(/\\s+/g, ' '))`);
    await js(`document.querySelector('#page .mp-grid').scrollIntoView(); 0`);
    await shot('m3-avancement');
    await js(`document.querySelector('#page .mp-lane[data-v="BOTTOM"]').click(); 0`);
    await until(`document.querySelectorAll('#modal-box .mp-row').length > 0`);
    out.avancementBot = await js(`[...document.querySelectorAll('#modal-box .mp-row')].map(x => x.innerText.replace(/\\s+/g, ' '))`);
    await shot('m4-avancement-bot');
    await js(`document.querySelector('[data-action="close-modal"]').click(); 0`);
    await wait(2500); // le temps d'un envoi au serveur
  } catch (e) {
    out.exception = e.stack || String(e);
    try { await shot('erreur-matchups'); } catch (x) { /* rien */ }
  }
  fs.writeFileSync(path.join(dir, 'resultat-matchups.json'), JSON.stringify(out, null, 1));
  app.quit();
};
