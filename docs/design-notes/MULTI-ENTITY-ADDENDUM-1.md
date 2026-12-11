# MULTI-ENTITY · Addendum 1 — ME-5..ME-8 reconciled with GL-CLOSE-FX

Docs only, 2026-12-11. Status: written; design read owed (gate 20e). Amends [MULTI-ENTITY.md](MULTI-ENTITY.md) §3.4-3.5, §6-8
for ME-5..ME-8 only; ME-1..ME-4 are unchanged. Inputs: MULTI-ENTITY design read + ruling + owner addendum (`665ebb8d`),
GL-CLOSE-FX note, read (amendments 1-30), ruling and owner addendum (`e229ad80`, **D1 signed 2026-12-11**), ACCT-DOC-POSTING
read + ruling (`ec3ea790`), branches ME-1a (`bd2ec42a`), X5-DOCGEN-2 (`73840093`), X5-DOCGEN-3 (`955108b4`, STOP).
Where this page and MULTI-ENTITY.md differ, this page wins; where it and a ruled GL-CLOSE-FX amendment differ, the
amendment wins and this page is wrong.

## 1. Who owns what (one owner each)

| Concern | Owner | Rule for ME-5..ME-8 |
| --- | --- | --- |
| Home currency column, freeze, refusal | **ME-1a** (`0141_ledger_home_currency.sql` on its branch; `ledger.homeCurrencyFrozen`) | FX-1 consumes it and adds no column and no `homeCurrencyFixed` (FX amendment 9, ME amendment 2). |
| Transaction → home conversion, home amount per line, home balances | **FX-1** (writer, kernel slot) | ME reads `home_amount` / `home_*_total`; never re-converts a transaction amount. |
| Rate table, lookup, staleness, row ID | **FX-RATES** (FX amendments 12-13) | ME adds no rate table, no rate kind column. A missing rate is never 1; a stale one refuses (`ledger.rateStale`). |
| Rate freeze on a document; tax home amounts; realised gain/loss | **FX-3a** (manual) / **FX-3b** (open items) | The mirror posts through B's ordinary issue, so B's freeze is FX-3b's, unchanged (§2). |
| Revaluation of monetary balances inside one company | **FX-4** | Consolidation never revalues; it reads FX-4's "revaluation current" check (§4). |
| Home unit on TB / P&L / BS | **FX-READ** via ACCT-STATEMENTS-1's `unit` seam | ME-7/ME-8 are variants on the same inquiry block (ME amendment 11), not bespoke reads. |
| Translation home → presentation currency, CTA, eliminations | **ME-8** (and ME-7 for same currency) | A read only; posts nothing (D4: eliminations computed at read). |

Translation is a read over home balances: a subsidiary's own foreign transactions reach its home currency through FX-1,
FX-3 and FX-4 first; ME-8 then moves one currency per company (its home) into one presentation currency.

**Rates for translation.** Presentation currency P = the home currency of the scope's named parent company (a required
`parentCompany` argument, member of the scope; no free P in v1). Rows are FX-RATES rows from the parent's scope (company
rows, else tenant-wide), `from` = subsidiary home, `to` = P; no cross rate is ever derived (EUR→USD via CAD refuses
`consolidation.rateMissing`). The report pins every row ID it used and returns them with the figures.
- **Closing** = FX-RATES lookup on the as-of date (latest on or before, staleness rule applies).
- **Monthly average** (Recommended, provisional until the accountant answers D9): arithmetic mean of the parent's
  default-source rows dated in that month, exact numeric, half-even to the table's 12 places; zero rows refuses. If
  the accountant wants a published average instead, it is an FX-RATES row with its own source id (for example
  `bankOfCanada.monthlyAverage`) dated the month's last day: an owner setting picks the source; no schema change.
- **Historical** (equity: owner equity, opening balance): the monthly average of the month the line posted.
  Retained earnings = the translated P&L of every prior month (computed, as prior earnings are today); past the
  LEDGER-REPORTS-1 budget the read answers "narrow", never truncates.
