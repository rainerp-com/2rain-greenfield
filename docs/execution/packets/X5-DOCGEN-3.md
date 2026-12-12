# X5-DOCGEN-3 — Raise one record per source line; the built-in purchase order as a Raise target

Status: AMENDED (fix round done; full CI rides a train)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48889496391

Cloud lane, 2026-12-11, `packet/X5-DOCGEN-3` from `4a8ab095a` (stacked on X5-DOCGEN-2 + TRAIN-3, as chartered). Design
`docs/design-notes/X5-DOCGEN-3-DESIGN.md` (am. 1-9; GO 3a, 3b; 3c not built). Critical: migration `0143` (RLS,
definers). Rungs 109, 110. Shard 61. Slices 3a `189ca2d75` `a5e294525`, 3b `edfeb13d6` `6489b9ab0`. Stops: none.

## Claims

1. 3a: `create.perLine: { relation }` raises one target record per live source line through the target's own create;
   the header map reads header or line fields; refused beside `lines`, with `eachPress`, or on a foreign line table.
2. I1: what was raised from what is stored (`platform.docgen_raised_records`, unique live key company + source + line +
   target type); release only of an archived record (in its own type's table); a repeat press raises only un-raised
   lines; two presses at once raise one set; a restore refuses while its line has a live re-raise.
3. I2: one press = one transaction and one receipt, each further record its own change document; a refusing line
   (named "Line N: ") or a line edited or archived between plan and key refuses the whole press.
4. Cap: a press raises the first 25 un-raised lines in line order and names how many are left. I4: every raised record
   lands in the source's stored company. P5: a retry with the press key replays, per line and for the PO.
5. 3b: a first-party module admits its own create with `generationTarget` (allow-list, stamped fields); the PO lists
   supplier, currency, expected date, notes, receive-into, item, quantity, stamps the order date; lands in Draft.
6. 3b permissions: the press also needs the target's create and line create grants in the source company (current
   policy); `generationTarget` on a tenant or non-company-owned type is refused (binder and compiler).

## Decisions

- Batch: the create body runs once per record in the receipt's transaction; `furtherCommands` persist beside it. Store
  key excludes the operation; `eachPress` writes no row and a built-in target refuses it; longer text may be copied
  into a shorter field (its create refuses by name). Built-in company ownership is pinned by the compiler. Inserts
  classing (am. 8) is FAB F1's; 3c needs its own read. Bridges: X5-DOCGEN-1, G15-PRICE-DATES, LINE-TOTALS-s1 re-pointed.

## Controls

`X5-DOCGEN-3.expected-red.json` (24): the build's 14 (store, press key, re-read, cap, change documents, company, grants,
allow-lists, admission, store write) and the fix round's 10 below. `docgen1-once-dropped` retired at build.

## Gates

Build: unit 1555/1555, `docgen-raise` 24/24, lineage 4 -> 5; re-pinned (cause `generationTarget`): booking.slot v1/v2 digests, X9 release root. Fix round below. No full CI. No PR.
Train-drop fix: merged the fixed X5-DOCGEN-2 (`8e3402eeb`; `origin/main` `c42d0f106` already in); migration `0143_docgen_raised_records.sql` -> `0143_docgen_raised_records.sql` after X5-DOCGEN-2's 0142 (TRAIN-4 holds 0141; until it lands the stream has a gap at 0141); expected-red paths and the record follow; no pin changed. Gates: typecheck, eslint, prettier, regen-shared --check, expected-red validate 1949; unit 1556/1556, language coverage; with contiguous local numbering: `docgen-raise` 27/27, the four migration-path controls red as declared, schema snapshots unchanged (CI order kept).

## Fix round 1 (`reviews/X5-DOCGEN-3-review.md`, orchestrator ruling 2026-12-11)

`origin/main` merged (TRAIN-3; no rebase). Code `f000b4c08`, `47d4281aa`. Each finding: test + control.
1. PO retry: the receipt binds the press's own input, never the create input carrying the stamp; the order date is
   taken once, on the miss, and kept in the record that key's receipt names. `docgen3-retry-digest-of-create`.
2. Per-line retry: the receipt is looked up before planning and replays; its records come from the store
   (`docgen_raised_for` returns `request_key`). `docgen3-receipt-lookup-skipped`.
3. "Line N: " prefix (interpreter); test asserts the ticket count first. `docgen3-refusal-line-unnamed`,
   `docgen3-refusing-line-skipped` (on the plan: a loop-only skip is also stopped by `docgen.raisedUnbound`).
