/* WealthLens engine — property ownership cost breakdown, solar calculator, investment property (pure). */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const { num, div, pos, irr, bool } = WL.core;
  const R = WL.rules, M = WL.mortgage, I = WL.invest;

  /**
   * Itemised upfront, ongoing (year-1 monthly) and exit costs for a purchase.
   * o: { price, downPct, country, region, ratePct, rateType, amortYears, buyer:{...},
   *      upfront:{legal, inspection, valuation, registration, moving, repairs},
   *      ongoing:{propTaxAnnual, insuranceAnnual, maintPct, electricity, gas, water, waste, sewer, internet, strata, landscaping, solarMaint, other},
   *      exit:{sellPct, legal, discharge, years, homeGrowthPct, inflationPct} }
   */
  function costBreakdown(o) {
    const up = o.upfront || {}, on = o.ongoing || {}, ex = o.exit || {}, b = o.buyer || {};
    const otherClosing = pos(up.valuation) + pos(up.registration) + pos(up.moving) + pos(up.repairs);
    const pu = M.purchase({ price: o.price, downPct: o.downPct, country: o.country, region: o.region, amortYears: o.amortYears, fthb: b.fthb, newBuild: b.newBuild, municipal: b.municipal, depositScheme: b.depositScheme, legal: up.legal, inspection: up.inspection, otherClosing });
    const comp = R.compounding(o.country, o.rateType);
    const pi = M.payment(pu.loan, o.ratePct, o.amortYears, 12, comp);
    const insName = R.country(o.country).insurance.name;

    const upfront = [
      { label: 'Deposit / down payment', amount: pu.down, note: pu.downPct.toFixed(1) + '% of the price' },
      { label: pu.transfer.label, amount: pu.transfer.tax, note: pu.transfer.notes.join(' ') || 'Standard rate' },
      { label: 'Legal / conveyancing', amount: pos(up.legal), note: 'User estimate' },
      { label: 'Building inspection', amount: pos(up.inspection), note: 'User estimate' },
      { label: 'Valuation / appraisal', amount: pos(up.valuation), note: 'User estimate' },
      { label: 'Registration & title fees', amount: pos(up.registration), note: 'User estimate' },
      { label: 'Moving expenses', amount: pos(up.moving), note: 'User estimate' },
      { label: 'Initial repairs & furnishing', amount: pos(up.repairs), note: 'User estimate' }
    ];
    if (pu.insurance.pst > 0) upfront.push({ label: 'Provincial sales tax on ' + insName, amount: pu.insurance.pst, note: 'Paid in cash at closing' });
    if (pu.grant.amount > 0) upfront.push({ label: 'First Home Owner Grant', amount: -pu.grant.amount, note: pu.grant.note });
    const financed = pu.insurance.premium > 0 ? [{ label: insName + ' premium', amount: pu.insurance.premium, note: pu.insurance.ratePct.toFixed(2) + '% of the base loan — added to the mortgage, not paid in cash' }] : [];

    const price = pos(o.price);
    const ongoing = [
      { label: 'Mortgage principal & interest', amount: pi, group: 'Mortgage' },
      { label: 'Property tax / council rates', amount: pos(on.propTaxAnnual) / 12, group: 'Tax & insurance' },
      { label: 'Home insurance', amount: pos(on.insuranceAnnual) / 12, group: 'Tax & insurance' },
      { label: 'Maintenance (' + pos(on.maintPct).toFixed(2) + '% of value / yr)', amount: price * pos(on.maintPct) / 100 / 12, group: 'Upkeep' },
      { label: 'Electricity', amount: pos(on.electricity), group: 'Utilities' },
      { label: 'Natural gas / heating', amount: pos(on.gas), group: 'Utilities' },
      { label: 'Water', amount: pos(on.water), group: 'Utilities' },
      { label: 'Waste collection', amount: pos(on.waste), group: 'Utilities' },
      { label: 'Sewerage', amount: pos(on.sewer), group: 'Utilities' },
      { label: 'Internet', amount: pos(on.internet), group: 'Utilities' },
      { label: 'Condo / strata fees', amount: pos(on.strata), group: 'Upkeep' },
      { label: 'Landscaping & snow', amount: pos(on.landscaping), group: 'Upkeep' },
      { label: 'Solar system maintenance', amount: pos(on.solarMaint), group: 'Upkeep' },
      { label: 'Other', amount: pos(on.other), group: 'Upkeep' }
    ];
    const ongoingTotal = ongoing.reduce((s, r) => s + r.amount, 0);
    const utilities = ongoing.filter((r) => r.group === 'Utilities').reduce((s, r) => s + r.amount, 0);

    const yrs = Math.max(0, Math.round(num(ex.years)));
    const futureValue = price * Math.pow(1 + num(ex.homeGrowthPct) / 100, yrs);
    const infl = Math.pow(1 + num(ex.inflationPct) / 100, yrs);
    const exit = [
      { label: 'Agent commission & marketing (' + pos(ex.sellPct).toFixed(2) + '%)', amount: futureValue * pos(ex.sellPct) / 100, note: 'On the projected value in year ' + yrs },
      { label: 'Legal / conveyancing on sale', amount: pos(ex.legal) * infl, note: 'Inflated to year ' + yrs },
      { label: 'Mortgage discharge fee', amount: pos(ex.discharge) * infl, note: 'Inflated to year ' + yrs },
      { label: 'Capital gains tax', amount: 0, note: 'Nil — principal / main residence exemption assumed' }
    ];
    return {
      purchase: pu, monthlyPI: pi, upfront, financed, ongoing, exit,
      upfrontTotal: pu.upfront, ongoingTotal, carrying: ongoingTotal - pi, utilities,
      exitTotal: exit.reduce((s, r) => s + r.amount, 0), futureValue, exitYears: yrs
    };
  }

  /**
   * Rooftop solar: no solar vs solar vs solar + battery.
   * s: { useKwh, rate, rateGrowthPct, systemKw, yieldKwhPerKw, degradationPct, selfUsePct, feedIn,
   *      solarCost, rebate, maintAnnual, lifeYears, batteryKwh, batteryCost, batteryLifeYears,
   *      batteryEfficiencyPct, batteryCyclesPerYear, discountPct }
   */
  function solar(s) {
    const life = Math.max(1, Math.min(40, Math.round(num(s.lifeYears, 25))));
    const use = pos(s.useKwh), gen0 = pos(s.systemKw) * pos(s.yieldKwhPerKw);
    const eff = Math.min(100, pos(s.batteryEfficiencyPct === undefined ? 90 : s.batteryEfficiencyPct)) / 100;
    const battLife = Math.max(0, Math.round(num(s.batteryLifeYears, 12)));
    const disc = num(s.discountPct) / 100;

    function run(withSolar, withBattery) {
      const upfront = withSolar ? Math.max(0, pos(s.solarCost) + (withBattery ? pos(s.batteryCost) : 0) - pos(s.rebate)) : 0;
      const flows = [-upfront], rows = [];
      let cum = -upfront, payback = null, npv = -upfront, billTotal = 0, savedTotal = 0;
      for (let t = 1; t <= life; t++) {
        const rate = pos(s.rate) * Math.pow(1 + num(s.rateGrowthPct) / 100, t - 1);
        const baseBill = use * rate;
        let self = 0, exported = 0, shifted = 0, gen = 0;
        if (withSolar) {
          gen = gen0 * Math.pow(1 - pos(s.degradationPct) / 100, t - 1);
          self = Math.min(use, gen * Math.min(100, pos(s.selfUsePct)) / 100);
          exported = gen - self;
          if (withBattery && t <= battLife && eff > 0) {
            const capacity = pos(s.batteryKwh) * pos(s.batteryCyclesPerYear === undefined ? 300 : s.batteryCyclesPerYear);
            shifted = Math.min(use - self, capacity * eff, exported * eff); // kWh delivered from the battery
            exported -= shifted / eff;
          }
        }
        const bill = (use - self - shifted) * rate - exported * pos(s.feedIn) + (withSolar ? pos(s.maintAnnual) : 0);
        const saving = baseBill - bill;
        cum += saving; npv += saving / Math.pow(1 + disc, t);
        if (payback === null && withSolar && cum >= 0) payback = t - 1 + div(saving - cum, saving, 0);
        flows.push(saving);
        billTotal += bill; savedTotal += saving;
        rows.push({ year: t, generation: gen, selfUse: self + shifted, exported, bill, baseBill, saving, cumulative: cum });
      }
      return { upfront, rows, year1Saving: rows[0].saving, year1Bill: rows[0].bill, paybackYears: payback, npv, irrPct: withSolar ? irr(flows, 1) : null, lifetimeNet: cum, lifetimeBill: billTotal, lifetimeSaving: savedTotal };
    }
    return { life, generationYear1: gen0, none: run(false, false), solar: run(true, false), battery: run(true, true) };
  }

  /**
   * Investment (rental) property analysis with tax, sale and a like-for-like stock comparison.
   * p: { price, downPct, country, region, ratePct, rateType, amortYears, interestOnly, rentMo, vacancyPct, mgmtPct,
   *      propTaxAnnual, insuranceAnnual, maintPct, strataMo, utilitiesMo, landTaxAnnual, otherAnnual, legal, otherClosing,
   *      growthPct, rentGrowthPct, expenseGrowthPct, depreciationAnnual, holdYears, sellPct,
   *      marginalPct, lossesOffsetIncome, stock:{returnPct, divYieldPct, feePct}, tax:{...}, inflationPct }
   */
  function rental(p) {
    const price = pos(p.price), downPct = Math.min(100, pos(p.downPct));
    const N = Math.max(1, Math.min(50, Math.round(num(p.holdYears, 10))));
    const comp = R.compounding(p.country, p.rateType);
    const notes = [];
    let pu;
    if (p.country === 'CA') {
      pu = M.purchase({ price, downPct: Math.max(downPct, 0), country: 'CA', region: p.region, amortYears: p.amortYears, ownerOcc: false, fthb: false, legal: p.legal, otherClosing: p.otherClosing });
      if (downPct < 20) { notes.push('Canadian lenders require at least 20% down on a non-owner-occupied rental; default insurance is not available. Shown without insurance for illustration.'); }
      pu.loan = Math.max(0, price - pu.down); pu.insurance = { premium: 0, pst: 0, ratePct: 0 };
      pu.upfront = pu.down + pu.transfer.tax + pu.fees;
    } else {
      pu = M.purchase({ price, downPct, country: 'AU', region: p.region, amortYears: p.amortYears, ownerOcc: false, fthb: false, legal: p.legal, otherClosing: p.otherClosing });
    }
    const acquisition = pu.transfer.tax + pu.fees + pu.insurance.pst;
    const cashIn = pu.upfront;
    const marginal = Math.min(100, pos(p.marginalPct)) / 100;
    const incl = num(R.country(p.country).capitalGainsInclusionPct, 50) / 100;
    const io = bool(p.interestOnly);
    const rM = M.periodicRate(p.ratePct, 12, comp);
    const pmt = io ? 0 : M.payment(pu.loan, p.ratePct, p.amortYears, 12, comp);
    const lossOffset = p.lossesOffsetIncome === undefined ? true : bool(p.lossesOffsetIncome);

    const stock = p.stock || {};
    const sr = I.monthlyRates(stock.returnPct, stock.divYieldPct, stock.feePct);
    const tx = I.taxRates(p.tax || {});
    const side = I.createPortfolio(0);          // property investor's positive cash flows
    const alt = I.createPortfolio(cashIn);      // stock investor: same cash in, same top-ups

    let bal = pu.loan, value = price, lossPool = 0, depClaimed = 0;
    const rows = [], flowsPost = [-cashIn], flowsPre = [-cashIn];
    let sumCfPost = 0, sumCfPre = 0, sumTax = 0, year1 = null;
    for (let y = 1; y <= N; y++) {
      const eg = Math.pow(1 + num(p.expenseGrowthPct) / 100, y - 1);
      const gross = pos(p.rentMo) * 12 * Math.pow(1 + num(p.rentGrowthPct) / 100, y - 1);
      const egi = gross * (1 - Math.min(100, pos(p.vacancyPct)) / 100);
      const mgmt = egi * pos(p.mgmtPct) / 100;
      const fixedOpex = (pos(p.propTaxAnnual) + pos(p.insuranceAnnual) + pos(p.strataMo) * 12 + pos(p.utilitiesMo) * 12 + pos(p.landTaxAnnual) + pos(p.otherAnnual)) * eg + value * pos(p.maintPct) / 100;
      const opex = fixedOpex + mgmt;
      const noi = egi - opex;
      let interest = 0, principal = 0;
      for (let m = 0; m < 12; m++) {
        if (bal <= 0.005) { bal = 0; break; }
        const it = bal * rM;
        const pr = io ? 0 : Math.min(bal, Math.max(0, pmt - it));
        interest += it; principal += pr; bal -= pr;
      }
      const debt = interest + principal;
      const cfPre = noi - debt;
      const dep = pos(p.depreciationAnnual); depClaimed += dep;
      let taxable = noi - interest - dep, tax;
      if (taxable < 0 && !lossOffset) { lossPool += -taxable; tax = 0; }
      else { if (taxable > 0 && lossPool > 0) { const used = Math.min(lossPool, taxable); taxable -= used; lossPool -= used; } tax = taxable * marginal; }
      const cfPost = cfPre - tax;
      value *= 1 + num(p.growthPct) / 100;
      // Like-for-like: the property's shortfalls are the stock investor's contributions, its surpluses are invested on the side.
      for (let m = 0; m < 12; m++) {
        side.grow(sr.priceM, sr.divM, tx.div, true); alt.grow(sr.priceM, sr.divM, tx.div, true);
        if (cfPost >= 0) side.contribute(cfPost / 12); else alt.contribute(-cfPost / 12);
      }
      const row = { year: y, grossRent: gross, egi, opex, noi, interest, principal, debtService: debt, cashFlowPreTax: cfPre, taxableIncome: noi - interest - dep, tax, cashFlowAfterTax: cfPost, value, balance: bal, equity: value - bal, fixedOpex, mgmt };
      rows.push(row);
      if (y === 1) year1 = row;
      sumCfPost += cfPost; sumCfPre += cfPre; sumTax += tax;
      flowsPost.push(cfPost); flowsPre.push(cfPre);
    }
    // Sale
    const sellCosts = value * pos(p.sellPct) / 100;
    const costBase = price + acquisition - (p.country === 'AU' ? depClaimed : 0);
    let gain = value - sellCosts - costBase;
    const recapture = p.country === 'CA' ? Math.min(depClaimed, Math.max(0, value - sellCosts - (price + acquisition - depClaimed))) : 0;
    if (gain > 0 && lossPool > 0) gain = Math.max(0, gain - lossPool);
    const cgt = Math.max(0, gain) * incl * marginal + recapture * marginal;
    const netProceedsPre = value - sellCosts - bal;
    const netProceeds = netProceedsPre - cgt;
    flowsPost[N] += netProceeds; flowsPre[N] += netProceedsPre;

    const y1 = year1;
    const debtY1 = y1.debtService;
    const vacMgmt = (1 - Math.min(100, pos(p.vacancyPct)) / 100) * (1 - pos(p.mgmtPct) / 100);
    const propertyWealth = netProceeds + side.afterTax(tx.cg);
    const stockWealth = alt.afterTax(tx.cg);
    return {
      purchase: pu, notes, cashInvested: cashIn, acquisitionCosts: acquisition, loan: pu.loan, monthlyPayment: debtY1 / 12, interestOnly: io,
      grossYieldPct: div(y1.grossRent, price) * 100, netYieldPct: div(y1.noi, price + acquisition) * 100, capRatePct: div(y1.noi, price) * 100,
      noi: y1.noi, cashFlowMo: y1.cashFlowPreTax / 12, cashFlowYr: y1.cashFlowPreTax, cashFlowAfterTaxMo: y1.cashFlowAfterTax / 12,
      taxYr1: y1.tax, negativelyGeared: y1.taxableIncome < 0,
      cashOnCashPct: div(y1.cashFlowPreTax, cashIn) * 100, cashOnCashAfterTaxPct: div(y1.cashFlowAfterTax, cashIn) * 100,
      dscr: div(y1.noi, debtY1, null),
      breakEvenRentMo: div(y1.fixedOpex + debtY1, vacMgmt, 0) / 12,
      rows, holdYears: N, saleValue: value, sellCosts, capitalGainsTax: cgt, netProceeds,
      irrPreTaxPct: irr(flowsPre, 1), irrAfterTaxPct: irr(flowsPost, 1),
      totalCashFlowAfterTax: sumCfPost, afterTaxProfit: sumCfPost + netProceeds - cashIn, totalReturnPct: div(sumCfPost + netProceeds - cashIn, cashIn) * 100,
      totalTax: sumTax + cgt,
      compare: { propertyWealth, stockWealth, sidePortfolio: side.afterTax(tx.cg), difference: propertyWealth - stockWealth, winner: propertyWealth >= stockWealth ? 'property' : 'stocks' }
    };
  }

  WL.property = { costBreakdown, solar, rental };
})(typeof globalThis !== 'undefined' ? globalThis : this);
