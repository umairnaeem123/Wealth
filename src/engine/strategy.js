/* WealthLens engine — equity release (reverse mortgage & alternatives) and mortgage optimisation (pure). */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const { num, div, pos, monthlyRate } = WL.core;
  const R = WL.rules, M = WL.mortgage, I = WL.invest;

  /**
   * Reverse mortgage vs HELOC vs downsizing vs sell-and-rent over the same horizon, each
   * releasing the same cash (lump sum today + a monthly amount).
   * o: { age, homeValue, existingMortgage, ratePct, years, lump, monthly, growthPct, country, region,
   *      helocRatePct, downsizePct, sellPct, rentMo, rentGrowthPct, stock:{...}, tax:{...} }
   */
  function equityRelease(o) {
    const c = o.country, rr = R.country(c).reverse;
    const years = Math.max(1, Math.min(45, Math.round(num(o.years, 15))));
    const value0 = pos(o.homeValue), existing = pos(o.existingMortgage);
    const ltv = R.reverseMaxLtv(o.age, c);
    const maxLoan = value0 * ltv / 100;
    const eligible = ltv > 0 && existing <= maxLoan && value0 > 0;
    const available = eligible ? Math.max(0, maxLoan - existing) : 0;
    const wantLump = pos(o.lump), wantMonthly = pos(o.monthly);
    const hm = monthlyRate(o.growthPct);
    const sr = I.monthlyRates((o.stock || {}).returnPct, (o.stock || {}).divYieldPct, (o.stock || {}).feePct);
    const tx = I.taxRates(o.tax || {});
    const sellPct = pos(o.sellPct) / 100;

    // --- Reverse mortgage: interest capitalises; total advances are capped at the age-based limit.
    const rvM = M.periodicRate(o.ratePct, 12, rr.compounding);
    const rv = { key: 'reverse', label: 'Reverse mortgage', rows: [] };
    {
      const lump = Math.min(wantLump, available);
      let advanced = existing + lump, debt = advanced, value = value0, drawn = 0, stopYear = null;
      rv.rows.push({ year: 0, age: num(o.age), homeValue: value, debt, equity: Math.max(0, value - debt) });
      for (let y = 1; y <= years; y++) {
        for (let m = 0; m < 12; m++) {
          value *= 1 + hm; debt *= 1 + rvM;
          const d = eligible ? Math.min(wantMonthly, Math.max(0, maxLoan - advanced)) : 0;
          if (d < wantMonthly - 0.005 && stopYear === null && wantMonthly > 0) stopYear = y;
          debt += d; advanced += d; drawn += d;
        }
        rv.rows.push({ year: y, age: num(o.age) + y, homeValue: value, debt, equity: Math.max(0, value - debt) });
      }
      const last = rv.rows[years];
      rv.cashUpfront = lump; rv.cashMonthly = eligible ? wantMonthly : 0; rv.totalCash = lump + drawn; rv.monthlyCost = 0;
      rv.endDebt = last.debt; rv.endEstate = last.equity; rv.endHome = last.homeValue;
      rv.note = !eligible ? (ltv <= 0 ? 'Not available below age ' + rr.minAge + '.' : 'The existing mortgage exceeds the age-based borrowing limit.')
        : 'No repayments; interest compounds. ' + (stopYear ? 'Monthly advances stop in year ' + stopYear + ' when the limit is reached. ' : '') + (last.debt > last.homeValue ? 'Debt exceeds the home value — the no-negative-equity guarantee limits the estate to zero.' : '');
      rv.eligible = eligible; rv.negativeEquity = last.debt > last.homeValue;
    }

    // --- HELOC: same cash drawn, interest paid monthly out of pocket.
    const hl = { key: 'heloc', label: R.country(c).name === 'Australia' ? 'Line of credit (interest-only)' : 'HELOC (interest-only)' };
    {
      const cap = value0 * R.country(c).heloc.maxLtvPct / 100;
      const room = Math.max(0, cap - existing);
      const lump = Math.min(wantLump, room);
      const rate = num(o.helocRatePct) / 100 / 12;
      let debt = existing + lump, value = value0, interestPaid = 0, drawn = 0, firstInt = debt * rate, lastInt = 0;
      for (let k = 0; k < years * 12; k++) {
        value *= 1 + hm;
        lastInt = debt * rate; interestPaid += lastInt;
        const d = Math.min(wantMonthly, Math.max(0, cap - debt));
        debt += d; drawn += d;
      }
      hl.cashUpfront = lump; hl.cashMonthly = wantMonthly; hl.totalCash = lump + drawn; hl.monthlyCost = firstInt; hl.monthlyCostEnd = lastInt;
      hl.interestPaid = interestPaid; hl.endDebt = debt; hl.endHome = value; hl.endEstate = value - debt;
      hl.note = 'Requires income to qualify and to pay interest (' + Math.round(firstInt) + ' rising to ' + Math.round(lastInt) + ' / month). Limit ' + R.country(c).heloc.maxLtvPct + '% of value.';
      hl.eligible = room > 0;
    }

    // --- Shared helper: sell, optionally re-buy, invest the rest, draw the same cash.
    function sellAndInvest(key, label, rebuyPct, payRent) {
      const proceeds = value0 * (1 - sellPct) - existing;
      const newHome = value0 * pos(rebuyPct) / 100;
      const duty = newHome > 0 ? R.transferTax({ price: newHome, loan: 0, country: c, region: o.region, fthb: false }).tax : 0;
      const start = proceeds - newHome - duty;
      const port = I.createPortfolio(Math.max(0, start));
      const lump = Math.min(wantLump, port.total());
      port.withdraw(lump, tx.cg);
      let value = newHome, depletedYear = null, drawn = 0;
      for (let y = 1; y <= years; y++) {
        const rent = payRent ? pos(o.rentMo) * Math.pow(1 + num(o.rentGrowthPct) / 100, y - 1) : 0;
        for (let m = 0; m < 12; m++) {
          value *= 1 + hm;
          port.grow(sr.priceM, sr.divM, tx.div, true);
          const need = wantMonthly + rent;
          const got = port.withdraw(need, tx.cg);
          drawn += Math.min(got, wantMonthly);
          if (got < need - 0.005 && depletedYear === null) depletedYear = y;
        }
      }
      return {
        key, label, cashUpfront: lump, cashMonthly: wantMonthly, totalCash: lump + drawn, monthlyCost: payRent ? pos(o.rentMo) : 0,
        endDebt: 0, endHome: value, endPortfolio: port.afterTax(tx.cg), endEstate: value + port.afterTax(tx.cg), invested: Math.max(0, start), depletedYear,
        eligible: start >= 0,
        note: (start < 0 ? 'Sale proceeds do not cover the replacement home. ' : '') + (depletedYear ? 'Portfolio runs out in year ' + depletedYear + '. ' : '') +
          (payRent ? 'Rent is paid from the invested proceeds.' : 'Buys a home at ' + pos(rebuyPct) + '% of the current value (duty ' + Math.round(duty).toLocaleString('en-US') + ') and invests the rest.')
      };
    }
    const ds = sellAndInvest('downsize', 'Downsize', o.downsizePct, false);
    const sl = sellAndInvest('sell', 'Sell, invest & rent', 0, true);

    return { eligible, maxLtvPct: ltv, maxLoan, available, minAge: rr.minAge, years, options: [rv, hl, ds, sl], rows: rv.rows, status: rr.status };
  }

  /**
   * Same monthly budget, two uses of the extra money: prepay the mortgage or invest it.
   * o: { balance, ratePct, rateType, country, yearsLeft, extraMo, lump, horizonYears, stock:{...}, tax:{...} }
   * Once a mortgage is paid off its whole budget (payment + extra) is invested, so both paths spend the same cash.
   */
  function payVsInvest(o) {
    const comp = R.compounding(o.country, o.rateType);
    const yearsLeft = pos(o.yearsLeft), bal = pos(o.balance);
    const H = Math.max(1, Math.min(60, Math.round(num(o.horizonYears) > 0 ? num(o.horizonYears) : Math.max(1, Math.ceil(yearsLeft)))));
    const base = M.payment(bal, o.ratePct, yearsLeft, 12, comp);
    const extra = pos(o.extraMo), lump = Math.min(pos(o.lump), bal);
    const budget = base + extra;
    const sr = I.monthlyRates((o.stock || {}).returnPct, (o.stock || {}).divYieldPct, (o.stock || {}).feePct);
    const tx = I.taxRates(o.tax || {});

    function run(prepay) {
      const loan = M.createLoan({ principal: bal, ratePct: o.ratePct, amortYears: yearsLeft, comp });
      loan.payment = base; loan.ratePct = num(o.ratePct);
      const port = I.createPortfolio(prepay ? 0 : pos(o.lump));
      if (prepay) { loan.prepay(lump); if (pos(o.lump) > lump) port.contribute(pos(o.lump) - lump); }
      let payoffMonth = null;
      const rows = [{ year: 0, balance: loan.balance, portfolio: port.afterTax(tx.cg), net: port.afterTax(tx.cg) - loan.balance }];
      for (let k = 1; k <= H * 12; k++) {
        port.grow(sr.priceM, sr.divM, tx.div, true);
        let paid = 0;
        if (loan.balance > 0.005) {
          const interest = loan.balance * M.periodicRate(o.ratePct, 12, comp);
          const want = prepay ? budget : base;
          paid = Math.min(want, loan.balance + interest);
          loan.balance = Math.max(0, loan.balance + interest - paid);
          loan.cumInterest += interest;
          if (loan.balance <= 0.005 && payoffMonth === null) { loan.balance = 0; payoffMonth = k; }
        }
        port.contribute(budget - paid);
        if (k % 12 === 0) rows.push({ year: k / 12, balance: loan.balance, portfolio: port.afterTax(tx.cg), net: port.afterTax(tx.cg) - loan.balance });
      }
      const end = rows[rows.length - 1];
      return { rows, interest: loan.cumInterest, payoffYears: payoffMonth === null ? null : payoffMonth / 12, endBalance: end.balance, endPortfolio: end.portfolio, netWorth: end.net };
    }
    const prepay = run(true), invest = run(false);
    const mortEffective = (Math.pow(1 + M.periodicRate(o.ratePct, 12, comp), 12) - 1) * 100;
    return {
      horizon: H, basePayment: base, budget, prepay, invest,
      interestSaved: Math.max(0, invest.interest - prepay.interest),
      yearsSaved: prepay.payoffYears !== null && invest.payoffYears !== null ? Math.max(0, invest.payoffYears - prepay.payoffYears) : (prepay.payoffYears !== null ? Math.max(0, yearsLeft - prepay.payoffYears) : 0),
      advantageInvest: invest.netWorth - prepay.netWorth,
      winner: Math.abs(invest.netWorth - prepay.netWorth) < 1 ? 'tie' : (invest.netWorth > prepay.netWorth ? 'invest' : 'prepay'),
      mortgageEffectivePct: mortEffective
    };
  }

  /** Shorter vs longer amortisation with the payment difference invested. */
  function amortCompare(o) {
    const comp = R.compounding(o.country, o.rateType);
    const a = Math.min(pos(o.amortA), pos(o.amortB)), b = Math.max(pos(o.amortA), pos(o.amortB));
    const payShort = M.payment(o.balance, o.ratePct, a, 12, comp), payLong = M.payment(o.balance, o.ratePct, b, 12, comp);
    const res = payVsInvest(Object.assign({}, o, { yearsLeft: b, extraMo: Math.max(0, payShort - payLong), lump: 0, horizonYears: Math.ceil(b) }));
    return { shortYears: a, longYears: b, payShort, payLong, difference: payShort - payLong, result: res };
  }

  /**
   * Refinance / renewal comparison over a horizon.
   * o: { balance, currentRatePct, newRatePct, yearsLeft, costs, horizonYears, rateType, country }
   */
  function refinance(o) {
    const comp = R.compounding(o.country, o.rateType);
    const bal = pos(o.balance), yearsLeft = pos(o.yearsLeft), costs = pos(o.costs);
    const H = Math.max(1, Math.round(Math.min(num(o.horizonYears, 5) > 0 ? num(o.horizonYears, 5) : 5, Math.max(1, yearsLeft)) * 12));
    const payCur = M.payment(bal, o.currentRatePct, yearsLeft, 12, comp), payNew = M.payment(bal, o.newRatePct, yearsLeft, 12, comp);
    const rc = M.periodicRate(o.currentRatePct, 12, comp), rn = M.periodicRate(o.newRatePct, 12, comp);
    let bc = bal, bn = bal, ic = 0, inw = 0, breakEven = null;
    for (let k = 1; k <= H; k++) {
      const i1 = bc * rc, i2 = bn * rn;
      ic += i1; inw += i2;
      bc = Math.max(0, bc + i1 - Math.min(payCur, bc + i1));
      bn = Math.max(0, bn + i2 - Math.min(payNew, bn + i2));
      const benefit = (payCur - payNew) * k + (bc - bn);
      if (breakEven === null && costs > 0 && benefit >= costs) breakEven = k;
    }
    const gross = (payCur - payNew) * H + (bc - bn);
    return {
      paymentCurrent: payCur, paymentNew: payNew, monthlySaving: payCur - payNew, horizonMonths: H,
      interestCurrent: ic, interestNew: inw, interestSaved: ic - inw, balanceCurrent: bc, balanceNew: bn,
      grossBenefit: gross, netBenefit: gross - costs, breakEvenMonths: costs <= 0 ? (gross > 0 ? 0 : null) : breakEven,
      threeMonthInterest: bal * num(o.currentRatePct) / 100 / 4, worthIt: gross - costs > 0
    };
  }

  /**
   * Fixed vs variable over one term. The variable rate moves by `annualChangePct` each year.
   * o: { balance, fixedRatePct, variableRatePct, annualChangePct, termYears, yearsLeft, country }
   */
  function fixedVsVariable(o) {
    const T = Math.max(1, Math.min(10, Math.round(num(o.termYears, 5))));
    const yearsLeft = Math.max(T, pos(o.yearsLeft));
    function run(rateType, rateFor) {
      const loan = M.createLoan({ principal: o.balance, amortYears: yearsLeft, comp: R.compounding(o.country, rateType), ratePct: rateFor(1), rateForYear: rateFor });
      let paid = 0; const pay = [];
      for (let k = 0; k < T * 12; k++) { const s = loan.step(); paid += s.payment; if (k % 12 === 0) pay.push(s.payment); }
      return { interest: loan.cumInterest, paid, endBalance: loan.balance, payments: pay, firstPayment: pay[0] || 0, lastPayment: pay[pay.length - 1] || 0 };
    }
    const fixed = run('fixed', () => num(o.fixedRatePct));
    const variable = run('variable', (y) => Math.max(0, num(o.variableRatePct) + num(o.annualChangePct) * (y - 1)));
    // Cost of borrowing over the term = interest paid; compare on interest plus the difference in remaining balance.
    const costFixed = fixed.paid + fixed.endBalance, costVar = variable.paid + variable.endBalance;
    return { termYears: T, fixed, variable, advantageVariable: costFixed - costVar, winner: Math.abs(costFixed - costVar) < 1 ? 'tie' : (costVar < costFixed ? 'variable' : 'fixed'),
      variablePath: Array.from({ length: T }, (_, i) => Math.max(0, num(o.variableRatePct) + num(o.annualChangePct) * i)) };
  }

  WL.strategy = { equityRelease, payVsInvest, amortCompare, refinance, fixedVsVariable };
})(typeof globalThis !== 'undefined' ? globalThis : this);
