/* WealthLens engine — net worth, lifetime wealth projection and financial independence (pure). */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const { num, div, pos, clamp, monthlyRate } = WL.core;
  const R = WL.rules, M = WL.mortgage, I = WL.invest;

  /** Balance sheet today. Only what the user actually owns and owes — never a hypothetical purchase. */
  function balanceSheet(b) {
    const owns = !!b.ownsHome;
    const home = owns ? pos(b.homeValue) : 0, mortgage = owns ? pos(b.mortgageBalance) : 0;
    const cash = pos(b.cash), taxable = pos(b.taxable), registered = pos(b.registered), other = pos(b.otherAssets), debts = pos(b.otherDebts);
    const assets = cash + taxable + registered + other + home;
    const liabilities = mortgage + debts;
    return {
      cash, taxable, registered, other, home, mortgage, debts, assets, liabilities,
      netWorth: assets - liabilities, liquid: cash + taxable, liquidNetWorth: cash + taxable - debts,
      investments: taxable + registered, investable: cash + taxable + registered, homeEquity: home - mortgage,
      debtToAssetsPct: div(liabilities, assets) * 100
    };
  }

  /**
   * Year-by-year wealth projection from the current age to `endAge`.
   * o: { currAge, retireAge, endAge, grossIncome, avgTaxPct, incomeGrowthPct, livingMo, otherDebtMo,
   *      savingsMode:'auto'|'manual', annualSavings, savingsGrowthPct, baselineHousingMo,
   *      cash, taxable, registered, otherAssets, otherDebts,
   *      housing: { type:'rent'|'own'|'buy', rentMo, rentGrowthPct, renterExtrasMo,
   *                 homeValue, balance, ratePct, rateType, yearsLeft, upfront, growthPct,
   *                 carry:{ propTaxAnnual, propTaxGrowthPct, insuranceAnnual, insuranceGrowthPct, maintPct, utilitiesMo, strataMo } },
   *      returnPct, divYieldPct, feePct, inflationPct, swrPct, retireSpendingMo, pensionAnnual, pensionAge,
   *      downsizeAge, downsizeReleasePct, sellPct, country, tax:{...},
   *      shocks:{ jobLossMonths, jobLossYear, incomeCutPct, stockDrop:{year,pct}, homeDrop:{year,pct} } }
   */
  function project(o) {
    const age0 = clamp(Math.round(num(o.currAge)), 0, 120);
    const endAge = clamp(Math.round(num(o.endAge, 95)), age0, 120);
    const retireAge = Math.round(num(o.retireAge));
    const infl = num(o.inflationPct) / 100;
    const h = o.housing || { type: 'rent' };
    const carry = h.carry || {};
    const sh = o.shocks || {};
    const tx = I.taxRates(o.tax || {});
    const sr = I.monthlyRates(o.returnPct, o.divYieldPct, o.feePct);
    const swr = pos(o.swrPct) / 100;

    let startCash = pos(o.cash) + pos(o.taxable) + pos(o.registered);
    let upfrontGap = 0;
    if (h.type === 'buy') { const up = pos(h.upfront); upfrontGap = Math.max(0, up - startCash); startCash = Math.max(0, startCash - up); }
    const port = I.createPortfolio(startCash);
    const owner = h.type === 'own' || h.type === 'buy';
    let homeValue = owner ? pos(h.homeValue) : 0;
    const loan = owner ? M.createLoan({ principal: h.balance, ratePct: h.ratePct, amortYears: h.yearsLeft, comp: R.compounding(o.country, h.rateType) }) : null;
    const hm = monthlyRate(h.growthPct);
    const otherNet = pos(o.otherAssets) - pos(o.otherDebts);

    const rows = [];
    let fiAge = null, depletedAge = null, mortgageFreeAge = owner && pos(h.balance) <= 0.005 ? age0 : null, unfunded = upfrontGap;
    const snap = (age, y, ext) => {
      const idx = Math.pow(1 + infl, y);
      const equity = owner ? homeValue - loan.balance : 0;
      const nw = port.afterTax(tx.cg) + equity + otherNet - unfunded;
      return Object.assign({ age, year: y, portfolio: port.total(), portfolioAfterTax: port.afterTax(tx.cg), homeValue, mortgage: owner ? loan.balance : 0, homeEquity: equity, netWorth: nw, netWorthReal: div(nw, idx, nw), unfunded }, ext || {});
    };
    rows.push(snap(age0, 0, { phase: age0 >= retireAge ? 'retired' : 'working', savings: 0, spending: 0, housingCost: 0, income: 0, withdrawal: 0, fiNumber: 0, fiPct: 0 }));

    for (let y = 1; age0 + y <= endAge; y++) {
      const age = age0 + y - 1;                    // age during the year being simulated
      const idx = Math.pow(1 + infl, y - 1);
      const retired = age >= retireAge;
      // ---- housing cost for the year
      let rentYr = 0, carryYr = 0, mortYr = 0;
      if (!owner) rentYr = (pos(h.rentMo) * Math.pow(1 + num(h.rentGrowthPct) / 100, y - 1) + pos(h.renterExtrasMo) * idx) * 12;
      if (sh.homeDrop && Math.round(num(sh.homeDrop.year)) === y) homeValue *= Math.max(0, 1 - num(sh.homeDrop.pct) / 100);
      if (sh.stockDrop && Math.round(num(sh.stockDrop.year)) === y) port.shock(sh.stockDrop.pct);

      // ---- income and spending (annual, nominal)
      let income = 0, incomeFull = 0;
      if (!retired) {
        incomeFull = pos(o.grossIncome) * (1 - Math.min(100, pos(o.avgTaxPct)) / 100) * Math.pow(1 + num(o.incomeGrowthPct, o.inflationPct) / 100, y - 1);
        income = incomeFull;
        if (num(sh.incomeCutPct) > 0) income *= 1 - Math.min(100, num(sh.incomeCutPct)) / 100;
        if (num(sh.jobLossMonths) > 0 && Math.round(num(sh.jobLossYear, 1)) === y) income *= 1 - Math.min(12, num(sh.jobLossMonths)) / 12;
      }
      const pension = age >= num(o.pensionAge, 999) && num(o.pensionAge) > 0 ? pos(o.pensionAnnual) * idx : 0;
      const livingYr = (retired && pos(o.retireSpendingMo) > 0 ? pos(o.retireSpendingMo) : pos(o.livingMo)) * 12 * idx;
      const debtYr = retired ? 0 : pos(o.otherDebtMo) * 12;

      let saved = 0, withdrawn = 0, housingYr = 0;
      for (let m = 0; m < 12; m++) {
        let housingMo = rentYr / 12;
        if (owner) {
          homeValue *= 1 + hm;
          const st = loan.step();
          const cMo = pos(carry.propTaxAnnual) * Math.pow(1 + num(carry.propTaxGrowthPct, o.inflationPct) / 100, y - 1) / 12 + pos(carry.insuranceAnnual) * Math.pow(1 + num(carry.insuranceGrowthPct, o.inflationPct) / 100, y - 1) / 12 + homeValue * pos(carry.maintPct) / 100 / 12 + (pos(carry.utilitiesMo) + pos(carry.strataMo)) * idx;
          housingMo = st.payment + cMo; mortYr += st.payment; carryYr += cMo;
          if (mortgageFreeAge === null && loan.balance <= 0.005) mortgageFreeAge = age + (m + 1) / 12;
        }
        housingYr += housingMo;
        let net;
        if (!retired && o.savingsMode === 'manual') {
          // The stated savings assume today's housing cost; a cheaper / dearer housing path changes them one-for-one.
          const base = pos(o.annualSavings) * Math.pow(1 + num(o.savingsGrowthPct) / 100, y - 1) / 12;
          net = base + (pos(o.baselineHousingMo) * idx - housingMo) - (incomeFull - income) / 12;
        } else {
          net = (income + pension - livingYr - debtYr) / 12 - housingMo;
        }
        port.grow(sr.priceM, sr.divM, tx.div, true);
        if (net >= 0) { port.contribute(net); saved += net; }
        else {
          const got = port.withdraw(-net, tx.cg);
          withdrawn += got;
          if (got < -net - 0.005) { unfunded += -net - got; if (depletedAge === null) depletedAge = age; }
        }
      }
      if (owner && num(o.downsizeAge) > 0 && age + 1 === Math.round(num(o.downsizeAge))) {
        const release = Math.max(0, homeValue - loan.balance) * Math.min(100, pos(o.downsizeReleasePct)) / 100 * (1 - pos(o.sellPct) / 100);
        homeValue -= Math.max(0, homeValue - loan.balance) * Math.min(100, pos(o.downsizeReleasePct)) / 100;
        port.contribute(release);
      }
      // ---- financial independence test (end of year, next year's prices)
      const idxNext = Math.pow(1 + infl, y);
      // FI number = (living + ongoing housing costs − pension) / SWR + any mortgage still owing.
      const pensionNext = (age + 1 >= num(o.pensionAge, 999) && num(o.pensionAge) > 0) ? pos(o.pensionAnnual) * idxNext : 0;
      const spendNeed = (pos(o.retireSpendingMo) > 0 ? pos(o.retireSpendingMo) : pos(o.livingMo)) * 12 * idxNext + (owner ? carryYr : rentYr) * (1 + infl);
      const fiNumber = swr > 0 ? Math.max(0, spendNeed - pensionNext) / swr + (owner ? loan.balance : 0) : 0;
      const fiPct = fiNumber > 0 ? port.total() / fiNumber * 100 : (swr > 0 && spendNeed <= 0 ? 100 : 0);
      if (fiAge === null && fiNumber > 0 && port.total() >= fiNumber) fiAge = age + 1;
      rows.push(snap(age + 1, y, { phase: retired ? 'retired' : 'working', savings: saved, spending: livingYr + debtYr + housingYr, housingCost: housingYr, mortgagePaid: mortYr, income: income + pension, withdrawal: withdrawn, fiNumber, fiPct: Math.max(0, fiPct), passiveIncome: port.total() * swr }));
    }
    const at = (age) => rows.find((r) => r.age === age) || null;
    const retRow = at(clamp(retireAge, age0, endAge)) || rows[rows.length - 1];
    return {
      rows, at, fiAge, depletedAge, mortgageFreeAge: mortgageFreeAge === null ? null : Math.round(mortgageFreeAge * 10) / 10,
      atRetirement: retRow, end: rows[rows.length - 1], upfrontGap,
      milestones: [40, 45, 50, 55, 60, 65, 70, 75, 80, 90].map(at).filter(Boolean),
      sustainable: depletedAge === null
    };
  }

  WL.wealth = { balanceSheet, project };
})(typeof globalThis !== 'undefined' ? globalThis : this);
