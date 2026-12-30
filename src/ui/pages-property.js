/* WealthLens UI — pages: Ownership Costs & Solar, Mortgage Optimisation, Stocks vs Real Estate, Investment Property. */
(function (root) {
  'use strict';
  const WL = root.WL, app = WL.app, ui = WL.ui, F = WL.fmt, m = WL.model, R = WL.rules, C = WL.charts, I = WL.invest, esc = F.esc;
  const { num, pos, bool } = WL.core;
  const div = (id, cls) => '<div id="' + id + '"' + (cls ? ' class="' + cls + '"' : '') + '></div>';
  const el = (id) => document.getElementById(id);

  // ================================================================== Ownership costs & solar
  app.register({
    id: 'costs', group: 'Property decisions', title: 'Property Ownership Costs', nav: 'Ownership Costs & Solar',
    layout(x) {
      const tab = x.tab('costs');
      const left = tab === 'solar'
        ? ui.fields(['#Your electricity', 'elecUseKwh', 'elecRate', 'elecRateGrowthPct', 'feedInTariff', '#Solar system', 'solarKw', 'solarYield', 'solarCost', 'solarRebate', 'selfUsePct', 'solarMaint', ['solarLifeYears', { wide: true }], '#Battery', 'batteryKwh', 'batteryCost', ['batteryLifeYears', { wide: true }]])
        : ui.fields(['#Upfront', 'legalFee', 'inspectionFee', 'valuationFee', 'registrationFee', 'movingCost', 'initialRepairs', '#Ongoing', 'annualPropTax', 'propTaxGrowthPct', 'annualInsurance', 'insuranceGrowthPct', 'maintPct', 'monthlyStrata',
          '#Utilities (monthly)', 'utilElectricity', 'utilGas', 'utilWater', 'utilWaste', 'utilSewer', 'utilInternet', '#Other (monthly)', 'costLandscaping', 'costSolarMaint', ['costOther', { wide: true }], '#Unexpected repairs', 'repairAmount', 'repairYear', '#When you sell', 'sellingCostPct', 'sellLegalFee', ['dischargeFee', { wide: true }]]);
      return ui.head('Property ownership costs', 'Everything it costs to buy, run and eventually sell the home — the same figures feed the rent-vs-buy comparison.', '<button class="btn" data-nav="mortgage">Edit price and loan</button>') +
        ui.tabs('costs', [['costs', 'Buying, running and selling'], ['solar', 'Solar calculator']], tab) +
        '<div class="split"><div class="card sticky"><div class="card-h"><h2 class="card-t">' + (tab === 'solar' ? 'Solar inputs' : 'Cost inputs') + '</h2>' + (tab === 'solar' ? ui.estimate() : '') + '</div>' + left + '</div><div class="stack" id="costOut"></div></div>';
    },
    update(x) {
      const s = x.s, $ = x.$, $c = x.$c, tab = x.tab('costs');
      let h = '';
      if (tab === 'costs') {
        const c = x.calc('costs'), p = x.calc('parity');
        h += '<div class="grid g4">' + ui.kpi('Cash needed to buy', $(c.upfrontTotal), 'Deposit + taxes + fees', { accent: true }) + ui.kpi('Monthly cost of owning', $(c.ongoingTotal), 'Mortgage ' + $c(c.monthlyPI) + ' + running ' + $c(c.carrying)) + ui.kpi('Running costs a year', $(c.carrying * 12), F.pct(WL.core.div(c.carrying * 12, pos(s.homePrice)) * 100, 2) + ' of the home value') + ui.kpi('Cost to sell in year ' + c.exitYears, $(c.exitTotal), 'On a projected value of ' + $c(c.futureValue)) + '</div>';
        if (!c.purchase.eligible) h += ui.note('<b>Not permitted:</b> ' + esc(c.purchase.reason) + '.', 'bad');
        h += '<div class="grid g2">' + ui.card('Upfront costs', ui.table([{ h: 'Item' }, { h: 'Amount', n: 1 }, { h: 'Basis' }], c.upfront.filter((r) => r.amount !== 0 || /Deposit|tax|duty|fee/i.test(r.label)).map((r) => [r.label, $(r.amount), r.note]).concat([{ cls: 'total', cells: ['Total cash at purchase', $(c.upfrontTotal), ''] }]).concat(c.financed.map((r) => [r.label, $(r.amount), r.note]))), { sub: 'Paid in cash on or before settlement' }) +
          ui.card('Monthly cost breakdown', div('costBars'), { sub: 'Year 1' }) + '</div>';
        const groups = {}; c.ongoing.forEach((r) => { (groups[r.group] = groups[r.group] || []).push(r); });
        const rows = [];
        Object.keys(groups).forEach((g) => groups[g].filter((r) => r.amount > 0 || g === 'Mortgage').forEach((r) => rows.push([r.label, g, $(r.amount), $(r.amount * 12), F.pct(WL.core.div(r.amount, c.ongoingTotal) * 100, 0)])));
        rows.push({ cls: 'total', cells: ['Total', '', $(c.ongoingTotal), $(c.ongoingTotal * 12), '100%'] });
        h += ui.card('Ongoing costs', ui.table([{ h: 'Item' }, { h: 'Group' }, { h: 'Per month', n: 1 }, { h: 'Per year', n: 1 }, { h: 'Share', n: 1 }], rows), { sub: 'Maintenance is charged on the current value, so it rises as the home appreciates' });
        h += '<div class="grid g2">' + ui.card('Exit costs', ui.table([{ h: 'Item' }, { h: 'Amount', n: 1 }, { h: 'Basis' }], c.exit.map((r) => [r.label, $(r.amount), r.note]).concat([{ cls: 'total', cells: ['Total', $(c.exitTotal), ''] }])), { sub: 'If you sell after ' + c.exitYears + ' years (the rent-vs-buy horizon)' }) +
          ui.card('Monthly housing cost over time', div('costPath'), { sub: 'Owner costs rise with tax, insurance and the home value; rent rises with rent growth' }) + '</div>';
        app.fill('costOut', h);
        const g2 = {}; c.ongoing.forEach((r) => (g2[r.group] = (g2[r.group] || 0) + r.amount));
        C.hbars(el('costBars'), { items: Object.keys(g2).map((k, i) => ({ label: k, value: g2[k], color: ['s1', 's2', 's3', 's4'][i % 4] })), fmt: $ });
        C.line(el('costPath'), { labels: p.strategies[0].rows.slice(1).map((r) => String(r.year)), xTitle: 'Year', series: p.strategies.map((st) => ({ name: st.label, color: ui.stratColor(st.id), values: st.rows.slice(1).map((r) => r.outMo) })), fmt: $, axisFmt: $c, height: 240 });
      } else {
        const r = x.calc('solar'), cols = [r.none, r.solar, r.battery];
        const pb = (v) => (v === null ? 'Never, within ' + r.life + ' yrs' : F.years(v));
        h += '<div class="grid g3">' + ui.kpi('Solar: payback', pb(r.solar.paybackYears), 'Saves ' + $(r.solar.year1Saving) + ' in year 1', { accent: true }) + ui.kpi('Solar + battery: payback', pb(r.battery.paybackYears), 'Saves ' + $(r.battery.year1Saving) + ' in year 1') + ui.kpi('Annual generation', F.number(r.generationYear1) + ' kWh', num(s.solarKw) + ' kW × ' + F.number(s.solarYield) + ' kWh per kW') + '</div>';
        const row = (label, f) => [label].concat(cols.map(f));
        h += ui.card('Three ways to power the home', ui.table([{ h: '' }, { h: 'No solar', n: 1 }, { h: 'Solar', n: 1 }, { h: 'Solar + battery', n: 1 }], [
          row('Installation cost after rebates', (c) => $(c.upfront)), row('Electricity bill, year 1', (c) => $(c.year1Bill)), row('Saving, year 1', (c) => $(c.year1Saving)),
          row('Grid exports, year 1', (c) => F.number(c.rows[0].exported) + ' kWh'), row('Used at home from solar, year 1', (c) => F.number(c.rows[0].selfUse) + ' kWh'),
          row('Payback period', (c) => (c.upfront > 0 ? pb(c.paybackYears) : '—')), row('Return on the investment (IRR)', (c) => (c.irrPct === null ? '—' : F.pct(c.irrPct, 1))),
          row(r.life + '-year electricity cost', (c) => $(c.lifetimeBill)), { cls: 'total', cells: row(r.life + '-year net benefit', (c) => $(c.lifetimeNet)) }, row('Net present value (discounted at inflation)', (c) => $(c.npv))]));
        h += ui.card('Cumulative net benefit', div('solarLine'), { sub: 'Savings minus installation cost; crossing zero is the payback point' });
        h += ui.note('<b>Static estimates.</b> Installation prices, yields, tariffs and self-consumption are your inputs — the sample values are placeholders, not quotes. The battery model shifts exported solar into evening use at 90% efficiency, up to 300 cycles a year, and stops at the end of the battery life. Panel output falls 0.5% a year. Get local quotes and your retailer\'s actual tariff.', 'warn');
        app.fill('costOut', h);
        C.line(el('solarLine'), { labels: r.solar.rows.map((q) => String(q.year)), xTitle: 'Year', series: [{ name: 'Solar', color: 's1', values: r.solar.rows.map((q) => q.cumulative) }, { name: 'Solar + battery', color: 's2', values: r.battery.rows.map((q) => q.cumulative) }], fmt: $, axisFmt: $c, ref: { value: 0, label: 'Break-even' } });
      }
    }
  });

  // ================================================================== Mortgage optimisation
  app.register({
    id: 'optimise', group: 'Property decisions', title: 'Mortgage Optimisation',
    layout(x) {
      const s = x.s, tab = x.tab('extra');
      const src = ui.fields([['optSource', { wide: true }]].concat(s.optSource === 'custom' ? ['optBalance', 'optRate', ['optYearsLeft', { wide: true }]] : []).concat(s.optSource === 'current' ? ['currentMortgageBalance', 'currentMortgageRate', ['currentMortgageYearsLeft', { wide: true }]] : []));
      const specific = { extra: ['#Extra money', ['optExtraMo', { wide: true }], 'optLumpSum', 'optHorizon', '#Investing instead', ['stockReturnPct', { slider: false }], 'divYieldPct', 'investFeePct', 'shelteredPct'], refi: ['#New loan', 'refiNewRate', 'refiCosts', ['refiHorizon', { wide: true }]], fixvar: ['#Variable alternative', 'varRatePct', 'varChangePct', ['termYears', { wide: true }]], amort: ['#Alternative', ['altAmortYears', { wide: true }], '#Investing the difference', ['stockReturnPct', { slider: false }], 'divYieldPct'] }[tab];
      return ui.head('Mortgage optimisation', 'Should spare money go to the mortgage or to investments? Is refinancing worth the cost? Each comparison keeps total spending equal so the answer is fair.', '') +
        ui.tabs('optimise', [['extra', 'Extra payments vs investing'], ['refi', 'Refinance'], ['fixvar', 'Fixed vs variable'], ['amort', 'Shorter vs longer']], tab) +
        '<div class="split"><div class="card sticky"><div class="card-h"><h2 class="card-t">Mortgage</h2></div>' + src + div('optLoan') + ui.fields(specific) + '</div><div class="stack" id="optOut"></div></div>';
    },
    update(x) {
      const s = x.s, $ = x.$, $c = x.$c, tab = x.tab('extra'), o = x.calc('optimisation'), L = o.loan;
      app.fill('optLoan', '<dl class="kv" style="margin:12px 0 4px"><dt>Balance</dt><dd>' + esc($(L.balance)) + '</dd><dt>Rate</dt><dd>' + esc(F.pct(L.ratePct, 2)) + '</dd><dt>Years remaining</dt><dd>' + esc(F.number(L.yearsLeft, 0)) + '</dd></dl>');
      let h = '';
      if (L.balance <= 0 || L.yearsLeft <= 0) { app.fill('optOut', ui.note('There is no mortgage to analyse. ' + (s.optSource === 'current' ? 'Enter your current mortgage balance, rate and years remaining.' : 'Set a home price and deposit below 100% on the Mortgage page, or choose "Custom".'), 'warn')); return; }
      if (tab === 'extra') {
        const e = o.extra, win = { invest: 'Investing', prepay: 'Paying down the mortgage', tie: 'Neither — it is a tie' }[e.winner];
        h += '<div class="verdict"><div><div class="verdict-k">Better after ' + e.horizon + ' years, on these assumptions</div><div class="verdict-v">' + esc(win) + '</div><div class="verdict-s">' + esc(e.winner === 'tie' ? '' : 'Ahead by ' + $(Math.abs(e.advantageInvest)) + '. ') + 'Prepaying is a certain, tax-free ' + esc(F.pct(e.mortgageEffectivePct, 2)) + ' a year. Investing is expected to earn ' + esc(F.pct(num(s.stockReturnPct) - pos(s.investFeePct), 2)) + ' before tax — with risk.</div></div><div class="right"><div class="verdict-k">Monthly budget, both paths</div><div class="verdict-v">' + esc($(e.budget)) + '</div><div class="verdict-s">Payment ' + esc($(e.basePayment)) + ' + extra ' + esc($(s.optExtraMo)) + '</div></div></div>';
        h += '<div class="grid g4">' + ui.kpi('Interest saved by prepaying', $(e.interestSaved), 'vs the standard schedule') + ui.kpi('Time saved', F.years(e.yearsSaved), e.prepay.payoffYears ? 'Mortgage-free in ' + F.years(e.prepay.payoffYears) : 'Not paid off in the horizon') + ui.kpi('Prepay path: net position', $(e.prepay.netWorth), 'Portfolio ' + $c(e.prepay.endPortfolio) + ' − balance ' + $c(e.prepay.endBalance)) + ui.kpi('Invest path: net position', $(e.invest.netWorth), 'Portfolio ' + $c(e.invest.endPortfolio) + ' − balance ' + $c(e.invest.endBalance)) + '</div>';
        h += ui.card('Net position over time', div('optLine'), { sub: 'After-tax portfolio minus the remaining mortgage' });
        h += ui.note('<b>How it is kept fair.</b> Both paths spend ' + esc($(e.budget)) + ' every month for ' + e.horizon + ' years. On the prepay path the extra goes to the mortgage until it is gone, then the whole amount is invested. On the invest path the extra is invested from day one.' + (s.country === 'AU' ? ' <b>Offset account:</b> putting the extra into a 100% offset saves the same interest as prepaying while keeping the cash available — financially identical to the prepay path. A <b>redraw facility</b> is similar, but access can be restricted by the lender.' : ' <b>Canada:</b> check your prepayment privilege — most closed mortgages allow 10–20% of the original balance a year without penalty. Mortgage interest on your home is not tax-deductible.'));
        app.fill('optOut', h);
        C.line(el('optLine'), { labels: e.prepay.rows.map((r) => String(r.year)), xTitle: 'Year', series: [{ name: 'Pay down the mortgage', color: 's1', values: e.prepay.rows.map((r) => r.net) }, { name: 'Invest the extra', color: 's2', values: e.invest.rows.map((r) => r.net) }], fmt: $, axisFmt: $c });
      } else if (tab === 'refi') {
        const r = o.refi;
        h += '<div class="verdict"><div><div class="verdict-k">Refinancing to ' + esc(F.pct(s.refiNewRate, 2)) + '</div><div class="verdict-v">' + (r.worthIt ? 'Worth it over ' : 'Not worth it over ') + F.number(r.horizonMonths / 12, 0) + ' years</div><div class="verdict-s">Net benefit ' + esc($(r.netBenefit)) + ' after ' + esc($(s.refiCosts)) + ' of costs. ' + esc(r.breakEvenMonths === null ? 'The costs are not recovered within the period.' : 'Costs are recovered after ' + r.breakEvenMonths + ' months.') + '</div></div></div>';
        h += '<div class="grid g4">' + ui.kpi('Payment now', $(r.paymentCurrent), 'At ' + F.pct(L.ratePct, 2)) + ui.kpi('Payment after', $(r.paymentNew), (r.monthlySaving >= 0 ? 'Saves ' : 'Costs ') + $(Math.abs(r.monthlySaving)) + ' a month', { tone: r.monthlySaving >= 0 ? 'good' : 'bad' }) + ui.kpi('Interest saved', $(r.interestSaved), 'Over ' + r.horizonMonths + ' months') + ui.kpi('Break-even', r.breakEvenMonths === null ? 'Not reached' : r.breakEvenMonths + ' months', 'When savings exceed the cost') + '</div>';
        h += ui.card('Side by side', ui.table([{ h: '' }, { h: 'Keep current loan', n: 1 }, { h: 'Refinance', n: 1 }, { h: 'Difference', n: 1 }], [['Monthly payment', $(r.paymentCurrent), $(r.paymentNew), $(r.paymentNew - r.paymentCurrent)], ['Interest over the period', $(r.interestCurrent), $(r.interestNew), $(r.interestNew - r.interestCurrent)], ['Balance at the end', $(r.balanceCurrent), $(r.balanceNew), $(r.balanceNew - r.balanceCurrent)], ['Switching costs', $(0), $(s.refiCosts), $(s.refiCosts)], { cls: 'total', cells: ['Net benefit of refinancing', '', '', $(r.netBenefit)] }]));
        h += ui.note(s.country === 'CA' ? '<b>Penalty guide (Canada).</b> Three months of interest on this balance is about <b>' + esc($(r.threeMonthInterest)) + '</b> — the usual charge for breaking a variable-rate mortgage. Fixed-rate mortgages charge the greater of that or the interest-rate differential, which can be much larger. Ask your lender for the exact figure and enter it above.' : '<b>Costs (Australia).</b> Include the discharge fee, any new application or settlement fees, and break costs if you are leaving a fixed-rate loan early. If the new loan is above 80% of the value, LMI may apply again.', 'warn');
        app.fill('optOut', h);
      } else if (tab === 'fixvar') {
        const v = o.fixVar, win = { fixed: 'Fixed', variable: 'Variable', tie: 'A tie' }[v.winner];
        h += '<div class="verdict"><div><div class="verdict-k">Cheaper over the ' + v.termYears + '-year term, on your rate view</div><div class="verdict-v">' + esc(win) + '</div><div class="verdict-s">' + esc(v.winner === 'tie' ? '' : 'By ' + $(Math.abs(v.advantageVariable)) + '. ') + 'Variable path: ' + esc(v.variablePath.map((r) => F.pct(r, 2)).join(' → ')) + '</div></div></div>';
        h += ui.card('Over the term', ui.table([{ h: '' }, { h: 'Fixed at ' + F.pct(L.ratePct, 2), n: 1 }, { h: 'Variable from ' + F.pct(s.varRatePct, 2), n: 1 }], [['First payment', $(v.fixed.firstPayment), $(v.variable.firstPayment)], ['Last payment', $(v.fixed.lastPayment), $(v.variable.lastPayment)], ['Interest paid', $(v.fixed.interest), $(v.variable.interest)], ['Total paid', $(v.fixed.paid), $(v.variable.paid)], ['Balance at end of term', $(v.fixed.endBalance), $(v.variable.endBalance)], { cls: 'total', cells: ['Total paid + balance owing', $(v.fixed.paid + v.fixed.endBalance), $(v.variable.paid + v.variable.endBalance)] }]));
        h += ui.note('This compares one rate path that <b>you</b> chose — nobody knows where rates will go. Fixed buys certainty; variable usually starts lower and carries the risk. ' + (s.country === 'CA' ? 'Fixed is compounded semi-annually and variable monthly, as Canadian lenders do.' : 'Australian fixed loans usually limit extra repayments and have no offset account.'));
        app.fill('optOut', h);
      } else {
        const a = o.amort, e = a.result;
        h += '<div class="grid g4">' + ui.kpi(F.number(a.shortYears, 0) + '-year payment', $(a.payShort), 'Shorter loan') + ui.kpi(F.number(a.longYears, 0) + '-year payment', $(a.payLong), 'Longer loan') + ui.kpi('Difference', $(a.difference) + ' / mo', 'Invested on the longer path') + ui.kpi('Better after ' + e.horizon + ' years', { invest: 'Longer + invest', prepay: 'Shorter loan', tie: 'Tie' }[e.winner], 'By ' + $(Math.abs(e.advantageInvest)), { accent: true }) + '</div>';
        h += ui.card('Shorter loan vs longer loan with the difference invested', ui.table([{ h: '' }, { h: 'Shorter loan', n: 1 }, { h: 'Longer loan + invest', n: 1 }], [['Interest paid', $(e.prepay.interest), $(e.invest.interest)], ['Mortgage-free after', F.years(e.prepay.payoffYears), F.years(e.invest.payoffYears)], ['Portfolio after tax at year ' + e.horizon, $(e.prepay.endPortfolio), $(e.invest.endPortfolio)], { cls: 'total', cells: ['Net position', $(e.prepay.netWorth), $(e.invest.netWorth)] }]) + '<p class="small muted" style="margin-top:8px">Both paths pay ' + esc($(e.budget)) + ' a month for ' + e.horizon + ' years. The shorter loan frees its whole payment for investing once it is repaid.</p>');
        app.fill('optOut', h);
      }
    }
  });

  // ================================================================== Stocks vs real estate
  app.actions.useIndex = (t) => { const k = t.getAttribute('data-index'), st = I.historicalStats(k); app.patch({ stockReturnPct: Math.round(st.cagrPct * 10) / 10, divYieldPct: I.INDEXES[k].divYieldPct }); app.toast(I.INDEXES[k].name + ': ' + st.from + '–' + st.to + ' average applied (history, not a forecast)'); };
  app.register({
    id: 'invest', group: 'Investing', title: 'Stock Market vs Real Estate', nav: 'Stocks vs Real Estate',
    layout(x) {
      const tab = x.tab('plan');
      const left = tab === 'backtest' ? ui.fields(['btStartYear', 'btYears', ['btIndex', { wide: true }]]) + '<p class="small muted" style="margin-top:10px">Uses your home price, deposit, rent and costs from the rent-vs-buy page, replayed through actual yearly returns.</p>'
        : ui.fields(['#Contribution plan', 'invInitial', 'invContribGrowthPct', ['invMonthly', { wide: true }], ['invYears', { wide: true }], '#Returns', ['stockReturnPct', { wide: true }], 'divYieldPct', 'investFeePct', 'inflationPct', 'invDrip', '#Tax', 'marginalTaxRate', 'divTaxPct', 'shelteredPct', 'cgInclusionPct']) +
          '<div class="fsec" style="margin-top:14px">Use a historical average</div><div style="display:flex;gap:6px;flex-wrap:wrap">' + Object.keys(I.INDEXES).map((k) => '<button class="btn sm" data-act="useIndex" data-index="' + k + '">' + esc(I.INDEXES[k].name.split(' (')[0]) + ' ' + F.pct(I.historicalStats(k).cagrPct, 1) + '</button>').join('') + '</div><p class="small muted" style="margin-top:6px">1995–2024 compound return from the embedded dataset. History is not a forecast.</p>';
      return ui.head('Stock market vs real estate', 'Project an investment plan with dividends, tax and inflation, compare the major indices, and replay the rent-vs-buy decision through real market history.', '') +
        ui.tabs('invest', [['plan', 'Investment projection'], ['assets', 'Stocks vs property'], ['backtest', 'Historical backtest'], ['indices', 'Index history']], tab) +
        '<div class="split"><div class="card sticky"><div class="card-h"><h2 class="card-t">' + (tab === 'backtest' ? 'Backtest window' : 'Plan') + '</h2></div>' + left + '</div><div class="stack" id="invOut"></div></div>';
    },
    update(x) {
      const s = x.s, $ = x.$, $c = x.$c, tab = x.tab('plan');
      let h = '';
      const pc = (v, d) => (v === null ? '—' : F.pct(v, d === undefined ? 2 : d));
      if (tab === 'plan') {
        const p = x.calc('investment');
        h += '<div class="grid g4">' + ui.kpi('Portfolio after ' + num(s.invYears) + ' years', $(p.endValue), 'Before tax on sale', { accent: true }) + ui.kpi('After tax if sold', $(p.endAfterTax), 'Capital gains tax ' + $c(p.exitTax)) + ui.kpi("In today's dollars", $(p.endReal), 'After tax, inflation ' + F.pct(s.inflationPct)) + ui.kpi('You contributed', $(p.totalContributed), 'Growth ' + $c(p.gain)) +
          ui.kpi('Time-weighted return (CAGR)', pc(p.twrPct), 'Return of the investment after fees and dividend tax', { tip: 'Ignores when you added money. Use it to compare investments.' }) + ui.kpi('Money-weighted return (IRR)', pc(p.irrAfterTaxPct), 'Your return after all tax; ' + pc(p.irrPreTaxPct) + ' before sale tax', { tip: 'Accounts for the timing of every contribution.' }) + ui.kpi('Real return', pc(p.realIrrAfterTaxPct), 'IRR after tax and inflation') + ui.kpi('Adjusted cost base', $(p.acb), 'Taxable gain ' + $c(p.unrealisedGain)) + '</div>';
        h += ui.card('Growth of the plan', div('invLine'), { sub: 'Contributions, market value and after-tax value' });
        h += ui.card('Dividends and tax', '<dl class="kv"><dt>Dividends received</dt><dd>' + esc($(p.dividendsTotal)) + '</dd><dt>Tax paid on dividends</dt><dd>' + esc($(p.dividendTaxTotal)) + '</dd><dt>' + (bool(s.invDrip) ? 'After-tax dividends reinvested (added to cost base)' : 'After-tax dividends held as cash') + '</dt><dd>' + esc($(p.dividendsTotal - p.dividendTaxTotal)) + '</dd><dt>Capital gains tax if sold at the end</dt><dd>' + esc($(p.exitTax)) + '</dd></dl><p class="small muted" style="margin-top:10px">Reinvested dividends have already been taxed, so they raise the adjusted cost base and are not taxed again as a capital gain. Only the gain above the cost base is taxed on sale, at ' + esc(F.pct(s.cgInclusionPct, 0)) + ' inclusion × your marginal rate, on the unsheltered share.</p>');
        h += ui.card('Year by year', ui.table([{ h: 'Year' }, { h: 'Contributed', n: 1 }, { h: 'Value', n: 1 }, { h: 'Cost base', n: 1 }, { h: 'Dividends', n: 1 }, { h: 'Dividend tax', n: 1 }, { h: 'After tax', n: 1 }, { h: "Today's $", n: 1 }], p.rows.map((r) => [String(r.year), $(r.contributed), $(r.value), $(r.acb), $(r.dividends), $(r.divTax), $(r.afterTax), $(r.real)]), { scroll: true }), { tools: '<button class="btn sm" data-act="csvInvest">Download CSV</button>' });
        app.fill('invOut', h);
        C.line(el('invLine'), { labels: p.rows.map((r) => String(r.year)), xTitle: 'Year', series: [{ name: 'Market value', color: 's1', values: p.rows.map((r) => r.value) }, { name: 'After tax', color: 's3', values: p.rows.map((r) => r.afterTax) }, { name: 'Contributed', color: 's2', values: p.rows.map((r) => r.contributed), dashed: true }], fmt: $, axisFmt: $c });
      } else if (tab === 'assets') {
        const H = num(s.rvbHorizon), infl = num(s.inflationPct), tx = I.taxRates(m.taxCfg(s));
        const stockNet = num(s.stockReturnPct) - pos(s.investFeePct), realOf = (r) => ((1 + r / 100) / (1 + infl / 100) - 1) * 100;
        const one = m.investment(s, { initial: 100000, monthly: 0, years: H });
        const homeEnd = 100000 * Math.pow(1 + num(s.homeApprecPct) / 100, H), homeNet = homeEnd * (1 - pos(s.sellingCostPct) / 100);
        h += ui.note('<b>Read this first.</b> Comparing a home\'s price growth with a share index is not a fair comparison on its own: an owner also avoids rent, pays running costs and usually borrows. The table below shows the raw asset returns; the full, fair comparison — same starting money, same monthly spending — is the <a href="#rentbuy" data-nav="rentbuy">Rent vs Buy vs Cash</a> page, summarised underneath.');
        h += ui.card('Asset returns on their own', ui.table([{ h: '' }, { h: 'Home (price only)', n: 1 }, { h: 'Share portfolio', n: 1 }], [['Assumed return a year', F.pct(s.homeApprecPct, 2), F.pct(stockNet, 2) + ' after fees'], ['Real return a year', F.pct(realOf(num(s.homeApprecPct)), 2), F.pct(realOf(stockNet), 2)], ['Tax drag', 'None (main residence)', F.pct(tx.div * 100, 1) + ' on dividends, ' + F.pct(tx.cg * 100, 1) + ' on gains'], ['Cost to sell', F.pct(s.sellingCostPct, 2), 'Negligible'], ['$100,000 after ' + H + ' years', $(homeEnd), $(one.endValue)], { cls: 'total', cells: ['…after selling costs and tax', $(homeNet), $(one.endAfterTax)] }]), { sub: 'No rent saved, no running costs, no borrowing' });
        const p = x.calc('parity'), r = x.calc('rental');
        h += '<div class="grid g2">' + ui.card('Your home: buy vs rent and invest', div('assetRvb') + '<p class="small muted" style="margin-top:10px">' + esc(p.winner ? p.winner.label + ' leads by ' + $(p.margin) + ' after ' + p.horizon + ' years.' : '') + '</p>', { sub: 'After-tax net worth, equal capital and budget', tools: '<button class="btn sm ghost" data-nav="rentbuy">Details</button>' }) +
          ui.card('A rental property vs the same cash in shares', div('assetIp') + '<p class="small muted" style="margin-top:10px">' + esc((r.compare.winner === 'property' ? 'The property' : 'The share portfolio') + ' ends ' + $(Math.abs(r.compare.difference)) + ' ahead after ' + r.holdYears + ' years.') + '</p>', { sub: 'After-tax wealth, equal cash in', tools: '<button class="btn sm ghost" data-nav="rental">Details</button>' }) + '</div>';
        app.fill('invOut', h);
        C.hbars(el('assetRvb'), { items: p.strategies.map((st) => ({ label: st.label, value: st.final.netWorth, color: ui.stratColor(st.id) })), fmt: $c });
        C.hbars(el('assetIp'), { items: [{ label: 'Rental property', value: r.compare.propertyWealth, color: 's4' }, { label: 'Share portfolio', value: r.compare.stockWealth, color: 's7' }], fmt: $c });
      } else if (tab === 'backtest') {
        const b = x.calc('backtest');
        if (!b.result) { app.fill('invOut', ui.note('No data for that window. The dataset covers ' + I.HISTORICAL_META.from + '–' + I.HISTORICAL_META.to + '.', 'warn')); return; }
        const p = b.result;
        h += ui.note('<b>Historical result, not a projection.</b> ' + esc(I.HISTORICAL_META.status) + ' Home prices use the ' + (b.homeKey === 'auHome' ? 'Australian' : 'Canadian') + ' national series, rent rises with CPI, and the mortgage renews every 5 years at that year\'s rate.' + (b.truncated ? ' The window was shortened to ' + b.years + ' years because the data ends in ' + I.HISTORICAL_META.to + '.' : ''), 'warn');
        h += '<div class="verdict"><div><div class="verdict-k">' + b.from + '–' + b.to + ' with ' + esc(b.indexName) + '</div><div class="verdict-v">' + esc(p.winner ? p.winner.label : '—') + ' came out ahead</div><div class="verdict-s">By ' + esc($(p.margin)) + ' in after-tax net worth, with equal starting capital (' + esc($(p.W0)) + ') and equal monthly spending.</div></div></div>';
        h += ui.card('Net worth through the period', div('btLine'));
        h += ui.card('Returns used', ui.table([{ h: 'Year' }, { h: b.indexName, n: 1 }, { h: 'Home prices', n: 1 }, { h: 'Mortgage rate', n: 1 }, { h: 'CPI', n: 1 }].concat(p.strategies.map((st) => ({ h: st.label, n: 1 }))), b.rows.map((d, i) => [String(d.y), F.pct(d[b.index], 1), F.pct(d[b.homeKey], 1), F.pct(d.rate, 1), F.pct(d.cpi, 1)].concat(p.strategies.map((st) => $(st.rows[i + 1].netWorth)))), { scroll: true }));
        app.fill('invOut', h);
        C.line(el('btLine'), { labels: [String(b.from - 1)].concat(b.rows.map((d) => String(d.y))), series: p.strategies.map((st) => ({ name: st.label, color: ui.stratColor(st.id), values: st.rows.map((q) => q.netWorth) })), fmt: $, axisFmt: $c });
      } else {
        const keys = [['sp500', 'S&P 500 (US)'], ['tsx', 'S&P/TSX Composite'], ['asx200', 'S&P/ASX 200'], ['caHome', 'Canada home prices'], ['auHome', 'Australia home prices'], ['cpi', 'Inflation (CPI)']];
        h += ui.note('<b>Historical data, 1995–2024.</b> ' + esc(I.HISTORICAL_META.status) + ' Equity figures are calendar-year total returns in local currency.', 'warn');
        h += ui.card('Summary statistics', ui.table([{ h: 'Series' }, { h: 'Compound return', n: 1 }, { h: 'Average year', n: 1 }, { h: 'Best year', n: 1 }, { h: 'Worst year', n: 1 }, { h: 'Volatility', n: 1 }, { h: 'Down years', n: 1 }], keys.map((k) => { const st = I.historicalStats(k[0]); return [k[1], F.pct(st.cagrPct, 1), F.pct(st.meanPct, 1), F.pct(st.bestPct, 1), F.pct(st.worstPct, 1), F.pct(st.stdevPct, 1), st.negativeYears + ' of ' + st.n]; })));
        const plans = Object.keys(I.INDEXES).map((k) => ({ k, name: I.INDEXES[k].name, st: I.historicalStats(k), p: m.investment(s, { returnPct: I.historicalStats(k).cagrPct, divYieldPct: I.INDEXES[k].divYieldPct }) }));
        const mine = x.calc('investment');
        h += ui.card('Your plan at each index\'s historical average', ui.table([{ h: 'Return assumption' }, { h: 'Return', n: 1 }, { h: 'Dividend yield', n: 1 }, { h: 'Value', n: 1 }, { h: 'After tax', n: 1 }, { h: "Today's $", n: 1 }, { h: 'IRR after tax', n: 1 }],
          plans.map((q) => [q.name + ' history', F.pct(q.st.cagrPct, 1), F.pct(I.INDEXES[q.k].divYieldPct, 1), $(q.p.endValue), $(q.p.endAfterTax), $(q.p.endReal), pc(q.p.irrAfterTaxPct)]).concat([{ cls: 'hl', cells: ['Custom — your assumption', F.pct(s.stockReturnPct, 1), F.pct(s.divYieldPct, 1), $(mine.endValue), $(mine.endAfterTax), $(mine.endReal), pc(mine.irrAfterTaxPct)] }])) + '<p class="small muted" style="margin-top:8px">Same contributions (' + esc($(s.invInitial)) + ' + ' + esc($(s.invMonthly)) + '/mo for ' + num(s.invYears) + ' years), fees and tax settings. Dividend yields are static estimates; to model a specific ETF, enter its return, yield and fee as the custom assumption.</p>');
        h += ui.card('Growth of 100', div('idxLine'), { sub: 'Each series rebased to 100 at the end of 1994' });
        app.fill('invOut', h);
        const lab = ['1994'].concat(I.HISTORICAL.map((d) => String(d.y)));
        const grow = (k) => { let v = 100; return [100].concat(I.HISTORICAL.map((d) => (v *= 1 + d[k] / 100))); };
        C.line(el('idxLine'), { labels: lab, series: [{ name: 'S&P 500', color: 's1', values: grow('sp500') }, { name: 'S&P/TSX', color: 's2', values: grow('tsx') }, { name: 'S&P/ASX 200', color: 's3', values: grow('asx200') }, { name: 'Canada homes', color: 's4', values: grow('caHome') }, { name: 'Australia homes', color: 's5', values: grow('auHome') }], fmt: (v) => F.number(v, 0), height: 300 });
      }
    }
  });
  app.actions.csvInvest = () => { const p = app.calc('investment'); ui.download('wealthlens_investment_projection.csv', ui.csv([['Year', 'Contributed', 'Value', 'CostBase', 'Dividends', 'DividendTax', 'AfterTax', 'Real']].concat(p.rows.map((r) => [r.year, r.contributed, r.value, r.acb, r.dividends, r.divTax, r.afterTax, r.real]))), 'text/csv'); app.toast('Projection exported'); };

  // ================================================================== Investment property
  app.register({
    id: 'rental', group: 'Investing', title: 'Investment Property',
    layout(x) {
      const s = x.s;
      return ui.head('Investment property', 'Cash flow, yields, tax and the full after-tax return of a rental — then the same cash invested in shares instead.', '<span class="badge info">' + esc(R.region(s.country, s.region).name) + ' investor rates</span>') +
        '<div class="split"><div class="card sticky"><div class="card-h"><h2 class="card-t">Property</h2></div>' +
        ui.fields(['#Purchase', 'ipPrice', 'ipDownPct', 'ipRate', 'ipAmortYears', ['ipInterestOnly', { wide: true }], 'ipLegal', 'ipHoldYears', '#Income', 'ipRentMo', 'ipRentGrowthPct', 'ipVacancyPct', 'ipMgmtPct', '#Costs', 'ipPropTax', 'ipInsurance', 'ipMaintPct', 'ipStrataMo', 'ipUtilitiesMo', 'ipLandTax', 'ipOtherAnnual', 'ipExpenseGrowthPct', '#Growth and sale', 'ipApprecPct', 'ipSellPct', '#Tax', 'marginalTaxRate', 'ipDepreciation', ['ipLossOffset', { wide: true }]]) +
        '</div><div class="stack" id="ipOut"></div></div>';
    },
    update(x) {
      const s = x.s, $ = x.$, $c = x.$c, r = x.calc('rental');
      const pc = (v, d) => (v === null || v === undefined ? '—' : F.pct(v, d === undefined ? 2 : d));
      let h = '';
      r.notes.forEach((n) => (h += ui.note(esc(n), 'warn')));
      if (pos(s.ipPrice) <= 0) { app.fill('ipOut', ui.note('Enter a purchase price to analyse a rental property.', 'warn')); return; }
      h += '<div class="grid g4">' + ui.kpi('Monthly cash flow', $(r.cashFlowMo), 'After tax ' + $(r.cashFlowAfterTaxMo) + ' / mo', { accent: true, tone: r.cashFlowMo < 0 ? 'bad' : 'good' }) + ui.kpi('Annual cash flow', $(r.cashFlowYr), 'Before tax, year 1') + ui.kpi('Gross / net yield', pc(r.grossYieldPct, 1) + ' / ' + pc(r.netYieldPct, 1), 'Rent ÷ price; NOI ÷ total cost') + ui.kpi('Cap rate', pc(r.capRatePct), 'NOI ' + $c(r.noi) + ' ÷ price') +
        ui.kpi('Cash-on-cash return', pc(r.cashOnCashPct), 'On ' + $c(r.cashInvested) + ' invested') + ui.kpi('Break-even rent', $(r.breakEvenRentMo) + ' / mo', 'For zero pre-tax cash flow') + ui.kpi('IRR after tax', pc(r.irrAfterTaxPct), pc(r.irrPreTaxPct) + ' before tax, over ' + r.holdYears + ' yrs') + ui.kpi('After-tax profit', $(r.afterTaxProfit), 'Total return ' + pc(r.totalReturnPct, 0) + ' on cash', { tone: r.afterTaxProfit < 0 ? 'bad' : '' }) + '</div>';
      const y1 = r.rows[0];
      h += '<div class="grid g2">' + ui.card('Year-1 income statement', '<dl class="kv"><dt>Gross rent</dt><dd>' + esc($(y1.grossRent)) + '</dd><dt>Less vacancy</dt><dd>' + esc($(y1.egi - y1.grossRent)) + '</dd><dt>Less operating costs</dt><dd>' + esc($(-y1.opex)) + '</dd><dt><b>Net operating income</b></dt><dd><b>' + esc($(y1.noi)) + '</b></dd><dt>Less mortgage interest</dt><dd>' + esc($(-y1.interest)) + '</dd><dt>Less principal repaid</dt><dd>' + esc($(-y1.principal)) + '</dd><dt><b>Cash flow before tax</b></dt><dd><b>' + esc($(y1.cashFlowPreTax)) + '</b></dd><dt>Taxable rental income</dt><dd>' + esc($(y1.taxableIncome)) + '</dd><dt>' + (y1.tax < 0 ? 'Tax refund' : 'Tax') + ' at ' + esc(F.pct(s.marginalTaxRate, 0)) + '</dt><dd>' + esc($(-y1.tax)) + '</dd><dt><b>Cash flow after tax</b></dt><dd><b>' + esc($(y1.cashFlowAfterTax)) + '</b></dd></dl>' +
        (r.negativelyGeared ? '<p class="small muted" style="margin-top:10px">' + (bool(s.ipLossOffset) ? (s.country === 'AU' ? '<b>Negatively geared:</b> the rental loss reduces tax on your other income.' : 'The rental loss is deducted against your other income (Canada allows this where there is a reasonable expectation of profit).') : 'The rental loss is carried forward against future rental profit and the gain on sale.') + '</p>' : ''), { tools: ui.estimate() }) +
        ui.card('Rental property vs shares', div('ipCmp') + '<p class="small muted" style="margin-top:10px">Both start with ' + esc($(r.cashInvested)) + '. When the property needs topping up, the share investor adds the same amount; when it pays out, the property owner invests the surplus. ' + esc((r.compare.winner === 'property' ? 'The property' : 'The share portfolio') + ' ends ' + $(Math.abs(r.compare.difference)) + ' ahead.') + '</p>', { sub: 'After-tax wealth at year ' + r.holdYears }) + '</div>';
      h += ui.card('On sale in year ' + r.holdYears, '<dl class="kv"><dt>Sale price</dt><dd>' + esc($(r.saleValue)) + '</dd><dt>Selling costs</dt><dd>' + esc($(-r.sellCosts)) + '</dd><dt>Mortgage repaid</dt><dd>' + esc($(-r.rows[r.rows.length - 1].balance)) + '</dd><dt>Capital gains tax</dt><dd>' + esc($(-r.capitalGainsTax)) + '</dd><dt><b>Net proceeds</b></dt><dd><b>' + esc($(r.netProceeds)) + '</b></dd></dl><p class="small muted" style="margin-top:10px">' + esc(R.country(s.country).capitalGainsNote) + ' An investment property is not exempt. ' + (s.country === 'AU' ? 'Depreciation claimed reduces the cost base.' : 'Depreciation (CCA) claimed is recaptured as income.') + ' Acquisition costs of ' + esc($(r.acquisitionCosts)) + ' are added to the cost base.</p>');
      h += ui.card('Equity and cash flow over time', div('ipLine'));
      h += ui.card('Year by year', ui.table([{ h: 'Year' }, { h: 'Rent collected', n: 1 }, { h: 'Costs', n: 1 }, { h: 'NOI', n: 1 }, { h: 'Interest', n: 1 }, { h: 'Principal', n: 1 }, { h: 'Cash flow', n: 1 }, { h: 'Tax', n: 1 }, { h: 'After tax', n: 1 }, { h: 'Value', n: 1 }, { h: 'Loan', n: 1 }, { h: 'Equity', n: 1 }], r.rows.map((q) => [String(q.year), $(q.egi), $(q.opex), $(q.noi), $(q.interest), $(q.principal), $(q.cashFlowPreTax), $(q.tax), $(q.cashFlowAfterTax), $(q.value), $(q.balance), $(q.equity)]), { scroll: true }));
      app.fill('ipOut', h);
      C.hbars(el('ipCmp'), { items: [{ label: 'Property: sale proceeds', value: r.netProceeds, color: 's4' }, { label: 'Property: surplus invested', value: r.compare.sidePortfolio, color: 's4' }, { label: 'Property total', value: r.compare.propertyWealth, color: 's4' }, { label: 'Share portfolio', value: r.compare.stockWealth, color: 's7' }], fmt: $c });
      C.columns(el('ipLine'), { labels: r.rows.map((q) => String(q.year)), xTitle: 'Year', series: [{ name: 'Equity', color: 's1', values: r.rows.map((q) => q.equity) }, { name: 'Cash flow after tax', color: 's2', values: r.rows.map((q) => q.cashFlowAfterTax) }], fmt: $, axisFmt: $c });
    }
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
