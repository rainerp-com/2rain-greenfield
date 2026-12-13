VERDICT: MERGE (onto the integration train; 6 numbered follow-ups in section 6, none blocks the merge; full CI is still owed and was not run by anyone yet)

PLAIN SUMMARY (for the owner)
The three pieces work as the plan says: project totals now survive a time clock, work log or bay booking; a total can count only records in chosen stages (approved change orders); phases stay their own records. All are options on existing Customize blocks, no fabrication screen.
No money, permission, database grant or Critical file is touched, and I found no way for a total to reach an invoice or a price: totals are computed when the record is opened, and the Raise button, open items and rate plans cannot read one.
Two things are thinner than the plan and not said in the record: there is no screen form for "only these stages" (no "Add a total" form exists on this base at all, so it is assistant-only), and apps with a billing rate plan, or later a Bill button, still lose all their totals until one more table row is added.
I read the code and tests; I did not run them (read-only, no pnpm). The lane's local runs are its own claim; the full CI run on the train is the real proof.

======================================================================
0. WHAT WAS READ
======================================================================
Range reviewed: ec0679c7f..6bef0b5fa on origin/packet/FAB-GAPS-3-S1 (6 commits: 12187b8be, ce34c360f, ef7013462, 7d5da9e42, b3e12e3e2, 6bef0b5fa).
ec0679c7f is the two-parent merge of origin/packet/TRAIN-2 72a9839de and origin/packet/ROLLUPS-S1 93ba2fae9, so the range holds only this packet's own work.
Design note and design read were read from origin/packet/FAB-GAPS-3-DESIGN a38a45fd6 (that branch is NOT merged into the packet branch; checked: docs/design-notes/FAB-GAPS-3.md and the design read do not exist in the packet tree).
Method: per-commit patches plus an exported snapshot of the head tree in a scratch folder. Nothing was checked out, edited, committed or run. Tests and the 7 controls were checked by reading, not by execution.

======================================================================
1. DOES EACH OF F1-F3 DO WHAT THE AMENDED NOTE SAYS?
======================================================================
F1 (totals survive a time clock): YES, with one narrower-than-note area.
- directlyWrittenEntityIds now asks capabilityInserts(operation, revision) first: `none` adds nothing, `entities` adds exactly those types, anything else falls through to the old module-wide rule. The relation closure and open items are unchanged and are seeded from the narrowed set.
- `none` rows checked against the provider: time-clock.ts, work-log.ts and booking-capability-executor.ts only SELECT from module tables (no insert). Line fill inserts each line with the line type's create definition and calls lockTotalledParents itself (module-runtime-interpreter.ts:1596).
- Docgen create -> the generated type and its lines (conservative: the executor already uses the generic create). Line-stock draft -> the slip or return it reads back, plus lines (apply/line-stock.ts:664, 706).
- Narrower than the note: the note's table gives billing generate / quote / terms "the invoice document + its lines"; the build leaves all three module-wide. The billing-terms operation reads back the host record (apply/billing-binding.ts:468), so any app with a Customize rate plan still has every total refused. Fail closed, not a fab blocker, stated in claim 1 but not listed under Decisions as a departure. Same for docgen `bill`: unknown until classified (follow-up 2).

