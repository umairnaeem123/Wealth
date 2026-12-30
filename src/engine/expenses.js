/* WealthLens engine — household expense planner (pure).
 *
 * A plan holds a spending history (imported from the user's own CSV), a few settings and a list of
 * scenarios (e.g. "Calgary — rent", "Melbourne — buy"). Each scenario is a set of monthly amounts in
 * its own currency plus, for buyers, a home price, deposit and loan terms. Mortgage payments, transfer
 * tax and lender ratios come from the existing mortgage and rules modules; nothing here feeds back
 * into them. The built-in defaults are an ILLUSTRATIVE household — no personal data ships in the app.
 */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const { num, div, pos, clamp } = WL.core;
  const R = WL.rules, M = WL.mortgage;

  const SECTIONS = ['Housing', 'Utilities', 'Household', 'Food', 'Children', 'Health', 'Transport', 'Travel', 'Giving', 'Lifestyle'];
  /** Spending-history categories the importer understands (anything else lands in "other"). */
  const CANON = [
    ['housing', /^hous(ing|e)\b|\brent\b|mortgage/i, 'Housing'], ['food', /food|grocer|dining|restaurant/i, 'Food'], ['utilities', /utilit|internet|phone|mobile/i, 'Utilities'],
    ['international', /internation|overseas/i, 'International travel'], ['travel', /travel|vacation|holiday/i, 'Travel'], ['car', /\bcar\b|auto|vehicle/i, 'Car'],
    ['transport', /transport|transit|fuel|gas\b/i, 'Transportation'], ['kids', /baby|child|kid|daycare/i, 'Children'], ['giving', /gift|giving|charit|donat/i, 'Gifts & giving'],
    ['household', /household|home supplies|supplies/i, 'Household'], ['clothing', /cloth|apparel/i, 'Clothing'], ['personal', /personal/i, 'Personal care'],
    ['health', /health|fitness|medic|dental|pharm/i, 'Health & fitness'], ['social', /social|entertain|subscription/i, 'Social & entertainment'], ['education', /educat|develop|course|tuition/i, 'Education'],
    ['other', /.*/, 'Other']
  ];
  const canonOf = (name) => { const n = String(name || ''); for (const c of CANON) if (c[1].test(n)) return c[0]; return 'other'; };

  /**
   * Budget lines. `from` = [history category, share] used to project the line from past spending;
   * lines without `from` are structural (they differ by city and tenure) and start from an estimate.
   * `only` restricts a line to renters or buyers.
   */
  const LINES = [
    { k: 'rent', sec: 'Housing', label: 'Rent', max: 6000, only: 'rent', note: 'Use a real listing for the home you would rent.' },
    { k: 'homeIns', sec: 'Housing', label: 'Home / contents insurance', max: 600, note: 'Estimate — get a quote. Renters: contents only.' },
    { k: 'strata', sec: 'Housing', label: { CA: 'Condo / HOA fees', AU: 'Strata / body corporate' }, max: 1500, only: 'buy', note: 'Zero for a detached house.' },
    { k: 'energy', sec: 'Utilities', label: { CA: 'Electricity and natural gas', AU: 'Electricity and gas' }, max: 800, note: 'Estimate — depends on the home, climate and solar.' },
    { k: 'water', sec: 'Utilities', label: { CA: 'Water, sewer and waste', AU: 'Water and sewerage' }, max: 400, note: 'Estimate. Often included in rent.' },
    { k: 'internet', sec: 'Utilities', label: 'Internet and mobile plans', max: 500, from: ['utilities', 1], note: 'Projected from your "Utilities" spending.' },
    { k: 'supplies', sec: 'Household', label: 'Household supplies and furnishings', max: 800, from: ['household', 1], note: 'Projected from your "Household" spending.' },
    { k: 'groceries', sec: 'Food', label: 'Groceries', max: 3000, from: ['food', 0.8], note: 'Projected from "Food": assumed 80% groceries — adjust the split to match your receipts.' },
    { k: 'dining', sec: 'Food', label: 'Eating out, coffee and takeaway', max: 1500, from: ['food', 0.2], note: 'Projected from "Food": assumed 20% eating out.' },
    { k: 'childcare', sec: 'Children', label: { CA: 'Childcare, preschool and school fees', AU: 'Childcare, kinder and school costs' }, max: 3000, note: 'Depends on the children\'s ages in the plan year — set it for that year, not today.' },
    { k: 'kidsOther', sec: 'Children', label: 'Children: clothes, gear and activities', max: 1500, from: ['kids', 1], note: 'Projected from your "Children" spending (which may include today\'s childcare).' },
    { k: 'healthIns', sec: 'Health', label: { CA: 'Health and dental insurance', AU: 'Private health insurance' }, max: 1000, note: 'Estimate — depends on employer cover (Canada) or the policy chosen (Australia).' },
    { k: 'medical', sec: 'Health', label: 'Medical, pharmacy and fitness', max: 800, from: ['health', 1], note: 'Projected from your "Health & fitness" spending.' },
    { k: 'carPayment', sec: 'Transport', label: 'Car loan or lease', max: 2000, note: 'Zero if the car is owned outright.' },
    { k: 'carIns', sec: 'Transport', label: 'Car insurance', max: 800, from: ['car', 0.65], note: 'Projected from "Car": assumed 65% insurance. Premiums differ a lot between countries — get a quote.' },
    { k: 'carReg', sec: 'Transport', label: { CA: 'Registration, servicing and tyres', AU: 'Rego, servicing and tyres' }, max: 600, from: ['car', 0.35], note: 'Projected from "Car": assumed 35% registration and servicing.' },
    { k: 'fuel', sec: 'Transport', label: 'Fuel or charging', max: 800, from: ['transport', 0.75], note: 'Projected from "Transportation": assumed 75% fuel.' },
    { k: 'transit', sec: 'Transport', label: 'Public transport, parking and tolls', max: 600, from: ['transport', 0.25], note: 'Projected from "Transportation": assumed 25%.' },
    { k: 'travelIntl', sec: 'Travel', label: 'International travel', max: 3000, from: ['international', 1], note: 'Projected from your "International" spending. It varies a lot year to year.' },
    { k: 'travelDom', sec: 'Travel', label: 'Domestic travel and holidays', max: 1500, from: ['travel', 1], note: 'Projected from your "Travel" spending.' },
    { k: 'giving', sec: 'Giving', label: 'Gifts and giving', max: 2000, from: ['giving', 1], note: 'Projected from your "Gifts & giving" spending.' },
    { k: 'clothing', sec: 'Lifestyle', label: 'Clothing (adults)', max: 600, from: ['clothing', 1], note: 'Projected from your "Clothing" spending.' },
    { k: 'personal', sec: 'Lifestyle', label: 'Personal care', max: 500, from: ['personal', 1], note: 'Projected from your "Personal care" spending.' },
    { k: 'social', sec: 'Lifestyle', label: 'Entertainment and subscriptions', max: 1000, from: ['social', 1], note: 'Projected from your "Social & entertainment" spending.' },
    { k: 'education', sec: 'Lifestyle', label: 'Courses and education', max: 800, from: ['education', 1], note: 'Projected from your "Education" spending.' },
    { k: 'other', sec: 'Lifestyle', label: 'Everything else', max: 1500, from: ['other', 1], note: 'Projected from uncategorised spending.' }
  ];
  const LINE = {}; LINES.forEach((l) => (LINE[l.k] = l));
  const lineLabel = (l, country) => (typeof l.label === 'string' ? l.label : l.label[country] || l.label.CA);

  /** Scenario parameters: [key, label, kind, min, max]. kind: money | pct | int | text | choice */
  const PARAMS = [
    ['country', 'Country (CA or AU)', 'choice'], ['region', 'Province / state code', 'choice'], ['tenure', 'rent or buy', 'choice'], ['year', 'Plan year', 'int', 2020, 2100],
    ['takeHomeMo', 'Household take-home pay / month', 'money', 0, 1e6], ['grossAnnual', 'Household gross income / year', 'money', 0, 1e8],
    ['homePrice', 'Home price', 'money', 0, 1e8], ['deposit', 'Deposit (down payment)', 'money', 0, 1e8], ['ratePct', 'Mortgage rate %', 'pct', 0, 25], ['amortYears', 'Loan length, years', 'int', 1, 40],
    ['propTaxPct', 'Property tax / council rates, % of value a year', 'pct', 0, 5], ['maintPct', 'Maintenance, % of value a year', 'pct', 0, 10],
    ['closingOther', 'Legal and other closing costs', 'money', 0, 1e6], ['firstHome', 'First-home buyer (yes / no)', 'choice']
  ];

  // ---- illustrative defaults (round numbers; not anybody's real finances) ------------------------------
  const SAMPLE_BASELINE = { housing: 24000, food: 12000, utilities: 2400, international: 5000, travel: 1500, car: 3600, transport: 1500, kids: 3000, giving: 2000, household: 1500, clothing: 900, personal: 500, health: 600, social: 900, education: 300, other: 600 };
  const STRUCT = { // starting estimates for structural lines: [renter, buyer]
    CA: { homeIns: [35, 150], energy: [150, 320], water: [0, 110], healthIns: [80, 80], childcare: [150, 150], carPayment: [0, 0], strata: [0, 0] },
    AU: { homeIns: [40, 170], energy: [200, 220], water: [60, 90], healthIns: [350, 350], childcare: [150, 150], carPayment: [0, 0], strata: [0, 0] }
  };
  const TEMPLATES = [
    { id: 'ca-rent', name: 'Calgary — rent', country: 'CA', region: 'AB', tenure: 'rent', rent: 2400, takeHomeMo: 9000, grossAnnual: 150000, homePrice: 650000, deposit: 130000, ratePct: 4.5, amortYears: 25, propTaxPct: 0.65, maintPct: 1 },
    { id: 'ca-buy', name: 'Calgary — buy with mortgage', country: 'CA', region: 'AB', tenure: 'buy', rent: 2400, takeHomeMo: 9000, grossAnnual: 150000, homePrice: 650000, deposit: 130000, ratePct: 4.5, amortYears: 25, propTaxPct: 0.65, maintPct: 1 },
    { id: 'au-rent', name: 'Melbourne — rent', country: 'AU', region: 'VIC', tenure: 'rent', rent: 2800, takeHomeMo: 10000, grossAnnual: 165000, homePrice: 850000, deposit: 170000, ratePct: 5.9, amortYears: 30, propTaxPct: 0.33, maintPct: 1 },
    { id: 'au-buy', name: 'Melbourne — buy with mortgage', country: 'AU', region: 'VIC', tenure: 'buy', rent: 2800, takeHomeMo: 10000, grossAnnual: 165000, homePrice: 850000, deposit: 170000, ratePct: 5.9, amortYears: 30, propTaxPct: 0.33, maintPct: 1 }
  ];
  const DEFAULT_SETTINGS = { planYear: 2030, fxCadToAud: 1.07, fxDate: '2026-12-23', fxSource: 'Bank of Canada daily rate', inflCA: 2.2, inflAU: 2.5, targetSavingsPct: 20, basis: 'average', showCur: 'CAD' };

  // ---- spending history --------------------------------------------------------------------------------
  function splitCsvLine(line) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
    }
    out.push(cur); return out.map((x) => x.trim());
  }
  const money = (v) => { if (typeof v === 'number') return isFinite(v) ? v : 0; const s = String(v === null || v === undefined ? '' : v).replace(/[^0-9.\-]/g, ''); const n = parseFloat(s); return isFinite(n) ? n : 0; };

  /**
   * Parse a spending-history CSV with columns Year, Category, [Jan..Dec], Total.
   * Returns { years: [{ year, cats: {canon: annual}, rows: [{category, canon, total}], total }], errors: [] }.
   */
  function parseHistoryCsv(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
    const errors = [];
    if (lines.length < 2) return { years: [], errors: ['The file is empty.'] };
    const head = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
    const iy = head.indexOf('year'), ic = head.indexOf('category'), it = head.indexOf('total');
    if (iy < 0 || ic < 0) return { years: [], errors: ['Expected the columns "Year" and "Category" (plus monthly columns and/or "Total").'] };
    const monthIdx = head.map((h, i) => (/^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/.test(h) ? i : -1)).filter((i) => i >= 0);
    const byYear = {};
    lines.slice(1, 2001).forEach((ln, n) => {
      const c = splitCsvLine(ln), year = Math.round(money(c[iy])), cat = String(c[ic] || '').slice(0, 60);
      if (!(year >= 1990 && year <= 2100) || !cat) { errors.push('Row ' + (n + 2) + ' skipped (no year or category).'); return; }
      if (/^(grand )?total$/i.test(cat)) return;
      const months = monthIdx.reduce((s, i) => s + money(c[i]), 0);
      const total = Math.max(0, it >= 0 && String(c[it] || '').trim() !== '' ? money(c[it]) : months);
      const y = (byYear[year] = byYear[year] || { year, cats: {}, rows: [], total: 0 }), canon = canonOf(cat);
      y.cats[canon] = (y.cats[canon] || 0) + total; y.rows.push({ category: cat, canon, total }); y.total += total;
    });
    const years = Object.keys(byYear).map(Number).sort((a, b) => a - b).map((y) => byYear[y]);
    if (!years.length) errors.push('No usable rows were found.');
    return { years, errors: errors.slice(0, 10) };
  }

  /** Baseline annual spending per category. basis: 'latest' (most recent year) | 'average' (all imported years). */
  function baselineOf(plan) {
    const h = plan && plan.history, basis = plan && plan.settings && plan.settings.basis === 'latest' ? 'latest' : 'average';
    if (!h || !h.years || !h.years.length) return { cats: Object.assign({}, SAMPLE_BASELINE), year: 2026, basis, sample: true, count: 0 };
    const last = h.years[h.years.length - 1], cats = {};
    if (basis === 'latest') Object.assign(cats, last.cats);
    else h.years.forEach((y) => Object.keys(y.cats).forEach((k) => (cats[k] = (cats[k] || 0) + y.cats[k] / h.years.length)));
    return { cats, year: last.year, basis, sample: false, count: h.years.length, currency: h.currency === 'AU' ? 'AU' : 'CA' };
  }

  /** Factor that takes a baseline amount (base currency, base year) to the scenario's currency and plan year. */
  function projectionFactor(sc, base, settings) {
    const yrs = Math.max(0, num(sc.year, settings.planYear) - num(base.year, 2026));
    const infl = num(sc.country === 'AU' ? settings.inflAU : settings.inflCA) / 100;
    const from = base.currency === 'AU' ? 'AU' : 'CA', fx = pos(settings.fxCadToAud) || 1;
    const conv = from === sc.country ? 1 : sc.country === 'AU' ? fx : 1 / fx;
    return Math.pow(1 + infl, yrs) * conv;
  }

  /** Monthly amounts for the history-driven lines of a scenario. Returns { key: amount }. */
  function derive(sc, plan) {
    const base = baselineOf(plan), f = projectionFactor(sc, base, plan.settings), out = {};
    LINES.forEach((l) => { if (l.from) out[l.k] = Math.round(pos(base.cats[l.from[0]]) * l.from[1] / 12 * f); });
    return out;
  }

  // ---- plan ----------------------------------------------------------------------------------------------
  function scenarioFromTemplate(t, plan) {
    const sc = { id: t.id, name: t.name, country: t.country, region: t.region, tenure: t.tenure, year: num(plan.settings.planYear, 2030), takeHomeMo: t.takeHomeMo, grossAnnual: t.grossAnnual,
      homePrice: t.homePrice, deposit: t.deposit, ratePct: t.ratePct, amortYears: t.amortYears, propTaxPct: t.propTaxPct, maintPct: t.maintPct, closingOther: 2500, firstHome: true, items: {} };
    const st = STRUCT[t.country], i = t.tenure === 'buy' ? 1 : 0;
    LINES.forEach((l) => (sc.items[l.k] = st[l.k] ? st[l.k][i] : 0));
    sc.items.rent = t.rent;
    Object.assign(sc.items, derive(sc, plan));
    return sc;
  }
  function defaultPlan() {
    const plan = { version: 1, settings: Object.assign({}, DEFAULT_SETTINGS), history: null, scenarios: [], selected: 'ca-rent', notes: {}, sample: true, updatedAt: '' };
    plan.scenarios = TEMPLATES.map((t) => scenarioFromTemplate(t, plan));
    return plan;
  }
  const str = (v, n) => String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
  const rng = (v, lo, hi, fb) => { const n = money(v); return clamp(isFinite(n) ? n : fb, lo, hi); };

  function sanitizeScenario(raw, i) {
    raw = raw && typeof raw === 'object' ? raw : {};
    const country = raw.country === 'AU' || /^au/i.test(String(raw.country)) ? 'AU' : 'CA';
    const regions = R.regionList(country).map((r) => r.code), region = regions.indexOf(String(raw.region).toUpperCase()) >= 0 ? String(raw.region).toUpperCase() : country === 'AU' ? 'VIC' : 'AB';
    const yes = (v) => v === true || /^(true|yes|y|1)$/i.test(String(v));
    const sc = { id: str(raw.id || 's' + (i + 1), 24).replace(/[^A-Za-z0-9_-]/g, '') || 's' + (i + 1), name: str(raw.name || 'Scenario ' + (i + 1), 60) || 'Scenario ' + (i + 1), country, region,
      tenure: /buy|own|mortgage/i.test(String(raw.tenure)) ? 'buy' : 'rent', year: Math.round(rng(raw.year, 2020, 2100, 2030)), takeHomeMo: rng(raw.takeHomeMo, 0, 1e6, 0), grossAnnual: rng(raw.grossAnnual, 0, 1e8, 0),
      homePrice: rng(raw.homePrice, 0, 1e8, 0), deposit: rng(raw.deposit, 0, 1e8, 0), ratePct: rng(raw.ratePct, 0, 25, 0), amortYears: Math.round(rng(raw.amortYears, 1, 40, 25)),
      propTaxPct: rng(raw.propTaxPct, 0, 5, 0), maintPct: rng(raw.maintPct, 0, 10, 0), closingOther: rng(raw.closingOther, 0, 1e6, 0), firstHome: raw.firstHome === undefined ? true : yes(raw.firstHome), items: {} };
    const items = raw.items && typeof raw.items === 'object' ? raw.items : {};
    LINES.forEach((l) => (sc.items[l.k] = rng(items[l.k], 0, 1e6, 0)));
    return sc;
  }
  function sanitizePlan(raw) {
    const d = defaultPlan();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;
    const s = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    const plan = { version: 1, settings: {
      planYear: Math.round(rng(s.planYear, 2020, 2100, 2030)), fxCadToAud: rng(s.fxCadToAud, 0.2, 5, DEFAULT_SETTINGS.fxCadToAud) || DEFAULT_SETTINGS.fxCadToAud, fxDate: str(s.fxDate, 24), fxSource: str(s.fxSource, 60),
      inflCA: rng(s.inflCA, -5, 20, 2.2), inflAU: rng(s.inflAU, -5, 20, 2.5), targetSavingsPct: rng(s.targetSavingsPct, 0, 90, 20), basis: s.basis === 'latest' ? 'latest' : 'average', showCur: ['CAD', 'AUD', 'local'].indexOf(s.showCur) >= 0 ? s.showCur : 'CAD' },
      history: null, scenarios: [], selected: '', notes: {}, sample: !!raw.sample, updatedAt: str(raw.updatedAt, 30) };
    const h = raw.history;
    if (h && Array.isArray(h.years)) {
      const years = h.years.filter((y) => y && y.year >= 1990 && y.year <= 2100 && y.cats && typeof y.cats === 'object').slice(-12).map((y) => {
        const cats = {}; CANON.forEach((c) => { const v = rng(y.cats[c[0]], 0, 1e8, 0); if (v > 0) cats[c[0]] = v; });
        const rows = (Array.isArray(y.rows) ? y.rows : []).slice(0, 60).map((r) => ({ category: str(r && r.category, 60), canon: canonOf(r && r.category), total: rng(r && r.total, 0, 1e8, 0) }));
        return { year: Math.round(y.year), cats, rows, total: Object.keys(cats).reduce((t, k) => t + cats[k], 0) };
      });
      if (years.length) plan.history = { years, currency: h.currency === 'AU' ? 'AU' : 'CA', file: str(h.file, 80), importedAt: str(h.importedAt, 30) };
    }
    const list = Array.isArray(raw.scenarios) ? raw.scenarios.slice(0, 8) : [];
    const seen = {};
    list.forEach((x, i) => { const sc = sanitizeScenario(x, i); while (seen[sc.id]) sc.id += 'x'; seen[sc.id] = 1; plan.scenarios.push(sc); });
    if (!plan.scenarios.length) plan.scenarios = d.scenarios;
    plan.selected = plan.scenarios.some((x) => x.id === raw.selected) ? raw.selected : plan.scenarios[0].id;
    if (raw.notes && typeof raw.notes === 'object') LINES.forEach((l) => { if (typeof raw.notes[l.k] === 'string' && raw.notes[l.k].trim()) plan.notes[l.k] = str(raw.notes[l.k], 300); });
    return plan;
  }
  const noteOf = (plan, k) => (plan.notes && plan.notes[k]) || (LINE[k] ? LINE[k].note : '');

  // ---- calculation ---------------------------------------------------------------------------------------
  /** Everything about one scenario: mortgage, itemised monthly costs, totals and what is left over. */
  function compute(sc) {
    const buy = sc.tenure === 'buy', c = sc.country;
    const price = buy ? pos(sc.homePrice) : 0, dep = buy ? Math.min(pos(sc.deposit), price) : 0;
    const comp = R.compounding(c, 'fixed');
    let pu = null, loan = 0, payment = 0, interestY1 = 0, principalY1 = 0;
    if (buy && price > 0) {
      pu = M.purchase({ price, downPct: div(dep, price) * 100, country: c, region: sc.region, amortYears: sc.amortYears, fthb: sc.firstHome, legal: sc.closingOther });
      loan = pu.loan; payment = M.payment(loan, sc.ratePct, sc.amortYears, 12, comp);
      const r = M.periodicRate(sc.ratePct, 12, comp); let bal = loan;
      for (let i = 0; i < 12 && bal > 0.005; i++) { const int = bal * r, pr = Math.min(bal, payment - int); interestY1 += int; principalY1 += pr; bal -= pr; }
    }
    const propTaxMo = price * pos(sc.propTaxPct) / 100 / 12, maintMo = price * pos(sc.maintPct) / 100 / 12;
    const lines = [];
    const add = (k, sec, label, monthly, computed, note) => lines.push({ k, sec, label, monthly, annual: monthly * 12, computed: !!computed, note: note || '' });
    if (buy) {
      add('calc.mortgageInterest', 'Housing', 'Mortgage — interest (year 1 average)', interestY1 / 12, true, 'The cost of borrowing. Falls each year as the loan is repaid.');
      add('calc.mortgagePrincipal', 'Housing', 'Mortgage — principal repaid (year 1 average)', principalY1 / 12, true, 'Cash out of your pocket, but it becomes home equity rather than being spent.');
      add('calc.propTax', 'Housing', c === 'AU' ? 'Council rates' : 'Property tax', propTaxMo, true, pos(sc.propTaxPct) + '% of the home value a year — check the actual bill for the suburb.');
      add('calc.maint', 'Housing', 'Maintenance and repairs reserve', maintMo, true, pos(sc.maintPct) + '% of the home value a year, a common planning allowance.');
    }
    LINES.forEach((l) => { if (!l.only || l.only === sc.tenure) add(l.k, l.sec, lineLabel(l, c), pos(sc.items[l.k]), false, l.note); });
    const order = (l) => SECTIONS.indexOf(l.sec);
    lines.sort((a, b) => order(a) - order(b));
    const sections = SECTIONS.map((name) => ({ name, monthly: lines.filter((l) => l.sec === name).reduce((s, l) => s + l.monthly, 0) }));
    const totalMo = sections.reduce((s, x) => s + x.monthly, 0), mortgageMo = (interestY1 + principalY1) / 12;
    const housingMo = sections[0].monthly, take = pos(sc.takeHomeMo), surplusMo = take - totalMo;
    const stressRate = R.stressRate(sc.ratePct, c), stressPayment = M.payment(loan, stressRate, sc.amortYears, 12, comp);
    let lender = null;
    if (buy && loan > 0 && pos(sc.grossAnnual) > 0) lender = M.affordability({ loan, ratePct: sc.ratePct, amortYears: sc.amortYears, country: c, rateType: 'fixed', grossAnnualIncome: sc.grossAnnual, otherDebtMo: pos(sc.items.carPayment), propTaxMo, heatMo: pos(sc.items.energy), strataMo: pos(sc.items.strata) });
    return { buy, country: c, price, deposit: dep, purchase: pu, loan, payment, mortgageMo, interestY1, principalY1, propTaxMo, maintMo, lines, sections, totalMo, totalYr: totalMo * 12,
      totalExMortgageMo: totalMo - mortgageMo, spentMo: totalMo - principalY1 / 12, housingMo, takeHomeMo: take, surplusMo, surplusYr: surplusMo * 12, savingsRatePct: div(surplusMo, take) * 100, housingPct: div(housingMo, take) * 100,
      stressRate, stressPayment, stressSurplusMo: surplusMo - (stressPayment - payment), lender, eligible: pu ? pu.eligible : true, reason: pu ? pu.reason : '', cashToBuy: pu ? pu.upfront : 0, closing: pu ? pu.closing : 0 };
  }

  const verdictOf = (r, targetPct) => (!r.eligible ? 'notallowed' : r.takeHomeMo <= 0 ? 'noincome' : r.surplusMo < 0 ? 'short' : r.savingsRatePct < pos(targetPct) ? 'tight' : 'comfortable');

  /** The same scenario bought at a range of prices with the same deposit. */
  function ladder(sc, prices, targetPct) {
    return prices.map((p) => {
      const r = compute(Object.assign({}, sc, { tenure: 'buy', homePrice: p }));
      return { price: p, loan: r.loan, ltvPct: div(r.loan, p) * 100, payment: r.payment, housingMo: r.housingMo, totalYr: r.totalYr, surplusMo: r.surplusMo, savingsRatePct: r.savingsRatePct, housingPct: r.housingPct,
        cashToBuy: r.cashToBuy, closing: r.closing, insurance: r.purchase ? r.purchase.insurance.premium : 0, eligible: r.eligible, reason: r.reason, lenderPass: r.lender ? r.lender.pass : null, stressSurplusMo: r.stressSurplusMo, verdict: verdictOf(r, targetPct) };
    });
  }

  /** Highest price (same deposit) that still leaves the given savings rate. null when no price does or there is no income. */
  function maxPrice(sc, savingsPct) {
    if (pos(sc.takeHomeMo) <= 0) return null;
    const at = (p) => compute(Object.assign({}, sc, { tenure: 'buy', homePrice: p })).savingsRatePct;
    let lo = Math.max(1, pos(sc.deposit)), hi = pos(sc.deposit) + 2e7;
    if (at(lo) < savingsPct) return null;
    if (at(hi) >= savingsPct) return hi;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (at(mid) >= savingsPct) lo = mid; else hi = mid; }
    return Math.floor(lo / 1000) * 1000;
  }

  /** Convert an amount in a scenario's currency for display. cur: 'local' | 'CAD' | 'AUD'. */
  function convert(amount, country, cur, fxCadToAud) {
    const fx = pos(fxCadToAud) || 1;
    if (cur === 'CAD' && country === 'AU') return amount / fx;
    if (cur === 'AUD' && country === 'CA') return amount * fx;
    return amount;
  }

  // ---- Google Sheet layout: one row per figure, one column per scenario --------------------------------
  const SET_ROWS = [['planYear', 'Plan year'], ['fxCadToAud', 'Exchange rate: 1 CAD in AUD'], ['inflCA', 'Inflation Canada % a year'], ['inflAU', 'Inflation Australia % a year'], ['targetSavingsPct', 'Savings-rate target %']];
  const CALC_ROWS = [['mortgagePayment', 'Mortgage payment / month', (r) => r.payment], ['propTax', 'Property tax / council rates / month', (r) => r.propTaxMo], ['maint', 'Maintenance reserve / month', (r) => r.maintMo],
    ['totalMonthly', 'TOTAL expenses / month', (r) => r.totalMo], ['totalYearly', 'TOTAL expenses / year', (r) => r.totalYr], ['leftOverMonthly', 'Left over / month', (r) => r.surplusMo], ['cashToBuy', 'Cash needed to buy', (r) => r.cashToBuy]];
  function toSheetRows(plan) {
    const sc = plan.scenarios, n = sc.length, blank = () => sc.map(() => '');
    const rows = [['Key', 'Section', 'Item'].concat(sc.map((x) => x.name)).concat(['Notes'])];
    rows.push(['#', 'How to use', 'Edit the numbers in the scenario columns (monthly amounts in that scenario\'s currency), then press Pull in WealthLens. Add a scenario by adding a column before Notes. Do not change the Key column. Rows starting with calc. are recalculated by the app and ignored on pull.'].concat(blank()).concat(['']));
    SET_ROWS.forEach((s) => rows.push(['set.' + s[0], 'Settings', s[1]].concat(sc.map((x, i) => (i === 0 ? plan.settings[s[0]] : ''))).concat(['Applies to every scenario (first column only).'])));
    PARAMS.forEach((p) => rows.push(['p.' + p[0], 'Scenario', p[1]].concat(sc.map((x) => (p[0] === 'firstHome' ? (x.firstHome ? 'yes' : 'no') : x[p[0]]))).concat([''])));
    LINES.forEach((l) => rows.push(['i.' + l.k, l.sec, lineLabel(l, 'CA') + (typeof l.label === 'string' ? '' : ' / ' + l.label.AU) + (l.only ? ' (' + (l.only === 'buy' ? 'buyers' : 'renters') + ' only)' : '')].concat(sc.map((x) => Math.round(pos(x.items[l.k]) * 100) / 100)).concat([noteOf(plan, l.k)])));
    const res = sc.map(compute);
    CALC_ROWS.forEach((c) => rows.push(['calc.' + c[0], 'Calculated', c[1]].concat(res.map((r) => Math.round(c[2](r)))).concat(['Calculated by WealthLens on push.'])));
    return rows.map((r) => r.slice(0, n + 4));
  }
  /** Read the sheet layout back. Returns { ok, error, scenarios, settings, notes, warnings }. */
  function fromSheetRows(rows, plan) {
    if (!Array.isArray(rows) || rows.length < 3 || !Array.isArray(rows[0])) return { ok: false, error: 'The sheet tab is empty or not in the expected layout.' };
    const head = rows[0].map((h) => String(h === null || h === undefined ? '' : h).trim());
    if (head[0].toLowerCase() !== 'key') return { ok: false, error: 'The first column must be "Key". Push from the app once to recreate the layout.' };
    let last = head.length; const ni = head.map((h) => h.toLowerCase()).lastIndexOf('notes'); if (ni >= 3) last = ni;
    const cols = []; for (let c = 3; c < last && cols.length < 8; c++) if (head[c]) cols.push(c);
    if (!cols.length) return { ok: false, error: 'No scenario columns were found (they sit between "Item" and "Notes").' };
    const raws = cols.map((c, i) => { const prev = plan.scenarios[i]; return Object.assign({}, prev ? JSON.parse(JSON.stringify(prev)) : { items: {} }, { name: head[c], id: prev ? prev.id : 'sheet' + (i + 1) }); });
    const settings = Object.assign({}, plan.settings), notes = {}, warnings = []; let known = 0;
    rows.slice(1).forEach((r) => {
      if (!Array.isArray(r)) return; const key = String(r[0] === null || r[0] === undefined ? '' : r[0]).trim();
      if (!key || key === '#' || key.indexOf('calc.') === 0) return;
      const kind = key.slice(0, key.indexOf('.')), name = key.slice(key.indexOf('.') + 1);
      if (kind === 'set' && SET_ROWS.some((s) => s[0] === name)) { if (String(r[cols[0]]).trim() !== '') settings[name] = money(r[cols[0]]); known++; }
      else if (kind === 'p' && PARAMS.some((p) => p[0] === name)) { cols.forEach((c, i) => { const v = r[c]; if (v !== '' && v !== null && v !== undefined) raws[i][name] = v; }); known++; }
      else if (kind === 'i' && LINE[name]) { cols.forEach((c, i) => { const v = r[c]; if (v !== '' && v !== null && v !== undefined) raws[i].items[name] = money(v); }); if (ni >= 3 && typeof r[ni] === 'string' && r[ni].trim()) notes[name] = r[ni]; known++; }
      else warnings.push('Unknown row "' + str(key, 30) + '" ignored.');
    });
    if (known < 5) return { ok: false, error: 'The Key column does not contain WealthLens keys. Push from the app once to recreate the layout.' };
    const out = sanitizePlan({ settings, scenarios: raws, notes, selected: plan.selected });
    return { ok: true, scenarios: out.scenarios, settings: out.settings, notes: out.notes, warnings: warnings.slice(0, 8) };
  }
  /** History as a flat table for the sheet (view only). */
  function historyRows(plan) {
    const rows = [['Year', 'Category', 'Total', 'Planner category']];
    if (plan.history) plan.history.years.forEach((y) => { y.rows.forEach((r) => rows.push([y.year, r.category, Math.round(r.total), r.canon])); rows.push([y.year, 'TOTAL', Math.round(y.total), '']); });
    return rows;
  }

  // ---- bridge to the main WealthLens inputs (My Budget) ------------------------------------------------
  /**
   * The changes that load a scenario into the main inputs. Every budget line maps one-to-one; the car loan becomes
   * "other debt payments". Income is included only when the scenario has both gross and take-home pay, because the
   * main model needs gross income (lender tests) and derives take-home from the average tax rate.
   */
  function toBudgetPatch(sc) {
    const m = WL.model, it = sc.items || {}, buy = sc.tenure === 'buy', r2 = (v) => Math.round(pos(v) * 100) / 100;
    const patch = { country: sc.country, region: sc.region, budgetHousing: buy ? 'buy' : 'rent', otherMonthlyDebt: r2(it.carPayment), bxLump: 0, budgetExtras: '[]' };
    m.BUDGET_ITEMS.forEach((b) => (patch[b.key] = r2(it[b.line])));
    if (pos(sc.grossAnnual) > 0 && pos(sc.takeHomeMo) > 0) Object.assign(patch, { annualIncome: r2(sc.grossAnnual), otherAnnualIncome: 0, avgTaxRatePct: Math.round(clamp(100 - pos(sc.takeHomeMo) * 12 / pos(sc.grossAnnual) * 100, 0, 70) * 100) / 100 });
    if (buy) Object.assign(patch, { homePrice: r2(sc.homePrice), downPaymentAmt: r2(Math.min(pos(sc.deposit), pos(sc.homePrice))), depositLock: 'amount', mortgageRate: pos(sc.ratePct), renewalRatePct: pos(sc.ratePct), amortYears: pos(sc.amortYears),
      annualPropTax: Math.round(pos(sc.homePrice) * pos(sc.propTaxPct) / 100), annualInsurance: Math.round(pos(it.homeIns) * 12), maintPct: pos(sc.maintPct), monthlyStrata: r2(it.strata),
      utilElectricity: r2(it.energy), utilGas: 0, utilWater: r2(it.water), utilWaste: 0, utilSewer: 0, utilInternet: 0, isFthb: sc.firstHome ? 'true' : 'false',
      costLandscaping: 0, costSolarMaint: 0, costOther: 0, extraMonthlyPay: 0, annualLumpSum: 0, offsetBalance: 0, payFreq: '12', rateType: 'fixed' });
    else Object.assign(patch, { monthlyRent: r2(it.rent), renterInsuranceAnnual: Math.round(pos(it.homeIns) * 12), renterUtilitiesMo: r2(pos(it.energy) + pos(it.water)) });
    return patch;
  }
  /** True when the scenario carries take-home pay the main inputs cannot represent (no gross income given). */
  const incomeSkipped = (sc) => pos(sc.takeHomeMo) > 0 && !(pos(sc.grossAnnual) > 0);

  /** The current main inputs as a planner scenario (the reverse of toBudgetPatch; custom and un-itemised lines land in "Everything else"). */
  function fromBudget(s, name, year, id) {
    const m = WL.model, b = m.budget(s), buy = b.mode !== 'rent', own = b.mode === 'own';
    const price = buy ? (own ? pos(s.currentHomeValue) : pos(s.homePrice)) : pos(s.homePrice);
    const items = {}; LINES.forEach((l) => (items[l.k] = 0));
    m.BUDGET_ITEMS.forEach((x) => (items[x.line] = pos(s[x.key])));
    const extras = m.parseExtras(s.budgetExtras).reduce((t, e) => t + e.amt, 0);
    items.other += pos(s.bxLump) + extras;
    items.carPayment = pos(s.otherMonthlyDebt);
    if (buy) { items.homeIns = pos(s.annualInsurance) / 12; items.strata = pos(s.monthlyStrata); items.energy = pos(s.utilElectricity) + pos(s.utilGas); items.water = pos(s.utilWater) + pos(s.utilWaste) + pos(s.utilSewer); items.internet += pos(s.utilInternet); items.other += pos(s.costLandscaping) + pos(s.costSolarMaint) + pos(s.costOther); }
    else { items.rent = pos(s.monthlyRent); items.homeIns = pos(s.renterInsuranceAnnual) / 12; items.energy = pos(s.renterUtilitiesMo); }
    Object.keys(items).forEach((k) => (items[k] = Math.round(items[k] * 100) / 100));
    return sanitizeScenario({ id: id || 'b' + Date.now().toString(36), name: name || 'My budget', country: s.country, region: s.region, tenure: buy ? 'buy' : 'rent', year: year || 2030, takeHomeMo: Math.round(b.takeHomeMonthly), grossAnnual: b.grossAnnual,
      homePrice: price, deposit: own ? Math.max(0, price - pos(s.currentMortgageBalance)) : pos(s.downPaymentAmt), ratePct: own ? pos(s.currentMortgageRate) : pos(s.mortgageRate), amortYears: Math.max(1, own ? pos(s.currentMortgageYearsLeft) : pos(s.amortYears)),
      propTaxPct: div(pos(s.annualPropTax), price) * 100, maintPct: pos(s.maintPct), closingOther: pos(s.legalFee) + pos(s.inspectionFee), firstHome: s.isFthb === 'true', items }, 0);
  }

  WL.expenses = { toBudgetPatch, incomeSkipped, fromBudget, SECTIONS, CANON, LINES, PARAMS, TEMPLATES, DEFAULT_SETTINGS, lineLabel, canonOf, parseHistoryCsv, baselineOf, projectionFactor, derive, scenarioFromTemplate, defaultPlan, sanitizeScenario, sanitizePlan, noteOf,
    compute, verdictOf, ladder, maxPrice, convert, toSheetRows, fromSheetRows, historyRows, money };
})(typeof globalThis !== 'undefined' ? globalThis : this);
