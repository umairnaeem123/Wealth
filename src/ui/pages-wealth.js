/* WealthLens UI — pages: Wealth & Retirement, Reverse Mortgage & Equity Release, Scenario Analysis. */
(function (root) {
  'use strict';
  const WL = root.WL, app = WL.app, ui = WL.ui, F = WL.fmt, m = WL.model, R = WL.rules, C = WL.charts, esc = F.esc;
  const { num, pos, bool } = WL.core;
  const div = (id, cls) => '<div id="' + id + '"' + (cls ? ' class="' + cls + '"' : '') + '></div>';
  const el = (id) => document.getElementById(id);
  const ageTxt = (a) => (a === null || a === undefined ? 'Not reached' : 'Age ' + a);
  const PATHS = [['current', 'Stay as I am'], ['buy', 'Buy with a mortgage'], ['cash', 'Buy with cash / large deposit'], ['rent', 'Rent and invest']];

  // ================================================================== Wealth & retirement
  app.register({
    id: 'wealth', group: 'Wealth', title: 'Wealth & Retirement',
    layout(x) {
      const s = x.s;
      return ui.head('Wealth and retirement', 'Projects your net worth year by year to age 95, finds when you become financially independent, and shows how the housing decision changes it.', '<button class="btn" data-nav="profile">Edit profile</button>') +
        '<div class="split"><div class="card sticky"><div class="card-h"><h2 class="card-t">Plan</h2></div>' +
        '<div class="fsec">Housing path</div>' + ui.fields([['wealthHousing', { wide: true }]]) +
        '<div class="fsec" style="margin-top:12px">Market scenario</div>' + ui.seg('wealthScenario', [['conservative', 'Conservative'], ['moderate', 'Moderate'], ['optimistic', 'Optimistic']]) +
        '<p class="small muted" style="margin:6px 0 2px">Moderate uses your own assumptions. The others shift returns, growth and inflation — see Scenario Analysis.</p>' +
        ui.fields(['#Timeline', 'currAge', 'retireAge', '#Saving', ['savingsMode', { wide: true }]].concat(s.savingsMode === 'manual' ? ['annualSavings', 'savingsGrowthPct'] : []).concat(['#Retirement', 'retireSpendingMo', 'swrPct', 'pensionAnnual', 'pensionAge', 'downsizeAge', 'downsizeReleasePct', '#Assumptions', ['stockReturnPct', { slider: false }], 'inflationPct', 'incomeGrowthPct', 'homeApprecPct'])) +
        '</div><div class="stack" id="wOut"></div></div>';
    },
    update(x) {
      const s = x.s, $ = x.$, $c = x.$c;
      const ss = app.memo('wScen', () => m.applyScenario(s, s.wealthScenario));
      const w = app.memo('wMain', () => m.wealth(ss)), r = w.atRetirement, e = w.end;
      const fin = x.calc('finances');
      let h = '';
      if (num(s.currAge) <= 0) { app.fill('wOut', ui.note('Enter your age on the Profile page to project your wealth.', 'warn')); return; }
      if (w.upfrontGap > 0) h += ui.note('<b>Not enough cash to buy on this path.</b> The purchase needs ' + esc($(w.upfrontGap)) + ' more than your cash and investments. The gap is carried as an interest-free shortfall and subtracted from net worth, which flatters this path — treat its figures as indicative only.', 'bad');
      h += '<div class="grid g4">' + ui.kpi('Financially independent', w.upfrontGap > 0 ? 'Not fundable' : ageTxt(w.fiAge), w.upfrontGap > 0 ? 'The purchase cannot be paid for today' : w.fiAge === null ? 'Portfolio never covers spending at ' + F.pct(s.swrPct, 1) : 'In ' + Math.max(0, w.fiAge - num(s.currAge)) + ' years', { accent: true, tip: 'First age at which your investments reach the FI number: (spending − pension) ÷ safe withdrawal rate, plus any mortgage still owing.' }) +
        ui.kpi('Net worth at retirement', $(r ? r.netWorth : 0), r ? "Age " + r.age + ' · ' + $c(r.netWorthReal) + " in today's dollars" : '') +
        ui.kpi('Mortgage-free', w.mortgageFreeAge === null ? (e.mortgage > 0 ? 'Not by 95' : 'No mortgage') : ageTxt(w.mortgageFreeAge), 'On the selected housing path') +
        ui.kpi('Money lasts', w.depletedAge === null ? 'Past age ' + e.age : 'Until age ' + w.depletedAge, w.depletedAge === null ? 'Portfolio ' + $c(e.portfolio) + ' at ' + e.age : 'Spending is unfunded after that', { tone: w.depletedAge === null ? 'good' : 'bad' }) + '</div>';
      if (r) h += '<div class="grid g4">' + ui.kpi('Portfolio at retirement', $(r.portfolio), 'After tax ' + $c(r.portfolioAfterTax)) + ui.kpi('Sustainable income', $(r.portfolio * pos(s.swrPct) / 100 / 12) + ' / mo', F.pct(s.swrPct, 1) + ' of the portfolio a year') + ui.kpi('Spending at retirement', $(r.spending / 12) + ' / mo', 'Future dollars, incl. housing ' + $c(r.housingCost / 12)) + ui.kpi('FI progress today', F.pct(fin.fiPct, 0), 'FI number ' + $c(fin.fiNumber), { meter: fin.fiPct }) + '</div>';
      h += ui.card('Net worth by age', '<div style="display:flex;justify-content:flex-end;margin-bottom:6px">' + ui.seg('showReal', [['false', 'Future dollars'], ['true', "Today's dollars"]]) + '</div>' + div('wLine'), { sub: 'Investments, home equity and total' });
      h += ui.card('Milestones', ui.table([{ h: 'Age' }, { h: 'Investments', n: 1 }, { h: 'Home equity', n: 1 }, { h: 'Mortgage', n: 1 }, { h: 'Net worth', n: 1 }, { h: "Today's $", n: 1 }, { h: 'Income the portfolio supports', n: 1 }, { h: 'FI progress', n: 1 }],
        w.milestones.map((q) => ({ cls: q.age === num(s.retireAge) ? 'hl' : '', cells: [String(q.age) + (q.phase === 'retired' ? ' · retired' : ''), $(q.portfolio), $(q.homeEquity), $(q.mortgage), $(q.netWorth), $(q.netWorthReal), $(q.passiveIncome / 12) + ' / mo', F.pct(q.fiPct, 0)] }))), { sub: 'Every five years from age 40 to 90 (ages already passed are skipped)', tools: '<button class="btn sm" data-act="csvWealth">Download CSV</button>' });
      const paths = app.memo('wPaths', () => PATHS.map((p) => ({ key: p[0], label: p[1], w: m.wealth(ss, p[0]) })));
      h += ui.card('How the housing decision changes the outcome', ui.table([{ h: 'Housing path' }, { h: 'FI age', n: 1 }, { h: 'Mortgage-free', n: 1 }, { h: 'Net worth at retirement', n: 1 }, { h: 'Net worth at ' + e.age, n: 1 }, { h: 'Money lasts', n: 1 }],
        paths.map((p) => ({ cls: p.key === s.wealthHousing ? 'hl' : '', cells: [p.label + (p.w.upfrontGap > 0 ? ' — not fundable today, short ' + $c(p.w.upfrontGap) : ''), p.w.fiAge === null || p.w.upfrontGap > 0 ? '—' : String(p.w.fiAge), p.w.mortgageFreeAge === null ? '—' : String(p.w.mortgageFreeAge), $(p.w.atRetirement ? p.w.atRetirement.netWorth : 0), $(p.w.end.netWorth), p.w.depletedAge === null ? 'Past ' + p.w.end.age : 'To ' + p.w.depletedAge] }))) + div('wPathBars') +
        '<p class="small muted" style="margin-top:8px">Each path uses your real income, spending and savings, so — unlike the rent-vs-buy page — it shows what you can actually afford, not an equal-budget comparison. "Stay as I am" is ' + esc(bool(s.ownsHome) ? 'your current home and mortgage' : 'renting at your current rent') + '.</p>', { sub: 'Same income, spending and market assumptions; only housing differs' });
      h += ui.more('How this is calculated', '<ul class="list-plain"><li>While working: after-tax income minus living costs, debts and housing is saved each year' + (s.savingsMode === 'manual' ? ' (you entered a fixed amount)' : '') + ' and invested at ' + esc(F.pct(ss.stockReturnPct, 1)) + ' less fees.</li><li>In retirement: spending of ' + esc($(s.retireSpendingMo)) + ' a month in today\'s dollars rises with inflation; the pension starts at ' + esc(String(s.pensionAge)) + '; the rest is withdrawn from the portfolio.</li><li>If the portfolio runs out the shortfall is reported as unfunded — it is never silently set to zero.</li><li>Home equity counts toward net worth but not toward the FI number unless you downsize (set a downsize age).</li><li>' + esc(R.country(s.country).accounts) + '</li></ul>');
      app.fill('wOut', h);
      const real = String(s.showReal) === 'true', defl = (q) => (real && q.netWorth !== 0 ? q.netWorthReal / q.netWorth : 1);
      const rows = w.rows;
      C.line(el('wLine'), { labels: rows.map((q) => String(q.age)), xTitle: 'Age', series: [{ name: 'Net worth', color: 's1', values: rows.map((q) => (real ? q.netWorthReal : q.netWorth)) }, { name: 'Investments', color: 's3', values: rows.map((q) => q.portfolio * defl(q)) }, { name: 'Home equity', color: 's2', values: rows.map((q) => q.homeEquity * defl(q)) }], fmt: $, axisFmt: $c, height: 300 });
      C.hbars(el('wPathBars'), { items: paths.map((p, i) => ({ label: p.label, value: p.w.atRetirement ? p.w.atRetirement.netWorth : 0, color: ['s6', 's1', 's2', 's3'][i] })), fmt: $c });
    }
  });
  app.actions.csvWealth = () => { const w = m.wealth(m.applyScenario(app.s, app.s.wealthScenario)); ui.download('wealthlens_wealth_projection.csv', ui.csv([['Age', 'Phase', 'Income', 'Savings', 'Spending', 'Withdrawal', 'Portfolio', 'HomeValue', 'Mortgage', 'NetWorth', 'NetWorthReal', 'Unfunded']].concat(w.rows.map((q) => [q.age, q.phase, q.income, q.savings, q.spending, q.withdrawal, q.portfolio, q.homeValue, q.mortgage, q.netWorth, q.netWorthReal, q.unfunded]))), 'text/csv'); app.toast('Projection exported'); };

  // ================================================================== Equity release
  app.register({
    id: 'equity', group: 'Wealth', title: 'Reverse Mortgage & Equity Release', nav: 'Equity Release',
    layout(x) {
      return ui.head('Reverse mortgage and equity release', 'Four ways for an older homeowner to turn home equity into cash, compared on the cash released and what is left at the end.', ui.estimate()) +
        '<div class="split"><div class="card sticky"><div class="card-h"><h2 class="card-t">Homeowner</h2></div>' +
        ui.fields(['seniorAge', 'seniorYears', 'seniorHomeVal', 'seniorCurrMort', '#Cash wanted', 'seniorLump', 'seniorMonthly', '#Rates', 'seniorRate', 'seniorHelocRate', ['homeApprecPct', { slider: false }], ['stockReturnPct', { slider: false }], '#Alternatives', 'seniorDownsizePct', 'seniorRentMo']) + '</div><div class="stack" id="eqOut"></div></div>';
    },
    update(x) {
      const s = x.s, $ = x.$, $c = x.$c, e = x.calc('equityRelease'), rev = e.options[0];
      let h = '';
      if (pos(s.seniorHomeVal) <= 0) { app.fill('eqOut', ui.note('Enter a home value to compare equity-release options.', 'warn')); return; }
      if (!e.eligible) h += ui.note('<b>Reverse mortgage not available yet.</b> The minimum age is ' + e.minAge + ' in ' + esc(R.country(s.country).name) + '. The other options are still shown.', 'warn');
      h += '<div class="grid g4">' + ui.kpi('Reverse mortgage limit', $(e.maxLoan), F.pct(e.maxLtvPct, 1) + ' of the home value at age ' + num(s.seniorAge), { accent: true }) + ui.kpi('Available after current mortgage', $(e.available), 'Existing ' + $c(s.seniorCurrMort) + ' is repaid first') + ui.kpi('Debt after ' + e.years + ' years', $(rev.endDebt), 'Interest compounds — nothing is repaid', { tone: 'warn' }) + ui.kpi('Equity left after ' + e.years + ' years', $(rev.endEstate), 'Home worth ' + $c(rev.endHome), { tone: rev.negativeEquity ? 'bad' : '' }) + '</div>';
      if (rev.negativeEquity) h += ui.note('<b>The debt overtakes the home value.</b> Regulated reverse mortgages carry a no-negative-equity guarantee, so you would not owe more than the sale price — but nothing would be left.', 'bad');
      h += ui.card('Options side by side', ui.table([{ h: '' }].concat(e.options.map((o) => ({ h: o.label, n: 1 }))), [
        ['Cash at the start'].concat(e.options.map((o) => $(o.cashUpfront))), ['Cash each month'].concat(e.options.map((o) => $(o.cashMonthly))), ['Total cash over ' + e.years + ' years'].concat(e.options.map((o) => $(o.totalCash))),
        ['Monthly cost to you'].concat(e.options.map((o) => (o.monthlyCost > 0 ? $(o.monthlyCost) + (o.monthlyCostEnd ? ' → ' + $(o.monthlyCostEnd) : '') : 'None'))), ['Debt at the end'].concat(e.options.map((o) => $(o.endDebt))), ['Home value at the end'].concat(e.options.map((o) => $(o.endHome))),
        ['Investments at the end'].concat(e.options.map((o) => (o.endPortfolio === undefined ? '—' : $(o.endPortfolio)))), { cls: 'total', cells: ['Left for you or your estate'].concat(e.options.map((o) => $(o.endEstate))) },
        ['Notes'].concat(e.options.map((o) => ({ html: '<span class="small muted">' + esc(o.note + (o.depletedYear ? ' The invested money runs out in year ' + o.depletedYear + '.' : '') + (o.eligible ? '' : ' Not available at this age.')) + '</span>' })))]), { sub: 'Each option delivers the same cash where it can' });
      h += '<div class="grid g2">' + ui.card('Reverse mortgage: debt vs home value', div('eqLine'), { sub: 'How compounding interest eats into equity' }) + ui.card('What is left after ' + e.years + ' years', div('eqBars')) + '</div>';
      h += ui.note('<b>Estimates only.</b> The borrowing limit here is ' + esc(e.status) + '. ' + (s.country === 'CA' ? 'Canadian reverse mortgages (e.g. CHIP, Equitable) are for owners aged 55+, with limits up to about 55% of value depending on age, location and property type, and rates above ordinary mortgages.' : 'Australian reverse mortgages are for owners aged 60+. ASIC Moneysmart guidance is roughly 15–20% of value at 60, rising about 1% per year of age. The government Home Equity Access Scheme is an alternative for those of Age Pension age.') + ' A HELOC needs income to qualify; downsizing and selling carry moving and transaction costs. Get independent advice before releasing equity.', 'warn');
      app.fill('eqOut', h);
      C.line(el('eqLine'), { labels: e.rows.map((q) => String(q.age)), xTitle: 'Age', series: [{ name: 'Home value', color: 's1', values: e.rows.map((q) => q.homeValue) }, { name: 'Debt', color: 's8', values: e.rows.map((q) => q.debt) }, { name: 'Equity', color: 's3', values: e.rows.map((q) => q.equity) }], fmt: $, axisFmt: $c, height: 240 });
      C.hbars(el('eqBars'), { items: e.options.map((o, i) => ({ label: o.label, value: o.endEstate, color: ['s1', 's2', 's3', 's4'][i] })), fmt: $c });
    }
  });

  // ================================================================== Scenario analysis
  const sid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const scen = (id) => app.doc.scenarios.find((q) => q.id === id);
  const after = (msg) => { app.persist(); app.invalidate(); app.render(true); if (msg) app.toast(msg); };
  const nameModal = (title, initial, label, fn) => app.modal({ title, body: '<label class="fld wide"><span class="fld-l">Name</span><span class="fld-c"><input type="text" id="scName" maxlength="80" value="' + esc(initial) + '"></span></label>', actions: [{ label: 'Cancel' }, { label, kind: 'primary', fn: (bg) => { const v = (bg.querySelector('#scName').value || '').trim().slice(0, 80); if (!v) { app.toast('Enter a name.'); return; } fn(v); } }] });
  app.actions.scSave = () => nameModal('Save current inputs as a scenario', R.region(app.s.country, app.s.region).name + ' — ' + F.compact(app.s.homePrice, app.s.country) + ' home', 'Save', (name) => { app.doc.scenarios.push({ id: sid(), name, savedAt: new Date().toISOString(), state: WL.core.clone(app.s) }); after('Scenario saved'); });
  app.actions.scLoad = (t) => { const q = scen(t.getAttribute('data-id')); if (!q) return; app.modal({ title: 'Load "' + q.name + '"?', body: '<p class="muted">This replaces every current input with the saved scenario. Your current inputs are lost unless you save them as a scenario first.</p>', actions: [{ label: 'Cancel' }, { label: 'Save current, then load', fn: () => { app.doc.scenarios.push({ id: sid(), name: 'Before loading ' + q.name, savedAt: new Date().toISOString(), state: WL.core.clone(app.s) }); app.patch(q.state); app.toast('Current inputs saved; scenario loaded'); } }, { label: 'Load', kind: 'primary', fn: () => { app.patch(q.state); app.toast('Scenario loaded'); } }] }); };
  app.actions.scDup = (t) => { const q = scen(t.getAttribute('data-id')); if (!q) return; app.doc.scenarios.push({ id: sid(), name: (q.name + ' (copy)').slice(0, 80), savedAt: new Date().toISOString(), state: WL.core.clone(q.state) }); after('Scenario duplicated'); };
  app.actions.scRename = (t) => { const q = scen(t.getAttribute('data-id')); if (!q) return; nameModal('Rename scenario', q.name, 'Rename', (name) => { q.name = name; after('Renamed'); }); };
  app.actions.scUpdate = (t) => { const q = scen(t.getAttribute('data-id')); if (!q) return; app.modal({ title: 'Overwrite "' + q.name + '" with the current inputs?', body: '<p class="muted">The saved inputs of this scenario are replaced.</p>', actions: [{ label: 'Cancel' }, { label: 'Overwrite', kind: 'danger', fn: () => { q.state = WL.core.clone(app.s); q.savedAt = new Date().toISOString(); after('Scenario updated'); } }] }); };
  app.actions.scDelete = (t) => { const q = scen(t.getAttribute('data-id')); if (!q) return; app.modal({ title: 'Delete "' + q.name + '"?', body: '<p class="muted">This cannot be undone.</p>', actions: [{ label: 'Cancel' }, { label: 'Delete', kind: 'danger', fn: () => { app.doc.scenarios = app.doc.scenarios.filter((z) => z.id !== q.id); after('Scenario deleted'); } }] }); };
  app.actions.csvScenarios = () => { const rows = scenarioRows(); ui.download('wealthlens_scenarios.csv', ui.csv([['Scenario', 'Region', 'HomePrice', 'RatePct', 'HorizonYears', 'MonthlyPI', 'CashToBuy', 'NetWorthMortgage', 'NetWorthCash', 'NetWorthRent', 'Winner', 'Margin', 'FIAge', 'NetWorthAtRetirement']].concat(rows.map((r) => [r.name, r.q.country + '-' + r.q.region, r.q.homePrice, r.q.rate, r.q.horizon, r.q.monthlyPI, r.q.upfront, r.q.nwMortgage, r.q.nwCash, r.q.nwRent, r.q.winner, r.q.margin, r.q.fiAge, r.q.nwAtRetirement]))), 'text/csv'); app.toast('Scenarios exported'); };
  function scenarioRows() { return app.memo('scRows', () => [{ id: '', name: 'Current inputs', savedAt: '', q: m.scenarioSummary(app.s), state: app.s }].concat(app.doc.scenarios.map((z) => ({ id: z.id, name: z.name, savedAt: z.savedAt, q: m.scenarioSummary(z.state), state: z.state })))); }
  WL.scenarioRows = scenarioRows;

  app.register({
    id: 'scenarios', group: 'Wealth', title: 'Scenario Analysis',
    layout(x) {
      const tab = x.tab('assume');
      let body;
      if (tab === 'stress') body = '<div class="card"><div class="card-h"><h2 class="card-t">Stress settings</h2></div>' + ui.fields(['shockYear', 'jobLossMonths', 'incomeCutPct', 'repairShock'], 'four') + '</div><div class="stack" id="scOut"></div>';
      else body = '<div class="stack" id="scOut"></div>';
      return ui.head('Scenario analysis', 'See how sensitive the answers are: shift the market assumptions, apply shocks through the real engine, and save complete sets of inputs to compare.', '<button class="btn primary" data-act="scSave">Save current inputs</button>') +
        ui.tabs('scenarios', [['assume', 'Market scenarios'], ['stress', 'Stress tests'], ['saved', 'Saved scenarios (' + app.doc.scenarios.length + ')']], tab) + '<div class="stack">' + body + '</div>';
    },
    update(x) {
      const s = x.s, $ = x.$, $c = x.$c, tab = x.tab('assume');
      let h = '';
      const delta = (v, base) => { const d = v - base; return { html: esc($(v)) + (Math.abs(d) >= 1 ? '<span class="sub">' + (d >= 0 ? '+' : '−') + esc($c(Math.abs(d))) + '</span>' : '') }; };
      if (tab === 'assume') {
        const runs = app.memo('scAssume', () => Object.keys(m.SCENARIO_DELTAS).map((k) => { const st = m.applyScenario(s, k); return { k, label: m.SCENARIO_DELTAS[k].label, st, p: m.parity(st), w: m.wealth(st) }; }));
        const row = (label, f) => [label].concat(runs.map(f));
        const cols = [{ h: '' }].concat(runs.map((r) => ({ h: r.label + (r.k === 'moderate' ? ' (your inputs)' : ''), n: 1 })));
        h += ui.card('Assumptions in each scenario', ui.table(cols, [row('Investment return', (r) => F.pct(r.st.stockReturnPct, 1)), row('Home appreciation', (r) => F.pct(r.st.homeApprecPct, 1)), row('Inflation', (r) => F.pct(r.st.inflationPct, 1)), row('Rent growth', (r) => F.pct(r.st.rentGrowthPct, 1)), row('Rate at renewal', (r) => F.pct(r.st.renewalRatePct, 2)), row('Income growth', (r) => F.pct(r.st.incomeGrowthPct, 1))]), { sub: 'Conservative and optimistic are fixed shifts from your own inputs; for a fully custom case, change the inputs and save a scenario' });
        const strat = runs[1].p.strategies;
        h += ui.card('Rent vs buy after ' + runs[1].p.horizon + ' years', ui.table(cols, strat.map((st, i) => row(st.label, (r) => $(r.p.strategies[i] ? r.p.strategies[i].final.netWorth : NaN))).concat([{ cls: 'total', cells: row('Winner', (r) => (r.p.winner ? r.p.winner.label + ' by ' + $c(r.p.margin) : '—')) }])) + div('scBars'), { sub: 'After-tax net worth, equal capital and monthly budget' });
        h += ui.card('Wealth and retirement', ui.table(cols, [row('Financially independent', (r) => ageTxt(r.w.fiAge)), row('Net worth at retirement', (r) => $(r.w.atRetirement ? r.w.atRetirement.netWorth : 0)), row("…in today's dollars", (r) => $(r.w.atRetirement ? r.w.atRetirement.netWorthReal : 0)), row('Net worth at ' + runs[1].w.end.age, (r) => $(r.w.end.netWorth)), row('Money lasts', (r) => (r.w.depletedAge === null ? 'Past ' + r.w.end.age : 'To age ' + r.w.depletedAge))]), { sub: 'On your selected housing path' });
        app.fill('scOut', h);
        C.columns(el('scBars'), { labels: runs.map((r) => r.label), series: strat.map((st, i) => ({ name: st.label, color: ui.stratColor(st.id), values: runs.map((r) => (r.p.strategies[i] ? r.p.strategies[i].final.netWorth : 0)) })), fmt: $, axisFmt: $c, height: 240 });
      } else if (tab === 'stress') {
        const runs = app.memo('scStress', () => m.SHOCKS.map((d) => m.stress(s, d.key)));
        const base = runs[0].base, wb = runs[0].wealthBase;
        h += ui.note('Each test re-runs the full engine with the shock applied in <b>year ' + runs[0].year + '</b> — these are not rule-of-thumb adjustments. Changes are shown against the baseline underneath each figure.');
        h += ui.card('Rent vs buy under stress', ui.table([{ h: 'Shock' }].concat(base.strategies.map((st) => ({ h: st.label, n: 1 }))).concat([{ h: 'Winner' }]),
          [{ cls: 'hl', cells: ['Baseline (no shock)'].concat(base.strategies.map((st) => $(st.final.netWorth))).concat([base.winner ? base.winner.label : '—']) }].concat(runs.map((r) => {
            const cmpBase = r.base;
            return [{ html: '<b>' + esc(r.def.label) + '</b><span class="sub">' + esc(r.def.desc) + (r.baseHorizonNote ? ' Compared with the baseline at year ' + r.shocked.horizon + '.' : '') + '</span>' }].concat(r.shocked.strategies.map((st, i) => delta(st.final.netWorth, cmpBase.strategies[i].final.netWorth))).concat([{ html: esc(r.shocked.winner ? r.shocked.winner.label : '—') + (r.shocked.winner && cmpBase.winner && r.shocked.winner.id !== cmpBase.winner.id ? ' <span class="badge warn">changed</span>' : '') + (r.shocked.anyShortfall ? ' <span class="badge bad">shortfall</span>' : '') }]);
          }))), { sub: 'After-tax net worth at the end of the ' + base.horizon + '-year horizon' });
        if (base.budgetMode === 'auto') h += ui.note('<b>Why a shock to owners can raise the renter\'s result.</b> The comparison keeps monthly spending equal. When a shock makes owning cost more (higher rates, a repair), the shared budget rises to cover it, and the strategies that do not face the cost invest that amount instead. To hold spending constant, set a fixed monthly budget on the Rent vs Buy page — a strategy that cannot afford its costs then shows a shortfall.');
        h += ui.card('Your wealth plan under stress', ui.table([{ h: 'Shock' }, { h: 'FI age', n: 1 }, { h: 'Net worth at retirement', n: 1 }, { h: 'Net worth at ' + wb.end.age, n: 1 }, { h: 'Money lasts', n: 1 }],
          [{ cls: 'hl', cells: ['Baseline (no shock)', wb.fiAge === null ? '—' : String(wb.fiAge), $(wb.atRetirement ? wb.atRetirement.netWorth : 0), $(wb.end.netWorth), wb.depletedAge === null ? 'Past ' + wb.end.age : 'To ' + wb.depletedAge] }].concat(runs.filter((r) => r.key !== 'sale' && r.key !== 'payoff').map((r) => { const w = r.wealthShocked; return [r.def.label, w.fiAge === null ? '—' : String(w.fiAge), delta(w.atRetirement ? w.atRetirement.netWorth : 0, wb.atRetirement ? wb.atRetirement.netWorth : 0), delta(w.end.netWorth, wb.end.netWorth), w.depletedAge === null ? 'Past ' + w.end.age : 'To ' + w.depletedAge]; }))), { sub: 'On your selected housing path. Early sale and early repayment apply only to the rent-vs-buy comparison.' });
        h += ui.note('For stress tests through real market history — including the 2000–02 and 2008 crashes — use the <a href="#invest" data-nav="invest" data-nav-tab="backtest">historical backtest</a>.');
        app.fill('scOut', h);
      } else {
        const rows = scenarioRows();
        if (rows.length === 1) h += ui.note('No saved scenarios yet. Use <b>Save current inputs</b> to keep this set of inputs, change something, and save again to compare them side by side.');
        const btn = (act, id, label, kind) => '<button class="btn sm ' + (kind || '') + '" data-act="' + act + '" data-id="' + esc(id) + '">' + label + '</button>';
        h += ui.card('Comparison', ui.table([{ h: 'Scenario' }, { h: 'Home price', n: 1 }, { h: 'Rate', n: 1 }, { h: 'Mortgage payment', n: 1 }, { h: 'Cash to buy', n: 1 }, { h: 'Buy (mortgage)', n: 1 }, { h: 'Buy (cash)', n: 1 }, { h: 'Rent & invest', n: 1 }, { h: 'Winner' }, { h: 'FI age', n: 1 }, { h: '' }],
          rows.map((r) => ({ cls: r.id ? '' : 'hl', cells: [{ text: r.name, sub: (R.region(r.q.country, r.q.region).name) + (r.savedAt ? ' · saved ' + r.savedAt.slice(0, 10) : '') }, F.money(r.q.homePrice, r.q.country), F.pct(r.q.rate, 2), F.money(r.q.monthlyPI, r.q.country), F.money(r.q.upfront, r.q.country), r.q.nwMortgage === null ? '—' : F.compact(r.q.nwMortgage, r.q.country), r.q.nwCash === null ? '—' : F.compact(r.q.nwCash, r.q.country), r.q.nwRent === null ? '—' : F.compact(r.q.nwRent, r.q.country), r.q.winner + ' (' + r.q.horizon + ' yrs)', r.q.fiAge === null ? '—' : String(r.q.fiAge),
            { html: r.id ? '<span style="display:inline-flex;gap:4px;flex-wrap:wrap">' + btn('scLoad', r.id, 'Load', 'primary') + btn('scDup', r.id, 'Duplicate') + btn('scRename', r.id, 'Rename') + btn('scUpdate', r.id, 'Update') + btn('scDelete', r.id, 'Delete', 'ghost') + '</span>' : '' }] }))), { sub: 'Results are recalculated live from each scenario\'s saved inputs with the current rules', tools: '<button class="btn sm" data-act="csvScenarios">Download CSV</button>' });
        if (rows.length > 1) h += ui.card('After-tax net worth by scenario', div('scSavedBars'), { sub: 'End of each scenario\'s own horizon' });
        app.fill('scOut', h);
        if (rows.length > 1) C.columns(el('scSavedBars'), { labels: rows.map((r) => r.name), series: [['nwMortgage', 'Buy with mortgage', 's1'], ['nwCash', 'Buy with cash', 's2'], ['nwRent', 'Rent & invest', 's3']].map((d) => ({ name: d[1], color: d[2], values: rows.map((r) => r.q[d[0]] || 0) })), fmt: $, axisFmt: $c, height: 260 });
      }
    }
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
