/* WealthLens UI — Budget: "Yearly Expenses" (slider planner) and "Expense Scenarios" (reference sheet + Google Sheet link).
 *
 * The plan lives in its own storage key and never changes the WealthLens inputs unless the user presses
 * "Apply to WealthLens plan" and confirms. Inputs here use data-x (not data-k), so "Reset to 0" leaves them alone.
 */
(function (root) {
  'use strict';
  const WL = root.WL, app = WL.app, ui = WL.ui, F = WL.fmt, m = WL.model, R = WL.rules, C = WL.charts, E = WL.expenses, esc = F.esc;
  const { num, pos, div } = WL.core;
  const KEY = 'wealthlens_v3_expenses', UNDO = KEY + '_undo', TAB = 'Expense_Scenarios';
  const el = (id) => document.getElementById(id);
  const box = (id, cls) => '<div id="' + id + '"' + (cls ? ' class="' + cls + '"' : '') + '></div>';
  const hash = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(16); };

  // ---- storage ---------------------------------------------------------------------------------------------
  const X = { plan: null, meta: { lastSyncAt: '', lastSig: '' }, status: '', tone: '', filter: '', period: 'mo', _t: 0 };
  function load() {
    let raw = null; const txt = WL.storage.get(KEY);
    if (txt) { try { raw = JSON.parse(txt); } catch (e) { WL.storage.set(KEY + '_unreadable', txt); X.status = 'The saved expense plan could not be read; the built-in example is shown and a copy of the unreadable data was kept.'; X.tone = 'bad'; } }
    X.plan = raw && raw.plan ? E.sanitizePlan(raw.plan) : E.defaultPlan();
    if (raw && raw.meta && typeof raw.meta === 'object') X.meta = { lastSyncAt: String(raw.meta.lastSyncAt || ''), lastSig: String(raw.meta.lastSig || '') };
  }
  function saveNow() { clearTimeout(X._t); X._t = 0; X.plan.updatedAt = new Date().toISOString(); WL.storage.set(KEY, JSON.stringify({ plan: X.plan, meta: X.meta })); }
  function saveSoon() { clearTimeout(X._t); X._t = setTimeout(saveNow, 300); }
  function keepUndo(why) { WL.storage.set(UNDO, JSON.stringify({ at: new Date().toISOString(), why, plan: X.plan })); }
  function replacePlan(next, why) { keepUndo(why); X.plan = E.sanitizePlan(next); X.plan.sample = false; saveNow(); app.render(true); }
  const P = () => { if (!X.plan) load(); return X.plan; };
  const cur = () => { const p = P(); return p.scenarios.find((s) => s.id === p.selected) || p.scenarios[0]; };
  const sig = (p) => hash(JSON.stringify({ sc: p.scenarios.map((s) => Object.assign({}, s, { id: '' })), st: ['planYear', 'fxCadToAud', 'inflCA', 'inflAU', 'targetSavingsPct'].map((k) => p.settings[k]), n: E.LINES.map((l) => E.noteOf(p, l.k)) }));
  WL.expensePlan = { get: P, key: KEY, reload: () => { X.plan = null; X.meta = { lastSyncAt: '', lastSig: '' }; P(); }, set: (p) => { X.plan = E.sanitizePlan(p); },
    /** Add a scenario (used by My Budget → "Save to planner"). Returns false when the plan is full. */
    add: (sc) => { const p = P(); if (p.scenarios.length >= 8) return false; keepUndo('add scenario'); const n = E.sanitizeScenario(sc, p.scenarios.length); while (p.scenarios.some((s) => s.id === n.id)) n.id += 'x'; p.scenarios.push(n); p.selected = n.id; saveNow(); return true; } };

  // ---- formatting -------------------------------------------------------------------------------------------
  const mon = (v, c, d) => F.money(v, c, d), cmp = (v, c) => F.compact(v, c);
  const curName = (c) => (c === 'AU' ? 'AUD' : 'CAD');
  const showCountry = (sc) => { const s = P().settings.showCur; return s === 'CAD' ? 'CA' : s === 'AUD' ? 'AU' : sc.country; };
  const conv = (v, sc) => E.convert(v, sc.country, P().settings.showCur, P().settings.fxCadToAud);
  const GROUPS = [['Housing', ['Housing'], 's1'], ['Home running', ['Utilities', 'Household'], 's2'], ['Food', ['Food'], 's3'], ['Children and health', ['Children', 'Health'], 's4'], ['Transport', ['Transport'], 's5'], ['Travel', ['Travel'], 's6'], ['Giving and lifestyle', ['Giving', 'Lifestyle'], 's7']];
  const groupSum = (r, g) => r.sections.filter((s) => g[1].indexOf(s.name) >= 0).reduce((t, s) => t + s.monthly, 0);
  const VERDICT = { comfortable: ['Comfortable', 'good'], tight: ['Below target', 'warn'], short: ['Overspends', 'bad'], notallowed: ['Not permitted', 'bad'], noincome: ['Enter take-home pay', ''] };

  // ---- inputs (data-x="kind:key"; kinds: i = item, p = scenario parameter, s = setting) ----------------------
  function fld(kind, key, label, value, o) {
    o = o || {}; const id = kind + ':' + key, step = o.step || 1;
    let h = '<label class="fld' + (o.wide ? ' wide' : '') + '"><span class="fld-l">' + esc(label) + (o.tip ? ' <i class="tip" tabindex="0" data-tip="' + esc(o.tip) + '">?</i>' : '') + '</span><span class="fld-c">' + (o.pre ? '<span class="u">' + esc(o.pre) + '</span>' : '') +
      '<input type="number" inputmode="decimal" data-x="' + id + '" value="' + esc(value) + '" step="' + step + '" min="' + (o.min || 0) + '"' + (o.max !== undefined ? ' max="' + o.max + '"' : '') + '>' + (o.post ? '<span class="u">' + esc(o.post) + '</span>' : '') + '</span>';
    if (o.slider) h += '<input type="range" tabindex="-1" aria-label="' + esc(label) + ' slider" data-x="' + id + '" min="' + o.slider[0] + '" max="' + Math.max(o.slider[1], Math.ceil(num(value) * 1.25 / step) * step) + '" step="' + step + '" value="' + esc(value) + '">';
    return h + '</label>';
  }
  function sel(kind, key, label, value, opts, wide) { return '<label class="fld' + (wide ? ' wide' : '') + '"><span class="fld-l">' + esc(label) + '</span><select data-x="' + kind + ':' + key + '">' + opts.map((o) => '<option value="' + esc(o[0]) + '"' + (String(value) === String(o[0]) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select></label>'; }
  function setValue(id, raw) {
    const p = P(), sc = cur(), kind = id.slice(0, 1), key = id.slice(2);
    if (kind === 'i' && key in sc.items) sc.items[key] = raw;
    else if (kind === 'p') { sc[key] = key === 'firstHome' ? raw === 'yes' : raw; if (key === 'country') sc.region = raw === 'AU' ? 'VIC' : 'AB'; }
    else if (kind === 's') p.settings[key] = raw;
    else if (kind === 'h' && p.history) p.history.currency = raw === 'AU' ? 'AU' : 'CA';
    else return;
    const clean = E.sanitizePlan(p); clean.sample = false; X.plan = clean; saveSoon();
  }
  document.addEventListener('input', (ev) => {
    const t = ev.target, id = t && t.getAttribute && t.getAttribute('data-x'); if (!id) return;
    if (t.tagName === 'SELECT') { setValue(id, t.value); app.render(true); return; }
    setValue(id, num(t.value, 0));
    document.querySelectorAll('[data-x="' + id + '"]').forEach((o) => { if (o !== t) o.value = t.value; });
    app.renderSoon();
  });
  document.addEventListener('input', (ev) => {
    if (!ev.target || ev.target.id !== 'xpFind') return;
    const q = ev.target.value.trim().toLowerCase();
    document.querySelectorAll('#xrTable tbody tr').forEach((tr) => { tr.style.display = !q || tr.textContent.toLowerCase().indexOf(q) >= 0 ? '' : 'none'; });
  });

  // ---- scenario bar ------------------------------------------------------------------------------------------
  function scenarioBar() {
    const p = P();
    return '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px"><div class="seg" role="group" aria-label="Scenario">' + p.scenarios.map((s) => '<button class="' + (s.id === cur().id ? 'on' : '') + '" data-act="xpSel" data-id="' + esc(s.id) + '">' + esc(s.name) + '</button>').join('') +
      '</div><button class="btn sm ghost" data-act="xpRename">Rename</button><button class="btn sm ghost" data-act="xpDup">Duplicate</button><button class="btn sm ghost" data-act="xpDelete">Delete</button></div>';
  }
  const sampleNote = () => { const p = P(); return p.history ? '' : ui.note('<b>Illustrative figures.</b> These amounts belong to an example household. Import your own spending history (CSV) or plan file — it stays in this browser and in your own Google Sheet, never in the app\'s code. <button class="btn sm" data-act="xpImport">Import…</button>', 'warn'); };
  const fileInput = '<input type="file" id="xpFile" accept=".csv,.json,text/csv,application/json" hidden>';

  // ================================================================== Page 1: Yearly Expenses
  app.register({
    id: 'expenses', group: 'Budget', title: 'Expense Planner', nav: 'Expense Planner',
    layout(x) {
      const p = P(), sc = cur(), tab = x.tab('plan'), sym = F.symbol(sc.country), buy = sc.tenure === 'buy';
      let h = ui.head('Yearly expenses', 'What a year of family life would cost in ' + sc.year + ' in each place you are considering, built from your own spending and adjustable line by line.', '<button class="btn" data-act="xpImport">Import spending or plan…</button><button class="btn" data-nav="expenseref">Scenario sheet</button>' + fileInput) +
        scenarioBar() + ui.tabs('expenses', [['plan', 'Budget'], ['house', 'How much house?'], ['compare', 'Compare places'], ['history', 'My spending history']], tab);
      const regionOpts = R.regionList(sc.country).map((r) => [r.code, r.name]);
      const basics = '<div class="fgrid">' + sel('p', 'country', 'Country', sc.country, [['CA', 'Canada (CAD)'], ['AU', 'Australia (AUD)']]) + sel('p', 'region', sc.country === 'AU' ? 'State' : 'Province', sc.region, regionOpts) + sel('p', 'tenure', 'Housing', sc.tenure, [['rent', 'Rent'], ['buy', 'Buy with a mortgage']]) + fld('p', 'year', 'Plan year', sc.year, { min: 2020, max: 2100 }) +
        fld('p', 'takeHomeMo', 'Household take-home pay / month', sc.takeHomeMo, { wide: true, pre: sym, step: 50, slider: [0, 25000], tip: 'After tax, for everyone who will be earning in that year. Australian pay excludes employer super.' }) + '</div>';
      const loan = '<div class="fgrid">' + fld('p', 'homePrice', 'Home price', sc.homePrice, { wide: true, pre: sym, step: 5000, slider: [200000, 2000000] }) + fld('p', 'deposit', 'Deposit (down payment)', sc.deposit, { wide: true, pre: sym, step: 5000, slider: [0, 1500000] }) +
        fld('p', 'ratePct', 'Mortgage rate', sc.ratePct, { post: '%', step: 0.05, max: 25 }) + fld('p', 'amortYears', 'Loan length', sc.amortYears, { post: 'yrs', min: 1, max: 40 }) +
        fld('p', 'propTaxPct', sc.country === 'AU' ? 'Council rates, % of value' : 'Property tax, % of value', sc.propTaxPct, { post: '%', step: 0.01, max: 5 }) + fld('p', 'maintPct', 'Maintenance, % of value', sc.maintPct, { post: '%', step: 0.05, max: 10 }) +
        fld('p', 'grossAnnual', 'Household gross income / year', sc.grossAnnual, { pre: sym, step: 1000, tip: 'Only used for the lender test.' }) + sel('p', 'firstHome', 'First-home buyer?', sc.firstHome ? 'yes' : 'no', [['yes', 'Yes'], ['no', 'No']]) + fld('p', 'closingOther', 'Legal and other closing costs', sc.closingOther, { wide: true, pre: sym, step: 100 }) + '</div>';
      if (tab === 'plan') {
        const secs = E.SECTIONS.map((name) => {
          const ls = E.LINES.filter((l) => l.sec === name && (!l.only || l.only === sc.tenure));
          return '<details class="more"' + (name === 'Housing' || name === 'Food' ? ' open' : '') + '><summary>' + esc(name) + ' <span class="muted" id="xs_' + name + '"></span></summary><div class="fgrid" style="margin-top:8px">' + ls.map((l) => fld('i', l.k, E.lineLabel(l, sc.country), sc.items[l.k], { wide: true, pre: sym, step: 5, slider: [0, l.max], tip: E.noteOf(p, l.k) })).join('') + '</div></details>';
        }).join('');
        h += '<div class="split"><div class="card sticky"><div class="card-h"><h2 class="card-t">' + esc(sc.name) + '</h2><button class="btn sm" data-act="xpDerive" title="Refill the history-based lines from your spending history">Rebuild from history</button></div>' + basics + (buy ? '<div class="fsec" style="margin-top:14px">Home and loan</div>' + loan : '') + '<div class="fsec" style="margin-top:14px">Monthly amounts in ' + esc(sc.year + ' ' + curName(sc.country)) + '</div>' + secs + '</div><div class="stack" id="xpOut"></div></div>';
      } else if (tab === 'house') {
        h += '<div class="split"><div class="card sticky"><div class="card-h"><h2 class="card-t">' + esc(sc.name) + '</h2></div>' + basics + '<div class="fsec" style="margin-top:14px">Home and loan</div>' + loan + '<div class="fsec" style="margin-top:14px">Your comfort line</div><div class="fgrid">' + fld('s', 'targetSavingsPct', 'Savings-rate target', p.settings.targetSavingsPct, { wide: true, post: '%', max: 90, slider: [0, 60], tip: 'The share of take-home pay you want left after every expense. A price is "comfortable" when it still leaves this much.' }) + '</div></div><div class="stack" id="xpOut"></div></div>';
      } else if (tab === 'compare') {
        h += '<div class="card"><div class="card-h"><h2 class="card-t">Comparison settings</h2><button class="btn sm" data-act="xpFx">Get today\'s exchange rate</button></div><div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-end"><div><div class="fld-l" style="margin-bottom:4px">Show amounts in</div><div class="seg" role="group">' + [['CAD', 'CAD'], ['AUD', 'AUD'], ['local', 'Each in its own currency']].map((c) => '<button class="' + (p.settings.showCur === c[0] ? 'on' : '') + '" data-act="xpCur" data-cur="' + c[0] + '">' + c[1] + '</button>').join('') + '</div></div><div class="fgrid four" style="flex:1;min-width:280px">' +
          fld('s', 'fxCadToAud', '1 CAD in AUD', p.settings.fxCadToAud, { step: 0.001, min: 0.2, max: 5 }) + fld('s', 'inflCA', 'Inflation, Canada', p.settings.inflCA, { post: '%', step: 0.1 }) + fld('s', 'inflAU', 'Inflation, Australia', p.settings.inflAU, { post: '%', step: 0.1 }) + fld('s', 'planYear', 'Default plan year', p.settings.planYear, { min: 2020, max: 2100 }) + '</div></div><p class="small muted" style="margin-top:8px" id="xpFxNote"></p></div><div class="stack" id="xpOut" style="margin-top:14px"></div>';
      } else h += '<div class="stack" id="xpOut"></div>';
      return h;
    },
    update(x) {
      const p = P(), sc = cur(), tab = x.tab('plan'), c = sc.country, r = E.compute(sc), $ = (v, d) => mon(v, c, d), $c = (v) => cmp(v, c);
      let h = sampleNote();
      if (X.status && X.tone === 'bad') h += ui.note(esc(X.status), 'bad');
      if (tab === 'plan') {
        E.SECTIONS.forEach((name, i) => { const s = el('xs_' + name); if (s) s.textContent = '· ' + $(r.sections[i].monthly) + ' / mo'; });
        if (!r.eligible) h += ui.note('<b>Not permitted:</b> ' + esc(r.reason) + '.', 'bad');
        h += '<div class="grid g4">' + ui.kpi('Expenses a year', $(r.totalYr), $(r.totalMo) + ' a month', { accent: true }) + ui.kpi('Left over a month', $(r.surplusMo), r.takeHomeMo > 0 ? $(r.surplusYr) + ' a year' : 'Enter take-home pay', { tone: r.surplusMo < 0 ? 'bad' : 'good' }) +
          ui.kpi('Savings rate', r.takeHomeMo > 0 ? F.pct(r.savingsRatePct, 0) : '—', 'Target ' + F.pct(p.settings.targetSavingsPct, 0) + ' of take-home pay', { meter: r.savingsRatePct, tone: r.takeHomeMo > 0 && r.savingsRatePct < 0 ? 'bad' : '' }) + ui.kpi('Housing share', r.takeHomeMo > 0 ? F.pct(r.housingPct, 0) : '—', $(r.housingMo) + ' a month of take-home pay') + '</div>';
        if (r.buy) h += '<div class="grid g4">' + ui.kpi('Mortgage payment', $(r.payment) + ' / mo', 'Year 1: ' + $c(r.interestY1 / 12) + ' interest + ' + $c(r.principalY1 / 12) + ' principal') + ui.kpi('Loan', $(r.loan), F.pct(div(r.loan, r.price) * 100, 0) + ' of the price' + (r.purchase && r.purchase.insurance.premium > 0 ? ', incl. insurance ' + $c(r.purchase.insurance.premium) : '')) +
          ui.kpi('Cash needed to buy', $(r.cashToBuy), 'Deposit ' + $c(r.deposit) + ' + costs ' + $c(r.closing)) + ui.kpi('If rates were ' + F.pct(r.stressRate, 2), $(r.stressSurplusMo) + ' left / mo', 'Payment would be ' + $(r.stressPayment), { tone: r.stressSurplusMo < 0 ? 'bad' : '' }) + '</div>';
        h += '<div class="grid g2">' + ui.card('Where the money goes', box('xpSeg'), { sub: 'Share of monthly expenses' }) + ui.card('Take-home pay vs expenses', box('xpBars'), { sub: 'Per month' }) + '</div>';
        h += ui.card('By category', ui.table([{ h: 'Category' }, { h: 'Per month', n: 1 }, { h: 'Per year', n: 1 }, { h: 'Share', n: 1 }], r.sections.filter((s) => s.monthly > 0).map((s) => [s.name, $(s.monthly), $(s.monthly * 12), F.pct(div(s.monthly, r.totalMo) * 100, 0)]).concat([{ cls: 'total', cells: ['Total', $(r.totalMo), $(r.totalYr), r.totalMo > 0 ? '100%' : '—'] }])), { tools: '<span style="display:inline-flex;gap:6px"><button class="btn sm" data-act="xpApply">Apply to WealthLens plan…</button><button class="btn sm" data-act="xpExportCsv">CSV</button></span>' });
        let notes = '';
        if (r.buy) notes += '<li>Of the ' + esc($(r.payment)) + ' mortgage payment, about ' + esc($(r.principalY1 / 12)) + ' a month repays the loan and becomes home equity. Money actually consumed is ' + esc($(r.spentMo)) + ' a month.</li><li>Property tax and maintenance scale with the home price, so they move when you change it.</li>';
        notes += '<li>' + (c === 'AU' ? 'Australian take-home pay excludes employer superannuation, which is paid on top of salary. Canadian pay is after CPP/EI, and any RRSP saving comes out of it — so "left over" is not like-for-like between the two countries.' : 'Canadian take-home pay is after CPP and EI; retirement saving (RRSP/TFSA) has to come out of what is left over. In Australia employer super is paid on top of salary.') + '</li><li>History-based lines are your past spending raised by inflation to ' + sc.year + (c === (E.baselineOf(p).currency || 'CA') ? '' : ' and converted at the exchange rate — that is a currency conversion, not a local price survey') + '. Structural lines (insurance, energy, health cover, childcare) are starting estimates: replace them with real quotes.</li>';
        h += ui.more('How to read this', '<ul class="list-plain">' + notes + '</ul>', true);
        app.fill('xpOut', h);
        C.segbar(el('xpSeg'), { items: GROUPS.map((g) => ({ label: g[0], value: groupSum(r, g), color: g[2] })).filter((i) => i.value > 0), fmt: $ });
        C.hbars(el('xpBars'), { items: [{ label: 'Take-home pay', value: r.takeHomeMo, color: 's1' }, { label: 'Expenses', value: r.totalMo, color: 's2' }, { label: 'Left over', value: r.surplusMo, color: 's3' }], fmt: $ });
      } else if (tab === 'house') {
        const target = p.settings.targetSavingsPct, dep = pos(sc.deposit);
        const base = [400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1500].map((k) => k * 1000).filter((v) => v > dep * 0.999);
        const prices = Array.from(new Set(base.concat(sc.homePrice > 0 ? [Math.round(sc.homePrice)] : []))).sort((a, b) => a - b).slice(0, 12);
        const rows = E.ladder(sc, prices, target), top = E.maxPrice(sc, target), even = E.maxPrice(sc, 0);
        if (sc.tenure === 'rent') h += ui.note('This scenario rents. The table shows what buying would look like with the same family spending; switch "Housing" to "Buy" to use a price in the budget.');
        h += '<div class="grid g3">' + ui.kpi('Highest price that keeps ' + F.pct(target, 0) + ' savings', top === null ? 'None' : $(top), top === null ? (r.takeHomeMo > 0 ? 'Even the smallest loan misses the target' : 'Enter take-home pay') : 'With a ' + $c(dep) + ' deposit, loan ' + $c(Math.max(0, top - dep)), { accent: true }) +
          ui.kpi('Highest price before you overspend', even === null ? 'None' : $(even), 'Nothing left over at this price — a ceiling, not a goal', { tone: 'warn' }) + ui.kpi('Deposit', $(dep), F.pct(div(dep, sc.homePrice) * 100, 0) + ' of the ' + $c(sc.homePrice) + ' price in the budget') + '</div>';
        h += ui.card('Same deposit, different prices', ui.table([{ h: 'Price' }, { h: 'Verdict' }, { h: 'Payment / mo', n: 1 }, { h: 'All expenses / yr', n: 1 }, { h: 'Left over / mo', n: 1 }, { h: 'Savings rate', n: 1 }, { h: '' }],
          rows.map((q) => ({ cls: Math.round(q.price) === Math.round(sc.homePrice) ? 'hl' : '', cells: [{ html: '<b>' + esc($(q.price)) + '</b><span class="sub">loan ' + esc($c(q.loan)) + ' · cash to buy ' + esc($c(q.cashToBuy)) + '</span>' },
            { html: '<span class="badge ' + VERDICT[q.verdict][1] + '">' + esc(VERDICT[q.verdict][0]) + '</span><span class="sub">' + esc(q.eligible ? (q.lenderPass === null ? 'Lender test: enter gross income' : 'Lender test: ' + (q.lenderPass ? 'within limits' : 'outside limits')) : q.reason) + '</span>' },
            $(q.payment), $(q.totalYr), { html: esc($(q.surplusMo)) + '<span class="sub">at ' + esc(F.pct(r.stressRate, 1)) + ': ' + esc($(q.stressSurplusMo)) + '</span>' }, r.takeHomeMo > 0 ? F.pct(q.savingsRatePct, 0) : '—', { html: '<button class="btn sm" data-act="xpUsePrice" data-price="' + q.price + '">Use</button>' }] }))) + box('xpLadder'),
          { sub: 'Deposit ' + $(dep) + ' · ' + F.pct(sc.ratePct, 2) + ' over ' + sc.amortYears + ' years · everything else as in the budget' });
        // can the deposit be reached? uses the WealthLens profile, read-only
        let depNote;
        if (app.doc.sample) depNote = 'Enter your own figures in <a href="#profile" data-nav="profile">My Profile</a> to see whether this deposit is reachable by ' + sc.year + '.';
        else {
          const fin = app.calc('finances'), yrs = Math.max(0, sc.year - new Date().getFullYear()), g = (num(app.s.stockReturnPct) - pos(app.s.investFeePct)) / 100, f = Math.pow(1 + g, yrs);
          const proj = fin.balance.investable * f + fin.surplusAnnual * (Math.abs(g) < 1e-9 ? yrs : (f - 1) / g), wc = app.s.country, inSc = E.convert(proj, wc, c === 'CA' ? 'CAD' : 'AUD', p.settings.fxCadToAud);
          depNote = 'Your WealthLens profile has ' + esc(mon(fin.balance.investable, wc)) + ' in cash and investments today and saves ' + esc(mon(fin.surplusAnnual, wc)) + ' a year. Growing at ' + esc(F.pct(g * 100, 1)) + ' for ' + yrs + ' years that is about <b>' + esc($(inSc)) + '</b> by ' + sc.year + ' — ' + (inSc >= r.cashToBuy && r.cashToBuy > 0 ? 'enough for' : inSc >= dep ? 'enough for the deposit but compare with' : 'short of') + ' the ' + esc($(sc.tenure === 'buy' ? r.cashToBuy : dep)) + ' needed' + (sc.tenure === 'buy' ? ' (deposit plus buying costs)' : '') + '. This uses every investable dollar, including registered accounts and super, which may not be available for a deposit.';
        }
        h += ui.note('<b>Can you reach the deposit?</b> ' + depNote);
        h += ui.more('How the verdict works', '<ul class="list-plain"><li><b>Comfortable</b>: after every expense you still keep at least your savings-rate target. <b>Below target</b>: you still have money left, but less than the target. <b>Overspends</b>: expenses exceed take-home pay.</li><li>The small figure under "Left over" repeats the sum at the lender stress rate (' + esc(F.pct(r.stressRate, 2)) + '), to show how much room there is if rates rise.</li><li>The lender test uses published ratios and your gross income; it is not an approval. Transfer tax and mortgage insurance come from the app\'s rule tables — check their status under Settings → Tax rules.</li><li>A bigger home also costs more to run: property tax and maintenance rise with the price here, insurance and energy do not unless you change them.</li></ul>');
        app.fill('xpOut', h);
        C.columns(el('xpLadder'), { labels: rows.map((q) => $c(q.price)), series: [{ name: 'Left over per month', color: 's1', values: rows.map((q) => q.surplusMo) }], fmt: $, axisFmt: $c, height: 220, xTitle: 'Price' });
      } else if (tab === 'compare') {
        const res = p.scenarios.map((s) => ({ s, r: E.compute(s), cc: showCountry(s) })), V = (q, v, compact) => (compact ? cmp : mon)(conv(v, q.s), q.cc);
        const mixed = p.settings.showCur === 'local' && new Set(p.scenarios.map((s) => s.country)).size > 1;
        const note = el('xpFxNote'); if (note) note.textContent = '1 CAD = ' + num(p.settings.fxCadToAud).toFixed(4) + ' AUD' + (p.settings.fxDate ? ' (' + p.settings.fxSource + ', ' + p.settings.fxDate + ')' : ' (your input)') + '. The exchange rate converts money; it does not say what things cost locally.';
        const row = (label, f) => [label].concat(res.map(f));
        const ranked = res.filter((q) => q.r.takeHomeMo > 0).slice().sort((a, b) => b.r.savingsRatePct - a.r.savingsRatePct);
        if (ranked.length > 1) h += '<div class="verdict"><div><div class="verdict-k">Keeps the largest share of take-home pay</div><div class="verdict-v">' + esc(ranked[0].s.name) + '</div><div class="verdict-s">Savings rate ' + esc(F.pct(ranked[0].r.savingsRatePct, 0)) + ', ' + esc(V(ranked[0], ranked[0].r.surplusMo)) + ' left a month. Lowest: ' + esc(ranked[ranked.length - 1].s.name) + ' at ' + esc(F.pct(ranked[ranked.length - 1].r.savingsRatePct, 0)) + '.</div></div></div>';
        h += ui.card('Side by side, per month', ui.table([{ h: '' }].concat(res.map((q) => ({ h: q.s.name + ' (' + q.s.year + ')', n: 1 }))), GROUPS.map((g) => row(g[0], (q) => V(q, groupSum(q.r, g)))).concat([
          { cls: 'total', cells: row('Total a month', (q) => V(q, q.r.totalMo)) }, { cls: 'total', cells: row('Total a year', (q) => V(q, q.r.totalYr)) }, row('Take-home pay a month', (q) => V(q, q.r.takeHomeMo)), { cls: 'hl', cells: row('Left over a month', (q) => V(q, q.r.surplusMo)) },
          row('Savings rate', (q) => (q.r.takeHomeMo > 0 ? F.pct(q.r.savingsRatePct, 0) : '—')), row('Housing share of take-home', (q) => (q.r.takeHomeMo > 0 ? F.pct(q.r.housingPct, 0) : '—')), row('Mortgage payment', (q) => (q.r.buy ? V(q, q.r.payment) : '—')), row('…of which builds equity (year 1)', (q) => (q.r.buy ? V(q, q.r.principalY1 / 12) : '—')), row('Cash needed to buy', (q) => (q.r.buy ? V(q, q.r.cashToBuy) : '—'))])),
          { sub: mixed ? 'Each scenario in its own currency' : 'All amounts in ' + (p.settings.showCur === 'local' ? curName(res[0].s.country) : p.settings.showCur), tools: '<button class="btn sm" data-act="xpExportCsv">CSV</button>' });
        h += mixed ? ui.note('The chart is hidden because the scenarios are in different currencies. Choose CAD or AUD above to compare them on one scale.') : ui.card('Monthly expenses by category', box('xpCmp'));
        h += ui.note('<b>Renting vs buying here is a cash-flow view.</b> A buyer\'s payment includes principal that is saved as equity, and a renter keeps the deposit invested — neither shows up as an "expense". For which choice builds more wealth, use <a href="#rentbuy" data-nav="rentbuy">Rent vs Buy vs Cash</a> ("Apply to WealthLens plan" on the Budget tab carries a scenario over).');
        app.fill('xpOut', h);
        if (!mixed) C.columns(el('xpCmp'), { labels: res.map((q) => q.s.name), stacked: true, series: GROUPS.map((g) => ({ name: g[0], color: g[2], values: res.map((q) => conv(groupSum(q.r, g), q.s)) })), fmt: (v) => mon(v, res[0].cc), axisFmt: (v) => cmp(v, res[0].cc), height: 300 });
      } else {
        const hist = p.history, b = E.baselineOf(p);
        if (!hist) { app.fill('xpOut', h + ui.card('No spending history yet', '<p class="muted">Import a CSV with the columns <b>Year, Category, Jan … Dec, Total</b> (one row per category per year). The planner projects each budget line from it. Until then the scenarios use an example household.</p><p style="margin-top:12px"><button class="btn primary" data-act="xpImport">Import spending history (CSV)…</button></p>')); return; }
        const hc = hist.currency === 'AU' ? 'AU' : 'CA', cats = E.CANON.filter((k) => hist.years.some((y) => y.cats[k[0]] > 0));
        h += '<div class="grid g4">' + hist.years.slice(-3).map((y) => ui.kpi(String(y.year), mon(y.total, hc), mon(y.total / 12, hc) + ' a month')).join('') + ui.kpi('Baseline used', mon(Object.keys(b.cats).reduce((t, k) => t + b.cats[k], 0), hc), b.basis === 'latest' ? 'Most recent year (' + b.year + ')' : 'Average of ' + b.count + ' years', { accent: true }) + '</div>';
        h += ui.card('Spending by category', ui.table([{ h: 'Category' }].concat(hist.years.map((y) => ({ h: String(y.year), n: 1 }))).concat([{ h: 'Baseline / yr', n: 1 }, { h: 'Baseline / mo', n: 1 }, { h: 'Feeds these budget lines' }]),
          cats.map((k) => [k[2]].concat(hist.years.map((y) => mon(y.cats[k[0]] || 0, hc))).concat([mon(b.cats[k[0]] || 0, hc), mon((b.cats[k[0]] || 0) / 12, hc), E.LINES.filter((l) => l.from && l.from[0] === k[0]).map((l) => E.lineLabel(l, hc) + (l.from[1] < 1 ? ' (' + Math.round(l.from[1] * 100) + '%)' : '')).join(', ') || (k[0] === 'housing' ? 'Not projected — rent and home costs are set per scenario' : '—')]))
            .concat([{ cls: 'total', cells: ['Total'].concat(hist.years.map((y) => mon(y.total, hc))).concat([mon(Object.keys(b.cats).reduce((t, k) => t + b.cats[k], 0), hc), '', '']) }])),
          { sub: (hist.file ? hist.file + ' · ' : '') + 'imported ' + (hist.importedAt ? hist.importedAt.slice(0, 10) : ''), tools: '<button class="btn sm" data-act="xpImport">Replace…</button>' });
        h += ui.card('How the history is used', '<div class="fgrid">' + sel('s', 'basis', 'Baseline', p.settings.basis, [['average', 'Average of all imported years'], ['latest', 'Most recent year only']]) + sel('h', 'currency', 'History is in', hc, [['CA', 'Canadian dollars'], ['AU', 'Australian dollars']]) + '</div><p class="small muted" style="margin-top:10px">Each history-based line = baseline ÷ 12 × inflation to the plan year (× the exchange rate for a scenario in the other currency). One-off years distort a single-year baseline — travel is the usual culprit — so the average is the default. Changing these does not alter your scenarios until you rebuild them.</p><p style="margin-top:10px"><button class="btn" data-act="xpDeriveAll">Rebuild history-based lines in every scenario…</button></p>');
        app.fill('xpOut', h);
      }
    }
  });

  // ================================================================== Page 2: Expense Scenarios (reference + sheet)
  function refRows(res) {
    const keys = [];
    E.SECTIONS.forEach((sec) => { const seen = {}; res.forEach((q) => q.r.lines.forEach((l) => { if (l.sec === sec && !seen[l.k]) { seen[l.k] = 1; keys.push({ k: l.k, sec, label: l.label, computed: l.computed, note: l.computed ? l.note : E.noteOf(P(), l.k) }); } })); });
    keys.sort((a, b) => E.SECTIONS.indexOf(a.sec) - E.SECTIONS.indexOf(b.sec) || (b.computed ? 1 : 0) - (a.computed ? 1 : 0));
    return keys;
  }
  app.register({
    id: 'expenseref', group: 'Budget', title: 'Expense Scenarios', nav: 'Expense Scenarios',
    layout() {
      const c = app.doc.sync, connected = !!(c.url && c.token);
      return ui.head('Expense scenarios', 'Every scenario line by line, with the basis for each figure. Keep a copy in your Google Sheet, change it there, and pull it back.', '<button class="btn primary" data-act="xpPull">Pull from sheet</button><button class="btn" data-act="xpPush">Push to sheet</button>' + fileInput) +
        '<div class="stack">' + box('xrTop') + '<div class="grid g2">' +
        ui.card('Google Sheet link', box('xrSync') + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">' + (connected ? '' : '<button class="btn primary" data-nav="settings" data-nav-tab="sync">Connect your sheet</button>') + '<button class="btn" data-act="xpUndo">Undo last pull / import</button><button class="btn ghost" data-nav="settings" data-nav-tab="sync">Sync settings</button></div>', { sub: 'Uses the same script and token as WealthLens sync · tab "' + TAB + '"' }) +
        ui.card('Changing figures in the sheet', '<ol class="list-plain"><li><b>Push</b> once. The tab "' + TAB + '" appears: one row per figure, one column per scenario.</li><li>Edit the numbers there — by hand, with formulas, or by asking the Sheets assistant (for example: "raise every grocery figure by 8%").</li><li><b>Pull</b>. The app shows how many figures differ and asks before replacing anything; an undo copy is kept.</li></ol><p class="small muted" style="margin-top:8px">Keep the "Key" column as it is. Rows whose key starts with "calc." are totals written by the app; edits to them are ignored. To add a scenario, add a column before "Notes". Requires the current Code.gs — redeploy it if Pull reports an unknown action.</p>') + '</div>' +
        '<div class="card"><div class="card-h"><div><h2 class="card-t">All figures</h2><div class="card-s" id="xrSub"></div></div><span style="display:inline-flex;gap:6px;flex-wrap:wrap"><button class="btn sm" data-act="xpExportCsv">CSV</button><button class="btn sm" data-act="xpExportJson">Plan file</button><button class="btn sm" data-act="xpImport">Import…</button><button class="btn sm ghost" data-act="xpReset">Reset to example</button></span></div>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px"><span class="fld-c" style="max-width:240px"><input type="search" id="xpFind" placeholder="Search items" aria-label="Search items"></span><div class="seg" role="group">' + [['mo', 'Per month'], ['yr', 'Per year']].map((q) => '<button class="' + (X.period === q[0] ? 'on' : '') + '" data-act="xpPeriod" data-period="' + q[0] + '">' + q[1] + '</button>').join('') + '</div>' +
        '<div style="display:flex;gap:4px;flex-wrap:wrap">' + [''].concat(E.SECTIONS).map((s) => '<button class="btn sm' + (X.filter === s ? ' primary' : ' ghost') + '" data-act="xpFilter" data-sec="' + esc(s) + '">' + esc(s || 'All') + '</button>').join('') + '</div></div><div id="xrTable"></div></div>' +
        ui.card('By category', box('xrChart'), { sub: 'Monthly, converted to one currency' }) + '</div>';
    },
    update() {
      const p = P(), res = p.scenarios.map((s) => ({ s, r: E.compute(s) })), k = X.period === 'yr' ? 12 : 1, c = app.doc.sync;
      app.fill('xrTop', sampleNote() + '<div class="grid g4" style="margin-top:' + (p.history ? 0 : 14) + 'px">' + res.slice(0, 8).map((q) => ui.kpi(q.s.name, mon(q.r.totalYr, q.s.country) + ' / yr', mon(q.r.totalMo, q.s.country) + ' a month · ' + (q.r.takeHomeMo > 0 ? mon(q.r.surplusMo, q.s.country) + ' left' : 'no income entered'), { tone: q.r.takeHomeMo > 0 && q.r.surplusMo < 0 ? 'bad' : '' })).join('') + '</div>');
      const dirty = X.meta.lastSig ? X.meta.lastSig !== sig(p) : null;
      app.fill('xrSync', '<dl class="kv"><dt>Status</dt><dd>' + (X.status ? '<span class="badge ' + esc(X.tone) + '">' + esc(X.status) + '</span>' : '<span class="muted">' + (c.url && c.token ? 'Ready' : 'Not connected') + '</span>') + '</dd><dt>Last synced from this device</dt><dd>' + esc(X.meta.lastSyncAt ? new Date(X.meta.lastSyncAt).toLocaleString() : 'never') + '</dd><dt>Changes here since then</dt><dd>' + (dirty === null ? '—' : dirty ? 'Yes' : 'No') + '</dd><dt>Spending history</dt><dd>' + (p.history ? p.history.years.map((y) => y.year).join(', ') : 'Example household') + '</dd></dl>');
      const keys = refRows(res).filter((q) => !X.filter || q.sec === X.filter);
      const val = (q, key) => { const l = q.r.lines.find((z) => z.k === key); return l ? mon(l.monthly * k, q.s.country) : '—'; };
      const rows = keys.map((q) => [q.sec, { html: esc(q.label) + (q.computed ? ' <span class="badge info">calculated</span>' : '') }].concat(res.map((z) => val(z, q.k))).concat([{ html: '<span class="small muted">' + esc(q.note) + '</span>' }]));
      if (!X.filter) rows.push({ cls: 'total', cells: ['', 'Subtotal excluding mortgage'].concat(res.map((q) => mon(q.r.totalExMortgageMo * k, q.s.country))).concat(['']) }, { cls: 'total', cells: ['', 'Total including mortgage'].concat(res.map((q) => mon(q.r.totalMo * k, q.s.country))).concat(['']) },
        ['', 'Household take-home pay'].concat(res.map((q) => mon(q.r.takeHomeMo * k, q.s.country))).concat(['']), { cls: 'hl', cells: ['', 'Left over'].concat(res.map((q) => mon(q.r.surplusMo * k, q.s.country))).concat(['']) });
      app.fill('xrTable', ui.table([{ h: 'Category' }, { h: 'Item' }].concat(res.map((q) => ({ h: q.s.name + ' · ' + curName(q.s.country), n: 1 }))).concat([{ h: 'Basis' }]), rows));
      const sub = el('xrSub'); if (sub) sub.textContent = (X.period === 'yr' ? 'Per year' : 'Per month') + ', each scenario in its own currency for its plan year';
      const cc = p.settings.showCur === 'AUD' ? 'AU' : 'CA', cv = (v, s) => E.convert(v, s.country, cc === 'AU' ? 'AUD' : 'CAD', p.settings.fxCadToAud);
      C.columns(el('xrChart'), { labels: GROUPS.map((g) => g[0]), series: res.slice(0, 8).map((q, i) => ({ name: q.s.name, color: 's' + (i + 1), values: GROUPS.map((g) => cv(groupSum(q.r, g), q.s)) })), fmt: (v) => mon(v, cc), axisFmt: (v) => cmp(v, cc), height: 280 });
      const cap = el('xrChart'); if (cap) cap.insertAdjacentHTML('beforeend', '<p class="small muted" style="margin-top:6px">In ' + curName(cc) + ' at 1 CAD = ' + num(p.settings.fxCadToAud).toFixed(4) + ' AUD.</p>');
    }
  });

  // ================================================================== actions
  const A = app.actions, confirm = (title, body, label, fn, kind) => app.modal({ title, body: '<p class="muted">' + body + '</p>', actions: [{ label: 'Cancel' }, { label, kind: kind || 'primary', fn }] });
  A.xpSel = (t) => { P().selected = t.getAttribute('data-id'); saveSoon(); app.render(true); };
  A.xpCur = (t) => { setValue('s:showCur', t.getAttribute('data-cur')); app.render(true); };
  A.xpPeriod = (t) => { X.period = t.getAttribute('data-period') === 'yr' ? 'yr' : 'mo'; app.render(true); };
  A.xpFilter = (t) => { X.filter = t.getAttribute('data-sec') || ''; app.render(true); };
  A.xpUsePrice = (t) => { const sc = cur(); sc.homePrice = num(t.getAttribute('data-price')); sc.tenure = 'buy'; setValue('p:homePrice', sc.homePrice); app.render(true); app.toast('Budget now uses a ' + cmp(sc.homePrice, sc.country) + ' home'); };
  A.xpRename = () => { const sc = cur(); app.modal({ title: 'Rename scenario', body: '<label class="fld wide"><span class="fld-l">Name</span><span class="fld-c"><input type="text" id="xpName" maxlength="60" value="' + esc(sc.name) + '"></span></label>', actions: [{ label: 'Cancel' }, { label: 'Rename', kind: 'primary', fn: (bg) => { const v = (bg.querySelector('#xpName').value || '').trim(); if (!v) return; sc.name = v; setValue('p:name', v); app.render(true); } }] }); };
  A.xpDup = () => { const p = P(); if (p.scenarios.length >= 8) { app.toast('Eight scenarios is the limit — delete one first.'); return; } const copy = JSON.parse(JSON.stringify(cur())); copy.id = 'c' + Date.now().toString(36); copy.name = (copy.name + ' (copy)').slice(0, 60); p.scenarios.push(copy); p.selected = copy.id; X.plan = E.sanitizePlan(p); X.plan.sample = false; saveNow(); app.render(true); };
  A.xpDelete = () => { const p = P(), sc = cur(); if (p.scenarios.length <= 1) { app.toast('Keep at least one scenario.'); return; } confirm('Delete "' + esc(sc.name) + '"?', 'An undo copy is kept (Expense Scenarios → Undo).', 'Delete', () => { const next = JSON.parse(JSON.stringify(p)); next.scenarios = next.scenarios.filter((s) => s.id !== sc.id); next.selected = next.scenarios[0].id; replacePlan(next, 'delete'); }, 'danger'); };
  A.xpDerive = () => { const p = P(), sc = cur(), n = E.LINES.filter((l) => l.from).length; confirm('Rebuild "' + esc(sc.name) + '" from ' + (p.history ? 'your spending history' : 'the example household') + '?', 'Replaces the ' + n + ' history-based lines (food, travel, giving, transport and so on) with the baseline projected to ' + sc.year + '. Housing, insurance, energy, childcare and health cover are not touched. An undo copy is kept.', 'Rebuild', () => { const next = JSON.parse(JSON.stringify(p)); Object.assign(next.scenarios.find((s) => s.id === sc.id).items, E.derive(sc, p)); replacePlan(next, 'rebuild'); app.toast('Scenario rebuilt from history'); }); };
  A.xpDeriveAll = () => confirm('Rebuild every scenario from your spending history?', 'Replaces the history-based lines in all ' + P().scenarios.length + ' scenarios. Lines you tuned by hand in those categories are overwritten; an undo copy is kept.', 'Rebuild all', () => { const p = P(), next = JSON.parse(JSON.stringify(p)); next.scenarios.forEach((s) => Object.assign(s.items, E.derive(s, p))); replacePlan(next, 'rebuild'); app.toast('All scenarios rebuilt'); }, 'danger');
  A.xpReset = () => confirm('Replace the expense plan with the built-in example?', 'Your scenarios and imported history on this device are replaced. An undo copy is kept; your Google Sheet is not touched.', 'Reset', () => { keepUndo('reset'); X.plan = E.defaultPlan(); saveNow(); app.render(true); }, 'danger');
  A.xpUndo = () => { const t = WL.storage.get(UNDO); if (!t) { app.toast('Nothing to undo.'); return; } confirm('Undo the last pull, import, rebuild or reset?', 'Brings back the expense plan as it was just before.', 'Undo', () => { try { const u = JSON.parse(t), now = X.plan; X.plan = E.sanitizePlan(u.plan); X.plan.sample = !!u.plan.sample; WL.storage.set(UNDO, JSON.stringify({ at: new Date().toISOString(), why: 'undo', plan: now })); saveNow(); app.render(true); app.toast('Previous plan restored'); } catch (e) { app.toast('The undo copy could not be read.'); } }); };

  function tableCsv() {
    const p = P(), res = p.scenarios.map((s) => ({ s, r: E.compute(s) })), rows = [['Category', 'Item'].concat(res.map((q) => q.s.name + ' (' + curName(q.s.country) + '/mo)')).concat(['Basis'])];
    refRows(res).forEach((q) => rows.push([q.sec, q.label].concat(res.map((z) => { const l = z.r.lines.find((y) => y.k === q.k); return l ? l.monthly : ''; })).concat([q.note])));
    [['Total / month', (r) => r.totalMo], ['Total / year', (r) => r.totalYr], ['Take-home / month', (r) => r.takeHomeMo], ['Left over / month', (r) => r.surplusMo]].forEach((d) => rows.push(['', d[0]].concat(res.map((z) => d[1](z.r))).concat([''])));
    return ui.csv(rows);
  }
  A.xpExportCsv = () => { ui.download('wealthlens_expense_scenarios.csv', tableCsv(), 'text/csv'); app.toast('Exported — it contains your figures, keep it private'); };
  A.xpExportJson = () => { ui.download('wealthlens_expense_plan_backup.json', JSON.stringify({ app: 'WealthLens', kind: 'expense-plan', exportedAt: new Date().toISOString(), plan: P() }, null, 2), 'application/json'); app.toast('Plan file downloaded — keep it private'); };

  // ---- import: spending-history CSV or a plan file -------------------------------------------------------------
  function importText(text, name) {
    const fail = (msg) => app.modal({ title: 'That file could not be imported', body: '<p>' + esc(msg) + ' Nothing was changed.</p>', actions: [{ label: 'Close', kind: 'primary' }] });
    if (/^\s*\{/.test(text)) {
      let raw; try { raw = JSON.parse(text); } catch (e) { return fail('It is not valid JSON (' + e.message + ').'); }
      const plan = raw && raw.kind === 'expense-plan' ? raw.plan : null;
      if (!plan || !Array.isArray(plan.scenarios) || !plan.scenarios.length) return fail(raw && raw.state ? 'This is a WealthLens backup — restore it under Settings & Data.' : 'It is not a WealthLens expense plan file.');
      const inc = E.sanitizePlan(plan);
      return confirm('Replace the expense plan with "' + esc(name) + '"?', inc.scenarios.length + ' scenarios: ' + esc(inc.scenarios.map((s) => s.name).join(', ')) + '. ' + (inc.history ? 'Spending history for ' + inc.history.years.map((y) => y.year).join(', ') + '. ' : '') + 'Your current plan is kept as an undo copy.', 'Replace', () => { replacePlan(inc, 'import'); app.toast('Expense plan imported'); }, 'danger');
    }
    const h = E.parseHistoryCsv(text);
    if (!h.years.length) return fail(h.errors[0] || 'No spending rows were found.');
    const apply = (rebuild) => { const p = P(), next = JSON.parse(JSON.stringify(p)); next.history = { years: h.years, currency: p.history ? p.history.currency : 'CA', file: name, importedAt: new Date().toISOString() }; if (rebuild) { const tmp = E.sanitizePlan(next); next.scenarios.forEach((s) => Object.assign(s.items, E.derive(s, tmp))); } replacePlan(next, 'import'); app.toast(rebuild ? 'History imported and scenarios rebuilt' : 'History imported'); };
    app.modal({ title: 'Import spending history', body: '<dl class="kv"><dt>File</dt><dd>' + esc(name) + '</dd>' + h.years.map((y) => '<dt>' + y.year + '</dt><dd>' + esc(F.number(y.total, 0)) + ' in ' + y.rows.length + ' categories</dd>').join('') + '</dl>' + (h.errors.length ? '<p class="small muted" style="margin-top:8px">' + esc(h.errors.join(' ')) + '</p>' : '') + '<p class="small muted" style="margin-top:10px">Rebuilding refills the history-based lines of every scenario from this data (housing, insurance, energy, childcare and health cover are left alone). The current plan is kept as an undo copy. The file is read in your browser and is not uploaded anywhere.</p>',
      actions: [{ label: 'Cancel' }, { label: 'Import only', fn: () => apply(false) }, { label: 'Import and rebuild scenarios', kind: 'primary', fn: () => apply(true) }] });
  }
  WL.expenseImport = importText;
  A.xpImport = () => { const f = el('xpFile'); if (f) f.click(); };
  document.addEventListener('change', (e) => {
    if (!e.target || e.target.id !== 'xpFile') return;
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    if (f.size > 2 * 1024 * 1024) { app.toast('That file is too large.'); return; }
    const rd = new FileReader(); rd.onload = () => importText(String(rd.result), f.name); rd.onerror = () => app.toast('The file could not be read.'); rd.readAsText(f);
  });

  // ---- carry a scenario into the WealthLens inputs (explicit, confirmed) ---------------------------------------
  A.xpApply = () => {
    const sc = cur(), patch = E.toBudgetPatch(sc);
    const next = m.merge(app.s, patch), changed = WL.sync.core.diff(m, app.s, next, (k) => ui.label(k));
    if (!changed.length) { app.toast('WealthLens already uses these figures.'); return; }
    app.modal({ title: 'Load "' + sc.name + '" into My Budget?', sticky: true, body: '<p class="muted">Every line of this scenario goes into the matching line of My Budget, which also moves the rent-vs-buy, mortgage and retirement results. Savings and investments are not touched. Amounts are ' + sc.year + ' figures in ' + curName(sc.country) + '.' + (E.incomeSkipped(sc) ? ' <b>Income is not changed</b> (the scenario has take-home pay but no gross income) — set it in My Budget afterwards.' : '') + '</p><div class="twrap scroll-y" style="max-height:260px;margin-top:10px"><table data-nosort><thead><tr><th>Input</th><th class="n">Now</th><th class="n">After</th></tr></thead><tbody>' + changed.map((d) => '<tr><td>' + esc(d.label) + '</td><td class="n">' + esc(String(d.from).slice(0, 28)) + '</td><td class="n"><b>' + esc(String(d.to).slice(0, 28)) + '</b></td></tr>').join('') + '</tbody></table></div><p class="small muted" style="margin-top:10px">To be able to go back, save your current inputs first under Scenario Analysis.</p>',
      actions: [{ label: 'Cancel' }, { label: 'Load ' + changed.length + ' changes', kind: 'primary', fn: () => { app.patch(patch); app.go('budget'); app.toast('Loaded into My Budget'); } }] });
  };

  // ---- exchange rate (Bank of Canada, on request only) ----------------------------------------------------------
  WL.expenseFx = (j) => { const o = (j && j.observations || []).filter((x) => x && x.FXAUDCAD && isFinite(Number(x.FXAUDCAD.v)) && Number(x.FXAUDCAD.v) > 0).pop(); if (!o) throw new Error('no rate in the reply'); return { fxCadToAud: Math.round(10000 / Number(o.FXAUDCAD.v)) / 10000, date: String(o.d).slice(0, 10) }; };
  A.xpFx = async (t) => {
    t.disabled = true;
    try { const res = await root.fetch('https://www.bankofcanada.ca/valet/observations/FXAUDCAD/json?recent=1', { headers: { Accept: 'application/json' } }); if (!res.ok) throw new Error('HTTP ' + res.status); const fx = WL.expenseFx(await res.json()); const p = P(); p.settings.fxCadToAud = fx.fxCadToAud; p.settings.fxDate = fx.date; p.settings.fxSource = 'Bank of Canada daily rate'; saveNow(); app.render(true); app.toast('1 CAD = ' + fx.fxCadToAud.toFixed(4) + ' AUD (Bank of Canada, ' + fx.date + ')'); }
    catch (e) { t.disabled = false; app.toast('The Bank of Canada could not be reached — the rate was not changed.'); }
  };

  // ---- Google Sheet -----------------------------------------------------------------------------------------------
  const setStatus = (msg, tone) => { X.status = msg; X.tone = tone || ''; if (app.page === 'expenseref') app.render(false); };
  const syncErr = (r) => (r.code === 'bad_request' ? 'Your deployed script does not know the expense tab yet. Paste the current Code.gs into Apps Script and deploy a new version (Settings → Google Sheets sync).' : r.code === 'unauthorized' ? 'The token was rejected. Check it under Settings → Google Sheets sync.' : r.code === 'busy' ? 'Another sync is in progress. Try again in a moment.' : r.error || 'The script reported an error.');
  function ready() { const c = app.doc.sync; if (c.url && c.token) return c; app.go('settings', 'sync'); app.toast('Connect your Google Sheet first.'); return null; }
  const fx = (u, o) => root.fetch(u, o);
  const failed = (e) => { const msg = String(e && e.message || e); setStatus(msg, 'bad'); app.modal({ title: 'The sheet could not be reached', body: '<p>' + esc(msg) + '</p><p class="small muted">Nothing was changed.</p>', actions: [{ label: 'Close', kind: 'primary' }] }); };
  async function remote(c) { const r = await WL.sync.core.call(fx, c.url, c.token, 'pull_expenses'); if (!r.ok) throw new Error(syncErr(r)); return r; }
  const asPlan = (parsed) => Object.assign(JSON.parse(JSON.stringify(P())), { scenarios: parsed.scenarios, settings: parsed.settings, notes: parsed.notes });
  function countDiff(a, b) { let n = 0; b.scenarios.forEach((s, i) => { const o = a.scenarios[i]; if (!o) { n += 1; return; } E.LINES.forEach((l) => { if (Math.abs(pos(o.items[l.k]) - pos(s.items[l.k])) > 0.005) n++; }); E.PARAMS.forEach((q) => { if (String(o[q[0]]) !== String(s[q[0]])) n++; }); if (o.name !== s.name) n++; }); return n + Math.max(0, a.scenarios.length - b.scenarios.length); }
  WL.expenseSync = { sig, asPlan, countDiff };
  A.xpPull = async () => {
    const c = ready(); if (!c) return;
    try {
      setStatus('Pulling…', 'info');
      const r = await remote(c);
      if (r.empty || !r.rows.length) { setStatus('The sheet has no expense tab yet', ''); app.toast('Nothing to pull yet — push first.'); return; }
      const parsed = E.fromSheetRows(r.rows, P());
      if (!parsed.ok) throw new Error(parsed.error);
      const next = asPlan(parsed), n = countDiff(P(), next);
      const done = () => { X.meta = { lastSyncAt: new Date().toISOString(), lastSig: sig(P()) }; saveNow(); };
      if (sig(next) === sig(P())) { done(); setStatus('Already matches the sheet', 'good'); app.toast('Already matches the sheet'); return; }
      app.modal({ title: 'Replace the expense plan with the sheet\'s figures?', sticky: true, body: '<dl class="kv"><dt>Scenarios in the sheet</dt><dd>' + parsed.scenarios.length + ' (' + esc(parsed.scenarios.map((s) => s.name).join(', ')) + ')</dd><dt>Figures that differ</dt><dd>' + n + '</dd></dl>' + (parsed.warnings.length ? '<p class="small muted" style="margin-top:8px">' + esc(parsed.warnings.join(' ')) + '</p>' : '') + '<p class="small muted" style="margin-top:10px">Values outside sensible limits are clamped. Your current plan is kept as an undo copy. Spending history on this device is not changed.</p>',
        actions: [{ label: 'Cancel', fn: () => setStatus('Pull cancelled — nothing changed', '') }, { label: 'Replace', kind: 'danger', fn: () => { replacePlan(next, 'pull'); done(); setStatus('Pulled from the sheet', 'good'); app.toast('Expense plan updated from the sheet'); } }] });
    } catch (e) { failed(e); }
  };
  async function doPush(c) {
    const p = P(), r = await WL.sync.core.call(fx, c.url, c.token, 'push_expenses', { rows: E.toSheetRows(p), history: p.history ? E.historyRows(p) : null });
    if (!r.ok) throw new Error(syncErr(r));
    X.meta = { lastSyncAt: new Date().toISOString(), lastSig: sig(p) }; saveNow(); setStatus('Pushed to the sheet', 'good'); app.toast('Expense scenarios written to the "' + TAB + '" tab');
  }
  A.xpPush = async () => {
    const c = ready(); if (!c) return;
    try {
      setStatus('Checking the sheet…', 'info');
      const r = await remote(c), p = P();
      if (!r.empty && r.rows.length) {
        const parsed = E.fromSheetRows(r.rows, p), rs = parsed.ok ? sig(asPlan(parsed)) : '';
        if (parsed.ok && rs === sig(p)) { X.meta = { lastSyncAt: new Date().toISOString(), lastSig: rs }; saveNow(); setStatus('Already in sync', 'good'); app.toast('Already in sync — nothing to push'); return; }
        if (!parsed.ok || rs !== X.meta.lastSig) {
          setStatus('The sheet has changes that are not on this device', 'warn');
          return app.modal({ title: 'The sheet was changed since this device last synced', sticky: true, body: '<p class="muted">' + (parsed.ok ? 'About ' + countDiff(p, asPlan(parsed)) + ' figures in the sheet differ from this device — for example edits you or the Sheets assistant made there.' : 'The tab exists but is not in the expected layout (' + esc(parsed.error) + ').') + ' Pushing overwrites the tab.</p>',
            actions: [{ label: 'Cancel' }].concat(parsed.ok ? [{ label: 'Pull instead', fn: () => A.xpPull() }] : []).concat([{ label: 'Overwrite the sheet', kind: 'danger', fn: () => doPush(c).catch(failed) }]) });
        }
      }
      await doPush(c);
    } catch (e) { failed(e); }
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
