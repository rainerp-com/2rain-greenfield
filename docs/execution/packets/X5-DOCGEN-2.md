# X5-DOCGEN-2 — Bill: a record's lines billed once onto a taxed invoice, fenced, posted by issue

Status: IN PROGRESS
CI tier: pending full

Cloud lane, 2026-12-10, `packet/X5-DOCGEN-2` from `origin/main` `506750fd` (BILLING-BINDINGS-1B part 1 and 1B2 merged:
`relaxNotNull` is on main, so W4 holds for a published invoice type). Design `docs/design-notes/X5-DOCGEN.md` §8 row 2.
Tier Critical: migration `0139_open_item_consumed_once.sql` (number assigned by the orchestrator), the core reader,
the issue fence, `engines.manifest.json`. Surface reader rung `DOCGEN_BILL_SURFACE_READER` 107 (renumber-rungs).
PostgreSQL shard 78 (76, 77 reserved gaps). Labour: route 1 (§9.2). Stops taken: none.

## Claims

1. `declareDocumentGeneration` with target `bill` applies (S36b accepted): a dedicated grant copied from the invoice's
   `_create`, a `humanRequired` action reading back the source (D3, D7), the invoice's name and line number relaxed by
   `relaxDraftedDocumentFields` (moved out of `bindRatePlan`, Billing unchanged, W4), one binder for apply and compiler.
2. One press drafts every live line as a supplied line: role per line from a choice (A2), tax code (X1), copied cells
   (A11, `SuppliedLine.cells`), earned day from a line or header date or the press day (A1), `consume_once`, header
   fence (customer link, stored currency, company, header earned day, up to 4 declared fields; N4) and hold states (N5).
3. The review withdraws stale rows (line revision, fence cell, declaration digest N3, invoice line edited) and gone lines
   (A4); outside the hold states it withdraws; issued lines are named, never re-drafted (A3). A press always commits its
   withdrawals (N2); zero or blank amounts are skipped and named, negative refuses (N6).
4. Core (0139): `consume_once` + partial unique index over draft and issued rows (A6, door 3), `header_fence`, `hold`,
   `declaration_digest`; readers by supply-key prefix and by source record (A7, W2c); issue refuses
   `openItem.lineSourceChanged` on a moved fence cell or a source outside its hold states.
5. The `invoiced` operand (A7): `lines.lock: notOnInvoice | notIssued` refuses update and archive of a billed line,
   run in the write's transaction right after PARTS's line-stock guard (both must pass; §9.1). Feeding rule (N7):
   a feeder adds a line for a difference; the lock refuses restating an issued line.
6. Posting end to end: issue posts Cr revenue 85.00, Cr other income 135.00, Cr GST 11.00, Dr receivable 231.00 (D6).

## Decisions

- Slice 2 has no gathering: a press drafts onto a live draft holding this source's rows for the same customer, currency
  and company, else a new draft. `gatherFrom` is refused by name (slice 3).
- D15b is shown with the Kind blanked (N2 scenario 1); its counterparty variant needs gathering (slice 3). D18's
  "customer changed" is shown with the stored currency (also always fenced): a Customize update cannot change a link.
- A Customize line table is editable only in its record's first state, so cases that edit after billing bill in Open
  (gate Open+Done, hold Open+Done+Closed).
- The source's lifecycle state is read from the column its moves write (`sourceStateFieldId`), not a derived state
  field: Customize stores it as a plain field. The same fix applies to slice 1's Raise gate (it read
  `derivedStateFields[0]`, absent for a Customize lifecycle; no slice-1 test used a gate).
