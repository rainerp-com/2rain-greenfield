# EXT-FIELDS-1 — built-in records take every field kind, items and locations take links, and a customer's own rate is billed

Status: BUILT (joined by batch 265; its first full CI had one red, cured there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51507990495
Branch `packet/EXT-FIELDS-1`, cut from `packet/BATCH-251L` b242149d0; `packet/BATCH-263` 088454c48 merged 2026-12-23. Critical by subject (what an hour is billed at, who sees a price). No migration, reader rung, permission, role, grant or change kind. PostgreSQL shards 302 and 303 are provisional (Join notes).

**Built first (22 December).** Decimal, quantity, long text, currency and money fields on item, location, party, purchase order and sales order, always optional. An optional link from an item or location to a shared owner record. The Customize form and the assistant draft the same bytes for all of it.

## The case it is wanted for (23 December)
A customer has "Own hourly rate", 85.00 CAD. A job of that customer bills 3 clocked hours: one line, "3 h at CAD 85.00 an hour", 255.00. A customer without a rate pays the price list: 3 hours at 95.00, 285.00. An agreed 0.00 stays 0.00. The rate later becomes 90.00: the issued bill stays 255.00 and is not billed again; a new job bills 90.00. `test/postgres/customer-own-rate.test.ts`, with the owner's changes as Customize drafts them.
**What refused, and what was built.** Two parts refused; no action got a new option.
1. *Bill clocked time* never offered money in a fixed currency, and the binder refused it ("is in CAD; bill it in CAD"), because the form always billed in the record's currency field. The form and the assistant now also list "always CAD" (or USD, EUR), with only the rates kept in it. The action already had that choice.
2. A stored formula could not read money through a link. It now can when the money is always in one currency; money whose record names its own currency stays refused, in a sentence.
**The fallback is a formula, not a setting:** the job copies the customer's rate and its price list's rate; "Hour sold at" is the first when there is one, else the second. The owner builds this in their own app.

## Who sees it
Money added to a customer, item or location is shown only to a person who may read the price lists, their prices and who they are for, all three. The mechanism is COST-HIDDEN-1's: the figure leaves the query, so lists, pages, search, sort, reports, exports and saves have it for nobody else. What formulas and stored totals work out from it, and what a button or a step that opens a record copies onto an owner's field, goes with it, on any record type. **What stays visible,** said on the form and to the approver: prices on invoices and orders, and a value that an owner's own calculation (logic block) writes; the running release does not say what such a calculation read. Nobody gains or loses sight of anything that exists today: before this packet no built-in record could hold money. Orders are not covered: whoever reads an order reads its prices.

## Claims
1. Customize never adds a field to a posting record or a built-in line. The compiler refuses the five new kinds there, and an owner link from a posting record; a forged *plain text, number or date* field on one is stopped by Customize alone (review N1, corrected).
2. No built-in field changes meaning. Stored money reads only a currency field the owner added to that same record.
3. A shared item or location never links to one company's record; refused by Customize and by the compiler.
4. Engines ignore the fields: receive 7, reserve and ship 3, invoice 37.50; stock, amounts and reconciliation equal those of a tenant that added nothing.
5. A rate kept in CAD is billed in CAD only. A later rate changes no issued bill.
6. A person without all three price list reads sees neither the rate nor a value, total or copy worked out from it, cannot sort by it, and saving the customer leaves it as it was.
7. An amount typed in one currency never comes back as another. A decimal or money field that was live, was taken away and is added again with another currency (or as a plain number) is refused by name, on any record type or line table, when drafted, approved and prepared for review. The same currency comes back as typed.

## Code review round 1 (REVISE at d9c409f12) and what changed
- B1, right: a stored total names its lines in `totals`, which was not read. Now it is, and copies by buttons are followed. The review's own wiring cannot be built: the binder refuses a total of lines that each read a customer, and a line that reads money of its header. A sheet that divides the rate by one dollar gets there; that is the test (3 hours, 255.00).
- B2, right: `returnedAmountProblem` in `label-key.ts`, against this company's releases that were really live. Reproduced through Customize: CAD, 85.00, roll back, USD.
- N2: the approver's text and the form say that a job keeps the amount it shows until somebody saves it. One test, two jobs: 85.00 and 90.00.
- N3: the assistant is told to use money for an agreed price. The missing control for money that names its own currency is there.
- Listed: N1 (a rate by formula does not name its source on the bill), N4 ("always CAD" bills CAD on a job whose currency says USD), N5 (merging customers says nothing of a lost rate), N6 (who edits customers may set the rate blind, as item costs today), N7 (a negative rate counts as none).

## First review (ACCEPT at 0c0b6374a) and what changed
- N1: the compiler's link rule asks for a record Customize may extend; a forged goods receipt link is refused. As lines of an owner type the canonical model refuses it already.
- N3: the approver reads that a text or whole-number field may rewrite the whole table of every company while nobody can use it, refused above 10,000 records or when busy for 5 seconds; and that a link checks the whole table, with no ceiling.
- N4: the form and the approver's text say who will see the field.
- N6, gap, also on owner types: money whose record names its own currency can be saved with that currency empty.

## Decisions (one line each)
- "The right to see prices" is the three price list reads; there is no permission of that name. The owner may choose another. An item's built-in list price stays visible to whoever reads items.
- A button that reads the customer directly (offered too, without the fallback) uses the rate of the moment, not the one the job shows.
- The press reads the rate without checking the person's right to see it, as HOURS-TO-BILL-1 decided; the invoice line shows it to whoever may read the invoice.
- "Required" on a built-in record is stored as optional. The order's own currency is not offered to added money.

## Not built
A plain *decimal* used as a price is not protected; the form says to use Money. An approval that shows proposed values of a customer, and a rule that compares with the rate, were not checked for it. Links on records saved earlier (LINK-SET-LATER); fields on built-in lines.

## Join notes
- **Shards:** every shard is full, so the four files take 302 and 303, and `CI assigns each executed-file artifact to one bounded download` is red (33 artifacts end in 2, the limit is 32). `pack-postgres-shards --repack` and `regen-shared` make it green (tried on a copy: 300 shards); it moves the tag line of 690 files, so it is left to the integrator.
- LOOKUP-KEEP-1: a field that starts from such a rate must be added to `workedOut` in `agreed-prices.ts`, or it gives the rate away.
- PRICE-KIND-1 keeps customer prices in rate tables, this one on the customer: a company that uses both for hours has two places to look.
- Three COST-HIDDEN-1 controls and one of BATCH-259 follow the shared rule to its new place, same claim.

## Controls (`test/evidence/EXT-FIELDS-1.expected-red.json`), 18, each run red for its declared reason and restored here
Shape: `ext-posting-record-takes-a-field`, `ext-compiler-eligibility-removed`, `ext-built-in-field-redefined`, `ext-money-reads-a-foreign-currency`, `ext-shared-link-to-one-company`, `ext-compiler-shared-link-unchecked`, `ext-compiler-posting-record-links`. Amounts: `ext-money-rate-in-another-currency`, `ext-link-loses-currency`, `ext-old-currency-returns`, `ext-old-currency-draft`, `ext-old-currency-approve`. Who sees it: `ext-agreed-price-right-not-asked`, `-one-read-enough`, `-copy-shown`, `-in-a-save`, `-in-a-total`, `-copied-by-a-button`.
Re-aimed or touched, also red and restored: `cost-hidden-after-a-write`, `cost-hidden-price-by-its-writer`, `cost-hidden-in-reports`, `batch-259-cost-in-group-titles`, `logical-compiler-tenant-check-removed`, `bl-shared-builtin-admitted`.

## Gates (sandbox, PostgreSQL 16 en_US.utf8, Node 22.22.2, on the merged tree)
- **PostgreSQL, after round 1:** new `customer-own-rate` 3/3 and `returned-amounts` 1/1; `ext-fields` 2/2, `ext-links` 1/1, `item-cost-hidden` 16/16, `time-billing` 12/12, `docgen-raise` 27/27, `field-id-choice-shared` 3/3, `label-key-catalog-type`, `staff-same-label-other-type`, `staff-revise-after-lapse`, `staff-label-key-review` 1/1 each, `customization-live-draft-and-purchase-order` 2/2, `customization-live-approval-and-owner` 3/3, `composed-application-rollback-edges` 2/2.
- **PostgreSQL, after the join, before round 1:** `item-cost-hidden-clicks`, `logical-fields`, `time-billing-invoice-type`, `three-in-one-repair-billed` 1/1 each, `builtin-links` 4/4, `shared-list-names` 6/6, `universal-calculations-2` 13/13 and `-2-posted` 8/8.
- **Unit, integration, agent:** the 291 files that name this code, in parts; those before `entered-units` ran before round 1, except the ones round 1 touches. Red: only `semantic-gateways` and `surface-data-binding` (integration; 20 tests with subtests), **the same 20 on BATCH-263 088454c48 without this packet**.
- **Architecture:** 52 files. Red: the shard check above; and the docker, lock and lease tests that need a real docker (six here, the two lease ones checked red on BATCH-263 too).
- Typecheck, eslint and prettier on touched files, production `tsconfig.build.json`, boundaries, release lineage, app release `--check`, `regen-shared --check`, expected-red `validate` (6286 entries).
- **Not verified:** full CI; the new form clicked in a browser (its HTML and submission are tested; the customer's page and form are fetched over HTTP); a real model drafting; an import of customers with a rate column; printed papers; a server of an older version on such a release (no reader number was raised, and it would show the rate).

## Test it yourself
1. Customize → Add fields → on the customer type: "Own hourly rate", Money, Always CAD. Read who will see it. Approve and publish; type 85.00 on one customer.
2. Customize → Bill clocked time, "always CAD", rate "Own hourly rate of its Customer". Clock 3 hours on a job of that customer and press the button: 255.00.
3. Sign in as a person without the price list reads: the customer page names the field as not shown.
4. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/customer-own-rate.test.ts` (2 minutes): also the price list and the later rate.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"EXT-FIELDS-1","base":"088454c48549dfc1430d2dbb2cf1700dbc8aaee7","head":"47205645e71d96aef4514e526e3dc2561bf26ad6","changedPaths":[".github/workflows/ci.yml","apps/web/src/customize-screen.ts","apps/web/src/surface-composition.ts","package.json","packages/canonical-model/src/layout.ts","packages/canonical-model/src/line-totals.ts","packages/compiler/src/conformance.ts","packages/compiler/src/logical-fields.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply.ts","packages/customization/src/apply/field.ts","packages/customization/src/apply/link.ts","packages/customization/src/apply/shared.ts","packages/customization/src/label-key.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/customization/src/time-billing-draft.ts","packages/postgres-provider/src/customization-service.ts","packages/runtime/src/agreed-prices.ts","packages/runtime/src/calculated-display.ts","packages/runtime/src/item-costs.ts","packages/runtime/src/semantic-operation-gateway.ts","packages/runtime/src/semantic-query-gateway.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/evidence/BATCH-259.expected-red.json","test/evidence/BUILTIN-LINKS-1.expected-red.json","test/evidence/COST-HIDDEN-1.expected-red.json","test/evidence/CUSTOMIZE-6.expected-red.json","test/evidence/EXT-FIELDS-1.expected-red.json","test/helpers/builtin-extension-kinds.ts","test/helpers/builtin-order-journey.ts","test/helpers/customer-rate-fixture.ts","test/helpers/dist-discovery-steps.ts","test/helpers/reachability-producers.ts","test/helpers/time-billing-fixture.ts","test/postgres/customer-own-rate.test.ts","test/postgres/ext-fields.test.ts","test/postgres/ext-links.test.ts","test/postgres/returned-amounts.test.ts","test/unit/agreed-prices.test.ts","test/unit/builtin-links.test.ts","test/unit/customization-ai-draft-slice2.test.ts","test/unit/customization-ai-draft.test.ts","test/unit/ext-fields.test.ts","test/unit/label-key.test.ts","test/unit/location-definition.test.ts","test/unit/logical-field.test.ts","test/unit/logistics-discovery.test.ts","test/unit/time-billing.test.ts"],"symbols":[{"path":"packages/runtime/src/agreed-prices.ts","name":"agreedPriceFieldIds"},{"path":"packages/runtime/src/agreed-prices.ts","name":"fieldsWithheldFrom"},{"path":"packages/customization/src/label-key.ts","name":"returnedAmountProblem"},{"path":"packages/canonical-model/src/layout.ts","name":"isCustomizableRecordType"}]}
```