4. Compiler admission (tenant create, shared `item_create`): `docgen3b-compiler-admission-skipped`.
5. Archived between plan and key: second case of the re-read test; `docgen3-line-reread-skipped` kills it.
6. `docgen3-line-store-write-dropped`, `-plan-filter-dropped`, `-under-key-recheck-dropped`; back-link fallback deleted
   (pre-tenant, nothing predates the store); `docgen3b-store-write-dropped` now kills D1, P1 and the PO test.
7. `north_star_internal.docgen_restore_raised` on every restore: releases an archived re-raise, takes the line back,
   refuses a live one (trigger may clear `released_at`). `docgen3-restore-reraise-allowed`.
8. `docgen_release_raised` refuses a table not the type's own (active storage). `docgen3-release-table-untied`.
Re-pointed: `docgen1-retry-not-replayed` (PO replay names its record), `docgen1-lock-dropped`,
`docgen3-press-key-dropped` (renamed test), `docgen3-cap-dropped` (+ capped replay). Gates: typecheck, eslint,
prettier; unit 1556/1556 (rental slowest step 60.3 s, limit 90 s); `docgen-raise` 27/27; check:schema PASS; regen-shared
(CLASSIFIED 698); expected-red validate 1949 and `run` of the 16 new/re-pointed entries: all red as declared, restored. Snapshot keeps main's (CI)
order of the two `attest_booking_approval` overloads (local en_US sorts them reversed); fresh-tenant replay unchanged.

## Test it yourself

1. `corepack pnpm --filter @north-star/api dev:reset`, `corepack pnpm dev`; in Customize activate `docgenTypes()`,
   `docgenTicketTypes()`, `raiseTicketPerFinding()`. Findings Hose, Clamp, Belt → Raise work tickets: three tickets;
   again: "nothing new to raise". 26 findings: "Raised 25; 1 line is left, press again."; the next raises the 26th.
2. Archive a ticket, press (a new one), restore the old one: refused, "raised again from the same source line".
3. Activate `docgenPoTypes()`, `raisePurchaseOrder()`. MR-1 (SUP-1, CAD, BOLT-10 × 5, NUT-10 × 10) → Raise purchase
   order: "Raised PO-000…", Draft, two lines. Again: "this record already raised one."

## Filed

- "Raised PO-…" source line and PO provenance wait for CUSTOMIZE-FORMS-1, S8d; BOM-7 should use this admitted path.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X5-DOCGEN-3","base":"4a8ab095a6392c9e7d10dda09af36cdf0cd2b679","head":"47d4281aa578f3d38815dd95cf5006115511f347","changedPaths":[".gitleaksignore","apps/web/release/app.authored.json","apps/web/release/app.compiled.json","db/migrations/0143_docgen_raised_records.sql","db/schema.snapshot.json","docs/design-notes/X5-DOCGEN-3-DESIGN.md","docs/execution/packets/TRAIN-2.md","docs/execution/packets/TRAIN-3.md","docs/execution/packets/X5-DOCGEN-3.md","docs/execution/reviews/X5-DOCGEN-3-review.md","packages/canonical-model/src/document-generation-schema.ts","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/link-set-dependents.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/document-generation.ts","packages/customization/src/document-generation.ts","packages/customization/src/render.ts","packages/domain/src/purchasing/definition.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/trust/postgres-trust-service.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/G15-PRICE-DATES.expected-red.json","test/evidence/LINE-TOTALS-s1.expected-red.json","test/evidence/X5-DOCGEN-1.expected-red.json","test/evidence/X5-DOCGEN-3.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/fixtures/g2/language-conformance/decisions/X5-DOCGEN-3.json","test/helpers/docgen-fixture.ts","test/postgres/docgen-raise.test.ts","test/unit/docgen-customize.test.ts","test/unit/inventory-definition.test.ts","test/unit/link-set-dependents.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/docgen-capability-executor.ts","name":"DOCGEN_FACTORY"},{"path":"packages/canonical-model/src/document-generation.ts","name":"generationTargetOf"},{"path":"packages/canonical-model/src/document-generation.ts","name":"DOCGEN_PER_LINE_SURFACE_READER"},{"path":"packages/canonical-model/src/document-generation.ts","name":"DOCGEN_BUILT_IN_SURFACE_READER"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"RaisedCreateLines"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"namedLineFailure"}]}
```
