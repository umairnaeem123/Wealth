/* WealthLens engine — application state schema, presets, migration and the builders that turn
 * the flat state into inputs for each calculation module (pure, no DOM). */
(function (root) {
  'use strict';
  const WL = (root.WL = root.WL || {});
  const { num, div, pos, bool, clamp } = WL.core;
  const R = WL.rules, M = WL.mortgage, I = WL.invest, P = WL.parity, W = WL.wealth, PR = WL.property, S = WL.strategy;

  const SCHEMA_VERSION = 3;
  const YN = [['true', 'Yes'], ['false', 'No']];

  // ---- field registry ------------------------------------------------------------------------
  // n(key, default, label, unit, min, max, step, tip, extra)  — unit: '$' | '%' | 'yr' | 'age' | 'kWh' | 'kW' | '$/kWh' | ''
  const FIELDS = {};
  const n = (k, d, label, unit, min, max, step, tip, ex) => { FIELDS[k] = Object.assign({ key: k, type: 'number', d, label, unit, min, max, step, tip: tip || '' }, ex || {}); };
  const sel = (k, d, label, opts, tip, ex) => { FIELDS[k] = Object.assign({ key: k, type: 'select', d, label, opts, tip: tip || '' }, ex || {}); };
  const NZ = { nz: true }; // structural field: "Reset all to 0" leaves it at its default
  /** Itemised living costs. Every bx* line is a monthly amount; together with bxLump and the custom lines they ARE monthlyLiving. */
  const BUDGET_SECTIONS = [
    { key: 'Housing', name: 'Housing', color: 's1' }, { key: 'Utilities', name: 'Utilities', color: 's2' }, { key: 'Household', name: 'Household', color: 's2' },
    { key: 'Food', name: 'Food', color: 's3' }, { key: 'Children', name: 'Children', color: 's4' }, { key: 'Health', name: 'Health', color: 's4' },
    { key: 'Transport', name: 'Transport', color: 's5' }, { key: 'Travel', name: 'Travel', color: 's6' }, { key: 'Giving', name: 'Gifts and giving', color: 's7' },
    { key: 'Lifestyle', name: 'Lifestyle', color: 's7' }, { key: 'Debt', name: 'Loans and debt', color: 's8' }
  ];
  const BUDGET_ITEMS = [];
  const bx = (k, d, sec, label, tip, line) => { n(k, d, label + ' / mo', '$', 0, 1e7, 10, tip || '', { bx: sec, short: label, line }); BUDGET_ITEMS.push({ key: k, sec, label, line }); };

  sel('country', 'CA', 'Country', [['CA', 'Canada (CAD)'], ['AU', 'Australia (AUD)']]);
  sel('region', 'AB', 'Province / state', []);
  // Profile
  n('currAge', 35, 'Current age', 'age', 0, 110, 1, 'Used for the wealth projection and mortgage-free age.');
  n('retireAge', 65, 'Target retirement age', 'age', 0, 110, 1, 'Age at which employment income stops and withdrawals begin.');
  n('annualIncome', 145000, 'Gross household income / yr', '$', 0, null, 5000, 'Before-tax employment income. Drives lender ratios and savings.');
  n('otherAnnualIncome', 5000, 'Other income / yr', '$', 0, null, 1000, 'Bonuses, side income — before tax.');
  n('avgTaxRatePct', 26, 'Average tax rate', '%', 0, 70, 0.5, 'Total income tax ÷ gross income. Take it from your last tax return or pay slip; it converts gross income to take-home pay.');
  n('marginalTaxRate', 36, 'Marginal tax rate', '%', 0, 70, 0.5, 'Tax on your next dollar of income (federal + provincial / state). Used for capital gains and rental income.');
  n('incomeGrowthPct', 2.5, 'Income growth / yr', '%', -10, 20, 0.25, 'Expected annual pay growth.');
  n('monthlyLiving', 2500, 'Living costs / mo (excl. housing)', '$', 0, null, 100, 'Groceries, transport, childcare, leisure — everything except housing and debt payments.');
  bx('bxInternet', 120, 'Utilities', 'Internet and mobile plans', 'Paid whether you rent or own.', 'internet');
  bx('bxSupplies', 100, 'Household', 'Household supplies and furnishings', '', 'supplies');
  bx('bxGroceries', 850, 'Food', 'Groceries', '', 'groceries');
  bx('bxDining', 200, 'Food', 'Eating out, coffee and takeaway', '', 'dining');
  bx('bxChildcare', 250, 'Children', 'Childcare and school fees', 'Depends on the children\'s ages — set it for the year you are planning.', 'childcare');
  bx('bxKidsOther', 100, 'Children', 'Children: clothes, gear and activities', '', 'kidsOther');
  bx('bxHealthIns', 80, 'Health', 'Health insurance', 'Health and dental cover (Canada) or private health insurance (Australia).', 'healthIns');
  bx('bxMedical', 50, 'Health', 'Medical, pharmacy and fitness', '', 'medical');
  bx('bxCarIns', 150, 'Transport', 'Car insurance', '', 'carIns');
  bx('bxCarReg', 50, 'Transport', 'Registration, servicing and tyres', '', 'carReg');
  bx('bxFuel', 150, 'Transport', 'Fuel or charging', '', 'fuel');
  bx('bxTransit', 40, 'Transport', 'Public transport, parking and tolls', '', 'transit');
  bx('bxTravelIntl', 100, 'Travel', 'International travel', 'Monthly average: a 6,000 trip once a year is 500 a month.', 'travelIntl');
  bx('bxTravelDom', 60, 'Travel', 'Domestic travel and holidays', '', 'travelDom');
  bx('bxGiving', 50, 'Giving', 'Gifts and giving', 'Presents, charity, support for family.', 'giving');
  bx('bxClothing', 60, 'Lifestyle', 'Clothing', '', 'clothing');
  bx('bxPersonal', 40, 'Lifestyle', 'Personal care', '', 'personal');
  bx('bxSocial', 50, 'Lifestyle', 'Entertainment and subscriptions', '', 'social');
  bx('bxEducation', 0, 'Lifestyle', 'Courses and education', '', 'education');
  bx('bxOther', 0, 'Lifestyle', 'Everything else', '', 'other');
  n('bxLump', 0, 'Living costs not itemised / mo', '$', 0, null, 50, 'A single figure for living costs you have not split into lines. Move it into the lines above when you can — the total is what every calculator uses.');
  FIELDS.budgetExtras = { key: 'budgetExtras', type: 'json', d: '[]', label: 'Custom budget lines', tip: '' };
  sel('budgetHousing', 'rent', 'Housing in the budget', [['rent', 'Rent'], ['buy', 'Buy the planned home'], ['own', 'Own my current home']], 'Which housing costs the budget counts. Renting uses your rent; buying uses the planned purchase; owning uses your current home and mortgage.');
  n('targetSavingsPct', 20, 'Savings target (% of take-home)', '%', 0, 90, 1, 'The share of take-home pay you want left over after all spending. 20% is a common rule of thumb, not a requirement.', NZ);
  n('otherMonthlyDebt', 350, 'Other debt payments / mo', '$', 0, null, 50, 'Car loans, student loans, minimum card payments. Counted in lender ratios.');
  n('liquidCash', 150000, 'Cash & savings', '$', 0, null, 5000, 'Cash available today. This is the Day-1 capital for the rent-vs-buy comparison.');
  n('taxableStocks', 60000, 'Taxable investments', '$', 0, null, 5000, 'Non-registered shares, ETFs and funds.');
  n('registeredAccounts', 110000, 'Registered / retirement accounts', '$', 0, null, 5000, 'TFSA, RRSP, FHSA (Canada) or superannuation (Australia).');
  n('otherAssets', 0, 'Other assets', '$', 0, null, 5000, 'Vehicles, business interests and other assets you count in net worth.');
  n('otherDebts', 0, 'Other debts (balance)', '$', 0, null, 1000, 'Outstanding balance of loans other than a mortgage.');
  sel('ownsHome', 'false', 'Do you own a home today?', YN, 'If yes, your current home and mortgage are included in net worth. The purchase plan below is always treated as hypothetical.');
  n('currentHomeValue', 0, 'Current home value', '$', 0, null, 10000);
  n('currentMortgageBalance', 0, 'Current mortgage balance', '$', 0, null, 5000);
  n('currentMortgageRate', 0, 'Current mortgage rate', '%', 0, 25, 0.05);
  n('currentMortgageYearsLeft', 0, 'Years left on mortgage', 'yr', 0, 40, 1);
  sel('isFthb', 'true', 'First-home buyer?', YN, 'Applies first-home rebates, exemptions and (Canada) 30-year insured amortisation.');
  sel('newBuild', 'false', 'Newly built home?', YN, 'Some concessions and grants apply only to new homes.');
  sel('municipalLtt', 'false', 'Add municipal land transfer tax?', YN, 'Toronto charges a second, municipal land transfer tax.');
  sel('auDepositScheme', 'false', 'Use the 5% Deposit Scheme?', YN, 'Australian Government guarantee: eligible first-home buyers with a 5%+ deposit pay no LMI. Price caps and eligibility rules apply.');
  n('shelteredPct', 0, 'Tax-sheltered share of investments', '%', 0, 100, 5, 'Share of new investing that sits in tax-free or tax-deferred accounts (TFSA / FHSA / RRSP / super). 100% = no tax on dividends or gains. Contribution limits are not checked.');
  n('divTaxPct', 23, 'Effective tax on dividends', '%', 0, 70, 0.5, 'Estimate. Depends on the dividend type: Canadian eligible dividends earn a tax credit, foreign dividends are taxed at your marginal rate, Australian franked dividends carry franking credits.');
  n('cgInclusionPct', 50, 'Capital gains inclusion', '%', 0, 100, 5, 'Share of a capital gain that is taxed at your marginal rate. 50% in Canada; 50% in Australia for assets held over 12 months.');
  // Purchase plan
  n('homePrice', 650000, 'Home price', '$', 0, null, 10000, '', { slider: [100000, 2500000] });
  n('downPaymentPct', 20, 'Deposit — mortgage strategy', '%', 0, 100, 1, 'Deposit as a share of the price for the "buy with mortgage" strategy.', { slider: [0, 100] });
  n('downPaymentAmt', 130000, 'Deposit — amount', '$', 0, null, 5000, 'The deposit in dollars. Type here and the percentage follows; the amount then stays fixed when you change the price.');
  sel('depositLock', 'pct', 'Deposit entered as', [['pct', 'Percentage of the price'], ['amount', 'Dollar amount']], 'Which of the two deposit inputs you typed last. The other one is calculated.');
  n('cashStrategyDownPct', 100, 'Deposit — cash strategy', '%', 0, 100, 5, '100% is an all-cash purchase. Lower it to compare a high-deposit purchase instead.', { slider: [0, 100] });
  n('mortgageRate', 4.5, 'Mortgage rate', '%', 0, 25, 0.05, 'Nominal annual rate. Canadian fixed rates compound semi-annually; variable and Australian rates monthly.', { slider: [0, 12] });
  sel('rateType', 'fixed', 'Rate type', [['fixed', 'Fixed'], ['variable', 'Variable']]);
  n('amortYears', 25, 'Amortisation / loan term', 'yr', 0, 40, 1, 'Years to repay the loan in full.', { slider: [5, 35] });
  n('termYears', 5, 'Rate term', 'yr', 0, 30, 1, 'Years the rate is locked before renewal (Canada) or the fixed period ends (Australia). 0 = the rate never changes.');
  n('renewalRatePct', 4.5, 'Rate after the term', '%', 0, 25, 0.05, 'Assumed rate for every renewal after the first term.');
  sel('payFreq', '12', 'Payment frequency', [['12', 'Monthly'], ['24', 'Semi-monthly'], ['26', 'Bi-weekly'], ['26a', 'Accelerated bi-weekly'], ['52', 'Weekly'], ['52a', 'Accelerated weekly']]);
  n('offsetBalance', 0, 'Offset account balance', '$', 0, null, 5000, 'Australia: cash in a 100% offset account reduces the balance interest is charged on, while staying accessible.');
  sel('offsetMode', 'term', 'Offset savings are used to', [['term', 'Finish sooner (standard)'], ['payment', 'Lower the repayment']], 'Standard principal-and-interest loans keep the repayment fixed, so offset savings shorten the loan. "Lower the repayment" shows the repayment that would still finish on the original date; a lender has to agree to recalculate it.');
  n('extraMonthlyPay', 0, 'Extra payment / mo', '$', 0, null, 50, 'Canada: check your prepayment privilege (often 10–20% of the original balance a year).');
  n('annualLumpSum', 0, 'Lump-sum prepayment / yr', '$', 0, null, 1000);
  // Ownership costs
  n('annualPropTax', 4200, 'Property tax / council rates / yr', '$', 0, null, 100);
  n('propTaxGrowthPct', 3, 'Property tax growth / yr', '%', -5, 20, 0.25);
  n('annualInsurance', 1800, 'Home insurance / yr', '$', 0, null, 100);
  n('insuranceGrowthPct', 4, 'Insurance growth / yr', '%', -5, 20, 0.25);
  n('maintPct', 1, 'Maintenance (% of value / yr)', '%', 0, 10, 0.1, 'Applied to the current home value every year, so it rises as the home appreciates.');
  n('utilElectricity', 130, 'Electricity / mo', '$', 0, null, 10);
  n('utilGas', 110, 'Natural gas / heating / mo', '$', 0, null, 10);
  n('utilWater', 60, 'Water / mo', '$', 0, null, 5);
  n('utilWaste', 20, 'Waste collection / mo', '$', 0, null, 5);
  n('utilSewer', 0, 'Sewerage / mo', '$', 0, null, 5);
  n('utilInternet', 0, 'Internet / mo', '$', 0, null, 5, 'Leave at 0 if you would pay the same when renting.');
  n('monthlyStrata', 0, 'Condo / strata fees / mo', '$', 0, null, 25);
  n('costLandscaping', 0, 'Landscaping & snow / mo', '$', 0, null, 10);
  n('costSolarMaint', 0, 'Solar maintenance / mo', '$', 0, null, 5);
  n('costOther', 0, 'Other ownership costs / mo', '$', 0, null, 10);
  n('legalFee', 1800, 'Legal / conveyancing', '$', 0, null, 100);
  n('inspectionFee', 700, 'Building inspection', '$', 0, null, 50);
  n('valuationFee', 0, 'Valuation / appraisal', '$', 0, null, 50);
  n('registrationFee', 0, 'Registration & title fees', '$', 0, null, 50, 'Extra fees not already included in the transfer tax line.');
  n('movingCost', 0, 'Moving expenses', '$', 0, null, 100);
  n('initialRepairs', 0, 'Initial repairs & furnishing', '$', 0, null, 500);
  n('sellingCostPct', 4.5, 'Selling commission & marketing', '%', 0, 15, 0.25, 'Share of the sale price paid to agents when you eventually sell.');
  n('sellLegalFee', 1500, 'Legal fees on sale', '$', 0, null, 100);
  n('dischargeFee', 300, 'Mortgage discharge fee', '$', 0, null, 50);
  n('repairAmount', 0, 'One-off major repair (today\'s $)', '$', 0, null, 1000, 'Roof, furnace, special assessment. Charged once in the chosen year, inflated.');
  n('repairYear', 10, 'Year of the major repair', 'yr', 1, 60, 1, '', NZ);
  // Renting
  n('monthlyRent', 2400, 'Comparable rent / mo', '$', 0, null, 50, 'Rent for a home equivalent to the one you would buy.', { slider: [0, 8000] });
  n('rentGrowthPct', 3, 'Rent growth / yr', '%', -5, 20, 0.25);
  n('renterInsuranceAnnual', 300, 'Renter\'s insurance / yr', '$', 0, null, 25);
  n('renterUtilitiesMo', 150, 'Utilities paid as a renter / mo', '$', 0, null, 10, 'Utilities a tenant pays directly. Keeps the comparison fair: owners pay theirs in the ownership costs.');
  // Markets
  n('homeApprecPct', 3.5, 'Home appreciation / yr', '%', -10, 20, 0.25, '', { slider: [-3, 10] });
  n('stockReturnPct', 7.5, 'Investment total return / yr', '%', -20, 30, 0.25, 'Price growth plus dividends, before fees and tax.', { slider: [0, 14] });
  n('divYieldPct', 1.8, 'Dividend yield / yr', '%', 0, 15, 0.1, 'The part of the total return paid out as dividends (taxed each year unless sheltered).');
  n('inflationPct', 2.2, 'Inflation / yr', '%', -2, 20, 0.1);
  n('investFeePct', 0.2, 'Fund fees (MER) / yr', '%', 0, 5, 0.05);
  // Parity
  n('rvbHorizon', 20, 'Horizon', 'yr', 1, 60, 1, '', NZ);
  sel('parityMode', '3way', 'Comparison', [['3way', 'Three-way: mortgage vs cash vs rent'], ['2way', 'Two-way: cash purchase vs rent']]);
  sel('budgetMode', 'auto', 'Monthly budget', [['auto', 'Automatic — match the costliest strategy'], ['fixed', 'Fixed — my own monthly budget']], 'Automatic: every month all strategies spend what the most expensive one costs; the others invest the difference. Fixed: you set the budget; a strategy costing more draws on its portfolio.');
  n('monthlyBudget', 5000, 'Housing + investing budget / mo', '$', 0, null, 100, 'Total monthly amount every strategy spends on housing and investing combined.');
  n('budgetGrowthPct', 2.2, 'Budget growth / yr', '%', -5, 20, 0.25);
  n('extraMonthlyInvest', 0, 'Extra investing / mo', '$', 0, null, 100, 'Added to every strategy on top of the automatic budget.');
  sel('showReal', 'false', 'Values', [['false', 'Nominal (future dollars)'], ['true', 'Real (today\'s dollars)']]);
  // Reverse affordability
  n('revTargetBudget', 3800, 'Monthly budget', '$', 0, null, 100, '', { slider: [0, 10000] });
  sel('revBudgetCovers', 'total', 'Budget covers', [['total', 'All housing costs (mortgage + tax + insurance + upkeep + utilities)'], ['pi', 'Mortgage payment only']]);
  n('revDownCash', 130000, 'Cash for deposit + closing costs', '$', 0, null, 5000);
  // Investment engine
  n('invInitial', 50000, 'Initial lump sum', '$', 0, null, 5000);
  n('invMonthly', 1000, 'Monthly contribution', '$', 0, null, 50, '', { slider: [0, 6000] });
  n('invContribGrowthPct', 2, 'Contribution growth / yr', '%', -10, 25, 0.25);
  n('invYears', 25, 'Years invested', 'yr', 1, 60, 1, '', NZ);
  sel('invDrip', 'true', 'Dividends', [['true', 'Reinvested (DRIP)'], ['false', 'Paid out as cash']]);
  // Investment property
  n('ipPrice', 450000, 'Purchase price', '$', 0, null, 10000);
  n('ipDownPct', 20, 'Deposit', '%', 0, 100, 1);
  n('ipRate', 5.2, 'Mortgage rate', '%', 0, 25, 0.05);
  n('ipAmortYears', 25, 'Loan term', 'yr', 0, 40, 1);
  sel('ipInterestOnly', 'false', 'Repayment type', [['false', 'Principal & interest'], ['true', 'Interest only']]);
  n('ipRentMo', 2400, 'Rent / mo', '$', 0, null, 50);
  n('ipVacancyPct', 5, 'Vacancy', '%', 0, 100, 0.5);
  n('ipMgmtPct', 8, 'Property management (% of rent)', '%', 0, 50, 0.5);
  n('ipPropTax', 3000, 'Property tax / council rates / yr', '$', 0, null, 100);
  n('ipInsurance', 1400, 'Landlord insurance / yr', '$', 0, null, 50);
  n('ipMaintPct', 1, 'Maintenance (% of value / yr)', '%', 0, 10, 0.1);
  n('ipStrataMo', 0, 'Strata / condo fees / mo', '$', 0, null, 25);
  n('ipUtilitiesMo', 0, 'Utilities paid by owner / mo', '$', 0, null, 10);
  n('ipLandTax', 0, 'Land tax / yr', '$', 0, null, 100, 'Australia: state land tax on investment land above the threshold. Enter your assessed amount.');
  n('ipOtherAnnual', 0, 'Other costs / yr', '$', 0, null, 100);
  n('ipLegal', 2000, 'Legal & acquisition fees', '$', 0, null, 100);
  n('ipApprecPct', 3, 'Capital growth / yr', '%', -10, 20, 0.25);
  n('ipRentGrowthPct', 3, 'Rent growth / yr', '%', -10, 20, 0.25);
  n('ipExpenseGrowthPct', 2.5, 'Expense growth / yr', '%', -5, 20, 0.25);
  n('ipDepreciation', 0, 'Depreciation claimed / yr', '$', 0, null, 500, 'Australia: capital works / plant deductions. Canada: CCA (optional; recaptured on sale).');
  n('ipHoldYears', 10, 'Holding period', 'yr', 1, 50, 1, '', NZ);
  n('ipSellPct', 4.5, 'Selling costs', '%', 0, 15, 0.25);
  sel('ipLossOffset', 'true', 'Rental losses reduce other income tax?', YN, 'Yes = negative gearing (Australia) / deductible rental loss (Canada). No = losses are carried forward against future rental profit.');
  // Equity release
  n('seniorAge', 68, 'Age of youngest owner', 'age', 0, 110, 1);
  n('seniorHomeVal', 750000, 'Home value', '$', 0, null, 10000);
  n('seniorCurrMort', 50000, 'Existing mortgage', '$', 0, null, 5000);
  n('seniorRate', 6.8, 'Reverse mortgage rate', '%', 0, 25, 0.05);
  n('seniorYears', 15, 'Years to project', 'yr', 1, 45, 1, '', NZ);
  n('seniorLump', 50000, 'Lump sum needed today', '$', 0, null, 5000);
  n('seniorMonthly', 1000, 'Monthly cash needed', '$', 0, null, 100);
  n('seniorHelocRate', 6.5, 'HELOC / line of credit rate', '%', 0, 25, 0.05);
  n('seniorDownsizePct', 60, 'Downsized home price (% of current)', '%', 0, 100, 5);
  n('seniorRentMo', 2200, 'Rent if you sell / mo', '$', 0, null, 50);
  // Mortgage optimisation
  sel('optSource', 'plan', 'Mortgage to analyse', [['plan', 'The planned purchase'], ['current', 'My current mortgage'], ['custom', 'Custom']]);
  n('optBalance', 0, 'Balance', '$', 0, null, 5000);
  n('optRate', 0, 'Current rate', '%', 0, 25, 0.05);
  n('optYearsLeft', 0, 'Years remaining', 'yr', 0, 40, 1);
  n('optExtraMo', 500, 'Extra money available / mo', '$', 0, null, 50, '', { slider: [0, 4000] });
  n('optLumpSum', 0, 'Lump sum available today', '$', 0, null, 1000);
  n('optHorizon', 0, 'Comparison horizon (0 = until paid off)', 'yr', 0, 60, 1);
  n('refiNewRate', 3.9, 'New rate', '%', 0, 25, 0.05);
  n('refiCosts', 4000, 'Penalty + fees to switch', '$', 0, null, 250, 'Canada: breaking a fixed term usually costs the greater of 3 months\' interest or the interest-rate differential. Australia: discharge and establishment fees; break costs on fixed loans.');
  n('refiHorizon', 5, 'Years to compare', 'yr', 1, 30, 1, '', NZ);
  n('varRatePct', 4.2, 'Variable rate today', '%', 0, 25, 0.05);
  n('varChangePct', 0.25, 'Variable rate change / yr', '%', -3, 3, 0.05, 'Your view of how the variable rate moves each year over the term.');
  n('altAmortYears', 30, 'Alternative amortisation', 'yr', 1, 40, 1, '', NZ);
  // Wealth & retirement
  sel('savingsMode', 'auto', 'Annual savings', [['auto', 'Calculated: take-home pay − spending − housing'], ['manual', 'I will enter my savings']]);
  n('annualSavings', 24000, 'Savings / yr', '$', 0, null, 1000);
  n('savingsGrowthPct', 2.5, 'Savings growth / yr', '%', -10, 25, 0.25);
  n('swrPct', 4, 'Safe withdrawal rate', '%', 0, 15, 0.25, 'Share of the portfolio withdrawn each year in retirement. 4% is a common rule of thumb, not a guarantee.');
  n('retireSpendingMo', 0, 'Retirement spending / mo (today\'s $)', '$', 0, null, 100, 'Excluding housing. 0 = same as living costs today.');
  n('pensionAnnual', 0, 'Pension / government benefits / yr (today\'s $)', '$', 0, null, 1000, 'CPP + OAS, Age Pension or a workplace pension. After tax.');
  n('pensionAge', 65, 'Pension starts at age', 'age', 0, 110, 1);
  n('downsizeAge', 0, 'Downsize at age (0 = never)', 'age', 0, 110, 1);
  n('downsizeReleasePct', 35, 'Equity released by downsizing', '%', 0, 100, 5);
  sel('wealthHousing', 'current', 'Housing path', [['current', 'My current situation'], ['buy', 'Buy the planned home with a mortgage'], ['cash', 'Buy the planned home with the cash strategy'], ['rent', 'Rent and invest']]);
  sel('wealthScenario', 'moderate', 'Scenario', [['conservative', 'Conservative'], ['moderate', 'Moderate (my assumptions)'], ['optimistic', 'Optimistic']]);
  // Solar
  n('solarKw', 6, 'Solar system size', 'kW', 0, 100, 0.5);
  n('solarCost', 15000, 'Solar installation cost', '$', 0, null, 500);
  n('solarRebate', 0, 'Rebates & incentives', '$', 0, null, 250);
  n('batteryKwh', 10, 'Battery size', 'kWh', 0, 200, 1);
  n('batteryCost', 12000, 'Battery installation cost', '$', 0, null, 500);
  n('batteryLifeYears', 12, 'Battery life', 'yr', 0, 40, 1);
  n('elecUseKwh', 7200, 'Electricity use / yr', 'kWh', 0, null, 100);
  n('elecRate', 0.18, 'Electricity price', '$/kWh', 0, 5, 0.01);
  n('elecRateGrowthPct', 3, 'Electricity price growth / yr', '%', -5, 20, 0.25);
  n('solarYield', 1250, 'Annual yield per kW', 'kWh', 0, 3000, 10, 'kWh generated per installed kW per year. Depends on location, tilt and shading.');
  n('selfUsePct', 35, 'Solar used directly at home', '%', 0, 100, 1, 'Share of generation consumed as it is produced; the rest is exported.');
  n('feedInTariff', 0.08, 'Export / feed-in rate', '$/kWh', 0, 5, 0.01);
  n('solarMaint', 100, 'Solar maintenance / yr', '$', 0, null, 25);
  n('solarLifeYears', 25, 'System life', 'yr', 1, 40, 1, '', NZ);
  // Stress tests & backtest
  n('shockYear', 3, 'Year the shock hits', 'yr', 1, 60, 1, '', NZ);
  n('jobLossMonths', 6, 'Months without income', '', 0, 12, 1);
  n('incomeCutPct', 20, 'Income reduction', '%', 0, 100, 5);
  n('repairShock', 30000, 'Unexpected repair', '$', 0, null, 1000);
  n('btStartYear', 2005, 'Start year', '', 1995, 2024, 1, '', NZ);
  n('btYears', 15, 'Holding period', 'yr', 1, 30, 1, '', NZ);
  sel('btIndex', 'sp500', 'Equity benchmark', [['sp500', 'S&P 500'], ['tsx', 'S&P/TSX Composite'], ['asx200', 'S&P/ASX 200']]);

  const DEFAULTS = {};
  Object.keys(FIELDS).forEach((k) => (DEFAULTS[k] = FIELDS[k].d));

  // ---- sample presets (illustrative households — not personal data) ---------------------------
  const PRESETS = {
    calgary: { name: 'Calgary, AB — sample', state: {} },
    toronto: { name: 'Toronto, ON — sample', state: {
      region: 'ON', municipalLtt: 'true', currAge: 34, annualIncome: 185000, otherAnnualIncome: 10000, avgTaxRatePct: 30, marginalTaxRate: 43, monthlyLiving: 3200, otherMonthlyDebt: 400,
      bxInternet: 130, bxSupplies: 120, bxGroceries: 1050, bxDining: 300, bxChildcare: 400, bxKidsOther: 120, bxHealthIns: 80, bxMedical: 60, bxCarIns: 220, bxCarReg: 60, bxFuel: 170, bxTransit: 90, bxTravelIntl: 150, bxTravelDom: 70, bxGiving: 50, bxClothing: 60, bxPersonal: 40, bxSocial: 30,
      liquidCash: 220000, taxableStocks: 80000, registeredAccounts: 140000, homePrice: 1000000, annualPropTax: 6800, annualInsurance: 2200, legalFee: 2200, inspectionFee: 800, sellingCostPct: 5,
      monthlyRent: 3400, rentGrowthPct: 3.2, homeApprecPct: 4, revTargetBudget: 5200, revDownCash: 200000, seniorHomeVal: 1100000, seniorCurrMort: 0, ipPrice: 650000, ipRentMo: 3000, annualSavings: 30000, monthlyBudget: 7000, divTaxPct: 27 } },
    melbourne: { name: 'Melbourne, VIC — sample', state: {
      country: 'AU', region: 'VIC', annualIncome: 165000, avgTaxRatePct: 27, marginalTaxRate: 39, monthlyLiving: 2800, otherMonthlyDebt: 300,
      bxInternet: 130, bxSupplies: 100, bxGroceries: 950, bxDining: 220, bxChildcare: 250, bxKidsOther: 100, bxHealthIns: 300, bxMedical: 50, bxCarIns: 110, bxCarReg: 90, bxFuel: 180, bxTransit: 60, bxTravelIntl: 100, bxTravelDom: 60, bxGiving: 40, bxClothing: 40, bxPersonal: 20, bxSocial: 0, liquidCash: 190000, taxableStocks: 50000, registeredAccounts: 160000,
      homePrice: 850000, mortgageRate: 5.9, renewalRatePct: 5.9, rateType: 'variable', termYears: 0, amortYears: 30, offsetBalance: 0, annualPropTax: 2800, annualInsurance: 1900,
      utilElectricity: 140, utilGas: 80, utilWater: 90, utilWaste: 0, legalFee: 2000, inspectionFee: 600, sellingCostPct: 2.5, sellLegalFee: 1500, dischargeFee: 400,
      monthlyRent: 2800, rentGrowthPct: 3.5, homeApprecPct: 4.5, stockReturnPct: 8, divYieldPct: 3.5, inflationPct: 2.5, budgetGrowthPct: 2.5, divTaxPct: 20,
      revTargetBudget: 4800, revDownCash: 170000, seniorHomeVal: 950000, seniorCurrMort: 0, seniorRate: 8.5, seniorHelocRate: 7.5, seniorRentMo: 2600,
      ipPrice: 600000, ipRate: 6.2, ipAmortYears: 30, ipRentMo: 2500, ipVacancyPct: 3, ipMgmtPct: 7, ipPropTax: 2200, ipInsurance: 1500, ipSellPct: 2.5, ipApprecPct: 4, ipDepreciation: 6000,
      refiNewRate: 5.4, refiCosts: 1500, varRatePct: 5.9, annualSavings: 26000, monthlyBudget: 6000,
      solarKw: 6.6, solarCost: 6500, batteryCost: 11000, elecUseKwh: 5500, elecRate: 0.30, feedInTariff: 0.04, solarYield: 1330, btIndex: 'asx200' } }
  };
  const presetState = (key) => sanitize(Object.assign({}, DEFAULTS, (PRESETS[key] || PRESETS.calgary).state));

  /** Every numeric field at zero (structural fields keep their default); country and region preserved. */
  function zeroState(current) {
    const z = {};
    Object.keys(FIELDS).forEach((k) => { const f = FIELDS[k]; z[k] = f.type === 'number' && !f.nz ? 0 : f.d; });
    if (current) z.budgetExtras = JSON.stringify(parseExtras(current.budgetExtras).map((e) => ({ sec: e.sec, label: e.label, amt: 0 })));   // keep the user's line names, zero the amounts
    if (current) ['country', 'region', 'rateType', 'payFreq', 'parityMode', 'budgetMode', 'ownsHome', 'isFthb', 'newBuild', 'budgetHousing', 'offsetMode', 'depositLock'].forEach((k) => { if (current[k] !== undefined) z[k] = current[k]; });
    return sanitize(z);
  }

  /** Coerce any object into a valid state: unknown keys dropped, numbers finite and clamped, selects valid. */
  function sanitize(input) {
    const src = input && typeof input === 'object' ? input : {};
    const out = {};
    // Data saved before the budget was itemised has one living-costs figure and no lines: keep that figure, invent no lines.
    const legacy = src.bxLump === undefined && src.monthlyLiving !== undefined;
    Object.keys(FIELDS).forEach((k) => {
      const f = FIELDS[k]; let v = src[k];
      if (f.type === 'json') { out[k] = JSON.stringify(parseExtras(v)); return; }
      if (f.type === 'number') {
        if (legacy && f.bx && v === undefined) v = 0;
        v = num(v, v === undefined || v === null || v === '' ? f.d : 0);
        if (f.min !== null && f.min !== undefined) v = Math.max(f.min, v);
        if (f.max !== null && f.max !== undefined) v = Math.min(f.max, v);
      } else {
        if (v === true) v = 'true'; if (v === false) v = 'false';
        v = v === undefined || v === null ? f.d : String(v);
        if (k !== 'region' && f.opts.length && !f.opts.some((o) => o[0] === v)) v = f.d;
      }
      out[k] = v;
    });
    if (!R.get()[out.country]) out.country = 'CA';
    const regs = R.regionList(out.country);
    if (!regs.some((r) => r.code === out.region)) out.region = regs[0].code;

    // Living costs: the lines, the un-itemised figure and the custom lines always add up to monthlyLiving.
    const extras = parseExtras(out.budgetExtras).reduce((t, e) => t + e.amt, 0);
    let items = BUDGET_ITEMS.reduce((t, b) => t + out[b.key], 0);
    if (src.monthlyLiving !== undefined && Math.abs(out.monthlyLiving - (out.bxLump + items + extras)) > 0.005) {
      // monthlyLiving was set directly (old data, a sheet edit, a preset): it wins, and the un-itemised figure absorbs the difference.
      const rest = out.monthlyLiving - items - extras;
      if (rest >= 0) out.bxLump = rest;
      else { BUDGET_ITEMS.forEach((b) => (out[b.key] = 0)); items = 0; out.bxLump = Math.max(0, out.monthlyLiving - extras); }
    }
    out.monthlyLiving = out.bxLump + items + extras;

    // Deposit: one of amount / percentage is typed, the other follows.
    if (out.depositLock === 'amount') out.downPaymentPct = out.homePrice > 0 ? clamp(out.downPaymentAmt / out.homePrice * 100, 0, 100) : (out.downPaymentAmt > 0 ? 100 : 0);
    else out.downPaymentAmt = Math.round(out.homePrice * out.downPaymentPct) / 100;
    if (out.budgetHousing === 'own' && !bool(out.ownsHome)) out.budgetHousing = 'rent';
    return out;
  }

  /** Custom budget lines: a JSON list of { sec, label, amt } — anything else is dropped. */
  function parseExtras(v) {
    let list = v;
    if (typeof v === 'string') { try { list = JSON.parse(v); } catch (e) { list = []; } }
    if (!Array.isArray(list)) return [];
    const secs = BUDGET_SECTIONS.map((x) => x.key);
    return list.filter((e) => e && typeof e === 'object').slice(0, 40).map((e) => ({
      sec: secs.indexOf(String(e.sec)) >= 0 ? String(e.sec) : 'Lifestyle',
      label: String(e.label === undefined || e.label === null ? '' : e.label).replace(/[\u0000-\u001f<>]/g, ' ').slice(0, 40),
      amt: clamp(num(e.amt, 0), 0, 1e7)
    }));
  }

  /** Inputs that are calculated from other inputs in this state — left out of change lists so one edit is not reported twice. */
  const derivedKeys = (s) => ['monthlyLiving', s && s.depositLock === 'amount' ? 'downPaymentPct' : 'downPaymentAmt'];

  /**
   * Apply a change to a state and return the valid result. Use this (not Object.assign + sanitize) for user edits:
   * it knows that editing a budget line changes the living-costs total, and that typing a deposit amount or
   * percentage decides which of the two is the fixed one.
   */
  function merge(state, patch) {
    const p = patch && typeof patch === 'object' ? patch : {}, keys = Object.keys(p), has = (k) => keys.indexOf(k) >= 0;
    const next = Object.assign({}, state, p);
    if (!has('monthlyLiving') && keys.some((k) => k === 'bxLump' || k === 'budgetExtras' || (FIELDS[k] && FIELDS[k].bx))) delete next.monthlyLiving;
    if (!has('depositLock')) { if (has('downPaymentAmt') && !has('downPaymentPct')) next.depositLock = 'amount'; else if (has('downPaymentPct') && !has('downPaymentAmt')) next.depositLock = 'pct'; }
    return sanitize(next);
  }

  /** Convert a v2 (single flat state) object to the current schema. Returns { state, notes[] }. */
  function migrateV2(old) {
    const o = Object.assign({}, old || {}), notes = [];
    if (o.useTFSA !== undefined) { o.shelteredPct = bool(o.useTFSA) ? 100 : 0; }
    if (o.monthlyUtilities !== undefined && o.utilElectricity === undefined) {
      o.utilElectricity = num(o.monthlyUtilities); o.utilGas = 0; o.utilWater = 0; o.utilWaste = 0;
      notes.push('Your single "utilities" figure was moved to Electricity; split it across the utility lines if you wish.');
    }
    if (o.marginalTaxRate !== undefined && o.avgTaxRatePct === undefined) { o.avgTaxRatePct = Math.round(num(o.marginalTaxRate) * 0.72 * 10) / 10; notes.push('Average tax rate was estimated from your marginal rate — please check it.'); }
    if (o.marginalTaxRate !== undefined && o.divTaxPct === undefined) o.divTaxPct = Math.round(num(o.marginalTaxRate) * (o.country === 'AU' ? 0.7 : 0.65) * 10) / 10;
    if (o.mortgageRate !== undefined && o.renewalRatePct === undefined) o.renewalRatePct = num(o.mortgageRate);
    if (o.inflationPct !== undefined && o.budgetGrowthPct === undefined) o.budgetGrowthPct = num(o.inflationPct);
    if (o.rentalIncomeMo !== undefined) { o.ipRentMo = o.rentalIncomeMo; o.ipVacancyPct = o.vacancyPct; o.ipMgmtPct = o.propMgmtPct; o.ipPrice = o.homePrice; o.ipDownPct = o.downPaymentPct; o.ipRate = o.mortgageRate; o.ipAmortYears = o.amortYears; o.ipPropTax = o.annualPropTax; o.ipInsurance = o.annualInsurance; o.ipMaintPct = o.maintPct; }
    if (o.payFreq !== undefined) o.payFreq = String(o.payFreq);
    notes.push('New inputs (renter utilities and insurance, rate term and renewal, fund fees, selling legal fees) start at sample defaults — review them.');
    return { state: sanitize(o), notes };
  }

  // ---- builders: state -> module inputs --------------------------------------------------------
  const buyer = (s) => ({ fthb: bool(s.isFthb), newBuild: bool(s.newBuild), municipal: bool(s.municipalLtt), depositScheme: bool(s.auDepositScheme) });
  const utilities = (s) => pos(s.utilElectricity) + pos(s.utilGas) + pos(s.utilWater) + pos(s.utilWaste) + pos(s.utilSewer) + pos(s.utilInternet);
  const upkeepOther = (s) => pos(s.costLandscaping) + pos(s.costSolarMaint) + pos(s.costOther);
  const otherClosing = (s) => pos(s.valuationFee) + pos(s.registrationFee) + pos(s.movingCost) + pos(s.initialRepairs);
  const taxCfg = (s) => ({ marginalPct: s.marginalTaxRate, divTaxPct: s.divTaxPct, cgInclusionPct: s.cgInclusionPct, shelteredPct: s.shelteredPct });
  const stockCfg = (s) => ({ returnPct: s.stockReturnPct, divYieldPct: s.divYieldPct, feePct: s.investFeePct });
  const costsCfg = (s) => ({
    propTaxAnnual: s.annualPropTax, propTaxGrowthPct: s.propTaxGrowthPct, insuranceAnnual: s.annualInsurance, insuranceGrowthPct: s.insuranceGrowthPct,
    maintPct: s.maintPct, utilitiesMo: utilities(s) + upkeepOther(s), strataMo: s.monthlyStrata, legal: s.legalFee, inspection: s.inspectionFee, otherClosing: otherClosing(s),
    sellPct: s.sellingCostPct, sellFixed: pos(s.sellLegalFee) + pos(s.dischargeFee), repairAmount: s.repairAmount, repairYear: s.repairYear
  });
  const carryCfg = (s) => ({ propTaxAnnual: s.annualPropTax, propTaxGrowthPct: s.propTaxGrowthPct, insuranceAnnual: s.annualInsurance, insuranceGrowthPct: s.insuranceGrowthPct, maintPct: s.maintPct, utilitiesMo: utilities(s) + upkeepOther(s), strataMo: s.monthlyStrata });

  function purchasePlan(s, downPct) {
    return M.purchase(Object.assign({ price: s.homePrice, downPct: downPct === undefined ? s.downPaymentPct : downPct, country: s.country, region: s.region, amortYears: s.amortYears, legal: s.legalFee, inspection: s.inspectionFee, otherClosing: otherClosing(s) }, buyer(s)));
  }

  function parityCfg(s, over) {
    const three = s.parityMode !== '2way';
    const strategies = [];
    if (three) strategies.push({ id: 'A', label: 'Buy with mortgage (' + Math.round(num(s.downPaymentPct) * 10) / 10 + '% deposit)', type: 'buy', downPct: s.downPaymentPct });
    strategies.push({ id: 'B', label: num(s.cashStrategyDownPct) >= 100 ? 'Buy with 100% cash' : 'Buy with ' + num(s.cashStrategyDownPct) + '% deposit', type: 'buy', downPct: s.cashStrategyDownPct });
    strategies.push({ id: 'C', label: 'Rent & invest', type: 'rent' });
    return Object.assign({
      country: s.country, region: s.region, price: s.homePrice, horizonYears: s.rvbHorizon, strategies, capital: s.liquidCash,
      budgetMode: s.budgetMode, budgetMonthly: s.monthlyBudget, budgetGrowthPct: s.budgetGrowthPct, extraMonthly: s.extraMonthlyInvest,
      mortgage: { ratePct: s.mortgageRate, rateType: s.rateType, amortYears: s.amortYears, termYears: s.termYears, renewalRatePct: s.renewalRatePct },
      buyer: buyer(s), costs: costsCfg(s),
      rent: { monthly: s.monthlyRent, growthPct: s.rentGrowthPct, insuranceAnnual: s.renterInsuranceAnnual, utilitiesMo: s.renterUtilitiesMo },
      market: { homeGrowthPct: s.homeApprecPct, stockReturnPct: s.stockReturnPct, divYieldPct: s.divYieldPct, inflationPct: s.inflationPct, feePct: s.investFeePct },
      tax: taxCfg(s), drip: true
    }, over || {});
  }
  const parity = (s, over) => P.simulate(parityCfg(s, over));
  const DEPOSIT_OPTIONS = [5, 10, 15, 20, 30, 50, 100];
  function deposits(s) {
    const set = DEPOSIT_OPTIONS.slice(), custom = Math.round(num(s.downPaymentPct) * 10) / 10;
    if (custom > 0 && set.indexOf(custom) < 0) set.push(custom);
    set.sort((a, b) => a - b);
    return P.compareDeposits(parityCfg(s), set, true);
  }

  /** Planned mortgage: purchase structure, schedule, lender ratios and monthly costs. */
  function mortgagePlan(s) {
    const pu = purchasePlan(s);
    const comp = R.compounding(s.country, s.rateType);
    const sched = M.schedule({ principal: pu.loan, ratePct: s.mortgageRate, amortYears: s.amortYears, freq: s.payFreq, comp, extraMonthly: s.extraMonthlyPay, annualLump: s.annualLumpSum, offset: s.offsetBalance, offsetMode: s.offsetMode, termYears: s.termYears, renewalRatePct: s.renewalRatePct });
    const base = M.schedule({ principal: pu.loan, ratePct: s.mortgageRate, amortYears: s.amortYears, freq: '12', comp, termYears: s.termYears, renewalRatePct: s.renewalRatePct });
    const monthlyPI = M.payment(pu.loan, s.mortgageRate, s.amortYears, 12, comp);
    const carrying = pos(s.annualPropTax) / 12 + pos(s.annualInsurance) / 12 + pos(s.homePrice) * pos(s.maintPct) / 100 / 12 + utilities(s) + upkeepOther(s) + pos(s.monthlyStrata);
    const aff = M.affordability({ loan: pu.loan, ratePct: s.mortgageRate, amortYears: s.amortYears, country: s.country, rateType: s.rateType, grossAnnualIncome: pos(s.annualIncome) + pos(s.otherAnnualIncome), otherDebtMo: s.otherMonthlyDebt, propTaxMo: pos(s.annualPropTax) / 12, heatMo: s.utilGas, strataMo: s.monthlyStrata });
    return { purchase: pu, schedule: sched, baseSchedule: base, monthlyPI, carrying, totalMonthly: monthlyPI + carrying, affordability: aff, comp,
      interestSaved: Math.max(0, base.totalInterest - sched.totalInterest), yearsSaved: Math.max(0, base.payoffYears - sched.payoffYears) };
  }

  function reverseAffordability(s) {
    const price = pos(s.homePrice);
    const q = Object.assign({
      budgetMo: s.revTargetBudget, budgetCovers: s.revBudgetCovers, cash: s.revDownCash, country: s.country, region: s.region, ratePct: s.mortgageRate, rateType: s.rateType, amortYears: s.amortYears,
      legal: s.legalFee, inspection: s.inspectionFee, otherClosing: otherClosing(s),
      propTaxPctOfPrice: div(pos(s.annualPropTax), price) * 100, insurancePctOfPrice: div(pos(s.annualInsurance), price) * 100, maintPct: s.maintPct,
      utilitiesMo: utilities(s) + upkeepOther(s), strataMo: s.monthlyStrata,
      grossAnnualIncome: pos(s.annualIncome) + pos(s.otherAnnualIncome), otherDebtMo: s.otherMonthlyDebt, heatMo: s.utilGas
    }, buyer(s));
    return {
      byBudget: M.solveAffordability(q),
      byIncome: M.solveAffordability(Object.assign({}, q, { ignoreBudget: true, useIncomeTest: true })),
      byBoth: M.solveAffordability(Object.assign({}, q, { useIncomeTest: true })),
      ladder: [2500, 3000, 3500, 4000, 5000].map((b) => ({ budget: b, res: M.solveAffordability(Object.assign({}, q, { budgetMo: b })) }))
    };
  }

  const costs = (s) => PR.costBreakdown({
    price: s.homePrice, downPct: s.downPaymentPct, country: s.country, region: s.region, ratePct: s.mortgageRate, rateType: s.rateType, amortYears: s.amortYears, buyer: buyer(s),
    upfront: { legal: s.legalFee, inspection: s.inspectionFee, valuation: s.valuationFee, registration: s.registrationFee, moving: s.movingCost, repairs: s.initialRepairs },
    ongoing: { propTaxAnnual: s.annualPropTax, insuranceAnnual: s.annualInsurance, maintPct: s.maintPct, electricity: s.utilElectricity, gas: s.utilGas, water: s.utilWater, waste: s.utilWaste, sewer: s.utilSewer, internet: s.utilInternet, strata: s.monthlyStrata, landscaping: s.costLandscaping, solarMaint: s.costSolarMaint, other: s.costOther },
    exit: { sellPct: s.sellingCostPct, legal: s.sellLegalFee, discharge: s.dischargeFee, years: s.rvbHorizon, homeGrowthPct: s.homeApprecPct, inflationPct: s.inflationPct }
  });

  const solar = (s) => PR.solar({ useKwh: s.elecUseKwh, rate: s.elecRate, rateGrowthPct: s.elecRateGrowthPct, systemKw: s.solarKw, yieldKwhPerKw: s.solarYield, degradationPct: 0.5, selfUsePct: s.selfUsePct, feedIn: s.feedInTariff, solarCost: s.solarCost, rebate: s.solarRebate, maintAnnual: s.solarMaint, lifeYears: s.solarLifeYears, batteryKwh: s.batteryKwh, batteryCost: s.batteryCost, batteryLifeYears: s.batteryLifeYears, batteryEfficiencyPct: 90, batteryCyclesPerYear: 300, discountPct: s.inflationPct });

  const investment = (s, over) => I.project(Object.assign({ initial: s.invInitial, monthly: s.invMonthly, contribGrowthPct: s.invContribGrowthPct, years: s.invYears, returnPct: s.stockReturnPct, divYieldPct: s.divYieldPct, feePct: s.investFeePct, drip: bool(s.invDrip), inflationPct: s.inflationPct, tax: taxCfg(s) }, over || {}));

  const rental = (s) => PR.rental({
    price: s.ipPrice, downPct: s.ipDownPct, country: s.country, region: s.region, ratePct: s.ipRate, rateType: s.rateType, amortYears: s.ipAmortYears, interestOnly: bool(s.ipInterestOnly),
    rentMo: s.ipRentMo, vacancyPct: s.ipVacancyPct, mgmtPct: s.ipMgmtPct, propTaxAnnual: s.ipPropTax, insuranceAnnual: s.ipInsurance, maintPct: s.ipMaintPct, strataMo: s.ipStrataMo, utilitiesMo: s.ipUtilitiesMo,
    landTaxAnnual: s.ipLandTax, otherAnnual: s.ipOtherAnnual, legal: s.ipLegal, otherClosing: 0, growthPct: s.ipApprecPct, rentGrowthPct: s.ipRentGrowthPct, expenseGrowthPct: s.ipExpenseGrowthPct,
    depreciationAnnual: s.ipDepreciation, holdYears: s.ipHoldYears, sellPct: s.ipSellPct, marginalPct: s.marginalTaxRate, lossesOffsetIncome: bool(s.ipLossOffset), stock: stockCfg(s), tax: taxCfg(s)
  });

  const equityRelease = (s) => S.equityRelease({ age: s.seniorAge, homeValue: s.seniorHomeVal, existingMortgage: s.seniorCurrMort, ratePct: s.seniorRate, years: s.seniorYears, lump: s.seniorLump, monthly: s.seniorMonthly, growthPct: s.homeApprecPct, country: s.country, region: s.region, helocRatePct: s.seniorHelocRate, downsizePct: s.seniorDownsizePct, sellPct: s.sellingCostPct, rentMo: s.seniorRentMo, rentGrowthPct: s.rentGrowthPct, stock: stockCfg(s), tax: taxCfg(s) });

  /** The mortgage the optimisation page works on. */
  function optLoan(s) {
    if (s.optSource === 'current') return { balance: pos(s.currentMortgageBalance), ratePct: num(s.currentMortgageRate), yearsLeft: pos(s.currentMortgageYearsLeft), label: 'Current mortgage' };
    if (s.optSource === 'custom') return { balance: pos(s.optBalance), ratePct: num(s.optRate), yearsLeft: pos(s.optYearsLeft), label: 'Custom mortgage' };
    return { balance: purchasePlan(s).loan, ratePct: num(s.mortgageRate), yearsLeft: pos(s.amortYears), label: 'Planned purchase' };
  }
  function optimisation(s) {
    const L = optLoan(s), base = { balance: L.balance, ratePct: L.ratePct, rateType: s.rateType, country: s.country, yearsLeft: L.yearsLeft, stock: stockCfg(s), tax: taxCfg(s) };
    return {
      loan: L,
      extra: S.payVsInvest(Object.assign({}, base, { extraMo: s.optExtraMo, lump: s.optLumpSum, horizonYears: s.optHorizon })),
      refi: S.refinance({ balance: L.balance, currentRatePct: L.ratePct, newRatePct: s.refiNewRate, yearsLeft: L.yearsLeft, costs: s.refiCosts, horizonYears: s.refiHorizon, rateType: s.rateType, country: s.country }),
      fixVar: S.fixedVsVariable({ balance: L.balance, fixedRatePct: L.ratePct, variableRatePct: s.varRatePct, annualChangePct: s.varChangePct, termYears: num(s.termYears) > 0 ? s.termYears : 5, yearsLeft: L.yearsLeft, country: s.country }),
      amort: S.amortCompare(Object.assign({}, base, { amortA: L.yearsLeft, amortB: s.altAmortYears }))
    };
  }

  // ---- current finances ------------------------------------------------------------------------
  function currentHousing(s) {
    if (bool(s.ownsHome)) {
      const comp = R.compounding(s.country, s.rateType);
      const pi = M.payment(s.currentMortgageBalance, s.currentMortgageRate, s.currentMortgageYearsLeft, 12, comp);
      const carry = pos(s.annualPropTax) / 12 + pos(s.annualInsurance) / 12 + pos(s.currentHomeValue) * pos(s.maintPct) / 100 / 12 + utilities(s) + upkeepOther(s) + pos(s.monthlyStrata);
      return { type: 'own', monthly: pi + carry, mortgage: pi, ongoing: carry, label: 'Mortgage + ownership costs' };
    }
    const extras = pos(s.renterInsuranceAnnual) / 12 + pos(s.renterUtilitiesMo);
    return { type: 'rent', monthly: pos(s.monthlyRent) + extras, mortgage: 0, ongoing: pos(s.monthlyRent) + extras, label: 'Rent + renter costs' };
  }
  function finances(s) {
    const bs = W.balanceSheet({ ownsHome: bool(s.ownsHome), homeValue: s.currentHomeValue, mortgageBalance: s.currentMortgageBalance, cash: s.liquidCash, taxable: s.taxableStocks, registered: s.registeredAccounts, otherAssets: s.otherAssets, otherDebts: s.otherDebts });
    const gross = pos(s.annualIncome) + pos(s.otherAnnualIncome);
    const netMo = gross * (1 - Math.min(100, pos(s.avgTaxRatePct)) / 100) / 12;
    const housing = currentHousing(s);
    const expensesMo = pos(s.monthlyLiving) + pos(s.otherMonthlyDebt) + housing.monthly;
    const surplusMo = s.savingsMode === 'manual' ? pos(s.annualSavings) / 12 : netMo - expensesMo;
    const swr = pos(s.swrPct) / 100;
    const spendYr = ((pos(s.retireSpendingMo) > 0 ? pos(s.retireSpendingMo) : pos(s.monthlyLiving)) + housing.ongoing) * 12;
    const fiNumber = swr > 0 ? Math.max(0, spendYr - pos(s.pensionAnnual)) / swr + bs.mortgage : 0;
    return {
      balance: bs, grossAnnual: gross, netMonthly: netMo, housing, expensesMonthly: expensesMo, surplusMonthly: surplusMo, surplusAnnual: surplusMo * 12,
      savingsRatePct: div(surplusMo, netMo) * 100, emergencyMonths: div(pos(s.liquidCash), expensesMo), fiNumber,
      fiPct: fiNumber > 0 ? clamp(bs.investable / fiNumber * 100, 0, 999) : 0, expectedReturnPct: num(s.stockReturnPct) - pos(s.investFeePct),
      passiveIncome: bs.investable * swr
    };
  }

  // ---- household budget --------------------------------------------------------------------------
  const BUDGET_VERDICTS = { comfortable: 'Comfortable', tight: 'Below savings target', short: 'Spending exceeds income', notallowed: 'Loan not permitted', noincome: 'Enter your income' };
  /**
   * The whole household budget for one housing choice, line by line, from the same inputs every other page uses.
   * mode: 'rent' | 'buy' (the planned purchase) | 'own' (current home). Amounts are monthly, in today's dollars.
   */
  function budget(s, mode) {
    mode = mode || s.budgetHousing || 'rent';
    if (mode === 'own' && !bool(s.ownsHome)) mode = 'rent';
    const au = s.country === 'AU';
    const gross = pos(s.annualIncome) + pos(s.otherAnnualIncome);
    const taxMo = gross * Math.min(100, pos(s.avgTaxRatePct)) / 100 / 12, takeHome = gross / 12 - taxMo;
    const lines = [];
    const add = (sec, key, label, monthly, o) => lines.push(Object.assign({ sec, key, label, monthly: pos(monthly), annual: pos(monthly) * 12 }, o || {}));
    const out = { mode, country: s.country, grossAnnual: gross, taxMonthly: taxMo, takeHomeMonthly: takeHome, purchase: null, loan: 0, payment: 0, interestY1: 0, principalY1: 0, cashToBuy: 0, cashAfterPurchase: null, eligible: true, reason: '', lender: null, payoffYears: 0, homeValue: 0 };

    if (mode === 'rent') {
      add('Housing', 'monthlyRent', 'Rent', s.monthlyRent, { field: 'monthlyRent' });
      add('Housing', 'renterInsuranceAnnual', 'Renter\'s / contents insurance', pos(s.renterInsuranceAnnual) / 12, { field: 'renterInsuranceAnnual', per: 'yr' });
      add('Utilities', 'renterUtilitiesMo', 'Utilities you pay as a renter', s.renterUtilitiesMo, { field: 'renterUtilitiesMo' });
    } else {
      let value, y1 = null;
      if (mode === 'buy') {
        const mp = mortgagePlan(s), sc = mp.schedule;
        value = pos(s.homePrice); y1 = sc.rows[0] || null;
        const extraMo = pos(s.extraMonthlyPay) + pos(s.annualLumpSum) / 12;
        Object.assign(out, { purchase: mp.purchase, loan: mp.purchase.loan, payment: sc.monthlyEquivalent, cashToBuy: mp.purchase.upfront, cashAfterPurchase: pos(s.liquidCash) - mp.purchase.upfront,
          eligible: mp.purchase.eligible, reason: mp.purchase.reason, lender: mp.affordability, payoffYears: sc.payoffYears, paidOff: sc.paidOff, standardPayment: mp.baseSchedule.payment, offsetLowersPayment: sc.offsetMode === 'payment' });
        add('Housing', 'mortgage', 'Mortgage repayment', sc.monthlyEquivalent, { computed: true, note: 'Principal and interest on a ' + Math.round(mp.purchase.loan) + ' loan.' });
        if (extraMo > 0) add('Housing', 'mortgageExtra', 'Extra mortgage repayments', extraMo, { computed: true, note: 'Your voluntary extra and lump-sum repayments. They shorten the loan.' });
      } else {
        const comp = R.compounding(s.country, s.rateType);
        value = pos(s.currentHomeValue);
        const pay = M.payment(s.currentMortgageBalance, s.currentMortgageRate, s.currentMortgageYearsLeft, 12, comp);
        const sc = M.schedule({ principal: s.currentMortgageBalance, ratePct: s.currentMortgageRate, amortYears: s.currentMortgageYearsLeft, freq: '12', comp });
        y1 = sc.rows[0] || null;
        Object.assign(out, { loan: pos(s.currentMortgageBalance), payment: pay, payoffYears: sc.payoffYears });
        add('Housing', 'mortgage', 'Mortgage repayment', pay, { computed: true, note: 'On your current mortgage balance, rate and years left.' });
      }
      if (y1) { out.interestY1 = y1.interest; out.principalY1 = y1.principal; }
      out.homeValue = value;
      add('Housing', 'annualPropTax', au ? 'Council rates' : 'Property tax', pos(s.annualPropTax) / 12, { field: 'annualPropTax', per: 'yr' });
      add('Housing', 'annualInsurance', 'Home insurance', pos(s.annualInsurance) / 12, { field: 'annualInsurance', per: 'yr' });
      add('Housing', 'maint', 'Maintenance and repairs', value * pos(s.maintPct) / 100 / 12, { computed: true, note: pos(s.maintPct) + '% of the home value a year — an allowance, not a bill.' });
      add('Housing', 'monthlyStrata', au ? 'Strata / body corporate' : 'Condo / HOA fees', s.monthlyStrata, { field: 'monthlyStrata' });
      add('Housing', 'costLandscaping', 'Landscaping and snow', s.costLandscaping, { field: 'costLandscaping' });
      add('Housing', 'costSolarMaint', 'Solar maintenance', s.costSolarMaint, { field: 'costSolarMaint' });
      add('Housing', 'costOther', 'Other ownership costs', s.costOther, { field: 'costOther' });
      add('Utilities', 'utilElectricity', 'Electricity', s.utilElectricity, { field: 'utilElectricity' });
      add('Utilities', 'utilGas', 'Natural gas / heating', s.utilGas, { field: 'utilGas' });
      add('Utilities', 'utilWater', 'Water', s.utilWater, { field: 'utilWater' });
      add('Utilities', 'utilWaste', 'Waste collection', s.utilWaste, { field: 'utilWaste' });
      add('Utilities', 'utilSewer', 'Sewerage', s.utilSewer, { field: 'utilSewer' });
      add('Utilities', 'utilInternet', 'Internet (owner-only extra)', s.utilInternet, { field: 'utilInternet' });
    }
    BUDGET_ITEMS.forEach((b) => add(b.sec, b.key, b.label, s[b.key], { field: b.key }));
    add('Lifestyle', 'bxLump', 'Living costs not itemised', s.bxLump, { field: 'bxLump' });
    add('Debt', 'otherMonthlyDebt', 'Car loans, student loans, card payments', s.otherMonthlyDebt, { field: 'otherMonthlyDebt' });
    parseExtras(s.budgetExtras).forEach((e, i) => add(e.sec, 'extra' + i, e.label || 'Custom cost', e.amt, { custom: true, index: i }));

    const sections = BUDGET_SECTIONS.map((d) => { const ls = lines.filter((l) => l.sec === d.key); return { key: d.key, name: d.name, color: d.color, lines: ls, monthly: ls.reduce((t, l) => t + l.monthly, 0) }; });
    sections.forEach((x) => (x.annual = x.monthly * 12));
    const total = sections.reduce((t, x) => t + x.monthly, 0), left = takeHome - total;
    const housing = sections[0].monthly, target = pos(s.targetSavingsPct);
    let verdict = !out.eligible ? 'notallowed' : takeHome <= 0 ? 'noincome' : left < 0 ? 'short' : div(left, takeHome) * 100 < target ? 'tight' : 'comfortable';
    return Object.assign(out, {
      lines, sections, totalMonthly: total, totalAnnual: total * 12, leftMonthly: left, leftAnnual: left * 12, savingsRatePct: div(left, takeHome) * 100, targetPct: target, targetMonthly: takeHome * target / 100,
      housingMonthly: housing, housingPct: div(housing, takeHome) * 100, housingAndUtilitiesMonthly: housing + sections[1].monthly, livingMonthly: pos(s.monthlyLiving),
      spentMonthly: total - out.principalY1 / 12, verdict, verdictLabel: BUDGET_VERDICTS[verdict]
    });
  }

  /** The same household buying at another price. Deposit stays the same dollar amount; property tax and insurance scale with the price. */
  function budgetAtPrice(s, price, depositAmt) {
    const p0 = pos(s.homePrice), k = p0 > 0 ? price / p0 : 0;
    const dep = depositAmt === undefined ? pos(s.downPaymentAmt) : pos(depositAmt);
    return budget(merge(s, { homePrice: price, annualPropTax: pos(s.annualPropTax) * k, annualInsurance: pos(s.annualInsurance) * k, downPaymentAmt: Math.min(dep, price), depositLock: 'amount' }), 'buy');
  }
  const LADDER_PRICES = [400000, 500000, 600000, 700000, 800000, 900000, 1000000, 1200000, 1500000];
  /** "How much home?": the budget at a ladder of prices with the same deposit, plus the highest price that still meets the savings target. */
  function budgetLadder(s) {
    const cur = Math.round(pos(s.homePrice)), dep = pos(s.downPaymentAmt);
    const prices = LADDER_PRICES.slice(); if (cur > 0 && prices.indexOf(cur) < 0) prices.push(cur);
    prices.sort((a, b) => a - b);
    const row = (p) => { const b = budgetAtPrice(s, p, dep); return { price: p, current: p === cur, deposit: Math.min(dep, p), depositPct: div(Math.min(dep, p), p) * 100, loan: b.loan, payment: b.payment, housingMonthly: b.housingMonthly, totalAnnual: b.totalAnnual, leftMonthly: b.leftMonthly, savingsRatePct: b.savingsRatePct, cashToBuy: b.cashToBuy, cashAfterPurchase: b.cashAfterPurchase, eligible: b.eligible, reason: b.reason, lenderPass: b.lender && b.lender.hasIncome ? b.lender.pass : null, insurance: b.purchase ? b.purchase.insurance.premium : 0, verdict: b.verdict, verdictLabel: b.verdictLabel }; };
    const rent = budget(s, 'rent');
    const solve = (ok) => {   // highest price for which ok(budget) holds, to the nearest 1,000; null when none does
      if (rent.takeHomeMonthly <= 0) return null;
      let lo = Math.max(1000, dep), hi = dep + 2e7;
      if (!ok(budgetAtPrice(s, lo, dep))) return null;
      if (ok(budgetAtPrice(s, hi, dep))) return hi;
      for (let i = 0; i < 40 && hi - lo > 500; i++) { const mid = (lo + hi) / 2; if (ok(budgetAtPrice(s, mid, dep))) lo = mid; else hi = mid; }
      return Math.floor(lo / 1000) * 1000;
    };
    return { deposit: dep, rows: prices.map(row), rent,
      maxAtTarget: solve((b) => b.eligible && b.savingsRatePct >= b.targetPct), maxBreakEven: solve((b) => b.eligible && b.leftMonthly >= 0),
      maxLender: gross(s) > 0 ? solve((b) => b.eligible && (!b.lender || b.lender.pass)) : null };
  }
  const gross = (s) => pos(s.annualIncome) + pos(s.otherAnnualIncome);

  const TRADEOFF_PCTS = [5, 10, 20, 35, 50, 65, 80, 100];
  /**
   * Deposit trade-off at the planned price: what each deposit size does to the monthly budget today (breathing room)
   * and to net worth at the horizon (parity engine: same starting money, same monthly outlay, the rest invested and taxed).
   */
  function depositTradeoff(s) {
    const set = TRADEOFF_PCTS.slice(), custom = Math.round(num(s.downPaymentPct) * 10) / 10;
    if (custom > 0 && set.indexOf(custom) < 0) set.push(custom);
    set.sort((a, b) => a - b);
    const sim = P.compareDeposits(parityCfg(s), set, true), price = pos(s.homePrice);
    const rentB = budget(s, 'rent'), rentS = sim.strategies.find((x) => x.type === 'rent');
    const rows = set.map((pct) => {
      const b = budget(merge(s, { downPaymentPct: pct, depositLock: 'pct' }), 'buy'), st = sim.strategies.find((x) => x.id === 'D' + pct);
      return { pct, custom: pct === custom, deposit: price * pct / 100, loan: b.loan, payment: b.payment, housingMonthly: b.housingMonthly, leftMonthly: b.leftMonthly, savingsRatePct: b.savingsRatePct, cashToBuy: b.cashToBuy,
        cashAfterPurchase: b.cashAfterPurchase, insurance: b.purchase ? b.purchase.insurance.premium : 0, eligible: b.eligible, reason: b.reason, verdict: b.verdict, verdictLabel: b.verdictLabel,
        interestTotal: st ? st.totals.interest : 0, netWorth: st ? st.final.netWorth : 0, equity: st ? st.final.equity : 0, portfolio: st ? st.final.portfolioAfterTax : 0 };
    });
    const ok = rows.filter((r) => r.eligible);
    return { horizon: sim.horizon, W0: sim.W0, capital: sim.capital, capitalGap: sim.capitalGap, rows,
      rent: { leftMonthly: rentB.leftMonthly, housingMonthly: rentB.housingMonthly, savingsRatePct: rentB.savingsRatePct, netWorth: rentS ? rentS.final.netWorth : 0, portfolio: rentS ? rentS.final.portfolioAfterTax : 0, verdict: rentB.verdict },
      bestNetWorth: ok.slice().sort((a, b) => b.netWorth - a.netWorth)[0] || null, bestBreathing: ok.slice().sort((a, b) => b.leftMonthly - a.leftMonthly)[0] || null };
  }

  // ---- scenarios ---------------------------------------------------------------------------------
  /** Deltas applied to the user's own assumptions (percentage points). Assumptions, not forecasts. */
  const SCENARIO_DELTAS = {
    conservative: { label: 'Conservative', stockReturnPct: -2, homeApprecPct: -1.5, inflationPct: 0.5, rentGrowthPct: 0.5, renewalRatePct: 1, incomeGrowthPct: -0.5 },
    moderate: { label: 'Moderate', },
    optimistic: { label: 'Optimistic', stockReturnPct: 1.5, homeApprecPct: 1, inflationPct: -0.3, rentGrowthPct: -0.3, renewalRatePct: -0.5, incomeGrowthPct: 0.5 }
  };
  function applyScenario(s, key) {
    const d = SCENARIO_DELTAS[key] || {}, out = Object.assign({}, s);
    Object.keys(d).forEach((k) => { if (k !== 'label') out[k] = num(s[k]) + d[k]; });
    if (d.inflationPct) { out.budgetGrowthPct = num(s.budgetGrowthPct) + d.inflationPct; }
    return sanitize(out);
  }

  function wealthCfg(s, housingMode, shocks) {
    const mode = housingMode || s.wealthHousing || 'current';
    const cur = currentHousing(s);
    let housing;
    const rentH = { type: 'rent', rentMo: s.monthlyRent, rentGrowthPct: s.rentGrowthPct, renterExtrasMo: pos(s.renterInsuranceAnnual) / 12 + pos(s.renterUtilitiesMo) };
    if (mode === 'buy' || mode === 'cash') {
      const pu = purchasePlan(s, mode === 'cash' ? s.cashStrategyDownPct : s.downPaymentPct);
      housing = { type: 'buy', homeValue: s.homePrice, balance: pu.loan, ratePct: s.mortgageRate, rateType: s.rateType, yearsLeft: s.amortYears, upfront: pu.upfront, growthPct: s.homeApprecPct, carry: carryCfg(s) };
    } else if (mode === 'rent' || !bool(s.ownsHome)) housing = rentH;
    else housing = { type: 'own', homeValue: s.currentHomeValue, balance: s.currentMortgageBalance, ratePct: s.currentMortgageRate, rateType: s.rateType, yearsLeft: s.currentMortgageYearsLeft, growthPct: s.homeApprecPct, carry: carryCfg(s) };
    return {
      currAge: s.currAge, retireAge: s.retireAge, endAge: Math.max(95, num(s.currAge)), grossIncome: pos(s.annualIncome) + pos(s.otherAnnualIncome), avgTaxPct: s.avgTaxRatePct, incomeGrowthPct: s.incomeGrowthPct,
      livingMo: s.monthlyLiving, otherDebtMo: s.otherMonthlyDebt, savingsMode: s.savingsMode, annualSavings: s.annualSavings, savingsGrowthPct: s.savingsGrowthPct, baselineHousingMo: cur.monthly,
      cash: s.liquidCash, taxable: s.taxableStocks, registered: s.registeredAccounts, otherAssets: s.otherAssets, otherDebts: s.otherDebts, housing,
      returnPct: s.stockReturnPct, divYieldPct: s.divYieldPct, feePct: s.investFeePct, inflationPct: s.inflationPct, swrPct: s.swrPct, retireSpendingMo: s.retireSpendingMo,
      pensionAnnual: s.pensionAnnual, pensionAge: s.pensionAge, downsizeAge: s.downsizeAge, downsizeReleasePct: s.downsizeReleasePct, sellPct: s.sellingCostPct, country: s.country, tax: taxCfg(s), shocks: shocks || {}
    };
  }
  const wealth = (s, housingMode, shocks) => W.project(wealthCfg(s, housingMode, shocks));

  const SHOCKS = [
    { key: 'housing', label: 'Housing market falls 15%', desc: 'Home values drop 15% at the start of the shock year, then grow at your assumed rate.' },
    { key: 'stocks', label: 'Stock market falls 30%', desc: 'Every portfolio loses 30% at the start of the shock year, then grows at your assumed rate.' },
    { key: 'rates', label: 'Mortgage rates rise 2%', desc: 'Variable rates rise 2 points in the shock year; fixed rates rise at the first renewal on or after it.' },
    { key: 'rent', label: 'Rental growth slows', desc: 'Rent growth is 1.5 points lower for the whole horizon.' },
    { key: 'inflation', label: 'Inflation rises 2 points', desc: 'Inflation, property tax, insurance and budget growth are 2 points higher; returns are unchanged.' },
    { key: 'job', label: 'Job loss', desc: 'No employment income for the chosen number of months in the shock year. Affects the wealth projection; the rent-vs-buy comparison is unchanged because every strategy loses the same income.' },
    { key: 'income', label: 'Reduced income', desc: 'Employment income is permanently lower by the chosen percentage. Affects the wealth projection.' },
    { key: 'repair', label: 'Unexpected major repair', desc: 'A one-off repair bill for owners in the shock year.' },
    { key: 'sale', label: 'Early property sale', desc: 'The home is sold (and the comparison ends) in the shock year.' },
    { key: 'payoff', label: 'Early mortgage repayment', desc: 'The mortgage is repaid from the investment portfolio in the shock year, as far as the portfolio allows. The monthly budget stays as in the baseline, so the freed payments are invested.' }
  ];
  /** Run one stress test: returns baseline and shocked parity + wealth results. */
  function stress(s, key) {
    const yr = Math.max(1, Math.round(num(s.shockYear, 3)));
    let st = Object.assign({}, s), over = {}, wsh = {};
    const cfgShocks = {};
    if (key === 'housing') { cfgShocks.homeDrop = { year: yr, pct: 15 }; wsh.homeDrop = { year: yr, pct: 15 }; }
    if (key === 'stocks') { cfgShocks.stockDrop = { year: yr, pct: 30 }; wsh.stockDrop = { year: yr, pct: 30 }; }
    if (key === 'rates') cfgShocks.rateDelta = { fromYear: yr, pct: 2 };
    if (key === 'rent') st.rentGrowthPct = num(s.rentGrowthPct) - 1.5;
    if (key === 'inflation') ['inflationPct', 'propTaxGrowthPct', 'insuranceGrowthPct', 'budgetGrowthPct'].forEach((k) => (st[k] = num(s[k]) + 2));
    if (key === 'job') wsh = { jobLossMonths: s.jobLossMonths, jobLossYear: yr };
    if (key === 'income') wsh = { incomeCutPct: s.incomeCutPct };
    if (key === 'repair') { st.repairAmount = pos(s.repairAmount) + pos(s.repairShock); st.repairYear = yr; }
    if (key === 'sale') over.horizonYears = Math.min(yr, num(s.rvbHorizon, 20));
    if (key === 'payoff') cfgShocks.payoff = { year: yr };
    st = sanitize(st);
    over.shocks = cfgShocks;
    const baseOver = key === 'sale' ? { horizonYears: over.horizonYears } : {};
    const base = parity(s, baseOver);
    if (key === 'payoff') over.budgetFloorByMonth = base.budgetByMonth;   // freed payments stay in the budget
    return { key, year: yr, def: SHOCKS.find((x) => x.key === key), base, shocked: parity(st, over), wealthBase: wealth(s), wealthShocked: wealth(st, undefined, wsh), baseHorizonNote: key === 'sale' };
  }

  /** Replay the parity engine over a historical window. */
  function backtest(s) {
    const start = Math.round(num(s.btStartYear, 2005)), want = Math.max(1, Math.round(num(s.btYears, 15)));
    const rows = I.HISTORICAL.filter((d) => d.y >= start && d.y < start + want);
    const idx = I.INDEXES[s.btIndex] ? s.btIndex : 'sp500';
    const homeKey = s.country === 'AU' ? 'auHome' : 'caHome';
    if (!rows.length) return { years: 0, rows: [], result: null, index: idx };
    const cfg = parityCfg(s, {
      horizonYears: rows.length,
      series: { home: rows.map((d) => d[homeKey]), stock: rows.map((d) => d[idx]), cpi: rows.map((d) => d.cpi), rent: rows.map((d) => d.cpi), rate: rows.map((d) => d.rate) }
    });
    cfg.mortgage = Object.assign({}, cfg.mortgage, { rateType: 'fixed', termYears: 5, ratePct: rows[0].rate });
    cfg.market = Object.assign({}, cfg.market, { divYieldPct: I.INDEXES[idx].divYieldPct });
    return { years: rows.length, from: rows[0].y, to: rows[rows.length - 1].y, truncated: rows.length < want, rows, result: P.simulate(cfg), index: idx, indexName: I.INDEXES[idx].name, homeKey };
  }

  /** Headline numbers for a saved scenario, recomputed live from its stored inputs. */
  function scenarioSummary(s) {
    const st = sanitize(s), p = parity(st), w = wealth(st), mp = mortgagePlan(st);
    const by = {}; p.strategies.forEach((x) => (by[x.id] = x));
    return { country: st.country, region: st.region, homePrice: st.homePrice, rate: st.mortgageRate, horizon: p.horizon, monthlyPI: mp.monthlyPI, upfront: mp.purchase.upfront,
      nwMortgage: by.A ? by.A.final.netWorth : null, nwCash: by.B ? by.B.final.netWorth : null, nwRent: by.C ? by.C.final.netWorth : null,
      winner: p.winner ? p.winner.label : '—', margin: p.margin, fiAge: w.fiAge, nwAtRetirement: w.atRetirement ? w.atRetirement.netWorth : 0 };
  }

  WL.model = { SCHEMA_VERSION, FIELDS, DEFAULTS, PRESETS, presetState, zeroState, sanitize, merge, derivedKeys, parseExtras, BUDGET_SECTIONS, BUDGET_ITEMS, BUDGET_VERDICTS, budget, budgetAtPrice, budgetLadder, depositTradeoff, LADDER_PRICES, migrateV2, buyer, utilities, upkeepOther, taxCfg, stockCfg, costsCfg, purchasePlan, parityCfg, parity, deposits, DEPOSIT_OPTIONS,
    mortgagePlan, reverseAffordability, costs, solar, investment, rental, equityRelease, optLoan, optimisation, currentHousing, finances, SCENARIO_DELTAS, applyScenario, wealthCfg, wealth, SHOCKS, stress, backtest, scenarioSummary };
})(typeof globalThis !== 'undefined' ? globalThis : this);
