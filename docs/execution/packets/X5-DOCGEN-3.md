# X5-DOCGEN-3 — Raise one record per source line; the built-in purchase order as a Raise target

Status: BUILT (review owed; full CI rides a train)
CI tier: full (pending)

Cloud lane, 2026-12-11, `packet/X5-DOCGEN-3` continued from its tip `4a8ab095a` (stacked on X5-DOCGEN-2 + TRAIN-3, as
chartered; lands after X5-DOCGEN-2 re-lands). Design `docs/design-notes/X5-DOCGEN-3-DESIGN.md` (read am. 1-9 folded;
ruling GO 3a, 3b). Built 3a and 3b; 3c not built. Critical: migration `0142_docgen_raised_records.sql` (RLS, definers).
Surface reader rungs `DOCGEN_PER_LINE_SURFACE_READER` 109, `DOCGEN_BUILT_IN_SURFACE_READER` 110. Shard 61. Stops: none.

## Claims

1. 3a: `create.perLine: { relation }` raises one target record per live source line through the target's own create;
   the header map reads header or line fields; refused beside `lines`, with `eachPress`, or on a foreign line table.
2. I1: what was raised from what is stored (`platform.docgen_raised_records`, unique live key company + source + line +
   target type, never the button); insert after the creates, release only of an archived record; a repeat press raises
   only un-raised lines; two presses at once raise one set (per-source key, store re-read under it).
3. I2: one press = one transaction and one receipt; each further record is its own accepted command (change document);
   a refusing line or a line archived between plan and key refuses the whole press.
4. Cap: a press raises the first 25 un-raised lines in line order and names how many are left.
5. I4: every raised record lands in the source's stored company.
6. 3b: a first-party module admits its own create with `generationTarget` (allow-list, stamped fields); the purchase
   order lists supplier, currency, expected date, notes, receive-into, line item and quantity, stamps the order date.
   A raised PO lands in Draft with its own number, no back link (provenance in the store), confirmed by a person.
7. 3b permissions: the press also needs the target's create grant and line create grant in the source company, read
   from the current policy at the press; a tenant type carrying `generationTarget` is refused (binder and compiler).

## Decisions

- Batch: the interpreter's create body runs once per record in the receipt's transaction (`acceptCreate`); the trust
  service persists `furtherCommands` beside the receipt's command.
- Store key excludes the operation; `eachPress` writes no row; a built-in target refuses `eachPress`.
- Built-in target text: a longer text may be copied into a shorter target field (the target's create refuses an
  over-long value by name at the press); Customize text is 240 long and the PO's texts are 3-80.
- Company ownership of an admitted built-in target is pinned by the compiler (`resolveLegalEntityFamily`), not by the
  binder (the first-party entity carries no `companyOwnership`).
- Inserts classing (am. 8) is FAB F1's; assistant rule and walk flips per the note (§Walk); 3c needs its own read.
- Bridges: X5-DOCGEN-1, G15-PRICE-DATES and LINE-TOTALS-s1 controls re-pointed at moved text (re-indent, store check).

## Slices

- 3a per line — `189ca2d75`, `a5e294525`. Test it yourself 1-3.
- 3b built-in purchase order — `edfeb13d6`, `6489b9ab0`. Test it yourself 4-5.

## Controls

`X5-DOCGEN-3.expected-red.json` (14): once-store key and release (0142), press key, line re-read, cap, further change documents, company from scope, source read, target create grant, grant company scope, header and line allow-lists, tenant admission, built-in store write. Each mutated in the tree and seen red on its declared tests; X5-DOCGEN-1 kill sets widened for shared mutations, `docgen1-once-dropped` retired (the store index now keeps a second press from doubling, so dropping the named check alone stays green).

## Gates

- Local, PostgreSQL 16 + fake-docker: typecheck, eslint (changed files), prettier, unit 1555/1555 (rental discovery
  inside its unchanged 90 s limit), language coverage, regen-shared, `check:app-release`/`check:demo-release`,
  expected-red validate (1939 entries); `docgen-raise` 24/24 (shard 61, estimate 360 -> 380 s); schema snapshot
  regenerated (additions only); fresh-tenant replay snapshot unchanged. Lineage 4 -> 5 entries, built once from base.
- Re-pinned with disclosed cause (`generationTarget` on `purchase_order_create`; stripped, the old digests reproduce):
  booking.slot v1/v2 chain digests, X9 release root. Full CI not run here (rides a train). No PR.

## Test it yourself

1. `corepack pnpm --filter @north-star/api dev:reset`, `corepack pnpm dev`. In Customize draft, approve and activate
   `docgenTypes()`, `docgenTicketTypes()` and `raiseTicketPerFinding()` (`test/helpers/docgen-fixture.ts`). Preview:
   “Raise work tickets” on “Inspection”: creates one “Work ticket” for each line of “Findings” … up to 25 lines.
2. Inspection INS-30 with findings Hose, Clamp, Belt → Raise work tickets: three tickets (Name = Part). Press again:
   "Raise work tickets: nothing new to raise on this record." Add finding Valve, press: one more ticket.
3. An inspection with 26 findings: first press "Raised 25; 1 line is left, press again.", second press raises the 26th.
4. Draft `docgenPoTypes()` and `raisePurchaseOrder()`. Material request MR-1 (Supplier id SUP-1, Currency code CAD,
   lines BOLT-10 × 5, NUT-10 × 10) → Raise purchase order, confirm: "Raised PO-000…"; the PO is Draft, two lines.
5. Press again: "Raise purchase order: this record already raised one." Remove PO create from a role: its press is refused.

## Filed

- Source-page "Raised PO-…" line and PO-side provenance wait for the Raise form (CUSTOMIZE-FORMS-1) and S8d.
- BOM-7 drafts POs through `purchase_order_create`: route it through this admitted path and grant rule.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"X5-DOCGEN-3","base":"4a8ab095a6392c9e7d10dda09af36cdf0cd2b679","head":"0c86458509d1dea4ecee28994074ebb8cce58b84","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","db/migrations/0142_docgen_raised_records.sql","db/schema.snapshot.json","docs/design-notes/X5-DOCGEN-3-DESIGN.md","docs/execution/packets/X5-DOCGEN-3.md","packages/canonical-model/src/document-generation-schema.ts","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/link-set-dependents.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/document-generation.ts","packages/customization/src/document-generation.ts","packages/customization/src/render.ts","packages/domain/src/purchasing/definition.ts","packages/postgres-provider/src/docgen-capability-executor.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/trust/postgres-trust-service.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/G15-PRICE-DATES.expected-red.json","test/evidence/LINE-TOTALS-s1.expected-red.json","test/evidence/X5-DOCGEN-1.expected-red.json","test/evidence/X5-DOCGEN-3.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/fixtures/g2/language-conformance/decisions/X5-DOCGEN-3.json","test/helpers/docgen-fixture.ts","test/postgres/docgen-raise.test.ts","test/unit/docgen-customize.test.ts","test/unit/inventory-definition.test.ts","test/unit/link-set-dependents.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/docgen-capability-executor.ts","name":"DOCGEN_FACTORY"},{"path":"packages/canonical-model/src/document-generation.ts","name":"generationTargetOf"},{"path":"packages/canonical-model/src/document-generation.ts","name":"DOCGEN_PER_LINE_SURFACE_READER"},{"path":"packages/canonical-model/src/document-generation.ts","name":"DOCGEN_BUILT_IN_SURFACE_READER"},{"path":"packages/postgres-provider/src/module-runtime-interpreter.ts","name":"RaisedCreateLines"}]}
```
