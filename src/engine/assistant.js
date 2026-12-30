/* WealthLens engine — decision assistant and glossary (pure).
 *
 * This is NOT a generative AI. It matches the question to a topic, runs the same calculation
 * engine the pages use on the current inputs, and reports the numbers with their assumptions.
 * It cannot invent a figure: every number in an answer is an engine output.
 */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const { num, pos, bool } = WL.core;
  const F = WL.fmt, m = WL.model, R = WL.rules;

  const GLOSSARY = [
    ['Adjusted Cost Base (ACB)', 'What your investments cost you for tax purposes: money put in plus dividends that were taxed and then reinvested. Capital gains tax applies only to the value above the ACB, so reinvested dividends are never taxed twice.'],
    ['Amortisation', 'The total time over which a mortgage is repaid in full. A longer amortisation lowers the payment but increases total interest.'],
    ['Capital gains inclusion / CGT discount', 'Only part of a capital gain is taxed. Canada includes one-half of the gain in income; Australia gives a 50% discount on assets held more than 12 months. Your home is normally exempt in both countries.'],
    ['Cap rate', 'Net operating income ÷ property price. The yield a rental would earn with no mortgage.'],
    ['Cash-flow parity', 'The rule that makes the rent-vs-buy comparison fair: every strategy starts with the same money and spends the same amount each month. Whoever pays less for housing invests the difference.'],
    ['Cash-on-cash return', 'Annual cash flow from a rental ÷ the cash you put in (deposit plus closing costs).'],
    ['CMHC insurance', 'Mortgage default insurance required in Canada when the down payment is under 20%. The premium is added to the loan.'],
    ['Compounding (mortgage)', 'How often interest is added. Canadian fixed-rate mortgages compound twice a year by law; variable-rate and Australian mortgages compound monthly. Same quoted rate, slightly different cost.'],
    ['DRIP', 'Dividend reinvestment plan: dividends automatically buy more of the investment instead of being paid out as cash.'],
    ['Debt service ratios (GDS / TDS)', 'Canadian lender tests. GDS = housing costs ÷ gross income; TDS = housing costs plus other debt payments ÷ gross income, both measured at the stress-test rate.'],
    ['Equity', 'The part of the home you own: value minus the mortgage. WealthLens shows equity after estimated selling costs.'],
    ['Financial independence (FI)', 'The point where your investments can pay for your spending indefinitely. FI number = annual spending ÷ safe withdrawal rate.'],
    ['First Home Owner Grant', 'A cash grant from Australian states for eligible first-home buyers, usually only for newly built homes under a price cap.'],
    ['Internal rate of return (IRR)', 'The annual return that makes all the money you put in and took out balance. It accounts for timing, so it is the fairest single return figure for irregular cash flows.'],
    ['Land transfer tax / stamp duty', 'A one-off tax paid when you buy property. Rules and first-home concessions differ by province and state.'],
    ['Lenders Mortgage Insurance (LMI)', 'Australian insurance charged when the deposit is under 20%. It protects the lender, not you.'],
    ['Loan-to-value ratio (LTV / LVR)', 'Loan ÷ property value. A 20% deposit is an 80% LTV.'],
    ['Negative gearing', 'When a rental property\'s deductible costs exceed its rent, the loss reduces tax on your other income. Common in Australia.'],
    ['Net operating income (NOI)', 'Rent collected minus operating costs, before mortgage payments and tax.'],
    ['Offset account', 'An Australian savings account linked to the mortgage. Its balance is subtracted from the loan before interest is calculated, while the cash stays accessible.'],
    ['Opportunity cost', 'What money would have earned elsewhere. Cash tied up in a deposit cannot be invested, which is why a bigger deposit is not automatically better.'],
    ['Principal and interest', 'Each mortgage payment has two parts: interest (the cost of borrowing) and principal (repaying the loan, which builds equity).'],
    ['Real vs nominal', 'Nominal values are in future dollars. Real values remove inflation and show buying power in today\'s dollars.'],
    ['Redraw facility', 'Lets Australian borrowers take back extra repayments they made. Similar in effect to an offset account, with less flexibility.'],
    ['Reverse mortgage', 'A loan for older homeowners with no regular repayments. Interest is added to the debt, which is repaid when the home is sold.'],
    ['Safe withdrawal rate', 'The share of a portfolio withdrawn each year in retirement. 4% is a widely used rule of thumb from historical US data; it is not a guarantee.'],
    ['Stress test', 'Lenders check you could still afford the mortgage at a higher rate: in Canada the greater of 5.25% or your rate + 2%; in Australia your rate + 3%.'],
    ['Time-weighted return', 'The return of the investment itself, ignoring when you added money. Use it to compare funds; use IRR to measure your own experience.']
  ].map(([term, def]) => ({ term, def }));

  const SUGGESTIONS = [
    'Should I buy or continue renting?',
    'How much property can I afford?',
    'What happens if I increase my deposit?',
    'Is it better to pay off my mortgage or invest?',
    'How much wealth could I accumulate in 20 years?',
    'What happens if mortgage rates increase?',
    'How does moving from Canada to Australia change my outcome?',
    'When can I become financially independent?'
  ];

  function classify(q) {
    const t = ' ' + String(q || '').toLowerCase() + ' ';
    const has = (...w) => w.some((x) => t.indexOf(x) >= 0);
    if (has('what is ', 'what are ', 'what does ', 'define ', 'explain ', 'meaning of')) { const g = glossaryMatch(t); if (g) return { topic: 'glossary', entry: g }; }
    if (has('canada', 'australia', 'countr', 'move to', 'moving')) return { topic: 'country' };
    if (has('afford', 'borrow', 'how much property', 'how much house', 'how much home', 'qualif')) return { topic: 'afford' };
    if (has('deposit', 'down payment', 'downpayment')) return { topic: 'deposit' };
    if (has('pay off', 'payoff', 'prepay', 'extra payment', 'pay down', 'pay extra') || (has('mortgage') && has('invest'))) return { topic: 'payoff' };
    if (has('rate') && has('increase', 'rise', 'go up', 'higher', 'hike', 'spike')) return { topic: 'rates' };
    if (has('retire', 'independen', ' fi ', 'fire')) return { topic: 'fi' };
    if (has('wealth', 'net worth', 'accumulate', 'how rich', 'in ' ) && /\b(\d{1,2})\s*(year|yr)/.test(t)) return { topic: 'wealth', years: Math.min(60, Math.max(1, parseInt(/\b(\d{1,2})\s*(year|yr)/.exec(t)[1], 10))) };
    if (has('wealth', 'net worth', 'accumulate')) return { topic: 'wealth', years: 20 };
    if (has('rent', 'buy', 'cash', 'own')) return { topic: 'rentbuy' };
    const g = glossaryMatch(t);
    if (g) return { topic: 'glossary', entry: g };
    return { topic: 'overview' };
  }
  function glossaryMatch(t) {
    let best = null, bestLen = 0;
    GLOSSARY.forEach((g) => {
      g.term.toLowerCase().split(/[()/,]| vs | and /).map((x) => x.trim()).filter((x) => x.length >= 3).forEach((key) => { if (t.indexOf(key) >= 0 && key.length > bestLen) { best = g; bestLen = key.length; } });
    });
    return best;
  }

  /**
   * Answer a question from the engine. Returns { topic, title, paragraphs[], bullets[], assumptions[], page }.
   * All strings are plain text (the UI escapes them).
   */
  function answer(question, state) {
    const s = m.sanitize(state), c = s.country;
    const $ = (v) => F.money(v, c), k = classify(question);
    const out = { topic: k.topic, title: '', paragraphs: [], bullets: [], assumptions: [], page: null };
    const baseAssumptions = () => [
      'Home ' + $(s.homePrice) + ', appreciation ' + F.pct(s.homeApprecPct) + '/yr; rent ' + $(s.monthlyRent) + '/mo growing ' + F.pct(s.rentGrowthPct) + '/yr',
      'Mortgage ' + F.pct(s.mortgageRate, 2) + ' ' + s.rateType + ', ' + num(s.amortYears) + '-year amortisation; investments ' + F.pct(s.stockReturnPct) + '/yr before ' + F.pct(s.investFeePct, 2) + ' fees',
      'Tax: marginal ' + F.pct(s.marginalTaxRate) + ', dividends ' + F.pct(s.divTaxPct) + ', ' + F.pct(s.shelteredPct, 0) + ' of investing sheltered',
      'Rules: ' + R.country(c).name + ' / ' + R.region(c, s.region).name + ', rule set ' + R.get().meta.rulesVersion
    ];

    if (k.topic === 'glossary') {
      out.title = k.entry.term; out.paragraphs.push(k.entry.def); return out;
    }
    if (k.topic === 'rentbuy' || k.topic === 'overview') {
      const p = m.parity(s);
      out.page = 'rentbuy';
      out.title = 'Rent vs buy over ' + p.horizon + ' years';
      if (k.topic === 'overview') out.paragraphs.push('I answer from your current inputs. Here is the headline comparison; ask about affordability, deposits, paying off the mortgage, rate rises, wealth in N years, or Canada vs Australia for more.');
      out.paragraphs.push((p.winner ? p.winner.label : '—') + ' finishes ahead by ' + $(p.margin) + ' in after-tax net worth after ' + p.horizon + ' years. All strategies start with ' + $(p.W0) + ' and spend the same amount every month.');
      p.strategies.forEach((x) => out.bullets.push(x.label + ': net worth ' + $(x.final.netWorth) + ' — housing costs ' + $(x.first.outMo) + '/mo and invests ' + $(x.first.investMo) + '/mo in year 1' + (x.type === 'buy' && x.breakEvenYear ? '; ahead of renting from year ' + x.breakEvenYear : '') + (x.eligible ? '' : ' (not permitted: ' + x.reason + ')')));
      if (p.capitalGap > 0) out.paragraphs.push('Note: the comparison assumes ' + $(p.W0) + ' of starting capital, which is ' + $(p.capitalGap) + ' more than the cash in your profile.');
      out.paragraphs.push('This is a projection, not a prediction: a one-point change in home appreciation or investment return can change the winner. Test it on the Scenario Analysis page.');
      out.assumptions = baseAssumptions();
      return out;
    }
    if (k.topic === 'afford') {
      const mp = m.mortgagePlan(s), a = mp.affordability, rev = m.reverseAffordability(s);
      out.page = 'mortgage';
      out.title = 'Affordability';
      out.paragraphs.push('The planned ' + $(s.homePrice) + ' home with ' + Math.round(num(s.downPaymentPct) * 10) / 10 + '% down needs ' + $(mp.purchase.upfront) + ' in cash and costs ' + $(mp.totalMonthly) + '/mo all-in (' + $(mp.monthlyPI) + ' mortgage + ' + $(mp.carrying) + ' running costs).');
      if (c === 'CA') out.paragraphs.push('Lender test at ' + F.pct(a.stressRate, 2) + ': GDS ' + F.pct(a.gds) + ' (limit ' + a.gdsMax + '%), TDS ' + F.pct(a.tds) + ' (limit ' + a.tdsMax + '%) — ' + (a.pass ? 'within the usual limits.' : 'above the usual limits.'));
      else out.paragraphs.push('Serviceability at ' + F.pct(a.stressRate, 2) + ' (rate + 3%): repayments would take ' + F.pct(a.serviceRatio) + ' of gross income and debt is ' + num(a.dti).toFixed(1) + '× income — ' + (a.pass ? 'inside the planning limits used here.' : 'outside the planning limits used here.'));
      out.bullets.push('Maximum price on your ' + $(s.revTargetBudget) + '/mo budget: ' + $(rev.byBudget.maxPrice) + ' (limited by ' + rev.byBudget.binding + ')');
      out.bullets.push('Maximum price on income tests alone: ' + $(rev.byIncome.maxPrice));
      out.bullets.push('Maximum price meeting both: ' + $(rev.byBoth.maxPrice) + ' with a ' + $(rev.byBoth.loan) + ' mortgage');
      out.paragraphs.push('This is mathematical affordability. A lender also weighs credit history, employment type and living expenses, so approval can differ.');
      out.assumptions = ['Gross income ' + $(pos(s.annualIncome) + pos(s.otherAnnualIncome)) + ', other debt ' + $(s.otherMonthlyDebt) + '/mo', 'Cash for deposit and closing ' + $(s.revDownCash), a.basis];
      return out;
    }
    if (k.topic === 'deposit') {
      const d = m.deposits(s), buys = d.strategies.filter((x) => x.type === 'buy' && x.eligible);
      out.page = 'rentbuy';
      out.title = 'Deposit size over ' + d.horizon + ' years';
      const best = buys.slice().sort((a, b) => b.final.netWorth - a.final.netWorth)[0];
      if (best) out.paragraphs.push('With the same starting money (' + $(d.W0) + ') and the same monthly budget, a ' + best.label.toLowerCase() + ' gives the highest net worth: ' + $(best.final.netWorth) + '.');
      buys.forEach((x) => out.bullets.push(x.label + ': cash needed ' + $(x.upfront) + ', mortgage ' + $(x.pu.loan) + ', payment ' + $(x.payment0) + '/mo, interest paid ' + $(x.totals.interest) + ', net worth ' + $(x.final.netWorth)));
      d.strategies.filter((x) => !x.eligible).forEach((x) => out.bullets.push(x.label + ': not permitted — ' + x.reason));
      out.paragraphs.push('A larger deposit cuts interest and insurance but leaves less invested. Whether it wins depends on the gap between your after-tax investment return and the mortgage rate.');
      out.assumptions = baseAssumptions();
      return out;
    }
    if (k.topic === 'payoff') {
      const o = m.optimisation(s), e = o.extra;
      out.page = 'optimise';
      out.title = 'Pay down the mortgage or invest?';
      if (o.loan.balance <= 0) { out.paragraphs.push('There is no mortgage balance to analyse. Enter one on the Mortgage Optimisation page.'); return out; }
      out.paragraphs.push('Putting ' + $(s.optExtraMo) + '/mo extra' + (pos(s.optLumpSum) > 0 ? ' and a ' + $(s.optLumpSum) + ' lump sum' : '') + ' against the ' + $(o.loan.balance) + ' mortgage saves ' + $(e.interestSaved) + ' of interest and ' + F.years(e.yearsSaved) + '. Investing the same money instead ends ' + $(Math.abs(e.advantageInvest)) + (e.advantageInvest >= 0 ? ' ahead' : ' behind') + ' after ' + e.horizon + ' years.');
      out.bullets.push('Prepay path: net position ' + $(e.prepay.netWorth) + (e.prepay.payoffYears ? ', mortgage gone in ' + F.years(e.prepay.payoffYears) : ''));
      out.bullets.push('Invest path: net position ' + $(e.invest.netWorth) + ', portfolio ' + $(e.invest.endPortfolio) + ' after tax');
      out.bullets.push('Prepaying earns a certain ' + F.pct(e.mortgageEffectivePct, 2) + ' a year after tax; investing is expected to earn ' + F.pct(num(s.stockReturnPct) - pos(s.investFeePct), 2) + ' before tax, with risk');
      out.paragraphs.push('Both paths spend the same total each month; once a mortgage is repaid, its payments are invested.');
      out.assumptions = baseAssumptions();
      return out;
    }
    if (k.topic === 'rates') {
      const r = m.stress(s, 'rates'), mp = m.mortgagePlan(s);
      out.page = 'scenarios';
      out.title = 'If mortgage rates rise 2 points';
      const pay2 = WL.mortgage.payment(mp.purchase.loan, num(s.mortgageRate) + 2, s.amortYears, 12, mp.comp);
      out.paragraphs.push('On a ' + $(mp.purchase.loan) + ' mortgage the payment would go from ' + $(mp.monthlyPI) + ' to ' + $(pay2) + ' a month (+' + $(pay2 - mp.monthlyPI) + ') if the full 2 points applied today.');
      r.shocked.strategies.forEach((x, i) => out.bullets.push(x.label + ': ' + r.shocked.horizon + '-year net worth ' + $(x.final.netWorth) + ' (' + (x.final.netWorth - r.base.strategies[i].final.netWorth >= 0 ? '+' : '−') + $(Math.abs(x.final.netWorth - r.base.strategies[i].final.netWorth)).replace('−', '') + ' vs base)'));
      out.paragraphs.push(s.rateType === 'variable' ? 'Your rate is variable, so the rise applies from year ' + r.year + '.' : 'Your rate is fixed, so the rise applies at the first renewal on or after year ' + r.year + '.');
      out.assumptions = baseAssumptions();
      return out;
    }
    if (k.topic === 'wealth') {
      const w = m.wealth(s), yrs = k.years, row = w.at(Math.round(num(s.currAge)) + yrs) || w.end, start = w.rows[0];
      out.page = 'wealth';
      out.title = 'Projected wealth in ' + yrs + ' years';
      out.paragraphs.push('On your current path, net worth grows from ' + $(start.netWorth) + ' to about ' + $(row.netWorth) + ' at age ' + row.age + ' — ' + $(row.netWorthReal) + ' in today\'s dollars.');
      out.bullets.push('Investments: ' + $(row.portfolio) + '; home equity: ' + $(row.homeEquity));
      ['conservative', 'optimistic'].forEach((key) => { const r2 = m.wealth(m.applyScenario(s, key)); const x = r2.at(row.age) || r2.end; out.bullets.push(m.SCENARIO_DELTAS[key].label + ' scenario: ' + $(x.netWorth)); });
      const p = m.parity(Object.assign({}, s, { rvbHorizon: Math.min(60, yrs) }));
      out.bullets.push('Housing decision over the same period: ' + p.strategies.map((x) => x.label + ' ' + $(x.final.netWorth)).join('; '));
      out.assumptions = baseAssumptions().concat(['Take-home pay ' + $(m.finances(s).netMonthly) + '/mo, saving ' + $(m.finances(s).surplusMonthly) + '/mo today']);
      return out;
    }
    if (k.topic === 'fi') {
      const f = m.finances(s), paths = [['current', 'Current path'], ['rent', 'Rent & invest'], ['buy', 'Buy with mortgage'], ['cash', 'Buy with the cash strategy']];
      out.page = 'wealth';
      out.title = 'Financial independence';
      out.paragraphs.push('Your FI number today is ' + $(f.fiNumber) + ' (spending ÷ a ' + F.pct(s.swrPct, 2) + ' withdrawal rate' + (f.balance.mortgage > 0 ? ' plus the mortgage' : '') + '). You hold ' + $(f.balance.investable) + ' of investable assets — ' + F.pct(f.fiPct) + ' of the way.');
      paths.forEach(([key, label]) => { const w = m.wealth(s, key); out.bullets.push(label + ': ' + (w.fiAge ? 'financially independent at age ' + w.fiAge : 'not reached by age ' + w.end.age) + (w.sustainable ? '' : '; savings run out at age ' + w.depletedAge)); });
      out.assumptions = baseAssumptions();
      return out;
    }
    if (k.topic === 'country') {
      const other = c === 'CA' ? 'AU' : 'CA';
      const alt = m.sanitize(Object.assign({}, s, { country: other, region: other === 'AU' ? 'VIC' : 'AB', rateType: other === 'AU' ? 'variable' : 'fixed' }));
      const a = m.mortgagePlan(s), b = m.mortgagePlan(alt), pa = m.parity(s), pb = m.parity(alt);
      const name = (st) => R.country(st.country).name + ' (' + R.region(st.country, st.region).name + ')';
      out.page = 'rentbuy';
      out.title = name(s) + ' vs ' + name(alt);
      out.paragraphs.push('Same numbers, different rules. I applied ' + name(alt) + ' taxes, insurance and mortgage compounding to your current inputs — amounts are in each country\'s own dollars with no currency conversion, and prices, rents and rates are NOT adjusted to the other market.');
      [[s, a, pa], [alt, b, pb]].forEach(([st, mp, p]) => out.bullets.push(name(st) + ': transfer tax ' + F.money(mp.purchase.transfer.tax, st.country) + ', insurance ' + F.money(mp.purchase.insurance.premium, st.country) + ', cash to close ' + F.money(mp.purchase.upfront, st.country) + ', payment ' + F.money(mp.monthlyPI, st.country) + '/mo, winner over ' + p.horizon + ' yrs: ' + (p.winner ? p.winner.label : '—') + ' by ' + F.money(p.margin, st.country)));
      out.paragraphs.push('For a real comparison, load a preset for the other country (or enter local prices, rents, rates and tax rates) and save each as a scenario.');
      out.assumptions = baseAssumptions();
      return out;
    }
    return out;
  }

  WL.assistant = { GLOSSARY, SUGGESTIONS, classify, answer };
})(typeof globalThis !== 'undefined' ? globalThis : this);
