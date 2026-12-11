# X5-DOCGEN-2 — Bill: a record's lines billed once onto a taxed invoice, fenced, posted by issue

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48526521766

Cloud lane, 2026-12-10, `packet/X5-DOCGEN-2`, `origin/main` merged at `931bf915`. Design `docs/design-notes/X5-DOCGEN.md`
§8 row 2. Tier Critical: migration `0141_open_item_consumed_once.sql`, the core reader, the issue fence,
`engines.manifest.json`. Surface reader rung `DOCGEN_BILL_SURFACE_READER` 107. PostgreSQL shard 78. Stops: none.

## Claims

1. `declareDocumentGeneration` with target `bill` applies (S36b accepted): a dedicated grant copied from the invoice's
   `_create`, a `humanRequired` action reading back the source (D3, D7), the invoice's name and line number relaxed by
   `relaxDraftedDocumentFields` (moved out of `bindRatePlan`, Billing unchanged, W4), one binder for apply and compiler.
2. One press drafts every live line as a supplied line: role per line (A2), tax code (X1), copied cells (A11), earned
   day from a line or header date or the press day (A1), `consume_once`, header fence (customer link, stored currency,
   company, header earned day, header tax code, up to 4 declared fields; N4) and hold states (N5).
3. The review withdraws stale rows (line revision, fence cell, declaration digest N3, invoice line edited) and gone lines
   (A4); outside the hold states it withdraws; issued lines are named, never re-drafted (A3). A press always commits its
   withdrawals (N2); zero or blank amounts are skipped and named, negative refuses (N6).
4. Core (0138): `consume_once` + partial unique index over draft and issued rows (A6, door 3), `header_fence`, `hold`,
   `declaration_digest`; readers by supply-key prefix and by source record (A7, W2c); issue refuses
   `openItem.lineSourceChanged` on a moved fence cell or a source outside its hold states.
5. The `invoiced` operand (A7): `lines.lock: notOnInvoice | notIssued` refuses update and archive of a billed line in the
   write's transaction after PARTS's line-stock guard (§9.1); a feeder adds a line for a difference (N7).
6. Posting end to end: issue posts Cr revenue 85.00, Cr other income 135.00, Cr GST 11.00, Dr receivable 231.00 (D6).

## Decisions

- No gathering: a press joins a live draft holding this source's rows (same customer, currency, company), else a new one.
- Customize lines are editable only in the first state (cases bill in Open); the source state is read from the column
  its moves write (`sourceStateFieldId`), also for slice 1's gate.
- Confirmation grant binds input, release, principal; Issue confirms total and line set (ruling ii). Press answers
  `capabilityResult` `{documentId, drafted, withdrawn, notes}`. `docgen1-bill-accepted` retired.
- Ruling iii: a record's company cannot change after create: update and move SQL assign only canonical field columns
  (`columnAssignments`); the company column is set at create and is a predicate after. The `$company` cell stays fenced.

## Controls

`test/evidence/X5-DOCGEN-2.expected-red.json` (15): consume-once index (D4), line revision (D5), role per line (D6), gone
lines (D15), withdraw committed (D15b), earned day (D17), header fence and hold (D18), invoiced lock both branches and
`notOnInvoice` (A7), header tax fence, fixed currency, `humanRequired` on apply and in the binder (D7), amount (D11).

## Gates

- Local (Node 22.23.5, PostgreSQL 16, docker shim): tsc (both), eslint, prettier, unit 1403/1403; `docgen-bill` 18/18;
  `check-schema` PASS (138); all 15 controls red for their declared kills and restored, after the renumber to 0138.
- Full CI: run 48526521766 on `54ec121a` (fix round 1): success.

## Test it yourself

