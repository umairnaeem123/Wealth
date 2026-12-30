/* Builds the single-file deployable index.html from src/.   Usage:  node build.js
 * No dependencies: it only concatenates the engine + UI scripts and the stylesheet into src/app.html. */
const fs = require('fs'), path = require('path');
const root = __dirname, src = path.join(root, 'src');
const VERSION = '3.1.0';
const ENGINE = ['core', 'rules', 'format', 'mortgage', 'invest', 'parity', 'property', 'strategy', 'wealth', 'model', 'expenses', 'assistant'];
const UI = ['charts', 'app', 'pages-home', 'pages-property', 'pages-wealth', 'pages-expenses', 'pages-budget', 'pages-tools', 'sync', 'report', 'selftest', 'boot'];
const read = (p) => fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n');

const parts = [];
ENGINE.forEach((f) => parts.push('// ---- engine/' + f + '.js\n' + read(path.join(src, 'engine', f + '.js'))));
const codeGs = read(path.join(root, 'Code.gs'));
parts.push('// ---- embedded Code.gs (shown on the Settings page so it can be copied into Apps Script)\n(function (r) { r.WL.CODE_GS = ' + JSON.stringify(codeGs) + '; r.WL.VERSION = ' + JSON.stringify(VERSION) + '; r.WL.BUILD_DATE = ' + JSON.stringify(new Date().toISOString().slice(0, 10)) + '; })(typeof globalThis !== "undefined" ? globalThis : this);');
UI.forEach((f) => { const p = path.join(src, 'ui', f + '.js'); if (fs.existsSync(p)) parts.push('// ---- ui/' + f + '.js\n' + read(p)); else console.warn('skip missing ui/' + f + '.js'); });

const js = parts.join('\n').replace(/<\/script/gi, '<\\/script');
const html = read(path.join(src, 'app.html')).replace('/*__CSS__*/', () => read(path.join(src, 'ui', 'styles.css'))).replace('/*__JS__*/', () => js).replace(/__VERSION__/g, VERSION);
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log('index.html written: ' + (html.length / 1024).toFixed(0) + ' KB, v' + VERSION);
