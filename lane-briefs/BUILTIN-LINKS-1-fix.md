FIX LANE BUILTIN-LINKS-1. Continue branch packet/BUILTIN-LINKS-1 from its current tip (git fetch origin; git switch packet/BUILTIN-LINKS-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/P2.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
NOTE: this packet was ACCEPTED at 4aabcdd30 and is being merged as-is. Do NOT change branch packet/BUILTIN-LINKS-1. Work on a NEW branch packet/BUILTIN-LINKS-2 cut from that tip (own record; line 3 status as usual) and build what the charter (P2) still lacks: a built-in record as the Raise SOURCE (drop ship: a sale order line raises a purchase order), the payment link, requirement rows 25 and 26, and the blanket agreement price read onto a release (use the universal calculation lookup if origin/packet/UNIVERSAL-CALCULATIONS-2 says 'review fixes done' on line 3 of its record, else say it waits). An order must not link to ANOTHER CUSTOMER'S agreement in the same company (refuse, with a control), a person must not read a price they may not see through a link, and add a control that removes the runtime company check and goes red.

===== REVIEW =====
VERDICT: ACCEPT 4aabcdd30cf5183d24b95583c1f58d3cebfa2887

Reviewed tip 4aabcdd30cf5183d24b95583c1f58d3cebfa2887 of origin/packet/BUILTIN-LINKS-1. Merge-base with origin/claude/batch-241 is fc2b52794874a42b2bfbf0adf867b9910281a4cb (the brief's base); with origin/claude/batch-240 it is 3071170a5 (the template's expected value). The branch merged origin/packet/DOCUMENT-FROM-SOURCE-1 at 186fbe4dd (merge commit 69501f2df; `git show --cc` shows only regenerated package.json and reachability-producers lines, no hand edits). Only this packet's own commits were reviewed: `git diff 69501f2df 4aabcdd30` (24 files, +1215/-56). Read-only review; no test was run by the reviewer. No migration, GRANT, REVOKE, SECURITY DEFINER or search_path line, no reader rung, and no posting-kernel file is in the own diff.

To the fix lane: no silent defect of medium or higher severity was found. Nothing below blocks integration. Do the low items when you next touch these files; the "owner rulings" section is for the orchestrator, not for you.

## Silent defects

None of medium or higher severity. What was traced, so you do not redo it:

- Crossed company on the new link (packages/customization/src/apply/link.ts:66-84, 176-196). The link on a built-in order is an ordinary reference relation; the runtime's `requireRelationTarget` (packages/postgres-provider/src/module-runtime-interpreter.ts:7600-7646) looks the target up in the writer's company, and the storage foreign key carries the company. test/postgres/builtin-links.test.ts proves both for the sales order (runtime refusal and 23503 behind the runtime). Sound, on the existing engine.
- Duplicate raise through the new back link and the self-raise. Both go through the unchanged executor (packages/postgres-provider/src/docgen-capability-executor.ts:680-766): advisory key per source record, revision re-read under it, once-store read under it. The back link is written by the target's own create with the source's stored company. Sound.
- Self-raise skipping a lifecycle. The state field is in `serverWritten` (packages/canonical-model/src/document-generation.ts:104-119), so a self-raise cannot copy "Done" into the new record; the new record always starts in its initial state. The gate is re-checked at the press (executor :405-413) and the revision under the key, so a record that moved between read and create refuses as stale.
- Built-in target fields. A back link bypasses the module's admitted-field list by design, but it must be a reference relation whose source is the target and whose target is the source (document-generation.ts:572-586), and it is a tenant column only.
- Linked-record labels. The list reads the linked record's label only after `authorizeCurrentPolicy` on the linked type's own list permission (packages/runtime/src/semantic-query-gateway.ts:2607-2650). No label leaks to a person without that grant.

## Low severity (list, fix when convenient)

1. ID collision between the built-in order's link and an owner type of the same name. link.ts:87-90 `linkLocal` gives a link on the built-in sales order the local `custom_sales_order_<label>`; an owner-built record type labelled "Sales order" has the entity local `custom_sales_order`, so its link of the same label gets the identical relation, column and action IDs. Scenario: the owner has a record type "Sales order" (DOCUMENT-FROM-SOURCE-1 already tests a renamed sales order copy) with a link "Agreement", then adds "Agreement" on the built-in Sales order. It is refused with "This record type already has a link with that name", which is false for the built-in order. Loud, not silent, but wrong sentence, and any code that reads the owning type off a tenant ID's prefix would pick the wrong type. Fix expected: give built-in-sourced tenant IDs an infix no owner label can produce (or refuse with a sentence that names the clash), and add one unit case.
2. No same-party rule on the hand-made link. A sales order for customer X can be linked to an agreement of customer Y in the same company; nothing reads through the link today, so nothing wrong is stored or priced. This becomes a silent wrong-price path the moment a linked price (row 23, the C1 follow-up) reads the agreement through this link. Fix expected now: one line in the record's follow-ups saying the linked-price packet must check the party; no code.
3. The purchase order link is proven only at apply and compile (dist-discovery P04, unit test). Add the purchase order to the PostgreSQL crossed-company case, or say in the record that it is unproven on PostgreSQL.
4. `linkableBuiltInHeader` (link.ts:66-84) tests `get.legalEntityScope` for presence, while its comment and the control's claim say "exactly one company". Every built-in get today is `exactlyOne`, so nothing is wrong now. Fix expected: test `cardinality === 'exactlyOne'` so the code matches the sentence.

## Announce-themselves issues (one line each)

- Unverified, please add a test: after the link is activated, a person who may read sales orders but has no read grant on the linked owner type may get the whole sales order list denied (the gateway throws on a denied reference label, semantic-query-gateway.ts:2648-2651) rather than a blank cell; built-in sales roles predate the owner type, so this would hit them first.
- The "Add a link" form offers every link target (built-ins included) when the source is a built-in order; choosing one is refused at apply with a plain sentence (customize-screen.ts laterLinkForm).
- Two buttons on one source that raise the same target type share one once-store slot (executor filters by target type, not by button); the second is refused "already raised one". Pre-existing in the dependency.
- H29 (the real handyman Job raising a Job) still does not compile because its parts total counts server-written lines (H29c); row 17 is proven only on a fixture type without a total.
- L68 was re-recorded to "Choose a link on Sales order to Supply contract"; it is closable now by adding the link first, and is still listed refused.
- "Admission by shape" is, in effect, the existing name list `CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS` intersected with "company-scoped get"; that is acceptable, but the record's "not by name" overstates it.
- The record says "Critical paths: none"; the diff adds tenant columns to the built-in order tables and a new way to create same-type records, both through existing engines. Agreed, with the note that the brief asked the lane to say this explicitly per engine (it does, under Decisions).

## Controls

- `bl-shared-builtin-admitted`: genuine for what it removes (the company-scope test in the apply-layer admission), unit only. It is NOT a control for the charter's "link to another company's record refused": no control removes the runtime company lookup or the company-carrying foreign key, so the PostgreSQL crossed-company assertions have never been shown to go red. Add one expected-red on PostgreSQL that drops the company predicate in `requireRelationTarget` for this relation (the test's `/relation target was not found/` must then fail), or state in the record that the claim rests on G16's existing controls and name them.
- `bl-self-raise-ungated`: genuine, partial. It removes the "gated on the starting state" branch only; the "no gate at all" branch stays, which the same test would still catch. Fine as declared.
- `bl-once-dropped`: genuine; it turns off the once-store for non-per-line raises and both declared PostgreSQL assertions must fail.
- Pre-existing tests: five discovery/drafter expectations were re-recorded to the new sentences or to "accepted + compiled"; each stays exact. Nothing was weakened or deleted.

## Generic or one-off

Generic. Both widenings are on existing change kinds, the screen form and the AI drafter read one catalog (`builtInLinkSources`, `raisesItself`), and the unit test compares their bytes. No industry noun in runtime code. No STOP-list item (section 5) is crossed.

## Dependency (DOCUMENT-FROM-SOURCE-1, merged, reviewed separately: ACCEPT 186fbe4dd)

No new defect found in the merged dependency while tracing this packet's paths. The once-store-per-target-type note above lives there.

## Claimed numbers

No migration, no reader rung. PostgreSQL shard `postgres-112` (estimate 240 s) is claimed by test/postgres/builtin-links.test.ts; it is renumbered at integration.

## Was the review steered?

Partly. The framing names "reading a price the person may not see" as a central risk; this diff reads no price anywhere (the linked price was left as a follow-up), so that risk has no surface here and is recorded as low item 2 for the packet that builds it. The framing also assumes the charter was built; see below.

## Rulings for the owner (not for the fix lane)

- The lane narrowed the charter and still recorded BUILT. Section 4.2 P2 promises: a link to a built-in payment (K04), a built-in record as the source of a Raise (row 26, drop ship), and rows 17, 23, 25, 26 plus C05, P04, K04, H27, L68, L69. Delivered and proven: C05, P04, L69, row 17 on a fixture, row 23 in part. Not delivered: K04, rows 25 and 26, built-in as source, L68, and H29 on the real Job. The record says so honestly under follow-ups, but "drop ship" and the "blanket agreement price" are not unlocked by this packet, and a follow-up packet is owed before those rows are counted.
