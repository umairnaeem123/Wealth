/* WealthLens — printable report (browser print → "Save as PDF"). Built from the same engine results as the pages. */
(function (root) {
  'use strict';
  const WL = root.WL, app = WL.app, ui = WL.ui, F = WL.fmt, m = WL.model, R = WL.rules, C = WL.charts, esc = F.esc;
  const { num, pos, bool } = WL.core;

  /** Fill #print-root with the report and draw its charts. Returns the host element. */
  function build() {
    const s = app.s, $ = (v, d) => app.$(v, d), $c = (v) => app.$c(v), host = document.getElementById('print-root');
    const fin = app.calc('finances'), mp = app.calc('mortgagePlan'), p = app.calc('parity'), inv = app.calc('investment'), w = m.wealth(m.applyScenario(s, s.wealthScenario)), costs = app.calc('costs');
    const reg = R.region(s.country, s.region), cn = R.country(s.country), meta = R.get().meta, b = fin.balance, pu = mp.purchase, sc = mp.schedule;
    const kv = (rows) => '<dl class="kv">' + rows.map((r) => '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>').join('') + '</dl>';
    const T = (cols, rows) => ui.table(cols, rows);
    const N = (h) => ({ h, n: 1 });
    let h = '<div class="rp"><h1>WealthLens report</h1><p class="muted">' + esc(reg.name + ', ' + cn.name) + ' · prepared ' + esc(new Date().toLocaleDateString()) + ' · rules ' + esc(meta.rulesVersion) + ' (tax year ' + esc(meta.taxYear[s.country]) + ')' + (app.doc.sample ? ' · <b>SAMPLE DATA</b>' : '') + '</p>';

    h += '<section><h2>1. Financial profile</h2><div class="cols"><div>' + kv([['Age / planned retirement', num(s.currAge) + ' / ' + num(s.retireAge)], ['Gross income', $(fin.grossAnnual) + ' / yr'], ['Take-home pay', $(fin.netMonthly) + ' / mo'], ['Spending incl. housing', $(fin.expensesMonthly) + ' / mo'], ['Monthly surplus', $(fin.surplusMonthly)], ['Savings rate', F.pct(fin.savingsRatePct, 1)], ['Emergency fund', F.number(fin.emergencyMonths, 1) + ' months']]) + '</div><div>' +
      kv([['Cash', $(b.cash)], ['Investments (taxable)', $(b.taxable)], [ui.label('registeredAccounts'), $(b.registered)], ['Other assets', $(b.other)], ['Home', $(b.home)], ['Mortgage', $(-b.mortgage)], ['Other debts', $(-b.debts)], ['Net worth', $(b.netWorth)]]) + '</div></div></section>';

    h += '<section><h2>2. Assumptions</h2><div class="cols"><div>' + kv([['Home price', $(s.homePrice)], ['Deposit (mortgage strategy)', F.pct(s.downPaymentPct, 1)], ['Deposit (cash strategy)', F.pct(s.cashStrategyDownPct, 1)], ['Mortgage rate', F.pct(s.mortgageRate, 2) + ' ' + s.rateType], ['Rate at renewal', F.pct(s.renewalRatePct, 2)], ['Amortisation', num(s.amortYears) + ' years'], ['Rent', $(s.monthlyRent) + ' / mo'], ['Rent growth', F.pct(s.rentGrowthPct, 1)]]) + '</div><div>' +
      kv([['Home appreciation', F.pct(s.homeApprecPct, 1)], ['Investment return', F.pct(s.stockReturnPct, 1)], ['of which dividends', F.pct(s.divYieldPct, 1)], ['Investment fees', F.pct(s.investFeePct, 2)], ['Inflation', F.pct(s.inflationPct, 1)], ['Marginal tax rate', F.pct(s.marginalTaxRate, 1)], ['Tax-sheltered share of investments', F.pct(s.shelteredPct, 0)], ['Selling costs', F.pct(s.sellingCostPct, 1)]]) + '</div></div></section>';

    h += '<section><h2>3. Mortgage</h2>' + (pu.eligible ? '' : '<p><b>Not permitted:</b> ' + esc(pu.reason) + '</p>') + '<div class="cols"><div>' + kv([['Loan', $(pu.loan)], ['Payment (' + sc.freqLabel + ')', $(sc.payment, 2)], ['Monthly equivalent', $(mp.monthlyPI, 2)], ['Total monthly cost of owning', $(mp.totalMonthly)], ['Total interest', $(sc.totalInterest)], ['Paid off in', F.years(sc.payoffYears)], ['Balance at end of term', $(sc.balanceAtTerm)]]) + '</div><div>' +
      kv([['Deposit', $(pu.down)], [reg.transfer.label || 'Transfer tax', $(pu.transfer.tax)], ['Mortgage insurance (added to loan)', $(pu.insurance.premium)], ['Other closing costs', $(pu.closing - pu.transfer.tax)], ['Grants', $(-pu.grant.amount)], ['Cash needed to buy', $(pu.upfront)], ['Stress-test rate', F.pct(mp.affordability.stressRate, 2)], [s.country === 'CA' ? 'GDS / TDS' : 'Debt-to-income', s.country === 'CA' ? F.pct(mp.affordability.gds, 1) + ' / ' + F.pct(mp.affordability.tds, 1) : F.number(mp.affordability.dti, 1) + '×']]) + '</div></div>' +
      '<h3>Monthly cost of owning (year 1)</h3>' + T([{ h: 'Item' }, N('Per month'), N('Per year')], costs.ongoing.filter((r) => r.amount > 0).map((r) => [r.label, $(r.amount), $(r.amount * 12)]).concat([{ cls: 'total', cells: ['Total', $(costs.ongoingTotal), $(costs.ongoingTotal * 12)] }])) + '</section>';

    h += '<section class="pb"><h2>4. Rent vs buy vs cash — ' + p.horizon + ' years</h2><p>Every strategy starts with ' + esc($(p.W0)) + ' and spends the same amount on housing plus investing each month; whoever pays less for housing invests the difference. ' + esc(p.winner ? p.winner.label + ' finishes ahead by ' + $(p.margin) + ' in after-tax net worth.' : '') + (p.capitalGap > 0 ? ' The comparison assumes ' + esc($(p.capitalGap)) + ' more starting capital than the cash in the profile.' : '') + (p.anyShortfall ? ' <b>At least one strategy cannot fund the budget in some years.</b>' : '') + '</p>' +
      T([{ h: 'Strategy' }, N('Cash at purchase'), N('Invested day 1'), N('Housing cost / mo (yr 1)'), N('Home equity'), N('Portfolio after tax'), N('Net worth'), N("Today's dollars")], p.strategies.map((st) => ({ cls: p.winner && st.id === p.winner.id ? 'hl' : '', cells: [st.label + (st.eligible ? '' : ' (not permitted)'), $(st.upfront), $(st.day1Invested), $(st.first.outMo), $(st.final.equity), $(st.final.portfolioAfterTax), $(st.final.netWorth), $(st.final.netWorthReal)] }))) +
      '<div class="chart" id="rpRvb"></div><h3>Net worth by year</h3>' + T([{ h: 'Year' }].concat(p.strategies.map((st) => N(st.label))), p.strategies[0].rows.filter((r) => r.year % (p.horizon > 15 ? 5 : 1) === 0 || r.year === p.horizon).map((r) => [String(r.year)].concat(p.strategies.map((st) => { const q = st.rows.find((z) => z.year === r.year); return q ? $(q.netWorth) : '—'; })))) + '</section>';

    h += '<section><h2>5. Investment projection — ' + num(s.invYears) + ' years</h2><div class="cols"><div>' + kv([['Starting amount', $(s.invInitial)], ['Monthly contribution', $(s.invMonthly)], ['Contribution growth', F.pct(s.invContribGrowthPct, 1)], ['Dividends', bool(s.invDrip) ? 'Reinvested' : 'Held as cash'], ['Total contributed', $(inv.totalContributed)]]) + '</div><div>' +
      kv([['Value at the end', $(inv.endValue)], ['After tax if sold', $(inv.endAfterTax)], ["In today's dollars", $(inv.endReal)], ['Dividend tax paid', $(inv.dividendTaxTotal)], ['Return (IRR after tax)', inv.irrAfterTaxPct === null ? '—' : F.pct(inv.irrAfterTaxPct, 2)]]) + '</div></div></section>';

    h += '<section><h2>6. Net worth projection</h2><p>Housing path: ' + esc(({ current: 'stay as now', buy: 'buy with a mortgage', cash: 'buy with cash / large deposit', rent: 'rent and invest' })[s.wealthHousing] || '') + ' · ' + esc(m.SCENARIO_DELTAS[s.wealthScenario].label) + ' market scenario · financially independent: ' + esc(w.fiAge === null ? 'not reached' : 'age ' + w.fiAge) + ' · money lasts: ' + esc(w.depletedAge === null ? 'past age ' + w.end.age : 'to age ' + w.depletedAge) + '.</p><div class="chart" id="rpWealth"></div>' +
      T([{ h: 'Age' }, N('Investments'), N('Home equity'), N('Mortgage'), N('Net worth'), N("Today's dollars"), N('FI progress')], w.milestones.map((q) => [String(q.age), $(q.portfolio), $(q.homeEquity), $(q.mortgage), $(q.netWorth), $(q.netWorthReal), F.pct(q.fiPct, 0)])) + '</section>';

    const rows = WL.scenarioRows ? WL.scenarioRows() : [];
    const runs = Object.keys(m.SCENARIO_DELTAS).map((k) => { const st = m.applyScenario(s, k); return { label: m.SCENARIO_DELTAS[k].label, p: m.parity(st), w: m.wealth(st) }; });
    h += '<section><h2>7. Scenario comparison</h2><h3>Market scenarios</h3>' + T([{ h: '' }].concat(runs.map((r) => N(r.label))), p.strategies.map((st, i) => [st.label].concat(runs.map((r) => (r.p.strategies[i] ? $(r.p.strategies[i].final.netWorth) : '—')))).concat([['Winner'].concat(runs.map((r) => (r.p.winner ? r.p.winner.label : '—'))), ['Financially independent'].concat(runs.map((r) => (r.w.fiAge === null ? 'Not reached' : 'Age ' + r.w.fiAge)))])) +
      (rows.length > 1 ? '<h3>Saved scenarios</h3>' + T([{ h: 'Scenario' }, N('Home price'), N('Rate'), N('Buy (mortgage)'), N('Buy (cash)'), N('Rent & invest'), { h: 'Winner' }, N('FI age')], rows.map((r) => [r.name, F.money(r.q.homePrice, r.q.country), F.pct(r.q.rate, 2), r.q.nwMortgage === null ? '—' : F.money(r.q.nwMortgage, r.q.country), r.q.nwCash === null ? '—' : F.money(r.q.nwCash, r.q.country), r.q.nwRent === null ? '—' : F.money(r.q.nwRent, r.q.country), r.q.winner, r.q.fiAge === null ? '—' : String(r.q.fiAge)])) : '') + '</section>';

    h += '<p class="disc"><b>Important.</b> This report is an estimate produced from the assumptions listed above and from tax and lending rules (version ' + esc(meta.rulesVersion) + ', updated ' + esc(meta.lastUpdated) + ') that change over time and may not have been re-verified. Projections are not predictions or guarantees: actual returns, rates, prices and taxes will differ. Transfer taxes, grants, mortgage insurance and affordability tests are simplified; lender approval depends on a full application. This is not financial, tax, mortgage or legal advice. Confirm figures with official sources and a licensed professional before acting.</p></div>';
    document.documentElement.setAttribute('data-theme', 'light');   // the report is always printed dark-on-white
    host.innerHTML = h;
    C.line(document.getElementById('rpRvb'), { width: 700, height: 230, labels: p.strategies[0].rows.map((r) => String(r.year)), xTitle: 'Year', series: p.strategies.map((st) => ({ name: st.label, color: ui.stratColor(st.id), values: st.rows.map((r) => r.netWorth) })), fmt: $, axisFmt: $c, table: false });
    C.line(document.getElementById('rpWealth'), { width: 700, height: 230, labels: w.rows.map((q) => String(q.age)), xTitle: 'Age', series: [{ name: 'Net worth', color: 's1', values: w.rows.map((q) => q.netWorth) }, { name: 'Investments', color: 's3', values: w.rows.map((q) => q.portfolio) }, { name: 'Home equity', color: 's2', values: w.rows.map((q) => q.homeEquity) }], fmt: $, axisFmt: $c, table: false });
    return host;
  }

  function print() {
    let host;
    try { host = build(); } catch (e) { app.errors = (app.errors || []).concat(['report: ' + (e && e.stack || e)]); app.theme(); app.toast('The report could not be built: ' + String(e && e.message || e)); return; }
    document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); host.innerHTML = ''; app.theme(); root.removeEventListener('afterprint', done); };
    root.addEventListener('afterprint', done);
    setTimeout(() => root.print(), 50);
  }
  WL.report = { build, print };
  app.actions.report = () => app.modal({ title: 'PDF report', body: '<p class="muted">Your browser\'s print dialog will open. Choose <b>Save as PDF</b> as the destination. The report contains your financial details — store it privately.</p>', actions: [{ label: 'Cancel' }, { label: 'Open print dialog', kind: 'primary', fn: print }] });
})(typeof globalThis !== 'undefined' ? globalThis : this);
