# WealthLens — Financial Model

Rules version 2026.12 (updated 2026-12-17). Tax year: Canada 2026, Australia 2026–27.

This document states what the engine calculates and what it assumes. Code: `src/engine/`.
All results are estimates; none of this is advice.

## 1. Conventions

- Rates are entered as annual percentages. Projections step monthly; tables report yearly.
- Investment and home growth compound geometrically: monthly rate `(1 + r)^(1/12) − 1`, so a 7% input
  produces exactly 7% a year.
- "Real" / "today's dollars" = nominal ÷ cumulative inflation.
- Zero-safe maths: division by zero returns 0 (or a stated fallback), inputs are clamped to each field's
  limits, and a metric that does not exist (e.g. an IRR with no sign change, a payback that never
  happens) is reported as "—" / "Never" — never as 0, NaN or Infinity.
- A shortfall is always reported. If a strategy cannot fund its costs, the unfunded amount is shown and
  subtracted from net worth; it is not hidden by a floor at zero.

## 2. Mortgage (`mortgage.js`)

Periodic rate for `f` payments a year with `c` compounding periods a year:

    i_p = (1 + j/c)^(c/f) − 1          payment = L · i_p / (1 − (1 + i_p)^−n),  n = years · f

| Case | Compounding `c` |
| ---- | --------------- |
| Canada, fixed rate | 2 (semi-annual, Interest Act) |
| Canada, variable rate | 12 |
| Australia | 12 |

- Zero rate: payment = L / n. Zero amortisation or zero loan: payment 0.
- Frequencies: monthly, semi-monthly, bi-weekly, weekly, and accelerated bi-weekly / weekly
  (monthly payment ÷ 2 or ÷ 4, paid 26 or 52 times).
- Renewal: at the end of the term the balance is re-amortised over the remaining amortisation at the
  renewal rate.
- Extra payments, annual lump sums and an offset balance (interest charged on balance − offset) shorten
  the loan; interest saved and time saved are measured against the same loan without them.
- Purchase: `loan = price − deposit + insurance premium`. Cash needed =
  deposit + transfer tax + legal, inspection, valuation, registration, moving, initial repairs
  + tax on the insurance premium − grants.

### Affordability

- **Canada:** qualifying rate = max(5.25%, contract rate + 2). GDS = (P&I at the qualifying rate +
  property tax + heating + half of condo fees) ÷ gross income ≤ 39%; TDS adds other debt payments ≤ 44%.
- **Australia:** serviceability at contract rate + 3. A debt-to-income ratio of 6 or more fails the check. The 35%
  repayment-to-gross-income ceiling is a **planning assumption**, not a lender rule — lenders use
  their own expense models.
- **Reverse affordability** solves (by bisection) for the highest price whose total monthly cost fits
  your budget, whose lender ratios pass, and whose cash requirement (deposit + closing costs, including
  insurance and transfer tax at that price) fits your savings. It reports which constraint binds.
- "Within limits" means the published ratios are met. It is not a lender approval.

## 3. Mortgage insurance, transfer taxes and grants (`rules.js`)

Rules are data. Each block carries a status — **Verified** (compared with the official page on
2026-12-17) or **Check** (not re-confirmed) — and a source link, shown in *Settings → Tax rules*.

