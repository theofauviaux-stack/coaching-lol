// Écran du joueur en direct, vu des deux apps (lancé par tests/e2e-pov.js). PHASE=coach ou joueur.
module.exports = async function ({ app, win, fs, path }) {
  const { BrowserWindow } = require('electron');
  const dir = process.env.SYNC_DIR;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const js = code => win.webContents.executeJavaScript(code);
  const shot = async (name, w = win) => { await wait(500); fs.writeFileSync(path.join(dir, name + '.png'), (await w.webContents.capturePage()).toPNG()); };
  const until = async (code, ms = 40000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(code)) return true; await wait(300); } throw new Error('délai dépassé : ' + code); };
  const waitFile = async (name, ms = 120000) => { const t = Date.now(); while (!fs.existsSync(path.join(dir, name))) { if (Date.now() - t > ms) throw new Error('attente ' + name); if (fs.readdirSync(dir).some(f => f.startsWith('echec-'))) throw new Error('l\'autre app a échoué'); await wait(200); } };
  const mark = name => fs.writeFileSync(path.join(dir, name), '1');
  const type = async code => { await js(`(() => { const e = document.querySelector('.wl-eye'); if (e) e.click(); return 1; })()`); await wait(450); for (const k of code) { await js(`document.querySelector('[data-key="${k}"]').click()`); await wait(80); } await wait(900); };
  const out = { phase: process.env.PHASE };
  try {
    await wait(1200);
    if (process.env.PHASE === 'coach') {
      await type('4821');
      await until(`state.data.coach && state.data.coach.cloud.linked`);
      mark('coach-pret');
      // le joueur apparaît dans « En direct »
      await until(`(state.data.povLive || []).length === 1`, 90000);
      await js(`state.page = 'direct'; render(); 0`);
      await until(`!!document.querySelector('.pov-card [data-action="pov-open"]')`);
      out.carte = await js(`document.querySelector('.pov-card').innerText.replace(/\\s+/g, ' ').trim()`);
      out.badge = await js(`(document.querySelector('.nav [data-page="direct"] .badge, [data-page="direct"] .nav-badge, [data-page="direct"] .badge') || {}).textContent || ''`);
      await shot('p1-coach-en-direct');
      await js(`document.querySelector('.pov-card [data-action="pov-open"]').click(); 0`);
      // fenêtre de visionnage : de vraies images arrivent
      let view = null;
      for (let i = 0; i < 60 && !view; i++) { view = BrowserWindow.getAllWindows().find(w => /^Écran de /.test(w.getTitle())); await wait(250); }
      out.titre = view ? view.getTitle() : null;
      const t0 = Date.now();
      let a = null, b = null;
      while (Date.now() - t0 < 60000) {
        a = await view.webContents.executeJavaScript(`({ w: document.getElementById('v').videoWidth, t: document.getElementById('v').currentTime, live: !document.getElementById('live').classList.contains('off'), msg: document.getElementById('msg').innerText.trim() })`);
        if (a.w > 0 && a.t > 0.5 && a.live) break;
        await wait(500);
      }
      await wait(2000);
      b = await view.webContents.executeJavaScript(`({ w: document.getElementById('v').videoWidth, h: document.getElementById('v').videoHeight, t: document.getElementById('v').currentTime })`);
      out.video = { avant: a, apres: b };
      await shot('p2-coach-fenetre', view);
      await js(`render(); 0`);
      out.boutonApres = await js(`document.querySelector('.pov-card [data-action="pov-open"]').textContent.trim()`);
      mark('coach-regarde');
      await waitFile('joueur-a-coupe');
      const msg = () => view.webContents.executeJavaScript(`document.getElementById('msg').innerText.replace(/\\s+/g, ' ').trim()`);
      for (let i = 0; i < 40 && !/coupé/.test(await msg()); i++) await wait(250);
      await wait(5000); // la liste du coach se met à jour entre-temps : le message reste
      out.msgCoupe = await msg();
      await shot('p5-coach-coupe', view);
      view.close();
      mark('coach-ferme');
      await waitFile('joueur-fini');
    } else {
      await type('7391');
      await until(`state.data.session && state.data.session.role === 'joueur'`);
      await waitFile('coach-pret');
      // son accord, sur sa page Séances
      await js(`state.page = 'seances'; render(); 0`);
      await until(`!!document.querySelector('.pov-set [data-action="pov-share"]')`);
      out.avant = await js(`document.querySelector('.pov-set').innerText.replace(/\\s+/g, ' ').trim().slice(0, 80)`);
      await js(`document.querySelector('.pov-set [data-action="pov-share"]').click(); 0`);
      await until(`state.data.pov && state.data.pov.share && state.data.pov.live`, 60000);
      out.carte = await js(`document.querySelector('.pov-set').innerText.replace(/\\s+/g, ' ').trim()`);
      await shot('p3-joueur-seances');
      await waitFile('coach-regarde');
      await until(`state.data.pov.watched && !!document.querySelector('.pov-banner')`);
      out.bandeau = await js(`document.querySelector('.pov-banner').innerText.replace(/\\s+/g, ' ').trim()`);
      await shot('p4-joueur-bandeau');
      await js(`document.querySelector('.pov-banner [data-action="pov-stop"]').click(); 0`);
      await until(`!state.data.pov.watched && !document.querySelector('.pov-banner') && state.data.pov.stopped`, 30000);
      out.apresCoupure = true;
      out.reprendre = await js(`!!document.querySelector('.pov-set [data-action="pov-resume"]')`);
      mark('joueur-a-coupe');
      await waitFile('coach-ferme');
      // il coupe le partage : plus dans la liste du coach
      await js(`document.querySelector('.pov-set [data-action="pov-share"]').click(); 0`);
      await until(`!state.data.pov.share && !state.data.pov.live`);
      out.coupe = true;
      mark('joueur-fini');
    }
  } catch (e) {
    out.exception = e.message;
    try { out.etat = await js(`JSON.stringify({ pov: state.data.pov, povLive: state.data.povLive, page: state.page })`); } catch (x) { /* fenêtre fermée */ }
    mark('echec-' + process.env.PHASE);
  }
  fs.writeFileSync(path.join(dir, 'resultat-' + process.env.PHASE + '.json'), JSON.stringify(out, null, 1));
  app.quit();
};
