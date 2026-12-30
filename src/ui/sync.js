/* WealthLens — Google Sheets sync client.
 *
 * WL.sync.core is DOM-free (the tests drive it against Code.gs with a stubbed fetch).
 * Rules enforced here:
 *   - data is only ever sent to a Google Apps Script web-app URL, and only with the user's token;
 *   - the script is identified with a harmless GET before any POST, because POSTing to the old
 *     v2 script would wipe its sheets;
 *   - local data is never replaced without an explicit confirmation, and an undo copy is kept.
 */
(function (root) {
  'use strict';
  const WL = root.WL;
  const URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

  const core = {
    validUrl: (u) => URL_RE.test(String(u || '').trim()),
    /** Identify what is deployed at the URL without sending anything. → { kind: 'v3' | 'legacy' | 'unknown', apiVersion, legacy } */
    async identify(fetchFn, url) {
      if (!core.validUrl(url)) throw new Error('That is not a Google Apps Script web-app URL. It should look like https://script.google.com/macros/s/…/exec');
      let res, data;
      try { res = await fetchFn(url, { method: 'GET', redirect: 'follow' }); } catch (e) { throw new Error('Could not reach the script. Check your connection, and that the deployment access is set to "Anyone".'); }
      try { data = JSON.parse(await res.text()); } catch (e) { throw new Error('The URL did not return WealthLens data. Check that it is the web-app URL ending in /exec and that access is set to "Anyone".'); }
      if (data && data.service === 'WealthLens' && Number(data.apiVersion) >= 3) return { kind: 'v3', apiVersion: Number(data.apiVersion) };
      if (data && data.ok && data.state && typeof data.state === 'object') return { kind: 'legacy', legacy: { state: data.state, scenarios: Array.isArray(data.scenarios) ? data.scenarios : [] } };
      return { kind: 'unknown' };
    },
    /** POST one action. Resolves with the script's JSON reply (which may be { ok:false, code }). */
    async call(fetchFn, url, token, action, extra) {
      if (!core.validUrl(url)) throw new Error('That is not a Google Apps Script web-app URL.');
      if (!token) throw new Error('Enter the sync token created by the setup function in your script.');
      let res, data;
      // text/plain keeps this a "simple" request: Apps Script cannot answer a CORS preflight.
      try { res = await fetchFn(url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ action, token }, extra || {})) }); } catch (e) { throw new Error('Could not reach the script. Check your connection and the deployment settings.'); }
      try { data = JSON.parse(await res.text()); } catch (e) { throw new Error('The script returned something unexpected. Re-deploy the web app with the current Code.gs.'); }
      if (!data || typeof data !== 'object') throw new Error('The script returned something unexpected.');
      return data;
    },
    /** Human summary of how an incoming state differs from the current one. */
    diff(model, current, incoming, labelOf) {
      const a = model.sanitize(current), b = model.sanitize(incoming), changed = [];
      const skip = model.derivedKeys ? model.derivedKeys(b) : [];
      Object.keys(model.FIELDS).forEach((k) => { if (skip.indexOf(k) < 0 && String(a[k]) !== String(b[k])) changed.push({ key: k, label: labelOf ? labelOf(k) : model.FIELDS[k].label, from: a[k], to: b[k] }); });
      return changed;
    }
  };
  WL.sync = { core, status: { state: 'idle', msg: '' } };
  if (!WL.app) return;                                   // engine-only context (tests)

  const app = WL.app, ui = WL.ui, F = WL.fmt, m = WL.model, esc = F.esc, S = WL.sync;
  const fx = (u, o) => root.fetch(u, o);
  const cfg = () => app.doc.sync;
  const when = (iso) => { if (!iso) return 'never'; const d = new Date(iso); return isNaN(d) ? String(iso) : d.toLocaleString(); };
  S.when = when;
  function setStatus(state, msg) { S.status = { state, msg, at: new Date().toISOString() }; const el = document.getElementById('syncStatus'); if (el) el.innerHTML = S.statusHtml(); }
  S.statusHtml = function () {
    const c = cfg(), st = S.status;
    const tone = { ok: 'good', error: 'bad', busy: 'info', idle: '' }[st.state] || '';
    return '<div class="kv" style="display:grid"><dt>Status</dt><dd>' + (st.msg ? '<span class="badge ' + tone + '">' + esc(st.msg) + '</span>' : '<span class="muted">' + (c.url ? 'Ready' : 'Not connected') + '</span>') + '</dd><dt>Last sync from this device</dt><dd>' + esc(when(c.lastSyncAt)) + '</dd><dt>Sheet revision last seen</dt><dd>' + esc(c.lastRevision ? String(c.lastRevision) : '—') + '</dd><dt>Unsynced local changes</dt><dd>' + (c.lastChecksum ? (c.lastChecksum === app.checksum() ? 'No' : 'Yes') : '—') + '</dd></div>';
  };
  function fail(e) { const msg = String(e && e.message || e); setStatus('error', msg); app.modal({ title: 'Sync did not complete', body: '<p>' + esc(msg) + '</p><p class="small muted">Nothing was changed on this device.</p>', actions: [{ label: 'Open sync settings', fn: () => app.go('settings', 'sync') }, { label: 'Close', kind: 'primary' }] }); }
  function remember(r) { const c = cfg(); c.lastRevision = Number(r.revision) || 0; c.lastChecksum = app.checksum(); c.lastSyncAt = new Date().toISOString(); app.persist(); }
  const codeMsg = (r) => ({ unauthorized: 'The token was rejected. Copy it again from the script (run "setup" and read the execution log).', not_setup: 'The script has no token yet. Run the "setup" function in the Apps Script editor.', busy: 'Another sync is in progress. Try again in a moment.', invalid: 'The script rejected the data: ' + r.error, corrupt: r.error, too_large: 'The backup is too large to sync.' }[r.code] || r.error || 'The script reported an error.');

  /** Make sure the URL hosts the v3 script. Resolves 'v3' | 'legacy' (with data) or throws. */
  async function ensure() {
    const c = cfg();
    if (!c.url || !c.token) { app.go('settings', 'sync'); app.toast('Connect your Google Sheet first.'); return null; }
    if (c.verifiedUrl === c.url) return { kind: 'v3' };
    setStatus('busy', 'Checking the script…');
    const id = await core.identify(fx, c.url);
    if (id.kind === 'v3') { c.verifiedUrl = c.url; app.persist(); return id; }
    if (id.kind === 'legacy') return id;
    throw new Error('The URL answers, but it is not the WealthLens script. Paste the current Code.gs into Apps Script and deploy a new version.');
  }
  const legacyBlock = () => { setStatus('error', 'Old v2 script detected'); app.modal({ title: 'This URL runs the old WealthLens v2 script', body: '<p>Pushing is blocked: the old script erases its sheets on every push and has no password. Replace it with the current <b>Code.gs</b> (Settings → Google Sheets sync), deploy a <b>new version</b>, and add the token.</p><p class="small muted">You can still import the data that is in the old sheet — use Pull.</p>', actions: [{ label: 'Open sync settings', fn: () => app.go('settings', 'sync') }, { label: 'Close', kind: 'primary' }] }); };

  function ledger() {
    const p = app.calc('parity'), rows = [['Strategy', 'Year', 'Home value', 'Mortgage balance', 'Portfolio', 'Net worth (after tax)', 'Housing cost / mo', 'Invested / mo']];
    p.strategies.forEach((st) => st.rows.forEach((r) => rows.push([st.label, r.year, Math.round(r.homeValue), Math.round(r.balance), Math.round(r.portfolio), Math.round(r.netWorth), Math.round(r.outMo), Math.round(r.investMo)])));
    return rows.slice(0, 200);
  }

  async function push(force) {
    try {
      const id = await ensure(); if (!id) return;
      if (id.kind === 'legacy') return legacyBlock();
      setStatus('busy', 'Pushing…');
      const c = cfg(), r = await core.call(fx, c.url, c.token, 'push', { payload: app.exportPayload(), baseRevision: c.lastRevision || 0, force: !!force, ledger: ledger() });
      if (r.ok && r.status === 'unchanged') { remember(r); setStatus('ok', 'Already in sync'); app.toast('Already in sync — nothing to push'); }
      else if (r.ok) { remember(r); setStatus('ok', 'Pushed (revision ' + r.revision + ')'); app.toast('Pushed to your Google Sheet' + (r.warnings && r.warnings.length ? ' — ' + r.warnings[0] : '')); }
      else if (r.code === 'conflict') {
        setStatus('error', 'Conflict — the sheet has a different version');
        app.modal({ title: 'The sheet has changed since this device last synced', body: '<p>The sheet holds revision <b>' + esc(String(r.revision)) + '</b>, written ' + esc(when(r.updatedAt)) + (r.deviceId && r.deviceId !== app.doc.deviceId ? ' from another device' : '') + '. This device last saw revision ' + esc(String(c.lastRevision || 0)) + '.</p><ul class="list-plain"><li><b>Pull</b> shows what would change and asks before replacing your local data.</li><li><b>Overwrite the sheet</b> pushes this device\'s data. The sheet keeps the replaced version in WL_Backups.</li></ul>', actions: [{ label: 'Cancel' }, { label: 'Pull from sheet', fn: () => pull() }, { label: 'Overwrite the sheet', kind: 'danger', fn: () => push(true) }] });
      } else throw new Error(codeMsg(r));
      app.render(false);
    } catch (e) { fail(e); }
  }

  function confirmReplace(raw, meta, after) {
    const incoming = app.normalise(raw, {}), changed = core.diff(m, app.s, incoming.state, (k) => ui.label(k));
    const same = changed.length === 0 && incoming.scenarios.length === app.doc.scenarios.length && app.checksum(incoming) === app.checksum();
    if (same) { after(false); return; }
    const list = changed.slice(0, 10).map((d) => '<li>' + esc(d.label) + ': ' + esc(String(d.from)) + ' → <b>' + esc(String(d.to)) + '</b></li>').join('');
    app.modal({ title: 'Replace the data on this device?', sticky: true,
      body: '<p>' + esc(meta) + '</p><dl class="kv"><dt>Inputs that differ</dt><dd>' + changed.length + '</dd><dt>Saved scenarios</dt><dd>' + app.doc.scenarios.length + ' here → ' + incoming.scenarios.length + ' incoming</dd></dl>' + (list ? '<ul class="list-plain" style="margin-top:8px">' + list + (changed.length > 10 ? '<li>…and ' + (changed.length - 10) + ' more</li>' : '') + '</ul>' : '') + '<p class="small muted" style="margin-top:10px">Your current data is kept as an undo copy (Settings → Backup → Undo).</p>',
      actions: [{ label: 'Cancel', fn: () => setStatus('idle', 'Pull cancelled — nothing changed') }, { label: 'Replace local data', kind: 'danger', fn: () => { app.replaceData(raw, 'pull'); after(true); } }] });
  }

  async function pull() {
    try {
      const id = await ensure(); if (!id) return;
      if (id.kind === 'legacy') {
        setStatus('idle', 'Old v2 sheet found');
        return confirmReplace({ state: id.legacy.state, scenarios: id.legacy.scenarios }, 'The sheet was written by WealthLens v2. Its inputs will be converted to the current format.', (done) => { if (done) { setStatus('ok', 'Imported from the v2 sheet'); app.toast('Imported from the v2 sheet'); } else { setStatus('ok', 'Already matches the sheet'); app.toast('Already matches the sheet'); } });
      }
      setStatus('busy', 'Pulling…');
      const c = cfg(), r = await core.call(fx, c.url, c.token, 'pull');
      if (!r.ok) throw new Error(codeMsg(r));
      if (r.empty || !r.payload) { setStatus('ok', 'The sheet has no data yet'); app.toast('The sheet has no data yet — push first.'); return; }
      if (r.payload.app !== 'WealthLens' || !r.payload.state || typeof r.payload.state !== 'object') throw new Error('The sheet does not contain a valid WealthLens backup.');
      if (Number(r.payload.schemaVersion) > m.SCHEMA_VERSION) throw new Error('The sheet was written by a newer version of WealthLens (schema ' + r.payload.schemaVersion + '). Update this app first.');
      confirmReplace(r.payload, 'Sheet revision ' + r.revision + ', written ' + when(r.updatedAt) + (r.deviceId && r.deviceId !== app.doc.deviceId ? ' from another device.' : ' from this device.'), (done) => {
        remember(r); setStatus('ok', done ? 'Pulled (revision ' + r.revision + ')' : 'Already in sync'); app.toast(done ? 'Pulled from your Google Sheet' : 'Already in sync — nothing to pull'); app.render(false);
      });
    } catch (e) { fail(e); }
  }

  async function test() {
    try {
      const c = cfg();
      if (!c.url) throw new Error('Paste the web-app URL first.');
      setStatus('busy', 'Testing…');
      const id = await core.identify(fx, c.url);
      if (id.kind === 'legacy') return legacyBlock();
      if (id.kind !== 'v3') throw new Error('The URL answers, but it is not the WealthLens script.');
      c.verifiedUrl = c.url;
      const r = await core.call(fx, c.url, c.token, 'ping');
      if (!r.ok) throw new Error(codeMsg(r));
      app.persist();
      setStatus('ok', r.revision ? 'Connected — sheet at revision ' + r.revision + ', written ' + when(r.updatedAt) : 'Connected — the sheet is empty');
      app.toast('Connection works');
    } catch (e) { fail(e); }
  }

  app.actions.syncPush = () => { if (app.doc.sample) app.modal({ title: 'Push sample data?', body: '<p class="muted">You are still looking at the built-in sample household. Pushing would store the sample in your sheet.</p>', actions: [{ label: 'Cancel', kind: 'primary' }, { label: 'Push anyway', fn: () => push(false) }] }); else push(false); };
  app.actions.syncPull = () => pull();
  app.actions.syncTest = () => test();
  app.actions.syncSave = () => {
    const u = (document.getElementById('syncUrl').value || '').trim(), t = (document.getElementById('syncToken').value || '').trim(), c = cfg();
    if (u && !core.validUrl(u)) { setStatus('error', 'Not a valid web-app URL'); app.toast('The URL should look like https://script.google.com/macros/s/…/exec'); return; }
    if (u !== c.url) { c.verifiedUrl = ''; c.lastRevision = 0; c.lastChecksum = ''; c.lastSyncAt = ''; }
    c.url = u; c.token = t; app.persist(); setStatus('idle', u ? 'Saved on this device' : 'Disconnected'); app.toast(u ? 'Connection details saved on this device' : 'Sync disconnected');
  };
  app.actions.syncForget = () => app.modal({ title: 'Disconnect Google Sheets?', body: '<p class="muted">Removes the URL and token from this browser. Nothing in the sheet is deleted.</p>', actions: [{ label: 'Cancel' }, { label: 'Disconnect', kind: 'danger', fn: () => { app.doc.sync = { url: '', token: '', lastSyncAt: '', lastRevision: 0, lastChecksum: '' }; app.persist(); setStatus('idle', 'Disconnected'); app.render(true); } }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);