| Rule | Status |
| ---- | ------ |
| CMHC premiums 0.60 / 1.70 / 2.40 / 2.80 / 3.10 / 4.00% by loan-to-value | Verified |
| CMHC +0.20% over 25 years; $1.5M insured price cap; 30-year limit for first-time / new build | Check |
| Provincial sales tax on the premium: ON 8%, QC 9%, SK 6% | Check |
| Canada minimum down payment: 5% to $500k, 10% to $1.5M, 20% at $1.5M+ | Check |
| Canada stress test (5.25% floor, +2), GDS 39 / TDS 44 | Check |
| British Columbia: first-time buyer thresholds ($500k exempt, full to $835k, phase-out to $860k) | Verified |
| British Columbia: rate table (1 / 2 / 3 / 5%), new-build exemption | Check |
| Ontario LTT, $4,000 first-time rebate; Toronto municipal LTT, $4,475 rebate | Check |
| Alberta registration fees ($50 + $5 per $5,000, title and mortgage) | Check |
| Québec transfer duties (base brackets only; cities add their own) | Check |
| Manitoba land transfer tax, Saskatchewan 0.4% title fee | Check |
| New South Wales duty table 2026–27, first-home thresholds ($800k / $1M) | Verified (the phase-in between the thresholds is a linear approximation) |
| Queensland general, home-concession and first-home tables; $30k grant (new, under $750k) | Verified |
| Western Australia general table; first-home rate (nil to $600k, $16.15 per $100 to $800k) | Verified |
| Victoria duty tables, first-home exemption ($600k / $750k) | Check (official site blocks automated access) |
| First Home Owner Grants: VIC, NSW, WA | Check |
| Australia 5% Deposit Scheme (no LMI for eligible first-home buyers) | Verified |
| Australia LMI 1.2 / 2.2 / 4.0% | **Illustrative** — replace with a lender quote |
| Reverse-mortgage limits (CA: 22% at 55, +1.1 pts a year, cap 55%; AU: 17.5% at 60, +1 pt, cap 45%) | **Illustrative** |
| HELOC limit: 65% of value (CA), 80% (AU) | Check |
| Capital gains: 50% inclusion (CA), 50% discount after 12 months (AU); main residence exempt | Check |

Regions not listed (other provinces and territories; SA, TAS, ACT, NT) are not modelled.

### Correcting a rule

*Settings → Tax rules → Update a rule yourself* accepts a JSON patch merged over the built-in rules,
for example:

    { "CA": { "stress": { "floorPct": 5.25 } } }
    { "AU": { "regions": { "VIC": { "grant": { "amount": 10000, "priceCap": 750000 } } } } }
    { "AU": { "insurance": { "tiers": [ { "maxLtv": 85, "pct": 1.0 }, { "maxLtv": 90, "pct": 2.0 }, { "maxLtv": 95, "pct": 3.8 } ] } } }

Duty tables are lists of `{ over, base, rate }` (duty = base + rate × amount over the threshold).
A patch is rejected if the calculations stop producing valid numbers. The structure is the
`DEFAULT_RULES` object in `src/engine/rules.js`.

## 4. Investments (`invest.js`)

Each month:

1. Price growth: `value × (1 + price return)`, where price return = total return − fees − dividend yield.
2. Dividend: `value × monthly yield`, paid on the grown value. Dividend tax =
   dividend × effective dividend tax rate × (1 − sheltered share).
3. With DRIP the after-tax dividend is reinvested **and added to the adjusted cost base (ACB)**;
   without DRIP it accumulates as cash.
4. Contributions are added at the end of the month and added to the ACB.

On sale: tax = max(0, value − ACB) × marginal rate × inclusion (50%) × (1 − sheltered share).
Reinvested dividends were already taxed, are in the ACB, and are therefore not taxed twice.
A withdrawal sells a proportional slice of the ACB; when a net amount is needed the engine sells
enough to cover the tax as well.

Return metrics: **time-weighted return** (return of the investment, independent of contribution
timing), **money-weighted return / IRR** before and after tax (solved from the dated cash flows), and the
real (after-inflation) IRR.

Simplifications: you enter the effective tax rate on dividends (the Canadian dividend tax credit and
Australian franking credits are not derived); the sheltered share stands in for TFSA / RRSP / FHSA /
super; no contribution-room tracking; fees are a flat annual percentage.

**History.** S&P 500, S&P/TSX and S&P/ASX 200 calendar-year total returns, national home-price
changes, mortgage rates and CPI for 1995–2024 are an embedded, rounded reference dataset. It is not
live and not verified per data point. It feeds the index statistics, the "use a historical average"
buttons and the backtest — never a projection unless you press the button.

## 5. Rent vs buy vs cash — the parity engine (`parity.js`)

Three strategies (or two in the direct cash-vs-rent mode): buy with a mortgage, buy with cash (or a
larger deposit), rent and invest.

**Rule 1 — equal starting capital.** `W0 = max(your cash, the costliest strategy's upfront cost)`.
Every strategy starts with W0. A buyer pays the deposit and closing costs out of it and invests the
remainder on day 1; the renter invests all of it. If W0 exceeds the cash in your profile the page says
so and by how much.

**Rule 2 — equal monthly budget.** Every month each strategy spends the same total:

- *Automatic:* budget = the highest housing outflow among the strategies (+ any extra you choose).
- *Fixed:* the budget you enter, growing at the rate you enter.