- The member's literal tax code takes the catalog grammar (`TEST-GST`), not the ID grammar (slice 1 shape fix).
- A fixed currency with a stored-currency amount refuses (the amount's currency varies per record).
- Confirmation binds input, release and principal through the gateway's grant; the previewed draft digest is not bound.
- Control `docgen1-bill-accepted` retired: bill is accepted by design (S36b flips, D14).
- The press result is `capabilityResult` `{documentId, drafted, withdrawn, notes}`; sentences per §6, invoice numbers not
  yet named in `alreadyInvoiced` or the lock sentence.

## Controls

`test/evidence/X5-DOCGEN-2.expected-red.json` (11): consume-once index (D4), line revision fence (D5), role per line
(D6), gone lines (D15), withdraw committed (D15b), earned day (D17), header fence and hold (D18), invoiced lock (A7),
`humanRequired` (D7), amount check (D11). All 11 reproduced locally with exactly their declared kills and were restored
(`expected-red.mjs run`, PostgreSQL 16 through a local docker shim, a local no-op 0138). Evidence-workflow run: pending
(it needs 0138 on main too).

## Gates

- Local: `tsc` (both configs), eslint, prettier clean; `expected-red validate` OK; `check:app-release`,
  `check:demo-release` unchanged; unit `docgen-bill-customize` 5/5, `rental-customize-discovery` (S36b accepted);
  PostgreSQL `docgen-bill` 11/11 and `docgen-raise` green with 0139.
- Full CI: blocked. Run 48457449946 (triggered by the PR) fails only `migration stream must be contiguous: expected
  0138`: the assigned 0139 needs LINK-SET-LATER-S2 (#233, draft) on main. Unit 1393/1393 locally.

## Test it yourself

1. `corepack pnpm --filter @north-star/api dev:reset`, then `corepack pnpm dev`.
2. In Customize, draft the change `test/helpers/docgen-fixture.ts` `docgenBillTypes()` with `declareDocumentTax`
   (Client, Invoice taxed with Lines, Work order with Lines: Part, Kind Parts/Labour, Amount, Done on), then
   `declareOpenItemPosting` (lines choose revenue or other income), then `billWorkOrder()`; approve and activate each.
   The preview reads: “Bill work order” on “Work order” … posting role by the line's “Kind” (Parts → Revenue, Labour →
   Other income), tax TEST-GST … A person confirms each press.
3. Make a Work order RP-4 for Acme in CAD with Hose 85.00 Parts and Labour 135.00 Labour, Done on yesterday; Finish it.
4. On RP-4 press More → Custom actions → Bill work order, confirm. One draft Invoice holds Hose 85.00 (Revenue) and
   Labour 135.00 (Other income), tax TEST-GST. Press again: "Nothing new to bill on RP-4."
5. Date the invoice, Issue at 231.00. The journal shows Dr receivable 231.00 / Cr revenue 85.00 / Cr other income
   135.00 / Cr GST payable 11.00 (books started and GST mapped in Books).

## Owed

- D16 on PostgreSQL (retire and re-declare): no Customize member retires a generation on main; the key (no button in
  it) and the digest are proven in unit; the review's digest comparison has no killing control yet.
- The lock composed with a declared `lineStock` on one line table in one PostgreSQL case (both guards run in sequence).
- TIME-CLOCK slice 6 onto route 1 (§9.2 items 1-5): no time entry feeds a labour line yet; nothing here is wired to
  `time_entries` (0133).
- Slice 3 (gather, N8); slice 4 drafter entry; invoice numbers in the refusal sentences.
- A read is owed after merge (Critical: migration, reader, issue fence, interpreter guard).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X5-DOCGEN-2","base":"506750fd6cedcc70ecb109ed580564d5a7d63ce3","head":"5a07d2385be530354669aa71df2c41298934ae0b","changedPaths":[".github/workflows/ci.yml","db/migrations/0139_open_item_consumed_once.sql","docs/execution/packets/X5-DOCGEN-2.md","package.json","packages/canonical-model/src/document-generation-schema.ts","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/billing-binding.ts","packages/customization/src/apply/document-generation.ts","packages/customization/src/document-generation.ts","packages/customization/src/render.ts","packages/postgres-provider/src/docgen-bill.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/docgen-invoiced-guard.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/open-item-capability-executor.ts","scripts/run-matrix.sh","test/architecture/engines.manifest.json","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/X5-DOCGEN-1.expected-red.json","test/evidence/X5-DOCGEN-2.expected-red.json","test/fixtures/g2/language-conformance/decisions/X5-DOCGEN-2.json","test/helpers/docgen-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/docgen-bill.test.ts","test/unit/docgen-bill-customize.test.ts","test/unit/docgen-customize.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/docgen-bill.ts","name":"executeBill"},{"path":"packages/postgres-provider/src/docgen-invoiced-guard.ts","name":"requireNotInvoiced"},{"path":"packages/canonical-model/src/document-generation.ts","name":"billDeclarationDigest"},{"path":"packages/canonical-model/src/document-generation.ts","name":"DOCGEN_BILL_SURFACE_READER"},{"path":"packages/customization/src/apply/billing-binding.ts","name":"relaxDraftedDocumentFields"}]}
```
