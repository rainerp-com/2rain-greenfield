# DOCUMENT-FROM-SOURCE-1 — an owner-built record creates a draft purchase or sales order, optionally for only its short lines

Status: Merged at 186fbe4dd (LEAD packet); integrated batch-242 verification in progress.
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50264877820
Lane 2026-12-18, `packet/DOCUMENT-FROM-SOURCE-1` from `3071170a5`. Critical paths: none. No migration, no new grant or permission. Stops: none.

**Today (file evidence).** X5-DOCGEN "Raise" (`packages/customization/src/document-generation.ts`, executor `packages/postgres-provider/src/docgen-capability-executor.ts`) already lets a button on an owner-built record create another record through that record's own create operation, with header and line copies, a once-store (`platform.docgen_raised_records`) and the target's create grants checked at the press. X5-DOCGEN-3b admitted the built-in purchase order (`generationTarget` on `purchase_order_create`). **Missing:** the sales order was not admitted; every live line was copied (no "only what is short"); and the shared catalog the Customize form and the AI drafter use (`document-generation-draft.ts`) listed only record types the owner built, so neither could draft a purchase or sales order button.
**Slice built (extends Raise; no parallel path, no new change kind).** (1) `sales_order_create` declares `generationTarget` (customer, currency, requested date, notes; lines item, unit, quantity, unit price; order date stamped). (2) `lines.short {needed, have, into}` on the existing member (compiled `lines.shortfall`): only lines whose needed is more than their have are copied, the difference into a target line field; nothing short refuses. (3) The catalog lists admitted built-in documents (`builtIn`, no link back, once per record) and, per line table, the short-lines choice; the form and the drafter submit the same choice.
**Follow-ups (not built).** Short of *stock* (on-hand from the inventory engine rather than a stored "have" field); firing the raise from a lifecycle move instead of a button; a back link on the built-in order page (provenance is the once-store row, X5-DOCGEN-3 D2(b)); a person's own price-override permission at the press (a raised sales order never overrides the catalog price today); the supply plan and invoice as admitted targets.

## Claims

1. A job-like record with required-parts lines raises one draft purchase order through the purchase order's own create, containing only the lines whose Needed exceeds On hand, each ordered for the difference; an empty "have" counts as 0.
2. A contract-like record raises one draft sales order through the sales order's own create; its own pricing still decides (a rate other than the catalog price is refused as an override, nothing created).
3. Once per source record: a second press creates nothing; a retry with the same key replays the first receipt; a record with nothing short refuses and creates nothing.
4. The press needs the button's grant, the source read grant, and the target's own create and line create grants in the source company (existing X5-DOCGEN-3b rule, now exercised on the sales order).
5. Only the source company's own lines are read: the line read now carries the company predicate (`docgen-capability-executor.ts`).
6. Both buttons are offered by the shared catalog, drafted to identical bytes by the screen form and the scripted AI drafter, apply, compile (shortfall under surface reader rung 115, `DOCGEN_SHORTFALL_SURFACE_READER`) and read back in the review sentence.

## Decisions

- Generic "needed vs have" on two stored line numbers instead of a stock-engine read: it unlocks any "order what is missing / deliver what is left" pair now; stock-derived shortfall is a listed follow-up.
- Reused `declareDocumentGeneration` (widened member) rather than a new kind; AI drafter exceptions unchanged.
- Sales order allow-list includes unit price (a sale price, not cost); the line's resolved-price check still runs and refuses an override.
- `docgen-customize.test.ts` used the sales order as its example of an unadmitted built-in type; the example is now the shipment (same assertion).
- `customize-forms.test.ts` "every listed choice applies" now also walks built-in targets and every listed shortfall.
- Edited outside the topic (minimal): `packages/domain/src/sales/definition.ts` (admission only), `apps/web/release/app.*.json` regenerated (lineage appended, as prior packets did).

## Controls

`test/evidence/DOCUMENT-FROM-SOURCE-1.expected-red.json`, all run red then restored:
- `dfs-once-dropped` -> claim 3 (duplicate document on replay of the step).
- `dfs-target-grant-ignored` -> claim 4 (created without permission on the target).
- `dfs-line-company-dropped` -> claim 5 (lines from another company's record).
- `dfs-shortfall-not-subtracted` -> claim 1 (wrong quantity).

## Gates

All in the lane at `0b82ec763` (full CI rides the orchestrator batch): typecheck clean; eslint and prettier clean on the touched files; `regen-shared --check` current.
Unit: 478/478 across the 17 touched or adjacent files (customize-forms, docgen-customize, document-from-source, sales and purchasing definitions, customization, AI drafter suites, reader-rung registry). PostgreSQL: `document-from-source` 6/6 (147 s locally; shard 112 at the batch-242 merge, where 102 also held line-pricing-posting, now 330/480 s); `docgen-raise` 27/27 (unchanged behaviour after the line read gained its company predicate).
Expected-red: all four mutations went red with exactly their declared kill and were restored; the first run's final verdict failed only because a tracked test file was edited mid-run, so it was rerun on the committed tree (result below).
Not green and not this packet's: `repository-hygiene` "matrix lock and legacy-process waits fail busy at their bounded deadline" fails here and on the untouched base `3071170a5` (sandbox timing). The fresh-tenant replay snapshot was not regenerated (no PostgreSQL storage change; CI regenerates on demand).

## Test it yourself

1. `node --import tsx --test test/unit/document-from-source.test.ts` — 5 pass: the catalog offers "Service job -> Purchase order" and "Service contract -> Sales order"; form and drafter produce the same change.
2. With PostgreSQL (see brief): `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/document-from-source.test.ts` — the job with lines 5/2, 3/3, 4/empty, 1/6 raises one draft PO with SEAL-4 x3 and GASKET-2 x4; the contract raises one draft SO; pressing again says "this record already raised one".
3. In the app: Customize -> "A button on Service job creates a Purchase order" -> pick Needed / On hand / Ordered quantity under "Only lines short of what they need" -> Review button. The preview says it creates a draft that goes through its own review and approval.

## Filed

- Short-of-stock filter from the inventory engine; raise on a lifecycle move; back link on built-in pages; override permission at the press.

## Review

Independent review: ACCEPT, low notes only. A negative on-hand quantity inflates the ordered quantity, and line values are read before the lock. Narrower than the brief: it is a button, not a step; built-in orders do not link back to the source record; invoice and supply plan are not targets. The integrator wrote the language coverage decision `test/fixtures/g2/language-conformance/decisions/DOCUMENT-FROM-SOURCE-1.json`, marked unobserved. Its PostgreSQL test runs in shard 112.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"DOCUMENT-FROM-SOURCE-1","base":"3071170a5acda7a1bd0b53bcec4081c6be1a32cc","head":"0b82ec76396acf3521f404f6efa6ab33cd2c0fc9","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/src/customize-screen.ts","package.json","packages/canonical-model/src/document-generation-schema.ts","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/projections.ts","packages/customization/src/apply/document-generation.ts","packages/customization/src/document-generation-draft.ts","packages/customization/src/document-generation.ts","packages/customization/src/render.ts","packages/domain/src/sales/definition.ts","packages/postgres-provider/src/docgen-capability-executor.ts","test/architecture/repository-hygiene.test.ts","test/evidence/DOCUMENT-FROM-SOURCE-1.expected-red.json","test/helpers/document-from-source-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/document-from-source.test.ts","test/unit/customize-forms.test.ts","test/unit/docgen-customize.test.ts","test/unit/document-from-source.test.ts","test/unit/sales-definition.test.ts"],"symbols":[]}
```