`budget − housing outflow` is invested at the end of the month. If it is negative the difference is
withdrawn from that strategy's portfolio (grossed up for tax); if the portfolio is empty the gap is
recorded as a shortfall.

**Housing outflow.** Owner: mortgage payment + property tax + insurance + maintenance (% of the
*current* home value) + utilities + strata + other upkeep + any one-off repair. Renter: rent +
renter's insurance + renter-paid utilities. Property tax and insurance grow at their own rates,
utilities and strata with inflation, rent with rent growth. The mortgage renews at the renewal rate
at the end of each term.

**Net worth** at any year = home value × (1 − selling cost %) − fixed selling fees − mortgage balance
+ portfolio after capital gains tax − shortfall. The main residence is treated as exempt from capital
gains tax.

The page shows a parity check (day-1 totals and year-1 monthly totals are identical across rows),
the leader at 5–30 year horizons, the break-even year, and a year-by-year ledger. The engine also
reports the largest deviation from the budget rule; the tests require it to be below one cent.

**Deposit comparison** runs the same engine for 5, 10, 15, 20, 30, 50, 100% and your custom deposit
under one W0 and one budget, so the opportunity cost of a larger deposit (less invested on day 1) is
weighed against lower payments and insurance.

**Shocks** (Scenario Analysis) are applied inside the engine in the chosen year: home values −15%,
portfolios −30%, rates +2 points (variable immediately, fixed at the next renewal), slower rent growth,
higher inflation, a major repair, early sale, early mortgage repayment from the portfolio. In automatic
mode a shock that raises owners' costs raises the shared budget, so the other strategies invest the
same amount — the page explains this. For early repayment the baseline budget is kept, so freed
payments are invested.

**Backtest** replays the same engine through actual yearly returns from a chosen start year: index
return, national home-price change, CPI (also used for rent), and a mortgage renewed every five years
at that year's rate.

## 6. Ownership costs and solar (`property.js`)

Upfront, ongoing (year 1) and exit costs are itemised from the same inputs as the parity engine.

Solar compares no solar, solar, and solar + battery over the system life. Generation = kW × yield,
falling 0.5% a year. Self-consumed energy saves the retail price; exports earn the feed-in tariff; the
battery moves exported energy into self-use at 90% round-trip efficiency, up to 300 cycles a year, until
the end of its life. Electricity prices grow at your rate. Outputs: year-1 saving, simple payback
("Never" if not reached), NPV discounted at inflation, IRR, lifetime net benefit. All inputs are yours;
the sample values are placeholders, not quotes.

## 7. Investment property (`property.js`)

- Effective rent = rent × (1 − vacancy). Operating costs = management (% of rent collected), rates,
  insurance, maintenance (% of value), strata, utilities, land tax, other. NOI = effective rent − costs.
- Gross yield = annual rent ÷ price. Net yield = NOI ÷ (price + acquisition costs). Cap rate = NOI ÷ price.
- Cash flow = NOI − mortgage payments. Cash-on-cash = cash flow ÷ (deposit + acquisition costs).
- Tax each year = (NOI − interest − depreciation) × marginal rate. A loss either offsets other income
  (negative gearing; your choice) or is carried forward.
- Sale: capital gain = sale price − selling costs − (price + acquisition costs), at the 50% rule.
  Depreciation claimed is recaptured (Canada) or reduces the cost base (Australia).
- IRR before and after tax from the full cash-flow series. Break-even rent = rent at which pre-tax cash
  flow is zero.
- **Versus shares:** the same cash goes into a portfolio; whenever the property needs topping up the
  share investor adds the same amount, and property surpluses are invested, so both sides put in
  identical cash.
- Investor purchases use the general (non-concession) transfer-tax table. Foreign-buyer surcharges,
  GST/HST on new builds and land-tax thresholds are not modelled — land tax is an input.

## 8. Mortgage optimisation (`strategy.js`)

- **Extra payments vs investing:** both paths spend the same monthly amount for the same horizon. The
  prepay path puts the extra on the mortgage and invests the whole budget once the loan is gone; the
  invest path invests the extra from day one. Compared on after-tax portfolio − remaining balance.
- **Shorter vs longer amortisation:** the same comparison with the payment difference invested.
- **Refinance:** payment, interest and balance over your horizon with and without switching, net of
  costs, and the month the cumulative saving covers the cost. The three-month-interest figure is a guide
  to a Canadian variable-rate penalty; fixed-rate penalties (IRD) and Australian break costs must come
  from your lender.
