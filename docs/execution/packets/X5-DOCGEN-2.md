# X5-DOCGEN-2 — Bill: a record's lines billed once onto a taxed invoice, fenced, posted by issue

Status: AMENDED (on TRAIN-3; full CI rides an integration train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391

Cloud lane, 2026-12-10, `packet/X5-DOCGEN-2`, `origin/main` merged at `931bf915`. Design `docs/design-notes/X5-DOCGEN.md`
§8 row 2. Tier Critical: migration `0142_open_item_consumed_once.sql`, the core reader, the issue fence,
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

`X5-DOCGEN-2.expected-red.json` (15): consume-once index, line revision, role per line, gone lines, withdraw committed,
earned day, fence and hold, invoiced lock and `notOnInvoice`, header tax, fixed currency, `humanRequired`, amount.

## Gates

- Before TRAIN-3: full CI 48526521766 on `54ec121a` success. On TRAIN-3 (PostgreSQL 16 + fake-docker): typecheck,
  eslint, prettier, regen-shared/renumber --check; unit 1515/1515 (8 first-run reds were shallow-clone `git show` and a
  dirty tree, green on re-run); fab-project 49/49; rental 52/52, slowest step 45.1 s (limit 90 s); `docgen-bill` 19/19.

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

- MONEY: header tax code is a fence cell (`billFenceKeys`); a fixed-currency amount bills only in its code; N2: an
  off-grammar code is a per-line refusal. Merge gate: `db/schema.snapshot.json` (CI catalog order, `fb7016d7`).
- PostgreSQL: concurrent presses, press after void, negative amount, customer link, `$company`, header tax, archive of
  an issued line, `notOnInvoice` with ruling i (the guard skips a draft row whose invoice line or invoice is archived);
  exactly four legs. Wording: company and header cells in the preview, gate names state and remedy, malformed amount.

## Owed

- D16 on PostgreSQL; lock with a declared `lineStock`; TIME-CLOCK slice 6; slices 3, 4; a read (Critical). A `supply_key`
  prefix index; a fence-cell cache at issue; company-less source line reads. State words derive from Customize state IDs.

## Integration onto TRAIN-3

- TRAIN-3 `c3910fd26` merged, drop reverted back (`38f12d5e6`, `565516636`); B24 -> "Choose an invoice type: a receivable with lines." (cause: X5-DOCGEN-2).
- Train-drop fix: `origin/main` `c42d0f106` merged (clean; B24 already right, no other pin owed); migration 0141 -> `0142_open_item_consumed_once.sql` after TRAIN-4's 0141 (`renumber-migrations --base origin/packet/TRAIN-4`; until TRAIN-4 lands the stream has a gap at 0141 and PostgreSQL runs need it); shard 78 kept (free on main, TRAIN-4 81/83/84), `test:postgres:78` restored in package.json (lost at the TRAIN-3 reapply; test-lock-observability 16, 17 were red). Gates: typecheck, eslint, prettier, regen-shared --check; unit 1549/1549, language coverage (a first run under load had an OOM kill and a sandbox timeout, both green alone); fab-project-discovery B24 green; on main+TRAIN-4+packet: docgen-bill 19/19, control docgen2-consume-once-index red as stated; schema snapshots unchanged.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X5-DOCGEN-2","base":"931bf915821b857dbbb973df0be6e1b4deb64cfd","head":"53bf038938e27ca4b6621715df3586d548d24cf5","changedPaths":[".github/workflows/ci.yml","db/migrations/0142_open_item_consumed_once.sql","db/schema.snapshot.json","docs/execution/packets/X5-DOCGEN-2.md","package.json","packages/canonical-model/src/document-generation-schema.ts","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/billing-binding.ts","packages/customization/src/apply/document-generation.ts","packages/customization/src/document-generation.ts","packages/customization/src/render.ts","packages/postgres-provider/src/docgen-bill.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/docgen-invoiced-guard.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/open-item-capability-executor.ts","scripts/run-matrix.sh","test/architecture/engines.manifest.json","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/X5-DOCGEN-1.expected-red.json","test/evidence/X5-DOCGEN-2.expected-red.json","test/fixtures/g2/language-conformance/decisions/X5-DOCGEN-2.json","test/helpers/docgen-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/docgen-bill.test.ts","test/unit/docgen-bill-customize.test.ts","test/unit/docgen-customize.test.ts","test/unit/rental-customize-discovery.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/docgen-bill.ts","name":"executeBill"},{"path":"packages/postgres-provider/src/docgen-invoiced-guard.ts","name":"requireNotInvoiced"},{"path":"packages/canonical-model/src/document-generation.ts","name":"billDeclarationDigest"},{"path":"packages/canonical-model/src/document-generation.ts","name":"DOCGEN_BILL_SURFACE_READER"},{"path":"packages/customization/src/apply/billing-binding.ts","name":"relaxDraftedDocumentFields"},{"path":"packages/postgres-provider/src/docgen-invoiced-guard.ts","name":"liveOnInvoice"}]}
```