- **Rounding**: each (company, account) row half-even to P's minor unit; the remainder that balances the statement is
  the one CTA row. The CTA is tested against an independent BigInt oracle (net assets at closing − equity at
  historical − translated P&L, same per-row rounding), never against the plug itself.

## 2. Intercompany mirrors in two currencies (FX-3)

Document currency D is chosen on A's document. Both sides carry D's amounts; each side converts to its own home.
1. **A issues** (FX-3b): A's rate D→A-home frozen at A's issue; A's lines tagged; one entry in A (R4 holds).
2. **The mirror** is created in the same transaction as a pending draft in B (no ledger write in B): D, amounts, tax
   components, date and A's number (as B's supplier reference) frozen. No rate is stored on the draft.
3. **B confirms**: B's ordinary issue freezes B's rate D→B-home on B's accounting date (the frozen date; or B's first
   open day when that month is closed: the owner decision, shown as in transit). The rate shown at Ready is rechecked
   at Post (`ledger.previewChanged`). One entry in B. The tag goes on B's eliminable lines (§3).
4. **v1 limit**: D must be A's home or B's home, so one side is always at rate 1. A third currency refuses
   `intercompany.currencyUnsupported` (lifting it is a later ruling, no schema change).
5. **Settlement** is an ordinary payment in each company; realised gain/loss is a line of that settlement entry
   (FX amendment 18). No batch writer (ACCT-DOC amendment 8); nothing posts in two companies in one transaction.
6. **Void** copies stored amounts, home amounts, rate and tag (FX amendment 14, ME amendment 13), after the
   relationship is switched off too. Lock order: pair row first, then the ordinary issue/void order (ME amendment 16).
7. **Who unlocks it.** ME-6b ships same-currency only: D ≠ B's home refuses by name. FX-3b, when it lands after ME-6b,
   lifts that refusal and carries the two-currency reds (the FX amendment 14 pattern: the later packet owns every
   mirror path on main). If FX-3b lands first, ME-6b carries them.
   Reds: A CAD, B USD, D = USD 1,000.00, A at 1.35, B at 1.36 → A 1,350.00 CAD Dr, B 1,000.00 USD Cr, each B home
   amount at B's frozen rate; void of either side at a later table rate changes no home amount; double confirm posts once.
8. **`ledger_ic_balances`** (ME-5) carries D, the D totals and the home totals (FX-1 exists by then).

## 3. Fixes from the MULTI-ENTITY read

