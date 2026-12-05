// Audit des exercices et des leçons, vu de l'app (lancé par tests/audit-exercices.js). PHASE=coach ou joueur.
// coach  : chaque exercice de la banque ouvert (consigne, cible par rôle, schéma), capture de chaque fiche.
// joueur : chaque leçon de chaque cours, chaque interaction jouée avec la bonne puis une mauvaise réponse,
//          chaque quiz réussi puis raté ; tout ce qui ne se comporte pas comme prévu est noté dans « problemes ».
module.exports = async function ({ app, win, fs, path }) {
  const dir = process.env.SYNC_DIR;
  const shots = path.join(dir, 'captures');
  fs.mkdirSync(shots, { recursive: true });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const js = code => win.webContents.executeJavaScript(code);
  const until = async (code, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await js(code)) return true; await wait(300); } throw new Error('délai dépassé : ' + code); };
  const mark = name => fs.writeFileSync(path.join(dir, name), '1');
  const type = async code => { await js(`(() => { const e = document.querySelector('.wl-eye'); if (e) e.click(); return 1; })()`); await wait(450); for (const k of code) { await js(`document.querySelector('[data-key="${k}"]').click()`); await wait(80); } await wait(900); };
  const out = { phase: process.env.PHASE, problemes: [], banque: [], cours: [] };
  const pb = (ou, msg) => out.problemes.push({ ou, msg });
  // capture d'un élément (fenêtre agrandie pour qu'il tienne en entier)
  const shotEl = async (sel, name) => {
    const r = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; e.scrollIntoView({ block: 'start' }); const b = e.getBoundingClientRect(); return { x: Math.max(0, Math.floor(b.left)), y: Math.max(0, Math.floor(b.top)), width: Math.ceil(b.width), height: Math.ceil(Math.min(b.height, window.innerHeight - Math.max(0, b.top))) }; })()`);
    if (!r || !r.width || !r.height) return;
    await wait(200);
    fs.writeFileSync(path.join(shots, name + '.png'), (await win.webContents.capturePage(r)).toPNG());
  };
  const click = async (sel, ms = 120) => { const ok = await js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return false; e.click(); return true; })()`); await wait(ms); return ok; };
  const text = sel => js(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); return e ? e.innerText.replace(/\\s+/g, ' ').trim() : null; })()`);
  try {
    win.setSize(1440, 2400);
    await wait(1200);
    if (process.env.PHASE === 'coach') {
      await type('4821');
      await until(`state.data.coach && state.data.coach.cloud.linked`);
      // ------------------------------------------------------------ banque d'exercices
      await js(`state.page = 'seances'; state.seancesTab = 'banque'; state.exAllRoles = true; state.exTheme = 'all'; render(); 0`);
      const list = await js(`Exercises.LIST.map(x => ({ id: x.id, roles: x.roles || null, target: x.target || null, fields: x.fields.map(f => f.k + ':' + f.type + (f.target ? ':cible' : '')), kpi: x.kpi || null, schema: x.schema ? x.schema.type : null, link: x.link ? x.link.url : null }))`);
      for (const ex of list) {
        await js(`state.exOpen = ${JSON.stringify(ex.id)}; render(); 0`);
        await wait(150);
        const sel = `.excard.open`;
        const rendu = await js(`(() => { const c = document.querySelector('.excard.open'); if (!c) return null; const svg = c.querySelector('svg'); return { texte: c.innerText.replace(/\\s+/g, ' ').trim(), svg: svg ? svg.outerHTML.length : 0, svgTexte: svg ? [...svg.querySelectorAll('text')].map(t => t.textContent).join(' | ') : '' }; })()`);
        if (!rendu) { pb('banque/' + ex.id, 'fiche non affichée'); continue; }
        if (/undefined|NaN|null/.test(rendu.texte + ' ' + rendu.svgTexte)) pb('banque/' + ex.id, 'texte avec undefined/NaN/null : ' + rendu.svgTexte.slice(0, 200));
        if (ex.schema && !rendu.svg) pb('banque/' + ex.id, 'schéma absent');
        // cible par rôle
        const cibles = await js(`(() => { const x = Exercises.byId(${JSON.stringify(ex.id)}); return ['Top', 'Jungle', 'Mid', 'ADC', 'Support'].map(r => r + ' ' + Exercises.targetFor(x, r)); })()`);
        // une cible se vérifie soit par un champ de fiche marqué « cible », soit par la mesure automatique (kpi)
        if (ex.target && !ex.kpi && ex.fields.every(f => !/:cible$/.test(f))) pb('banque/' + ex.id, 'cible sans champ de fiche marqué « cible » ni mesure automatique');
        if (!ex.target && ex.fields.some(f => /:cible$/.test(f))) pb('banque/' + ex.id, 'champ « cible » sans cible');
        // « Parties après 2 défaites » : compté à part (Stats.stopRule), pas dans Stats.METRICS
        if (ex.kpi && ex.kpi !== 'Parties après 2 défaites' && !(await js(`!!Stats.METRICS[${JSON.stringify(ex.kpi)}]`))) pb('banque/' + ex.id, 'indicateur inconnu : ' + ex.kpi);
        out.banque.push(Object.assign({}, ex, { cibles, texte: rendu.texte, schemaTexte: rendu.svgTexte }));
        await shotEl(sel, 'banque-' + ex.id);
      }
      mark('coach-fini');
    } else {
      await type('7391');
      await until(`state.data.session && state.data.session.role === 'joueur'`);
      await js(`state.page = 'cours'; render(); 0`);
      await wait(400);
      const courses = await js(`Courses.LIST.map(c => ({ id: c.id, t: c.t, roles: c.roles, lessons: c.lessons.map(l => ({ id: l.id, t: l.t, widgets: l.blocks.filter(b => b.w).map(b => ({ w: b.w, id: b.id })) })), quiz: c.quiz.length, practice: c.practice }))`);
      const B = id => `Courses.LIST.flatMap(c => c.lessons.flatMap(l => l.blocks)).find(b => b.id === ${JSON.stringify(id)})`;
      const W = id => `#w-${id}`;
      const fbs = id => js(`[...document.querySelectorAll('#w-${id} .cs-fb')].map(e => (e.classList.contains('ok') ? 'OK ' : 'KO ') + e.innerText.replace(/\\s+/g, ' ').trim())`);
      const reset = id => click(`[data-action="c-reset"][data-w="${id}"]`);
      for (const c of courses) {
        const rc = { id: c.id, t: c.t, lecons: [] };
        out.cours.push(rc);
        for (let li = 0; li < c.lessons.length; li++) {
          const l = c.lessons[li];
          await js(`state.cours = { id: ${JSON.stringify(c.id)}, step: ${li} }; state.cq = null; render(); document.querySelector('#page').scrollTop = 0; 0`);
          await wait(250);
          const lt = await text('#page');
          if (/undefined|NaN|\*\*/.test(lt)) pb(c.id + '/' + l.id, 'texte suspect (undefined, NaN ou ** non interprété)');
          const rl = { id: l.id, t: l.t, texte: lt, w: [] };
          rc.lecons.push(rl);
          await shotEl('#page', `cours-${c.id}-${li + 1}-${l.id}`);
          for (const w of l.widgets) {
            const r = { w: w.w, id: w.id };
            rl.w.push(r);
            const where = c.id + '/' + l.id + '/' + w.id;
            if (w.w === 'choice' || w.w === 'map') {
              const list = await js(`(${B(w.id)}).${w.w === 'choice' ? 'opts' : 'zones'}.map(o => !!o.ok)`);
              const okIdx = list.indexOf(true);
              if (list.filter(Boolean).length !== 1) pb(where, list.filter(Boolean).length + ' bonnes réponses au lieu d\'une');
              await click(`button[data-action="c-${w.w}"][data-w="${w.id}"][data-v="${okIdx}"]`);
              r.bonne = await fbs(w.id);
              if (!(r.bonne.length === 1 && /^OK/.test(r.bonne[0]))) pb(where, 'bonne réponse mal corrigée : ' + JSON.stringify(r.bonne));
              await shotEl(W(w.id), `w-${w.id}`);
              await reset(w.id);
              r.mauvaises = [];
              for (let i = 0; i < list.length; i++) {
                if (i === okIdx) continue;
                await click(`button[data-action="c-${w.w}"][data-w="${w.id}"][data-v="${i}"]`);
                const f = await fbs(w.id);
                r.mauvaises.push(f);
                if (!(f.length === 2 && /^KO/.test(f[0]) && /^OK/.test(f[1]))) pb(where, 'mauvaise réponse ' + i + ' mal corrigée : ' + JSON.stringify(f));
                await reset(w.id);
              }
            } else if (w.w === 'order') {
              const n = await js(`(${B(w.id)}).items.length`);
              for (let i = 0; i < n; i++) await click(`[data-action="c-order"][data-w="${w.id}"][data-v="${i}"]`);
              r.bonne = await fbs(w.id);
              if (!/^OK Bon ordre/.test(r.bonne[0] || '')) pb(where, 'bon ordre refusé : ' + JSON.stringify(r.bonne));
              await shotEl(W(w.id), `w-${w.id}`);
              await reset(w.id);
              for (let i = n - 1; i >= 0; i--) await click(`[data-action="c-order"][data-w="${w.id}"][data-v="${i}"]`);
              r.mauvaise = await fbs(w.id);
              if (!/^KO Le bon ordre/.test(r.mauvaise[0] || '')) pb(where, 'mauvais ordre accepté : ' + JSON.stringify(r.mauvaise));
              await reset(w.id);
            } else if (w.w === 'scenario') {
              const steps = await js(`(${B(w.id)}).steps.map(s => s.opts.map(o => !!o.ok))`);
              steps.forEach((s, k) => { if (s.filter(Boolean).length !== 1) pb(where, 'étape ' + (k + 1) + ' : ' + s.filter(Boolean).length + ' bonnes réponses'); });
              for (let k = 0; k < steps.length; k++) await click(`[data-action="c-scen"][data-w="${w.id}"][data-k="${k}"][data-v="${steps[k].indexOf(true)}"]`);
              r.bonne = await text(`#w-${w.id} .cs-score`);
              if (!new RegExp('^' + steps.length + '/' + steps.length).test(r.bonne || '')) pb(where, 'parcours parfait mal compté : ' + r.bonne);
              r.feedbacks = await fbs(w.id);
              await shotEl(W(w.id), `w-${w.id}`);
              await reset(w.id);
              for (let k = 0; k < steps.length; k++) await click(`[data-action="c-scen"][data-w="${w.id}"][data-k="${k}"][data-v="${steps[k].indexOf(false)}"]`);
              r.mauvaise = await text(`#w-${w.id} .cs-score`);
              r.feedbacksMauvais = await fbs(w.id);
              if (!/^0\//.test(r.mauvaise || '')) pb(where, 'parcours raté mal compté : ' + r.mauvaise);
              await reset(w.id);
            } else if (w.w === 'match') {
              const m = await js(`(() => { const b = ${B(w.id)}; return { n: b.choices.length, a: b.items.map(i => i.a) }; })()`);
              m.a.forEach((a, i) => { if (!(a >= 0 && a < m.n)) pb(where, 'situation ' + (i + 1) + ' : réponse hors des choix'); });
              for (let i = 0; i < m.a.length; i++) await click(`[data-action="c-match"][data-w="${w.id}"][data-k="${i}"][data-v="${m.a[i]}"]`);
              r.bonne = await text(`#w-${w.id} .cs-score`);
              if (!new RegExp('^' + m.a.length + '/' + m.a.length).test(r.bonne || '')) pb(where, 'tout juste mal compté : ' + r.bonne);
              await shotEl(W(w.id), `w-${w.id}`);
              await reset(w.id);
              for (let i = 0; i < m.a.length; i++) await click(`[data-action="c-match"][data-w="${w.id}"][data-k="${i}"][data-v="${(m.a[i] + 1) % m.n}"]`);
              r.mauvaise = await text(`#w-${w.id} .cs-score`);
              if (!/^0\//.test(r.mauvaise || '')) pb(where, 'tout faux mal compté : ' + r.mauvaise);
              await reset(w.id);
            } else if (w.w === 'quick') {
              const q = await js(`(() => { const b = ${B(w.id)}; return { secs: b.secs, a: b.items.map(i => i.a) }; })()`);
              await click(`[data-action="c-quick-go"][data-w="${w.id}"]`);
              r.reponses = [];
              for (let i = 0; i < q.a.length; i++) {
                await click(`[data-action="c-quick"][data-w="${w.id}"][data-v="${q.a[i] ? 1 : 0}"]`);
                const f = await fbs(w.id);
                r.reponses.push(f[0]);
                if (!/^OK/.test(f[0] || '')) pb(where, 'situation ' + (i + 1) + ' : bonne réponse mal corrigée ' + JSON.stringify(f));
                await click(`[data-action="c-quick-next"][data-w="${w.id}"]`);
              }
              r.bonne = await text(`#w-${w.id} .cs-score`);
              if (!/parfait/.test(r.bonne || '')) pb(where, 'tout juste sans « parfait » : ' + r.bonne);
              await shotEl(W(w.id), `w-${w.id}`);
              await reset(w.id);
              // trop tard : on laisse passer le temps sur la première situation
              await click(`[data-action="c-quick-go"][data-w="${w.id}"]`);
              await wait(q.secs * 1000 + 700);
              r.tropTard = (await fbs(w.id))[0];
              if (!/^KO Trop tard/.test(r.tropTard || '')) pb(where, 'délai dépassé non signalé : ' + r.tropTard);
              await reset(w.id);
            } else if (w.w === 'wave') {
              const frames = await js(`(() => { const b = ${B(w.id)}; return Courses.WAVES[b.mode].frames.map(f => [f.ally, f.enemy]); })()`);
              r.etapes = [];
              for (let f = 0; f < frames.length; f++) {
                await click(`[data-action="c-wave"][data-w="${w.id}"][data-v="${f}"]`);
                const vu = await js(`(() => { const s = document.querySelector('#w-${w.id} svg.cs-wave'); const n = cls => [...s.querySelectorAll('circle.mn.' + cls)].filter(c => c.style.opacity === '1' && !c.closest('.wv-key')).length; return [n('ally'), n('enemy'), document.querySelector('#w-${w.id} .cs-wave-note').innerText.trim()]; })()`);
                r.etapes.push(vu);
                if (vu[0] !== frames[f][0] || vu[1] !== frames[f][1]) pb(where, 'étape ' + (f + 1) + ' : minions affichés ' + vu.slice(0, 2) + ' au lieu de ' + frames[f]);
                if (f === frames.length - 1) await shotEl(W(w.id), `w-${w.id}`);
              }
            } else if (w.w === 'check') {
              const n = await js(`(${B(w.id)}).items.length`);
              for (let i = 0; i < n; i++) { await click(`[data-action="c-check"][data-w="${w.id}"][data-v="${i}"]`, 500); }
              await wait(800);
              r.fin = await text(`#w-${w.id} .tiny`);
              if (!new RegExp('^' + n + '/' + n).test(r.fin || '')) pb(where, 'cases cochées non gardées : ' + r.fin);
              await shotEl(W(w.id), `w-${w.id}`);
              for (let i = 0; i < n; i++) { await click(`[data-action="c-check"][data-w="${w.id}"][data-v="${i}"]`, 500); }
            } else if (w.w === 'scale') {
              const tips = await js(`(${B(w.id)}).tips`);
              r.notes = [];
              for (let v = 1; v <= tips.length; v++) {
                await click(`[data-action="c-scale"][data-w="${w.id}"][data-v="${v}"]`, 400);
                const f = (await fbs(w.id))[0] || '';
                r.notes.push(f);
                if (f.slice(3) !== tips[v - 1]) pb(where, 'note ' + v + ' : conseil affiché « ' + f + ' »');
              }
              await shotEl(W(w.id), `w-${w.id}`);
            } else if (w.w === 'cs') {
              r.valeurs = [];
              for (const v of [20, 46, 55, 64, 69, 70, 79, 80, 110]) {
                await js(`(() => { const e = document.getElementById('r-${w.id}'); e.value = ${v}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
                await wait(120);
                r.valeurs.push(v + ' → ' + (await text(`#o-${w.id}`)));
              }
              await shotEl(W(w.id), `w-${w.id}`);
            } else if (w.w === 'wincon') {
              r.phrases = await js(`(() => { const s = document.querySelector('#w-${w.id} select[data-k="gagne"]'); return [...s.options].map(o => o.textContent); })()`);
              r.exemple = await text(`#wc-${w.id}`);
              await shotEl(W(w.id), `w-${w.id}`);
            } else if (w.w === 'adc') {
              const names = await js(`Courses.ADCS.map(a => a.name)`);
              r.sansImage = [];
              for (const nm of names) {
                await click(`[data-action="c-adc"][data-w="${w.id}"][data-v="${nm.replace(/"/g, '\\"')}"]`, 60);
                const ok = await js(`!!document.querySelector('#w-${w.id} .cs-adc-h img')`);
                if (!ok) r.sansImage.push(nm);
              }
              // les icônes doivent vraiment s'afficher (Kai'Sa et Vel'Koz étaient en 404 avant la 1.6.57)
              await js(`Promise.all([...document.querySelectorAll('#w-${w.id} img')].map(i => i.complete ? 0 : new Promise(r => { i.onload = i.onerror = r; setTimeout(r, 8000); })))`);
              r.iconesCassees = await js(`[...document.querySelectorAll('#w-${w.id} .cs-champ')].filter(b => { const i = b.querySelector('img'); return !i || !i.naturalWidth; }).map(b => b.innerText.trim())`);
              if (r.iconesCassees.length) pb(where, 'icônes non affichées : ' + r.iconesCassees.join(', '));
              await shotEl(W(w.id), `w-${w.id}`);
            } else if (w.w === 'roam') {
              const n = await js(`document.querySelectorAll('#w-${w.id} [data-action="c-roam"]').length`);
              r.aucun = await text(`#w-${w.id} .cs-verdict`);
              for (let i = 0; i < 3; i++) await click(`[data-action="c-roam"][data-w="${w.id}"][data-v="${i}"]`, 60);
              r.troisConditions = await text(`#w-${w.id} .cs-verdict`);
              for (let i = 3; i < n; i++) await click(`[data-action="c-roam"][data-w="${w.id}"][data-v="${i}"]`, 60);
              r.tout = await text(`#w-${w.id} .cs-verdict`);
              await shotEl(W(w.id), `w-${w.id}`);
              if (!/Reste en lane/.test(r.aucun) || !/Roam possible/.test(r.troisConditions) || !/Go roam/.test(r.tout)) pb(where, 'verdicts : ' + [r.aucun, r.troisConditions, r.tout].join(' / '));
            } else if (w.w === 'deaths') {
              r.sansDonnees = await text(W(w.id));
              await js(`player().trends = { games: 12, perGame: 4.2, points: [{ x: 4000, y: 9000, t: 300000, zone: 'Botlane' }, { x: 11000, y: 6000, t: 1200000, zone: 'Jungle adverse' }], zones: [{ label: 'Botlane', n: 7 }], windows: [{ label: '5-10 min', n: 6 }], sentences: ['Tu meurs souvent botlane entre 5 et 10 min.'] }; render(); 0`);
              await wait(200);
              r.avecDonnees = await text(W(w.id));
              await shotEl(W(w.id), `w-${w.id}`);
            }
          }
        }
        // ------------------------------------------------------------ quiz
        await js(`state.cours = { id: ${JSON.stringify(c.id)}, step: ${c.lessons.length} }; state.cq = { id: ${JSON.stringify(c.id)}, i: 0, ans: [] }; render(); 0`);
        await wait(200);
        const quiz = await js(`Courses.byId(${JSON.stringify(c.id)}).quiz.map(q => ({ q: q.q, n: q.opts.length, a: q.a }))`);
        rc.quiz = [];
        for (let i = 0; i < quiz.length; i++) {
          if (!(quiz[i].a >= 0 && quiz[i].a < quiz[i].n)) pb(c.id + '/quiz ' + (i + 1), 'réponse hors des choix');
          await click(`[data-action="c-quiz"][data-v="${quiz[i].a}"]`);
          rc.quiz.push(await text('.cs-quiz, #page .cs-q'));
          if (i === 0) await shotEl('#page', `quiz-${c.id}`);
          await click(`[data-action="c-quiz-next"]`, 250);
        }
        rc.scoreParfait = await text('.cs-result .cs-big b');
        if (rc.scoreParfait !== quiz.length + '/' + quiz.length) pb(c.id + '/quiz', 'score parfait affiché ' + rc.scoreParfait);
        await click(`[data-action="c-quiz-again"]`);
        for (let i = 0; i < quiz.length; i++) {
          await click(`[data-action="c-quiz"][data-v="${(quiz[i].a + 1) % quiz[i].n}"]`);
          await click(`[data-action="c-quiz-next"]`, 200);
        }
        rc.scoreRate = await text('.cs-result .cs-big b');
        if (rc.scoreRate !== '0/' + quiz.length) pb(c.id + '/quiz', 'score raté affiché ' + rc.scoreRate);
        // mise en pratique
        await js(`state.cours = { id: ${JSON.stringify(c.id)}, step: ${c.lessons.length + 1} }; render(); document.querySelector('#page').scrollTop = 0; 0`);
        await wait(250);
        rc.pratique = await text('#page');
        const manquants = c.practice.exercises.filter(id => !rc.pratique.includes('')).length;
        if (manquants) pb(c.id + '/pratique', 'exercices absents');
        await shotEl('#page', `pratique-${c.id}`);
      }
    }
  } catch (e) {
    out.exception = e.stack || String(e);
    try { fs.writeFileSync(path.join(shots, 'erreur-' + process.env.PHASE + '.png'), (await win.webContents.capturePage()).toPNG()); } catch (x) { /* rien */ }
  }
  fs.writeFileSync(path.join(dir, 'audit-' + process.env.PHASE + '.json'), JSON.stringify(out, null, 1));
  app.quit();
};
