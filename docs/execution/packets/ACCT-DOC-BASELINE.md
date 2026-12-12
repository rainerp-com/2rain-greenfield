# ACCT-DOC-BASELINE — the built-in money engine's figures for the 235.20 sale and 134.40 bill, pinned to the cent

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48909055567
Tests only; no production code, no migration, no rung, no Critical path. Base `origin/packet/TRAIN-3` (5ea65f0fd).
Charter: ACCT-DOC-POSTING design read, build order wave 1 and amendment 17 (X35 predecessor/successor comparison). Stops: none.

## Claims
1. `test/helpers/acct-doc-baseline.ts` is the shared fixture ACCT-DOC-RECEIVABLES and ACCT-DOC-PAYABLES import: the settlement
   executor's figures for X35's sale and bill journeys (documents, lines, refusals, credit position, three-way match, cost of goods
   and margin, landed value, a voided bill), X35's successor figures and the six named intended differences.
2. `test/postgres/acct-doc-baseline.test.ts` drives the shipped release through the governed operations, in five subtests (sale,
   dimes, bill, void, books), and compares every observed figure in SALE/DIMES/BILL/VOID_BASELINE with what the engine stored or
   read back, and that none of fourteen ledger, open-item and document-tax tables gains a row.
3. `test/unit/acct-doc-baseline.test.ts` re-derives each amount with `commercial-amounts.ts`, derives every SUCCESSOR_TARGET
   figure with `taxOn` (5% / 7% of 210.00, 20.00, 0.30, 120.00) and ties each journal leg to its component, and pins the fields
   the PostgreSQL test only feeds in (12% code, receipt cost, Net 30, states, refusal codes, all six differences).

## Pinned figures (legacy engine, CAD, combined 12% = GST 5% + BC PST 7%)
- Sale lines: 2 x 50.00 less 10% = 90.00 tax 10.80; 1 x 80.00 = 80.00 tax 9.60; 1 x 40.00 = 40.00 tax 4.80.
- Invoice: subtotal 210.00, charges 0.00, tax 25.20, total 235.20 (open); due +30 days. Sold item received at 25.00:
  cost of goods CAD 100.00, product margin CAD 110.00 (before charges and tax), fully valued, on invoice and order.
- Credit at release: open 0.00, on order 235.20, "No limit". Pay 100.00 -> balance 135.20; credit 22.40 -> 112.80;
  112.81 refused RECEIVABLES_AMOUNT_EXCEEDS_BALANCE. After: open 112.80, on order 0.00, to invoice 0.
- Three 0.10 lines at 5%: tax 0.01 each, invoice tax 0.03, total 0.33 (per-line rounding).
- Bill: 80.00 + 20.00 goods, 20.00 freight, tax 14.40, total 134.40; 134.39 refused PAYABLES_SUPPLIER_TOTAL_MISMATCH;
  matched 8/8, 2/2; pay 50.00 -> 84.40; 84.41 refused PAYABLES_AMOUNT_EXCEEDS_BALANCE; landed CAD 96.00 / CAD 24.00.
- Void: three 1 x 10.00 portions + 20.00 freight = 56.00. While live each shows CAD 16.67 (average 16.666667): exact
  thirds, rounded only on display, so the shown values add to 50.01 and no portion takes the remainder cent. Voided:
  balance 0.00, figures kept, to bill 1 each ("Received, not billed"), landed back to CAD 10.00 each.
- Books: no row added to ledger_entries/lines/balances/entry_counters, open_item_post_dispositions/issued_numbers/
  number_counters/supplied_lines/approval_grants, document_tax_assessments/lines/line_components/component_totals/withdrawals.

## Decisions
- One fixture boot runs both journeys (about 55 s locally); estimate 100 s in postgres-64 (under the 480 budget).
- The 12% combined code is a tenant `tax_code` record, as `seed.ts` seeds it; bill and sale items are fresh so landed
  value and margin read per portion; the seeded item's CAD price is lowered to 0.10 before the dime order (price floor).
- Margin uses a fresh item received at 25.00 (the seeded item carries unvalued stock, which withholds margin).
- Statement/aging: the built-in engine has no statement read; its statement figures are the party credit position.

## Controls
`test/evidence/ACCT-DOC-BASELINE.expected-red.json`, run with `test/helpers/expected-red.mjs run` at 33d305d4: `OK (5 expected red(s) reproduced and restored)`;
  each entry passed clean first (12 / 6 / 6 / 6 / 6 passing) and killed exactly its declared tests (3 / 2 / 2 / 1 / 1).
- half-down (`commercial-amounts.ts` `>=` -> `>`): engine dimes tax 0.00; unit dimes line 0.00; successor 0.01 != 0.02.
- charge tax dropped: the supplier-total refusal names the computed 132.00 (tax 12.00), and 53.60 on the void bill.
- `amount > balance + 1n`: the 112.81 and 84.41 payments are accepted; both subtests red by name.
- `stated !== total` -> `false`: 134.39 is accepted.
- Ledger row mid-journey: the fixture writes ledger_companies + ledger_entry_counters as the database owner before each
  customer payment ($1 bound and referenced); books red on ledger_entry_counters. No production path can write these
  tables without an open-item grant (tried: module role lacks table rights; `open_item_supply_lines` -> supplyUnbound).

## Gates
- typecheck, eslint, prettier on the changed files: green. `node scripts/regen-shared.mjs`: nothing to regenerate.
- PostgreSQL file via the sandbox recipe: 1 test, 5 subtests pass. Unit file: 6/6 pass.
- test:unit: 1443/1464 pass; 21 fail in ten files (customization, customization-board, calculated-display, date-time-field,
  derived-chains, filtered-aggregates, line-logical-field, line-totals, logical-field, rollups-nested). None loads a file
  this branch changes (`git diff --name-only 5ea65f0fd HEAD` lists only this packet's tests, the manifest, the test lists
  and the record); a base worktree could not resolve workspace packages, so no base run (review 8, partly open).
- Full CI: not dispatched (rides a train); no PR run URL, so not queue-eligible until one is attached (review 8).

## Test it yourself
`node --import tsx --test test/unit/acct-doc-baseline.test.ts` (6 pass, no database).
`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/acct-doc-baseline.test.ts` (5 subtests, about a minute).
`PATH=/tmp/fakebin:$PATH node test/helpers/expected-red.mjs run acct-doc-baseline-half-down` (one control, ~2 min).

## Filed
- None.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1", "packet": "ACCT-DOC-BASELINE",
  "base": "5ea65f0fd7e49eeb23b5e5fc263450df9d069964", "head": "33d305d485352a15d2216951316c1240026299fa",
  "changedPaths": [
    "package.json", "test/architecture/repository-hygiene.test.ts", "test/evidence/ACCT-DOC-BASELINE.expected-red.json",
    "test/helpers/acct-doc-baseline.ts", "test/helpers/reachability-producers.ts", "test/postgres/acct-doc-baseline.test.ts",
    "test/unit/acct-doc-baseline.test.ts"
  ],
  "symbols": [{"path": "test/helpers/acct-doc-baseline.ts", "name": "SALE_BASELINE"}, {"path": "test/helpers/acct-doc-baseline.ts", "name": "BILL_BASELINE"}, {"path": "test/helpers/acct-doc-baseline.ts", "name": "DIMES_BASELINE"}, {"path": "test/helpers/acct-doc-baseline.ts", "name": "VOID_BASELINE"}, {"path": "test/helpers/acct-doc-baseline.ts", "name": "INTENDED_DIFFERENCES"}]
}
```
