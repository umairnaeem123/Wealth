/**
 * WealthLens — Google Sheets sync (Apps Script web app), API version 3.
 *
 * SETUP (once)
 *   1. Create a new Google Sheet in YOUR Google account. Extensions → Apps Script.
 *   2. Replace the default code with this whole file. Save.
 *   3. In the editor choose the function "setup" and press Run. Approve the permission prompt
 *      (the script only touches this one spreadsheet). Open "Execution log" and copy the token.
 *   4. Deploy → New deployment → type "Web app". Execute as: Me. Who has access: Anyone.
 *      Copy the web app URL (it ends in /exec).
 *   5. In WealthLens → Settings → Google Sheets sync, paste the URL and the token.
 *
 * SECURITY
 *   "Anyone" access is required so the browser can reach the script without a Google login,
 *   which means the URL alone must not be enough. Every request must carry the secret token
 *   created by setup(). Keep the URL and token private; never commit them to a repository.
 *   To revoke access, run "rotateToken" and paste the new token into the app.
 *
 * WHAT IT STORES (all inside this spreadsheet)
 *   WL_Data            the full backup as JSON, split across cells (source of truth)
 *   WL_Meta            schema version, revision counter, timestamp, device, checksum
 *   WL_Backups         the previous 30 versions (a push never destroys the last copy)
 *   Profile_&_Inputs   readable copy of the inputs        (rewritten on every push)
 *   Saved_Scenarios    readable list of saved scenarios   (rewritten on every push)
 *   Comparison_Ledger  readable rent-vs-buy ledger        (rewritten on every push)
 *   Expense_Scenarios  expense planner: one row per figure, one column per scenario. EDITABLE:
 *                      change the numbers here (by hand or with the Sheets assistant), then Pull in the app.
 *   Expense_History    your imported spending history (view only)
 *   Editing the readable sheets does NOT change what the app pulls; they are for viewing.
 *   Cells in WL_Data / WL_Meta / WL_Backups start with "~" so Sheets keeps them as plain text.
 */

var WL_API_VERSION = 3;
var WL_MIN_SCHEMA = 3;
var WL_CHUNK = 40000;       // characters per cell (the Sheets limit is 50,000)
var WL_KEEP_BACKUPS = 30;
var WL_MAX_BODY = 4000000;  // refuse absurd payloads
var WL_MARK = '~';          // text marker: stops Sheets from parsing a cell as a formula, number or date

/** Run once from the editor. Creates the secret token and prints it to the execution log. */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('WL_TOKEN');
  if (!token) { token = wlNewToken_(); props.setProperty('WL_TOKEN', token); }
  Logger.log('WealthLens sync token (paste into the app, keep it private): ' + token);
  return token;
}

/** Run from the editor to invalidate the old token and create a new one. */
function rotateToken() {
  var token = wlNewToken_();
  PropertiesService.getScriptProperties().setProperty('WL_TOKEN', token);
  Logger.log('New WealthLens sync token: ' + token);
  return token;
}

function wlNewToken_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }

/** GET never returns data. It only identifies the service so the app can check the URL. */
function doGet(e) {
  return wlJson_({ ok: true, service: 'WealthLens', apiVersion: WL_API_VERSION, message: 'Use the WealthLens app to sync. Data is only returned to POST requests that carry the token.' });
}

