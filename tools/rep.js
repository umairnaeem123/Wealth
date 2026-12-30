/* Dev helper: exact-string replacements that respect the file's line endings. Usage: const R = require('./rep')(path); R.rep(a, b); R.save(); */
const fs = require('fs');
module.exports = function (p) {
  let t = fs.readFileSync(p, 'utf8'); const CR = t.includes('\r\n');
  const fix = (s) => (CR ? s.replace(/\r?\n/g, '\r\n') : s);
  return {
    rep(a, b) { a = fix(a); b = fix(b); if (!t.includes(a)) throw new Error(p + ' — missing: ' + a.slice(0, 90)); if (t.split(a).length > 2) throw new Error(p + ' — not unique: ' + a.slice(0, 90)); t = t.replace(a, () => b); return this; },
    append(b) { t += fix(b); return this; },
    save() { fs.writeFileSync(p, t); }
  };
};