- **Fixed vs variable:** total paid plus balance owing at the end of the term, for the rate path you enter.

## 9. Wealth, retirement and financial independence (`wealth.js`)

- Net worth today counts only what you own and owe now — never a home you are only considering.
- Working years: savings = after-tax income − living costs − debt payments − housing (or the fixed amount
  you enter), invested each year. Income grows at your rate.
- Retirement: spending (today's dollars, inflated) minus pension from the pension age is withdrawn from
  the portfolio. If the portfolio is exhausted the age is reported and the gap shown as unfunded.
- **FI number** = (annual spending incl. ongoing housing − pension) ÷ safe withdrawal rate + any mortgage
  still owing. **FI age** = first age at which investable assets reach it. The 4% default is a rule of
  thumb from historical US data, not a guarantee.
- Housing paths: stay as now, buy with a mortgage, buy with cash, rent and invest — each with your real
  income and spending. If you cannot fund a purchase today the path is marked "not fundable"; its figures
  carry the gap as an interest-free shortfall and are indicative only.
- Optional downsizing at an age releases a share of home equity into the portfolio.
- Conservative / optimistic scenarios shift your inputs: return −2.0 / +1.5, home growth −1.5 / +1.0,
  inflation +0.5 / −0.3, rent growth +0.5 / −0.3, renewal rate +1.0 / −0.5, income growth −0.5 / +0.5 points.

## 10. Equity release (`strategy.js`)

Four options delivering the same cash where possible: reverse mortgage (no repayments, interest
compounds, advances stop at the limit), interest-only HELOC (needs income), downsizing (buy at a share
of the current value, invest the rest), and sell, invest and rent. Compared on cash released and what is
left at the end. Borrowing limits are illustrative.

## 11. Expense planner (`expenses.js`)

A cash-flow budget for a future year, separate from the wealth model.

- **History.** Imported yearly totals per category. Baseline = the average of the imported years
  (default, because one-off years distort a single year) or the most recent year.
- **Projection.** History-based line = baseline ÷ 12 × share × (1 + inflation)^(plan year − last history
  year), × the CAD→AUD rate for a scenario in the other currency. That is a currency conversion, not a
  local price survey. Fixed splits, all editable afterwards: food 80% groceries / 20% eating out; car 65%
  insurance / 35% registration and servicing; transportation 75% fuel / 25% transit. Your "Utilities"
  category feeds internet and mobile.
- **Structural lines** (rent, insurance, energy, water, childcare, health cover, car loan) are not
  projected; they start from placeholders and must be replaced with real quotes.
- **Buying.** Loan = price − deposit (+ mortgage insurance under 20% down). Payment uses the country's
  compounding (section 2). Property tax / council rates and maintenance are a percentage of the price,
  so they move with it. Year-1 interest and principal are shown separately: principal is cash out but
  becomes equity. Cash to buy = deposit + transfer tax + other closing costs, from the rule tables.
- **Left over** = household take-home pay − all expenses. Australian take-home excludes employer super;
  Canadian retirement saving comes out of what is left — the two are not like-for-like.
- **How much house.** The same scenario at a range of prices with the same deposit. Verdict:
  *comfortable* if the savings rate stays at or above your target, *below target* if money is left but
  less than the target, *overspends* if expenses exceed take-home. The highest price for the target is
  found by bisection. The stress line repeats the sum at the lender qualifying rate.
- This is affordability, not wealth: for whether renting or buying builds more net worth use section 5.

## 12. My Budget (`model.js`: `budget`, `budgetLadder`, `depositTradeoff`)

**One state.** The budget reads the same flat state as every other module; it has no storage of its own.

**Living costs.** `monthlyLiving` (read by the wealth and finance modules) is always
`Σ bx* lines + bxLump + Σ custom lines`. `model.merge(state, patch)` is used for every user edit: when a
line changes the total is recomputed; when the total is set directly (old data, a sheet edit) the
difference goes to `bxLump` ("not itemised"), and if the total is below the lines the lines are cleared
rather than made negative. Data with no lines at all keeps its figure and gets no invented lines.

**Budget.** For housing mode *rent*: rent + renter's insurance ÷ 12 + renter utilities. *Buy*: the planned
purchase from section 2 — repayment (monthly equivalent of the chosen frequency), voluntary extra
repayments, property tax ÷ 12, insurance ÷ 12, maintenance = price × maintenance % ÷ 12, strata and the
owner utility lines. *Own*: the same lines on the current home and current mortgage. Then every living
line, other debt payments and custom lines.
`take-home = gross × (1 − average tax rate) ÷ 12`, `left over = take-home − total`,
`savings rate = left over ÷ take-home`. Verdict: *not permitted* (loan fails the deposit rules),
*no income*, *overspends* (left over < 0), *below target* (savings rate < target), else *comfortable*.
The mortgage repayment is cash out but partly equity: the year-1 principal is reported separately.

**Deposit in dollars or per cent.** `depositLock` records which was typed last. `amount`:
`pct = min(100, amount ÷ price × 100)` and the amount is kept as typed when the price changes.
`pct`: `amount = price × pct ÷ 100`. All engines keep reading `downPaymentPct`.

**Offset account.** Interest each period is `max(0, balance − offset) × r`.
- *Finish sooner* (default; standard principal-and-interest behaviour): the repayment is the ordinary
  level payment on the loan, so less of it is interest and the loan ends early.
- *Lower the repayment*: the level payment `P` for which the balance reaches zero after exactly `N`
  periods. While `balance > offset` this is `P = r[(L−O)(1+r)^N + O] ÷ ((1+r)^N − 1)`, but once the
  balance falls below the offset no interest accrues, so `P` is solved by bisection on the simulated
  end balance between `L ÷ N` and the ordinary payment. Recomputed at each renewal. A lender must agree
  to recalculate a repayment; the app labels it as such. Source for the standard behaviour: a major
  lender's offset description (interest charged on loan minus offset; savings shown as interest and
  time saved). Moneysmart could not be read automatically — confirm with your lender.
