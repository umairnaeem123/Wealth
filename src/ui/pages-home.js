/* WealthLens UI — pages: Dashboard, Profile, Rent vs Buy vs Cash, Mortgage & Affordability. */
(function (root) {
  'use strict';
  const WL = root.WL, app = WL.app, ui = WL.ui, F = WL.fmt, m = WL.model, R = WL.rules, C = WL.charts, esc = F.esc;
  const { num, pos, bool } = WL.core;
  const div = (id, cls) => '<div id="' + id + '"' + (cls ? ' class="' + cls + '"' : '') + '></div>';
  const regionName = (s) => R.country(s.country).name + ' · ' + R.region(s.country, s.region).name;

  // ================================================================== Dashboard
  app.register({
    id: 'dashboard', group: 'Overview', title: 'Executive Dashboard', nav: 'Dashboard',
    layout(x) {
      return ui.head('Executive dashboard', 'Where you stand today and where your current plan leads. Every figure comes from the inputs in My Profile and the planning pages.', '<span class="badge info">' + esc(regionName(x.s)) + '</span><button class="btn" data-act="report">PDF report</button>') +
        div('dashNotice') + div('dashKpis', 'grid g4') +
        '<div class="grid g2" style="margin-top:14px">' +
        ui.card('Net worth projection', div('dashProj'), { sub: 'Current path, to age 90', tools: '<button class="btn sm ghost" data-nav="wealth">Open wealth planner</button>' }) +
        ui.card('Rent vs buy outcome', div('dashRvb'), { sub: 'After-tax net worth at the comparison horizon', tools: '<button class="btn sm ghost" data-nav="rentbuy">Open comparison</button>' }) +
        ui.card('Asset allocation', div('dashAlloc'), { sub: 'What you own today' }) +
        ui.card('Income vs spending', div('dashFlow'), { sub: 'Monthly, after tax', tools: '<button class="btn sm ghost" data-nav="profile">Edit profile</button>' }) +
        ui.card('Investments and home equity over time', div('dashGrowth'), { sub: 'Current path at milestone ages' }) +
        ui.card('Net worth history', div('dashHist'), { sub: 'One snapshot per month, recorded in this browser' }) +
        '</div>';
    },
    update(x) {
      const s = x.s, f = x.calc('finances'), b = f.balance, w = x.calc('wealth'), p = x.calc('parity'), $ = x.$, $c = x.$c;
      let notice = '';
      if (app.doc.sample) notice += ui.note('<b>Sample data.</b> These figures belong to an illustrative household. Enter your own numbers in <a href="#profile" data-nav="profile">My Profile</a> — they are saved only in this browser.', 'warn');
      app.notices.forEach((n) => (notice += ui.note(esc(n), 'warn')));
      if (!WL.storage.ok) notice += ui.note('<b>Not saving.</b> ' + esc(WL.storage.error) + ' Export a JSON backup from Settings to keep your work.', 'bad');
      app.fill('dashNotice', notice ? '<div class="stack" style="margin-bottom:14px">' + notice + '</div>' : '');
      const owns = bool(s.ownsHome);
      app.fill('dashKpis',
        ui.kpi('Total net worth', $(b.netWorth), 'Assets ' + $c(b.assets) + ' − debts ' + $c(b.liabilities), { hero: true, accent: true }) +
        ui.kpi('Financial independence', F.pct(Math.min(f.fiPct, 999), 0), 'Target ' + $c(f.fiNumber) + (w.fiAge ? ' · reached at age ' + w.fiAge : ' · not reached by ' + w.end.age), { meter: f.fiPct, wide: true, tip: 'Investable assets ÷ (annual spending ÷ withdrawal rate, plus any mortgage).' }) +
        ui.kpi('Liquid net worth', $c(b.liquidNetWorth), 'Cash + taxable investments − other debts') +
        ui.kpi('Investment portfolio', $c(b.investments), 'Taxable ' + $c(b.taxable) + ' · registered ' + $c(b.registered)) +
        ui.kpi('Property value', owns ? $c(b.home) : '—', owns ? 'Current home' : 'You rent today') +
        ui.kpi('Mortgage balance', owns ? $c(b.mortgage) : '—', owns ? F.pct(WL.core.div(b.mortgage, b.home) * 100, 0) + ' of the home value' : 'No mortgage') +
        ui.kpi('Home equity', owns ? $c(b.homeEquity) : '—', owns ? 'Before selling costs' : '') +
        ui.kpi('Monthly savings', $(f.surplusMonthly), s.savingsMode === 'manual' ? 'As entered' : 'Take-home ' + $c(f.netMonthly) + ' − spending ' + $c(f.expensesMonthly), { tone: f.surplusMonthly < 0 ? 'bad' : '' }) +
        ui.kpi('Annual savings', $c(f.surplusAnnual), 'Savings rate ' + F.pct(f.savingsRatePct)) +
        ui.kpi('Savings rate', F.pct(f.savingsRatePct), 'Share of take-home pay saved', { tone: f.savingsRatePct < 0 ? 'bad' : '' }) +
        ui.kpi('Expected investment return', F.pct(f.expectedReturnPct, 2), 'Your assumption, after fees, before tax', { tip: 'This is the return you entered, not a measured return on your accounts.' }) +
        ui.kpi('Income your investments could support', $(f.passiveIncome / 12) + ' / mo', F.pct(s.swrPct, 1) + ' withdrawal rate on ' + $c(b.investable)) +
        ui.kpi('Debt to assets', F.pct(b.debtToAssetsPct, 0), 'Debts ' + $c(b.liabilities) + ' ÷ assets ' + $c(b.assets)) +
        ui.kpi('Emergency fund', F.number(f.emergencyMonths, 1) + ' months', 'Cash ÷ monthly spending', { tone: f.emergencyMonths < 3 && f.expensesMonthly > 0 ? 'warn' : '' }));
      const rows = w.rows.filter((r) => r.age <= 90);
      C.line(document.getElementById('dashProj'), { labels: rows.map((r) => String(r.age)), xTitle: 'Age', series: [{ name: 'Net worth (future dollars)', color: 's1', values: rows.map((r) => r.netWorth) }, { name: "In today's dollars", color: 's3', values: rows.map((r) => r.netWorthReal) }], fmt: $, axisFmt: $c, height: 250 });
      C.hbars(document.getElementById('dashRvb'), { items: p.strategies.map((st) => ({ label: st.label, value: st.final.netWorth, color: ui.stratColor(st.id) })), fmt: $c });
      document.getElementById('dashRvb').insertAdjacentHTML('beforeend', '<p class="small muted" style="margin-top:12px">' + esc(p.winner ? p.winner.label + ' leads by ' + $(p.margin) + ' after ' + p.horizon + ' years, with equal starting capital (' + $c(p.W0) + ') and equal monthly spending.' : '') + '</p>');
      C.segbar(document.getElementById('dashAlloc'), { items: [{ label: 'Cash & savings', value: b.cash, color: 's1' }, { label: 'Taxable investments', value: b.taxable, color: 's2' }, { label: ui.label('registeredAccounts'), value: b.registered, color: 's3' }, { label: 'Home (market value)', value: b.home, color: 's4', dark: true }, { label: 'Other assets', value: b.other, color: 's5' }], fmt: $ });
      C.hbars(document.getElementById('dashFlow'), { items: [{ label: 'Take-home pay', value: f.netMonthly, color: 's1' }, { label: 'Housing', value: f.housing.monthly, color: 's2' }, { label: 'Living costs', value: pos(s.monthlyLiving), color: 's2' }, { label: 'Debt payments', value: pos(s.otherMonthlyDebt), color: 's2' }, { label: 'Left to save', value: f.surplusMonthly, color: 's3' }], fmt: $ });
      const ms = w.milestones;
      C.columns(document.getElementById('dashGrowth'), { labels: ms.map((r) => 'Age ' + r.age), stacked: true, series: [{ name: 'Investments', color: 's1', values: ms.map((r) => r.portfolioAfterTax) }, { name: 'Home equity', color: 's2', values: ms.map((r) => Math.max(0, r.homeEquity)) }], fmt: $, axisFmt: $c, height: 250 });
      const h = app.doc.history;
      if (h.length >= 2) C.line(document.getElementById('dashHist'), { labels: h.map((r) => r.month), series: [{ name: 'Net worth', color: 's1', values: h.map((r) => r.netWorth) }], fmt: $, axisFmt: $c, height: 250, area: true });
      else app.fill('dashHist', '<p class="muted">Your actual net worth is recorded once a month as you use WealthLens' + (app.doc.sample ? ' (not while sample data is loaded)' : '') + '. A trend appears here after the second month. Today: <b>' + esc($(b.netWorth)) + '</b>.</p>');
    }
  });

  // ================================================================== Profile
  app.register({
    id: 'profile', group: 'Overview', title: 'Personal Financial Profile', nav: 'My Profile',
    layout(x) {
      const s = x.s, owns = bool(s.ownsHome);
      return ui.head('My financial profile', 'Enter your situation once. Every calculator reads from here, and nothing leaves this browser unless you choose to sync or export.', '') +
        div('profKpis', 'grid g4') + '<div class="grid g2" style="margin-top:14px">' +
        ui.card('About you', ui.fields(['country', 'region', 'currAge', 'retireAge']), { sub: 'Location decides which tax and lending rules apply' }) +
        ui.card('Income and tax', ui.fields(['annualIncome', 'otherAnnualIncome', 'avgTaxRatePct', 'marginalTaxRate', 'incomeGrowthPct']), { sub: 'Before-tax income; the average rate converts it to take-home pay' }) +
        ui.card('Spending', '<div class="note" style="margin-bottom:12px">Living costs: <b id="profLiving"></b> a month, itemised line by line in <a href="#budget" data-nav="budget">My Budget</a>.</div>' + ui.fields(['otherMonthlyDebt', 'monthlyRent', 'renterUtilitiesMo', 'renterInsuranceAnnual']) + '<p class="small muted" style="margin-top:8px">Rent and renter costs are used as your housing cost when you do not own a home, and as the rent in the rent-vs-buy comparison.</p>', { tools: '<button class="btn sm" data-nav="budget">Open My Budget</button>' }) +
        ui.card('Assets and debts', ui.fields(['liquidCash', 'taxableStocks', 'registeredAccounts', 'otherAssets', 'otherDebts', 'ownsHome'].concat(owns ? ['#Current home', 'currentHomeValue', 'currentMortgageBalance', 'currentMortgageRate', 'currentMortgageYearsLeft'] : []))) +
        ui.card('Buyer status', ui.fields(['isFthb', 'newBuild'].concat(s.country === 'CA' && s.region === 'ON' ? ['municipalLtt'] : []).concat(s.country === 'AU' ? ['auDepositScheme'] : [])), { sub: 'Controls first-home concessions, grants and insurance rules' }) +
        ui.card('Investment tax settings', ui.fields(['shelteredPct', 'divTaxPct', 'cgInclusionPct']) + '<p class="small muted" style="margin-top:8px">' + esc(R.country(s.country).accounts) + ' ' + esc(R.country(s.country).capitalGainsNote) + '</p>', { tools: ui.estimate() }) +
        '</div>';
    },
    update(x) {
      const f = x.calc('finances'), $ = x.$;
      app.fill('profLiving', esc($(x.s.monthlyLiving)));
      app.fill('profKpis', ui.kpi('Take-home pay', $(f.netMonthly) + ' / mo', 'Gross ' + x.$c(f.grossAnnual) + ' a year') + ui.kpi('Monthly spending', $(f.expensesMonthly), f.housing.label + ' ' + $(f.housing.monthly)) + ui.kpi('Left to save', $(f.surplusMonthly) + ' / mo', 'Savings rate ' + F.pct(f.savingsRatePct), { tone: f.surplusMonthly < 0 ? 'bad' : '' }) + ui.kpi('Net worth', $(f.balance.netWorth), 'Assets ' + x.$c(f.balance.assets) + ' − debts ' + x.$c(f.balance.liabilities)));
    }
  });

  // ================================================================== Rent vs Buy vs Cash
  const HORIZONS = [5, 10, 15, 20, 25, 30];
  const realOf = (x) => bool(x.s.showReal);
  function rvbInputs(x) {
    const s = x.s, three = s.parityMode !== '2way', fixed = s.budgetMode === 'fixed';
    return ui.fields(['#Comparison', ['parityMode', { wide: true }], ['budgetMode', { wide: true }]].concat(fixed ? ['monthlyBudget', 'budgetGrowthPct'] : [['extraMonthlyInvest', { wide: true }]])
      .concat(['#Property and mortgage', ['homePrice', { wide: true }]]).concat(three ? ['@deposit'] : []).concat([['cashStrategyDownPct', { slider: false }], 'rateType', ['mortgageRate', { wide: true }], ['amortYears', { slider: false }], 'termYears', 'renewalRatePct',
        '#Renting', ['monthlyRent', { wide: true }], 'rentGrowthPct', 'renterUtilitiesMo', 'renterInsuranceAnnual',
        '#Markets', ['homeApprecPct', { wide: true }], ['stockReturnPct', { wide: true }], 'divYieldPct', 'investFeePct', 'inflationPct'])) +
      ui.more('Ownership costs', ui.fields(['annualPropTax', 'annualInsurance', 'maintPct', 'monthlyStrata', 'sellingCostPct', 'repairAmount']) + '<p class="small muted" style="margin-top:8px">Utilities, closing fees and growth rates are on the <a href="#costs" data-nav="costs">Property Ownership Costs</a> page.</p>') +
      ui.more('Tax on investments', ui.fields(['marginalTaxRate', 'divTaxPct', 'shelteredPct', 'cgInclusionPct']));
  }
  app.register({
    id: 'rentbuy', group: 'Property decisions', title: 'Rent vs Buy vs Cash',
    layout(x) {
      const tab = x.tab('summary');
      return ui.head('Rent vs buy vs cash', 'A like-for-like comparison: every strategy starts with the same money and spends the same amount each month. Whoever pays less for housing invests the difference.',
        '<span class="small muted">Horizon</span>' + ui.seg('rvbHorizon', HORIZONS.map((h) => [h, h + ' yrs'])) + ui.seg('showReal', [['false', 'Future $'], ['true', "Today's $"]])) +
        ui.tabs('rentbuy', [['summary', 'Summary'], ['deposits', 'Deposit size'], ['ledger', 'Year-by-year ledger'], ['method', 'Method & assumptions']], tab) +
        '<div class="split"><div class="card sticky"><div class="card-h"><h2 class="card-t">Assumptions</h2></div>' + rvbInputs(x) + '</div><div class="stack" id="rvbOut"></div></div>';
    },
    update(x) {
      const s = x.s, $ = x.$, $c = x.$c, tab = x.tab('summary'), real = realOf(x), p = x.calc('parity');
      const nw = (r) => (real ? r.netWorthReal : r.netWorth), defl = (v, y) => (real ? WL.core.div(v, p.inflationIndex[y], v) : v);
      let warn = '';
      if (p.capitalGap > 0) warn += ui.note('<b>Starting capital.</b> The costliest strategy needs ' + esc($(p.requiredCapital)) + ' on Day 1, but your profile shows ' + esc($(p.capital)) + ' in cash. The comparison assumes everyone starts with ' + esc($(p.W0)) + ' so it stays fair — you would need to find the extra ' + esc($(p.capitalGap)) + ' to actually run the costliest strategy.', 'warn');
      p.strategies.filter((st) => !st.eligible).forEach((st) => (warn += ui.note('<b>' + esc(st.label) + ' is not permitted:</b> ' + esc(st.reason) + '. It is shown for illustration only and cannot be the winner.', 'bad')));
      if (p.anyShortfall) warn += ui.note('<b>Budget too small.</b> At least one strategy costs more than the fixed monthly budget and has used up its portfolio. The unpaid amount is deducted from its net worth.', 'bad');
      if (pos(s.homePrice) <= 0) warn += ui.note('Enter a home price to compare buying with renting.', 'warn');
      let h = warn;

      if (tab === 'summary') {
        const w = p.winner, renter = p.strategies.find((st) => st.type === 'rent');
        h += '<div class="verdict"><div><div class="verdict-k">Highest net worth after ' + p.horizon + ' years</div><div class="verdict-v">' + esc(w ? w.label : '—') + '</div><div class="verdict-s">' +
          esc(w && p.runnerUp ? 'Ahead of ' + p.runnerUp.label.toLowerCase() + ' by ' + $(defl(p.margin, p.horizon)) + (real ? " in today's dollars" : '') + '. ' : '') +
          esc(p.strategies.filter((st) => st.type === 'buy' && st.eligible).map((st) => st.breakEvenYear ? st.label + ' overtakes renting from year ' + st.breakEvenYear + '.' : st.label + ' does not overtake renting within ' + p.horizon + ' years.').join(' ')) + '</div></div>' +
          '<div class="right"><div class="verdict-k">Equal starting capital</div><div class="verdict-v">' + esc($(p.W0)) + '</div><div class="verdict-s">' + esc(p.budgetMode === 'fixed' ? 'Fixed monthly budget ' + $(s.monthlyBudget) : 'Monthly budget in year 1: ' + $(p.budgetRows[0].budgetMo)) + '</div></div></div>';
        h += ui.card('Parity check', ui.table(
          [{ h: 'Strategy' }, { h: 'Day 1: into the home', n: 1 }, { h: 'Day 1: invested', n: 1 }, { h: 'Year 1: housing / mo', n: 1 }, { h: 'Year 1: invested / mo', n: 1 }, { h: 'Home equity at ' + p.horizon + ' yrs', n: 1 }, { h: 'Portfolio after tax', n: 1 }, { h: 'Net worth', n: 1 }],
          p.strategies.map((st) => ({ cls: w && st.id === w.id ? 'hl' : '', cells: [{ html: ui.dot(ui.stratColor(st.id)) + esc(st.label) }, $(st.upfront), $(st.day1Invested), $(st.first.outMo), $(st.first.investMo), st.type === 'buy' ? $(defl(st.final.equity, p.horizon)) : '—', $(defl(st.final.portfolioAfterTax, p.horizon)), { html: '<b>' + esc($(nw(st.final))) + '</b>' }] }))) +
          '<p class="small muted" style="margin-top:8px">Each row adds up to the same Day-1 total (' + esc($(p.W0)) + ') and the same monthly total (' + esc($(p.budgetRows[0].budgetMo)) + ' in year 1). Home equity is after ' + esc(F.pct(s.sellingCostPct, 2)) + ' selling costs; the portfolio is after capital gains tax.</p>', { sub: 'Same money in, every month, for every strategy' });
        h += '<div class="grid g2">' + ui.card('After-tax net worth over time', div('rvbLine'), { sub: real ? "Today's dollars" : 'Future dollars' }) + ui.card('What the wealth is made of', div('rvbComp'), { sub: 'At year ' + p.horizon }) + '</div>';
        h += ui.card('Which strategy leads at each horizon', div('rvbHz'), { sub: 'If you sold and cashed out after 5 to 30 years' });
        h += ui.card('Where the money went', div('rvbFlow'), { sub: 'Totals over ' + p.horizon + ' years' });
        app.fill('rvbOut', h);
        const yrs = p.strategies[0].rows.map((r) => String(r.year));
        C.line(document.getElementById('rvbLine'), { labels: yrs, xTitle: 'Year', series: p.strategies.map((st) => ({ name: st.label, color: ui.stratColor(st.id), values: st.rows.map(nw), dashed: !st.eligible })), fmt: $, axisFmt: $c, height: 280 });
        C.columns(document.getElementById('rvbComp'), { labels: p.strategies.map((st) => st.label.replace(/ \(.*\)/, '')), stacked: true, series: [{ name: 'Home equity after selling costs', color: 's4', values: p.strategies.map((st) => defl(st.final.equity, p.horizon)) }, { name: 'Investments after tax', color: 's7', values: p.strategies.map((st) => defl(st.final.portfolioAfterTax, p.horizon)) }], fmt: $, axisFmt: $c, height: 280 });
        const p30 = app.memo('parity30', () => m.parity(s, { horizonYears: 30 }));
        app.fill('rvbHz', ui.table([{ h: 'Sell after' }].concat(p30.strategies.map((st) => ({ h: st.label, n: 1 }))).concat([{ h: 'Leader' }, { h: 'Lead', n: 1 }]),
          HORIZONS.map((y) => { const vals = p30.strategies.map((st) => ({ st, v: real ? st.rows[y].netWorthReal : st.rows[y].netWorth })); const el = vals.filter((v) => v.st.eligible).sort((a, b) => b.v - a.v); return { cls: y === p.horizon ? 'hl' : '', cells: [y + ' years'].concat(vals.map((v) => $(v.v))).concat([el[0] ? el[0].st.label : '—', el[1] ? $(el[0].v - el[1].v) : '—']) }; })));
        app.fill('rvbFlow', ui.table([{ h: 'Strategy' }, { h: 'Housing costs paid', n: 1 }, { h: 'of which interest', n: 1 }, { h: 'Principal repaid', n: 1 }, { h: 'Net amount invested', n: 1 }, { h: 'Tax on dividends', n: 1 }, { h: 'Tax if portfolio sold', n: 1 }],
          p.strategies.map((st) => [st.label, $(st.totals.housingOutflow), $(st.totals.interest), $(st.totals.principal), $(st.totals.invested), $(st.totals.dividendTax), $(st.totals.exitTax)])) +
          '<p class="small muted" style="margin-top:8px">Nominal totals. "Housing costs paid" for owners includes the mortgage payment, tax, insurance, maintenance, utilities and strata; for the renter it is rent, renter\'s insurance and utilities.</p>');
      } else if (tab === 'deposits') {
        const d = x.calc('deposits'), buys = d.strategies.filter((st) => st.type === 'buy'), rent = d.strategies.find((st) => st.type === 'rent');
        const best = buys.filter((st) => st.eligible).sort((a, b) => b.final.netWorth - a.final.netWorth)[0];
        h += ui.note('<b>Opportunity cost.</b> A larger deposit cuts interest and mortgage insurance, but that money can no longer be invested. Here every option starts with ' + esc($(d.W0)) + ' and spends the same each month, so the only difference is where the money sits. ' + (best ? 'On your assumptions the best deposit is <b>' + esc(best.label.toLowerCase()) + '</b>.' : ''));
        h += ui.card('Deposit options over ' + d.horizon + ' years', ui.table(
          [{ h: 'Deposit' }, { h: 'Cash required', n: 1 }, { h: 'Mortgage', n: 1 }, { h: 'Insurance', n: 1 }, { h: 'Payment / mo', n: 1 }, { h: 'Cash-flow gap vs costliest / mo', n: 1 }, { h: 'Invested / mo (yr 1)', n: 1 }, { h: 'Interest paid', n: 1 }, { h: 'Principal paid', n: 1 }, { h: 'Balance left', n: 1 }, { h: 'Home equity', n: 1 }, { h: 'Portfolio', n: 1 }, { h: 'Net worth', n: 1 }],
          buys.map((st) => ({ cls: best && st.id === best.id ? 'hl' : '', cells: [{ text: st.label, sub: st.eligible ? '' : 'Not permitted: ' + st.reason }, $(st.upfront), $(st.pu.loan), $(st.pu.insurance.premium + st.pu.insurance.pst), $(st.payment0), $(d.budgetRows[0].budgetMo - st.first.outMo), $(st.first.investMo), $(st.totals.interest), $(st.totals.principal), $(st.final.balance), $(defl(st.final.equity, d.horizon)), $(defl(st.final.portfolioAfterTax, d.horizon)), { html: '<b>' + esc($(nw(st.final))) + '</b>' }] }))
            .concat(rent ? [{ cells: [{ text: rent.label, sub: 'Reference' }, $(0), '—', '—', '—', $(d.budgetRows[0].budgetMo - rent.first.outMo), $(rent.first.investMo), '—', '—', '—', '—', $(defl(rent.final.portfolioAfterTax, d.horizon)), { html: '<b>' + esc($(nw(rent.final))) + '</b>' }] }] : [])),
          { sub: 'Insurance is ' + R.country(s.country).insurance.name + '; your custom deposit (' + Math.round(num(s.downPaymentPct) * 10) / 10 + '%) is included' });
        h += ui.card('Net worth by deposit size', div('depChart'), { sub: 'After tax, at year ' + d.horizon });
        app.fill('rvbOut', h);
        C.columns(document.getElementById('depChart'), { labels: buys.map((st) => st.label.replace(' deposit', '')), stacked: true, series: [{ name: 'Home equity after selling costs', color: 's4', values: buys.map((st) => defl(st.final.equity, d.horizon)) }, { name: 'Investments after tax', color: 's7', values: buys.map((st) => defl(st.final.portfolioAfterTax, d.horizon)) }], fmt: $, axisFmt: $c, height: 280 });
      } else if (tab === 'ledger') {
        const cols = [{ h: 'Year' }, { h: 'Home value', n: 1 }, { h: 'Budget / mo', n: 1 }];
        p.strategies.forEach((st) => { const t = st.id === 'C' ? 'Rent' : st.id === 'A' ? 'Mortgage' : 'Cash'; if (st.type === 'buy') cols.push({ h: t + ': balance', n: 1 }); cols.push({ h: t + ': housing / mo', n: 1 }, { h: t + ': invested / mo', n: 1 }, { h: t + ': portfolio', n: 1 }, { h: t + ': net worth', n: 1 }); });
        cols.push({ h: 'Leader' });
        const buy = p.strategies.find((st) => st.type === 'buy');
        const rows = p.strategies[0].rows.map((_, y) => {
          const cells = [y === 0 ? 'Day 1' : String(y), buy ? $(defl(buy.rows[y].homeValue, y)) : '—', y === 0 ? '—' : $(p.budgetRows[y - 1].budgetMo)];
          p.strategies.forEach((st) => { const r = st.rows[y]; if (st.type === 'buy') cells.push($(r.balance)); cells.push(y === 0 ? '—' : $(r.outMo), y === 0 ? '—' : $(r.investMo), $(defl(r.portfolioAfterTax, y)), $(nw(r))); });
          const lead = p.strategies.filter((st) => st.eligible).sort((a, b) => b.rows[y].netWorth - a.rows[y].netWorth)[0];
          cells.push(lead ? lead.label.replace(/ \(.*\)/, '') : '—');
          return cells;
        });
        h += ui.card('Year-by-year ledger', ui.table(cols, rows, { scroll: true }) + '<p class="small muted" style="margin-top:8px">Monthly figures are the average for the year. A negative "invested" amount means the strategy drew on its portfolio. Net worth assumes the home is sold and the portfolio cashed out at the end of that year.</p>', { tools: '<button class="btn sm" data-act="csvParity">Download CSV</button>' });
        app.fill('rvbOut', h);
      } else {
        const tx = p.taxRates, cn = R.country(s.country);
        h += ui.card('How the comparison works', '<ol class="list-plain"><li><b>Equal start.</b> Everyone begins with the same wealth: the larger of your cash (' + esc($(p.capital)) + ') and the cash the costliest purchase needs (' + esc($(p.requiredCapital)) + '). Buyers spend part on the deposit and closing costs and invest the rest on Day 1; the renter invests all of it.</li>' +
          '<li><b>Equal spending.</b> ' + (p.budgetMode === 'fixed' ? 'You set one monthly budget for housing plus investing. Each strategy pays its housing costs and invests the remainder; if housing costs more than the budget it sells investments.' : 'Each month the budget equals the housing cost of the most expensive strategy' + (pos(s.extraMonthlyInvest) > 0 ? ' plus ' + esc($(s.extraMonthlyInvest)) : '') + '. The cheaper strategies invest the difference, so a cash buyer with no mortgage invests the payment a mortgage buyer makes.') + '</li>' +
          '<li><b>Costs.</b> Owners pay mortgage, property tax, insurance, maintenance (a percentage of the current value, so it rises with the home), utilities, strata and any one-off repair. Renters pay rent, renter\'s insurance and their utilities.</li>' +
          '<li><b>Investments.</b> Contributions are made at the end of each month. Dividends are taxed each year at ' + esc(F.pct(tx.div * 100)) + ' and reinvested; the after-tax amount is added to the cost base so it is never taxed again. On the final day the gain above the cost base is taxed at ' + esc(F.pct(tx.cg * 100)) + ' (' + esc(F.pct(s.cgInclusionPct, 0)) + ' inclusion × your marginal rate).</li>' +
          '<li><b>The home.</b> Appreciates at a constant annual rate. On sale you pay ' + esc(F.pct(s.sellingCostPct, 2)) + ' plus fixed legal and discharge fees. No capital gains tax: the principal-residence exemption is assumed.</li>' +
          '<li><b>Mortgage.</b> ' + esc(cn.name) + ' ' + esc(s.rateType) + ' rate, compounded ' + (R.compounding(s.country, s.rateType) === 2 ? 'semi-annually' : 'monthly') + ', paid monthly. ' + (num(s.termYears) > 0 ? 'The rate changes to ' + esc(F.pct(s.renewalRatePct, 2)) + ' at each ' + num(s.termYears) + '-year renewal.' : 'The rate is constant.') + '</li></ol>');
        h += ui.card('What this model does not capture', '<ul class="list-plain"><li>Returns are smooth averages. Real markets are volatile; use Scenario Analysis for shocks and the historical backtest for real sequences.</li><li>Registered-account contribution limits (TFSA, RRSP, FHSA, super) are not tracked — the "sheltered share" is a single percentage.</li><li>Capital losses are not credited, and the 12-month rule for the Australian CGT discount is not applied to the most recent contributions.</li><li>Lifestyle value, flexibility, and the risk of forced sale are not priced.</li><li>Tax rules: ' + esc(cn.capitalGainsNote) + ' Figures are estimates, not tax advice.</li></ul>');
        app.fill('rvbOut', h);
      }
    }
  });
  app.actions.csvParity = () => {
    const p = app.calc('parity'), head = ['Year', 'HomeValue', 'BudgetPerMonth'], rows = [];
    p.strategies.forEach((st) => ['Balance', 'HousingPerMonth', 'InvestedPerMonth', 'Portfolio', 'PortfolioAfterTax', 'HomeEquityNet', 'NetWorth', 'NetWorthReal'].forEach((k) => head.push(st.id + '_' + k)));
    const buy = p.strategies.find((st) => st.type === 'buy');
    p.strategies[0].rows.forEach((_, y) => { const r = [y, buy ? buy.rows[y].homeValue : 0, y ? p.budgetRows[y - 1].budgetMo : 0]; p.strategies.forEach((st) => { const q = st.rows[y]; r.push(q.balance, q.outMo, q.investMo, q.portfolio, q.portfolioAfterTax, q.equity, q.netWorth, q.netWorthReal); }); rows.push(r); });
    ui.download('wealthlens_rent_vs_buy_ledger.csv', ui.csv([head].concat(rows)), 'text/csv'); app.toast('Ledger exported');
  };

  // ================================================================== Mortgage & Affordability
  app.register({
    id: 'mortgage', group: 'Property decisions', title: 'Mortgage & Affordability',
    layout(x) {
      const s = x.s, tab = x.tab('calc');
      let left;
      if (tab === 'afford') left = ui.fields([['revTargetBudget', { wide: true }]]) + '<div class="seg" style="margin:8px 0 12px">' + [2500, 3000, 3500, 4000, 5000].map((b) => '<button class="' + (num(s.revTargetBudget) === b ? 'on' : '') + '" data-set=\'{"revTargetBudget":' + b + '}\'>' + esc(x.$(b)) + '</button>').join('') + '</div>' +
        ui.fields([['revBudgetCovers', { wide: true }], ['revDownCash', { wide: true }], '#Loan', ['mortgageRate', { slider: false }], ['amortYears', { slider: false }], 'rateType', 'isFthb', '#Income (for lender tests)', 'annualIncome', 'otherAnnualIncome', 'otherMonthlyDebt']) +
        '<p class="small muted" style="margin-top:10px">Property tax and insurance scale with the price using the ratios from your planned purchase; maintenance uses ' + esc(F.pct(s.maintPct, 2)) + ' of value.</p>';
      else left = ui.fields([['homePrice', { wide: true }], '@deposit', ['mortgageRate', { wide: true }], 'rateType', ['amortYears', { slider: false }], 'termYears', 'renewalRatePct', ['payFreq', { wide: true }], '#Pay it off faster', 'extraMonthlyPay', 'annualLumpSum'].concat(s.country === 'AU' ? ['#Offset account', ['offsetBalance', { wide: true }], ['offsetMode', { wide: true }]] : []).concat(['#Buyer status', 'isFthb', 'newBuild']).concat(s.country === 'CA' && s.region === 'ON' ? ['municipalLtt'] : []).concat(s.country === 'AU' ? ['auDepositScheme'] : []).concat(tab === 'tests' ? ['#Income', 'annualIncome', 'otherAnnualIncome', 'otherMonthlyDebt'] : []));
      return ui.head('Mortgage and affordability', 'Work forwards from a price to a payment, or backwards from a monthly budget to the home you can afford. ' + R.country(s.country).name + ' rules apply.', '<span class="badge info">' + esc(regionName(s)) + '</span>') +
        ui.tabs('mortgage', [['calc', 'Payment calculator'], ['afford', 'What can I afford?'], ['tests', 'Lender tests']], tab) +
        '<div class="split"><div class="card sticky"><div class="card-h"><h2 class="card-t">' + (tab === 'afford' ? 'Your budget' : 'Loan details') + '</h2></div>' + left + '</div><div class="stack" id="mortOut"></div></div>';
    },
    update(x) {
      const s = x.s, $ = x.$, $c = x.$c, tab = x.tab('calc'), mp = x.calc('mortgagePlan'), pu = mp.purchase, sc = mp.schedule, cn = R.country(s.country);
      let h = '';
      if (tab === 'calc') {
        if (!pu.eligible) h += ui.note('<b>This loan would not be permitted:</b> ' + esc(pu.reason) + '. Minimum deposit for this price is ' + esc(F.pct(pu.minDownPct, 2)) + '.', 'bad');
        if (num(s.amortYears) <= 0 && pu.loan > 0) h += ui.note('Enter an amortisation period to calculate a payment.', 'warn');
        h += '<div class="grid g4">' + ui.kpi(sc.freqLabel + ' payment', $(sc.payment, 2), 'Monthly equivalent ' + $(sc.monthlyEquivalent), { accent: true }) +
          ui.kpi('Mortgage amount', $(pu.loan), pu.insurance.premium > 0 ? 'Includes ' + $(pu.insurance.premium) + ' ' + (s.country === 'CA' ? 'CMHC' : 'LMI') : F.pct(pu.ltvPct, 0) + ' of the price') +
          ui.kpi('Cash needed to buy', $(pu.upfront), 'Deposit ' + $c(pu.down) + ' + costs ' + $c(pu.closing) + (pu.grant.amount ? ' − grant ' + $c(pu.grant.amount) : '')) +
          ui.kpi('All-in housing cost', $(mp.totalMonthly) + ' / mo', 'Mortgage ' + $c(mp.monthlyPI) + ' + running costs ' + $c(mp.carrying)) +
          ui.kpi('Total interest', $(sc.totalInterest), mp.interestSaved > 1 ? 'Saves ' + $(mp.interestSaved) + ' vs no prepayments' : 'Over the life of the loan') +
          ui.kpi('Total repaid', $(sc.totalPaid), 'Principal + interest') +
          ui.kpi('Paid off in', sc.paidOff === false ? 'Never' : F.years(sc.payoffYears), mp.yearsSaved > 0.05 ? F.years(mp.yearsSaved) + ' sooner' : 'As scheduled', { tone: sc.paidOff === false ? 'bad' : '' }) +
          ui.kpi('Balance at end of term', num(s.termYears) > 0 ? $(sc.balanceAtTerm) : '—', num(s.termYears) > 0 ? 'After ' + num(s.termYears) + ' yrs: ' + $c(sc.principalInTerm) + ' principal, ' + $c(sc.interestInTerm) + ' interest' : 'No rate term set') + '</div>';
        if (s.country === 'AU' && num(s.offsetBalance) > 0 && pu.loan > 0) h += ui.note(sc.offsetMode === 'payment'
          ? '<b>Offset — lower repayment.</b> With ' + esc($(s.offsetBalance)) + ' in offset the repayment is recalculated to <b>' + esc($(sc.payment, 2)) + '</b> (instead of ' + esc($(mp.baseSchedule.payment, 2)) + ' a month without it) and the loan still runs ' + esc(F.years(sc.payoffYears)) + '. Lenders do not do this automatically on a principal-and-interest loan — you would ask for the repayment to be recalculated, or use an interest-only period. Extra repayments still shorten the loan.'
          : '<b>Offset — finish sooner.</b> The repayment stays ' + esc($(sc.payment, 2)) + ' because a standard principal-and-interest repayment is set from the loan, not the offset. With ' + esc($(s.offsetBalance)) + ' in offset less of each repayment is interest, so the loan ends in ' + esc(F.years(sc.payoffYears)) + ' and saves ' + esc($(mp.interestSaved)) + ' of interest. Choose "Lower the repayment" on the left to see the other way of using it.');
        h += ui.note('Interest is compounded <b>' + (mp.comp === 2 ? 'semi-annually (Canadian fixed-rate rule)' : 'monthly') + '</b>. ' + esc(pu.transfer.label) + ': <b>' + esc($(pu.transfer.tax)) + '</b>' + (pu.transfer.relief > 0 ? ' after ' + esc($(pu.transfer.relief)) + ' of relief' : '') + '. ' + esc(pu.transfer.notes.join(' ')) + (pu.insurance.pst > 0 ? ' Provincial sales tax on the insurance premium: ' + esc($(pu.insurance.pst)) + ' (cash).' : ''));
        h += '<div class="grid g2">' + ui.card('Balance and interest', div('mBal'), { sub: 'Remaining balance and cumulative interest' }) + ui.card('Where each year\'s payments go', div('mSplit'), { sub: 'Principal vs interest' }) + '</div>';
        h += ui.card('Amortisation schedule', ui.table([{ h: 'Year' }, { h: 'Rate', n: 1 }, { h: 'Paid', n: 1 }, { h: 'Principal', n: 1 }, { h: 'of which extra', n: 1 }, { h: 'Interest', n: 1 }, { h: 'Cumulative interest', n: 1 }, { h: 'Balance', n: 1 }],
          sc.rows.map((r) => [String(r.year), F.pct(r.ratePct, 2), $(r.paid), $(r.principal), $(r.extra), $(r.interest), $(r.cumInterest), $(r.balance)]), { scroll: true }), { tools: '<button class="btn sm" data-act="csvAmort">Download CSV</button>' });
        app.fill('mortOut', h);
        const yl = sc.rows.map((r) => String(r.year));
        C.line(document.getElementById('mBal'), { labels: yl, xTitle: 'Year', series: [{ name: 'Balance', color: 's1', values: sc.rows.map((r) => r.balance) }, { name: 'Cumulative interest', color: 's2', values: sc.rows.map((r) => r.cumInterest) }], fmt: $, axisFmt: $c });
        C.columns(document.getElementById('mSplit'), { labels: yl, stacked: true, series: [{ name: 'Interest', color: 's2', values: sc.rows.map((r) => r.interest) }, { name: 'Principal', color: 's1', values: sc.rows.map((r) => r.principal) }], fmt: $, axisFmt: $c });
      } else if (tab === 'afford') {
        const r = x.calc('reverseAffordability'), bb = r.byBoth;
        const why = { budget: 'your monthly budget', income: 'lender income tests', deposit: 'cash for the deposit and closing costs', none: 'nothing — raise the inputs' };
        h += '<div class="grid g3">' + ui.kpi('Maximum price — your budget', $(r.byBudget.maxPrice), 'Limited by ' + why[r.byBudget.binding], { accent: true }) + ui.kpi('Maximum price — lender tests', $(r.byIncome.maxPrice), 'Limited by ' + why[r.byIncome.binding]) + ui.kpi('Maximum price — both', $(bb.maxPrice), 'Limited by ' + why[bb.binding]) + '</div>';
        h += ui.note('<b>Mathematical affordability is not approval.</b> These figures apply the published tests to the numbers you entered. A lender also looks at credit history, employment type, living expenses and the property itself, and may lend less.', 'warn');
        const detail = (o) => [$(o.maxPrice), $(o.loan), $(o.down) + ' (' + F.pct(o.downPct, 1) + ')', $(o.closing), $(o.insurance.premium), $(o.upfront), $(o.monthlyPI), $(o.carrying), $(o.monthlyTotal)];
        const labels = ['Maximum purchase price', 'Maximum mortgage', 'Deposit', 'Closing costs (tax + fees)', 'Mortgage insurance (added to loan)', 'Total cash needed upfront', 'Mortgage payment / mo', 'Running costs / mo', 'All-in housing cost / mo'];
        const a = detail(r.byBudget), b2 = detail(r.byIncome), c2 = detail(bb);
        h += ui.card('What that purchase looks like', ui.table([{ h: '' }, { h: 'On your budget', n: 1 }, { h: 'On lender tests', n: 1 }, { h: 'Meeting both', n: 1 }], labels.map((l, i) => ({ cls: i === 0 ? 'total' : '', cells: [l, a[i], b2[i], c2[i]] }))), { sub: 'A ' + $(s.revTargetBudget) + ' monthly budget covering ' + (s.revBudgetCovers === 'total' ? 'all housing costs' : 'the mortgage payment only') + ', with ' + $(s.revDownCash) + ' in cash' });
        h += ui.card('Budget ladder', ui.table([{ h: 'Monthly budget', n: 1 }, { h: 'Maximum price', n: 1 }, { h: 'Mortgage', n: 1 }, { h: 'Deposit', n: 1 }, { h: 'Cash upfront', n: 1 }, { h: 'Limited by' }], r.ladder.map((l) => ({ cls: l.budget === num(s.revTargetBudget) ? 'hl' : '', cells: [$(l.budget), $(l.res.maxPrice), $(l.res.loan), $(l.res.down), $(l.res.upfront), why[l.res.binding]] }))), { sub: 'Same cash and loan terms, different monthly budgets (income tests not applied)' });
        app.fill('mortOut', h);
      } else {
        const a = mp.affordability, st = cn.stress;
        h += '<div class="grid g4">' + ui.kpi('Result', pu.loan <= 0 ? 'No loan' : a.pass ? 'Within limits' : 'Outside limits', a.basis, { tone: pu.loan <= 0 ? '' : a.pass ? 'good' : 'bad', accent: true }) + ui.kpi('Qualifying rate', F.pct(a.stressRate, 2), s.country === 'CA' ? 'Greater of ' + st.floorPct + '% or rate + ' + st.bufferPct + '%' : 'Your rate + ' + st.bufferPct + '% buffer') + ui.kpi('Payment at that rate', $(a.piStress) + ' / mo', 'vs ' + $(mp.monthlyPI) + ' at your rate') + ui.kpi('Maximum loan on these tests', $(a.maxLoan), 'Planned loan ' + $c(pu.loan)) + '</div>';
        if (!a.hasIncome) h += ui.note('Enter your income to run the lender tests.', 'warn');
        const rows = s.country === 'CA'
          ? [['Gross debt service (GDS)', 'Mortgage at the qualifying rate + property tax + heating + half of condo fees, ÷ gross income', F.pct(a.gds), '≤ ' + a.gdsMax + '%', a.gds <= a.gdsMax], ['Total debt service (TDS)', 'GDS costs + other debt payments, ÷ gross income', F.pct(a.tds), '≤ ' + a.tdsMax + '%', a.tds <= a.tdsMax], ['Debt-to-income', 'Mortgage ÷ gross annual income (information only)', F.number(a.dti, 2) + '×', '—', true]]
          : [['Repayment-to-income', 'Mortgage at the buffered rate + other debt payments, ÷ gross income', F.pct(a.serviceRatio), '≤ ' + a.serviceMax + '% (planning assumption)', a.serviceRatio <= a.serviceMax], ['Debt-to-income', 'Mortgage ÷ gross annual income. APRA treats 6× and above as high', F.number(a.dti, 2) + '×', '< ' + a.dtiFlag + '×', !a.highDti], ['Loan-to-value', 'Loan ÷ price', F.pct(pu.ltvPct, 1), 'LMI above 80%', pu.ltvPct <= 80]];
        h += ui.card('Lender ratios', ui.table([{ h: 'Test' }, { h: 'How it is measured' }, { h: 'Yours', n: 1 }, { h: 'Limit', n: 1 }, { h: 'Status' }], rows.map((r) => [r[0], r[1], r[2], r[3], { html: ui.badge(r[4] ? 'OK' : 'Over', r[4] ? 'good' : 'bad') }])) + '<p class="small muted" style="margin-top:8px">' + esc(st.status) + '</p>', { tools: ui.estimate() });
        h += ui.card('Rule checks', ui.table([{ h: 'Rule' }, { h: 'Your purchase' }, { h: 'Status' }], [
          ['Minimum deposit', F.pct(pu.downPct, 1) + ' vs minimum ' + F.pct(pu.minDownPct, 2), { html: ui.badge(pu.downPct >= pu.minDownPct - 1e-6 ? 'OK' : 'Too low', pu.downPct >= pu.minDownPct - 1e-6 ? 'good' : 'bad') }],
          [cn.insurance.name, pu.insurance.premium > 0 ? $(pu.insurance.premium) + ' (' + F.pct(pu.insurance.ratePct, 2) + ' of the base loan)' : 'Not required', { html: ui.badge(pu.eligible ? (pu.insurance.premium > 0 ? 'Applies' : 'None') : 'Not available', pu.eligible ? (pu.insurance.premium > 0 ? 'warn' : 'good') : 'bad') }],
          [pu.transfer.label, $(pu.transfer.tax) + (pu.transfer.relief > 0 ? ' after ' + $(pu.transfer.relief) + ' relief' : ''), { html: ui.badge(pu.transfer.relief > 0 ? 'Concession' : 'Standard', pu.transfer.relief > 0 ? 'good' : '') }],
          ['First Home Owner Grant', pu.grant.amount > 0 ? $(pu.grant.amount) : (pu.grant.note || 'Not applicable'), { html: ui.badge(pu.grant.amount > 0 ? 'Applies' : 'None', pu.grant.amount > 0 ? 'good' : '') }]]) +
          (pu.reason ? '<p class="small tone-bad" style="margin-top:8px">' + esc(pu.reason) + '</p>' : ''));
        app.fill('mortOut', h);
      }
    }
  });
  app.actions.csvAmort = () => { const sc = app.calc('mortgagePlan').schedule; ui.download('wealthlens_amortisation.csv', ui.csv([['Year', 'RatePct', 'Paid', 'Principal', 'Extra', 'Interest', 'CumulativeInterest', 'Balance']].concat(sc.rows.map((r) => [r.year, r.ratePct, r.paid, r.principal, r.extra, r.interest, r.cumInterest, r.balance]))), 'text/csv'); app.toast('Schedule exported'); };
})(typeof globalThis !== 'undefined' ? globalThis : this);
