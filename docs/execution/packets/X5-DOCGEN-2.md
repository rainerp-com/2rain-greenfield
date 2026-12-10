# X5-DOCGEN-2 — Bill: a record's lines billed once onto a taxed invoice, fenced, posted by issue

Status: CI RUNNING
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48505031110

Cloud lane, 2026-12-10, `packet/X5-DOCGEN-2` from `origin/main` `506750fd` (BILLING-BINDINGS-1B part 1 and 1B2 merged:
`relaxNotNull` is on main, so W4 holds for a published invoice type). Design `docs/design-notes/X5-DOCGEN.md` §8 row 2.
Tier Critical: migration `0138_open_item_consumed_once.sql` (number assigned by the orchestrator), the core reader,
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

- No gathering: a press joins a live draft holding this source's rows (same customer, currency, company), else a new one.
- D15b uses a blanked Kind (its counterparty variant needs slice 3); D18's customer change uses the stored currency.
- Customize lines are editable only in the first state: edit-after-billing cases bill in Open (gate Open+Done).
- The source's lifecycle state is read from the column its moves write (`sourceStateFieldId`), not a derived state
  field: Customize stores it as a plain field. The same fix applies to slice 1's Raise gate (it read
  `derivedStateFields[0]`, absent for a Customize lifecycle; no slice-1 test used a gate).
- Literal tax code takes the catalog grammar (slice 1 shape fix); a fixed currency over a stored-currency amount refuses.
- The confirmation grant binds input, release, principal (not the previewed draft digest). `docgen1-bill-accepted` retired.
- The press answers `capabilityResult` `{documentId, drafted, withdrawn, notes}`.

## Controls

`test/evidence/X5-DOCGEN-2.expected-red.json` (11): consume-once index (D4), line revision fence (D5), role per line
(D6), gone lines (D15), withdraw committed (D15b), earned day (D17), header fence and hold (D18), invoiced lock (A7),
`humanRequired` (D7), amount check (D11). All 11 reproduced locally with exactly their declared kills and were restored
(`expected-red.mjs run`, PostgreSQL 16 through a local docker shim, a local no-op 0138). Evidence-workflow run: pending
(it needs 0138 on main too).

## Gates

- Local: tsc (both), eslint, prettier, expected-red validate, app/demo release checks; unit 1393/1393; PostgreSQL
  `docgen-bill` 11/11 and `docgen-raise` green with 0139.
- Full CI: blocked. Run 48457449946 (triggered by the PR) fails only `migration stream must be contiguous: expected
  0138`: the assigned 0139 needs LINK-SET-LATER-S2 (#233, draft) on main. Unit 1393/1393 locally.

## Test it yourself

1. `corepack pnpm --filter @north-star/api dev:reset`, `corepack pnpm dev`. In Customize, draft the change `test/helpers/docgen-fixture.ts` `docgenBillTypes()` with `declareDocumentTax`
   (Client, Invoice taxed with Lines, Work order with Lines: Part, Kind Parts/Labour, Amount, Done on), then
   `declareOpenItemPosting` (lines choose revenue or other income), then `billWorkOrder()`; approve and activate each.
   The preview reads: “Bill work order” on “Work order” … posting role by the line's “Kind” (Parts → Revenue, Labour →
   Other income), tax TEST-GST … A person confirms each press.
2. Make a Work order RP-4 for Acme in CAD with Hose 85.00 Parts and Labour 135.00 Labour, Done on yesterday; Finish it.
3. On RP-4 press More → Custom actions → Bill work order, confirm. One draft Invoice holds Hose 85.00 (Revenue) and
   Labour 135.00 (Other income), tax TEST-GST. Press again: "Nothing new to bill on RP-4."
4. Date the invoice, Issue at 231.00. The journal shows Dr receivable 231.00 / Cr revenue 85.00 / Cr other income
   135.00 / Cr GST payable 11.00 (books started and GST mapped in Books).

## Owed

- D16 on PostgreSQL: no member retires a generation on main; key and digest are proven in unit only.
- The lock composed with a declared `lineStock` on one line table in one PostgreSQL case (both guards run in sequence).
- TIME-CLOCK slice 6 onto route 1 (§9.2): nothing here is wired to `time_entries` (0133).
- Slice 3 (gather, N8); slice 4 drafter; invoice numbers in sentences. A read after merge (Critical).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X5-DOCGEN-2","base":"506750fd6cedcc70ecb109ed580564d5a7d63ce3","head":"5a07d2385be530354669aa71df2c41298934ae0b","changedPaths":[".github/workflows/ci.yml","db/migrations/0139_open_item_consumed_once.sql","docs/execution/packets/X5-DOCGEN-2.md","package.json","packages/canonical-model/src/document-generation-schema.ts","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/billing-binding.ts","packages/customization/src/apply/document-generation.ts","packages/customization/src/document-generation.ts","packages/customization/src/render.ts","packages/postgres-provider/src/docgen-bill.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/docgen-invoiced-guard.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/open-item-capability-executor.ts","scripts/run-matrix.sh","test/architecture/engines.manifest.json","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/X5-DOCGEN-1.expected-red.json","test/evidence/X5-DOCGEN-2.expected-red.json","test/fixtures/g2/language-conformance/decisions/X5-DOCGEN-2.json","test/helpers/docgen-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/docgen-bill.test.ts","test/unit/docgen-bill-customize.test.ts","test/unit/docgen-customize.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/docgen-bill.ts","name":"executeBill"},{"path":"packages/postgres-provider/src/docgen-invoiced-guard.ts","name":"requireNotInvoiced"},{"path":"packages/canonical-model/src/document-generation.ts","name":"billDeclarationDigest"},{"path":"packages/canonical-model/src/document-generation.ts","name":"DOCGEN_BILL_SURFACE_READER"},{"path":"packages/customization/src/apply/billing-binding.ts","name":"relaxDraftedDocumentFields"}]}
```

Renumber (2026-12-10, orchestrator ruling): main ends at 0137, so the migration is `0138_open_item_consumed_once.sql` (was 0139); `origin/main` merged (one conflict in `rental-customize-discovery.test.ts`, both sides kept: S36b bill steps with Qty/Item/Take-from from PARTS-FROM-STOCK, S37-S42 from main). Rungs already follow main. Local: typecheck, build typecheck, eslint, prettier clean; unit suite green; docgen-bill and docgen-raise PostgreSQL files 24/24; expected-red controls timed out locally on the fake-docker shim and are left to CI.

CI round 1 (run 48497109631, cancelled): only schema-snapshot drift (shards 1, 3, 40: `schema.snapshot.json` lacked 0138); snapshot regenerated and CI re-dispatched.
