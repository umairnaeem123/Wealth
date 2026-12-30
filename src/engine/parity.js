/* WealthLens engine — N-way housing strategy simulator with strict capital and cash-flow parity (pure).
 *
 * Parity contract (tested in tests/parity.test.js):
 *   1. Every strategy starts with the same Day-1 wealth W0. A buyer spends part of it on the deposit and
 *      closing costs; whatever is left is invested on Day 1. The renter invests all of W0.
 *   2. Every month every strategy spends the same total budget. Budget − housing outflow is invested
 *      (or, when negative, withdrawn from the portfolio after tax). Nothing is consumed "off-model".
 *   3. Net worth = home sale proceeds after selling costs − mortgage + after-tax portfolio − unfunded shortfall.
 */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const { num, div, pos, clamp, monthlyRate } = WL.core;
  const R = WL.rules, M = WL.mortgage, I = WL.invest;

  function simulate(cfg) {
    const H = clamp(Math.round(num(cfg.horizonYears, 20)), 1, 60);
    const price = pos(cfg.price);
    const mort = cfg.mortgage || {}, costs = cfg.costs || {}, rent = cfg.rent || {}, market = cfg.market || {};
    const series = cfg.series || {}, shocks = cfg.shocks || {};
    const comp = R.compounding(cfg.country, mort.rateType);
    const tx = I.taxRates(cfg.tax || {});
    const drip = cfg.drip !== false;

    // ---- per-year paths -------------------------------------------------------------------
    const pick = (arr, y, base) => (Array.isArray(arr) && arr[y - 1] !== undefined && arr[y - 1] !== null ? num(arr[y - 1]) : num(base));
    const term = Math.max(0, Math.round(num(mort.termYears)));
    const hasRenewal = mort.renewalRatePct !== undefined && mort.renewalRatePct !== null && mort.renewalRatePct !== '';
    const rd = shocks.rateDelta;
    function rateForYear(y) {
      const termStart = term > 0 ? Math.floor((y - 1) / term) * term + 1 : 1;
      let rate;
      if (Array.isArray(series.rate)) rate = pick(series.rate, term > 0 ? termStart : y, mort.ratePct);
      else rate = (term > 0 && termStart > 1 && hasRenewal) ? num(mort.renewalRatePct) : num(mort.ratePct);
      if (rd && num(rd.pct) !== 0) {
        const from = Math.max(1, Math.round(num(rd.fromYear, 1)));
        const applies = mort.rateType === 'variable' || term <= 0 ? y >= from : (termStart >= from);
        if (applies) rate = Math.max(0, rate + num(rd.pct));
      }
      return rate;
    }
    const inflIdx = [1], taxIdx = [1], insIdx = [1], rentIdx = [1];
    for (let y = 1; y <= H; y++) {
      const cpi = pick(series.cpi, y, market.inflationPct);
      inflIdx[y] = inflIdx[y - 1] * (1 + cpi / 100);
      taxIdx[y] = taxIdx[y - 1] * (1 + (series.cpi ? cpi : num(costs.propTaxGrowthPct, market.inflationPct)) / 100);
      insIdx[y] = insIdx[y - 1] * (1 + (series.cpi ? cpi : num(costs.insuranceGrowthPct, market.inflationPct)) / 100);
      rentIdx[y] = rentIdx[y - 1] * (1 + pick(series.rent, y, rent.growthPct) / 100);
    }

    // ---- strategies -----------------------------------------------------------------------
    const strategies = (cfg.strategies || []).map((s, i) => {
      const st = { id: s.id || String.fromCharCode(65 + i), label: s.label || s.id, type: s.type, downPct: s.type === 'buy' ? clamp(num(s.downPct), 0, 100) : null, eligible: true, reason: '' };
      if (s.type === 'buy') {
        st.pu = M.purchase({ price, downPct: st.downPct, country: cfg.country, region: cfg.region, amortYears: mort.amortYears, fthb: (cfg.buyer || {}).fthb, newBuild: (cfg.buyer || {}).newBuild, municipal: (cfg.buyer || {}).municipal, depositScheme: (cfg.buyer || {}).depositScheme, legal: costs.legal, inspection: costs.inspection, otherClosing: costs.otherClosing });
        st.eligible = st.pu.eligible; st.reason = st.pu.reason;
        st.upfront = st.pu.upfront;
        st.loan = M.createLoan({ principal: st.pu.loan, amortYears: mort.amortYears, comp, ratePct: mort.ratePct, rateForYear });
        st.payment0 = M.payment(st.pu.loan, rateForYear(1), mort.amortYears, 12, comp);
      } else { st.upfront = 0; }
      st.participates = s.participates === undefined ? true : !!s.participates;
      return st;
    });
    const active = strategies.filter((s) => s.participates);
    const requiredCapital = active.reduce((mx, s) => Math.max(mx, s.upfront), 0);
    const capital = pos(cfg.capital);
    const W0 = Math.max(capital, requiredCapital);

    strategies.forEach((s) => {
      const left = W0 - s.upfront;
      s.port = I.createPortfolio(Math.max(0, left));
      s.day1Invested = Math.max(0, left);
      s.shortfall = left < 0 ? -left : 0; // only possible for a non-participating strategy
      s.rows = []; s.tot = { out: 0, inv: 0, interest: 0, principal: 0, withdrawn: 0 };
    });

    const sellPct = pos(costs.sellPct) / 100;
    let homeVal = price;
    function snapshot(s, y, agg) {
      const row = { year: y, homeValue: s.type === 'buy' ? homeVal : 0, balance: 0, equity: 0 };
      if (s.type === 'buy') {
        row.balance = s.loan.balance;
        row.sellingCosts = homeVal * sellPct + pos(costs.sellFixed) * inflIdx[y];
        row.equity = homeVal - row.sellingCosts - s.loan.balance;
      }
      row.portfolio = s.port.total();
      row.acb = s.port.acb;
      row.portfolioAfterTax = s.port.afterTax(tx.cg);
      row.shortfall = s.shortfall;
      row.netWorth = row.equity + row.portfolioAfterTax - s.shortfall;
      row.netWorthReal = div(row.netWorth, inflIdx[y], row.netWorth);
      row.outMo = agg ? agg.out / 12 : 0; row.investMo = agg ? agg.inv / 12 : 0;
      row.interestYr = agg ? agg.interest : 0; row.principalYr = agg ? agg.principal : 0;
      row.budgetMo = agg ? agg.budget / 12 : 0;
      row.cumInterest = s.type === 'buy' ? s.loan.cumInterest : 0;
      return row;
    }
    strategies.forEach((s) => s.rows.push(snapshot(s, 0, null)));

    const budgetRows = [], budgetByMonth = [];
    let parityMaxDeviation = 0;
    const fixedBudget = cfg.budgetMode === 'fixed';
    for (let y = 1; y <= H; y++) {
      const hm = monthlyRate(pick(series.home, y, market.homeGrowthPct));
      const sr = I.monthlyRates(pick(series.stock, y, market.stockReturnPct), market.divYieldPct, market.feePct);
      const taxMo = pos(costs.propTaxAnnual) * taxIdx[y - 1] / 12;
      const insMo = pos(costs.insuranceAnnual) * insIdx[y - 1] / 12;
      const utilMo = pos(costs.utilitiesMo) * inflIdx[y - 1];
      const strataMo = pos(costs.strataMo) * inflIdx[y - 1];
      const rentMo = pos(rent.monthly) * rentIdx[y - 1] + pos(rent.insuranceAnnual) * inflIdx[y - 1] / 12 + pos(rent.utilitiesMo) * inflIdx[y - 1];
      const agg = {}; strategies.forEach((s) => (agg[s.id] = { out: 0, inv: 0, interest: 0, principal: 0, budget: 0 }));
      let budgetSum = 0;

      for (let m = 1; m <= 12; m++) {
        if (m === 1) {
          if (shocks.homeDrop && Math.round(num(shocks.homeDrop.year)) === y) homeVal *= Math.max(0, 1 - num(shocks.homeDrop.pct) / 100);
          if (shocks.stockDrop && Math.round(num(shocks.stockDrop.year)) === y) strategies.forEach((s) => s.port.shock(shocks.stockDrop.pct));
          if (shocks.payoff && Math.round(num(shocks.payoff.year)) === y) strategies.forEach((s) => {
            if (s.type === 'buy' && s.loan.balance > 0.005) s.loan.prepay(s.port.withdraw(s.loan.balance, tx.cg));
          });
        }
        homeVal *= 1 + hm;
        const maintMo = homeVal * pos(costs.maintPct) / 100 / 12;
        const repair = (m === 1 && Math.round(num(costs.repairYear)) === y) ? pos(costs.repairAmount) * inflIdx[y - 1] : 0;
        const ownerCarry = taxMo + insMo + utilMo + strataMo + maintMo + repair;

        const outs = strategies.map((s) => {
          if (s.type !== 'buy') return { out: rentMo, interest: 0, principal: 0 };
          const st = s.loan.step();
          return { out: st.payment + ownerCarry, interest: st.interest, principal: st.principal };
        });
        let budget;
        if (fixedBudget) budget = pos(cfg.budgetMonthly) * Math.pow(1 + num(cfg.budgetGrowthPct) / 100, y - 1);
        else budget = strategies.reduce((mx, s, i) => (s.participates ? Math.max(mx, outs[i].out) : mx), 0) + pos(cfg.extraMonthly);
        // Optional floor (one budget per month of the horizon): keeps the budget of a baseline run when a shock lowers housing costs,
        // so money freed by e.g. an early payoff is invested instead of silently leaving the comparison.
        if (!fixedBudget && cfg.budgetFloorByMonth) budget = Math.max(budget, pos(cfg.budgetFloorByMonth[(y - 1) * 12 + m - 1]));
        budgetByMonth.push(budget);
        budgetSum += budget;

        strategies.forEach((s, i) => {
          s.port.grow(sr.priceM, sr.divM, tx.div, drip);
          const net = budget - outs[i].out;
          let invested = net;
          if (net >= 0) s.port.contribute(net);
          else {
            const got = s.port.withdraw(-net, tx.cg);
            s.shortfall += (-net) - got; // budget + savings could not cover the housing cost
          }
          const a = agg[s.id];
          a.out += outs[i].out; a.inv += invested; a.interest += outs[i].interest; a.principal += outs[i].principal; a.budget += budget;
          s.tot.out += outs[i].out; s.tot.inv += invested; s.tot.interest += outs[i].interest; s.tot.principal += outs[i].principal;
          if (s.participates) parityMaxDeviation = Math.max(parityMaxDeviation, Math.abs(outs[i].out + invested - budget));
        });
      }
      strategies.forEach((s) => s.rows.push(snapshot(s, y, agg[s.id])));
      budgetRows.push({ year: y, budgetMo: budgetSum / 12 });
    }

    // ---- results --------------------------------------------------------------------------
    const renter = strategies.find((s) => s.type === 'rent');
    strategies.forEach((s) => {
      s.final = s.rows[s.rows.length - 1];
      s.first = s.rows[1];
      s.breakEvenYear = null;
      if (renter && s !== renter) {
        for (let y = H; y >= 1; y--) {
          if (s.rows[y].netWorth >= renter.rows[y].netWorth) s.breakEvenYear = y; else break;
        }
      }
      s.totals = { housingOutflow: s.tot.out, invested: s.tot.inv, interest: s.tot.interest, principal: s.tot.principal, dividendTax: s.port.divTax, exitTax: s.final.portfolio - s.final.portfolioAfterTax };
      delete s.tot;
    });
    const ranked = strategies.filter((s) => s.eligible).slice().sort((a, b) => b.final.netWorth - a.final.netWorth);
    return {
      horizon: H, W0, capital, requiredCapital, capitalGap: Math.max(0, requiredCapital - capital),
      strategies, ranking: ranked.map((s) => s.id), winner: ranked[0] || null, runnerUp: ranked[1] || null,
      margin: ranked.length > 1 ? ranked[0].final.netWorth - ranked[1].final.netWorth : 0,
      budgetRows, budgetByMonth, budgetMode: fixedBudget ? 'fixed' : 'auto', parityMaxDeviation,
      anyShortfall: strategies.some((s) => s.shortfall > 0.5),
      taxRates: tx, inflationIndex: inflIdx
    };
  }

  /** Compare deposit sizes under the same W0 and monthly budget (plus the renter as a reference). */
  function compareDeposits(cfg, pcts, includeRent) {
    const probe = pcts.map((p) => M.purchase({ price: cfg.price, downPct: p, country: cfg.country, region: cfg.region, amortYears: (cfg.mortgage || {}).amortYears, fthb: (cfg.buyer || {}).fthb, newBuild: (cfg.buyer || {}).newBuild, depositScheme: (cfg.buyer || {}).depositScheme }));
    const strategies = pcts.map((p, i) => ({ id: 'D' + p, label: p >= 100 ? '100% cash' : p + '% deposit', type: 'buy', downPct: p, participates: probe[i].eligible }));
    if (includeRent !== false) strategies.push({ id: 'RENT', label: 'Rent & invest', type: 'rent' });
    return simulate(Object.assign({}, cfg, { strategies }));
  }

  WL.parity = { simulate, compareDeposits };
})(typeof globalThis !== 'undefined' ? globalThis : this);
