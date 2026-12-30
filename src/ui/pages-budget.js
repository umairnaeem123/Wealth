/* WealthLens UI — My Budget.
 *
 * One page: every household input on the left (income, savings, housing, then each spending category), the
 * dashboard on the right. The inputs are the SAME state keys the other pages read — rent, home price, deposit,
 * mortgage rate, ownership costs, income, savings — so a change here moves Rent vs Buy, Mortgage, Investing and
 * Wealth, and a change there shows up here. Nothing is stored separately.
 */
(function (root) {
  'use strict';
  const WL = root.WL, app = WL.app, ui = WL.ui, F = WL.fmt, m = WL.model, R = WL.rules, C = WL.charts, E = WL.expenses, esc = F.esc;
  const { num, pos, div, bool, clamp } = WL.core;
  const B = { period: 'mo', open: { income: true, Housing: true } };
  const box = (id, cls) => '<div id="' + id + '"' + (cls ? ' class="' + cls + '"' : '') + '></div>';

  const ICON = {
    income: 'M12 2v20M17 6.5C17 4.6 14.8 4 12 4S7 5 7 7.5 9.5 11 12 11.5s5 1.5 5 4-2.2 3.5-5 3.5-5-.9-5-2.5', savings: 'M3 20h18M6 16v-5M11 16V7M16 16v-8M21 16V4',
    Housing: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6', Utilities: 'M13 2L4 14h7l-1 8 9-12h-7z', Household: 'M4 20V9h16v11M4 13h16M8 9V5h8v4',
    Food: 'M6 2v9a3 3 0 006 0V2M9 2v20M17 2c-2 2-3 5-3 8h3v12', Children: 'M12 8a3 3 0 100-6 3 3 0 000 6zM6 22v-6l-2-4 4-2h8l4 2-2 4v6', Health: 'M12 21s-8-5-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 10c0 6-8 11-8 11z',
    Transport: 'M4 16V9l2-5h12l2 5v7M4 16h16M4 16v3M20 16v3M7 12h.01M17 12h.01', Travel: 'M21 3L3 10l7 3 3 7z', Giving: 'M4 12h16v9H4zM2 8h20v4H2zM12 8v13M12 8S10 3 7.5 3 5 6 7 7s5 1 5 1zM12 8s2-5 4.5-5S19 6 17 7s-5 1-5 1z',
    Lifestyle: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z', Debt: 'M3 6h18v12H3zM3 10h18M7 15h3'
  };
  const SUB = { Housing: 'Rent, or mortgage and ownership costs', Utilities: 'Power, water, internet, phones', Household: 'Supplies and furnishings', Food: 'Groceries and eating out', Children: 'Childcare, school, activities', Health: 'Insurance, medical, fitness',
    Transport: 'Car, fuel, transit', Travel: 'Trips and holidays', Giving: 'Presents, charity, family', Lifestyle: 'Clothing, fun, everything else', Debt: 'Payments other than a mortgage' };
  /** Chart groups: at most eight, each with a fixed colour that belongs to the group, not to its rank. */
  const GROUPS = [['Housing', ['Housing'], 's1'], ['Utilities and household', ['Utilities', 'Household'], 's2'], ['Food', ['Food'], 's3'], ['Children and health', ['Children', 'Health'], 's4'], ['Transport', ['Transport'], 's5'], ['Travel', ['Travel'], 's6'], ['Giving and lifestyle', ['Giving', 'Lifestyle'], 's7'], ['Loans and debt', ['Debt'], 's8']];
  const groupSum = (b, g) => b.sections.filter((x) => g[1].indexOf(x.key) >= 0).reduce((t, x) => t + x.monthly, 0);
  const TONE = { comfortable: 'good', tight: 'warn', short: 'bad', notallowed: 'bad', noincome: 'warn' };
  const ICONCLS = { good: 'ok-ic', warn: 'warn-ic', bad: 'no-ic' };
  const SHORT = { comfortable: 'Comfortable', tight: 'Below target', short: 'Overspends', notallowed: 'Not permitted', noincome: 'No income entered' };
  const verdictBadge = (v, label) => '<span class="badge ' + TONE[v] + ' ' + ICONCLS[TONE[v]] + '">' + esc(label) + '</span>';

  // ---- left panel: inputs -------------------------------------------------------------------------------------
  const perOf = (key) => { const l = m.FIELDS[key].label; return / \/ mo$/.test(l) ? 'mo' : / \/ yr$/.test(l) ? 'yr' : ''; };
  /** One compact input row bound to a state key: label on the left, amount on the right. */
  function row(key, o) {
    o = o || {};
    const f = m.FIELDS[key]; if (!f) return '';
    const label = o.label || f.short || ui.label(key).replace(/ \/ (mo|yr)$/, ''), tip = o.tip || f.tip;
    const lab = '<span class="brow-l">' + esc(label) + (perOf(key) === 'yr' ? ' <span class="muted">/ yr</span>' : '') + (tip ? ' <i class="tip" tabindex="0" data-tip="' + esc(tip) + '">?</i>' : '') + (f.unit === '$' && perOf(key) ? '<small data-hint="' + key + '"></small>' : '') + '</span>';
    const u = ui.unit(f.unit), attrs = ' step="' + (f.step || 1) + '"' + (f.min !== null && f.min !== undefined ? ' min="' + f.min + '"' : '') + (f.max !== null && f.max !== undefined ? ' max="' + f.max + '"' : '');
    return '<label class="brow">' + lab + '<span class="fld-c">' + (u.pre ? '<span class="u">' + esc(u.pre) + '</span>' : '') + '<input type="number" inputmode="decimal" data-k="' + key + '" value="' + esc(app.show(key)) + '"' + attrs + '>' + (u.post ? '<span class="u">' + esc(u.post) + '</span>' : '') + '</span></label>';
  }
  const rows = (keys) => keys.map((k) => (typeof k === 'string' ? row(k) : row(k[0], k[1]))).join('');
  const note = (html) => '<p class="bnote">' + html + '</p>';

  /** The user's own lines in a section, plus the button that adds one. */
  function extras(secKey) {
    const sym = F.symbol(app.s.country), list = m.parseExtras(app.s.budgetExtras);
    return list.map((e, i) => (e.sec !== secKey ? '' : '<div class="brow custom"><input type="text" maxlength="40" placeholder="Name this cost" aria-label="Name of the cost" data-bxe="' + i + ':label" value="' + esc(e.label) + '">' +
      '<span class="fld-c"><span class="u">' + esc(sym) + '</span><input type="number" inputmode="decimal" min="0" step="10" aria-label="Amount per month" data-bxe="' + i + ':amt" value="' + esc(e.amt) + '"></span>' +
      '<button class="brow-x" data-act="bxDel" data-i="' + i + '" title="Remove this cost" aria-label="Remove this cost">×</button></div>')).join('') +
      '<button class="btn sm badd" data-act="bxAdd" data-sec="' + secKey + '">+ Add another cost</button>';
  }
  function section(id, title, sub, color, body) {
    return '<details class="bsec" data-sec="' + id + '"' + (B.open[id] ? ' open' : '') + '><summary><span class="bsec-ic" style="--c:var(--' + color + ')"><svg viewBox="0 0 24 24"><path d="' + ICON[id] + '"/></svg></span>' +
      '<span class="bsec-t">' + esc(title) + '<small>' + esc(sub) + '</small></span><span class="bsec-sum" id="bs_' + id + '"></span><span class="bsec-chev">▶</span></summary><div class="bsec-body">' + body + '</div></details>';
  }
  const modeOf = (s) => (s.budgetHousing === 'own' && !bool(s.ownsHome) ? 'rent' : s.budgetHousing);

  function housingBody(s) {
    const mode = modeOf(s), au = s.country === 'AU';
    const seg = '<div class="seg" role="group" aria-label="Housing">' + [['rent', 'Rent', { budgetHousing: 'rent' }], ['buy', 'Buy', { budgetHousing: 'buy' }], ['own', 'Own now', { budgetHousing: 'own', ownsHome: 'true' }]].map((x) => '<button class="' + (mode === x[0] ? 'on' : '') + '" data-set=\'' + esc(JSON.stringify(x[2])) + '\'>' + x[1] + '</button>').join('') + '</div>';
    const owner = rows(['annualPropTax', 'annualInsurance', ['maintPct', { label: 'Maintenance (% of value / yr)' }], 'monthlyStrata', 'costLandscaping', ['costOther', { label: 'Other ownership costs' }]]);
    let h = seg;
    if (mode === 'rent') h += rows([['monthlyRent', { label: 'Rent' }], ['renterInsuranceAnnual', { label: 'Renter\'s / contents insurance' }]]) + note('This is also the rent used in Rent vs Buy.');
    else if (mode === 'buy') h += rows([['homePrice', { label: 'Home price' }]]) + ui.deposit({ slider: false }) + rows([['mortgageRate', { label: 'Mortgage rate' }], ['amortYears', { label: au ? 'Loan length' : 'Amortisation' }]]) +
      (au ? rows([['offsetBalance', { label: 'Offset account balance' }]]) + '<div class="wideblock">' + ui.field('offsetMode', { wide: true }) + '</div>' : '') +
      rows([['extraMonthlyPay', { label: 'Extra repayment (shortens the loan)', tip: 'A voluntary amount on top of the required repayment. It goes straight to principal, so the loan ends sooner.' }]]) + owner +
      note('The planned purchase — the same home, deposit and loan as on <a href="#mortgage" data-nav="mortgage">Mortgage</a> and <a href="#rentbuy" data-nav="rentbuy">Rent vs Buy</a>. Rate type, term, lump sums and buyer status are set there.');
    else h += rows([['currentHomeValue', { label: 'Home value' }], ['currentMortgageBalance', { label: 'Mortgage balance' }], ['currentMortgageRate', { label: 'Mortgage rate' }], ['currentMortgageYearsLeft', { label: 'Years left' }]]) + owner + note('Your current home, as on My Profile.');
    return h + extras('Housing');
  }
  function utilitiesBody(s) {
    const mode = modeOf(s);
    return (mode === 'rent' ? rows([['renterUtilitiesMo', { label: 'Utilities you pay as a renter' }]]) : rows([['utilElectricity', { label: 'Electricity' }], ['utilGas', { label: 'Natural gas / heating' }], ['utilWater', { label: 'Water' }], ['utilWaste', { label: 'Waste collection' }], ['utilSewer', { label: 'Sewerage' }]])) +
      rows(['bxInternet']) + extras('Utilities');
  }
  function inputs(s) {
    const sym = F.symbol(s.country);
    let h = section('income', 'Income', 'Before tax, for the whole household', 's6',
      rows([['annualIncome', { label: 'Gross household income' }], ['otherAnnualIncome', { label: 'Other income' }], ['avgTaxRatePct', { label: 'Average tax rate' }]]) +
      '<label class="brow"><span class="brow-l">or: take-home pay / mo <i class="tip" tabindex="0" data-tip="If you know what lands in the bank each month, type it here and the average tax rate is worked out from it. Needs a gross income above.">?</i></span><span class="fld-c"><span class="u">' + esc(sym) + '</span><input type="number" inputmode="decimal" min="0" step="100" data-bx="takehome" aria-label="Take-home pay per month"></span></label>');
    h += section('savings', 'Savings and investments', 'What you have today', 's3',
      rows([['liquidCash', { label: 'Cash and savings' }], ['taxableStocks', { label: 'Taxable investments' }], ['registeredAccounts', { label: ui.label('registeredAccounts') }], ['targetSavingsPct', { label: 'Savings target (% of take-home)' }]]) + note('Cash and savings is the money available for a deposit and closing costs.'));
    m.BUDGET_SECTIONS.forEach((d) => {
      let body;
      if (d.key === 'Housing') body = housingBody(s);
      else if (d.key === 'Utilities') body = utilitiesBody(s);
      else if (d.key === 'Debt') body = rows([['otherMonthlyDebt', { label: 'Car loans, student loans, card payments' }]]) + extras('Debt');
      else body = rows(m.BUDGET_ITEMS.filter((b) => b.sec === d.key).map((b) => b.key)) + (d.key === 'Lifestyle' ? rows([['bxLump', { label: 'Living costs not itemised' }]]) : '') + extras(d.key);
      h += section(d.key, d.name, SUB[d.key], d.color, body);
    });
    return h;
  }

  // ---- scenarios ------------------------------------------------------------------------------------------------
  const examples = () => { const plan = E.defaultPlan(); return plan.scenarios; };
  const planner = () => { try { const p = WL.expensePlan.get(); return p && !p.sample ? p.scenarios : []; } catch (e) { return []; } };
  function scenarioSelect() {
    const mine = planner();
    return '<select id="budScenario" aria-label="Load a scenario into the budget"><option value="">Load a scenario…</option><optgroup label="Pre-built examples">' + examples().map((sc) => '<option value="ex:' + esc(sc.id) + '">' + esc(sc.name) + '</option>').join('') + '</optgroup>' +
      (mine.length ? '<optgroup label="From my Expense Planner">' + mine.map((sc) => '<option value="pl:' + esc(sc.id) + '">' + esc(sc.name + ' (' + sc.year + ')') + '</option>').join('') + '</optgroup>' : '') + '</select>';
  }
  function loadScenario(val) {
    const kind = val.slice(0, 2), id = val.slice(3), sc = (kind === 'ex' ? examples() : planner()).find((x) => x.id === id);
    if (!sc) return;
    const patch = E.toBudgetPatch(sc), next = m.merge(app.s, patch), changed = WL.sync.core.diff(m, app.s, next, (k) => ui.label(k));
    if (!changed.length) { app.toast('The budget already uses these figures.'); return; }
    app.modal({ title: 'Load "' + sc.name + '" into the budget?', sticky: true,
      body: '<p class="muted">' + changed.length + ' inputs change' + (kind === 'ex' ? ' to an <b>illustrative example household</b> — not your figures' : '') + '. Because every page shares these inputs, Rent vs Buy, Mortgage and Wealth move too. Savings and investments are not touched.' +
        (E.incomeSkipped(sc) ? ' <b>Income is not changed</b>: this scenario has take-home pay but no gross income, so set your income in the Income section afterwards.' : '') + '</p>' +
        '<div class="twrap scroll-y" style="max-height:260px;margin-top:10px"><table data-nosort><thead><tr><th>Input</th><th class="n">Now</th><th class="n">After</th></tr></thead><tbody>' + changed.map((d) => '<tr><td>' + esc(d.label) + '</td><td class="n">' + esc(String(d.from).slice(0, 28)) + '</td><td class="n"><b>' + esc(String(d.to).slice(0, 28)) + '</b></td></tr>').join('') + '</tbody></table></div>' +
        '<p class="small muted" style="margin-top:10px">To be able to come back, save your current inputs first (Scenario Analysis → Save, or "Save to planner" here).</p>',
      actions: [{ label: 'Cancel' }, { label: 'Load scenario', kind: 'primary', fn: () => { app.patch(patch); app.toast('Loaded "' + sc.name + '"'); } }] });
  }
  document.addEventListener('change', (ev) => { if (ev.target && ev.target.id === 'budScenario') { const v = ev.target.value; ev.target.value = ''; if (v) loadScenario(v); } });

  // ---- custom lines and helper inputs ---------------------------------------------------------------------------
  document.addEventListener('input', (ev) => {
    const el = ev.target, a = el.getAttribute && el.getAttribute('data-bxe');
    if (a) {
      const i = Number(a.split(':')[0]), fld = a.split(':')[1], list = m.parseExtras(app.s.budgetExtras);
      if (!list[i]) return;
      if (fld === 'amt') list[i].amt = num(el.value, 0); else list[i].label = el.value;
      app.set('budgetExtras', JSON.stringify(list), { from: el });
      return;
    }
    if (el.getAttribute && el.getAttribute('data-bx') === 'takehome') {
      const gross = pos(app.s.annualIncome) + pos(app.s.otherAnnualIncome);
      if (gross <= 0) { app.toast('Enter your gross income first — take-home pay is worked out from it.'); return; }
      app.set('avgTaxRatePct', Math.round(clamp(100 - num(el.value, 0) * 12 / gross * 100, 0, 70) * 100) / 100);
    }
  });
  document.addEventListener('toggle', (ev) => { const d = ev.target; if (d && d.classList && d.classList.contains('bsec')) B.open[d.getAttribute('data-sec')] = d.open; }, true);
  const A = app.actions;
  A.bxAdd = (t) => {
    const list = m.parseExtras(app.s.budgetExtras), sec = t.getAttribute('data-sec');
    if (list.length >= 40) { app.toast('Forty custom lines is the limit.'); return; }
    list.push({ sec, label: '', amt: 0 }); B.open[sec] = true;
    app.patch({ budgetExtras: JSON.stringify(list) });
    const inp = document.querySelector('[data-bxe="' + (list.length - 1) + ':label"]'); if (inp) inp.focus();
  };
  A.bxDel = (t) => { const list = m.parseExtras(app.s.budgetExtras); list.splice(Number(t.getAttribute('data-i')), 1); app.patch({ budgetExtras: JSON.stringify(list) }); };
  A.bxPeriod = (t) => { B.period = t.getAttribute('data-period') === 'yr' ? 'yr' : 'mo'; app.render(true); };
  A.bxOpenAll = (t) => { const open = t.getAttribute('data-open') === '1'; ['income', 'savings'].concat(m.BUDGET_SECTIONS.map((d) => d.key)).forEach((k) => (B.open[k] = open)); app.render(true); };
  A.bxCsv = () => {
    const b = m.budget(app.s);
    ui.download('wealthlens_budget.csv', ui.csv([['Category', 'Cost', 'PerMonth', 'PerYear']].concat(b.lines.filter((l) => l.monthly > 0).map((l) => [l.sec, l.label, l.monthly, l.annual])).concat([['', 'Total spending', b.totalMonthly, b.totalAnnual], ['', 'Take-home pay', b.takeHomeMonthly, b.takeHomeMonthly * 12], ['', 'Left over', b.leftMonthly, b.leftAnnual]])), 'text/csv');
    app.toast('Exported — it contains your figures, keep it private');
  };
  A.bxSave = () => {
    const plan = WL.expensePlan.get();
    if (plan.scenarios.length >= 8) { app.toast('The Expense Planner holds eight scenarios — delete one there first.'); return; }
    const b = m.budget(app.s), def = (R.regionList(app.s.country).find((r) => r.code === app.s.region) || { name: app.s.region }).name + ' — ' + (b.mode === 'rent' ? 'rent' : 'buy');
    app.modal({ title: 'Save this budget to the Expense Planner', body: '<p class="muted">Adds the budget as a scenario you can compare side by side, keep in your Google Sheet and load back later. Custom and un-itemised lines are saved under "Everything else".</p><label class="fld wide" style="margin-top:10px"><span class="fld-l">Scenario name</span><input type="text" id="bxName" maxlength="60" value="' + esc(def) + '"></label>',
      actions: [{ label: 'Cancel' }, { label: 'Save scenario', kind: 'primary', fn: (bg) => { const name = (bg.querySelector('#bxName').value || def).trim(); if (WL.expensePlan.add(E.fromBudget(app.s, name, plan.settings.planYear))) { app.toast('Saved "' + name + '" to the Expense Planner'); app.render(true); } else app.toast('Could not save — the planner is full.'); } }] });
  };

  // ---- page ---------------------------------------------------------------------------------------------------------
  app.register({
    id: 'budget', group: 'Overview', title: 'My Budget', nav: 'My Budget',
    layout(x) {
      const tab = x.tab('overview');
      return ui.head('My budget', 'Everything the household earns and spends on one page. These are the same inputs every other page uses, so a change here updates Rent vs Buy, Mortgage, Investing and Wealth — and the other way round.',
        '<div class="bbar">' + scenarioSelect() + '<button class="btn" data-act="bxSave" title="Keep this budget as a scenario in the Expense Planner">Save to planner</button>' +
        '<div class="seg" role="group" aria-label="Show amounts per"><button class="' + (B.period === 'mo' ? 'on' : '') + '" data-act="bxPeriod" data-period="mo">Monthly</button><button class="' + (B.period === 'yr' ? 'on' : '') + '" data-act="bxPeriod" data-period="yr">Yearly</button></div></div>') +
        '<div class="bud"><div class="bud-in" id="budIn">' + inputs(x.s) + '<div class="bbar" style="padding:2px 2px 0"><button class="btn sm ghost" data-act="bxOpenAll" data-open="1">Open all sections</button><button class="btn sm ghost" data-act="bxOpenAll" data-open="0">Close all</button></div></div>' +
        '<div class="bud-out">' + box('budHero') + '<div>' + ui.tabs('budget', [['overview', 'Overview'], ['lines', 'Every line'], ['home', 'How much home?'], ['deposit', 'Deposit trade-off']], tab) + box('budOut', 'stack') + '</div></div></div>';
    },
    update(x) {
      const s = x.s, $ = x.$, $c = x.$c, tab = x.tab('overview'), b = app.memo('budget', () => m.budget(s));
      const yr = B.period === 'yr', k = yr ? 12 : 1, per = yr ? ' / yr' : ' / mo', P$ = (v) => $(v * k);

      // left panel: section totals, per-year hints, take-home helper
      const sum = (id, main, sub) => app.fill('bs_' + id, esc(main) + (sub ? '<small>' + esc(sub) + '</small>' : ''));
      sum('income', $(b.takeHomeMonthly) + ' / mo', 'take-home');
      sum('savings', $c(pos(s.liquidCash) + pos(s.taxableStocks) + pos(s.registeredAccounts)), 'total');
      b.sections.forEach((d) => sum(d.key, $(d.monthly), $c(d.annual) + ' / yr'));
      document.querySelectorAll('#budIn [data-hint]').forEach((el) => { const key = el.getAttribute('data-hint'), v = pos(s[key]); el.textContent = v > 0 ? (perOf(key) === 'mo' ? '= ' + $(v * 12) + ' a year' : '= ' + $(v / 12) + ' a month') : ''; });
      const th = document.querySelector('#budIn [data-bx="takehome"]'); if (th && document.activeElement !== th) th.value = Math.round(b.takeHomeMonthly);

      // hero
      const tone = TONE[b.verdict], rate = b.savingsRatePct, modeName = { rent: 'renting', buy: 'buying the planned home', own: 'in your current home' }[b.mode];
      const why = { comfortable: 'You keep ' + F.pct(rate, 0) + ' of take-home pay — at or above your ' + F.pct(b.targetPct, 0) + ' target.', tight: 'You keep ' + F.pct(rate, 0) + ' of take-home pay, below your ' + F.pct(b.targetPct, 0) + ' target of ' + $(b.targetMonthly) + ' a month.',
        short: 'Spending is ' + $(-b.leftMonthly) + ' a month more than take-home pay.', notallowed: b.reason || 'This loan would not be permitted.', noincome: 'Add your income on the left to see what is left over.' }[b.verdict];
      const scale = Math.max(40, b.targetPct * 1.6), fill = clamp(rate / scale * 100, 0, 100), mark = clamp(b.targetPct / scale * 100, 0, 100);
      const big = b.sections.slice().sort((a, c) => c.monthly - a.monthly)[0];
      const pl = yr ? ' / yr' : ' / mo';
      let tiles = ui.kpi('Take-home pay' + pl, P$(b.takeHomeMonthly), 'Gross ' + $c(b.grossAnnual) + ' a year, ' + F.pct(s.avgTaxRatePct, 1) + ' tax') +
        ui.kpi('Total spending' + pl, P$(b.totalMonthly), yr ? $(b.totalMonthly) + ' a month' : $(b.totalAnnual) + ' a year') +
        ui.kpi('Housing' + pl, P$(b.housingMonthly), b.takeHomeMonthly > 0 ? F.pct(b.housingPct, 0) + ' of take-home pay' : 'Enter income to see the share', { tone: b.takeHomeMonthly > 0 && b.housingPct > 40 ? 'warn' : '', tip: 'Rent, or the mortgage repayment plus property tax, insurance, maintenance and strata. A common rule of thumb keeps housing near 30% of income; it is a guide, not a rule.' });
      if (b.mode === 'buy') tiles += ui.kpi('Mortgage repayment / mo', $(b.payment), b.loan > 0 ? 'Loan ' + $c(b.loan) + ', paid off in ' + (b.paidOff === false ? 'never' : F.years(b.payoffYears)) : 'No loan needed') +
        ui.kpi('Cash needed to buy', $(b.cashToBuy), b.cashAfterPurchase >= 0 ? $c(b.cashAfterPurchase) + ' of your cash is left' : 'Short by ' + $c(-b.cashAfterPurchase) + ' in cash', { tone: b.cashAfterPurchase < 0 ? 'bad' : '' }) +
        ui.kpi('Biggest category', big.name, P$(big.monthly) + per);
      else tiles += ui.kpi(b.mode === 'own' ? 'Mortgage repayment / mo' : 'Rent / mo', $(b.mode === 'own' ? b.payment : s.monthlyRent), b.mode === 'own' ? (b.loan > 0 ? 'Balance ' + $c(b.loan) : 'No mortgage') : 'Plus insurance and utilities') +
        ui.kpi('Emergency fund', b.totalMonthly > 0 ? F.number(div(pos(s.liquidCash), b.totalMonthly), 1) + ' months' : '—', 'Cash ÷ monthly spending', { tip: 'How long your cash would cover this budget with no income. Three to six months is a common cushion.' }) +
        ui.kpi('Biggest category', big.name, P$(big.monthly) + per);
      app.fill('budHero', '<div class="bhero"><div class="bhero-main"><span class="bhero-k">Left over ' + (yr ? 'each year' : 'each month') + ' — ' + esc(modeName) + '</span><span class="bhero-v' + (b.leftMonthly < 0 ? ' tone-bad' : '') + '">' + esc(P$(b.leftMonthly)) + '</span>' +
        '<span class="bhero-s">' + verdictBadge(b.verdict, b.verdictLabel) + ' ' + esc(why) + '</span>' +
        (b.takeHomeMonthly > 0 ? '<div class="bmeter" role="img" aria-label="Savings rate ' + esc(F.pct(rate, 0)) + ', target ' + esc(F.pct(b.targetPct, 0)) + '"><i style="width:' + fill.toFixed(1) + '%"></i><u style="left:' + mark.toFixed(1) + '%"></u></div><div class="bmeter-l"><span>Saving ' + esc(F.pct(Math.max(0, rate), 0)) + ' of take-home pay</span><span>Target ' + esc(F.pct(b.targetPct, 0)) + '</span></div>' : '') +
        '</div>' + tiles + '</div>');

      let h = '';
      if (tab === 'overview') {
        if (b.mode === 'buy' && !b.eligible) h += ui.note('<b>This loan would not be permitted:</b> ' + esc(b.reason) + '.', 'bad');
        if (b.mode === 'buy' && b.cashAfterPurchase < 0) h += ui.note('<b>Not enough cash to buy.</b> The deposit and closing costs come to ' + esc($(b.cashToBuy)) + ' but Cash and savings is ' + esc($(s.liquidCash)) + '. Lower the deposit or the price, or update your savings.', 'warn');
        if (b.mode === 'buy' && pos(s.offsetBalance) > 0 && s.country === 'AU') h += ui.note(b.offsetLowersPayment
          ? '<b>Offset account:</b> ' + esc($(s.offsetBalance)) + ' in offset lowers the repayment from ' + esc($(b.standardPayment)) + ' to <b>' + esc($(b.payment)) + '</b> a month and the loan still runs its full length. A lender must agree to recalculate the repayment — a standard loan keeps it unchanged.'
          : '<b>Offset account:</b> ' + esc($(s.offsetBalance)) + ' in offset does not change the ' + esc($(b.payment)) + ' repayment — that is how a standard principal-and-interest loan works. Less of each repayment is interest, so the loan ends in ' + esc(F.years(b.payoffYears)) + '. To see a lower repayment instead, switch "Offset savings are used to" in the Housing section.');
        if (pos(s.bxLump) > 0) h += ui.note('<b>' + esc($(s.bxLump)) + ' a month is not itemised.</b> It is counted in the total (under Lifestyle). Split it across the categories on the left to see where it really goes.');
        const items = GROUPS.map((g) => ({ label: g[0], value: groupSum(b, g), color: g[2] })).filter((it) => it.value > 0), base = Math.max(b.takeHomeMonthly, b.totalMonthly);
        h += ui.card('Where take-home pay goes', base > 0 ? '<div class="legend">' + items.map((it) => '<span><i class="sq" style="background:var(--' + it.color + ')"></i>' + esc(it.label) + '</span>').join('') + (b.leftMonthly > 0 ? '<span><i class="sq" style="background:color-mix(in srgb, var(--good) 34%, var(--surface))"></i>Left over</span>' : '') + '</div>' +
          '<div class="bflow" role="img" aria-label="' + esc(items.map((it) => it.label + ' ' + Math.round(it.value / base * 100) + '%').join(', ') + (b.leftMonthly > 0 ? ', left over ' + Math.round(b.leftMonthly / base * 100) + '%' : '')) + '">' +
          items.map((it) => '<div style="flex:' + (it.value / base).toFixed(4) + ' 1 0;background:var(--' + it.color + ')" title="' + esc(it.label + ': ' + P$(it.value) + per) + '">' + (it.value / base > 0.07 ? Math.round(it.value / base * 100) + '%' : '') + '</div>').join('') +
          (b.leftMonthly > 0 ? '<div class="left" style="flex:' + (b.leftMonthly / base).toFixed(4) + ' 1 0" title="' + esc('Left over: ' + P$(b.leftMonthly) + per) + '">' + (b.leftMonthly / base > 0.07 ? Math.round(b.leftMonthly / base * 100) + '%' : '') + '</div>' : '') + '</div>' +
          '<p class="small muted" style="margin-top:8px">' + (b.leftMonthly >= 0 ? 'The whole bar is take-home pay of ' + esc(P$(b.takeHomeMonthly) + per) + '; the hatched part is what is left to save or invest.' : 'Spending is larger than take-home pay, so the bar shows spending only.') + '</p>' : '<p class="muted small">Enter your income and costs on the left.</p>',
          { sub: 'Share of take-home pay, ' + (yr ? 'per year' : 'per month') });
        h += '<div class="grid g2">' + ui.card('Spending by category', box('budDonut'), { sub: yr ? 'Per year' : 'Per month' }) + ui.card('Biggest costs', '<div id="budTop" style="--lab:48%"></div>', { sub: 'The ten largest lines' }) + '</div>';
        h += ui.card('By category', ui.table([{ h: 'Category' }, { h: 'Per month', n: 1 }, { h: 'Per year', n: 1 }, { h: 'Share of spending', n: 1 }, { h: 'Share of take-home', n: 1 }],
          b.sections.filter((d) => d.monthly > 0).map((d) => [{ html: ui.dot(d.color) + esc(d.name) }, $(d.monthly), $(d.annual), F.pct(div(d.monthly, b.totalMonthly) * 100, 1), b.takeHomeMonthly > 0 ? F.pct(div(d.monthly, b.takeHomeMonthly) * 100, 1) : '—'])
            .concat([{ cls: 'total', cells: ['Total spending', $(b.totalMonthly), $(b.totalAnnual), '100.0%', b.takeHomeMonthly > 0 ? F.pct(div(b.totalMonthly, b.takeHomeMonthly) * 100, 1) : '—'] }, { cls: 'total', cells: ['Left over', $(b.leftMonthly), $(b.leftAnnual), '—', b.takeHomeMonthly > 0 ? F.pct(rate, 1) : '—'] }])),
          { sub: 'Click a column heading to sort — biggest first, then smallest first' });
        if (b.mode !== 'rent' && b.principalY1 > 0) h += ui.note('<b>Not all of the mortgage repayment is a cost.</b> In the first year about ' + esc($(b.principalY1 / 12)) + ' a month repays the loan (it becomes home equity) and ' + esc($(b.interestY1 / 12)) + ' is interest. Counting only money that is actually spent, the budget is ' + esc($(b.spentMonthly)) + ' a month.');
        app.fill('budOut', h);
        C.donut(document.getElementById('budDonut'), { items: items.map((it) => ({ label: it.label, value: it.value * k, color: it.color })), fmt: $, centerLabel: yr ? 'Per year' : 'Per month' });
        const secColor = {}; m.BUDGET_SECTIONS.forEach((d) => (secColor[d.key] = d.color));
        C.hbars(document.getElementById('budTop'), { items: b.lines.filter((l) => l.monthly > 0).sort((a, c) => c.monthly - a.monthly).slice(0, 10).map((l) => ({ label: l.label, value: l.monthly * k, color: secColor[l.sec] })), fmt: $ });
      } else if (tab === 'lines') {
        const secName = {}; m.BUDGET_SECTIONS.forEach((d) => (secName[d.key] = d));
        const shown = b.lines.filter((l) => l.monthly > 0);
        h += ui.card('Every line of the budget', shown.length ? ui.table([{ h: 'Cost' }, { h: 'Category' }, { h: 'Per month', n: 1 }, { h: 'Per year', n: 1 }, { h: 'Share of spending', n: 1 }],
          shown.map((l) => [{ text: l.label, sub: l.custom ? 'Your own line' : l.computed ? (l.note || 'Calculated') : '' }, { html: ui.dot(secName[l.sec].color) + esc(secName[l.sec].name) }, $(l.monthly), $(l.annual), F.pct(div(l.monthly, b.totalMonthly) * 100, 1)])
            .concat([{ cls: 'total', cells: ['Total spending', '', $(b.totalMonthly), $(b.totalAnnual), '100.0%'] }])) : '<p class="muted small">Nothing entered yet — add your costs on the left.</p>',
          { sub: shown.length + ' lines with an amount · click "Per month" to rank them from biggest to smallest', tools: '<button class="btn sm" data-act="bxCsv">Download CSV</button>' });
        app.fill('budOut', h);
      } else if (tab === 'home') {
        const L = app.memo('budgetLadder', () => m.budgetLadder(s)), cn = R.country(s.country);
        const none = L.rent.takeHomeMonthly <= 0 ? 'Enter income' : 'None at this deposit';
        h += '<div class="grid g3">' + ui.kpi('Comfortable up to', L.maxAtTarget === null ? none : $(L.maxAtTarget), 'Highest price that still leaves your ' + F.pct(s.targetSavingsPct, 0) + ' savings target', { accent: true }) +
          ui.kpi('Stretch limit', L.maxBreakEven === null ? none : $(L.maxBreakEven), 'Highest price before spending exceeds take-home pay', { tone: 'warn' }) +
          ui.kpi('Lender tests allow', L.maxLender === null ? 'Enter income' : $(L.maxLender), cn.name + ' qualifying-rate tests on your gross income', { tip: 'The published lender ratios applied to the numbers you entered. A lender also looks at credit history, employment and the property, and may lend less.' }) + '</div>';
        h += ui.note('Each row buys a home at that price with the <b>same deposit of ' + esc($(L.deposit)) + '</b> (change it under Housing on the left) and the rest of your budget unchanged. Property tax and insurance scale with the price; maintenance stays at ' + esc(F.pct(s.maintPct, 1)) + ' of value. Mathematical affordability is not loan approval.');
        const saved = (v) => (L.rent.takeHomeMonthly > 0 ? F.pct(v, 0) + ' of pay kept' : '');
        const rentRow = { cls: 'pin', cells: [{ text: 'Rent instead', sub: $(s.monthlyRent) + ' a month rent' }, { html: verdictBadge(L.rent.verdict, SHORT[L.rent.verdict]) }, '—', $(L.rent.housingMonthly), { text: $(L.rent.leftMonthly), sub: saved(L.rent.savingsRatePct) }, '—', ''] };
        h += ui.card('The same household at different prices', ui.table([{ h: 'Home price' }, { h: 'Verdict' }, { h: 'Mortgage / mo', n: 1 }, { h: 'Housing / mo', n: 1 }, { h: 'Left over / mo', n: 1 }, { h: 'Cash to buy', n: 1 }, { h: '' }],
          [rentRow].concat(L.rows.map((r) => ({ cls: r.current ? 'hl' : '', cells: [{ text: $(r.price), sub: r.loan > 0 ? 'Loan ' + $c(r.loan) + ' · ' + F.pct(r.depositPct, 0) + ' deposit' : 'No loan — paid in cash' }, { html: verdictBadge(r.verdict, SHORT[r.verdict]) + '<span class="sub">' + esc(!r.eligible ? r.reason : r.lenderPass === null ? '' : r.lenderPass ? 'Lender tests: pass' : 'Lender tests: over the limit') + '</span>' }, $(r.payment), $(r.housingMonthly), { text: $(r.leftMonthly), sub: saved(r.savingsRatePct) },
            { text: $(r.cashToBuy), sub: r.cashAfterPurchase < 0 ? 'Short by ' + $c(-r.cashAfterPurchase) : '' },
            { html: r.current ? '<span class="small muted">Your plan</span>' : '<button class="btn sm" data-set=\'' + esc(JSON.stringify({ homePrice: r.price, budgetHousing: 'buy' })) + '\'>Use</button>' }] })))),
          { sub: 'Your planned price is highlighted · "Use" makes that price your plan on every page' });
        h += ui.card('Left over each month at each price', box('budLad'), { sub: 'After all spending; a negative bar means the budget does not balance' });
        app.fill('budOut', h);
        C.hbars(document.getElementById('budLad'), { items: [{ label: 'Rent instead', value: L.rent.leftMonthly, color: 's3' }].concat(L.rows.map((r) => ({ label: $c(r.price), value: r.leftMonthly, color: 's1' }))), fmt: $ });
      } else {
        const D = app.memo('depositTradeoff', () => m.depositTradeoff(s)), cn = R.country(s.country), bn = D.bestNetWorth, bb = D.bestBreathing, H = D.horizon;
        const all = D.rows.filter((r) => r.eligible), cash = all.find((r) => r.pct === 100);
        let msg = '';
        if (bn && bb) msg = '<b>Most breathing room:</b> a ' + esc(F.pct(bb.pct, 0)) + ' deposit leaves ' + esc($(bb.leftMonthly)) + ' a month. <b>Highest net worth after ' + H + ' years:</b> a ' + esc(F.pct(bn.pct, 0)) + ' deposit, ' + esc($c(bn.netWorth)) +
          (cash && cash !== bn ? ' — ' + esc($c(bn.netWorth - cash.netWorth)) + ' more than paying cash' : '') + '. ' + (D.rent.netWorth > bn.netWorth ? 'Renting and investing ends higher still, at ' + esc($c(D.rent.netWorth)) + '.' : 'Renting and investing ends at ' + esc($c(D.rent.netWorth)) + '.');
        h += '<div class="verdict"><div><div class="verdict-k">Low payments or more invested?</div><div class="verdict-s" style="margin-top:4px">' + (msg || 'Enter a home price to compare deposit sizes.') + '</div></div></div>';
        if (D.capitalGap > 0.5) h += ui.note('Your cash and savings (' + esc($(D.capital)) + ') do not cover the largest deposit here. So that the options can be compared fairly, every one starts with ' + esc($(D.W0)) + '; "Cash left after buying" shows which ones you could actually fund today.', 'warn');
        h += ui.card($(s.homePrice) + ' home: deposit sizes side by side', ui.table([{ h: 'Deposit' }, { h: 'Repayment / mo', n: 1 }, { h: 'Left over / mo', n: 1 }, { h: 'Cash left after buying', n: 1 }, { h: 'Net worth in ' + H + ' yrs', n: 1 }, { h: 'vs renting', n: 1 }],
          D.rows.map((r) => ({ cls: r.custom ? 'hl' : '', cells: [{ text: F.pct(r.pct, r.pct % 1 ? 1 : 0) + ' — ' + $c(r.deposit), sub: (r.custom ? 'Your plan · ' : '') + (!r.eligible ? 'Not permitted: ' + r.reason : 'Loan ' + $c(r.loan) + (r.insurance > 0 ? ' incl. ' + $c(r.insurance) + ' insurance' : '')) }, { text: $(r.payment), sub: $c(r.interestTotal) + ' interest in ' + H + ' yrs' }, $(r.leftMonthly),
            { text: $(r.cashAfterPurchase), sub: r.cashAfterPurchase < 0 ? 'Not enough cash today' : '' }, { html: '<b>' + esc($(r.netWorth)) + '</b>' }, $(r.netWorth - D.rent.netWorth)] }))
            .concat([{ cls: 'pin', cells: [{ text: 'Rent and invest', sub: 'Reference' }, '—', $(D.rent.leftMonthly), $(D.capital), { html: '<b>' + esc($(D.rent.netWorth)) + '</b>' }, '—'] }])),
          { sub: 'Left over is today\'s monthly budget; net worth is after ' + H + ' years with the difference invested' });
        h += '<div class="grid g2">' + ui.card('Breathing room', box('budDepLeft'), { sub: 'Left over each month today, by deposit' }) + ui.card('Net worth after ' + H + ' years', box('budDepNw'), { sub: 'Home equity after selling costs plus investments after tax' }) + '</div>';
        h += ui.card('How to read this', '<ul class="list-plain">' +
          '<li><b>Two different questions.</b> "Left over" is how the month feels today — a bigger deposit means a smaller repayment and more room to breathe. "Net worth" is where you end up — a smaller deposit leaves more money invested from day one.</li>' +
          '<li><b>Like for like.</b> Every option starts with the same ' + esc($(D.W0)) + ' and pays out the same amount each month; whoever pays less for housing invests the difference. That is the same engine as <a href="#rentbuy" data-nav="rentbuy" data-nav-tab="deposits">Rent vs Buy → Deposit size</a>.</li>' +
          '<li><b>Tax.</b> Investments are taxed with your settings (dividends ' + esc(F.pct(s.divTaxPct, 0)) + ', ' + esc(F.pct(s.cgInclusionPct, 0)) + ' of gains at ' + esc(F.pct(s.marginalTaxRate, 0)) + ', ' + esc(F.pct(s.shelteredPct, 0)) + ' sheltered). ' + esc(cn.capitalGainsNote) + '</li>' +
          '<li><b>Owner costs are in.</b> Property tax, insurance, maintenance, strata, utilities, closing costs and selling costs are charged to every buying option; rent, renter\'s insurance and utilities to the renter.</li>' +
          '<li><b>Assumptions, not forecasts.</b> Home growth ' + esc(F.pct(s.homeApprecPct, 1)) + ', investment return ' + esc(F.pct(s.stockReturnPct, 1)) + ', rent growth ' + esc(F.pct(s.rentGrowthPct, 1)) + ' a year over ' + H + ' years. Change them on Rent vs Buy; small changes can flip the ranking.</li></ul>');
        app.fill('budOut', h);
        const labs = D.rows.map((r) => F.pct(r.pct, r.pct % 1 ? 1 : 0)).concat(['Rent']);
        C.columns(document.getElementById('budDepLeft'), { labels: labs, series: [{ name: 'Left over / mo', color: 's1', values: D.rows.map((r) => r.leftMonthly).concat([D.rent.leftMonthly]) }], fmt: $, axisFmt: $c, height: 250, xTitle: 'Deposit' });
        C.columns(document.getElementById('budDepNw'), { labels: labs, stacked: true, series: [{ name: 'Home equity', color: 's4', values: D.rows.map((r) => r.equity).concat([0]) }, { name: 'Investments after tax', color: 's7', values: D.rows.map((r) => r.portfolio).concat([D.rent.portfolio]) }], fmt: $, axisFmt: $c, height: 250, xTitle: 'Deposit' });
      }
    }
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