1. `corepack pnpm --filter @north-star/api dev:reset`, `corepack pnpm dev`. In Customize draft `docgenBillTypes()`,
   `docgenBillPosting()` and `billWorkOrder()` (`test/helpers/docgen-fixture.ts`); approve and activate each. The
   preview reads “Bill work order” on “Work order” … a line on an “Invoice” … posting role by the line's “Kind” (Parts →
   Revenue, Labour → Other income), tax TEST-GST … until the “Client”, “Currency”, company and “PO number” … changes.
2. Work order RP-4 for Acme in CAD: Hose 85.00 Parts, Labour 135.00 Labour, Done on yesterday; Finish it.
3. On RP-4: More → Custom actions → Bill work order, confirm: one draft Invoice with Hose 85.00 (Revenue) and Labour
   135.00 (Other income), TEST-GST. Press again: "Nothing new to bill on RP-4."
4. Date the invoice, Issue at 231.00: Dr receivable 231.00 / Cr revenue 85.00 / Cr other income 135.00 / Cr GST 11.00.

## Fix round 1 (review FIX; orchestrator rulings)

- MONEY tax: a header tax code is a fence cell (`billFenceKeys`); RP-15 re-drafts under the new code. MONEY currency: a
  fixed-currency amount bills only in its code. N2: a code outside the catalog grammar is a named per-line refusal.
- Merge gate: `db/schema.snapshot.json` for 0138 (CI catalog order, `fb7016d7`) plus this round's reader; the replay
  snapshot regenerated unchanged (it captures `north_star_module` only).
- PostgreSQL: concurrent presses, press after void, negative amount, customer link, `$company`, header tax, archive of an
  issued line, `notOnInvoice` with ruling i (archive the invoice line → edit → press drafts the new amount); exactly four
  legs. Ruling i: the guard skips a draft row whose invoice line or invoice is archived. Wording: company and header
  cells in the preview, a/an, the gate names state and remedy, a malformed amount says what is wrong.

## Owed

- D16 on PostgreSQL; the lock with a declared `lineStock` in one case; TIME-CLOCK slice 6; slices 3, 4; a read (Critical).
- A `supply_key` prefix index (the prefix reader scans the supplier index); a per-row fence-cell cache at issue;
  company-less source line reads (the header read is company-scoped). State words derive from Customize state IDs.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X5-DOCGEN-2","base":"931bf915821b857dbbb973df0be6e1b4deb64cfd","head":"53bf038938e27ca4b6621715df3586d548d24cf5","changedPaths":[".github/workflows/ci.yml","db/migrations/0141_open_item_consumed_once.sql","db/schema.snapshot.json","docs/execution/packets/X5-DOCGEN-2.md","package.json","packages/canonical-model/src/document-generation-schema.ts","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/billing-binding.ts","packages/customization/src/apply/document-generation.ts","packages/customization/src/document-generation.ts","packages/customization/src/render.ts","packages/postgres-provider/src/docgen-bill.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/docgen-invoiced-guard.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/open-item-capability-executor.ts","scripts/run-matrix.sh","test/architecture/engines.manifest.json","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/X5-DOCGEN-1.expected-red.json","test/evidence/X5-DOCGEN-2.expected-red.json","test/fixtures/g2/language-conformance/decisions/X5-DOCGEN-2.json","test/helpers/docgen-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/docgen-bill.test.ts","test/unit/docgen-bill-customize.test.ts","test/unit/docgen-customize.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/docgen-bill.ts","name":"executeBill"},{"path":"packages/postgres-provider/src/docgen-invoiced-guard.ts","name":"requireNotInvoiced"},{"path":"packages/canonical-model/src/document-generation.ts","name":"billDeclarationDigest"},{"path":"packages/canonical-model/src/document-generation.ts","name":"DOCGEN_BILL_SURFACE_READER"},{"path":"packages/customization/src/apply/billing-binding.ts","name":"relaxDraftedDocumentFields"},{"path":"packages/postgres-provider/src/docgen-invoiced-guard.ts","name":"liveOnInvoice"}]}
```