function doPost(e) {
  var req;
  try {
    var body = e && e.postData && e.postData.contents;
    if (!body) return wlJson_({ ok: false, code: 'bad_request', error: 'Empty request.' });
    if (body.length > WL_MAX_BODY) return wlJson_({ ok: false, code: 'too_large', error: 'Request is too large.' });
    req = JSON.parse(body);
  } catch (err) {
    return wlJson_({ ok: false, code: 'bad_request', error: 'Request is not valid JSON.' });
  }
  var expected = PropertiesService.getScriptProperties().getProperty('WL_TOKEN');
  if (!expected) return wlJson_({ ok: false, code: 'not_setup', error: 'Run the setup function in the Apps Script editor first.' });
  if (!req || typeof req.token !== 'string' || !wlSafeEqual_(req.token, expected)) return wlJson_({ ok: false, code: 'unauthorized', error: 'Wrong or missing token.' });

  var lock = LockService.getScriptLock();
  try { lock.waitLock(20000); } catch (err) { return wlJson_({ ok: false, code: 'busy', error: 'Another sync is in progress. Try again in a moment.' }); }
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (req.action === 'ping') return wlJson_(wlMerge_({ ok: true, apiVersion: WL_API_VERSION }, wlReadMeta_(ss)));
    if (req.action === 'pull') return wlJson_(wlPull_(ss));
    if (req.action === 'push') return wlJson_(wlPush_(ss, req));
    if (req.action === 'pull_expenses') return wlJson_(wlPullExpenses_(ss));
    if (req.action === 'push_expenses') return wlJson_(wlPushExpenses_(ss, req));
    return wlJson_({ ok: false, code: 'bad_request', error: 'Unknown action.' });
  } catch (err) {
    return wlJson_({ ok: false, code: 'server_error', error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------------- actions

function wlPull_(ss) {
  var meta = wlReadMeta_(ss);
  var text = wlReadChunks_(ss);
  if (!text) return wlMerge_({ ok: true, apiVersion: WL_API_VERSION, empty: true }, meta);
  var payload;
  try { payload = JSON.parse(text); } catch (err) { return { ok: false, code: 'corrupt', error: 'The data stored in the sheet could not be read. Restore a row from WL_Backups.' }; }
  return wlMerge_({ ok: true, apiVersion: WL_API_VERSION, payload: payload }, meta);
}

function wlPush_(ss, req) {
  var p = req.payload;
  var problem = wlValidate_(p);
  if (problem) return { ok: false, code: 'invalid', error: problem };
  var meta = wlReadMeta_(ss);
  var checksum = String(p.checksum || '');

  // Duplicate prevention: identical content is not written again.
  if (meta.revision > 0 && checksum && checksum === meta.checksum) return wlMerge_({ ok: true, status: 'unchanged', apiVersion: WL_API_VERSION }, meta);

  // Conflict handling: the sheet changed since this device last synced.
  var base = Number(req.baseRevision) || 0;
  if (meta.revision > 0 && base !== meta.revision && req.force !== true) {
    return wlMerge_({ ok: false, code: 'conflict', error: 'The sheet holds a different version than this device last synced.', apiVersion: WL_API_VERSION }, meta);
  }

  var previous = wlReadChunks_(ss);
  if (previous) wlAppendBackup_(ss, meta, previous);

  var text = JSON.stringify(p);
  wlWriteChunks_(ss, text);
  var next = { schemaVersion: Number(p.schemaVersion), revision: meta.revision + 1, updatedAt: new Date().toISOString(), deviceId: String(p.deviceId || '').slice(0, 64), checksum: checksum, chars: text.length };
  wlWriteMeta_(ss, next);

  var warnings = [];
  try { wlWriteReadable_(ss, p, req.ledger); } catch (err) { warnings.push('Data saved, but the readable sheets could not be refreshed: ' + String(err && err.message || err)); }
  return wlMerge_({ ok: true, status: 'saved', apiVersion: WL_API_VERSION, warnings: warnings }, next);
}

/** Returns an error message, or '' when the payload is acceptable. */
function wlValidate_(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return 'Payload is missing.';
  if (p.app !== 'WealthLens') return 'Payload is not a WealthLens backup.';
  var v = Number(p.schemaVersion);
  if (!(v >= WL_MIN_SCHEMA)) return 'Unsupported schema version: ' + p.schemaVersion + '.';
  if (!p.state || typeof p.state !== 'object' || Array.isArray(p.state)) return 'Payload has no inputs.';
  if (p.scenarios !== undefined && !Array.isArray(p.scenarios)) return 'Scenarios must be a list.';
  if (Object.keys(p.state).length > 1000) return 'Too many input fields.';
  return '';
}

// ---------------------------------------------------------------------------------- expense planner

var WL_EXP_MAX_ROWS = 400;
var WL_EXP_MAX_COLS = 16;

/** Returns the Expense_Scenarios tab as rows of values (formulas come back as their results). */
function wlPullExpenses_(ss) {
  var sh = ss.getSheetByName('Expense_Scenarios');
  if (!sh || sh.getLastRow() < 1) return { ok: true, apiVersion: WL_API_VERSION, empty: true, rows: [] };
  var nr = Math.min(sh.getLastRow(), WL_EXP_MAX_ROWS), nc = Math.min(sh.getLastColumn(), WL_EXP_MAX_COLS);
  var rows = sh.getRange(1, 1, nr, nc).getValues().map(function (r) {
    return r.map(function (v) { return v instanceof Date ? v.toISOString() : (typeof v === 'number' || typeof v === 'boolean') ? v : String(v).slice(0, 2000); });
  });
  return { ok: true, apiVersion: WL_API_VERSION, empty: false, rows: rows };
}

function wlExpTableProblem_(rows) {
  if (!Array.isArray(rows) || !rows.length) return 'Table is missing.';
  if (rows.length > WL_EXP_MAX_ROWS) return 'Too many rows.';
  for (var i = 0; i < rows.length; i++) if (!Array.isArray(rows[i]) || rows[i].length > WL_EXP_MAX_COLS) return 'Row ' + (i + 1) + ' is not valid.';
  return '';
}

/** Rewrites Expense_Scenarios (and, when sent, Expense_History). Nothing else in the spreadsheet is touched. */
function wlPushExpenses_(ss, req) {
  var problem = wlExpTableProblem_(req.rows);
  if (!problem && String(req.rows[0][0]).toLowerCase() !== 'key') problem = 'The first column must be "Key".';
  if (!problem && req.history !== undefined && req.history !== null) problem = wlExpTableProblem_(req.history);
  if (problem) return { ok: false, code: 'invalid', error: problem };
  wlWriteTable_(ss, 'Expense_Scenarios', req.rows);
  if (req.history) wlWriteTable_(ss, 'Expense_History', req.history);
  return { ok: true, apiVersion: WL_API_VERSION, status: 'saved', rows: req.rows.length, updatedAt: new Date().toISOString() };
}

// ---------------------------------------------------------------------------------- storage

function wlSheet_(ss, name) { return ss.getSheetByName(name) || ss.insertSheet(name); }
function wlUnmark_(v) { var s = String(v); return s.charAt(0) === WL_MARK ? s.slice(1) : s; }

function wlReadMeta_(ss) {
  var out = { schemaVersion: 0, revision: 0, updatedAt: '', deviceId: '', checksum: '', chars: 0 };
  var sh = ss.getSheetByName('WL_Meta');
  if (!sh || sh.getLastRow() < 1) return out;
  var rows = sh.getRange(1, 1, sh.getLastRow(), 2).getValues();
  for (var i = 0; i < rows.length; i++) {
    var k = String(rows[i][0]), v = wlUnmark_(rows[i][1]);
    if (k in out) out[k] = typeof out[k] === 'number' ? Number(v) || 0 : v;
  }
  return out;
}

function wlWriteMeta_(ss, meta) {
  var sh = wlSheet_(ss, 'WL_Meta');
  var rows = [];
  for (var k in meta) rows.push([k, WL_MARK + String(meta[k])]);
  sh.clearContents();
  sh.getRange(1, 1, rows.length, 2).setValues(rows);
}

function wlReadChunks_(ss) {
  var sh = ss.getSheetByName('WL_Data');
  if (!sh || sh.getLastRow() < 1) return '';
  var rows = sh.getRange(1, 1, sh.getLastRow(), 1).getValues();
  var s = '';
  for (var i = 0; i < rows.length; i++) s += wlUnmark_(rows[i][0]);
  return s;
}

function wlChunks_(text) {
  var out = [];
  for (var i = 0; i < text.length; i += WL_CHUNK) out.push(WL_MARK + text.substr(i, WL_CHUNK));
  return out;
}

function wlWriteChunks_(ss, text) {
  var sh = wlSheet_(ss, 'WL_Data');
  var rows = wlChunks_(text).map(function (c) { return [c]; });
  sh.clearContents();
  sh.getRange(1, 1, rows.length, 1).setValues(rows);
}

function wlAppendBackup_(ss, meta, text) {
  var sh = wlSheet_(ss, 'WL_Backups');
  if (sh.getLastRow() < 1) sh.appendRow(['Replaced at', 'Revision', 'Written at', 'Device', 'Checksum', 'Data: JSON, joined across the cells to the right (drop the leading ~ of each cell)']);
  var row = [WL_MARK + new Date().toISOString(), meta.revision, WL_MARK + meta.updatedAt, WL_MARK + meta.deviceId, WL_MARK + meta.checksum];
  wlChunks_(text).forEach(function (c) { row.push(c); });
  sh.appendRow(row);
  var extra = sh.getLastRow() - 1 - WL_KEEP_BACKUPS;
  if (extra > 0) sh.deleteRows(2, extra);
}

// ---------------------------------------------------------------------------------- readable sheets

/** Strings that a spreadsheet would treat as a formula are stored as plain text. */
function wlCell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return isFinite(v) ? v : '';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  var s = String(v).slice(0, 2000);
  return /^[=+\-@\t\r']/.test(s) ? "'" + s : s;
}

function wlWriteTable_(ss, name, rows) {
  var sh = wlSheet_(ss, name);
  sh.clearContents();
  if (!rows.length) return;
  var width = 0, i;
  for (i = 0; i < rows.length; i++) width = Math.max(width, rows[i].length);
  var grid = rows.map(function (r) { var out = []; for (var j = 0; j < width; j++) out.push(wlCell_(r[j])); return out; });
  sh.getRange(1, 1, grid.length, width).setValues(grid);
}

function wlWriteReadable_(ss, p, ledger) {
  var rows = [['Field', 'Value'], ['(view only: edits here are not pulled back into the app)', '']];
  Object.keys(p.state).sort().forEach(function (k) { rows.push([k, p.state[k]]); });
  wlWriteTable_(ss, 'Profile_&_Inputs', rows);

  var sc = [['Name', 'Saved at', 'Country', 'Region', 'Home price', 'Deposit %', 'Mortgage rate %', 'Monthly rent', 'Horizon (years)']];
  (p.scenarios || []).slice(0, 500).forEach(function (x) {
    var s = (x && x.state) || {};
    sc.push([x && x.name, x && x.savedAt, s.country, s.region, s.homePrice, s.downPaymentPct, s.mortgageRate, s.monthlyRent, s.rvbHorizon]);
  });
  wlWriteTable_(ss, 'Saved_Scenarios', sc);

  if (Array.isArray(ledger) && ledger.length && ledger.length <= 200) {
    wlWriteTable_(ss, 'Comparison_Ledger', ledger.filter(function (r) { return Array.isArray(r); }).map(function (r) { return r.slice(0, 40); }));
  }
}

// ---------------------------------------------------------------------------------- helpers

function wlMerge_(a, b) { for (var k in b) a[k] = b[k]; return a; }

/** Compares every character regardless of where the first difference is. */
function wlSafeEqual_(a, b) {
  var diff = a.length ^ b.length;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ (b.length ? b.charCodeAt(i % b.length) : 0);
  return diff === 0;
}

function wlJson_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
