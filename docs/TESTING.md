# WealthLens — Testing

Last full run: 2026-12-17, Node 24, Chrome (headless) on Windows 11.

| Layer | Command | Result |
| ----- | ------- | ------ |
| Engine, sync protocol, assistant | `node tests/run.js` | **234 passed, 0 failed** |
| In-browser self-test | open `index.html?selftest=1` | **4,078 checks passed, 0 failed** |
| Visual review | headless Chrome screenshots | 14 pages reviewed; issues found were fixed (below) |

> **Update 2026-12-30 (v3.1 — My Budget, offset modes, deposit $/%, themes, sortable tables):**
> `node tests/run.js` → **300 passed, 0 failed**; `index.html?selftest=1` → **7,871 checks passed,
> 0 failed** (now 17 pages). New file `tests/budget.test.js` (31 tests): living-cost lines always sum
> to the total (10), deposit amount/percentage link (3), offset account — standard and lower-repayment
> modes checked by replaying the loan month by month, edge cases, all payment frequencies (5), the
> budget in rent / buy / own modes against hand-worked sums (6), price ladder boundaries and deposit
> trade-off against the parity engine (3), planner bridge round-trips (5 incl. change lists). The
> self-test sweeps My Budget in rent, buy + custom lines (with an HTML-injection name), Australian
> offset, owner, all-zero and hostile states; checks that sorting survives a re-render and keeps total
> rows last; and applies all 8 themes × light/dark and all 7 fonts.
> Screenshots reviewed: My Budget (4 tabs), Mortgage with offset, Appearance panel — light and dark,
> themes Classic, Forest, Paper, Minimal, Colourful, Sunset; menu hidden; 520 px width.
> Not covered: the other themes and fonts were applied by the self-test but not looked at; fonts depend
> on what the device has installed; no browser other than headless Chrome; nothing was clicked by hand.
>
> **Update 2026-12-23 (expense planner added):** `node tests/run.js` → **269 passed, 0 failed**;
> `index.html?selftest=1` → **5,020 checks passed, 0 failed** (now 16 pages). New suites: spending-history
> import (6), scenario maths (10, payments checked against the closed-form formula), how-much-house (4),
> plan validation and sheet layout (8), and the `Expense_Scenarios` sheet actions against the simulated
> Apps Script (7). The self-test also sweeps the two Budget pages with an imported history, an all-zero
> plan and a hostile plan. Not covered: the new sheet actions have not run against Google; the Budget
> pages were screenshot-reviewed in light theme at desktop width only.

## 1. Automated engine tests (`tests/*.test.js`)

Expected values are derived independently of the code under test: closed-form formulas worked by
hand, published examples from official calculators and rate tables, or cash flows built step by step in
the test and compared with the engine. No test asserts a value copied from the engine's own output.

| Suite | Tests | What it proves |
| ----- | ----- | -------------- |
| Mortgage payment | 10 | Canadian semi-annual vs monthly compounding, zero rate, zero loan, every payment frequency. Published values reproduced: $2,908.02, $599.55, $1,896.20 |
| Amortisation schedule | 10 | Balance reaches zero, principal sums to the loan, closed-form balance after 5 years, renewal re-amortisation, accelerated and extra payments, offset |
| Mortgage default insurance | 10 | CMHC at 5 / 10 / 15 / 20% down, the 30-year surcharge, provincial tax on the premium, price cap, minimum deposit, AU deposit scheme |
| Transfer tax / stamp duty | 26 | Every region, first-home relief and phase-outs, new builds, Toronto. Official examples reproduced: ON $16,475; BC $18,000; MB $5,650; VIC $46,070 and $21,970; QLD $31,275 / $24,100 / $6,555; NSW $39,187; WA $17,765 / $16,150 |
| Affordability | 9 | Stress rate, GDS / TDS, AU serviceability, reverse solver and its binding constraint |
| Compounding | 8 | Monthly growth compounds to exactly the annual rate; future value with contributions |
| Dividends, ACB and capital gains | 11 | A hand-calculated two-month example; reinvested dividends raise the cost base and are not taxed twice; sheltered share; withdrawals |
| Return metrics | 9 | CAGR, IRR against known cash flows, IRR undefined when there is no sign change, time- vs money-weighted |
| Parity: equal starting capital | 4 | Deposit + costs + day-1 investment = W0 for every strategy |
| Parity: equal monthly budget | 6 | Housing outflow + invested = budget every month (deviation < 1 cent); fixed budget; shortfall reporting |
| Parity: hand-checkable outcomes | 13 | Closed-form cases: a flat world with zero growth, interest and costs; home value compounding; balance equal to the amortisation schedule; maintenance scaling with value; selling costs; real vs nominal; renewal; break-even year |
| Parity: shocks and deposits | 8 | Each shock moves results the right way; deposit ladder shares one W0 and budget; early payoff keeps the baseline budget |
| Property ownership costs | 5 | Upfront, ongoing and exit totals equal the sum of their items |
| Solar | 5 | Year-1 saving and payback by hand, battery limited by remaining demand, no-solar baseline, never-pays-back reports null |
| Investment property | 9 | Yields, NOI, cap rate, cash-on-cash, break-even rent, IRR vs a hand-built cash-flow series |
| Equity release | 8 | Age limits, semi-annual (CA) and monthly (AU) compounding of the debt, lump-sum cap, HELOC, downsizing, sell-and-rent, no-negative-equity |
| Mortgage optimisation | 9 | Equal budgets on both paths (0% return: prepaying wins by exactly the interest saved; return = rate: tie), refinance benefit, fixed vs variable |
| Wealth and financial independence | 13 | Balance sheet, FI number, depletion, milestones at ages 40–90, shocks |
| State model | 6 | Defaults valid, sanitising and clamping, v2 migration, Reset to 0 |
| Zero-safety and extreme inputs | 23 | Every sample, zeroed state (CA and AU), every region, zero rates, negative returns, huge values, 100% sheltered, fixed budget, two-way mode: no NaN, Infinity or undefined anywhere in any result |
| Sync: Code.gs + client protocol | 25 | See section 3 |
| Assistant | 7 | Each suggested question is classified; answers quote the engine's figures exactly; well-formed for every sample and for zeroed inputs; unknown questions get an overview, not a number |

