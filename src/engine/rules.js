/* WealthLens engine — country / region rule tables and the functions that read them.
 *
 * Every figure here is DATA, not logic: Settings -> "Tax & lending rules" lets the user
 * override any value (stored as a JSON patch in the browser) without touching code.
 * `status` on each block says whether the table was re-checked against the official
 * page ("verified <date>") or carried from general knowledge ("unverified").
 */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const { num, pos, bool, deepMerge } = WL.core;

  /** [[upTo, ratePct], ...] marginal brackets -> [{over, base, rate}] schedule. */
  function marginal(rows) {
    const out = [];
    let prev = 0, base = 0;
    for (const [upTo, pct] of rows) {
      out.push({ over: prev, base: Math.round(base * 100) / 100, rate: pct / 100 });
      if (isFinite(upTo)) { base += (upTo - prev) * pct / 100; prev = upTo; }
    }
    return out;
  }

  const V = 'verified 2026-12-17 (official page)';
  const U = 'unverified — carried from general knowledge (mid-2026); check the source';

  const DEFAULT_RULES = {
    meta: {
      rulesVersion: '2026.12',
      lastUpdated: '2026-12-17',
      taxYear: { CA: '2026', AU: '2026–27' },
      note: 'Estimates for planning only. Rules change; confirm with the official source or an adviser before acting.'
    },
    CA: {
      name: 'Canada', currency: 'CAD', symbol: '$',
      capitalGainsInclusionPct: 50,
      capitalGainsNote: 'One-half inclusion rate for individuals. Principal residence gains are exempt.',
      compounding: { fixed: 2, variable: 12 },
      stress: { floorPct: 5.25, bufferPct: 2.0, gdsMaxPct: 39, tdsMaxPct: 44, heatDefaultMo: 0, status: U,
        source: 'https://www.osfi-bsif.gc.ca/en/supervision/financial-institutions/banks/minimum-qualifying-rate-uninsured-mortgages' },
      minDown: { tiers: [{ upTo: 500000, pct: 5 }, { upTo: 1500000, pct: 10 }], fullPctAtOrAbove: 1500000, fullPct: 20, status: U },
      insurance: {
        name: 'CMHC mortgage default insurance', requiredBelowDownPct: 20, priceCap: 1500000,
        maxAmortYears: 25, maxAmortYearsFthbOrNew: 30, amortSurchargePct: 0.20,
        tiers: [{ maxLtv: 65, pct: 0.60 }, { maxLtv: 75, pct: 1.70 }, { maxLtv: 80, pct: 2.40 }, { maxLtv: 85, pct: 2.80 }, { maxLtv: 90, pct: 3.10 }, { maxLtv: 95, pct: 4.00 }],
        pstPct: { ON: 8, QC: 9, SK: 6 },
        status: V + ' — premium table; 30-year surcharge and $1.5M cap unverified',
        source: 'https://www.cmhc-schl.gc.ca/consumers/home-buying/mortgage-loan-insurance-for-consumers/cmhc-mortgage-loan-insurance-cost'
      },
      reverse: { minAge: 55, ltvAtMinAgePct: 22, ltvPerYearPct: 1.1, maxLtvPct: 55, compounding: 2, status: 'illustrative — lenders set the actual limit', source: 'https://www.canada.ca/en/financial-consumer-agency/services/mortgages/reverse-mortgages.html' },
      heloc: { maxLtvPct: 65, status: U },
      accounts: 'TFSA, RRSP, FHSA and the RRSP Home Buyers\' Plan are modelled through the "tax-sheltered share" setting; contribution room is not tracked.',
      regions: {
        AB: { name: 'Alberta', transfer: { kind: 'abFees', base: 50, per: 5, unit: 5000, label: 'Land titles registration fees', status: U, source: 'https://www.alberta.ca/land-titles-fees' } },
        BC: { name: 'British Columbia', transfer: { kind: 'schedule', label: 'Property Transfer Tax', table: marginal([[200000, 1], [2000000, 2], [3000000, 3], [Infinity, 5]]),
              fthb: { kind: 'bcExempt', exemptOn: 500000, fullUpTo: 835000, phaseOutTo: 860000 },
              newBuild: { kind: 'fullPhase', fullUpTo: 1100000, phaseOutTo: 1150000 },
              status: V + ' — first-time buyer thresholds; rate table and new-build exemption unverified', source: 'https://www2.gov.bc.ca/gov/content/taxes/property-taxes/property-transfer-tax' } },
        ON: { name: 'Ontario', transfer: { kind: 'schedule', label: 'Land Transfer Tax', table: marginal([[55000, 0.5], [250000, 1], [400000, 1.5], [2000000, 2], [Infinity, 2.5]]),
              fthb: { kind: 'rebate', max: 4000 },
              municipal: { name: 'Toronto Municipal LTT', table: marginal([[55000, 0.5], [250000, 1], [400000, 1.5], [2000000, 2], [3000000, 2.5], [4000000, 3.5], [5000000, 4.5], [10000000, 5.5], [20000000, 6.5], [Infinity, 7.5]]), fthbRebateMax: 4475 },
              status: U, source: 'https://www.ontario.ca/document/land-transfer-tax' } },
        QC: { name: 'Quebec', transfer: { kind: 'schedule', label: 'Property transfer duties (welcome tax)', table: marginal([[61500, 0.5], [307800, 1], [Infinity, 1.5]]),
              status: U + '. Thresholds are indexed yearly and Montréal / other cities add higher brackets — edit for your municipality', source: 'https://www.quebec.ca/en/housing-territory/home-ownership/property-transfer-duties' } },
        MB: { name: 'Manitoba', transfer: { kind: 'schedule', label: 'Land Transfer Tax', table: marginal([[30000, 0], [90000, 0.5], [150000, 1], [200000, 1.5], [Infinity, 2]]), status: U, source: 'https://www.gov.mb.ca/finance/taxation/taxes/land.html' } },
        SK: { name: 'Saskatchewan', transfer: { kind: 'schedule', label: 'Land title transfer fee', table: marginal([[Infinity, 0.4]]), status: U, source: 'https://www.isc.ca/' } }
      }
    },
    AU: {
      name: 'Australia', currency: 'AUD', symbol: 'A$',
      capitalGainsInclusionPct: 50,
      capitalGainsNote: '50% CGT discount for individuals on assets held more than 12 months. The main residence is exempt.',
      compounding: { fixed: 12, variable: 12 },
      stress: { floorPct: 0, bufferPct: 3.0, dtiFlag: 6, maxServiceRatioPct: 35, status: 'APRA 3% buffer and DTI≥6 flag ' + U + '; the 35% repayment-to-gross-income ceiling is a planning ASSUMPTION, not a lender rule',
        source: 'https://www.apra.gov.au/' },
      minDown: { tiers: [], flatPct: 5, status: 'practical minimum (5% Deposit Scheme / most lenders)' },
      insurance: {
        name: 'Lenders Mortgage Insurance (LMI)', requiredBelowDownPct: 20,
        tiers: [{ maxLtv: 85, pct: 1.2 }, { maxLtv: 90, pct: 2.2 }, { maxLtv: 95, pct: 4.0 }],
        depositScheme: { minDownPct: 5, label: 'Australian Government 5% Deposit Scheme (no LMI, first home buyers)' },
        status: 'illustrative estimate — LMI is lender- and loan-size-specific; replace with your quote. 5% Deposit Scheme ' + V,
        source: 'https://firsthomebuyers.gov.au/'
      },
      reverse: { minAge: 60, ltvAtMinAgePct: 17.5, ltvPerYearPct: 1.0, maxLtvPct: 45, compounding: 12, status: 'illustrative — based on ASIC Moneysmart guidance (15–20% at 60, +1% per year)', source: 'https://moneysmart.gov.au/retirement-income/reverse-mortgage-and-home-equity-release' },
      heloc: { maxLtvPct: 80, status: U },
      accounts: 'Superannuation is modelled through the "tax-sheltered share" setting; contribution caps and preservation age are not tracked.',
      regions: {
        VIC: { name: 'Victoria', transfer: { kind: 'schedule', label: 'Land transfer (stamp) duty',
              table: [{ over: 0, base: 0, rate: 0.014 }, { over: 25000, base: 350, rate: 0.024 }, { over: 130000, base: 2870, rate: 0.06 }, { over: 960000, base: 52800, rate: 0.055 }, { over: 2000000, base: 110000, rate: 0.065 }],
              ownerOcc: { maxPrice: 550000, table: [{ over: 0, base: 0, rate: 0.014 }, { over: 25000, base: 350, rate: 0.024 }, { over: 130000, base: 2870, rate: 0.05 }, { over: 440000, base: 18370, rate: 0.06 }] },
              fthb: { kind: 'exemptPhase', fullUpTo: 600000, phaseOutTo: 750000 },
              status: U + ' (SRO site blocks automated checks)', source: 'https://www.sro.vic.gov.au/land-transfer-duty' },
            grant: { amount: 10000, newOnly: true, priceCap: 750000, status: U } },
        NSW: { name: 'New South Wales', transfer: { kind: 'schedule', label: 'Transfer duty', per100: true, min: 20,
              table: [{ over: 0, base: 0, rate: 0.0125 }, { over: 18000, base: 225, rate: 0.015 }, { over: 38000, base: 525, rate: 0.0175 }, { over: 103000, base: 1662, rate: 0.035 }, { over: 387000, base: 11602, rate: 0.045 }, { over: 1290000, base: 52237, rate: 0.055 }, { over: 3870000, base: 194137, rate: 0.07 }],
              fthb: { kind: 'exemptPhase', fullUpTo: 800000, phaseOutTo: 1000000 },
              status: V + ' — 2026/27 table and first-home thresholds; the $800k–$1M concession is approximated as a linear phase-in', source: 'https://www.revenue.nsw.gov.au/taxes-duties-levies-royalties/transfer-duty' },
            grant: { amount: 10000, newOnly: true, priceCap: 600000, status: U } },
        QLD: { name: 'Queensland', transfer: { kind: 'schedule', label: 'Transfer duty', per100: true,
              table: [{ over: 0, base: 0, rate: 0 }, { over: 5000, base: 0, rate: 0.015 }, { over: 75000, base: 1050, rate: 0.035 }, { over: 540000, base: 17325, rate: 0.045 }, { over: 1000000, base: 38025, rate: 0.0575 }],
              ownerOcc: { table: [{ over: 0, base: 0, rate: 0.01 }, { over: 350000, base: 3500, rate: 0.035 }, { over: 540000, base: 10150, rate: 0.045 }, { over: 1000000, base: 30850, rate: 0.0575 }] },
              fthb: { kind: 'qldStep', fullUpTo: 700000, cutoff: 800000, topAmount: 17350, step: 1735, band: 10000 },
              newBuild: { kind: 'fthbFull' },
              status: V + ' — general, home-concession and first-home tables; new-home full relief unverified', source: 'https://qro.qld.gov.au/duties/transfer-duty/' },
            grant: { amount: 30000, newOnly: true, priceCapExclusive: 750000, status: V } },
        WA: { name: 'Western Australia', transfer: { kind: 'schedule', label: 'Transfer duty', per100: true,
              table: [{ over: 0, base: 0, rate: 0.019 }, { over: 120000, base: 2280, rate: 0.0285 }, { over: 150000, base: 3135, rate: 0.038 }, { over: 360000, base: 11115, rate: 0.0475 }, { over: 725000, base: 28453, rate: 0.0515 }],
              fthb: { kind: 'waRate', fullUpTo: 600000, phaseOutTo: 800000, ratePer100: 16.15 },
              status: V + ' — general rate and first home owner rate (from 7 May 2026)', source: 'https://www.wa.gov.au/organisation/department-of-treasury-and-finance/transfer-duty-assessment' },
            grant: { amount: 10000, newOnly: true, priceCap: 750000, status: U } }
      }
    }
  };

  let overrides = {};
  let active = deepMerge(DEFAULT_RULES, {});

  function setOverrides(patch) {
    overrides = patch && typeof patch === 'object' ? patch : {};
    active = deepMerge(DEFAULT_RULES, overrides);
    return active;
  }
  const get = () => active;
  const getOverrides = () => overrides;
  const country = (c) => active[c] || active.CA;
  const region = (c, r) => { const cc = country(c); return cc.regions[r] || cc.regions[Object.keys(cc.regions)[0]]; };
  const regionList = (c) => Object.keys(country(c).regions).map((code) => ({ code, name: country(c).regions[code].name }));

  /** base + rate × excess-over-threshold. `per100` rounds the excess up to the next $100. */
  function scheduleTax(amount, table, per100, min) {
    const a = pos(amount);
    if (a <= 0 || !Array.isArray(table) || !table.length) return 0;
    let row = table[0];
    for (const t of table) if (a > t.over) row = t;
    let excess = Math.max(0, a - row.over);
    if (per100) excess = Math.ceil(excess / 100 - 1e-9) * 100;
    const tax = row.base + excess * row.rate;
    return Math.max(min || 0, tax);
  }

  /**
   * Land transfer tax / stamp duty and registration fees for a purchase.
   * opts: { price, loan, country, region, fthb, newBuild, ownerOcc (default true), municipal }
   * Returns { tax, standard, relief, label, notes[] } — `standard` is the tax before first-home relief.
   */
  function transferTax(opts) {
    const price = pos(opts.price), loan = pos(opts.loan);
    const reg = region(opts.country, opts.region);
    const t = reg.transfer || {};
    const fthb = bool(opts.fthb), newBuild = bool(opts.newBuild);
    const ownerOcc = opts.ownerOcc === undefined ? true : bool(opts.ownerOcc);
    const notes = [];
    const out = { tax: 0, standard: 0, relief: 0, label: t.label || 'Transfer tax', notes };
    if (price <= 0) return out;

    if (t.kind === 'abFees') {
      const fee = (v) => t.base + Math.ceil(v / t.unit - 1e-9) * t.per;
      out.standard = fee(price) + (loan > 0 ? fee(loan) : 0);
      out.tax = out.standard;
      notes.push('Alberta has no land transfer tax; this is the title + mortgage registration fee.');
      return out;
    }

    let table = t.table;
    if (ownerOcc && t.ownerOcc && (!t.ownerOcc.maxPrice || price <= t.ownerOcc.maxPrice)) {
      table = t.ownerOcc.table;
      notes.push('Owner-occupier (home) concession rate applied.');
    }
    let std = scheduleTax(price, table, t.per100, t.min);
    let tax = std;

    if (fthb && ownerOcc) {
      const f = t.fthb;
      if (newBuild && t.newBuild && t.newBuild.kind === 'fthbFull') {
        tax = 0; notes.push('First home (new home) concession: no duty.');
      } else if (f) {
        if (f.kind === 'rebate') { tax = Math.max(0, std - f.max); if (std > 0) notes.push('First-time buyer rebate up to ' + f.max.toLocaleString('en-US') + '.'); }
        else if (f.kind === 'bcExempt') {
          if (price < f.phaseOutTo) {
            const exemptTax = scheduleTax(Math.min(price, f.exemptOn), table);
            const share = price <= f.fullUpTo ? 1 : (f.phaseOutTo - price) / (f.phaseOutTo - f.fullUpTo);
            tax = Math.max(0, std - exemptTax * share);
            notes.push(share === 1 ? 'First-time buyer exemption on the first ' + f.exemptOn.toLocaleString('en-US') + '.' : 'Partial first-time buyer exemption (phase-out band).');
          }
        } else if (f.kind === 'exemptPhase') {
          if (price <= f.fullUpTo) { tax = 0; notes.push('First home buyer exemption: no duty.'); }
          else if (price < f.phaseOutTo) { tax = std * (price - f.fullUpTo) / (f.phaseOutTo - f.fullUpTo); notes.push('First home buyer concession (sliding scale — estimate).'); }
        } else if (f.kind === 'qldStep') {
          if (price <= f.fullUpTo) { tax = 0; notes.push('First home concession: no duty.'); }
          else if (price < f.cutoff) {
            const k = Math.floor((price - f.fullUpTo) / f.band);
            tax = Math.max(0, std - Math.max(0, f.topAmount - f.step * k));
            notes.push('First home concession amount deducted from home-concession duty.');
          }
        } else if (f.kind === 'waRate') {
          if (price <= f.fullUpTo) { tax = 0; notes.push('First home owner rate: no duty.'); }
          else if (price <= f.phaseOutTo) { tax = Math.ceil((price - f.fullUpTo) / 100 - 1e-9) * f.ratePer100; notes.push('First home owner concessional rate.'); }
        }
      }
    }
    if (newBuild && ownerOcc && t.newBuild && t.newBuild.kind === 'fullPhase') {
      const n = t.newBuild;
      let nt = std;
      if (price <= n.fullUpTo) nt = 0; else if (price < n.phaseOutTo) nt = std * (price - n.fullUpTo) / (n.phaseOutTo - n.fullUpTo);
      if (nt < tax) { tax = nt; notes.push('Newly built home exemption applied.'); }
    }
    if (bool(opts.municipal) && t.municipal) {
      const m = scheduleTax(price, t.municipal.table);
      const mNet = fthb && ownerOcc ? Math.max(0, m - (t.municipal.fthbRebateMax || 0)) : m;
      std += m; tax += mNet;
      notes.push(t.municipal.name + ' included.');
    }
    out.standard = std; out.tax = Math.max(0, tax); out.relief = Math.max(0, std - out.tax);
    return out;
  }

  /** Minimum down payment (% of price) the country's rules allow. */
  function minDownPct(price, c) {
    const p = pos(price), md = country(c).minDown || {};
    if (p <= 0) return 0;
    if (md.fullPctAtOrAbove && p >= md.fullPctAtOrAbove) return md.fullPct;
    if (md.tiers && md.tiers.length) {
      let need = 0, prev = 0;
      for (const t of md.tiers) { if (p > prev) need += (Math.min(p, t.upTo) - prev) * t.pct / 100; prev = t.upTo; }
      return need / p * 100;
    }
    return num(md.flatPct, 0);
  }

  /**
   * Mortgage default insurance (CMHC / LMI).
   * opts: { price, downPct, country, region, amortYears, fthb, newBuild, depositScheme }
   * Returns { premium, pst, ratePct, eligible, reason } — premium is added to the loan, PST is paid in cash.
   */
  function mortgageInsurance(opts) {
    const price = pos(opts.price), dp = Math.min(100, pos(opts.downPct));
    const c = country(opts.country), ins = c.insurance;
    const out = { premium: 0, pst: 0, ratePct: 0, eligible: true, reason: '' };
    if (price <= 0 || dp >= 100) return out;
    const minDp = minDownPct(price, opts.country);
    if (dp < minDp - 1e-9) { out.eligible = false; out.reason = 'Below the minimum down payment of ' + minDp.toFixed(1) + '%'; }
    if (dp >= ins.requiredBelowDownPct) return out;
    if (opts.country === 'AU' && bool(opts.depositScheme) && bool(opts.fthb) && ins.depositScheme && dp >= ins.depositScheme.minDownPct) return out;
    if (ins.priceCap && price >= ins.priceCap) { out.eligible = false; out.reason = 'Insured mortgages are not available at or above ' + ins.priceCap.toLocaleString('en-US') + ' — 20% down required'; return out; }
    const amort = num(opts.amortYears);
    if (ins.maxAmortYears) {
      const maxAm = (bool(opts.fthb) || bool(opts.newBuild)) ? ins.maxAmortYearsFthbOrNew : ins.maxAmortYears;
      if (amort > maxAm) { out.eligible = false; out.reason = 'Insured amortisation is limited to ' + maxAm + ' years'; }
    }
    const ltv = 100 - dp;
    let pct = ins.tiers[ins.tiers.length - 1].pct;
    for (let i = ins.tiers.length - 1; i >= 0; i--) if (ltv <= ins.tiers[i].maxLtv + 1e-9) pct = ins.tiers[i].pct;
    if (ins.amortSurchargePct && amort > 25) pct += ins.amortSurchargePct;
    out.ratePct = pct;
    out.premium = price * (1 - dp / 100) * pct / 100;
    out.pst = out.premium * num((ins.pstPct || {})[opts.region]) / 100;
    return out;
  }

  /** First Home Owner Grant (Australia). Returns { amount, note }. */
  function grant(opts) {
    const g = region(opts.country, opts.region).grant;
    if (!g || !bool(opts.fthb)) return { amount: 0, note: '' };
    if (g.newOnly && !bool(opts.newBuild)) return { amount: 0, note: 'First Home Owner Grant applies to new homes only.' };
    const p = pos(opts.price);
    if ((g.priceCap && p > g.priceCap) || (g.priceCapExclusive && p >= g.priceCapExclusive)) return { amount: 0, note: 'Price is above the First Home Owner Grant cap.' };
    return { amount: g.amount, note: 'First Home Owner Grant applied.' };
  }

  /** Qualifying ("stress test") rate in %. */
  function stressRate(ratePct, c) {
    const s = country(c).stress;
    return Math.max(num(s.floorPct), num(ratePct) + num(s.bufferPct));
  }

  /** Mortgage compounding periods per year. */
  function compounding(c, rateType) {
    const cc = country(c).compounding;
    return num(cc[rateType === 'variable' ? 'variable' : 'fixed'], 12) || 12;
  }

  /** Illustrative reverse-mortgage maximum loan-to-value (%) at a given age; 0 when below the minimum age. */
  function reverseMaxLtv(age, c) {
    const r = country(c).reverse, a = num(age);
    if (a < r.minAge) return 0;
    return Math.min(r.maxLtvPct, r.ltvAtMinAgePct + (a - r.minAge) * r.ltvPerYearPct);
  }

  WL.rules = { DEFAULT_RULES, get, setOverrides, getOverrides, country, region, regionList, marginal, scheduleTax, transferTax, minDownPct, mortgageInsurance, grant, stressRate, compounding, reverseMaxLtv };
})(typeof globalThis !== 'undefined' ? globalThis : this);
