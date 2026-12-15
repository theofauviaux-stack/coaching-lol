// Construit le site de l'app mobile du coach (1.6.86) : mobile/ + logos des équipes + polices + adresse du serveur.
// Usage : node tools/build-mobile.js <dossier> [url du serveur] [clé publique]   (sans url : src/cloud-config.json)
// Publié sur GitHub Pages par .github/workflows/pages.yml ; utilisé aussi par les tests (serveur factice).
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, 'dist-mobile'));
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'teams'), { recursive: true });
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
for (const f of fs.readdirSync(path.join(root, 'mobile'))) fs.copyFileSync(path.join(root, 'mobile', f), path.join(out, f));
fs.copyFileSync(path.join(root, 'renderer', 'teams.js'), path.join(out, 'teams.js'));
for (const f of fs.readdirSync(path.join(root, 'renderer', 'teams'))) fs.copyFileSync(path.join(root, 'renderer', 'teams', f), path.join(out, 'teams', f));
for (const f of fs.readdirSync(path.join(root, 'renderer', 'fonts')).filter(f => /\.woff2$/.test(f))) fs.copyFileSync(path.join(root, 'renderer', 'fonts', f), path.join(out, 'fonts', f));
let url = process.argv[3], key = process.argv[4];
if (!url) { const c = JSON.parse(fs.readFileSync(path.join(root, 'src', 'cloud-config.json'), 'utf8')); url = c.url; key = c.publicKey; }
// adresse et clé publique : publiques par conception (seules les fonctions SQL sont ouvertes)
fs.writeFileSync(path.join(out, 'config.js'), 'window.CLOL_CONFIG = ' + JSON.stringify({ url: String(url).replace(/\/+$/, ''), key }) + ';\n');
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log('Site mobile :', out);