`node tests/run.js --json` also writes `tests/last-run.json`.

## 2. In-browser self-test (`src/ui/selftest.js`)

`index.html?selftest=1` drives the real app in the real page and then restores your stored data
exactly. It renders all 14 pages and every tab for:

- each sample household (Calgary, Toronto, Melbourne);
- every region in both countries, as a first-home buyer of a new build;
- an all-zero state in both countries (and checks Reset to 0 really zeroes every resettable number);
- hostile inputs — negative, astronomically large, text, NaN and Infinity in every numeric field;
- a home owner with an existing mortgage, 100% sheltered investments, two-way mode and a fixed budget.

For every render it checks: no runtime error; no `NaN`, `Infinity`, `undefined`, `null` or
`[object Object]` in the visible text; valid chart geometry; every button has a handler; every link
points to an existing page; every input is bound to a known field. It also checks: the report builds;
backup export → import is lossless and excludes sync credentials; invalid and v2 imports are sanitised
or migrated; a scenario named `<img src=x onerror=…>` is displayed as text; edits persist to
localStorage; editing an input updates results without rebuilding the form; the theme toggles; sync
refuses non-Apps-Script URLs; the Bank of Canada and ABS reply parsers work and treat an empty reply
as an error rather than zero.

## 3. Google Sheets sync

The real `Code.gs` runs inside an in-memory imitation of the Apps Script services (spreadsheet,
script properties, lock, content output), driven by the app's real client code with a stubbed network.
Covered: refusal before `setup`; token creation; wrong token and token prefix rejected; GET never
returns data; first push, pull round-trip, duplicate prevention, revisions, conflict detection, forced
overwrite with backup, 30-version retention, multi-cell storage of large backups, invalid payloads,
malformed requests, lock timeout, token rotation, corrupt stored data, spreadsheet-formula
neutralisation, detection of the old v2 script, login-page and offline errors, and refusal to send data
to any non-Apps-Script URL.

**Not covered:** the script has not been deployed to Google from this machine, so Google's hosting
behaviour (redirects, CORS on the published URL, quotas, how Sheets stores very long text) is
unverified. After deploying, use *Settings → Google Sheets sync → Test connection*, then push, edit a
value, push again, and pull on a second browser.

## 4. Live data

Both sources were called on 2026-12-17 with a browser-style `Origin` header and returned CORS
permission and valid data: Bank of Canada Valet (policy rate 2.75%, prime 4.95%, posted 5-year 6.19%,
CPI 2.4% y/y for November 2026) and ABS Data API (CPI 4.9% y/y for October 2026). The parsers are
tested against that reply shape. The in-app button itself was not clicked in an interactive browser.

## 5. Manual / visual review

Screenshots at 1440 px (all pages), 1000 px, 600 px and 520 px, light and dark, plus the report view
and a generated 3-page PDF. Problems found and fixed during review:

- Dividends were paid on the pre-growth value, so a 7% return compounded to about 6.99% (caught by the
  compounding tests).
- The early-repayment stress test let the shared budget fall after payoff, penalising the renter; the
  baseline budget is now kept and a test covers it.
- A housing path that cannot be funded today showed a flattering FI age; it is now marked "not fundable".
- Layout: dashboard tiles left a gap; wide tables squeezed the first column; phone layout stacked every
  tile in one column; the report's widest table overflowed.

## 6. Not tested

- Interactive browsers other than Chrome (Firefox, Safari, mobile browsers). Edge headless is blocked by
  policy on the development machine. The code uses only long-standing standard features, plus CSS
  `color-mix` (2023+ browsers).
- The print dialog itself and file pickers (cannot be driven headless). The report content and the
  import logic behind them are tested.
- Tax tables marked "Check" in `FINANCIAL_MODEL.md` — tests prove the arithmetic matches the table in the
  app, not that the table matches current law.
- Screen-reader behaviour. Controls are labelled and keyboard-reachable, but no assistive-technology
  session was run.