- **Double elimination.** Eliminate each **unordered** pair {X, Y} (X < Y by company id) once: remove X's lines tagged
  Y and Y's lines tagged X together; the net is the pair's residual. Residual has two named rows, never absorbed
  into CTA (MR-5): **Intercompany difference: amount** (the pair's D totals differ: a real mismatch) and
  **Intercompany difference: exchange** (D totals agree but the two halves translate differently, for example A's
  1.35 revenue vs B's expense at the 1.36 average). Where the exchange row belongs on the statement is the accountant's
  (D9). Reds: three companies A, B, C, three pairs, each eliminated exactly once; consolidated = Σ company
  statements − eliminations (identity); an ordered-pair loop turns the three-company red.
- **Non-recoverable tax.** Tag only the eliminable amount. When the open-item plan folds non-recoverable tax (PST)
  into an expense leg, it splits that leg into two lines on the same account and dimension set: the mirrored net
  (tagged) and the non-recoverable tax (untagged, a real group cost paid to a government). Split in D before
  conversion; each line converts half-even on its own. Red: A 1,000.00 revenue, B 1,000.00 + 70.00 PST → IC difference
  0.00 and consolidated expense 70.00. Recoverable tax legs stay untagged (O4).
- **Goods held in stock.** Out of scope, by name. A mirror line that moves stock in a stock-accounting B is refused by
  ACCT-DOC's stock-bill guard (amendment 9); the mirror refuses first with `intercompany.stockLine`. Unrealised
  profit is never eliminated in v1 and the report says so in its coverage line.

## 4. Gates (ME read amendment 20) and the ones this reconciliation adds

| Gate | State 2026-12-11 | Holds |
| --- | --- | --- |
| a. Owner answer on GL-CLOSE-FX D1 | **Met** (signed; ADR-0093 amendment owed by a docs lane before any FX merge) | all |
| b. FX-1 landed on ME-1a's column | Open: ME-1a built on its branch, not landed; FX-1 waits for REVERSE-1, ME-3a | ME-5..8 |
| c. Accountant: D9 translation method; mirror tax (closely-related election, cross-province PST) | Open (asked) | D9 → ME-8; tax → ME-6b |
| d. One line in the plan or ADR-0015: intercompany and consolidation now in scope (overrides plan:510) | Open; Recommended: the ADR-0093/D1 docs lane carries it | ME-5..8 |
| e. This addendum read | Owed | ME-5..8 |
| f. X5-DOCGEN-2 on main and the built-in target design read (X5-DOCGEN-3 STOP) | Open | ME-6a |
| g. ACCT-DOC-PAYABLES (S2) landed: the built-in bill posts through the core; supplier-reference uniqueness (X13) | Open | ME-6a |
| h. Statements mounted after S2 and a zero S0 count (ACCT-DOC amendment 10; replaces "after S3") | Open | ME-7/ME-8 mount only; build is not held |

ME-8 does not wait for FX-4 to land: it withholds the whole report, naming company and month
(`consolidation.revaluationNotCurrent`), when a company in scope holds a non-home balance on a revaluing account and
FX-4's "revaluation current" check is absent or failing. A company with only home-currency balances translates without it.

## 5. Corrected waves (ME-5..ME-8 against the FX waves)

Kernel-slot chain (one writer queue, ME amendment 19 as corrected by the FX owner addendum):
ME-3a → REVERSE-1 → FX-1 → **ME-5** → FX-3a → FX-3b → FX-4. Open-item chain: ACCT-DOC-CORE → ME-3b →
ACCT-DOC-RECEIVABLES → ACCT-DOC-PAYABLES → **ME-6a → ME-6b** → FX-3b. Books mount: landings one at a time.

| ME wave | Packet | Lands after | Beside FX wave | Gates |
| --- | --- | --- | --- | --- |
| 3 | **ME-5 IC-TAG** (tag, relationships, `ledger_ic_balances` with D and home totals, manual IC journals) | FX-1 (kernel slot, before FX-3a) | FX W2 end / W3 | a, b, d, e |
| 4 | **ME-6a IC-MIRROR-DECLARE** (X5 target-company rule, pairs table, pending draft once) | ME-5, ME-2a, ACCT-DOC-PAYABLES | FX W3 (parallel build with FX-READ, FX-2, FX-3a) | + f, g |
| 4 | **ME-6b IC-MIRROR-CONFIRM** (confirm in B, frozen fields, void, tax split; same currency only) | ME-6a; before FX-3b on `open_item_post` | FX W3 | + c (tax) |
| 5 | FX-3b carries the two-currency mirror unlock and reds (§2.7) | ME-6b | FX W4 | (FX gates) |
| 5 | **ME-7 CONSOLIDATE** (same presentation currency, unordered-pair elimination, two residual rows) | ME-6b, FX-READ, ACCT-STATEMENTS-1 | FX W4 (read, parallel with FX-3b) | + h to mount |
| 6 | **ME-8 CONSOLIDATE-FX** (translation, CTA oracle, rate pins, revaluation-current withhold) | ME-7, FX-RATES, FX-READ | FX W5 (parallel with FX-4) | + c (D9), h to mount |

Each packet keeps ME amendment 1 (single-company byte-identity control, compile timings, shard estimate,
capability-children.ts). New refusals: `intercompany.currencyUnsupported`, `intercompany.stockLine`,
`consolidation.revaluationNotCurrent`. New reds beyond MR-1..MR-9: three-company single elimination (MR-10), PST
split (MR-11), two-currency mirror void at the original rates (MR-12), CTA against the oracle (MR-13).
About five lane-days for ME-5..ME-8 (ME-6 is two); calendar paced by FX-1, ACCT-DOC-PAYABLES and the accountant.
