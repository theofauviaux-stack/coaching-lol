'use strict';
// Note affichée à côté du jeu : consigne de l'exercice et mesures en direct (envoyées par le processus principal).
const $ = id => document.getElementById(id);
const esc = s => String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
window.overlay.onState(s => {
  $('t').textContent = s.title || 'Exercice';
  $('note').innerHTML = (s.note || []).map(x => `<li>${esc(x)}</li>`).join('');
  $('rows').innerHTML = (s.rows || []).map(r => `<div class="row ${r.k || ''}"><span>${esc(r.l)}</span><b>${esc(r.v)}</b></div>`).join('');
  $('bar').style.width = Math.round(Math.max(0, Math.min(1, s.progress || 0)) * 100) + '%';
  const st = $('status');
  st.className = 'status ' + (s.k || '');
  st.textContent = s.status || '';
});
