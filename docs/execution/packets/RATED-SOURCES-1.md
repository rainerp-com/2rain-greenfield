# RATED-SOURCES-1 (P3) with BILLABLE-SOURCES-1: collect billable records; a price is a calculation, a rate table a lookup

Status: STOP (review fixes done and gates green in lane; orchestrator ruling 3, collapsing bindRatePlan into calculated quantities, is not built: it is a rewrite of the rate-plan rating engine, not a slice)
Branch `packet/RATED-SOURCES-1` from `origin/claude/batch-241` `fc2b52794`, continued (never rebased). Critical (money): drafts invoice amounts. No migration, no grant or permission change.
This lane owns RATED-SOURCES-1 and BILLABLE-SOURCES-1 (they land together: collect alone has no screen form or drafter entry). Surface rungs: 115 collect, 116 calculated price (`DOCGEN_RATED_SURFACE_READER`); no operation rung of its own.
Merged (never rebased): `packet/BILLABLE-SOURCES-1` tip `c2417c6b`, `packet/UNIVERSAL-CALCULATIONS-2` tip `056e3265` (BUILT; includes UNIVERSAL-CALCULATIONS-1), and another session's commits on this branch (`f92c16b`, `6b23930`).

## What a person gets
A "Collect billable" button on a draft invoice bills every open record of up to 8 record types you built (customer, currency, period, billable states), one line each: quantity × price, rounded once half-even to the cent, each record once. The price is a record's number, a linked record's number, or a **price formula** in the one formula language (+ − × ÷, min, max, round, if/else) over the record's numbers and up to 2 **lookups** in a rate table you keep as records: the row whose keys equal the record's (zone, sheet, customer...), with or without a band (largest start at or below the record's value). A band, zone, weight break or customer rate is a lookup, never a price kind.

## Orchestrator rulings (taken as given)
1. Price frozen at ISSUE: every press prices every candidate first; a draft line is drafted under its declaration and amount (`lineDigest`), so a re-press whose amount moved (rate row, linked price) withdraws and redrafts it. An issued row is never reviewed or withdrawn (R6; control `rated-issued-never-reprices`).
2. No third closed price kind: the band shape is gone. `price.kind: 'calculated'` = `NumberTerm` (the derived-total term, one schema via `numberTermSchema`, hoisted in `line-totals-schema.ts` without change of behaviour) + lookups, evaluated by `evaluateDerivedField`. The weekend rate, minimum days and Billable days are stored formulas; the customer discount is `[Client].[Discount percent]` read from the CUSTOMER record (UNIVERSAL-CALCULATIONS-2 link read), not typed on the rental (R1: 135.00 and 72.00).
3. NOT BUILT (the STOP). `bindRatePlan`'s two sources are not plain quantities: `agreedInterval` rates a schedule with pricing windows, advance/arrears timing and proration; `bookingPossession` reads booking hand-over/return evidence with early-return and minimum-term rules (`billing.ts`, `billing-quote.ts`, `billing-generate.ts`). The formula language reads one record's numbers and has no read over booking evidence, so "identical amounts" needs a design for evidence reads and schedules inside the language, in files another topic owns. Done instead: `collectProblem` refuses a collect source a rate plan or a Bill button already bills ("bill it one way"), so the two paths can never bill one record twice.
4. Rungs: UNIVERSAL-CALCULATIONS-1's `CALCULATION_OPERATION_READER` restored to 127 in its own files (an earlier lane commit had renumbered it to 129). On this branch 127 (linked move) and 128 (line pricing, UNIVERSAL-CALCULATIONS-2's link read) collide, so `reader-rung-registry` fails here: left to the integrator, as ruled.

