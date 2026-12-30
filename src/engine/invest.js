/* WealthLens engine — investment portfolio with ACB tracking, projections and historical data (pure). */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const { num, div, pos, monthlyRate, irr, cagr } = WL.core;

  /**
   * Annual total returns (%) — calendar-year, local currency, dividends included for the equity indices.
   * Compiled reference dataset (approximate, rounded); home = national average price change,
   * rate = typical 5-year fixed (CA) mortgage rate, cpi = national CPI. Historical only — not a forecast.
   */
  const HISTORICAL = [
    { y: 1995, sp500: 37.6, tsx: 14.5, asx200: 20.2, caHome: 1.2, auHome: 2.5, rate: 8.5, cpi: 2.1 },
    { y: 1996, sp500: 23.0, tsx: 28.3, asx200: 14.6, caHome: 2.0, auHome: 4.1, rate: 7.5, cpi: 1.6 },
    { y: 1997, sp500: 33.4, tsx: 15.0, asx200: 12.2, caHome: 2.8, auHome: 8.2, rate: 6.9, cpi: 1.6 },
    { y: 1998, sp500: 28.6, tsx: -1.6, asx200: 11.6, caHome: 2.5, auHome: 9.4, rate: 6.8, cpi: 1.0 },
    { y: 1999, sp500: 21.0, tsx: 31.7, asx200: 16.1, caHome: 3.9, auHome: 11.2, rate: 7.2, cpi: 1.7 },
    { y: 2000, sp500: -9.1, tsx: 7.4, asx200: 5.1, caHome: 4.2, auHome: 8.5, rate: 7.4, cpi: 2.7 },
    { y: 2001, sp500: -11.9, tsx: -12.6, asx200: 10.4, caHome: 5.0, auHome: 15.2, rate: 6.5, cpi: 2.5 },
    { y: 2002, sp500: -22.1, tsx: -12.4, asx200: -8.8, caHome: 9.8, auHome: 18.4, rate: 6.2, cpi: 2.3 },
    { y: 2003, sp500: 28.7, tsx: 26.7, asx200: 14.6, caHome: 9.5, auHome: 17.8, rate: 5.8, cpi: 2.8 },
    { y: 2004, sp500: 10.9, tsx: 14.5, asx200: 28.0, caHome: 10.2, auHome: 2.1, rate: 5.6, cpi: 1.9 },
    { y: 2005, sp500: 4.9, tsx: 24.1, asx200: 22.8, caHome: 11.4, auHome: 2.8, rate: 5.4, cpi: 2.2 },
    { y: 2006, sp500: 15.8, tsx: 17.3, asx200: 24.2, caHome: 13.5, auHome: 8.9, rate: 5.9, cpi: 2.0 },
    { y: 2007, sp500: 5.5, tsx: 9.8, asx200: 16.1, caHome: 10.6, auHome: 12.6, rate: 6.3, cpi: 2.1 },
    { y: 2008, sp500: -37.0, tsx: -33.0, asx200: -38.4, caHome: -1.8, auHome: -3.2, rate: 5.9, cpi: 2.4 },
    { y: 2009, sp500: 26.5, tsx: 35.1, asx200: 37.0, caHome: 4.5, auHome: 13.4, rate: 4.8, cpi: 0.3 },
    { y: 2010, sp500: 15.1, tsx: 17.6, asx200: 1.6, caHome: 7.2, auHome: 4.8, rate: 4.5, cpi: 1.8 },
    { y: 2011, sp500: 2.1, tsx: -8.7, asx200: -10.5, caHome: 6.4, auHome: -3.8, rate: 4.2, cpi: 2.9 },
    { y: 2012, sp500: 16.0, tsx: 7.2, asx200: 20.3, caHome: 4.1, auHome: 2.0, rate: 3.6, cpi: 1.5 },
    { y: 2013, sp500: 32.4, tsx: 13.0, asx200: 20.2, caHome: 4.8, auHome: 9.8, rate: 3.5, cpi: 0.9 },
    { y: 2014, sp500: 13.7, tsx: 10.6, asx200: 5.6, caHome: 5.6, auHome: 7.9, rate: 3.3, cpi: 1.9 },
    { y: 2015, sp500: 1.4, tsx: -8.3, asx200: 2.6, caHome: 6.8, auHome: 7.8, rate: 2.9, cpi: 1.1 },
    { y: 2016, sp500: 12.0, tsx: 21.1, asx200: 11.8, caHome: 11.5, auHome: 10.8, rate: 2.8, cpi: 1.4 },
    { y: 2017, sp500: 21.8, tsx: 9.1, asx200: 11.8, caHome: 9.2, auHome: 4.2, rate: 3.1, cpi: 1.6 },
    { y: 2018, sp500: -4.4, tsx: -8.9, asx200: -2.8, caHome: 1.8, auHome: -4.8, rate: 3.6, cpi: 2.3 },
    { y: 2019, sp500: 31.5, tsx: 22.9, asx200: 23.4, caHome: 2.4, auHome: 2.3, rate: 3.3, cpi: 1.9 },
    { y: 2020, sp500: 18.4, tsx: 5.6, asx200: 1.4, caHome: 11.8, auHome: 3.0, rate: 2.4, cpi: 0.7 },
    { y: 2021, sp500: 28.7, tsx: 25.1, asx200: 17.2, caHome: 21.5, auHome: 22.1, rate: 2.2, cpi: 3.4 },
    { y: 2022, sp500: -18.1, tsx: -5.8, asx200: -1.1, caHome: -5.2, auHome: -5.3, rate: 4.8, cpi: 6.8 },
    { y: 2023, sp500: 26.3, tsx: 11.8, asx200: 12.4, caHome: 1.4, auHome: 8.1, rate: 5.6, cpi: 3.9 },
    { y: 2024, sp500: 25.0, tsx: 21.6, asx200: 11.4, caHome: 2.8, auHome: 4.9, rate: 4.9, cpi: 2.4 }
  ];
  const HISTORICAL_META = { from: 1995, to: 2024, status: 'Compiled, rounded reference dataset embedded in the app. Not live, not re-verified per data point; the housing and mortgage-rate series are national approximations.' };

  /** Benchmarks. Dividend yields are static estimates the user can overwrite. */
  const INDEXES = {
    sp500: { name: 'S&P 500 (US)', divYieldPct: 1.4 },
    tsx: { name: 'S&P/TSX Composite (Canada)', divYieldPct: 2.9 },
    asx200: { name: 'S&P/ASX 200 (Australia)', divYieldPct: 4.0 }
  };

  /** Summary statistics of a historical series key over the embedded dataset. */
  function historicalStats(key, fromYear, toYear) {
    const rows = HISTORICAL.filter((d) => d.y >= (fromYear || 0) && d.y <= (toYear || 9999));
    if (!rows.length) return { n: 0, cagrPct: 0, meanPct: 0, worstPct: 0, bestPct: 0, stdevPct: 0, negativeYears: 0 };
    let growth = 1, sum = 0, worst = Infinity, best = -Infinity, neg = 0;
    rows.forEach((d) => { const v = num(d[key]); growth *= 1 + v / 100; sum += v; if (v < worst) worst = v; if (v > best) best = v; if (v < 0) neg++; });
    const mean = sum / rows.length;
    const variance = rows.reduce((s, d) => s + Math.pow(num(d[key]) - mean, 2), 0) / Math.max(1, rows.length - 1);
    return { n: rows.length, from: rows[0].y, to: rows[rows.length - 1].y, cagrPct: (Math.pow(growth, 1 / rows.length) - 1) * 100, meanPct: mean, worstPct: worst, bestPct: best, stdevPct: Math.sqrt(variance), negativeYears: neg };
  }

  /**
   * A taxable (or sheltered) portfolio that tracks its Adjusted Cost Base.
   *  - after-tax reinvested dividends raise the ACB, so they are never taxed again as a capital gain;
   *  - sales realise a proportional share of the gain.
   */
  function createPortfolio(value, acb) {
    const p = { value: pos(value), acb: acb === undefined ? pos(value) : pos(acb), cash: 0, divGross: 0, divTax: 0, cgTaxPaid: 0, contributed: 0, withdrawn: 0 };
    /** One month of growth. priceM/divM are monthly price and dividend rates; divTax a fraction. */
    p.grow = function (priceM, divM, divTax, drip) {
      p.value = Math.max(0, p.value * (1 + priceM));
      const dividend = p.value * divM;   // paid on the month-end price, so price × dividend compound exactly
      const tax = dividend * divTax;
      if (drip === false) p.cash += dividend - tax;
      else { p.value += dividend - tax; p.acb += dividend - tax; }
      p.divGross += dividend; p.divTax += tax;
    };
    p.contribute = function (x) { const a = pos(x); p.value += a; p.acb += a; p.contributed += a; };
    /** Raise `need` net of capital-gains tax. Returns the net amount actually provided. */
    p.withdraw = function (need, cgRate) {
      let want = pos(need), got = 0;
      const fromCash = Math.min(p.cash, want);
      p.cash -= fromCash; got += fromCash; want -= fromCash;
      if (want > 0 && p.value > 0) {
        const gainFrac = Math.max(0, div(p.value - p.acb, p.value));
        const keep = 1 - gainFrac * cgRate;
        const gross = Math.min(p.value, div(want, keep, want));
        const tax = gross * gainFrac * cgRate;
        p.acb *= 1 - div(gross, p.value);
        p.value -= gross;
        p.cgTaxPaid += tax;
        got += gross - tax;
      }
      p.withdrawn += got;
      return got;
    };
    /** Multiply market value by (1 − pct/100); the cost base is unchanged. */
    p.shock = function (pct) { p.value = Math.max(0, p.value * (1 - num(pct) / 100)); };
    p.total = () => p.value + p.cash;
    /** Liquidation value after tax on the unrealised gain (losses are not credited). */
    p.afterTax = (cgRate) => p.value - Math.max(0, p.value - p.acb) * cgRate + p.cash;
    return p;
  }

  /**
   * Split an annual total return into monthly price and dividend rates such that an untaxed,
   * fully reinvested portfolio compounds at exactly the annual total return.
   */
  function monthlyRates(totalReturnPct, divYieldPct, feePct) {
    const total = num(totalReturnPct) - pos(feePct);
    const g = monthlyRate(total);
    const d = Math.max(0, monthlyRate(pos(divYieldPct)));
    const price = g <= -1 ? -1 : (1 + g) / (1 + d) - 1;
    return { priceM: price, divM: g <= -1 ? 0 : d, totalM: g };
  }

  /** Effective tax fractions for a portfolio given the tax settings. */
  function taxRates(t) {
    const taxable = 1 - Math.min(100, pos(t.shelteredPct)) / 100;
    return {
      div: Math.min(100, pos(t.divTaxPct)) / 100 * taxable,
      cg: Math.min(100, pos(t.marginalPct)) / 100 * Math.min(100, pos(t.cgInclusionPct)) / 100 * taxable
    };
  }

  /**
   * Project a contribution plan.
   * o: { initial, monthly, contribGrowthPct, years, returnPct, divYieldPct, feePct, drip,
   *      inflationPct, tax:{ marginalPct, divTaxPct, cgInclusionPct, shelteredPct } }
   */
  function project(o) {
    const years = Math.max(0, Math.round(num(o.years)));
    const rates = monthlyRates(o.returnPct, o.divYieldPct, o.feePct);
    const tx = taxRates(o.tax || {});
    const drip = o.drip !== false;
    const p = createPortfolio(o.initial);
    p.contributed = pos(o.initial);
    const flows = [-pos(o.initial)];
    const rows = [{ year: 0, contributed: p.contributed, value: p.total(), acb: p.acb, afterTax: p.afterTax(tx.cg), real: p.afterTax(tx.cg), dividends: 0, divTax: 0 }];
    let twr = 1;
    for (let y = 1; y <= years; y++) {
      const monthly = pos(o.monthly) * Math.pow(1 + num(o.contribGrowthPct) / 100, y - 1);
      const d0 = p.divGross, t0 = p.divTax;
      for (let m = 0; m < 12; m++) {
        const before = p.total();
        p.grow(rates.priceM, rates.divM, tx.div, drip);
        if (before > 0) twr *= p.total() / before;
        p.contribute(monthly);
        flows.push(-monthly);
      }
      const at = p.afterTax(tx.cg);
      rows.push({ year: y, contributed: p.contributed, value: p.total(), acb: p.acb, afterTax: at, real: WL.core.real(at, o.inflationPct, y), dividends: p.divGross - d0, divTax: p.divTax - t0 });
    }
    const end = rows[rows.length - 1];
    const fPre = flows.slice(); fPre[fPre.length - 1] += end.value;
    const fPost = flows.slice(); fPost[fPost.length - 1] += end.afterTax;
    const irrPost = irr(fPost, 12);
    return {
      rows, endValue: end.value, endAfterTax: end.afterTax, endReal: end.real, totalContributed: end.contributed,
      gain: end.value - end.contributed, unrealisedGain: Math.max(0, p.value - p.acb), exitTax: end.value - end.afterTax,
      dividendsTotal: p.divGross, dividendTaxTotal: p.divTax, acb: p.acb,
      twrPct: years > 0 ? (Math.pow(twr, 1 / years) - 1) * 100 : 0,
      irrPreTaxPct: irr(fPre, 12), irrAfterTaxPct: irrPost,
      realIrrAfterTaxPct: irrPost === null ? null : ((1 + irrPost / 100) / (1 + num(o.inflationPct) / 100) - 1) * 100,
      growthMultiple: div(end.afterTax, end.contributed), cagrOnInitialPct: cagr(pos(o.initial), end.value, years)
    };
  }

  WL.invest = { HISTORICAL, HISTORICAL_META, INDEXES, historicalStats, createPortfolio, monthlyRates, taxRates, project };
})(typeof globalThis !== 'undefined' ? globalThis : this);
