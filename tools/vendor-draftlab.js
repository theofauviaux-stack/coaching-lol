#!/usr/bin/env node
// Copie le moteur de compos de Draft Lab (profils des champions, synergies, données du coach) dans l'app,
// sous forme d'un script classique pour l'interface : renderer/draftlab.js → window.DraftLabData.
// Usage : node tools/vendor-draftlab.js <dossier de draft-lab>
// Les modules ES (import / export) sont enveloppés chacun dans une fonction qui renvoie ses exports.
const fs = require('fs');
const path = require('path');

const src = process.argv[2];
if (!src || !fs.existsSync(path.join(src, 'src', 'synergy.js'))) {
  console.error('Usage : node tools/vendor-draftlab.js <dossier de draft-lab>');
  process.exit(1);
}
const MODULES = ['coach_fr', 'coachdata', 'champdb', 'synergy']; // ordre des dépendances
let version = '';
try { version = JSON.parse(fs.readFileSync(path.join(src, 'package.json'), 'utf8')).version || ''; } catch (e) { /* sans version */ }

const parts = [];
for (const name of MODULES) {
  let code = fs.readFileSync(path.join(src, 'src', name + '.js'), 'utf8');
  const exported = [];
  code = code.replace(/^import\s*\{([^}]+)\}\s*from\s*'\.\/([\w-]+)\.js';?\s*$/gm, (m, names, mod) => {
    if (!MODULES.includes(mod)) throw new Error(`${name}.js importe ${mod}.js, absent de la copie`);
    return `const {${names}} = M[${JSON.stringify(mod)}];`;
  });
  code = code.replace(/^export\s+(const|let|function|class)\s+([A-Za-z_$][\w$]*)/gm, (m, kw, id) => { exported.push(id); return `${kw} ${id}`; });
  if (/^\s*(import|export)\b/m.test(code)) throw new Error(`${name}.js : import ou export non pris en charge`);
  parts.push(`M[${JSON.stringify(name)}] = (function () {\n${code}\nreturn { ${exported.join(', ')} };\n})();`);
}

const out = `// Généré par tools/vendor-draftlab.js depuis Draft Lab ${version} : ne pas modifier à la main.
// Profils de composition (pentagone), synergies entre champions et données du coach, pour la Sélection.
(function () {
'use strict';
const M = {};
${parts.join('\n\n')}

window.DraftLabData = {
  version: ${JSON.stringify(version)},
  profileFor: M.champdb.profileFor, DB: M.champdb.DB,
  pair: M.synergy.pair, teamSynergy: M.synergy.teamSynergy, synergyWith: M.synergy.synergyWith, KINDS: M.synergy.KINDS,
  COACH: M.coachdata.COACH, fr: M.coach_fr.fr
};
})();
`;
const dest = path.join(__dirname, '..', 'renderer', 'draftlab.js');
fs.writeFileSync(dest, out);
console.log(`renderer/draftlab.js écrit (Draft Lab ${version}, ${Math.round(out.length / 1024)} Ko)`);
