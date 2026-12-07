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

// taille proportionnelle à l'écran du jeu (1.6.71) et mode « Placer la note »
window.overlay.onZoom(k => { document.body.style.zoom = String(k || 1); });
window.overlay.onCalib(on => { document.body.classList.toggle('calib', !!on); });
document.addEventListener('click', e => { const b = e.target.closest('.cal button'); if (b) window.overlay.calib(b.dataset.a); });
document.addEventListener('keydown', e => { if (!document.body.classList.contains('calib')) return; if (e.key === 'Escape') window.overlay.calib('cancel'); if (e.key === 'Enter') window.overlay.calib('save'); });
