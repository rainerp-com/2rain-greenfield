# ACCT-DOC-BASELINE — the built-in money engine's figures for the 235.20 sale and 134.40 bill, pinned to the cent

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)
Tests only; no production code, no migration, no rung, no Critical path. Base `origin/packet/TRAIN-3` (5ea65f0fd).
Charter: ACCT-DOC-POSTING design read, build order wave 1 and amendment 17 (X35 predecessor/successor comparison). Stops: none.

## Claims
1. `test/helpers/acct-doc-baseline.ts` is the shared fixture ACCT-DOC-RECEIVABLES and ACCT-DOC-PAYABLES import: every figure
   the settlement executor (built-in Sales and Purchasing) produces today for X35's two journeys, plus X35's successor
   figures and the named list of intended differences.
2. `test/postgres/acct-doc-baseline.test.ts` drives both journeys on the shipped release through the governed operations and
   asserts each pinned figure: line amount and per-line tax, document subtotal/charges/tax/total/paid/credited/balance and
   state after every step, the INV-/PAY-/CM-/BILL- numbering, Net 30 due dates, the refusals (payment one cent over the
   balance; supplier total one cent off), the customer's credit position (statement figures), three-way match, landed
   value per receipt portion, and that no ledger, open-item or document-tax row is written (nine `platform.*` tables).
3. `test/unit/acct-doc-baseline.test.ts` proves the pinned figures follow the legacy amount rules (`commercial-amounts.ts`)
   and compares them with X35's successor: equal document totals and open balances; the one figure that moves (three-dime
   rounding 0.33 -> 0.32) and the four kinds of change (books, tax split, rounding, credit) are named.

## Pinned figures (legacy engine, CAD, combined 12% = GST 5% + BC PST 7%)
- Sale lines: 2 x 50.00 less 10% = 90.00 tax 10.80; 1 x 80.00 = 80.00 tax 9.60; 1 x 40.00 = 40.00 tax 4.80.
- Invoice: subtotal 210.00, charges 0.00, tax 25.20, total 235.20, balance 235.20 (open); due +30 days.
- Credit position at release: open 0.00, on order 235.20, "No limit".
- Pay 100.00 -> paid 100.00, balance 135.20 (partially_paid). Credit 22.40 (one amount, no lines/tax) -> credited 22.40,
  applied 122.40, balance 112.80. Payment of 112.81 refused RECEIVABLES_AMOUNT_EXCEEDS_BALANCE, nothing changes.
- Credit position after: open 112.80, on order 0.00. Order to invoice: 0.
- Three 0.10 lines at 5%: tax 0.01 each, invoice tax 0.03, total 0.33 (per-line rounding).
- Bill lines: 8 x 10.00 = 80.00 tax 9.60; 2 x 10.00 = 20.00 tax 2.40; freight 20.00 tax 2.40.
- Bill: subtotal 100.00, charges 20.00, tax 14.40, total 134.40 (open); supplier total 134.39 refused
  PAYABLES_SUPPLIER_TOTAL_MISMATCH, 134.40 posts; due +30 days; both lines Matched (8/8, 2/2, to bill 0).
- Pay 50.00 -> paid 50.00, balance 84.40 (partially_paid); 84.41 refused PAYABLES_AMOUNT_EXCEEDS_BALANCE.
- Landed value: CAD 96.00 (8 on hand) and CAD 24.00 (2 on hand), average CAD 12 each.
- Books: 0 rows written to ledger_entries, ledger_lines, ledger_balances, open_item_post_dispositions,
  open_item_issued_numbers and the four document_tax_* tables.

## Decisions
- One fixture boot runs both journeys (about 48 s locally); estimate 100 s in postgres-64 (270 + 100, under the 480 budget).
- The 12% combined code is created as a tenant `tax_code` record, as `seed.ts` seeds it; the bill items are fresh so landed
  value reads per receipt portion; the item's CAD price is lowered to 0.10 before the dime order (price floor).
- Pinned amounts are display strings; operation inputs strip trailing zeros (exact decimals are canonical).
- Statement/aging: the built-in engine has no statement or aging read; its statement figures are the party credit position
  (open balance, on order), which is pinned. Customer statements read the open-item core and are out of this baseline.

## Controls
- Mutating one pinned figure (`landed[1].inventory_value` 24.00 -> 24.01) turned the PostgreSQL test red with that diff; reverted.

## Gates
- typecheck, eslint and prettier on the changed files: green. `node scripts/regen-shared.mjs --check`: current.
- PostgreSQL file via the sandbox recipe: 1/1 pass. `test/unit/acct-doc-baseline.test.ts`: 4/4 pass.
- test:unit: 15 failures, all in customization-board, date-time-field, line-logical-field and logical-field, which fail the
  same way on the untouched base 5ea65f0fd in this sandbox; not caused by this packet.
- test-reachability: shard budget checks green; one lock-deadline timing test red in this sandbox (pre-existing, timing).
- check-records: exit 0; no claim finding for this packet; one build-mode warning that the charter's line-4 form
  `CI tier: full (pending)` differs from the checker's `CI tier: pending full` (kept as chartered; same 21 findings as base).
- Full CI: not dispatched (rides a train).

## Test it yourself
`node --import tsx --test test/unit/acct-doc-baseline.test.ts` (4 pass, no database).
`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/acct-doc-baseline.test.ts` (1 pass, about a minute).
Change any figure in `test/helpers/acct-doc-baseline.ts` and both go red naming it.

## Filed
- None.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1", "packet": "ACCT-DOC-BASELINE",
  "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964", "head": "792c4d09894d7cb56e97a14417f5ec4bfa6e04eb",
  "changedPaths": [
    "package.json", "test/architecture/repository-hygiene.test.ts", "test/helpers/acct-doc-baseline.ts",
    "test/helpers/reachability-producers.ts", "test/postgres/acct-doc-baseline.test.ts", "test/unit/acct-doc-baseline.test.ts"
  ],
  "symbols": [{"path": "test/helpers/acct-doc-baseline.ts", "name": "SALE_BASELINE"}, {"path": "test/helpers/acct-doc-baseline.ts", "name": "BILL_BASELINE"}, {"path": "test/helpers/acct-doc-baseline.ts", "name": "DIMES_BASELINE"}, {"path": "test/helpers/acct-doc-baseline.ts", "name": "INTENDED_DIFFERENCES"}]
}
```
