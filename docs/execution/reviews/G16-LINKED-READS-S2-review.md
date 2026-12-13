VERDICT: FIX

Reviewed: origin/packet/G16-LINKED-READS-S2 at 0d1a97f01 against merge-base 5ea65f0fd (origin/packet/TRAIN-3 is now ecbee4cc0; the train has not touched reader-rungs.ts, line-totals.ts, the interpreter or package.json since, and rung 109 is free). Read by git show / git archive only. Nothing was run (no unit, PostgreSQL or expected-red runs); every statement below is from reading the code.

1. HIGH. The "who can read it" proof and the classification rule stop at the first field; a second computed field copies the header value past both.
   packages/canonical-model/src/line-totals.ts:2153-2156 (I6), :2183-2227 (reader proof), :2274-2303 (operand loop: no classification or reader check on same-row operands).
   headerReadRefusal checks only the declaration that names the `path` operand: I6 compares the header field with that one target, and `lineReads` collects only queries that select that one target. X12 lets another stored value of the same line read it ("other derived values of its row"), and nothing carries the header's classification or the reader proof along that chain.
   Failing example: header Quantity is internal. Line D1 "Required" (internal) = Quantity per x header Quantity; passes. Line D2 "Required (shown)" (public) = D1 x 1; passes, since `termHeaderReads(D2)` is empty. A role holding only a lines query that selects D2 and Quantity per (not D1), and no work order read, passes the amendment 6 proof (its permission is not in D1's `lineReads`) and reads header Quantity = D2 / Quantity per. Claim 8 and I6 are false for this shape; no test or control covers it (`classification-not-laundered` and `line-readers-read-the-header` only exercise the direct field).
   Fix: compute, per line type, the closure of stored values that reach a header operand through same-row operands (evaluation order already exists); apply I6 and the reader proof to every field in the closure (queries selecting any of them), with the same sentence. Add a unit test and an expected-red control for the chained case.

2. MEDIUM. The reader proof skips every read that is not a row query on the line selecting the field.
   packages/canonical-model/src/line-totals.ts:2183-2193 (`query.sourceEntity === line && 'selections' in query`).
   (a) Aggregate queries have no `selections` (they carry `aggregate.field`; schemas.ts normalizedAggregateQueryDefinition), so a role whose only grant is a sum of "Required" over the lines is never counted as a line reader. Example: role "planner" holds a q1 aggregate over Materials summing Required, and no work order read; the proof passes; with one line under a work order the sum is the header-derived value itself.
   (b) Not verified in code, stated as a question: a total (rollup) whose aggregand is the stored value, on a record type other than the header (totalled relations admit `reference` links, design read am. 6), would show the sum to readers of that other record, who are not checked for a header read.
   Fix: count as line readers the permissions of aggregate queries whose `aggregate.field` is in the closure from finding 1; for a total over a closure field on any relation other than the parent relation, either refuse it by name or require that record's readers to hold the header read. Test and control for each.

3. LOW. Claim 2's "move-with-patch", the "change-approval writer", and invariants I4/I5 have no test in this packet.
   test/postgres/g16-linked-reads-s2.test.ts (no transition or approval case); test/unit/g16-linked-reads-s2.test.ts (no cycle case, no bare foreign `field` case); test/evidence/G16-LINKED-READS-S2.expected-red.json entry `header-write-rederives-lines` replaces the whole condition at interpreter :2202-2204 with `false && ...`, so both branches die together.
   Failing example: delete `effectKind === 'transitionStateEffect'` from that condition; a move with a patch that changes Quantity leaves every line stale, and all 11 PostgreSQL tests and 16 controls stay as they are.
   Fix: one PostgreSQL case for a move with a patch (and one for an approved change being applied), a control that removes only the transition branch, and the two plain unit tests the design read kept (I4 cycle, I5 bare field).

4. LOW. The progress refusal is wider than the record says and is untested.
   packages/postgres-provider/src/module-runtime-interpreter.ts:2193-2200.
   The record says "a progress edit touching a read field refuses by name". The code refuses every `progress.action === 'floor'` write on a type whose update contract carries `headerDependents`, whatever fields the patch holds. Example (reachable only when the progress source is a top-level record type tied to its parent by a `reference` link, since normalize.ts:2406-2416 forbids lines under lines): that type also has a child table with a header read; editing its description refuses with "A progress edit cannot change a value its lines read." No test names this refusal.
   Fix: refuse only when the patch holds one of the dependents' `fieldIds` (the same test rederiveHeaderLines uses at :4378-4380), or correct the record; add a test.

5. LOW. Control `header-total-not-read` does not prove what it names.
   packages/canonical-model/src/line-totals.ts:2134 (mutated line), :1567 and :2280-2286.
   `termFields` now adds a `path` operand's field ID (:1567), so the X12 loop at :2280 already refuses a header total with the identical sentence. With :2134 mutated to `if (false)` the read is still refused; the test can only go red because some other check in headerReadRefusal (most likely the reader proof, the new total not being selected by a header query) answers first with a different sentence. The control reds for an incidental reason and would stop redding if the header's read selected the total. Not reproduced by me (nothing run).
   Fix: drop the duplicate check at :2134 and this control, keeping the plain test (the X12 loop is the one enforcement); or make the control mutate the `|| term.kind === 'path'` at :1567 and declare the total sentence.

6. LOW. Save-time parity holds only for the patch that adds the value.
   packages/customization/src/apply/derived-value.ts:192-202.
   The binder runs at save only inside `addDerivedValue`, and only when the refusal's subject is the new field. A later Customize change that breaks the proof (a new role granted the lines read without the header read, a field reclassified, a work log added to the header) is accepted at save and refused only at compile, with the derived value's sentence. It fails closed, so it is not a leak; but claim 8's "at compile and save" is true for one member only. A package that fails to normalize is also passed here silently (:196-199), and every binder sentence is returned under code CUSTOMIZE_TARGET_NOT_FOUND.
   Fix: say so in the record, or run the same bind after any member when the package declares a header read.

7. LOW (question, not verified). Re-derived line values are written onto the header's change document only.
   packages/postgres-provider/src/module-runtime-interpreter.ts:2443-2449, :4576-4584.
   Each line change rides on the header's change document as `line.<id>.<field>` with the line field's classification; the line's row version is bumped (:4576) but the line gets no change document of its own. I did not trace who may read a header's change history. Example to check: a role with the work order read and its history but no Materials read sees every Required value in the header's history; and a Materials line shows revision 2 with no history entry of its own.
   Fix: confirm the history read is gated by a lines read, and state in the record that a line's revision can advance without its own change document; or write the line's change under the line record.

Not findings: nested line tables are refused by normalize.ts:2406-2416, so a re-derived line has no lines of its own to cascade to and a line cannot change parent; the Critical-set claim (one file, release-verification-service.ts) matches AGENTS.md; money through the hop is refused outright, so no money arithmetic is added; all 16 control anchors occur exactly once at head and every kill name exists in its test file.

For the owner
- The main path works as described, but there are two ways a hidden header number can still reach someone who is not allowed to see the header: a second computed field that copies the first, and sums of the computed field.
- These are small fixes in the compile check plus tests; it should not merge until findings 1 and 2 are closed. Findings 3-7 are test gaps, wording and one open question about history.

## Orchestrator ruling (2026-12-11)
FIX: findings 1-7. (1) Blocking, read leak: the reader proof and the classification rule walk every computed field transitively (a line field derived from another derived field inherits the header-read requirement); test and control. (2) The proof covers aggregate readers and totals on other record types, or refuses them (fails closed). (3) The missing tests; split control 1 so the update and transition branches are killed separately. (4) Narrow the progress refusal to edits that touch a read field, as the record says, with a test. (5) Make the control red for its intended reason. (6) Re-check on role and classification change, not only at compile. (7) Trace who can read the header's change document; if a role without header read can see re-derived line values there, withhold them. Reviewer: Fable 5.2.
