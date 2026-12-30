/* WealthLens UI — application core: storage, state, routing, rendering, shared components. */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const { num, bool } = WL.core;
  const F = WL.fmt, m = WL.model, R = WL.rules, esc = F.esc;

  const KEY = 'wealthlens_v3', UNDO_KEY = 'wealthlens_v3_undo';
  const LEGACY = { state: 'wealthlens_v2_state', scenarios: 'wealthlens_v2_scenarios', url: 'wealthlens_v2_sheet_url' };

  // ---- storage -----------------------------------------------------------------------------------
  const storage = {
    ok: true, error: '',
    get(k) { try { return root.localStorage.getItem(k); } catch (e) { this.ok = false; this.error = 'Browser storage is unavailable: ' + e.message; return null; } },
    set(k, v) { try { root.localStorage.setItem(k, v); this.ok = true; this.error = ''; return true; } catch (e) { this.ok = false; this.error = 'Could not save to browser storage: ' + e.message; return false; } }
  };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  function hash(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return ('0000000' + (h >>> 0).toString(16)).slice(-8); }

  const app = {
    doc: null, page: 'dashboard', tabs: {}, cache: {}, pages: [], actions: {}, notices: [], _raf: 0, _saveT: 0,
    get s() { return this.doc.state; },

    blankDoc() { return { schemaVersion: m.SCHEMA_VERSION, state: m.presetState('calgary'), sample: true, scenarios: [], rulesOverrides: {}, history: [], sync: { url: '', token: '', lastSyncAt: '', lastRevision: 0, lastChecksum: '' }, market: {}, ui: { theme: '', palette: 'classic', font: 'system', navCollapsed: false }, deviceId: uid(), updatedAt: '' }; },

    /** Normalise anything (stored doc, imported backup, sheet payload) into a valid document. */
    normalise(raw, base) {
      const d = Object.assign(this.blankDoc(), base || {});
      if (!raw || typeof raw !== 'object') return d;
      const isV3 = num(raw.schemaVersion) >= 3;
      if (raw.state && typeof raw.state === 'object') {
        if (isV3) d.state = m.sanitize(raw.state);
        else { const mg = m.migrateV2(raw.state); d.state = mg.state; this.notices = mg.notes; }
        d.sample = !!raw.sample && isV3;
      }
      if (Array.isArray(raw.scenarios)) d.scenarios = raw.scenarios.filter((x) => x && typeof x === 'object' && x.state && typeof x.state === 'object').slice(0, 200).map((x) => ({ id: String(x.id || uid()), name: String(x.name || 'Scenario').slice(0, 80), savedAt: String(x.savedAt || ''), state: isV3 ? m.sanitize(x.state) : m.migrateV2(x.state).state }));
      if (raw.rulesOverrides && typeof raw.rulesOverrides === 'object' && !Array.isArray(raw.rulesOverrides)) d.rulesOverrides = raw.rulesOverrides;
      if (Array.isArray(raw.history)) d.history = raw.history.filter((x) => x && /^\d{4}-\d{2}$/.test(String(x.month)) && isFinite(Number(x.netWorth))).map((x) => ({ month: String(x.month), netWorth: Number(x.netWorth) })).slice(-240);
      ['sync', 'market', 'ui'].forEach((k) => { if (raw[k] && typeof raw[k] === 'object') d[k] = Object.assign({}, d[k], raw[k]); });
      if (raw.deviceId) d.deviceId = String(raw.deviceId);
      d.updatedAt = String(raw.updatedAt || '');
      return d;
    },

    load() {
      let raw = null; const txt = storage.get(KEY);
      if (txt) { try { raw = JSON.parse(txt); } catch (e) { storage.set(KEY + '_unreadable', txt); this.notices.push('Saved data could not be read (' + e.message + '). Sample data is shown; a copy of the unreadable data was kept under "' + KEY + '_unreadable".'); this.readOnlyCorrupt = true; } }
      if (!raw && !this.readOnlyCorrupt) {
        const old = storage.get(LEGACY.state);
        if (old) {
          try {
            const sc = JSON.parse(storage.get(LEGACY.scenarios) || '[]');
            raw = { state: JSON.parse(old), scenarios: Array.isArray(sc) ? sc : [], sync: { url: storage.get(LEGACY.url) || '' } };
            this.migrated = true;
          } catch (e) { this.notices.push('Your WealthLens v2 data could not be migrated: ' + e.message); }
        }
      }
      this.doc = this.normalise(raw);
      if (this.migrated) { this.doc.sample = false; this.notices.unshift('Your WealthLens v2 data was migrated. The old copy is untouched in browser storage.'); }
      R.setOverrides(this.doc.rulesOverrides);
      this.doc.state = m.sanitize(this.doc.state);
      if (raw) this.persist();
    },

    persist() {
      if (this.readOnlyCorrupt && !this._allowOverwrite) return;
      this.doc.updatedAt = new Date().toISOString();
      this.recordHistory();
      storage.set(KEY, JSON.stringify(this.doc));
      this.paintSaveState();
    },
    saveSoon() { clearTimeout(this._saveT); this._saveT = setTimeout(() => this.persist(), 300); const el = document.getElementById('saveState'); if (el && storage.ok) el.lastChild.textContent = 'Saving…'; },
    paintSaveState() {
      const el = document.getElementById('saveState'); if (!el) return;
      el.className = 'save-state' + (storage.ok ? '' : ' err');
      el.title = storage.ok ? 'Inputs are saved automatically in this browser only.' : storage.error;
      el.lastChild.textContent = storage.ok ? 'Saved locally' : 'Not saved';
    },
    recordHistory() {
      if (this.doc.sample) return;
      const month = new Date().toISOString().slice(0, 7), nw = Math.round(m.finances(this.s).balance.netWorth);
      const h = this.doc.history, last = h[h.length - 1];
      if (last && last.month === month) last.netWorth = nw; else h.push({ month, netWorth: nw });
    },
    /** Content fingerprint used for sync duplicate / conflict detection (ignores timestamps and UI state). */
    checksum(doc) { const d = doc || this.doc; return hash(JSON.stringify({ s: d.state, sc: (d.scenarios || []).map((x) => [x.name, x.state]), r: d.rulesOverrides || {} })); },
    exportPayload() { const d = this.doc; return { app: 'WealthLens', schemaVersion: m.SCHEMA_VERSION, exportedAt: new Date().toISOString(), updatedAt: d.updatedAt, deviceId: d.deviceId, sample: d.sample, state: d.state, scenarios: d.scenarios, rulesOverrides: d.rulesOverrides, history: d.history, checksum: this.checksum() }; },
    /** Replace user data (import / pull). Keeps device-level settings and stores an undo copy first. */
    replaceData(raw, why) {
      storage.set(UNDO_KEY, JSON.stringify({ at: new Date().toISOString(), why, doc: this.doc }));
      const keep = { sync: this.doc.sync, ui: this.doc.ui, market: this.doc.market, deviceId: this.doc.deviceId };
      this.notices = [];
      const d = this.normalise(Object.assign({}, raw, { sync: undefined, ui: undefined, market: undefined, deviceId: undefined }), keep);
      d.sample = false; this.doc = d; this._allowOverwrite = true;
      R.setOverrides(d.rulesOverrides); d.state = m.sanitize(d.state);
      this.invalidate(); this.persist(); this.syncTop(); this.render(true);
    },
    undoReplace() {
      const t = storage.get(UNDO_KEY); if (!t) return false;
      try { const u = JSON.parse(t); this.doc = this.normalise(u.doc, { sync: this.doc.sync, ui: this.doc.ui, market: this.doc.market, deviceId: this.doc.deviceId }); this.doc.sample = !!u.doc.sample; R.setOverrides(this.doc.rulesOverrides); this.invalidate(); this.persist(); this.syncTop(); this.render(true); return true; } catch (e) { return false; }
    },
    hasUndo() { return !!storage.get(UNDO_KEY); },

    // ---- state ------------------------------------------------------------------------------------
    invalidate() { this.cache = {}; },
    calc(name) { if (!(name in this.cache)) this.cache[name] = m[name](this.s); return this.cache[name]; },
    memo(key, fn) { if (!(key in this.cache)) this.cache[key] = fn(); return this.cache[key]; },
    /** The value an input shows for a state key (calculated values are rounded for display only). */
    show(key, state) { const f = m.FIELDS[key], v = (state || this.s)[key]; return f && f.type === 'number' && (f.unit === '$' || f.unit === '%') ? Math.round(v * 100) / 100 : v; },
    set(key, value, opts) {
      const f = m.FIELDS[key]; if (!f) return;
      const prev = this.s, next = m.merge(prev, { [key]: value });
      this.doc.state = next; this.doc.sample = false; this._allowOverwrite = true;
      this.invalidate(); this.saveSoon();
      const src = opts && opts.from;
      // refresh every other input showing this key, and inputs of linked keys (deposit $ ↔ %, budget lines → total)
      document.querySelectorAll('[data-k]').forEach((el) => { const k = el.getAttribute('data-k'); if (el !== src && (k === key || String(prev[k]) !== String(next[k]))) el.value = this.show(k, next); });
      if (key === 'country' || key === 'region') this.syncTop();
      if (f.type === 'select' || (opts && opts.full)) this.render(true); else this.renderSoon();
    },
    patch(obj, opts) {
      this.doc.state = m.merge(this.s, obj); this.doc.sample = !!(opts && opts.sample); this._allowOverwrite = true;
      this.invalidate(); this.saveSoon(); this.syncTop(); this.render(true);
    },
    $(v, d) { return F.money(v, this.s.country, d); },
    $c(v) { return F.compact(v, this.s.country); },

    // ---- routing & rendering ------------------------------------------------------------------------
    register(page) { this.pages.push(page); },
    pageDef(id) { return this.pages.find((p) => p.id === id) || this.pages[0]; },
    tab(pageId, fallback) { return this.tabs[pageId] || fallback; },
    go(id, tab) {
      const p = this.pageDef(id); this.page = p.id; if (tab) this.tabs[p.id] = tab;
      try { if (root.location.hash !== '#' + p.id) root.history.replaceState(null, '', '#' + p.id); } catch (e) { /* file:// */ }
      document.getElementById('side').classList.remove('open'); document.getElementById('backdrop').classList.remove('open');
      this.render(true); root.scrollTo(0, 0);
    },
    ctx() { const a = this; return { app: a, s: a.s, c: a.s.country, $: (v, d) => a.$(v, d), $c: (v) => a.$c(v), calc: (n) => a.calc(n), tab: (fb) => a.tab(a.page, fb) }; },
    render(full) {
      cancelAnimationFrame(this._raf); this._raf = 0;
      const p = this.pageDef(this.page), host = document.getElementById('page'), ctx = this.ctx();
      try {
        if (full || host.getAttribute('data-page') !== p.id) {
          host.setAttribute('data-page', p.id);
          host.innerHTML = p.layout(ctx);
          document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.getAttribute('data-nav') === p.id));
          document.title = p.title + ' — WealthLens';
        }
        if (p.update) p.update(ctx, host);
        sorter.apply(host);
      } catch (e) {
        this.errors = (this.errors || []).concat([p.id + ': ' + (e && e.stack || e)]);
        host.insertAdjacentHTML('afterbegin', '<div class="note bad" style="margin-bottom:12px"><b>This page hit an error.</b> ' + esc(e && e.message || e) + ' — your data is safe; export a backup from Settings and report this.</div>');
        if (root.console) console.error(e);
      }
    },
    renderSoon() { if (this._raf) return; this._raf = requestAnimationFrame(() => { this._raf = 0; this.render(false); }); },
    fill(id, html) { const el = document.getElementById(id); if (el) el.innerHTML = html; return el; },

    // ---- chrome ---------------------------------------------------------------------------------------
    toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(this._toastT); this._toastT = setTimeout(() => t.classList.remove('show'), 3200); },
    modal(o) {
      const bg = document.getElementById('modal');
      bg.innerHTML = '<div class="modal" role="dialog" aria-modal="true"><h2>' + esc(o.title) + '</h2><div>' + o.body + '</div><div class="modal-actions">' +
        (o.actions || []).map((a, i) => '<button class="btn ' + (a.kind || '') + '" data-modal="' + i + '">' + esc(a.label) + '</button>').join('') + '</div></div>';
      bg.classList.add('open');
      bg.onclick = (ev) => {
        const b = ev.target.closest('[data-modal]');
        if (b) { const a = o.actions[Number(b.getAttribute('data-modal'))]; bg.classList.remove('open'); if (a && a.fn) a.fn(bg); }
        else if (ev.target === bg && !o.sticky) bg.classList.remove('open');
      };
      const first = bg.querySelector('button'); if (first) first.focus();
    },
    theme(set) {
      if (set) { this.doc.ui.theme = set === 'auto' ? '' : set; this.saveSoon(); }
      const t = this.doc.ui.theme || (root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      document.documentElement.setAttribute('data-theme', t);
      return t;
    },
    /** Apply the saved look: light/dark, colour theme, font and whether the menu is hidden. */
    appearance(change) {
      const u = this.doc.ui;
      if (change) { Object.assign(u, change); this.saveSoon(); }
      if (!PALETTES.some((p) => p[0] === u.palette)) u.palette = 'classic';
      if (!FONTS.some((p) => p[0] === u.font)) u.font = 'system';
      const el = document.documentElement;
      el.setAttribute('data-palette', u.palette); el.setAttribute('data-font', u.font);
      document.body.classList.toggle('nav-collapsed', !!u.navCollapsed);
      this.theme();
    },
    syncTop() {
      const c = document.getElementById('topCountry'), r = document.getElementById('topRegion'); if (!c) return;
      c.value = this.s.country;
      r.innerHTML = R.regionList(this.s.country).map((x) => '<option value="' + x.code + '">' + esc(x.name) + '</option>').join('');
      r.value = this.s.region;
    }
  };

  // ---- look and feel --------------------------------------------------------------------------------
  /** [id, name, description, preview colours]. Chart series colours stay the same in every theme so a colour always means the same thing. */
  const PALETTES = [
    ['classic', 'Classic', 'Calm blue on light grey', ['#101521', '#1f5fbf', '#f4f5f7']],
    ['ocean', 'Ocean', 'Teal and deep sea', ['#0b2530', '#0e7490', '#f1f6f7']],
    ['forest', 'Forest', 'Greens and warm paper', ['#0f241a', '#1a7f4b', '#f4f6f2']],
    ['sunset', 'Sunset', 'Terracotta and sand', ['#2a1512', '#c2410c', '#faf6f1']],
    ['plum', 'Plum', 'Violet and soft lilac', ['#1c1330', '#7c3aed', '#f6f4fa']],
    ['vivid', 'Colourful', 'Gradients and colour-coded tiles', ['#4338ca', '#db2777', '#f59e0b']],
    ['minimal', 'Minimal', 'Black, white and one grey', ['#ffffff', '#111111', '#f3f3f3']],
    ['paper', 'Paper', 'Warm, low-contrast, bookish', ['#efe7d6', '#7a4b1e', '#f8f4ea']]
  ];
  /** Fonts come from the device — nothing is downloaded, so no request leaves the browser. */
  const FONTS = [
    ['system', 'System', 'The default interface font of this device'],
    ['humanist', 'Humanist', 'Candara, Seravek, Optima — soft and open'],
    ['geometric', 'Geometric', 'Century Gothic, Avenir, Futura — round and modern'],
    ['friendly', 'Friendly', 'Trebuchet, Verdana — wide and easy to read'],
    ['serif', 'Classic serif', 'Georgia, Charter, Cambria — like a printed report'],
    ['book', 'Book serif', 'Palatino, Constantia — elegant, bookish'],
    ['mono', 'Monospace', 'Cascadia, Consolas — every digit lines up']
  ];

  // ---- sortable tables --------------------------------------------------------------------------------
  // Click a column heading: largest first, then smallest first, then the original order. Total rows stay where they are.
  const sorter = {
    state: {},
    tables(host) { return Array.prototype.slice.call(host.querySelectorAll('.twrap table')); },
    key(host, table) { return app.page + '|' + (app.tabs[app.page] || '') + '|' + this.tables(host).indexOf(table); },
    text(td) { if (!td) return ''; const inp = td.querySelector('input,select'); if (inp) return inp.value; let s = ''; td.childNodes.forEach((n) => { if (!(n.nodeType === 1 && n.classList.contains('sub'))) s += n.textContent; }); return s.replace(/\s+/g, ' ').trim(); },
    /** Number in a formatted cell: "C$1,250", "−A$3.2K", "12.5%", "(450)", "4.2×", "18 yrs" → number; anything else → null. */
    number(s) {
      const t = String(s).replace(/[,\s\u00a0]/g, '').replace(/[\u2212\u2013]/g, '-');
      const ym = t.match(/^(\d+)yrs?(\d+)mo/i); if (ym) return Number(ym[1]) + Number(ym[2]) / 12;
      const mt = t.match(/^(\()?(-)?(?:[A-Za-z]{0,3}\$)?(-)?(\d+(?:\.\d+)?)(?:([KMBkmb])(?![A-Za-z]))?/);
      if (!mt) return null;
      const mult = { k: 1e3, m: 1e6, b: 1e9 }[(mt[5] || '').toLowerCase()] || 1;
      return Number(mt[4]) * mult * (mt[1] || mt[2] || mt[3] ? -1 : 1);
    },
    sortable(table) { const b = table.tBodies[0]; return !!b && b.rows.length > 2 && !table.hasAttribute('data-nosort') && !table.querySelector('tbody [colspan], tbody [rowspan], tbody input, tbody select, tbody textarea'); },
    sort(table, colIdx, dir) {
      const body = table.tBodies[0], rows = Array.prototype.slice.call(body.rows);
      rows.forEach((r, i) => { if (!r.hasAttribute('data-o')) r.setAttribute('data-o', i); });
      const orig = rows.slice().sort((a, b) => a.getAttribute('data-o') - b.getAttribute('data-o'));
      const fixed = (r) => r.classList.contains('total') || r.classList.contains('pin');
      let free = orig.filter((r) => !fixed(r));
      if (dir) {
        const vals = free.map((r) => this.text(r.cells[colIdx])), nums = vals.map((v) => this.number(v));
        const numeric = nums.filter((v) => v !== null).length * 2 >= vals.filter((v) => v && v !== '—').length && nums.some((v) => v !== null);
        const keyed = free.map((r, i) => ({ r, i, v: numeric ? nums[i] : vals[i].toLowerCase(), empty: numeric ? nums[i] === null : !vals[i] || vals[i] === '—' }));
        keyed.sort((a, b) => (a.empty !== b.empty ? (a.empty ? 1 : -1) : (numeric ? a.v - b.v : String(a.v).localeCompare(String(b.v))) * (dir === 'asc' ? 1 : -1) || a.i - b.i));
        free = keyed.map((x) => x.r);
      }
      let k = 0; orig.forEach((r) => body.appendChild(fixed(r) ? r : free[k++]));
      Array.prototype.forEach.call(table.tHead ? table.tHead.rows[0].cells : [], (th, i) => { if (i === colIdx && dir) th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort'); });
    },
    /** After every render: mark sortable headings and re-apply the remembered order (tables are rebuilt as numbers change). */
    apply(host) {
      this.tables(host).forEach((t) => {
        if (!t.tHead || !this.sortable(t)) return;
        Array.prototype.forEach.call(t.tHead.rows[0].cells, (th) => { th.classList.add('sortable'); th.tabIndex = 0; th.title = 'Sort by this column'; });
        const st = this.state[this.key(host, t)];
        if (st && st.col < t.tHead.rows[0].cells.length) this.sort(t, st.col, st.dir);
      });
    },
    click(th) {
      const table = th.closest('table'), host = document.getElementById('page');
      if (!table || !host.contains(table) || !this.sortable(table)) return;
      const key = this.key(host, table), col = th.cellIndex, cur = this.state[key];
      const dir = !cur || cur.col !== col ? 'desc' : cur.dir === 'desc' ? 'asc' : '';
      if (dir) this.state[key] = { col, dir }; else delete this.state[key];
      this.sort(table, col, dir);
    }
  };

  // ---- shared components ---------------------------------------------------------------------------
  const LABELS = {
    AU: { registeredAccounts: 'Superannuation', annualPropTax: 'Council rates / yr', propTaxGrowthPct: 'Council rates growth / yr', monthlyStrata: 'Strata / body corporate / mo', amortYears: 'Loan term', downPaymentPct: 'Deposit — mortgage strategy', seniorHelocRate: 'Line of credit rate', ipPropTax: 'Council rates / yr', municipalLtt: 'Municipal transfer tax (not used in Australia)', termYears: 'Fixed-rate period' },
    CA: { registeredAccounts: 'TFSA / RRSP / FHSA', annualPropTax: 'Property tax / yr', monthlyStrata: 'Condo fees / mo', offsetBalance: 'Offset balance (Australian feature)', auDepositScheme: '5% Deposit Scheme (Australia only)' }
  };
  const ui = {
    label(key) { const c = app.s.country; return (LABELS[c] && LABELS[c][key]) || m.FIELDS[key].label; },
    unit(u) { const sym = F.symbol(app.s.country); return u === '$' ? { pre: sym } : u === '%' ? { post: '%' } : u === 'yr' ? { post: 'yrs' } : u === 'age' ? { post: 'age' } : u === '$/kWh' ? { pre: sym, post: '/kWh' } : u ? { post: u } : {}; },
    /** One input bound to a state key. opts: { slider, wide, label, tip } */
    field(key, opts) {
      const f = m.FIELDS[key], o = opts || {}, v = app.show(key);
      if (!f || f.type === 'json') return '';
      const tip = o.tip || f.tip, lab = '<span class="fld-l">' + esc(o.label || ui.label(key)) + (tip ? ' <i class="tip" tabindex="0" data-tip="' + esc(tip) + '">?</i>' : '') + '</span>';
      if (f.type === 'select') {
        const opts2 = key === 'region' ? R.regionList(app.s.country).map((r) => [r.code, r.name]) : f.opts;
        return '<label class="fld' + (o.wide ? ' wide' : '') + '">' + lab + '<select data-k="' + key + '">' + opts2.map((x) => '<option value="' + esc(x[0]) + '"' + (String(v) === x[0] ? ' selected' : '') + '>' + esc(x[1]) + '</option>').join('') + '</select></label>';
      }
      const u = ui.unit(f.unit), attrs = ' step="' + (f.step || 1) + '"' + (f.min !== null && f.min !== undefined ? ' min="' + f.min + '"' : '') + (f.max !== null && f.max !== undefined ? ' max="' + f.max + '"' : '');
      let h = '<label class="fld' + (o.wide ? ' wide' : '') + '">' + lab + '<span class="fld-c">' + (u.pre ? '<span class="u">' + esc(u.pre) + '</span>' : '') + '<input type="number" inputmode="decimal" data-k="' + key + '" value="' + esc(v) + '"' + attrs + '>' + (u.post ? '<span class="u">' + esc(u.post) + '</span>' : '') + '</span>';
      if ((o.slider || (o.slider !== false && f.slider && o.slider !== 0)) && f.slider) h += '<input type="range" tabindex="-1" aria-label="' + esc(f.label) + ' slider" data-k="' + key + '" min="' + f.slider[0] + '" max="' + f.slider[1] + '" step="' + (f.step || 1) + '" value="' + esc(v) + '">';
      return h + '</label>';
    },
    /** Deposit as a dollar amount and a percentage, side by side: type in either and the other follows. */
    deposit(o) {
      o = o || {};
      const sym = F.symbol(app.s.country), lock = app.s.depositLock, f = m.FIELDS.downPaymentPct;
      return '<div class="fld wide dep"><span class="fld-l">' + esc(o.label || 'Deposit') + ' <i class="tip" tabindex="0" data-tip="Type a dollar amount or a percentage of the price — the other one follows. The one you typed last stays fixed when the price changes.">?</i></span>' +
        '<div class="dep-row"><span class="fld-c' + (lock === 'amount' ? ' lock' : '') + '"><span class="u">' + esc(sym) + '</span><input type="number" inputmode="decimal" aria-label="Deposit amount" data-k="downPaymentAmt" value="' + esc(app.show('downPaymentAmt')) + '" min="0" step="5000"></span>' +
        '<span class="dep-eq">=</span><span class="fld-c' + (lock === 'pct' ? ' lock' : '') + '"><input type="number" inputmode="decimal" aria-label="Deposit percentage" data-k="downPaymentPct" value="' + esc(app.show('downPaymentPct')) + '" min="0" max="100" step="1"><span class="u">%</span></span></div>' +
        (o.slider === false ? '' : '<input type="range" tabindex="-1" aria-label="Deposit percentage slider" data-k="downPaymentPct" min="' + f.slider[0] + '" max="' + f.slider[1] + '" step="1" value="' + esc(app.show('downPaymentPct')) + '">') + '</div>';
    },
    fields(keys, cls) { return '<div class="fgrid ' + (cls || '') + '">' + keys.map((k) => (typeof k === 'string' ? (k.charAt(0) === '#' ? '<div class="fsec">' + esc(k.slice(1)) + '</div>' : k === '@deposit' ? ui.deposit() : ui.field(k)) : ui.field(k[0], k[1]))).join('') + '</div>'; },
    kpi(label, value, sub, o) { o = o || {}; return '<div class="kpi' + (o.hero ? ' hero' : '') + (o.accent ? ' accent' : '') + (o.wide ? ' wide2' : '') + '"><div class="kpi-l">' + esc(label) + (o.tip ? ' <i class="tip" tabindex="0" data-tip="' + esc(o.tip) + '">?</i>' : '') + '</div><div class="kpi-v' + (o.tone ? ' tone-' + o.tone : '') + '">' + esc(value) + '</div>' + (o.meter !== undefined ? '<div class="meter"><i style="width:' + Math.max(0, Math.min(100, o.meter)).toFixed(1) + '%"></i></div>' : '') + (sub ? '<div class="kpi-s">' + esc(sub) + '</div>' : '') + '</div>'; },
    /** cols: [{h, n(umeric)}], rows: arrays of cell values (strings are escaped; {html} passes through; {cls} on a row object). */
    table(cols, rows, o) {
      o = o || {};
      const cell = (v, c) => { const isObj = v && typeof v === 'object'; return '<td class="' + (c.n ? 'n' : '') + '">' + (isObj ? (v.html !== undefined ? v.html : esc(v.text)) + (v.sub ? '<span class="sub">' + esc(v.sub) + '</span>' : '') : esc(v === null || v === undefined ? '—' : v)) + '</td>'; };
      return '<div class="twrap' + (o.scroll ? ' scroll-y' : '') + '"><table><thead><tr>' + cols.map((c) => '<th class="' + (c.n ? 'n' : '') + '">' + esc(c.h) + '</th>').join('') + '</tr></thead><tbody>' +
        rows.map((r) => { const cells = Array.isArray(r) ? r : r.cells; return '<tr class="' + (Array.isArray(r) ? '' : r.cls || '') + '">' + cells.map((v, i) => cell(v, cols[i] || {})).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
    },
    tabs(pageId, items, active) { return '<div class="tabs" role="tablist">' + items.map((t) => '<button class="tab' + (t[0] === active ? ' on' : '') + '" role="tab" aria-selected="' + (t[0] === active) + '" data-tab="' + t[0] + '">' + esc(t[1]) + '</button>').join('') + '</div>'; },
    /** Segmented control that writes a state key. */
    seg(key, items) { const v = String(app.s[key]); return '<div class="seg" role="group">' + items.map((x) => '<button class="' + (String(x[0]) === v ? 'on' : '') + '" data-set=\'' + esc(JSON.stringify({ [key]: x[0] })) + '\'>' + esc(x[1]) + '</button>').join('') + '</div>'; },
    note(html, tone) { return '<div class="note ' + (tone || '') + '">' + html + '</div>'; },
    badge(text, tone) { return '<span class="badge ' + (tone || '') + '">' + esc(text) + '</span>'; },
    card(title, body, o) { o = o || {}; return '<section class="card' + (o.cls ? ' ' + o.cls : '') + '">' + (title ? '<div class="card-h"><div><h2 class="card-t">' + esc(title) + '</h2>' + (o.sub ? '<div class="card-s">' + esc(o.sub) + '</div>' : '') + '</div>' + (o.tools || '') + '</div>' : '') + body + '</section>'; },
    head(title, sub, tools) { return '<div class="page-head"><div><h1 class="page-title">' + esc(title) + '</h1><p class="page-sub">' + esc(sub) + '</p></div><div class="page-tools">' + (tools || '') + '</div></div>'; },
    more(summary, body, open) { return '<details class="more"' + (open ? ' open' : '') + '><summary>' + esc(summary) + '</summary>' + body + '</details>'; },
    dot(color) { return '<i class="dot" style="background:var(--' + color + ')"></i> '; },
    estimate() { return ui.badge('Estimate', 'warn'); }
  };
  /** Strategy identity colours — fixed by entity, never by rank. */
  ui.stratColor = (id) => ({ A: 's1', B: 's2', C: 's3', RENT: 's3' }[id] || 's1');

  /** Trigger a file download. */
  ui.download = function (name, text, mime) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' })); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
  /** RFC-4180 CSV from rows of values. */
  ui.csv = (rows) => rows.map((r) => r.map((v) => { const s = v === null || v === undefined ? '' : String(typeof v === 'number' ? Math.round(v * 100) / 100 : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\r\n');

  // ---- events ---------------------------------------------------------------------------------------
  function wire() {
    document.addEventListener('input', (ev) => {
      const el = ev.target, key = el.getAttribute && el.getAttribute('data-k'); if (!key) return;
      const f = m.FIELDS[key]; if (!f) return;
      app.set(key, f.type === 'number' ? num(el.value, 0) : el.value, { from: el });
      if (key === 'downPaymentAmt' || key === 'downPaymentPct') document.querySelectorAll('.dep .fld-c').forEach((c) => c.classList.toggle('lock', !!c.querySelector('[data-k="' + key + '"]')));
    });
    document.addEventListener('change', (ev) => {
      const el = ev.target, key = el.getAttribute && el.getAttribute('data-k');
      if (key && el.type === 'number') { const v = app.show(key); if (String(v) !== el.value) el.value = v; } // show the clamped value once editing ends
    });
    document.addEventListener('click', (ev) => {
      const th = ev.target.closest('th.sortable'); if (th && !ev.target.closest('.tip')) { sorter.click(th); return; }
      const t = ev.target.closest('[data-nav],[data-tab],[data-set],[data-act]'); if (!t) return;
      if (t.hasAttribute('data-nav')) { app.go(t.getAttribute('data-nav'), t.getAttribute('data-nav-tab') || undefined); return; }
      if (t.hasAttribute('data-tab')) { app.tabs[app.page] = t.getAttribute('data-tab'); app.render(true); return; }
      if (t.hasAttribute('data-set')) { try { app.patch(JSON.parse(t.getAttribute('data-set'))); } catch (e) { app.toast('Could not apply that change.'); } return; }
      const act = app.actions[t.getAttribute('data-act')]; if (act) act(t, ev);
    });
    document.getElementById('topCountry').addEventListener('change', (e) => app.set('country', e.target.value));
    document.getElementById('topRegion').addEventListener('change', (e) => app.set('region', e.target.value));
    document.getElementById('topPreset').addEventListener('change', (e) => {
      const k = e.target.value; e.target.value = '';
      if (!m.PRESETS[k]) return;
      const apply = () => { app.patch(m.presetState(k), { sample: true }); app.toast('Loaded ' + m.PRESETS[k].name + ' (sample data)'); };
      if (app.doc.sample) apply();
      else app.modal({ title: 'Replace your inputs with sample data?', body: '<p class="muted">This overwrites every input with the ' + esc(m.PRESETS[k].name) + ' household. Saved scenarios are kept. Save your current inputs as a scenario first if you want to return to them.</p>', actions: [{ label: 'Cancel' }, { label: 'Load sample', kind: 'primary', fn: apply }] });
    });
    // ☰ on a wide screen hides or shows the menu (remembered); on a phone it opens the menu as a drawer
    document.getElementById('menuBtn').addEventListener('click', () => {
      if (root.matchMedia && root.matchMedia('(max-width: 900px)').matches) { document.getElementById('side').classList.toggle('open'); document.getElementById('backdrop').classList.toggle('open'); }
      else { app.appearance({ navCollapsed: !app.doc.ui.navCollapsed }); setTimeout(() => app.render(false), 220); }
    });
    document.getElementById('backdrop').addEventListener('click', () => { document.getElementById('side').classList.remove('open'); document.getElementById('backdrop').classList.remove('open'); });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') document.getElementById('modal').classList.remove('open');
      if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('sortable')) { e.preventDefault(); sorter.click(e.target); }
    });
    let rt = 0; root.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => app.render(false), 150); });
    root.addEventListener('hashchange', () => { const hp = root.location.hash.slice(1).split('/'), id = hp[0]; if (id && id !== app.page && app.pages.some((p) => p.id === id)) app.go(id, hp[1] && /^[a-z]+$/.test(hp[1]) ? hp[1] : undefined); });
    root.addEventListener('beforeunload', () => { if (app._saveT) { clearTimeout(app._saveT); app.persist(); } });
    root.addEventListener('error', (e) => { app.errors = (app.errors || []).concat(['window: ' + (e.message || e)]); });
  }

  app.actions.theme = () => { app.theme(app.theme() === 'dark' ? 'light' : 'dark'); app.render(false); };
  /** Appearance panel: light/dark, colour theme, font. Changes apply at once and are saved on this device only. */
  app.actions.appearance = () => {
    const body = () => {
      const u = app.doc.ui, mode = u.theme || 'auto';
      return '<div class="ap"><div class="ap-h">Mode</div><div class="seg">' + [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Match device']].map((x) => '<button class="' + (mode === x[0] ? 'on' : '') + '" data-ap="theme:' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
        '<div class="ap-h">Colour theme</div><div class="ap-grid">' + PALETTES.map((p) => '<button class="ap-sw' + (u.palette === p[0] ? ' on' : '') + '" data-ap="palette:' + p[0] + '" title="' + esc(p[2]) + '"><span class="ap-chip">' + p[3].map((c) => '<i style="background:' + c + '"></i>').join('') + '</span><b>' + esc(p[1]) + '</b><small>' + esc(p[2]) + '</small></button>').join('') + '</div>' +
        '<div class="ap-h">Font</div><div class="ap-grid">' + FONTS.map((p) => '<button class="ap-sw' + (u.font === p[0] ? ' on' : '') + '" data-ap="font:' + p[0] + '" data-font-preview="' + p[0] + '"><b>' + esc(p[1]) + ' — 1,234.50</b><small>' + esc(p[2]) + '</small></button>').join('') + '</div>' +
        '<p class="small muted" style="margin-top:12px">Fonts are the ones already installed on this device, so nothing is downloaded. If a font is missing, the next one in its family is used. Chart colours stay the same in every theme.</p></div>';
    };
    app.modal({ title: 'Appearance', body: '<div id="apBody">' + body() + '</div>', actions: [{ label: 'Done', kind: 'primary', fn: () => app.render(true) }] });
    document.getElementById('apBody').onclick = (ev) => {
      const b = ev.target.closest('[data-ap]'); if (!b) return;
      const kv = b.getAttribute('data-ap').split(':');
      if (kv[0] === 'theme') app.theme(kv[1]); else app.appearance({ [kv[0]]: kv[1] });
      document.getElementById('apBody').innerHTML = body();
    };
  };
  app.actions.navToggle = () => document.getElementById('menuBtn').click();
  app.actions.resetZero = () => app.modal({
    title: 'Reset all numbers to 0?',
    body: '<p class="muted">Every numeric input becomes 0 so you can start from a blank slate. Country, region and time horizons are kept, and saved scenarios are not touched.</p>',
    actions: [{ label: 'Cancel' }, { label: 'Reset all to 0', kind: 'danger', fn: () => { app.patch(m.zeroState(app.s)); app.toast('All numeric inputs reset to 0'); } }]
  });

  const ICONS = {
    dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z', profile: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0', rentbuy: 'M12 3v18M5 7h14M5 7l-3 7a3 3 0 006 0zM19 7l-3 7a3 3 0 006 0zM8 21h8',
    mortgage: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6', costs: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4', optimise: 'M4 20l6-6 4 4 6-10M14 8h6v6',
    invest: 'M3 20h18M6 16v-5M11 16V7M16 16v-8M21 16V4', rental: 'M3 21h18M5 21V5l7-3 7 3v16M9 9h2M13 9h2M9 13h2M13 13h2M10 21v-4h4v4', wealth: 'M12 2v20M17 6.5C17 4.6 14.8 4 12 4S7 5 7 7.5 9.5 11 12 11.5s5 1.5 5 4-2.2 3.5-5 3.5-5-.9-5-2.5',
    equity: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2', scenarios: 'M4 4v16h16M8 14l3-3 3 2 5-6', market: 'M3 12h4l3-8 4 16 3-8h4', assistant: 'M4 5h16v11H9l-5 4z', budget: 'M12 3a9 9 0 109 9h-9zM14 2v8h8a8 8 0 00-8-8z', expenses: 'M3 7h18v12H3zM3 11h18M7 15h4M16 3v4M8 3v4', expenseref: 'M4 4h16v16H4zM4 9h16M4 14h16M10 4v16', settings: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2'
  };
  function buildNav() {
    const groups = [];
    app.pages.forEach((p) => { let g = groups.find((x) => x.name === p.group); if (!g) groups.push((g = { name: p.group, items: [] })); g.items.push(p); });
    document.getElementById('nav').innerHTML = groups.map((g) => '<div class="nav-group">' + esc(g.name) + '</div>' + g.items.map((p) => '<button class="nav-item" data-nav="' + p.id + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + (ICONS[p.id] || ICONS.dashboard) + '"/></svg>' + esc(p.nav || p.title) + '</button>').join('')).join('');
  }

  app.start = function () {
    app.load(); app.appearance(); buildNav(); wire(); app.syncTop();
    document.getElementById('topPreset').innerHTML = '<option value="">Load sample…</option>' + Object.keys(m.PRESETS).map((k) => '<option value="' + k + '">' + esc(m.PRESETS[k].name) + '</option>').join('');
    const meta = R.get().meta;
    document.getElementById('sideFoot').innerHTML = 'Runs entirely in your browser.<br>Rules ' + esc(meta.rulesVersion) + ' · updated ' + esc(meta.lastUpdated) + '<br>Estimates for planning — not advice.';
    const hp = root.location.hash.slice(1).split('/'), want = hp[0];   // deep link: #page or #page/tab
    app.page = app.pages.some((p) => p.id === want) ? want : 'dashboard';
    if (hp[1] && /^[a-z]+$/.test(hp[1])) app.tabs[app.page] = hp[1];
    app.render(true); app.paintSaveState();
    if (WL.selftest && /[?&]selftest=1/.test(root.location.search)) WL.selftest();
    if (WL.report && /[?&]report=1/.test(root.location.search)) { try { WL.report.build(); document.body.classList.add('printing'); } catch (e) { app.errors = (app.errors || []).concat(['report: ' + e]); } }   // index.html?report=1 opens straight in report view
  };

  app.PALETTES = PALETTES; app.FONTS = FONTS; app.sorter = sorter;
  WL.app = app; WL.ui = ui; WL.storage = storage;
})(typeof globalThis !== 'undefined' ? globalThis : this);