F2 (only approved change orders count): YES in the compiler and drafter; the form is NOT built.
- `stages` (1-12 labels) is lowered at apply to equal-terms on the counted type's state field, by state ID, ANDed with `where`; several stages become one `any` group. The binder admits the term only for the counted type's own active lifecycle and a stage it has.
- Refusals in words match the note (unknown stage, no stages, stage no longer there).
- No runtime or SQL change, so no reader rung: plausible by reading (the provider resolves a filter field to its column by canonical field ID, and the state column carries the state field's ID, as the transition writer shows), and the record says so openly (design said one rung). The hard proof is the lane's own PostgreSQL run of the F2 test, which I did not run.
- The note's "Form: Add a total shows Only records in stage(s) checkboxes" does not exist. There is no form for a total anywhere in apps/web/src on this base, so stages are reachable by the assistant or JSON only. By the audit's own rule (form OR drafter) row 10 may close, but the audit row now reads as if the form takes stages, and the record does not disclose the gap (follow-up 1).

F3 (phases stay records): YES for guidance; thinner than the note on form and eval.
- PHASE_AS_RECORD_GUIDANCE is appended to the addRecordType and addLineTable drafter entries; a hint paragraph sits in the Line table section of the record-type form; nested lines stay refused at apply by ROLLUPS-S1.
- Not built: the note's prefilled "Add a record type" button (disclosed: no standalone line-table form exists) and the note's "one eval" of the drafter. A04b is a scripted change set, not a drafter run, so "Test it yourself" step 5 (the assistant proposes a Phase record) is not proven by any test (follow-up 4).

Generic blocks, no one-off screens: HELD. Nothing names fabrication, project or phase in product code except the example words inside the guidance sentence and hint.

======================================================================
2. AMENDMENTS 1-7
======================================================================
A1 preconditions: APPLIED as ruled. ROLLUPS-S1 is merged in; FAB-GAPS-2 is on the TRAIN-2 base (fab-gaps-2.test.ts is in the unit list). Built on a train, not main, per the orchestrator ruling of 2026-12-11.
A2 key by (capability, variant): APPLIED. Variant = the declared generation's target.kind; an unlisted variant is unknown (tested with a forged `bill`).
A3 line fill classified and proven: APPLIED. `none`, with a PostgreSQL test (a 3-line fill against maximum 2 is refused whole) and a control that removes the lock call.
A4 default unknown + build-failing list + C-F1c: APPLIED. The listing test scans package sources and the release for capability IDs and requires a row for each (and at least 40 found). Limit: an ID built from a template string would be missed, but the default for a missing row is fail closed, so that cannot open the gate.
A5 every stage mover proven to lock the parent: APPLIED IN A DIFFERENT, STRICTER FORM (disclosed), WITH ONE HOLE THAT IS CLOSED ONLY BY F1's `unknown` ROWS.
   - No PostgreSQL test per capability. Instead a capability operation that declares a move of the counted type's lifecycle (effect.transitions) makes the stage total refuse outright. Only line-stock operations declare moves in Customize today, on their own minted slips.
   - Verified by reading: the generic transition does take the parent lock (module-runtime-interpreter.ts:2119 calls lockTotalledParents with the transition's definition, whose totalledRelations carry transitionLocked, projections.ts:3690). Linked step, move approval and customer decide/sign are not capability state writers (none of them imports the state writer), so they ride that path.
   - The hole: record claim 5 says "every other stage move is the generic transition". That is not what the state writer enforces. record-state-move.ts refuses an undeclared capability move only "when the operation declares any move or the record type carries an approval" (`!declared && (effect.moves !== undefined || approved.length > 0)`). A capability that declares no moves at all can still move a record's stage, takes no parent lock, and is invisible to aggregateStageField. The executors that can move stages this way (document stock, open items, settlement, purchasing, fulfilment) are all `unknown` in the F1 table, so every type in their module is already refused as server-written and no stage total over them compiles today. Nothing is open now, but the safety comes from F1's rows, not from the A5 rule (follow-up 3).
   - Also not proven: a test that a rule reading a stage total is serialised against a concurrent stage move; the packet has one unit assertion that the Visit transition is in transitionLocked and relies on the existing G13 lock tests.
A6 retired stage refused at publish: APPLIED (wording differs slightly: "a stage it no longer has"). A published lifecycle grows add-only today (apply/lifecycle.ts:33), so the case cannot be reached through Customize yet; the test forges the state ID, which is the only way to exercise it.
A7 F2 owns stages + childLifecycles: HALF APPLIED. The catalog and its comment are in targets.ts. The second half, "record in the CROSS-RECORD design that S2 must reuse it", is not in this range (no CROSS-RECORD doc is touched) (follow-up 5).

======================================================================
3. MONEY, PERMISSION, SQL GRANT, CRITICAL PATH
======================================================================
Verified, the record's statement holds.
- Critical pathspecs (AGENTS.md lines 80-89): none of the 18 changed paths matches. No file under db/migrations, no trust, activation, materializer, posting service, stock serializer or engines manifest.
- No SQL, no migration, no rung, no permission minted, no grant. The one provider file named anywhere is only the target of an expected-red control (a mutation applied and restored by the control runner), not a change.
- Does any total feed an invoice or a price? NO path found on this base; each consumer below was read unless marked.
  - Totals are computed on read only (`materialize: 'onRead'`); a stored total is refused (line-totals.ts:2445), and a stored derived value cannot read a total (line-totals.ts:2050), so a total cannot be copied into a stored field and travel from there.
  - Raise (document generation): rollups and derived totals are "cannot be read from" and "never a mapping target" (canonical-model/src/document-generation.ts:70-97).
  - Open items (the amount an invoice posts): the Customize block resolves its amount field in `fields` only (open-item-role.ts:153, 400) and a total lives only in `rollups` (apply/derived-value.ts:229), so a total cannot be named; the binder also keeps a `computed` set of rollups and derived totals (canonical-model/src/open-item.ts:488).
  - Billing rate plans: fields are resolved from `fields` (apply/billing-binding.ts:685), same reason. Read at that one site, not role by role.
  - Checked by keyword only, not read: settlement stated_total, the approvedValue gated write, and whether a quote or invoice TEMPLATE can print a total. If a template can print one, a stage total could appear as a figure on a customer-facing quote. That is display, not posting or pricing, but the owner should know if F2 totals are put on quotes.
  So F1-F3 stay non-Critical.
- Two things to keep in view, neither makes this packet Critical: (a) a total can be read by a validation rule, so a stage total can gate a move (that is a rule, not money); (b) if a later slice lets Bill or a price read a total (X5 slice 3/4, F7), that slice is Critical and must re-read F2's stage filter and F1's table as money inputs.

======================================================================
4. DO THE TESTS AND CONTROLS PROVE THE CLAIMS?
======================================================================
Read against the code; each control's replacement and expected message were matched to a real assertion.
- fab3-f1-docgen-create-inserts (C-F1a): create -> none. Kills two tests: the classification assertion and the end-to-end one (a count of Tasks on Visit would bind). Proves the claim. GOOD.
- fab3-f1-line-stock-inserts (C-F1b): kills only a classification assertion on a FORGED operation (the Raise operation with its capability ID swapped). The note asked for "a total over slip lines compiles -> red". The record explains why (the slip is refused twice), which is true, but it means no test uses a real declareLineStock release. Proves the row, not the behaviour. ACCEPTABLE, weaker than designed.
- fab3-f1-default-module-wide (C-F1c): default -> none. First red is the unlisted-variant assertion ("is not module-wide"), then the missing-row one. Fails for the stated reason. GOOD.
- fab3-f1-line-fill-locks (PG): removes the lock call at the line-fill insert; the fill past the maximum would then succeed. Fails for the stated reason. GOOD. Note it proves the fill takes the lock itself, which is what matters.
- fab3-f2-stage-by-id (C-F2): label instead of ID -> the stored-value assertion fails. Equivalent to the note's rename case. GOOD.
- fab3-f2-capability-move-named: empties the mover search -> movedBy missing. GOOD (on a forged operation, the only way).
- fab3-f2-retired-stage-refused: check disabled -> the forged retired stage binds. GOOD.
Gaps in proof:
- No test for more than one stage (the `any` group) or for stages together with `where` (the `all` + `any` nest), at bind or in PostgreSQL. The binder has the cases, but the headline feature is only tested with one stage and no `where` (follow-up 3).
- The test named "a clock, a work log and a booking insert nothing" builds a fixture with a clock and a Raise button only; work log and booking are covered only by the discovery chain (B14, B22b) compiling.
- The PostgreSQL F2 test proves the value follows a Finish; it does not prove the lock.
- The line-fill test's "a refused fill left lines" assertion counts platform.line_fill_claims, not the line table itself. The refusal code is the real proof; the leftover check is indirect.
- "7/7 reproduced red", unit 1528/1528 and shard 73 2/2 are the lane's local runs. Full CI was not dispatched. Other tests of the server-written rule (test/unit/custody.test.ts, filtered-aggregates.test.ts, line-totals.test.ts; test/postgres/filtered-aggregates.test.ts:1230, 1269, 1327; test/postgres/line-totals-maximum-and-template.test.ts) were not changed; the unit ones are inside the lane's 1528, the PostgreSQL ones have not run against this change. By reading they still hold: every first-party posting capability is listed `unknown`.

======================================================================
5. RENTAL WALKTHROUGH AND THE 90 s COMPILE LIMIT
======================================================================
Nothing found that breaks either.
- Rental: the change can only admit totals that were refused before; it never adds a refusal for a release without `stages`. rental-customize-discovery.test.ts asserts no "server writes itself" refusal, so no assertion flips. Rental apps with a rate plan keep today's behaviour exactly (billing stays module-wide).
- Compile time: capabilityInserts is one table lookup plus one find per capability operation; aggregateStageField runs only for a total that has a filter. No new pass, no limit raised, package.json only adds the test file to the unit list.
- Watch on the train: shard postgres-73 now carries booking-set-customize (estimate 260 s) plus this file (200 s). ROLLUPS-S1 already had to move a test for an over-budget shard; if 73 runs long, move this file rather than raise a budget.

======================================================================
6. NUMBERED FOLLOW-UPS (none blocks the merge)
======================================================================
1. Record and audit: say plainly that F2 has no screen form (no "Add a total" form exists on this base; stages are assistant or JSON only), and reword audit row 10 ("*Add a total* takes `stages`") so it does not read as a form. Name the slice that will add the checkboxes.
2. Before X5-DOCGEN-2 joins the same train: add the docgen `bill` row (the invoice document + its lines). Without it a Project with a Bill button drops back to the module-wide rule and row 2 reopens for exactly the fab billing case. Also list "billing generate / quote / terms kept module-wide" under Decisions as a departure from the note's table, or classify them: an app with a rate plan still gets no totals.
3. Correct record claim 5 ("every other stage move is the generic transition"): a capability that declares no moves can still move a stage without the parent lock; today only F1's `unknown` rows keep stage totals away from those types. Write the rule into capability-inserts.ts: no row may be narrowed from `unknown` unless its capability declares every move it makes (or make aggregateStageField refuse a type any capability writes). Tests to add: one unit and one PostgreSQL case for two stages plus a `where` condition; one case with a real declareLineStock release for C-F1b; if a stage total is to be relied on inside a rule, a concurrency case (rule reads the stage total while a child moves stage).
4. F3: add the drafter eval the note asks for, or strike "Test it yourself" step 5 and the claim that the assistant proposes a Phase record; today only the guidance text is asserted.
5. A7 second half: record in the CROSS-RECORD design that S2 reuses `stages` and `childLifecycles`.
6. Nits: capability-inserts.ts cites test/postgres/fab-gaps-3-line-fill-maximum.test.ts, which does not exist (the test is in fab-gaps-3-s1.test.ts); the capability-move refusal prints a raw capability ID (`northstar.inventory:capability.line_stock_draft moves its stage...`) in an owner sentence; the record-claim head is b3e12e3e2 while the branch head is 6bef0b5fa (the record commit itself); the design note and design read the record cites are not on this branch, so they must be on the train before the record's links resolve.

## Orchestrator ruling (2026-12-11)

MERGE (Fable code review). Before it joins a train, one short follow-up round applies items 1, 3, 4 and 6. Item 2 is required too: X5-DOCGEN-2 rides TRAIN-3, ahead of this packet, so the docgen bill row (invoice document + its lines) is added on this branch after merging TRAIN-3, else a Project with a Bill button reopens row 2. Item 5 goes to the CROSS-RECORD design on its next touch. Then TRAIN-4.
