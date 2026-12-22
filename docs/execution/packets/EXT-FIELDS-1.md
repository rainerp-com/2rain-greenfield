# EXT-FIELDS-1 — built-in records take every field kind, and items and locations take links

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending
Lane 2026-12-22, `packet/EXT-FIELDS-1` cut from `packet/BATCH-251L` `b242149d0`. Design: `designs/OLD-PRS-1.md` (EXT-FIELDS-1, slices 1 to 3). No migration, no reader rung, no permission, role or grant, no new change kind.

**Today (file evidence).** `addField` refused decimal, quantity, currency, money and long text on every built-in record (`apply/field.ts:120-127`), and the compiler repeated it (`compiler/src/logical-fields.ts:36-39`). Only the sales and purchase order took a link (`linkableBuiltInHeader`), and only to a company-owned record: a link to a shared owner record passed Customize and then failed to compile. The Customize form offered five field types and none of these five, for any record type: only the AI drafter could draft them.
**Slice built.**
1. Decimal, quantity and long text, and 2. currency and money, on item, location, party, purchase order and sales order, by widening `addField`. Always optional.
3. An optional link from an item or location to a shared record type the owner built, by widening `addLink`. Both orders may now also link to a shared owner record.
4. The Customize form offers all five kinds (decimal places, unit, currency) wherever it adds fields: existing records, new records and line tables. The AI drafter drafts the same bytes.
**Follow-ups (listed, not built).** LINE-ADDRESS-1. Fields on built-in lines. Required links or links between two built-in records. A link on a record saved before the link existed (LINK-SET-LATER S3/S4). Party takes a link only once its list has declared columns, which adding a field gives it; not offered before that and not run on PostgreSQL. Date-time fields on built-ins stay refused.

## Claims
1. A posting record or a built-in line never takes a field of any kind, in Customize or in the compiler.
2. No built-in field changes meaning: the compiler admits these kinds on a built-in record only for an optional field the owner added.
3. Stored money reads only a currency field the owner added to that same record, never the order's own currency, which an engine writes.
4. A shared item or location never links to one company's record; refused by Customize and again by the compiler.
5. Engines ignore the fields: receive 7, reserve and ship 3, invoice 37.50. Every added value is read back unchanged after each step, and stock, amounts, due date and reconciliation equal those of a second tenant that added nothing.
6. A linked target cannot be archived, an unknown target is refused, and a record without the link still saves.

## Decisions (one line each)
- The order's own currency field is not offered to added money: it follows the order's engine. The owner adds a currency field or picks a fixed code.
- "Required" on a built-in record is stored as optional, as text fields there already were, so the built-in forms and other callers keep working.
- Sources are admitted by shape (shared read, own form, page and declared list), not by name.
- Party already has a built-in "Credit limit", so the freight discovery step L02 now meets the duplicate-name refusal instead of "add these to your own record types".
- The old branch's approval steps (`purchase_order_submit`) no longer exist, so the journey releases the order without approval. Editing an added field on an order awaiting approval is not covered.

## Existing tests changed (the refusal they pinned is what the design lifts)
`logical-field` (first case now uses a built-in line; the forged declaration has a new sentence), `builtin-links` (source list and the item sentence), two AI drafter tests (the link sentence), `location-definition` PKG-CHAIN-1 (it refused any owner link on the built-in location; it now checks that the link takes a custom ID, changes no built-in member, and stays refused when required or to a company record), discovery steps M05b (accepted) and L02. Evidence: `CUSTOMIZE-6` `logical-compiler-tenant-check-removed` re-aimed at the new code; `BUILTIN-LINKS-1` one test name.

## Files other topics also edit
`packages/customization/src/targets.ts` (also BATCH-252, AI-NEW-RECORD-1, BUILDER-EXISTING-1): eligibility helper and link sources. `apps/web/src/customize-screen.ts` (also BATCH-252, STAFF-PICKERS-1): the type list, one helper and the field rows. PostgreSQL shards 189 and 190 are provisional.

