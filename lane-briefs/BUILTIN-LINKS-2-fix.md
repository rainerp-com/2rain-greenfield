FIX LANE BUILTIN-LINKS-2. Continue branch packet/BUILTIN-LINKS-2 from its current tip (git fetch origin; git switch packet/BUILTIN-LINKS-2; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/BUILTIN-LINKS-1-fix.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS. (1) The drop-ship press (and every button that copies a quantity from one line to another) carries the line's UNIT with the quantity; when the target cannot hold that unit it converts through the item's unit table exactly, and refuses with a readable message when no exact conversion exists. Never copy a bare number. Test: sales line 2 CS -> purchase line 2 CS (or the exact each-equivalent), plus a control. (2) Put the PostgreSQL test file in a shard that exists in package.json and CI (never an unwired shard name); the orchestrator renumbers at integration. (3) Add a control for the revoked-grant claim. (4) The supplier on a raised purchase order is chosen with the ordinary record picker (search by name), not a pasted record id. Rulings kept: the same-customer guard stays an owner-added validation; a button may copy any stored field the pressing person is allowed to read, and nothing else.

===== REVIEW =====
VERDICT: REVISE 5f3c5120cfdcb0935c0cabe87fa28f7c75d3e138

First review of origin/packet/BUILTIN-LINKS-2 at 5f3c5120cfdcb0935c0cabe87fa28f7c75d3e138. Diff base: merge-base with origin/packet/BUILTIN-LINKS-1 = 4aabcdd30cf5183d24b95583c1f58d3cebfa2887 (that packet's accepted tip, as expected). 16 files, +1283/-16. Read-only, by reading the code; nothing was executed, so the record's gate counts are not confirmed here. No migration, no GRANT/REVOKE/SECURITY DEFINER/search_path line, no reader rung, no posting-kernel file. The record-claim head f4e0d5684f1766f7d668631cbe968ffac25eb661 is the last code commit; the two later commits change only the record.

You are the fix lane. You have not seen this review. Continue branch packet/BUILTIN-LINKS-2 from this tip (never rebase or force-push). There is ONE silent defect to fix (S1: a drop-ship press drops the line's unit and stores a wrong quantity on the purchase order). Fix it with a PostgreSQL test and an expected-red control, wire the PostgreSQL shard (announce 1), add the one missing control named under Controls, and leave everything else as it is: the rest of the packet is sound. The "rulings for the owner" section is for the orchestrator.

## Brief items: what is really built (code, not record)

- Built-in record as Raise SOURCE (drop ship, row 26): BUILT. `packages/canonical-model/src/document-generation.ts` 516-550 `builtInGenerationSource` (first-party type Customize extends, not a line, own get scoped to exactly one company: today the sales and purchase order only; item, location and party have no such get) and 582-590 in the binder. The press runs the UNCHANGED docgen executor: source read through its own get in its stored company, source read grant plus the generation grant, the purchase order's own create, the once-store. Proven on PostgreSQL (one draft purchase order, lines 5 and 3, own company, no price, second press refused).
- Same-customer rule on the agreement link: BUILT as an owner-declared `addValidation` comparison, not a platform rule. `packages/canonical-model/src/formula-validation-path.ts` 38-54 lets a built-in order be the source of a linked read; the compiler witness search (`packages/compiler/src/formula-validation-plan.ts` 254-264, 306-371) lets an equality with a linked field bind to update. Proven on PostgreSQL on create and on an edit of the customer.
- Control that removes the runtime company check: BUILT and genuine (see Controls).
- Payment link: only a link FROM an owner record TO the payment (unit-proven); a link ON the payment is not built (owner ruling asked).
- Row 25 (credit note target): NOT built, reason given. Blanket agreement price onto a release (row 23): NOT built, waits on UNIVERSAL-CALCULATIONS-2 as the brief allowed. "A person must not read a price they may not see through a link": no price is read anywhere in this diff, so there is nothing to guard yet; the revoked-grant test covers the party rule's read only.

## Silent defects (fix this)

### S1 (MEDIUM, wrong quantity on a purchase order) — the drop-ship press copies a sales line's quantity and drops its unit

Files: `packages/canonical-model/src/document-generation.ts` 516-550 and 582-590 (a built-in source is admitted with no say from its module about what a button may read), and the line read in `packages/postgres-provider/src/docgen-capability-executor.ts` 436-448 (unchanged; it copies the mapped columns as they are).

The purchase order line has no unit field: its quantity means the item's own (base) unit. The purchase order's admission therefore offers only item and quantity, so the button copies `sales_order_line_ordered_quantity` and nothing can carry `sales_order_line_unit_id`. But the sales order line's unit is free text at save (`packages/domain/src/sales/definition.ts` 519-527); it is compared with the item's base unit only at reservation (`packages/postgres-provider/src/fulfillment-lifecycle.ts` 820-838), a step a drop-ship line need never reach. A line in another unit is reachable three ways, one of them Customize alone: (a) the sales order's own Raise admission lists the line unit as button-fillable (`sales/definition.ts` 680-685, DOCUMENT-FROM-SOURCE-1), so an owner record whose lines say "2 CS" raises a sales order line "2 CS"; (b) an import; (c) an API write. The order screen itself derives the unit from the item (`packages/domain/src/app/order-entry.ts` 540-549), so a clerk typing on the built-in screen cannot.

Failing scenario. Item GLOVE, base unit EA, sold by the case of 24. An owner-built quote with a line "2, CS" raises a sales order (line: 2 CS). On that order "Order from supplier" is pressed. Result: a draft purchase order line GLOVE, quantity 2, which the purchase order reads as 2 each. Nothing refuses, at the press or later; on a drop ship nobody in the warehouse sees the goods, so 2 gloves instead of 48 reach the customer unless the buyer notices a bare "2" on the draft.

Fix expected. Let the built-in source's own module say what a button may read from it, as the target's module already says what a button may fill (`generationTarget`): at least, for the line table, which field is the quantity's unit and which is the item. Then, at the press, when a copied line quantity comes from a source line that declares a unit and the target line takes no unit, refuse the press unless every copied line's unit equals its item's base unit (read in the same transaction, same tenant and company scope as the lines), with a plain sentence naming the line ("Line 1 is in CS; a purchase order line is in the item's own unit, EA"). Nothing is created on refusal. If you find a smaller generic place for the same refusal, take it, but do not key it on the names "sales order" or "purchase order", and do not change what the sales order line accepts at save (DOCUMENT-FROM-SOURCE-1's tests write a unit there). Add to `test/postgres/builtin-links-2.test.ts`: a sales order with one line in the base unit and one line saved with unit "CS" (the line's own create accepts it); the press is refused with that sentence and the purchase order count does not move; with both lines in EA it raises as today. Add an expected-red control that removes the unit comparison, killed by the refused-press assertion. Because that control REMOVES a refusal, declare the message your assertion prints when the press wrongly succeeds, not a validator's text.

While you are in that declaration (LOW, same root cause): with no module-declared source list, a button on a purchase order may copy any stored field of it, including the line "Unit cost", into an owner-built record that has its own read grant. That is the value the purchase order's target admission deliberately withholds from buttons (`packages/domain/src/purchasing/definition.ts` 648-656, "who sees cost"). No separate cost permission exists today, so nothing is bypassed yet, and the owner approves the copy; but if you add a source declaration, leave line cost out of it and say so in the record. Otherwise list it as an owner ruling.

## Traced and sound, so you do not redo it

- Crossed company. Link write: `requireRelationTarget` (`packages/postgres-provider/src/module-runtime-interpreter.ts` 7600, company predicate at 7624) plus the company-carrying foreign key; now shown red. Linked read for the rule: `loadFormulaPaths` (6396-6526, unchanged) reads the target only in the source record's own company and only over a link whose foreign key carries the company column, else the operand is unreadable and the write is refused. Raise: the executor writes the target in the source's stored company.
- Fields the viewer may not read. The rule's read requires the linked type's read query to be authorized BEFORE absence is decided (6466-6479); without it the write is refused `MODULE_VALIDATION_OPERAND_UNREADABLE` and nothing of the agreement is returned (PostgreSQL case). The Raise needs the source's read grant; no sales or purchase order field carries a confidential/restricted classification, so there is no field-level rule to bypass.
- Archived target. The rule's read filters archived targets (6508-6514): an order still linked to an archived agreement reads as unreadable, so an edit of its customer is REFUSED, never stored against a stale or wrong value. Fail closed.
- Setting the link later. `linkSetBindings` (7783-7807) applies every rule bound to an update of the same record type that reads through the link, so the party rule also guards a later link set; unchanged engine, not tested here for the built-in order (announce 4).
- Witness widening. It runs only when every single-fixture proof fails (`!proved`, line 254), so every release that compiled before compiles to the same witnesses; a satisfying AND a violating example are still required per operation and still executed at activation (the party-rule control shows activation refusing the release).

Low:

1. (Now S1 above.)
2. Supplier typed as text. The purchase order's supplier is a text id; the owner's "Drop ship supplier" is a text field copied into it. I found no server-side check in the purchase order's create that the id names a live supplier (searched `packages/postgres-provider/src` for the field; `packages/domain/src/app/record-references.ts` feeds the screens and the agent, not the write). Not fully traced, so treat as unverified; it is pre-existing for any Raise into a purchase order since X5-DOCGEN-3b. If true, a mistyped id gives a draft purchase order with an unknown supplier, visible on the draft. Fix expected: none here; say in the record what the create does with an unknown id. See "Can an owner use it".
3. The party rule compares two stored texts. It is checked when the order is created, when its customer or its agreement link changes; it is NOT re-checked when someone later edits the agreement's own "Customer id". Orders already linked then disagree with their agreement until next edited. The record already says the linked-price packet must check the party at price-read time; keep that sentence, it is load-bearing.
4. An order with no agreement link passes the rule (absent never refuses). Intended; say so in the validation's approval text if it does not already.
5. Carried from BUILTIN-LINKS-1 and untouched by instruction: the link ID collision with an owner type named like the built-in order, and `linkableBuiltInHeader` testing presence instead of `exactlyOne`. Still owed by the next packet that edits `packages/customization/src/apply/link.ts`.

## Announce-themselves issues

1. `test/postgres/builtin-links-2.test.ts` claims shard `postgres-113`, and NO `test:postgres:113` script, CI job, `run-matrix.sh` line or `postgresSuiteProducer` exists (`package.json` ends at `test:postgres:112`, `.github/workflows/ci.yml` at 112). Wire it in this fix round (regenerate with `scripts/regen-shared.mjs`, keep producer order; the number is renumbered again at integration). Until then the four PostgreSQL cases are in no suite; whether the expected-red runner would still run the three PostgreSQL controls on its own was not checked.
2. The button can be pressed in any sales order state unless the owner limits it ("whenStates"): a cancelled or draft order can raise a purchase order. Owner's choice; mention it in the form hint.
3. "Once" is per source record: lines added to the sales order after the press are not ordered; the second press is refused "already raised one".
4. Untested here: setting or changing the Agreement link on an existing order against the party rule (see above); the revoked-grant case does not assert that the sales order LIST still answers (`builtin-links-2.test.ts` 442 only checks no agreement label appears), so the first review's question (whole list denied vs blank cell) stays open, as the record admits.
5. The compiler edits (`formula-validation-plan.ts`, `formula-validation-witness.ts`, `formula-validation-path.ts`) are outside the packet's topic and apply to every record type's rules; disclosed in the record. Expect conflicts with any packet touching the validation planner.
6. `dist-discovery` S10 is re-recorded to accepted + compiled with `drafter: false` kept, while `test/unit/builtin-links-2.test.ts` shows the scripted drafter drafting the same button; align the flag or say why.
7. Not verified by the lane: full CI, a browser run, BUILTIN-LINKS-1's own PostgreSQL file after the binder change.

## Controls

- `bl2-runtime-company-lookup`: genuine. The `original` is the single company predicate inside `requireRelationTarget` (line 7624); without it the lookup finds the other company's agreement and the refusal becomes a storage failure, so `/relation target was not found/` fails. This closes the first review's missing control.
- `bl2-party-rule-reads-the-agreement`: genuine for the party rule (first kill: activation's own negative example is no longer refused, so the rule cannot go live). Its SECOND kill ("the write is refused without the agreement read") is a knock-on of that failed activation, not a removal of the read-grant gate: under the mutation a revoked grant still yields unreadable. So the revoked-grant claim has no control of its own in this packet; it rests on the unchanged check at `module-runtime-interpreter.ts` 6473 and whatever G16/X3 controls cover it (not confirmed here). Add one expected-red that drops `!authorizedQueries.has(path.readQueryId)` at 6473 with the revoked-grant subtest as its kill, or name the existing control in the record.
- `bl2-drop-ship-once`: genuine (same once-store line as BUILTIN-LINKS-1's control, `docgen-capability-executor.ts` 316, killed by the new drop-ship case).
- `bl2-source-shape`: genuine (every company-scoped first-party header becomes a source; both unit kills fail).
- `bl2-builtin-source-never-bills`: genuine.
- Missing, required: the control for S1 above.
- Missing: no control on the witness widening (`!proved` gate) or on the `resolveValidationPath` change; both are admission widenings whose safety rests on the unchanged runtime read, so this is a gap to list, not a false control.
- Pre-existing tests: `docgen-customize` D11 swaps the refused first-party source from the sales order to the customer payment and adds the sales order's new refusal sentence; `dist-discovery` S10 goes from refused to accepted + compiled. Both exact; nothing weakened or deleted.

## Generic or one-off

Generic. Both widenings are on existing change kinds, admitted by shape, offered by the one catalog the screen form and the AI drafter share (unit test compares their bytes). No industry noun in runtime code; "drop ship" exists only in tests and the record.

## Can an owner use it from Customize today?

Not yet for drop ship (S1), and then only partly: the button and the rule can both be built from the Customize forms, but the supplier (and the agreement's customer) must be held as a typed or pasted record ID in a text field, because built-in orders store parties as text IDs and a link cannot be copied into them; realistic use needs a picker-backed field.

## Claimed numbers

No migration, no reader rung. PostgreSQL shard `postgres-113` (estimate 260 s), unwired (announce 1).

## Rulings for the owner (not for the fix lane)

- The same-customer guard is an owner-added validation, not built into the link. Reasonable today, but it means every owner who links orders to agreements must remember to add it; the linked-price packet must not rely on it being present.
- "Link ON the payment" (K04 as worded) is left as an owner ruling; only a link TO the payment exists. Agreed.
- Recorded BUILT with rows 25 and 23 still open. The record says so plainly; do not count those rows.
- Drop ship is counted as closed (S10), though the supplier is a pasted ID and S1 is open. Do not count it until S1 is fixed; after that count it as mechanically closed, not yet usable by a clerk.
- A built-in order is admitted as a source with every stored field copyable, purchase cost included, by the owner's approval alone. If "who sees cost" is ever to be a separate permission, the source needs a module-declared list first (see S1's last paragraph).

## Was the review steered?

Partly. The named risks (crossed company, unreadable fields, archived target) all sit in unchanged engines that fail closed, and I found nothing there. The defect (a dropped unit, so a wrong quantity) and the two things an owner will feel (the unwired PostgreSQL shard, the pasted supplier ID) were outside the framing; the template's own question found S1.