- Extra repayments are added on top of `P` in both modes and shorten the loan.

**How much home?** Each ladder row re-runs the budget in *buy* mode at that price with the same deposit
in dollars; property tax and insurance scale in proportion to price, maintenance stays a percentage.
"Comfortable up to" = highest price whose savings rate ≥ target; "stretch limit" = highest price with
left over ≥ 0; "lender tests allow" = highest price passing section 2's ratios (all by bisection, to
the nearest 1,000).

**Deposit trade-off.** For deposits of 5–100% of the planned price: the monthly budget today (as above)
and net worth at the horizon from the parity engine of section 5 (same starting capital, same monthly
outlay, difference invested and taxed). The two answer different questions — monthly room now versus
wealth later — and are shown side by side, not combined into one score.

**Scenario bridge.** `expenses.toBudgetPatch` maps a planner scenario line-for-line onto the state
(car loan → other debt payments; income only when both gross and take-home are present) and resets
custom lines, extra repayments and offset so the loaded budget equals the planner total.
`expenses.fromBudget` is the reverse (custom and un-itemised lines → "Everything else").

## 13. What changed from v2

| v2 behaviour | v3 |
| ------------ | -- |
| Dashboard net worth added cash to a home not yet bought | Only actual assets and debts |
| NSW duty flat 4%, wrong QLD formula, wrong VIC low bracket, no Toronto tax | Rule tables with status and source |
| Backtest: renter invested only the deposit; mortgage re-amortised over 25 years every year | Same parity engine as the projection |
| "Pay extra vs invest" compared unlike amounts | Equal monthly budget on both paths |
| Renters paid no utilities or insurance; tax and insurance grew only with CPI | Symmetric costs, own growth rates |
| Mortgage never renewed; CA minimum deposit and insured limits not enforced | Renewal modelled; ineligible purchases flagged |
| Dividend tax and take-home pay used fixed fudge factors | Explicit rates you can see and edit; ACB tracked |
| Equity floored at zero | Negative equity and shortfalls shown |
| Affordability ignored closing costs, insurance and minimum deposit | Solved with all three constraints |
| Stress tests were text arithmetic | Re-run through the engine |
| Retirement: hard-coded figures, nominal only, could not run out of money | Year-by-year, real and nominal, depletion reported |
| Sync script had no authentication and cleared the sheet; pull overwrote local data silently | Token, revisions, backups, conflict and confirm steps |
| Storage errors swallowed; no import validation; names inserted as HTML | Errors surfaced, validated import, all text escaped |
