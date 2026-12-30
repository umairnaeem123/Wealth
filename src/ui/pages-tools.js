/* WealthLens UI — pages: Market Data & Cost Explorer, Assistant & Glossary, Settings & Data. */
(function (root) {
  'use strict';
  const WL = root.WL, app = WL.app, ui = WL.ui, F = WL.fmt, m = WL.model, R = WL.rules, I = WL.invest, A = WL.assistant, esc = F.esc;
  const { num, pos } = WL.core;
  const el = (id) => document.getElementById(id);
  const link = (url, text) => (/^https:\/\//.test(String(url || '')) ? '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(text || String(url).replace(/^https:\/\/(www\.)?/, '').split('/')[0]) + '</a>' : '');
  const today = () => new Date().toISOString().slice(0, 10);

  // ================================================================== Market data
  /* Only two public sources allow a browser to read them directly (CORS) without a key:
   * the Bank of Canada Valet API and the Australian Bureau of Statistics Data API. Everything
   * else is shown as what it is: your input, or a static figure embedded in the app. */
  const BOC = { url: 'https://www.bankofcanada.ca/valet/observations/V39079,V80691311,V80691335,STATIC_TOTALCPICHANGE/json?recent=1', page: 'https://www.bankofcanada.ca/rates/',
    series: { V39079: { label: 'Bank of Canada policy rate', use: null }, V80691311: { label: 'Prime rate (chartered banks)', use: { key: 'varRatePct', text: 'Use as variable rate' } }, V80691335: { label: '5-year conventional mortgage (posted)', use: { key: 'renewalRatePct', text: 'Use as renewal rate' } }, STATIC_TOTALCPICHANGE: { label: 'CPI inflation, year over year', use: { key: 'inflationPct', text: 'Use as inflation' } } } };
  const ABS = { url: 'https://data.api.abs.gov.au/rest/data/ABS,CPI/3.10001.10.50.M?lastNObservations=1&format=jsondata', page: 'https://www.abs.gov.au/statistics/economy/price-indexes-and-inflation/consumer-price-index-australia' };
  const session = {};                                     // sources fetched since this page load
  function parseBoc(j) {
    const out = [];
    Object.keys(BOC.series).forEach((id) => {
      const obs = (j.observations || []).filter((o) => o && o[id] && o[id].v !== undefined && isFinite(Number(o[id].v))).sort((a, b) => String(a.d).localeCompare(String(b.d))).pop();
      if (obs) out.push({ id, label: BOC.series[id].label, value: Number(obs[id].v), date: String(obs.d).slice(0, 10) });
    });
    if (!out.length) throw new Error('no observations in the reply');
    return out;
  }
  function parseAbs(j) {
    const d = j.data || j, ds = d.dataSets && d.dataSets[0], st = (d.structures && d.structures[0]) || d.structure;
    const key = ds && ds.series && Object.keys(ds.series)[0], obs = key && ds.series[key].observations, ok = obs && Object.keys(obs).sort((a, b) => Number(a) - Number(b)).pop();
    const v = ok !== undefined && obs ? Number(obs[ok][0]) : NaN, t = st && st.dimensions && st.dimensions.observation && st.dimensions.observation[0] && st.dimensions.observation[0].values[Number(ok)];
    if (!isFinite(v) || !t) throw new Error('no observations in the reply');
    return [{ id: 'AUCPI', label: 'CPI inflation, year over year (monthly, all groups, Australia)', value: v, date: String(t.id || t.name) }];
  }
  WL.marketParse = { boc: parseBoc, abs: parseAbs };
  async function getJson(url) { const r = await root.fetch(url, { headers: { Accept: 'application/json' } }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
  app.actions.marketRefresh = async (t) => {
    t.disabled = true; t.textContent = 'Fetching…';
    const mk = app.doc.market, errs = [];
    for (const src of [['boc', BOC.url, parseBoc, 'Bank of Canada'], ['abs', ABS.url, parseAbs, 'ABS']]) {
      try { mk[src[0]] = { at: new Date().toISOString(), items: src[2](await getJson(src[1])) }; session[src[0]] = true; delete mk[src[0] + 'Error']; }
      catch (e) { errs.push(src[3] + ': ' + String(e && e.message || e)); session[src[0]] = false; mk[src[0] + 'Error'] = { at: new Date().toISOString(), msg: String(e && e.message || e) }; }
    }
    app.persist(); app.render(true);
    app.toast(errs.length ? 'Some sources could not be reached — ' + errs.join('; ') : 'Official figures updated');
  };
  app.actions.marketUse = (t) => { const k = t.getAttribute('data-key'), v = Number(t.getAttribute('data-val')); if (!m.FIELDS[k] || !isFinite(v)) return; app.set(k, v, { full: true }); app.toast(ui.label(k) + ' set to ' + F.pct(app.s[k], 2)); };

  app.register({
    id: 'market', group: 'Tools', title: 'Market Data & Cost Explorer', nav: 'Market Data',
    layout(x) {
      const s = x.s, $ = x.$, mk = app.doc.market, ca = s.country === 'CA';
      const badge = (k) => (session[k] ? ui.badge('Live', 'good') : ui.badge('Recently updated', 'info'));
      const srcRows = (k, src, page) => {
        const d = mk[k];
        if (!d || !d.items) return [[{ html: '<span class="muted">Not fetched yet — press "Fetch official figures".</span>' }, '', '', '', '']];
        return d.items.map((it) => { const u = k === 'boc' ? BOC.series[it.id] && BOC.series[it.id].use : { key: 'inflationPct', text: 'Use as inflation' }; return [it.label, { html: '<b>' + esc(F.pct(it.value, 2)) + '</b>' }, { html: badge(k) + '<span class="sub">Observation ' + esc(it.date) + ' · fetched ' + esc(new Date(d.at).toLocaleString()) + '</span>' }, { html: link(page, src) }, { html: u && ((k === 'boc') === ca) ? '<button class="btn sm" data-act="marketUse" data-key="' + u.key + '" data-val="' + esc(it.value) + '">' + esc(u.text) + '</button>' : '' }]; });
      };
      const cols = [{ h: 'Figure' }, { h: 'Value', n: 1 }, { h: 'Status' }, { h: 'Source' }, { h: '' }];
      let h = ui.head('Market data and cost explorer', 'Official figures where a public source can be read directly from your browser, and an honest label on everything else.', '<button class="btn primary" data-act="marketRefresh">Fetch official figures</button>');
      h += ui.note('<b>How to read the labels.</b> ' + ui.badge('Live', 'good') + ' fetched from the official source in this session. ' + ui.badge('Recently updated', 'info') + ' fetched earlier and stored on this device, with its date. ' + ui.badge('Your input') + ' a number you entered. ' + ui.badge('Static estimate', 'warn') + ' built into the app and not refreshed. Nothing is fetched until you press the button, the request contains none of your data, and a fetched figure is never applied to your plan unless you press "Use".');
      ['boc', 'abs'].forEach((k) => { if (mk[k + 'Error'] && !session[k]) h += ui.note('<b>' + (k === 'boc' ? 'Bank of Canada' : 'ABS') + ' could not be reached</b> (' + esc(mk[k + 'Error'].msg) + ', ' + esc(new Date(mk[k + 'Error'].at).toLocaleString()) + '). ' + (mk[k] ? 'The last successful figures are shown below.' : 'No figures are shown — nothing has been substituted.'), 'warn'); });
      h += '<div class="stack">' + ui.card('Canada — Bank of Canada', ui.table(cols, srcRows('boc', 'Bank of Canada Valet API', BOC.page)) + '<p class="small muted" style="margin-top:8px">The posted 5-year rate is the banks\' advertised rate; negotiated rates are usually lower. Prime is the base for variable-rate mortgages (your rate is prime plus or minus a spread). One month of inflation is not a long-run forecast.</p>') +
        ui.card('Australia — Australian Bureau of Statistics', ui.table(cols, srcRows('abs', 'ABS Data API', ABS.page)) + '<p class="small muted" style="margin-top:8px">The RBA cash rate and lender rates cannot be read from a browser (the RBA publishes files without cross-site access). Check ' + link('https://www.rba.gov.au/statistics/cash-rate/', 'rba.gov.au cash rate') + ' and enter the rate you are offered.</p>');
      const st = (k) => I.historicalStats(k);
      h += ui.card('What your plan currently assumes', ui.table([{ h: 'Assumption' }, { h: 'Value', n: 1 }, { h: 'Status' }, { h: 'For reference' }], [
        ['Mortgage rate', F.pct(s.mortgageRate, 2), { html: ui.badge('Your input') }, 'Enter a rate you have been quoted'], ['Rate at renewal', F.pct(s.renewalRatePct, 2), { html: ui.badge('Your input') }, ''],
        ['Inflation', F.pct(s.inflationPct, 2), { html: ui.badge('Your input') }, 'Central-bank target: 2% (Canada), 2–3% (Australia)'],
        ['Investment return', F.pct(s.stockReturnPct, 2), { html: ui.badge('Your input') }, '1995–2024 history: S&P 500 ' + F.pct(st('sp500').cagrPct, 1) + ', TSX ' + F.pct(st('tsx').cagrPct, 1) + ', ASX 200 ' + F.pct(st('asx200').cagrPct, 1)],
        ['Dividend yield', F.pct(s.divYieldPct, 2), { html: ui.badge('Your input') }, 'Static estimates: S&P 500 ' + F.pct(I.INDEXES.sp500.divYieldPct, 1) + ', TSX ' + F.pct(I.INDEXES.tsx.divYieldPct, 1) + ', ASX 200 ' + F.pct(I.INDEXES.asx200.divYieldPct, 1)],
        ['Home appreciation', F.pct(s.homeApprecPct, 2), { html: ui.badge('Your input') }, '1995–2024 history: ' + (ca ? 'Canada ' + F.pct(st('caHome').cagrPct, 1) : 'Australia ' + F.pct(st('auHome').cagrPct, 1)) + ' (national, approximate)'],
        ['Home price', $(s.homePrice), { html: ui.badge('Your input') }, 'Use a real listing or a recent comparable sale'], ['Rent', $(s.monthlyRent) + ' / mo', { html: ui.badge('Your input') }, 'Use a real listing for an equivalent home'],
        ['Property tax / rates', $(s.annualPropTax) + ' / yr', { html: ui.badge('Your input') }, 'From the listing or your municipality / council'], ['Electricity price', F.symbol(s.country) + num(s.elecRate).toFixed(3) + ' / kWh', { html: ui.badge('Your input') }, 'From your bill'],
        ['Index history 1995–2024', '30 years', { html: ui.badge('Static estimate', 'warn') }, I.HISTORICAL_META.status]]), { tools: '<button class="btn sm" data-nav="invest" data-nav-tab="indices">Index history</button>' });
      h += '<div id="mkCosts"></div>';
      h += ui.card('Where reliable data can and cannot come from', ui.table([{ h: 'Data' }, { h: 'In this app' }, { h: 'Why' }], [
        ['Canadian policy, prime and posted mortgage rates, CPI', { html: ui.badge('Live on request', 'good') }, { html: 'Bank of Canada Valet API — free, no key, readable from a browser. ' + link(BOC.page, 'Source') }],
        ['Australian CPI', { html: ui.badge('Live on request', 'good') }, { html: 'ABS Data API — free, no key, readable from a browser. ' + link(ABS.page, 'Source') }],
        ['RBA cash rate, Australian lender rates', { html: ui.badge('Your input') }, { html: 'RBA files do not allow cross-site reads, so a static page cannot fetch them without a server. ' + link('https://www.rba.gov.au/statistics/tables/', 'RBA tables') }],
        ['Actual mortgage rates you can get', { html: ui.badge('Your input') }, 'Depend on lender, deposit and credit. Comparison sites do not offer open data feeds.'],
        ['Share index levels and returns', { html: ui.badge('Static estimate', 'warn') }, 'No free, key-less source permits browser access. Commercial feeds (for example Alpha Vantage, Polygon or EODHD) need a personal API key, limit or charge for usage — check their current pricing — and a key placed in a public static page is visible to anyone. Embedded annual history is used instead.'],
        ['Home prices and rents', { html: ui.badge('Your input') }, { html: 'CREA, Teranet, Cotality (CoreLogic) and listing sites are licensed and offer no open feed. Free references: ' + link('https://www.crea.ca/housing-market-stats/', 'CREA') + ', ' + link('https://www.cmhc-schl.gc.ca/professionals/housing-markets-data-and-research', 'CMHC') + ', ' + link('https://www.abs.gov.au/statistics/economy/price-indexes-and-inflation/total-value-dwellings', 'ABS dwellings') }],
        ['Transfer tax, stamp duty, grants, mortgage insurance', { html: ui.badge('Rules ' + R.get().meta.rulesVersion, 'info') }, { html: 'Published as web pages, not data feeds. Built in as editable rules with a status and source for each — see <a href="#settings" data-nav="settings" data-nav-tab="rules">Settings → Rules</a>.' }],
        ['Property tax, utilities, insurance, strata', { html: ui.badge('Your input') }, 'Set by municipality, retailer and insurer; no national feed exists.']]), { sub: 'Checked December 2026. No backend server is used, so only sources that permit direct browser access can be live.' }) + '</div>';
      return h;
    },
    update(x) {
      const s = x.s, $ = x.$, reg = R.region(s.country, s.region);
      const prices = [300000, 500000, 750000, 1000000, 1500000, 2000000];
      const fthb = String(s.isFthb) === 'true';
      const rows = prices.map((p) => {
        const std = m.purchasePlan(Object.assign({}, s, { homePrice: p, isFthb: 'false' }), 20), f = m.purchasePlan(Object.assign({}, s, { homePrice: p, isFthb: 'true' }), 20), low = m.purchasePlan(Object.assign({}, s, { homePrice: p }), Math.max(5, R.minDownPct(p, s.country)));
        return [$(p), $(std.transfer.tax), $(f.transfer.tax), $(f.grant.amount), F.pct(low.minDownPct, 1), low.eligible ? $(low.insurance.premium + low.insurance.pst) : 'Not available'];
      });
      app.fill('mkCosts', ui.card('Cost explorer — ' + reg.name, ui.table([{ h: 'Price' }, { h: reg.transfer.label || 'Transfer tax', n: 1 }, { h: 'First-home buyer', n: 1 }, { h: 'First-home grant', n: 1 }, { h: 'Minimum deposit', n: 1 }, { h: s.country === 'CA' ? 'CMHC at minimum deposit' : 'LMI at minimum deposit', n: 1 }], rows) +
        '<p class="small muted" style="margin-top:8px">Calculated from the built-in rules (' + esc(String(reg.transfer.status || 'status not recorded')) + '). ' + link(reg.transfer.source, 'Official source') + '. Grant shown for ' + (String(s.newBuild) === 'true' ? 'a newly built home' : 'an established home — most grants need a new build') + '. Your profile is ' + (fthb ? 'a first-home buyer' : 'not a first-home buyer') + '.</p>', { sub: 'Tax year ' + R.get().meta.taxYear[s.country] + ' · rules updated ' + R.get().meta.lastUpdated, tools: ui.badge('Static estimate', 'warn') }));
    }
  });

  // ================================================================== Assistant & glossary
  app.chat = [];
  function ask(q) {
    q = String(q || '').trim().slice(0, 300); if (!q) return;
    let a; try { a = A.answer(q, app.s); } catch (e) { a = { title: 'That could not be calculated', paragraphs: ['The engine reported: ' + String(e && e.message || e)], bullets: [], assumptions: [] }; }
    app.chat.push({ q, a }); if (app.chat.length > 30) app.chat.shift();
    paintChat(true);
  }
  function paintChat(scroll) {
    const box = el('chatBox'); if (!box) return;
    box.innerHTML = app.chat.length ? app.chat.map((c) => '<div class="msg u">' + esc(c.q) + '</div><div class="msg a"><h4>' + esc(c.a.title) + '</h4>' + (c.a.paragraphs || []).map((p) => '<p>' + esc(p) + '</p>').join('') + ((c.a.bullets || []).length ? '<ul>' + c.a.bullets.map((b) => '<li>' + esc(b) + '</li>').join('') + '</ul>' : '') + ((c.a.assumptions || []).length ? '<div class="assume"><b>Assumptions used:</b> ' + c.a.assumptions.map(esc).join(' · ') + '</div>' : '') + (c.a.page && app.pages.some((p) => p.id === c.a.page) ? '<p style="margin-top:8px"><button class="btn sm" data-nav="' + esc(c.a.page) + '">Open the full analysis</button></p>' : '') + '</div>').join('')
      : '<div class="msg a"><h4>Ask about your plan</h4><p>Answers are calculated from your current inputs by the same engine as the pages. This is a rule-based helper, not a chatbot: it recognises the question types below and reports the engine\'s numbers with their assumptions. It never estimates a figure on its own.</p></div>';
    if (scroll) box.scrollTop = box.scrollHeight;
  }
  app.actions.ask = () => { const i = el('chatIn'); ask(i.value); i.value = ''; i.focus(); };
  app.actions.askThis = (t) => ask(t.textContent);
  app.actions.chatClear = () => { app.chat = []; paintChat(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target && e.target.id === 'chatIn') { e.preventDefault(); app.actions.ask(); } });
  document.addEventListener('input', (e) => {
    if (!e.target || e.target.id !== 'glFind') return;
    const q = e.target.value.trim().toLowerCase(); let n = 0;
    document.querySelectorAll('.gl-item').forEach((it) => { const hit = !q || it.textContent.toLowerCase().indexOf(q) >= 0; it.style.display = hit ? '' : 'none'; if (hit) n++; });
    const none = el('glNone'); if (none) none.style.display = n ? 'none' : '';
  });
  app.register({
    id: 'assistant', group: 'Tools', title: 'Assistant & Glossary',
    layout() {
      return ui.head('Assistant and glossary', 'Plain-English answers calculated from your own numbers, and definitions of every term used in the app.', '') +
        '<div class="grid g2"><section class="card"><div class="card-h"><div><h2 class="card-t">Ask about your plan</h2><div class="card-s">Calculated from your inputs — not generative AI</div></div><button class="btn sm ghost" data-act="chatClear">Clear</button></div><div class="chat" id="chatBox" aria-live="polite"></div>' +
        '<div style="display:flex;gap:8px;margin-top:12px"><span class="fld-c" style="flex:1"><input type="text" id="chatIn" maxlength="300" placeholder="e.g. Should I buy or keep renting?" aria-label="Your question"></span><button class="btn primary" data-act="ask">Ask</button></div>' +
        '<div class="fsec" style="margin-top:14px">Questions it can answer</div><div style="display:flex;gap:6px;flex-wrap:wrap">' + A.SUGGESTIONS.map((q) => '<button class="btn sm" data-act="askThis">' + esc(q) + '</button>').join('') + '</div></section>' +
        '<section class="card"><div class="card-h"><div><h2 class="card-t">Glossary</h2><div class="card-s">' + A.GLOSSARY.length + ' terms</div></div></div><span class="fld-c"><input type="search" id="glFind" placeholder="Search terms" aria-label="Search the glossary"></span><div style="max-height:620px;overflow-y:auto;margin-top:8px">' + A.GLOSSARY.map((g) => '<div class="gl-item"><div class="gl-term">' + esc(g.term) + '</div><div class="gl-def">' + esc(g.def) + '</div></div>').join('') + '<p class="muted small" id="glNone" style="display:none">No matching term.</p></div></section></div>';
    },
    update() { paintChat(); }
  });

  // ================================================================== Settings & data
  const MAX_IMPORT = 5 * 1024 * 1024;
  function importText(text, name) {
    let raw;
    try { raw = JSON.parse(text); } catch (e) { return app.modal({ title: 'That file could not be read', body: '<p>' + esc(name) + ' is not valid JSON (' + esc(e.message) + '). Nothing was changed.</p>', actions: [{ label: 'Close', kind: 'primary' }] }); }
    const bad = (msg) => app.modal({ title: 'That is not a WealthLens backup', body: '<p>' + esc(msg) + ' Nothing was changed.</p>', actions: [{ label: 'Close', kind: 'primary' }] });
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return bad('The file does not contain a backup object.');
    if (!raw.state || typeof raw.state !== 'object' || Array.isArray(raw.state)) return bad('The file has no "state" section with inputs.');
    if (num(raw.schemaVersion) > m.SCHEMA_VERSION) return bad('The backup was made by a newer version of WealthLens (schema ' + esc(String(raw.schemaVersion)) + ').');
    const known = Object.keys(raw.state).filter((k) => m.FIELDS[k]).length, unknown = Object.keys(raw.state).length - known, v2 = num(raw.schemaVersion) < 3;
    if (!v2 && known === 0) return bad('None of the fields in the file are recognised.');
    const inc = app.normalise(raw, {}), changed = WL.sync.core.diff(m, app.s, inc.state);
    app.modal({ title: 'Restore this backup?', sticky: true, body: '<dl class="kv"><dt>File</dt><dd>' + esc(name) + '</dd><dt>Exported</dt><dd>' + esc(raw.exportedAt ? new Date(raw.exportedAt).toLocaleString() : 'unknown') + '</dd><dt>Format</dt><dd>' + (v2 ? 'WealthLens v2 — will be converted' : 'Schema ' + esc(String(raw.schemaVersion))) + '</dd><dt>Inputs recognised</dt><dd>' + (v2 ? 'converted' : known + (unknown ? ' (' + unknown + ' unknown ignored)' : '')) + '</dd><dt>Inputs that differ from now</dt><dd>' + changed.length + '</dd><dt>Saved scenarios</dt><dd>' + app.doc.scenarios.length + ' now → ' + inc.scenarios.length + ' in file</dd></dl><p class="small muted" style="margin-top:10px">This replaces your inputs, scenarios, rule overrides and net-worth history. Out-of-range values are clamped to valid limits. Sync settings stay as they are, and the current data is kept as an undo copy.</p>',
      actions: [{ label: 'Cancel' }, { label: 'Restore', kind: 'danger', fn: () => { app.replaceData(raw, 'import'); app.toast('Backup restored — undo is available in Settings'); } }] });
  }
  WL.importText = importText;
  document.addEventListener('change', (e) => {
    if (!e.target || e.target.id !== 'impFile') return;
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > MAX_IMPORT) { app.toast('That file is too large to be a WealthLens backup.'); return; }
    const rd = new FileReader(); rd.onload = () => importText(String(rd.result), f.name); rd.onerror = () => app.toast('The file could not be read.'); rd.readAsText(f);
  });
  app.actions.backupExport = () => { ui.download('wealthlens_backup_' + today() + '.json', JSON.stringify(app.exportPayload(), null, 2), 'application/json'); app.toast('Backup downloaded — keep it private, it contains your finances'); };
  app.actions.backupImport = () => el('impFile').click();
  app.actions.backupUndo = () => app.modal({ title: 'Undo the last restore or pull?', body: '<p class="muted">Brings back the data this device held just before the last import or pull.</p>', actions: [{ label: 'Cancel' }, { label: 'Undo', kind: 'primary', fn: () => app.toast(app.undoReplace() ? 'Previous data restored' : 'The undo copy could not be read') }] });
  app.actions.loadSample = () => { const go = () => { app.patch(m.presetState(m.PRESETS[app.s.country === 'AU' ? 'melbourne' : 'calgary'] ? (app.s.country === 'AU' ? 'melbourne' : 'calgary') : Object.keys(m.PRESETS)[0]), { sample: true }); app.toast('Sample data loaded'); }; if (app.doc.sample) go(); else app.modal({ title: 'Replace your inputs with sample data?', body: '<p class="muted">Every input is overwritten. Saved scenarios are kept.</p>', actions: [{ label: 'Cancel' }, { label: 'Load sample', kind: 'danger', fn: go }] }); };
  app.actions.eraseAll = () => app.modal({ title: 'Erase everything stored by WealthLens in this browser?', body: '<p class="muted">Deletes your inputs, scenarios, history, expense plan, rule overrides and sync settings from this device, then reloads with sample data. Your Google Sheet is not touched. Download a backup first if you may want this data again.</p>', actions: [{ label: 'Cancel', kind: 'primary' }, { label: 'Erase everything', kind: 'danger', fn: () => { try { ['wealthlens_v3', 'wealthlens_v3_undo', 'wealthlens_v3_unreadable', 'wealthlens_v3_expenses', 'wealthlens_v3_expenses_undo', 'wealthlens_v3_expenses_unreadable'].forEach((k) => root.localStorage.removeItem(k)); } catch (e) { /* storage unavailable: nothing to erase */ } app._saveT = 0; app.persist = () => {}; root.location.reload(); } }] });
  app.actions.copyCode = async () => { try { await root.navigator.clipboard.writeText(WL.CODE_GS); app.toast('Code.gs copied'); } catch (e) { const t = el('codeGs'); if (t) { const r = document.createRange(); r.selectNodeContents(t); const sel = root.getSelection(); sel.removeAllRanges(); sel.addRange(r); } app.toast('Copy was blocked — the code is selected, press Ctrl+C'); } };
  app.actions.downloadCode = () => ui.download('Code.gs', WL.CODE_GS, 'text/plain');
  app.actions.setTheme = (t) => { app.theme(t.getAttribute('data-theme')); app.render(true); };
  app.actions.rulesApply = () => {
    const txt = el('rulesJson').value.trim(); let o = {};
    if (txt) { try { o = JSON.parse(txt); } catch (e) { app.toast('Not valid JSON: ' + e.message); return; } }
    if (!o || typeof o !== 'object' || Array.isArray(o)) { app.toast('Overrides must be a JSON object, e.g. {"CA":{"stress":{"floorPct":5.25}}}'); return; }
    const before = app.doc.rulesOverrides;
    try {
      R.setOverrides(o); app.invalidate();
      const p = m.parity(app.s), mp = m.mortgagePlan(app.s);
      if (!isFinite(p.W0) || !isFinite(mp.purchase.upfront) || p.strategies.some((st) => !isFinite(st.final.netWorth))) throw new Error('the calculations no longer produce valid numbers');
    } catch (e) { R.setOverrides(before); app.invalidate(); app.toast('Overrides rejected: ' + String(e && e.message || e)); return; }
    app.doc.rulesOverrides = o; app.persist(); app.render(true); app.toast(Object.keys(o).length ? 'Rule overrides applied' : 'Built-in rules restored');
  };
  app.actions.rulesClear = () => { el('rulesJson').value = ''; app.actions.rulesApply(); };

  function rulesRows(s) {
    const c = R.country(s.country), reg = R.region(s.country, s.region), rows = [];
    const add = (name, o, detail) => { if (o) rows.push([name, detail || '', { html: '<span class="badge ' + (/^verified/i.test(String(o.status || '')) ? 'good' : 'warn') + '">' + (/^verified/i.test(String(o.status || '')) ? 'Verified' : 'Check') + '</span><span class="sub">' + esc(String(o.status || 'status not recorded')) + '</span>' }, { html: link(o.source, 'Official source') || '<span class="muted">—</span>' }]); };
    add(reg.transfer.label || 'Transfer tax', reg.transfer, reg.name);
    if (reg.grant) add('First-home grant', reg.grant, F.money(reg.grant.amount, s.country) + (reg.grant.newOnly ? ', new homes' : ''));
    add(s.country === 'CA' ? 'Mortgage default insurance (CMHC)' : 'Lenders mortgage insurance', c.insurance, '');
    add('Minimum deposit', c.minDown, '');
    add('Stress test and affordability ratios', c.stress, s.country === 'CA' ? 'Floor ' + c.stress.floorPct + '%, buffer ' + c.stress.bufferPct + ' pts, GDS ' + c.stress.gdsMaxPct + '% / TDS ' + c.stress.tdsMaxPct + '%' : 'Buffer ' + c.stress.bufferPct + ' pts');
    add('Reverse mortgage limits', c.reverse, 'From age ' + c.reverse.minAge); add('Home equity line limit', c.heloc, c.heloc.maxLtvPct + '% of value');
    rows.push(['Capital gains', c.capitalGainsNote, { html: '<span class="badge warn">Check</span><span class="sub">Inclusion ' + c.capitalGainsInclusionPct + '% — editable per plan on the Profile page</span>' }, { html: '<span class="muted">—</span>' }]);
    return rows;
  }

  app.register({
    id: 'settings', group: 'Tools', title: 'Settings & Data',
    layout(x) {
      const s = x.s, tab = x.tab('data'), c = app.doc.sync, meta = R.get().meta;
      let h = ui.head('Settings and data', 'Back up, restore and sync your data, review the tax rules the app uses, and export reports.', '') +
        ui.tabs('settings', [['data', 'Backup and export'], ['sync', 'Google Sheets sync'], ['rules', 'Tax rules'], ['about', 'Privacy and about']], tab) + '<div class="stack">';
      if (tab === 'data') {
        let size = 0; try { size = (root.localStorage.getItem('wealthlens_v3') || '').length; } catch (e) { size = 0; }
        if (!WL.storage.ok) h += ui.note('<b>Your changes are not being saved.</b> ' + esc(WL.storage.error) + ' Download a backup to keep your work.', 'bad');
        h += '<div class="grid g2">' + ui.card('Backup', '<p class="muted small">Your data lives only in this browser. A backup file lets you move it to another device or recover it if browser storage is cleared.</p><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn primary" data-act="backupExport">Download backup (JSON)</button><button class="btn" data-act="backupImport">Restore from file…</button>' + (app.hasUndo() ? '<button class="btn" data-act="backupUndo">Undo last restore / pull</button>' : '') + '<input type="file" id="impFile" accept=".json,application/json" hidden></div><dl class="kv" style="margin-top:14px"><dt>Last saved</dt><dd>' + esc(app.doc.updatedAt ? new Date(app.doc.updatedAt).toLocaleString() : 'not yet') + '</dd><dt>Data format</dt><dd>Schema ' + m.SCHEMA_VERSION + '</dd><dt>Saved scenarios</dt><dd>' + app.doc.scenarios.length + '</dd><dt>Stored size</dt><dd>' + F.number(size / 1024, 1) + ' KB</dd><dt>Showing</dt><dd>' + (app.doc.sample ? 'Sample data' : 'Your data') + '</dd></dl><p class="small muted" style="margin-top:10px">The backup does not include your sync URL or token. Restoring validates the file, shows what will change and asks first.</p>') +
          ui.card('Reports and exports', '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="report">PDF report…</button><button class="btn" data-act="csvParity">Rent vs buy ledger (CSV)</button><button class="btn" data-act="csvAmort">Amortisation schedule (CSV)</button><button class="btn" data-act="csvInvest">Investment projection (CSV)</button><button class="btn" data-act="csvWealth">Wealth projection (CSV)</button><button class="btn" data-act="csvScenarios">Scenario comparison (CSV)</button></div><p class="small muted" style="margin-top:10px">The PDF report opens your browser\'s print dialog — choose "Save as PDF". It covers your profile, assumptions, mortgage, rent-vs-buy comparison, investment and net-worth projections and scenarios.</p>') + '</div>';
        h += '<div class="grid g2">' + ui.card('Appearance', '<div class="seg" role="group">' + [['light', 'Light'], ['dark', 'Dark']].map((t) => '<button class="' + (app.theme() === t[0] ? 'on' : '') + '" data-act="setTheme" data-theme="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>') +
          ui.card('Start again', '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="resetZero">Reset all numbers to 0</button><button class="btn" data-act="loadSample">Load sample data</button><button class="btn danger" data-act="eraseAll">Erase everything on this device</button></div><p class="small muted" style="margin-top:10px">Each of these asks for confirmation first.</p>') + '</div>';
      } else if (tab === 'sync') {
        h += ui.note('<b>Optional.</b> Sync stores a copy of your data in a Google Sheet that <b>you</b> own, through a small script that <b>you</b> deploy. Nothing goes to the app\'s author or any third party. The script is protected by a secret token; keep the URL and token private and never put them in a public repository.');
        h += '<div class="grid g2">' + ui.card('Connection', '<label class="fld wide"><span class="fld-l">Web-app URL</span><span class="fld-c"><input type="url" id="syncUrl" value="' + esc(c.url || '') + '" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="off" spellcheck="false"></span></label><label class="fld wide" style="margin-top:10px"><span class="fld-l">Sync token</span><span class="fld-c"><input type="password" id="syncToken" value="' + esc(c.token || '') + '" placeholder="From the setup function\'s execution log" autocomplete="off" spellcheck="false"></span></label><div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn primary" data-act="syncSave">Save</button><button class="btn" data-act="syncTest">Test connection</button>' + (c.url ? '<button class="btn ghost" data-act="syncForget">Disconnect</button>' : '') + '</div><p class="small muted" style="margin-top:10px">Stored only in this browser. Not included in backups or reports.</p>') +
          ui.card('Sync', '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="syncPush">Push to sheet</button><button class="btn" data-act="syncPull">Pull from sheet</button></div><div id="syncStatus" style="margin-top:14px">' + WL.sync.statusHtml() + '</div><ul class="list-plain" style="margin-top:12px"><li><b>Push</b> writes this device\'s data. If nothing changed, nothing is written. If the sheet was changed by another device, you are asked what to do.</li><li><b>Pull</b> shows what would change and asks before replacing local data; an undo copy is kept.</li><li>The sheet keeps the previous 30 versions in a WL_Backups tab.</li></ul>') + '</div>';
        h += ui.card('Set up the script (once, about 3 minutes)', '<ol class="list-plain"><li>Create a new Google Sheet. Open <b>Extensions → Apps Script</b>.</li><li>Delete the default code, paste the code below, and save.</li><li>Select the function <b>setup</b>, press <b>Run</b> and approve the permission prompt. Open the <b>Execution log</b> and copy the token.</li><li><b>Deploy → New deployment → Web app</b>. Execute as <b>Me</b>; who has access: <b>Anyone</b>. Copy the URL ending in <code>/exec</code>.</li><li>Paste the URL and token above, press <b>Save</b>, then <b>Test connection</b>.</li></ol><p class="small muted" style="margin:10px 0">"Anyone" is needed so your browser can reach the script without a Google sign-in; the token is what keeps others out. Upgrading from WealthLens v2: replace the old script with this one and deploy a <b>new version</b> — the old script had no token and erased its sheets on every push, so the app refuses to push to it.</p><div style="display:flex;gap:8px;margin-bottom:8px"><button class="btn sm primary" data-act="copyCode">Copy Code.gs</button><button class="btn sm" data-act="downloadCode">Download Code.gs</button></div><pre class="code" id="codeGs" tabindex="0">' + esc(WL.CODE_GS || '') + '</pre>');
      } else if (tab === 'rules') {
        const ov = app.doc.rulesOverrides || {}, has = Object.keys(ov).length > 0;
        h += ui.note('<b>Rules version ' + esc(meta.rulesVersion) + '</b> · last updated ' + esc(meta.lastUpdated) + ' · tax year ' + esc(meta.taxYear.CA) + ' (Canada), ' + esc(meta.taxYear.AU) + ' (Australia). ' + esc(meta.note) + ' "Verified" means the figures were compared with the official page on the update date; "Check" means they were not re-confirmed and you should compare them with the source before relying on them.', 'warn');
        h += ui.card('Rules in use — ' + R.region(s.country, s.region).name + ', ' + R.country(s.country).name, ui.table([{ h: 'Rule' }, { h: 'Detail' }, { h: 'Status' }, { h: 'Source' }], rulesRows(s)), { sub: 'Switch country or region in the top bar to see others', tools: has ? ui.badge('Overrides active', 'info') : '' });
        h += ui.card('Regions covered', ui.table([{ h: 'Country' }, { h: 'Region' }, { h: 'Transfer tax / duty' }, { h: 'Status' }], ['CA', 'AU'].reduce((acc, cc) => acc.concat(R.regionList(cc).map((r) => { const t = R.region(cc, r.code).transfer; return [R.country(cc).name, r.name, t.label || '', { html: '<span class="badge ' + (/^verified/i.test(String(t.status)) ? 'good' : 'warn') + '">' + (/^verified/i.test(String(t.status)) ? 'Verified' : 'Check') + '</span>' }]; })), [])));
        h += ui.card('Update a rule yourself', '<p class="muted small">When a rate or threshold changes, you can correct it without waiting for a new version. Enter a JSON patch that mirrors the rules structure; it is merged over the built-in rules, saved with your data, and included in backups. Example — change the Canadian stress-test floor:</p><pre class="code" style="max-height:none">{ "CA": { "stress": { "floorPct": 5.25 } } }</pre><label class="fld wide" style="margin-top:10px"><span class="fld-l">Overrides (JSON)</span><textarea id="rulesJson" rows="7" spellcheck="false" style="width:100%;font-family:ui-monospace,Consolas,monospace;font-size:12px;padding:10px;border:1px solid var(--border-strong);border-radius:8px;background:var(--surface);color:var(--text)">' + esc(has ? JSON.stringify(ov, null, 2) : '') + '</textarea></label><div style="display:flex;gap:8px;margin-top:10px"><button class="btn primary" data-act="rulesApply">Apply</button><button class="btn" data-act="rulesClear">Restore built-in rules</button></div><p class="small muted" style="margin-top:8px">An override is rejected if it stops the calculations from producing valid numbers. The full structure is documented in docs/FINANCIAL_MODEL.md.</p>');
      } else {
        h += ui.card('Privacy', '<ul class="list-plain"><li>WealthLens is a single web page. All calculations run in your browser; there is no server and no account.</li><li>Your inputs are saved in this browser\'s local storage on this device only.</li><li>No analytics, no cookies, no advertising, no external scripts or fonts.</li><li>The only network requests are ones you start: "Fetch official figures" (Bank of Canada and ABS — the request carries none of your data) and Google Sheets sync (to your own script).</li><li>Backup files and PDF reports contain your finances. Store them privately and do not commit them to a public repository.</li></ul>') +
          ui.card('About', '<dl class="kv"><dt>Version</dt><dd>' + esc(WL.VERSION || '') + '</dd><dt>Built</dt><dd>' + esc(WL.BUILD_DATE || '') + '</dd><dt>Rules</dt><dd>' + esc(meta.rulesVersion) + ' (updated ' + esc(meta.lastUpdated) + ')</dd><dt>Data format</dt><dd>Schema ' + m.SCHEMA_VERSION + '</dd></dl>') +
          ui.note('<b>Not financial advice.</b> WealthLens produces estimates from the assumptions you enter and from tax rules that change. Results are projections, not predictions or guarantees. Lender approval depends on a full application. Confirm figures with official sources and consider a licensed adviser, mortgage broker or tax professional before acting.', 'warn');
      }
      return h + '</div>';
    }
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
