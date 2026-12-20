FIX LANE SHARED-RECORD-TYPE-1. Continue branch packet/SHARED-RECORD-TYPE-1 from its current tip (git fetch origin; git switch packet/SHARED-RECORD-TYPE-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/SHARED-RECORD-TYPE-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (final):
 1. The AI may PROPOSE the sharing choice, but the owner must see every target, mapped part, added part and left-out part on the review page before approval, and the choice must also be available to a person in Customize without the AI. If a full page is too large for this round, build the smallest real form (per incoming type: use existing or keep both, with the per-part questions) over the existing proposeRecordTypeReuse.
 2. Anything an incoming setup would change on the EXISTING type's approval, lifecycle, posting, stock or layout is an explicit question that names the change; nothing is applied by default. Taking an approval off is never defaulted.
 3. The sharing report is STORED with the change and bound to what is approved, so every approver sees it from every route (status list, Decisions page, after a reload). Use an existing stored field of the patch or preparation if one fits; if that needs a migration, take the next free number and say so. No permission or grant change.
 4. The safe rule when the comparison does not understand a member (stock, line fill, item flow, structure, document generation, layout, list view, choice list, free text holding an id): refuse by name and say what to do. Never report 'same' or 'added' for something not compared.
Fix H1 to H4 and all five mediums. Resolve all type choices first and compare links and rules afterwards (H2). Use exact identity maps, never a prefix or a slug guess (H1, keep-both). Test H1 with tables whose labels differ from 'Lines', H2 with two types where one is shared and one kept, H3 with two approvals on one type where the first removes an approval. One expected-red control per High.
Run the combined-business PostgreSQL shards that use the changed adapter. REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: REVISE bf645ee5f

Independent review of packet SHARED-RECORD-TYPE-1, `b8c587ad3..bf645ee5f` (tip confirmed `bf645ee5fc0d9411adfed4e46f7ccb3ec6e98ae2`).
Method: read-only (`git show` / `git diff`). Nothing was executed, so every finding is **traced in code, not run**.
`R:` = `packages/customization/src/record-type-reuse.ts`.

What is sound: the draft/approve race (stale checks under the release lock), idempotent re-draft, stored records untouched,
field-setting comparison (all 7 settings a custom field has), the combined-business chain entry. What is not: the resolver
identifies line tables, cross-type links and unlabelled rules wrongly, so parts can be reported "same"/"added" while a
reference lands on a different part, and the report the approver sees does not show targets and is not kept.

## High

**H1. A type's first line table is not named the way the resolver assumes — references land on the wrong lines.**
`apply/shared.ts:88-93` + `apply/line-table.ts:97-100`: the first line table of a type is always `<type>_lines`, whatever its
label; only later ones are `<type>_<slug(label)>`. The resolver assumes `<type>_<slug(label)>` everywhere
(`R:369-371, 812, 821-823, 826, 869-871`). Every test labels the table "Lines", which hides it (slug == `lines`).
- Scenario A (added): existing Invoice has first table "Charges" (`custom_invoice_lines`). Incoming Invoice brings "Items" (its
  first, so its own members say `custom_invoice_lines_*`) plus a stock/receive/posting rule on those lines. Resolver adds
  "Items" as a second table (`custom_invoice_items`), reports "lines Items: added", and leaves the rule's
  `custom_invoice_lines_*` IDs unchanged (owner = `custom_invoice`, from == to, so the stale guard `R:426` is empty). If
  Charges has same-named fields (Quantity, Item) the rule now takes stock / posts from business A's Charges lines.
- Scenario B (left out): `forbidden` is set on `entity.custom_invoice_items` (`R:826`) and `lineLocals` on
  `custom_invoice_items`; the real references are `custom_invoice_lines*`, so "left out" refuses nothing and they bind to the
  existing first table.
- Scenario C (same): existing "Items" is the second table, incoming "Items" is the first: reported "same -> custom_invoice_items",
  references go to `custom_invoice_lines` (a different table).
Smallest fix: compute line-table entity IDs with `lineTableEntityId` by position (first of the type = `_lines`) for both the
chain and the incoming set; put the incoming line local -> resulting line local in `locals`; add a unit test with two
differently labelled first tables and a control.

**H2. Parts are compared before the other types' choices are applied — a link or rule is "same" while it means another type.**
`R:718` (`reLocal` swaps only the type's own local), `R:753`, `R:879-882`, `R:899`.
Scenario: both businesses have Job and Invoice with an Invoice -> Job link. Owner: share Invoice, keep both Jobs
(`Job` -> keepBoth "Service job"). Incoming link target is `custom_job`; existing link target is `custom_job` (A's Job); they
compare equal, the link is reported "already there" and the incoming `addLink` is removed (`R:934`). B's invoices can only link
to A's Job; nothing links Invoice to Service job; every B rule through `relation.custom_invoice_job` now walks to A's Job.
Same for a rule that names another renamed/mapped type: judged "same" and dropped. The reverse (two types mapped) gives a false
"target differs". Smallest fix: build the type-level map for all plans first (existing + keepBoth), apply it to link targets
and rules before comparing.

**H3. Rules are keyed by kind (+ `label`) in a Map — same-kind rules collapse; one can go through unlisted, including one that removes a control.**
`R:110-113, 154, 877`; `assertEveryPartListed` uses the same Map (`R:488-495`) so it cannot see it.
`requireApproval`, `addLinkedStep` (their name is `action`, not `label`) and `extendLifecycle` have no label, so a type with
two of them keeps only the last (all three are change-set members, `patch.ts:543-545`).
Scenario: existing Invoice has approval on "Issue" (recorded first) and on "Void". Incoming brings
`requireApproval Issue required:false` then the identical `requireApproval Void`. Both Maps hold Void -> "rule
requireApproval: already there". The Issue member is neither compared nor listed and is emitted onto the existing Invoice:
it takes off business A's approval on Issue (`patch.ts:243-247`: `required:false` takes the block off). `addLinkedStep remove:true`
likewise removes A's linked step. A "leave out requireApproval" choice leaves out only the last one.
Also: an entity-keyed rule with no existing counterpart is reported only as "added" (`R:895-897`) although
`extendLifecycle`, `requireApproval` (on or off) and `addLinkedStep` (add or remove) change the existing type's behaviour for the
first business. Record claim 3 ("an existing lifecycle, permission or binding is never changed") does not hold.
Smallest fix: key rules by kind + a per-kind discriminator (`label` ?? `action` ?? index), refuse duplicates of one key, and
report a behaviour-changing rule on a type that already exists as a question ("changes the existing Invoice"), not "added".

**H4. The report the approver sees does not say what a part became, and is not kept.**
- `apps/web/src/customize-screen.ts:2981-2990`: the heading is "<incoming>: uses the existing record type" with no name of the
  existing type; each line is "field X: mapped" with no target (`to` is never rendered); keep-both does not show the new name.
  A mapped part produces no line in the diff, so "Net weight: mapped" (onto Gross weight, same kg/scale) is all anyone sees.
  `use.entity` may be any Customize-built type, not only the colliding one, so "Work ticket: uses the existing record type"
  is possible with nothing saying which.
- The report exists only in the response to the draft call (`customization-service.ts:2825`); it is not stored. The status
  list's Approve button (`customize-screen.ts:1522`) and `approve(patchId)` (`customization-service.ts:3325`) carry none of
  it. A person approving from the list, after a reload, or as a second approver sees only the additive diff: nothing about
  left-out rules, mapped fields, or the choice itself.
Smallest fix: render `to` with the existing label and the existing type's label; store the report with the patch row
(or re-derive it at approval from a stored copy of the choice) and show it wherever Approve is offered.

## Medium

**M1. Members that name the type by another key are never compared or listed.** `entityField` reads only `.entity`
(`R:100-103, 149`). Not parts: `declareLineStock`, `declareLineFill`, `declareItemFlow`, `declareStructure` (`recordType`),
`declareDocumentGeneration` (`source`), `arrangeLayout` / `saveListView` (`surface`), `addChoice` (`enumField`),
`declareJournalCostObject` (`entityId`), booking, report and template members, and every member on a line-table entity.
With the same label their IDs already equal the existing ones, so they apply straight onto the existing type: an incoming
layout hides/relabels A's fields, `addChoice` extends A's choice list. They are in the diff but not in the report, and an
identical stock binding is refused by apply ("These lines already take stock") with no "same / leave out" answer. The brief
asked for posting and stock bindings by name. (Permission, role, workflow, validation and move-guard kinds cannot ride a
change set — `patch.ts:473-552` vs `:648-700` — so they cannot arrive with `reuse` at all: a starter that needs them drafts
them separately, by hand-written IDs, with no rewrite.) Fix: classify a member as
a part of the type when any ID in it resolves to the type or its line tables; at minimum list them under "also changes".

**M2. Label references are not rewritten or refused.** Rewrite and both guards work on ID strings only (`R:254, 383-391, 401`).
`currency: {kind:'stored', fieldLabel:'Currency'}` on an added money field binds by label on the existing type
(`apply/field-definition.ts:189`): if the
incoming Currency field was left out or added under a new label, the money field reads the existing Currency field (wrong
currency), silently; the left-out check is skipped for the type's own emitted members (`R:400`). Same for lifecycle state /
action labels when the incoming lifecycle was left out: approvals and linked steps bind to the existing
lifecycle's same-named state (this half is inferred from the schemas, not traced in apply). Fix: check `fieldLabel` against the plan; refuse dependents of a left-out lifecycle.

**M3. Compared state is the first recorded form, not the current one.** `existingTypes` (`R:160-170`) reads `addRecordType`,
`addField`, `addLink`, `addLineTable` only. A later `addChoice` on the existing field is ignored (`R:177`): an incoming list
equal to today's list is "choices differ" and cannot be mapped; `extendLifecycle` likewise. Fields made by
`addDateTimeField`, `addAddressField`, `addDocumentField`, calculated fields are invisible, so a same-named incoming plain
field is "added" and then refused by apply. Safe direction, but the owner is stuck.

**M4. Missing required field is added as required with no question** (`R:641-645`; `apply/field.ts:302-314` keeps `required`
on tenant types), while a required link asks (`R:742-748`). Business A's existing invoices have no value and A's staff must
now fill B's field. Report says only "added". Fix: ask, as for links.

**M5. Choices naming no part are ignored** (`R:543-552`). A misspelled `leaveOut` silently becomes map/add. Two incoming fields
can map onto one existing field (first-field fallback `R:621-623` plus a same-named field, or two `map` choices): no check.
Duplicate reuse entries for one type: first wins (`R:331`). Fix: refuse unknown part names and non-injective maps.

**M6. Keep both: no exact identity map** (`R:537`), only the prefix rule. With an incoming or existing type "Invoice batch", the
kept-both Invoice's field "Batch no" (`field.custom_invoice_batch_no`) is owned by the longer local, not rewritten, and the
stale guard (`R:436-438`) skips it for the same reason: it points at the existing Invoice's field if one exists. Fix: fill
`ids` for every own field, link and line table in `keepBoth` too.

**M7. The owner cannot make the choice by hand in the product.** No form sends `reuse`; `proposeRecordTypeReuse` has no caller in
`apps/` (recorded as a follow-up). The only product path is the model. `CUSTOMIZE_RECORD_TYPE_EXISTS` is repairable and the
guidance tells the model to add `reuse` (`ai-draft-kinds.ts:572`), so the model picks existing/keep-both and per-part
map/leave-out in a repair turn; the owner first learns of it on the review page, which (H4) omits targets and cannot be edited.
The brief says "the owner sees and edits". See owner rulings.

## Low
- More than 16 resulting members (a type with many missing fields) -> "the resolved change is not well formed" (`customization-service.ts:2445-2450`), no usable text.
- Emitted links sit at the `addRecordType` position (`R:934`), possibly before a target type added later in the set -> ordinary not-found refusal.
- Refusal text: `describe` (`R:201-209`) omits scale, choices, unique -> "scale differ: quantity in kg here, quantity in kg on Invoice"; grammar "unit differ"; raw kind names and IDs ("rule declareLifecycle", "refers to northstar.app:field...").
- `screens` / `pickFrom` of an incoming `addField` are dropped (`R:628-632`); recording re-adds `screens`.
- Proposal -> draft is recomputed against the then-current chain with no binding; harmless (the drafted report is current).
- `combined-business-compose.test.ts:77`: `assert.equal(applied.status, 'refused')` removed; the code assert that stays implies it.
- A lone `addRecordType` cannot carry `reuse` (change set needs 2 members): keep-both for a single type is not expressible.

## Answers to the seven questions
1. No merge happens without a `reuse` entry (else `CUSTOMIZE_RECORD_TYPE_EXISTS`, or `CHOICE_NEEDED` when a list is present); `apply.ts:188-197` refuses an unresolved one. But members can change the existing type unlisted (H3, M1), and the report is neither complete, nor shows targets, nor is bound to approval (H4).
2. Compared — field: kind, unit, currency, scale, choices, required, unique (all there is). Link: target, required, recipient scope. Line table: whole member. Type: company ownership, catalog prices. Entity-keyed rules (lifecycle, open item, open-item posting, document tax/match, approval): whole member minus `shape`. Can differ and still read "same"/"added": line-table identity (H1), link target across a renamed type (H2), a second same-kind rule (H3), stock/fill/flow/structure bindings, layouts, choice lists (M1), stored-currency by label (M2), required on a missing field (M4). Search, personal-data class and retention are not field settings here.
3. Real: fresh label -> fresh local, so entity, page, table, permission and operation IDs do not clash; taken labels are refused (`R:515-526`). Gaps: M6, H2, the report does not show the new name, unit-test only (no PostgreSQL proof).
4. Structured IDs anywhere in a member are rewritten (exact, then longest local prefix). Missed: line-table IDs (H1), cross-type comparison (H2), label references (M2), prefix ambiguity (M6).
5. Sound: resolve reads the active chain; recording rechecks the revision under the lock (`customization-service.ts:2637-2650`); approve refuses a changed parent (`:3349-3356`); retries reuse the patch by parent + digest.
6. M7 + H4. Refusal text is readable for fields, rough for rules (Low).
7. Proven as far as a unit test can: the H35 entry is asserted deep-equal (strict) to the former hand-typed link and is re-parsed, and the recorded payload is `canonicalize(patch)` (`customization-service.ts:2607`), so the chain bytes are unchanged. Controls (4) are genuine mutations of the three briefed harms. `changeSet` gains an optional input-only key; no recorded bytes change. Not proven: see below.

## Follow-ups
- Unit tests: first line table with a label other than "Lines"; share Invoice + keep both Jobs; two `requireApproval` on one type; keep-both next to a longer-named type. One control each for H1 and H2.
- PostgreSQL proof for keep both, and for a shared type with posting + stock lines.
- Customize page to import a set and answer per part (already filed by the lane).

## Not checked
- Nothing was run: no unit, PostgreSQL, expected-red or typecheck. The lane's own runs were on Node 22.23.5, not the 22.22.2 pin, and it did not run the combined-business PostgreSQL shards, `dependency-boundaries`, browser suites or full CI.
- IDs inside free text (workflow body stored by digest, logic-block source, document template text) under keep both / a differently named type.
- AI tool-schema or prompt snapshots outside the 13 files the lane ran; `checkStaffAuthor` / RLS on the unwired `proposeRecordTypeReuse`.
- Platform-upgrade replay of a resolved change.

## Owner rulings
1. May the model make the reuse choice (use existing / keep both / leave a rule out) in a repair turn with the owner only seeing the result on the review page, or must it stop and ask? Recommended: model may propose; the page must show every target and left-out part (H4) and stay refusable; hand editing follows with the Customize page.
2. Is "the rule is in the diff" enough for a change to an existing type's approval, lifecycle, layout or access brought by the second setup, or must each be an explicit question? Recommended: explicit question (H3, M1): the first business's staff are affected.
3. Should the reuse report be stored with the change so any approver sees it? Recommended: yes.