## Controls
`test/evidence/EXT-FIELDS-1.expected-red.json`: `ext-posting-record-takes-a-field`, `ext-compiler-eligibility-removed` (claim 1), `ext-built-in-field-redefined` (2), `ext-money-reads-a-foreign-currency` (3), `ext-shared-link-to-one-company`, `ext-compiler-shared-link-unchecked` (4).

## Gates
At `708474492`: typecheck, eslint and prettier on touched files clean; `regen-shared --check` current; `expected-red validate` 4885 entries live.
PostgreSQL in the sandbox (PostgreSQL 16, Node 22.22.2): `ext-fields` 2/2 (281 s, database 152 MB), `ext-links` 1/1 (241 s, 112 MB); neighbours `builtin-links` 4/4, `logical-fields` 1/1. No other PostgreSQL file ran. The two new files ran before their database volume option and shard estimate were changed; no product code changed after them.
Unit: 200 files that use Customize, the model or the compiler: 2832 passed, 13 failed (counting parents), each traced: pinned texts and counts this packet changed (updated), a tree held between commits, and two 90 s compile limits hit while four suites shared the machine. All eight files re-run at the end: 229 passed, 0 failed; the two compile files alone on the machine.
Architecture: 36 files, all pass except four Docker and lock tests (`matrix pre-lock guard` x2, `matrix refuses to start`, `matrix lock and legacy-process waits`), which fail the same way on the base in this sandbox.
Controls: all 6 ran red with exactly their declared kill and were restored. Also run red and restored, because their target or test changed: `logical-compiler-tenant-check-removed` (CUSTOMIZE-6) and `bl-shared-builtin-admitted` (BUILTIN-LINKS-1).
Not verified: full CI; clicking the new form inputs in a browser (its HTML and submission are tested); a real model drafting these.

## Test it yourself
1. Customize → Add fields → On "Item", name "Thickness", type "Decimal number", decimal places 3 → draft, have it approved, publish.
2. Open an item, enter 1.125 and save. Buy, receive and sell the item: the thickness is unchanged and stock and invoice are as before.
3. Add a "Category" record type shared across companies, then Customize → Add a link → On "Item", links to "Category". Create an item and choose its category; the item list and page show the name.
4. Try the same link to a record type that belongs to one company: it is refused in one sentence.
5. Command line: `node --import tsx --test test/unit/ext-fields.test.ts`.

## Owner may change
None.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"EXT-FIELDS-1","base":"b242149d0047c6d04523366251aa32a676163f60","head":"7084744923480a9e1f0b72be42cdfe728a6d949c","changedPaths":[".github/workflows/ci.yml","apps/web/src/customize-screen.ts","package.json","packages/canonical-model/src/layout.ts","packages/compiler/src/conformance.ts","packages/compiler/src/logical-fields.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply.ts","packages/customization/src/apply/field.ts","packages/customization/src/apply/link.ts","packages/customization/src/apply/shared.ts","packages/customization/src/targets.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/evidence/BUILTIN-LINKS-1.expected-red.json","test/evidence/CUSTOMIZE-6.expected-red.json","test/evidence/EXT-FIELDS-1.expected-red.json","test/helpers/builtin-extension-kinds.ts","test/helpers/builtin-order-journey.ts","test/helpers/dist-discovery-steps.ts","test/helpers/reachability-producers.ts","test/postgres/ext-fields.test.ts","test/postgres/ext-links.test.ts","test/unit/builtin-links.test.ts","test/unit/customization-ai-draft-slice2.test.ts","test/unit/customization-ai-draft.test.ts","test/unit/ext-fields.test.ts","test/unit/location-definition.test.ts","test/unit/logical-field.test.ts","test/unit/logistics-discovery.test.ts"],"symbols":[{"path":"packages/canonical-model/src/layout.ts","name":"isCustomizableRecordType"},{"path":"packages/customization/src/apply/link.ts","name":"linkableSharedBuiltIn"}]}
```
