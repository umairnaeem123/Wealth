/* WealthLens — in-browser self-test.  Open index.html?selftest=1
 * Renders every page and tab with every sample household, a zeroed state (both countries) and hostile
 * inputs, and checks: no runtime error, no NaN / Infinity / undefined on screen, every button has a handler,
 * every link target exists, backup round-trips, storage persists, Reset-to-0 really zeroes.
 * The user's stored data is put back exactly as it was when the test ends. */
(function (root) {
  'use strict';
  const WL = root.WL;
  const TABS = { rentbuy: ['summary', 'deposits', 'ledger', 'method'], mortgage: ['calc', 'afford', 'tests'], costs: ['costs', 'solar'], optimise: ['extra', 'refi', 'fixvar', 'amort'], invest: ['plan', 'assets', 'backtest', 'indices'], scenarios: ['assume', 'stress', 'saved'], settings: ['data', 'sync', 'rules', 'about'], expenses: ['plan', 'house', 'compare', 'history'], budget: ['overview', 'lines', 'home', 'deposit'] };
  const BAD = /\bNaN\b|\bInfinity\b|\bundefined\b|\[object Object\]|\bnull\b/;

  WL.selftest = function () {
    const app = WL.app, m = WL.model, KEY = 'wealthlens_v3';
    const results = [], fails = [];
    const check = (name, ok, detail) => { results.push({ name, ok: !!ok }); if (!ok) fails.push(name + (detail ? ' — ' + detail : '')); };
    let saved = null; try { saved = root.localStorage.getItem(KEY); } catch (e) { saved = null; }
    const savedUndo = (() => { try { return root.localStorage.getItem(KEY + '_undo'); } catch (e) { return null; } })();
    const rd = (k) => { try { return root.localStorage.getItem(k); } catch (e) { return null; } }, savedXp = rd('wealthlens_v3_expenses'), savedXpUndo = rd('wealthlens_v3_expenses_undo');
    const original = JSON.parse(JSON.stringify(app.doc));
    const host = document.getElementById('page');

    function scan(label) {
      const clone = host.cloneNode(true); clone.querySelectorAll('pre.code, textarea, details.data').forEach((n) => n.remove());
      const txt = clone.textContent, hit = BAD.exec(txt);
      check(label + ': no invalid numbers', !hit, hit ? '"' + txt.slice(Math.max(0, hit.index - 60), hit.index + 30).replace(/\s+/g, ' ') + '"' : '');
      check(label + ': no page error', txt.indexOf('This page hit an error') < 0 && !(app.errors && app.errors.length), (app.errors || []).join(' | ').slice(0, 400));
      app.errors = [];
      host.querySelectorAll('[data-act]').forEach((b) => check(label + ': action "' + b.getAttribute('data-act') + '" exists', typeof app.actions[b.getAttribute('data-act')] === 'function'));
      host.querySelectorAll('[data-nav]').forEach((b) => check(label + ': link "' + b.getAttribute('data-nav') + '" exists', app.pages.some((p) => p.id === b.getAttribute('data-nav'))));
      host.querySelectorAll('[data-k]').forEach((i) => check(label + ': input "' + i.getAttribute('data-k') + '" is a known field', !!m.FIELDS[i.getAttribute('data-k')]));
      host.querySelectorAll('svg').forEach((svg) => { const bad = /NaN|Infinity|undefined/.test(svg.outerHTML); if (bad) check(label + ': chart geometry valid', false, svg.outerHTML.slice(0, 120)); });
    }
    function sweep(tag) {
      app.pages.forEach((p) => (TABS[p.id] || [null]).forEach((t) => {
        if (t) app.tabs[p.id] = t;
        try { app.go(p.id); } catch (e) { check(tag + ' ' + p.id + ': renders', false, String(e)); return; }
        scan(tag + ' ' + p.id + (t ? '/' + t : ''));
      }));
    }

    try {
      // 1. every sample household
      Object.keys(m.PRESETS).forEach((k) => { app.patch(m.presetState(k), { sample: true }); sweep('sample:' + k); });
      // 2. every region, both first-home settings
      ['CA', 'AU'].forEach((c) => WL.rules.regionList(c).forEach((r) => { app.patch(Object.assign({}, m.presetState(c === 'CA' ? 'calgary' : 'melbourne'), { country: c, region: r.code, isFthb: 'true', newBuild: 'true' })); ['dashboard', 'mortgage', 'costs', 'market'].forEach((id) => { app.go(id); scan('region:' + c + '-' + r.code + ' ' + id); }); }));
      // 3. all zeros, both countries
      ['CA', 'AU'].forEach((c) => { app.patch(m.zeroState(Object.assign({}, m.presetState(c === 'CA' ? 'calgary' : 'melbourne')))); const nonZero = Object.keys(m.FIELDS).filter((k) => m.FIELDS[k].type === 'number' && !m.FIELDS[k].nz && Number(app.s[k]) !== 0); check('zero:' + c + ' Reset-to-0 zeroes every resettable number', nonZero.length === 0, nonZero.slice(0, 8).join(',')); sweep('zero:' + c); });
      // 4. hostile inputs: negative / huge / text are clamped by the state model
      const hostile = {}; Object.keys(m.FIELDS).forEach((k, i) => { if (m.FIELDS[k].type === 'number') hostile[k] = [-1e12, 1e15, 'abc', NaN, Infinity][i % 5]; });
      app.patch(Object.assign({}, m.presetState('calgary'), hostile)); sweep('hostile');
      // 5. owner with an existing mortgage, sheltered investments, 2-way mode, fixed budget
      app.patch(Object.assign({}, m.presetState('toronto' in m.PRESETS ? 'toronto' : 'calgary'), { ownsHome: 'true', currentHomeValue: 900000, currentMortgageBalance: 400000, currentMortgageRate: 5, currentMortgageYearsLeft: 20, parityMode: '2way', budgetMode: 'fixed', monthlyBudget: 3000, shelteredPct: 100, optSource: 'current', wealthHousing: 'current', savingsMode: 'manual', annualSavings: 20000 })); sweep('owner');

      // 6. report builds
      app.patch(m.presetState('calgary'), { sample: true });
      try { const r = WL.report.build(); const hit = BAD.exec(r.textContent); check('report: builds without invalid numbers', r.textContent.length > 2000 && !hit, hit ? r.textContent.slice(Math.max(0, hit.index - 50), hit.index + 30) : 'too short'); r.innerHTML = ''; app.theme(); } catch (e) { check('report: builds', false, String(e && e.stack || e)); }

      // 7. backup round-trip and validation
      app.doc.scenarios = [{ id: 'a', name: '<img src=x onerror=alert(1)>', savedAt: new Date().toISOString(), state: m.presetState('melbourne') }];
      const exp = app.exportPayload(), back = app.normalise(JSON.parse(JSON.stringify(exp)), {});
      check('backup: export → import is lossless', app.checksum(back) === app.checksum() && back.scenarios.length === 1);
      check('backup: excludes sync credentials', !('sync' in exp) && JSON.stringify(exp).indexOf('token') < 0);
      app.invalidate(); app.tabs.scenarios = 'saved'; app.go('scenarios');
      check('security: scenario names are escaped', !host.querySelector('img[src="x"]') && host.textContent.indexOf('<img src=x') >= 0);
      const junk = app.normalise({ schemaVersion: 3, state: { homePrice: 'DROP TABLE', country: 'ZZ', region: '<script>', mortgageRate: 9e99, nope: 1 }, scenarios: 'x', history: [{ month: 'bad', netWorth: 'x' }] }, {});
      check('import: invalid values are sanitised', isFinite(junk.state.homePrice) && (junk.state.country === 'CA' || junk.state.country === 'AU') && isFinite(junk.state.mortgageRate) && junk.state.mortgageRate <= m.FIELDS.mortgageRate.max && !('nope' in junk.state) && junk.scenarios.length === 0 && junk.history.length === 0);
      const v2 = app.normalise({ state: { country: 'AU', region: 'VIC', homePrice: 800000, downPaymentPct: 20, mortgageRate: 6.1, monthlyRent: 2600 }, scenarios: [] }, {});
      check('import: v2 data is migrated', v2.state.country === 'AU' && v2.state.homePrice === 800000 && v2.state.mortgageRate === 6.1);

      // 8. persistence
      app.patch(Object.assign({}, m.presetState('calgary'), { homePrice: 612345 })); clearTimeout(app._saveT); app.persist();
      let stored = null; try { stored = JSON.parse(root.localStorage.getItem(KEY)); } catch (e) { stored = null; }
      check('storage: edits persist to localStorage', WL.storage.ok ? !!stored && stored.state.homePrice === 612345 && stored.schemaVersion === m.SCHEMA_VERSION : true, WL.storage.error);
      check('storage: availability reported', typeof WL.storage.ok === 'boolean');

      // 9. input → result wiring: changing an input changes the output without rebuilding the form
      app.go('mortgage'); const inp = host.querySelector('input[type="number"][data-k="mortgageRate"]'), before = host.textContent;
      if (inp) { inp.value = '9.5'; inp.dispatchEvent(new Event('input', { bubbles: true })); app.render(false); check('inputs: editing a field updates results', host.textContent !== before && app.s.mortgageRate === 9.5 && host.contains(inp)); } else check('inputs: mortgage rate field present', false);

      // 10. theme + sync guards + market parsers
      const t0 = app.theme(); app.actions.theme(); check('theme: toggles', app.theme() !== t0); app.theme(t0);
      check('sync: rejects non-Apps-Script URLs', !WL.sync.core.validUrl('https://evil.example/exec') && !WL.sync.core.validUrl('http://script.google.com/macros/s/abc/exec') && WL.sync.core.validUrl('https://script.google.com/macros/s/AKfy_c-1/exec'));
      const boc = WL.marketParse.boc({ observations: [{ d: '2026-12-16', V39079: { v: '2.75' }, V80691311: { v: '4.95' } }, { d: '2026-11-01', STATIC_TOTALCPICHANGE: { v: '2.4' } }] });
      check('market: Bank of Canada reply parsed with per-series dates', boc.length === 3 && boc[0].value === 2.75 && boc[2].date === '2026-11-01');
      let threw = false; try { WL.marketParse.boc({ observations: [] }); } catch (e) { threw = true; } check('market: empty reply is an error, not a zero', threw);
      const abs = WL.marketParse.abs({ data: { dataSets: [{ series: { '0:0:0:0:0': { observations: { 0: [4.9] } } } }], structures: [{ dimensions: { observation: [{ values: [{ id: '2026-10' }] }] } }] } });
      check('market: ABS reply parsed', abs[0].value === 4.9 && abs[0].date === '2026-10');
      check('nav: all 17 sections registered', app.pages.length === 17, String(app.pages.length));

      // 11. expense planner: example, imported history, all-zero and hostile plans; its storage is separate from the main inputs
      const E = WL.expenses, XP = WL.expensePlan, xpSweep = (tag) => ['plan', 'house', 'compare', 'history'].forEach((t) => { app.tabs.expenses = t; app.go('expenses'); scan(tag + ' expenses/' + t); }) || (app.go('expenseref'), scan(tag + ' expenseref'));
      const hist = E.parseHistoryCsv('Year,Category,Jan,Feb,Total\n2025,Food,100,200,3600\n2025,"Rent, etc",0,0,18000\n2025,Total,0,0,21600\n2026,Food,,,4800\n2026,<b>Odd</b>,1,2,');
      check('expenses: history CSV parsed (totals skipped, quoted commas, month fallback)', hist.years.length === 2 && hist.years[0].total === 21600 && hist.years[1].cats.food === 4800 && hist.years[1].cats.other === 3);
      const xp1 = E.defaultPlan(); xp1.history = { years: hist.years, currency: 'CA', file: '<img src=x onerror=alert(2)>.csv' }; xp1.scenarios[0].name = '<img src=x onerror=alert(3)>'; XP.set(xp1); xpSweep('xp:history');
      check('expenses: names from files and sheets are escaped', !host.querySelector('img[src="x"]'));
      const xp0 = E.defaultPlan(); xp0.scenarios.forEach((s) => { Object.keys(s.items).forEach((k) => (s.items[k] = 0)); ['takeHomeMo', 'grossAnnual', 'homePrice', 'deposit', 'ratePct', 'propTaxPct', 'maintPct', 'closingOther'].forEach((k) => (s[k] = 0)); }); xp0.settings.targetSavingsPct = 0; XP.set(xp0); xpSweep('xp:zero');
      const xpH = E.defaultPlan(); xpH.scenarios.forEach((s, i) => { Object.keys(s.items).forEach((k, j) => (s.items[k] = [-1e12, 1e15, 'abc', NaN, Infinity][(i + j) % 5])); s.homePrice = 1e15; s.deposit = i % 2 ? -5 : 1e15; s.ratePct = 'x'; s.amortYears = 0; s.takeHomeMo = i % 2 ? 1e15 : NaN; s.country = 'ZZ'; s.region = '<script>'; }); xpH.settings.fxCadToAud = 0; XP.set(xpH); xpSweep('xp:hostile');
      const rt = E.fromSheetRows(E.toSheetRows(E.defaultPlan()), E.defaultPlan());
      check('expenses: sheet layout round-trips', rt.ok && JSON.stringify(rt.scenarios) === JSON.stringify(E.defaultPlan().scenarios));
      check('expenses: exchange-rate reply parsed; empty reply is an error', WL.expenseFx({ observations: [{ d: '2026-12-23', FXAUDCAD: { v: '0.9338' } }] }).fxCadToAud === 1.0709 && (() => { try { WL.expenseFx({ observations: [] }); return false; } catch (e) { return true; } })());
      check('expenses: Reset to 0 and sample changes leave the expense plan alone', (() => { XP.set(E.defaultPlan()); const before = JSON.stringify(XP.get().scenarios); app.patch(m.zeroState(app.s)); return JSON.stringify(XP.get().scenarios) === before; })());

      // 12. My Budget: one set of inputs for every page; housing modes; custom lines; deposit $ and %; offset; sorting; themes
      const bSweep = (tag) => ['overview', 'lines', 'home', 'deposit'].forEach((t) => { app.tabs.budget = t; app.go('budget'); scan(tag + ' budget/' + t); });
      app.patch(m.presetState('calgary'), { sample: true });
      const b0 = m.budget(app.s), f0 = m.finances(app.s);
      check('budget: renting budget equals the profile figures', Math.abs(b0.totalMonthly - f0.expensesMonthly) < 0.01 && Math.abs(b0.leftMonthly - f0.surplusMonthly) < 0.01, b0.totalMonthly + ' vs ' + f0.expensesMonthly);
      app.set('bxGroceries', app.s.bxGroceries + 100);
      check('budget: editing a line moves the living-costs total every page uses', Math.abs(app.s.monthlyLiving - (b0.livingMonthly + 100)) < 0.01 && Math.abs(m.finances(app.s).expensesMonthly - (f0.expensesMonthly + 100)) < 0.01);
      app.patch({ budgetHousing: 'buy', homePrice: 650000 }); app.set('downPaymentAmt', 450000);
      check('budget: a deposit typed in dollars sets the percentage and stays fixed when the price changes', app.s.depositLock === 'amount' && Math.abs(m.mortgagePlan(app.s).purchase.loan - 200000) < 1 && (app.set('homePrice', 1000000), Math.abs(app.s.downPaymentPct - 45) < 1e-9));
      app.set('downPaymentPct', 20);
      check('budget: a deposit typed as a percentage sets the dollars', app.s.depositLock === 'pct' && app.s.downPaymentAmt === 200000);
      app.patch({ budgetExtras: JSON.stringify([{ sec: 'Housing', label: '<img src=x onerror=alert(4)>', amt: 120 }, { sec: 'nope', label: 'x', amt: 'abc' }, null, 7]) }); bSweep('budget:buy+custom');
      check('budget: custom line names are escaped and bad entries dropped', !host.querySelector('img[src="x"]') && m.parseExtras(app.s.budgetExtras).length === 2 && m.parseExtras(app.s.budgetExtras)[1].amt === 0);
      app.patch(Object.assign({}, m.presetState('melbourne'), { budgetHousing: 'buy', offsetBalance: 100000, offsetMode: 'payment', extraMonthlyPay: 200 })); bSweep('budget:AU offset'); app.go('mortgage'); scan('budget:AU offset mortgage');
      const mpP = m.mortgagePlan(app.s), mpT = m.mortgagePlan(m.merge(app.s, { offsetMode: 'term', extraMonthlyPay: 0 })), mpP0 = m.mortgagePlan(m.merge(app.s, { extraMonthlyPay: 0 }));
      check('offset: "lower the repayment" lowers it and keeps the loan length; standard mode keeps the repayment and ends sooner', mpP0.schedule.payment < mpT.schedule.payment - 1 && Math.abs(mpP0.schedule.payoffYears - app.s.amortYears) < 0.1 && mpT.schedule.payoffYears < app.s.amortYears - 1 && mpP.schedule.payoffYears < mpP0.schedule.payoffYears);
      app.patch(Object.assign({}, m.presetState('calgary'), { ownsHome: 'true', budgetHousing: 'own', currentHomeValue: 700000, currentMortgageBalance: 300000, currentMortgageRate: 5, currentMortgageYearsLeft: 20 })); bSweep('budget:own');
      app.patch(m.zeroState(app.s)); bSweep('budget:zero');
      app.patch(Object.assign({}, m.presetState('calgary'), hostile, { budgetHousing: 'buy' })); bSweep('budget:hostile');
      WL.expenses.defaultPlan().scenarios.forEach((sc) => { app.patch(m.presetState('calgary')); app.patch(WL.expenses.toBudgetPatch(sc)); const r = WL.expenses.compute(sc), bb = m.budget(app.s); check('budget: example "' + sc.id + '" loads to the same total as the Expense Planner', Math.abs(r.totalMo - bb.totalMonthly) < 0.01, r.totalMo + ' vs ' + bb.totalMonthly); });
      app.patch(m.presetState('calgary'), { sample: true }); app.tabs.budget = 'lines'; app.go('budget');
      const sortTh = host.querySelector('#budOut th.sortable:nth-child(3)'), colVals = () => Array.prototype.map.call(host.querySelectorAll('#budOut tbody tr:not(.total) td:nth-child(3)'), (td) => app.sorter.number(td.textContent));
      if (sortTh) sortTh.click();
      const desc = colVals(); app.render(false); const kept = colVals(); if (sortTh) host.querySelector('#budOut th.sortable:nth-child(3)').click(); const asc = colVals();
      const lastRow = host.querySelector('#budOut tbody tr:last-child');
      check('tables: a heading click sorts biggest first, the order survives a re-render, a second click reverses it, totals stay last', !!sortTh && desc.length > 5 && desc.every((v, i) => i === 0 || desc[i - 1] >= v) && JSON.stringify(kept) === JSON.stringify(desc) && asc.every((v, i) => i === 0 || asc[i - 1] <= v) && lastRow.classList.contains('total'), JSON.stringify(desc).slice(0, 120));
      app.sorter.state = {};
      const uiWas = JSON.stringify(app.doc.ui);
      app.PALETTES.forEach((p) => ['light', 'dark'].forEach((t) => { app.appearance({ palette: p[0], theme: t }); app.go('budget'); check('theme: ' + p[0] + ' ' + t + ' applies', document.documentElement.getAttribute('data-palette') === p[0] && document.documentElement.getAttribute('data-theme') === t && getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() !== ''); }));
      app.FONTS.forEach((p) => { app.appearance({ font: p[0] }); check('font: ' + p[0] + ' applies', document.documentElement.getAttribute('data-font') === p[0]); });
      app.appearance({ palette: 'not-a-theme', font: 'not-a-font' }); check('theme: unknown saved values fall back to the defaults', app.doc.ui.palette === 'classic' && app.doc.ui.font === 'system');
      app.appearance({ navCollapsed: true }); const hid = document.body.classList.contains('nav-collapsed'); app.appearance({ navCollapsed: false });
      check('menu: can be hidden and shown', hid && !document.body.classList.contains('nav-collapsed'));
      app.doc.ui = JSON.parse(uiWas);
    } catch (e) { check('selftest harness completed', false, String(e && e.stack || e)); }

    // put the user's data back exactly as it was
    clearTimeout(app._saveT); app._saveT = 0;
    app.doc = original; WL.rules.setOverrides(original.rulesOverrides); app.invalidate(); app.tabs = {};
    try { if (saved === null) root.localStorage.removeItem(KEY); else root.localStorage.setItem(KEY, saved); if (savedUndo === null) root.localStorage.removeItem(KEY + '_undo'); else root.localStorage.setItem(KEY + '_undo', savedUndo); } catch (e) { /* storage unavailable */ }
    try { if (savedXp === null) root.localStorage.removeItem('wealthlens_v3_expenses'); else root.localStorage.setItem('wealthlens_v3_expenses', savedXp); if (savedXpUndo === null) root.localStorage.removeItem('wealthlens_v3_expenses_undo'); else root.localStorage.setItem('wealthlens_v3_expenses_undo', savedXpUndo); } catch (e) { /* storage unavailable */ }
    if (WL.expensePlan) WL.expensePlan.reload();
    app.sorter.state = {}; app.appearance(); app.syncTop(); app.go('dashboard');

    const summary = { pass: fails.length === 0, checks: results.length, failed: fails.length, failures: fails.slice(0, 60) };
    document.title = (summary.pass ? 'SELFTEST PASS ' : 'SELFTEST FAIL ') + results.length + ' checks';
    const pre = document.createElement('pre'); pre.id = 'selftest'; pre.className = 'code'; pre.style.margin = '16px'; pre.textContent = JSON.stringify(summary, null, 1);
    document.body.insertBefore(pre, document.body.firstChild);
    WL.selftestResult = summary;
    return summary;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