## Review items → what changed
- RATED defect 1 (one table, two sources, first source's columns): lookup rows cached by `lookupReadKey` (table + value + band start + ordered table keys). R7 bills Express (Express per kg, keys Sheet, Zone) and Standard (Per kg, keys Zone, Sheet) from one table in one press: 150.00 and 50.00. Control `rated-read-shape-cache`.
- BILLABLE defect 1 / RATED L1 (archived draft strands records): every not-issued live row is looked up; a row on another invoice whose document is archived or no longer a draft, or whose line is archived, is withdrawn and released and its record collected here (as Bill and Generate). C6: archive draft A, draft B collects both, one live row each; restored A holds no line. Also a line archived by hand. Control `billable-collect-archived-releases`.
- R2-kill on consume-once (both reviews): C7 (BILLABLE) and R2 (RATED) issue first, then a second invoice must say "Nothing new". Kills pinned on those tests (`billable-collect-consume-once` + C7; `rated-collect-once` restored with an R2 kill; the other session had dropped it).
- Never another company's lines (BILLABLE): R8: another company's Visit linked to Acme is never collected (control `collect-source-in-company`). A linked price of another company cannot exist: the storage refuses the link (company-scoped foreign key, asserted in R8), so the join's company predicate is unreachable and has no genuine control; said here instead.
- `rated-table-in-company` amount kill: R3 seeds another company's band starting at 110; R3's 108.00 is the pinned kill.
- Missing "changed table does not reprice an issued invoice" control: `rated-issued-never-reprices` (issued rows treated like another draft's rows).
- collect with confirmation `none`: unit case + control `billable-collect-confirmed`.
- RATED L2 → ruling 1. L3, L4 (and BILLABLE L6): the preview says every live row counts whatever its state and a plain-number price is billed in the record's currency. L5: the "no rate" refusal adds "It is matched on “Z5”, “A”." L6 (and BILLABLE L4): one billing path per type (above). L7: unchanged (announced).
- BILLABLE L2: the preview says the press reads the chosen types, linked records and rate tables for the presser without checking that person's own read on them. L1 (prefix read grows), L3 (a billed record edited after issue gets no note), L5 (cents for every currency, the supply core's convention), L7 (a zero amount stays open): not changed, named here.
- Announce-themselves: 500-row cap and its refusal kept; merges named above; parity rows only added.

## Claims and controls (all run red in lane)
`test/evidence/RATED-SOURCES-1.expected-red.json`: `rated-band-edge-once`, `rated-table-in-company`, `rated-sheet-keys`, `rated-half-even-once`, `rated-read-shape-cache`, `rated-draft-reprices`, `rated-issued-never-reprices`, `rated-collect-once`. `test/evidence/BILLABLE-SOURCES-1.expected-red.json`: `billable-collect-consume-once`, `-void-releases`, `-customer-filter`, `-half-even`, `-archived-releases`, `-confirmed`, `collect-source-in-company`. Engines relied on, unchanged: open-item core (supplied rows, consume-once index, issue posts exactly the lines), ledger kernel, the formula evaluator.

## Gates (lane)
GATES_PLACEHOLDER

## Test it yourself
```
node --import tsx --test test/unit/rated-sources.test.ts test/unit/billable-sources-customize.test.ts
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/rated-sources.test.ts test/postgres/billable-sources.test.ts
```
Build "Freight rate" (Zone, Sheet, From weight, Per kg) with rows Z1/A from 0 at 1.20 and from 100 at 0.90, and "Shipment" (Zone, Sheet, Weight, a date, a customer link, Done). Give your Client a "Discount percent". On the invoice type, Customize → "Collect billable records onto Invoice": Shipment, price "A price formula", Look up "Rate table Freight rate: Per kg", band starts at "From weight", match Zone and Sheet, formula `[Per kg of Freight rate]`. Approve, publish. A draft invoice with a period: press → a 100 kg shipment is 90.00. Change the 100 row to 5.00 and press again: the draft shows 500.00. Issue it, change the row to 7.00: the issued invoice stays 500.00. Asking the assistant for the same button drafts the same change.

## Decisions
- A lookup is a declared input of the formula (read by its value field), not a new term in `DerivedTerm`: the language and its evaluator are reused unchanged, and no other packet's switch over terms is touched. Stored formulas with lookups are a follow-up.
- A price formula is carried to 12 places, then the amount is rounded once (exact for every price without a division).
- Follow-ups: graduated tiers, lookups in stored formulas, a state filter on rate rows, more than 2 lookups in the form, ruling 3.
