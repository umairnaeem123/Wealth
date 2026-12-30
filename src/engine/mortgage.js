/* WealthLens engine — mortgage mathematics: payments, schedules, affordability (pure). */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const { num, div, pos, bool } = WL.core;
  const R = WL.rules;

  /** Rate per payment period for a nominal annual rate compounded `comp` times a year. */
  function periodicRate(annualPct, periodsPerYear, comp) {
    const i = num(annualPct) / 100, f = num(periodsPerYear), c = num(comp, 12) || 12;
    if (i <= 0 || f <= 0) return 0;
    return Math.pow(1 + i / c, c / f) - 1;
  }

  /** Level payment per period that amortises `principal` over `years`. */
  function payment(principal, annualPct, years, periodsPerYear, comp) {
    const p = pos(principal), f = num(periodsPerYear, 12), N = Math.round(pos(years) * f);
    if (p <= 0 || N <= 0) return 0;
    const r = periodicRate(annualPct, f, comp);
    if (r === 0) return p / N;
    return p * r / (1 - Math.pow(1 + r, -N));
  }

  /** Loan principal supported by a level payment (inverse of `payment`). */
  function presentValue(pmt, annualPct, years, periodsPerYear, comp) {
    const pay = pos(pmt), f = num(periodsPerYear, 12), N = Math.round(pos(years) * f);
    if (pay <= 0 || N <= 0) return 0;
    const r = periodicRate(annualPct, f, comp);
    if (r === 0) return pay * N;
    return pay * (1 - Math.pow(1 + r, -N)) / r;
  }

  const FREQ = {
    '12': { n: 12, label: 'Monthly' }, '24': { n: 24, label: 'Semi-monthly' },
    '26': { n: 26, label: 'Bi-weekly' }, '26a': { n: 26, accel: 2, label: 'Accelerated bi-weekly' },
    '52': { n: 52, label: 'Weekly' }, '52a': { n: 52, accel: 4, label: 'Accelerated weekly' }
  };

  /**
   * Level payment that repays `principal` in exactly N periods when a constant offset balance reduces the
   * interest charged. Interest is charged on max(0, balance − offset), which has no closed form once the
   * balance falls below the offset, so the payment is found by bisection on the simulated end balance.
   */
  function offsetPayment(principal, offset, r, N) {
    const P = pos(principal), O = pos(offset);
    N = Math.round(N);
    if (P <= 0 || N <= 0) return 0;
    if (r <= 0 || O >= P) return P / N;
    const std = P * r / (1 - Math.pow(1 + r, -N));
    if (O <= 0) return std;
    const endBal = (pay) => { let b = P; for (let k = 0; k < N && b > 0; k++) b -= pay - Math.max(0, b - O) * r; return b; };
    let lo = P / N, hi = std;
    for (let i = 0; i < 70; i++) { const mid = (lo + hi) / 2; if (endBal(mid) > 0) lo = mid; else hi = mid; }
    return hi;
  }

  /**
   * Full amortisation schedule at the payment frequency.
   * opts: { principal, ratePct, amortYears, freq, comp, extraMonthly, annualLump, lumpSums:[{year,amount}],
   *         offset, offsetMode: 'term' | 'payment', termYears, renewalRatePct }
   * Returns yearly rows plus totals. Interest is charged on (balance − offset); the offset stays the owner's cash.
   * offsetMode 'term' (default, how a standard P&I loan works): the payment ignores the offset, so the loan ends sooner.
   * offsetMode 'payment': the payment is recalculated so the loan still ends on the original date — a lower payment.
   */
  function schedule(opts) {
    const P = pos(opts.principal), years = pos(opts.amortYears);
    const fq = FREQ[String(opts.freq || '12')] || FREQ['12'];
    const f = fq.n, comp = num(opts.comp, 12) || 12;
    const empty = { payment: 0, monthlyEquivalent: 0, rows: [], totalInterest: 0, totalPaid: 0, payoffYears: 0, balanceAtTerm: 0, interestInTerm: 0, principalInTerm: 0, freqLabel: fq.label, periodsPerYear: f };
    if (P <= 0 || years <= 0) return empty;

    const offset = pos(opts.offset), lowerPay = opts.offsetMode === 'payment' && offset > 0;
    const payFor = (bal, rate, yrs) => {
      if (!lowerPay) return fq.accel ? payment(bal, rate, yrs, 12, comp) / fq.accel : payment(bal, rate, yrs, f, comp);
      return fq.accel ? offsetPayment(bal, offset, periodicRate(rate, 12, comp), yrs * 12) / fq.accel : offsetPayment(bal, offset, periodicRate(rate, f, comp), yrs * f);
    };
    let rate = num(opts.ratePct);
    let pay = payFor(P, rate, years);
    const firstPay = pay;
    let r = periodicRate(rate, f, comp);
    const extra = pos(opts.extraMonthly) * 12 / f;
    const lump = pos(opts.annualLump);
    const lumps = {};
    (opts.lumpSums || []).forEach((l) => { const y = Math.round(num(l.year)); if (y >= 1) lumps[y] = (lumps[y] || 0) + pos(l.amount); });
    const term = pos(opts.termYears), hasRenewal = term > 0 && term < years && opts.renewalRatePct !== undefined && opts.renewalRatePct !== null && opts.renewalRatePct !== '';

    let bal = P, totInt = 0, totPaid = 0, periods = 0;
    let balanceAtTerm = null, interestInTerm = 0, principalInTerm = 0;
    const rows = [];
    const maxYears = Math.ceil(years) + 60; // payments below interest (very rare) must still terminate
    for (let y = 1; y <= maxYears && bal > 0.005; y++) {
      if (hasRenewal && y === Math.floor(term) + 1) {
        rate = num(opts.renewalRatePct);
        r = periodicRate(rate, f, comp);
        pay = payFor(bal, rate, Math.max(1 / f, years - term));
      }
      let yPrin = 0, yInt = 0, yExtra = 0;
      for (let k = 0; k < f && bal > 0.005; k++) {
        periods++;
        const interest = Math.max(0, bal - offset) * r;
        let prin = pay + extra - interest;
        let ex = extra;
        if (k === f - 1) { const l = lump + (lumps[y] || 0); prin += l; ex += l; }
        if (prin > bal) { ex = Math.max(0, ex - (prin - bal)); prin = bal; }
        if (prin < 0) prin = 0; // payment does not cover interest: balance is held, not capitalised
        bal -= prin;
        yInt += interest; yPrin += prin; yExtra += ex;
        totInt += interest; totPaid += interest + prin;
      }
      if (bal < 0.005) bal = 0;
      rows.push({ year: y, principal: yPrin, interest: yInt, extra: yExtra, paid: yPrin + yInt, balance: bal, cumInterest: totInt, ratePct: rate });
      if (term > 0 && y === Math.floor(term)) { balanceAtTerm = bal; interestInTerm = totInt; principalInTerm = P - bal; }
      if (y >= years && pay + extra <= Math.max(0, bal - offset) * r + 1e-9) break; // cannot amortise
    }
    if (balanceAtTerm === null) { balanceAtTerm = bal; interestInTerm = totInt; principalInTerm = P - bal; }
    return {
      payment: firstPay, monthlyEquivalent: firstPay * f / 12, rows, totalInterest: totInt, totalPaid: totPaid,
      payoffYears: div(periods, f), balanceAtTerm, interestInTerm, principalInTerm, freqLabel: fq.label, periodsPerYear: f,
      paidOff: bal <= 0.005, offsetMode: lowerPay ? 'payment' : 'term'
    };
  }

  /**
   * Monthly-stepping loan used by the simulation engines.
   * rateForYear(y) may return a different rate per year (renewals, shocks); the payment is
   * re-amortised over the remaining months whenever the rate changes.
   */
  function createLoan(opts) {
    const comp = num(opts.comp, 12) || 12;
    const totalMonths = Math.round(pos(opts.amortYears) * 12);
    const loan = { balance: pos(opts.principal), month: 0, payment: 0, ratePct: null, cumInterest: 0, cumPrincipal: 0 };
    const extra = pos(opts.extraMonthly);
    loan.step = function () {
      const year = Math.floor(loan.month / 12) + 1;
      loan.month++;
      if (loan.balance <= 0.005) { loan.balance = 0; return { payment: 0, interest: 0, principal: 0 }; }
      const rate = opts.rateForYear ? num(opts.rateForYear(year), num(opts.ratePct)) : num(opts.ratePct);
      if (rate !== loan.ratePct) {
        loan.ratePct = rate;
        const left = Math.max(1, totalMonths - (loan.month - 1));
        loan.payment = payment(loan.balance, rate, left / 12, 12, comp);
      }
      const interest = loan.balance * periodicRate(rate, 12, comp);
      let pay = loan.payment + extra;
      if (totalMonths <= 0 || pay >= loan.balance + interest) pay = loan.balance + interest;
      const principal = Math.max(0, pay - interest);
      loan.balance = Math.max(0, loan.balance - principal);
      loan.cumInterest += interest; loan.cumPrincipal += principal;
      return { payment: pay, interest, principal };
    };
    loan.prepay = function (amount) { const a = Math.min(loan.balance, pos(amount)); loan.balance -= a; loan.cumPrincipal += a; return a; };
    return loan;
  }

  /**
   * Purchase structure for a price and down payment: insurance, loan, transfer tax, cash to close.
   * b: { price, downPct, country, region, amortYears, fthb, newBuild, municipal, depositScheme,
   *      legal, inspection, otherClosing, ownerOcc }
   */
  function purchase(b) {
    const price = pos(b.price), downPct = Math.min(100, pos(b.downPct));
    const down = price * downPct / 100;
    const ins = R.mortgageInsurance({ price, downPct, country: b.country, region: b.region, amortYears: b.amortYears, fthb: b.fthb, newBuild: b.newBuild, depositScheme: b.depositScheme });
    const loan = Math.max(0, price - down + ins.premium);
    const tt = R.transferTax({ price, loan, country: b.country, region: b.region, fthb: b.fthb, newBuild: b.newBuild, municipal: b.municipal, ownerOcc: b.ownerOcc });
    const gr = b.ownerOcc === false ? { amount: 0, note: '' } : R.grant({ price, country: b.country, region: b.region, fthb: b.fthb, newBuild: b.newBuild });
    const fees = pos(b.legal) + pos(b.inspection) + pos(b.otherClosing);
    const closing = tt.tax + ins.pst + fees;
    const upfront = Math.max(0, down + closing - gr.amount);
    const minDownPct = R.minDownPct(price, b.country);
    return {
      price, downPct, down, baseLoan: Math.max(0, price - down), loan, insurance: ins, transfer: tt, grant: gr, fees, closing, upfront,
      ltvPct: div(loan, price) * 100, minDownPct, eligible: ins.eligible, reason: ins.reason
    };
  }

  /**
   * Lender-style affordability ratios at the qualifying rate.
   * a: { loan, ratePct, amortYears, country, rateType, grossAnnualIncome, otherDebtMo, propTaxMo, heatMo, strataMo }
   */
  function affordability(a) {
    const c = a.country, s = R.country(c).stress, comp = R.compounding(c, a.rateType);
    const grossMo = pos(a.grossAnnualIncome) / 12;
    const qRate = R.stressRate(a.ratePct, c);
    const loan = pos(a.loan), amort = pos(a.amortYears);
    const piStress = payment(loan, qRate, amort, 12, comp);
    const housingFixed = pos(a.propTaxMo) + pos(a.heatMo) + 0.5 * pos(a.strataMo);
    const debt = pos(a.otherDebtMo);
    const out = { country: c, stressRate: qRate, piStress, grossMo, dti: div(loan, grossMo * 12), hasIncome: grossMo > 0 };
    if (c === 'CA') {
      out.gds = div(piStress + housingFixed, grossMo) * 100;
      out.tds = div(piStress + housingFixed + debt, grossMo) * 100;
      out.gdsMax = s.gdsMaxPct; out.tdsMax = s.tdsMaxPct;
      out.maxPI = Math.max(0, Math.min(grossMo * s.gdsMaxPct / 100 - housingFixed, grossMo * s.tdsMaxPct / 100 - housingFixed - debt));
      out.pass = loan <= 0 || (grossMo > 0 && out.gds <= s.gdsMaxPct + 1e-9 && out.tds <= s.tdsMaxPct + 1e-9);
      out.basis = 'GDS ≤ ' + s.gdsMaxPct + '% and TDS ≤ ' + s.tdsMaxPct + '% at the qualifying rate';
    } else {
      out.serviceRatio = div(piStress + debt, grossMo) * 100;
      out.serviceMax = s.maxServiceRatioPct; out.dtiFlag = s.dtiFlag;
      out.maxPI = Math.max(0, grossMo * s.maxServiceRatioPct / 100 - debt);
      out.highDti = out.dti >= s.dtiFlag;
      out.pass = loan <= 0 || (grossMo > 0 && out.serviceRatio <= s.maxServiceRatioPct + 1e-9 && !out.highDti);
      out.basis = 'Repayments at rate + ' + s.bufferPct + '% ≤ ' + s.maxServiceRatioPct + '% of gross income (planning assumption) and debt-to-income < ' + s.dtiFlag;
    }
    out.maxLoan = presentValue(out.maxPI, qRate, amort, 12, comp);
    return out;
  }

  /**
   * Reverse affordability: the highest price that satisfies a monthly budget, the cash available
   * for deposit + closing costs, the minimum-deposit rules and (optionally) lender ratios.
   * q: { budgetMo, budgetCovers:'pi'|'total', cash, country, region, ratePct, rateType, amortYears,
   *      fthb, newBuild, municipal, depositScheme, legal, inspection, otherClosing,
   *      propTaxPctOfPrice, insurancePctOfPrice, maintPct, utilitiesMo, strataMo,
   *      useIncomeTest, grossAnnualIncome, otherDebtMo, heatMo, fixedDownPct (optional) }
   */
  function solveAffordability(q) {
    const comp = R.compounding(q.country, q.rateType);
    const budget = pos(q.budgetMo), cash = pos(q.cash);
    const carryingAt = (price) => price * (pos(q.propTaxPctOfPrice) + pos(q.insurancePctOfPrice) + pos(q.maintPct)) / 100 / 12 + pos(q.utilitiesMo) + pos(q.strataMo);

    function evaluate(price) {
      // Largest deposit the cash allows after closing costs (closing depends weakly on the loan, so iterate).
      let down = Math.min(price, cash), pu = null;
      for (let i = 0; i < 6; i++) {
        const downPct = price > 0 ? Math.min(100, down / price * 100) : 0;
        pu = purchase(Object.assign({}, q, { price, downPct }));
        const next = Math.max(0, Math.min(price, cash - pu.closing + pu.grant.amount));
        if (Math.abs(next - down) < 0.5) { down = next; break; }
        down = next;
      }
      if (q.fixedDownPct !== undefined && q.fixedDownPct !== null) {
        const fd = price * pos(q.fixedDownPct) / 100;
        if (fd <= down + 0.5) { down = fd; }
      }
      const downPct = price > 0 ? Math.min(100, down / price * 100) : 0;
      pu = purchase(Object.assign({}, q, { price, downPct }));
      const pi = payment(pu.loan, q.ratePct, q.amortYears, 12, comp);
      const carrying = carryingAt(price);
      const monthly = q.budgetCovers === 'total' ? pi + carrying : pi;
      const cashOk = pu.upfront <= cash + 1;
      const depositOk = pu.eligible && downPct >= pu.minDownPct - 1e-6;
      let incomeOk = true, aff = null;
      if (q.useIncomeTest) {
        aff = affordability({ loan: pu.loan, ratePct: q.ratePct, amortYears: q.amortYears, country: q.country, rateType: q.rateType, grossAnnualIncome: q.grossAnnualIncome, otherDebtMo: q.otherDebtMo, propTaxMo: price * pos(q.propTaxPctOfPrice) / 100 / 12, heatMo: q.heatMo, strataMo: q.strataMo });
        incomeOk = aff.pass;
      }
      const budgetOk = q.ignoreBudget ? true : monthly <= budget + 0.005;
      return { price, pu, pi, carrying, monthly, cashOk, depositOk, incomeOk, budgetOk, ok: cashOk && depositOk && incomeOk && budgetOk, aff };
    }

    let lo = 0, hi = 50e6, best = evaluate(0);
    if (cash <= 0 && budget <= 0 && !q.ignoreBudget) return finish(best, 'none');
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2, e = evaluate(mid);
      if (e.ok) { lo = mid; best = e; } else hi = mid;
      if (hi - lo < 50) break;
    }
    const probe = evaluate(best.price + 500);
    const binding = !probe.budgetOk ? 'budget' : (!probe.incomeOk ? 'income' : (!probe.cashOk || !probe.depositOk ? 'deposit' : 'none'));
    return finish(best, binding);

    function finish(e, binding) {
      return { maxPrice: e.price, loan: e.pu.loan, down: e.pu.down, downPct: e.pu.downPct, closing: e.pu.closing, insurance: e.pu.insurance, transferTax: e.pu.transfer.tax, grant: e.pu.grant.amount, upfront: e.pu.upfront, monthlyPI: e.pi, carrying: e.carrying, monthlyTotal: e.pi + e.carrying, binding, affordability: e.aff };
    }
  }

  WL.mortgage = { periodicRate, payment, offsetPayment, presentValue, schedule, createLoan, purchase, affordability, solveAffordability, FREQ };
})(typeof globalThis !== 'undefined' ? globalThis : this);
