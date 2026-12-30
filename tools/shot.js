/* Dev helper: screenshot a page with a chosen state, without touching the real browser profile.
 * usage: node tools/shot.js <out.png> <#hash> [width] [height] ['{"state":"patch"}'] ['{"ui":"patch"}'] [preset] ['js to run after load']
 * Writes tests/out/shot_page.html (index.html + a script that seeds localStorage) and runs headless Chrome on it. */
const fs = require('fs'), path = require('path'), cp = require('child_process');
const root = path.join(__dirname, '..');
require(path.join(root, 'tests', 'load.js'));
const m = globalThis.WL.model;
const [out, hash, w, h, patch, uiPatch, preset, run] = process.argv.slice(2);
const state = m.merge(m.presetState(preset || 'calgary'), JSON.parse(patch || '{}'));
const doc = { schemaVersion: m.SCHEMA_VERSION, state, sample: true, scenarios: [], rulesOverrides: {}, history: [], sync: {}, market: {}, ui: Object.assign({ theme: 'light', palette: 'classic', font: 'system', navCollapsed: false }, JSON.parse(uiPatch || '{}')), deviceId: 'shot', updatedAt: '' };
let html2; const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace('<script>', () => '<script>try{localStorage.clear();localStorage.setItem("wealthlens_v3",' + JSON.stringify(JSON.stringify(doc)) + ');}catch(e){}</script>\n<script>');
const page = path.join(root, 'tests', 'out', 'shot_page.html');
if (run) html2 = html.replace('</body>', () => '<script>setTimeout(function(){' + run + '},300)</script></body>');
fs.writeFileSync(page, typeof html2 === 'string' ? html2 : html);
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
cp.spawnSync(chrome, ['--headless', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--user-data-dir=' + path.join(root, 'tests', 'out', 'chrome-profile-shot'), '--virtual-time-budget=6000', '--window-size=' + (w || 1440) + ',' + (h || 1400), '--screenshot=' + path.join(root, 'tests', 'out', out), 'file:///' + page.replace(/\\/g, '/') + (hash || '')], { stdio: 'ignore' });
console.log('wrote tests/out/' + out);
