# FACTS-1 — What one block knows about a record, the rules of every action may ask

Status: PARTIAL (the last gates of review round 1 are running)
CI tier: pending full
Branch `packet/FACTS-1` from `packet/GREEN-TAG-1` (88d578bd1) with `packet/BATCH-258` (ac148fb0c) merged in. Critical: rights to read, locks, one migration (0257). No table, permission, role, grant, dependency or AI exception added.

## What it does
1. **One table of facts.** `record-fact.ts`: on which types a fact can be asked, how it compiles, which reads its sentence rests on. `record-facts.ts`: its answer. The five older kinds keep their bytes and words.
2. **`linkedHereIn`**: every record that links here is in one of the chosen stages; the owner says whether a record nothing links to may go ahead. "Close the job only when every visit is finished."
3. **`countedInFull`**: nothing is left on any line of what a count measures. A record without lines is not "in full".
4. **Rights.** The server decides; the sentence tells names, stages, figures and counts only with the reads they rest on. Without: "Job 1 waits for something you cannot see."
5. **Leak closed:** parts (item, line, quantity, now also the lines of a return), which line has which answer, and how many people are clocked in are told only with their reads.
6. **Locks.** A refusal looks first and holds nothing. Only when nothing is open does it hold the record and what hangs on it, in ID order, never waiting: a conflict answers "Try again."
7. **A clock still running on a finished or cancelled record is said** in the record's Time list and the person's own. It never refuses.

## Review round 1 (REVISE at 4e512a011): what changed
- **B1, a rule over many records that waits for itself**, is refused in words by one walk (`record-wait-ring.ts`), asked by Customize, form, assistant and compiler: the visit that also closes the job; a whole and its parts; a chain over any number of types with one link of many. No shape is listed: the walk asks whether a record can still make its move while it stands before it. A rule that warns is allowed, and so is a second action that finishes a visit without the step. Ticking "Cancelled" does not help: two visits still cannot both be finished.
- **Bound (N2).** More than 500 linked records that are not archived are refused in words; the number only for who may read them. 50,000 linked: one open is found in 0.2 s, "too many" in 0.2 s, 500 held in 0.2 s.
- **Asked once (N1).** The lines of a record are counted by one call. What each release said about counts is kept in its row of `progress_chain_releases` when it is first activated, so no old catalog is read. 200 lines, 50 releases: 0.2 s.
- N3, N4 (test and control each), N5 (a retired type stops no release), N7 (names the line, no cause that is not known).

## Decisions
- `countedInFull` reads with the person's own rights. Without them the answer is "not known", never "nothing left": refused, and the approver reads so.
- The one call is `platform.progress_remaining` with revision 0, which no record has: so no new function needs a grant to the runtime. Answers for one line are still 0149's own text. Releases activated before 0257 have no stored row and are read from their catalogs (49 of them: 0.7 s).
- Archived records that are not over are held too, unless they and the live ones are more than 500 together: then one brought back at that moment counts as brought back afterwards.
- In the walk, records of the types in between are taken to be linked to each other, and two links from one type to the same other type to name two records. A plain action without the step keeps a design allowed.
- Filters, papers and formulas cannot ask a fact; a change that tries is refused with a sentence.

## Left, listed
- After the action a visit can still be added or reopened on the closed job; the approver reads it. A rule on the visit's own action stops it.
- A ring of three types made only of the OLDER rule (one record each) is still accepted, as before: refusing it could stop a design that is live.
- The walk looks at a type linked to itself alone, not together with a third type.
- The approver is not told which final stages were left unticked (N6). A move looks at four things at most.
- "In full" for a count of a count compares with what was delivered so far. A page that asks one line still reads the old catalogs.
- For STEPS-1: "the last visit closes the job", a step that runs only when its record may already move.
- The table for more readers, as the review says: `source`, `key`, `reader` into each entry; a form that takes the client for BILL-LINES-STAGE-1's "nothing left to bill".

## Join notes
- **Numbers, provisional.** Migrations 0255 and 0256 are GREEN-TAG-1's two, **0257 is this packet's** and restates 0149's `progress_chain_activation` and `progress_remaining`. Readers 183 to 185 are GREEN-TAG-1's three, 174 is this packet's. **A design with a new fact also asks for 183, so at the join this packet's reader must be the highest of the four.** Shards 265 to 277 clash with others.
- **BOOKING-EDGES-1 round 6 replaces the hold files.** This packet's lines in `record-hold.ts`: the import, the `else if` with `waitsHere` in `typeOf`, and `return manyWaitProblem(revision, type)` at the end of `mutualWaitProblem`. If that answers a list, add the ring to it. Lost, `facts-last-of-many` and its two neighbours cannot go green.
- `inventory-posting-service.ts`: the exchange's `joined` client stands before `writerConnection`; keep both.
- Still owed by GREEN-TAG-1's join: `writeTogether` in `commitConfirmedSteps`, `lockedStatesOf` in `openedStagesProblem`. ONE-DOOR-1: conditions are asked before `recordMoveAfter`.
- `block-pairs.ts` is not in the base. Changed: rule+count and stage+time (silent to together, with a limit); rule+stage by "links here" is together, with B1 refused.

## Controls (`test/evidence/FACTS-1.expected-red.json`, 22)
Running now; results follow.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
Running now; results follow.

## Test it yourself
1. Customize, "Rule on an action": "Jobs waits for every Visits record", action Close, tick Finished. Send, approve, go live.
2. Open a job with two visits, finish one, press Close: it names the other and changes nothing. Finish it, press Close again.
3. Now add "Finish on Visits also does Close on the Job": it is refused, and says what to do instead.
4. Sign in as somebody who may not see visits: the refusal says only that something is waiting.
5. On a purchase order choose "waits until its Order lines are counted in full"; receive half; Close names the line and what is left.
6. Clock in on a job, close it: its Time list and My time say "Still running on a finished record".

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "FACTS-1", "base": "3c599183386fba08797c77b12f590572d9e4f712", "head": "5e76be7c9865c29a3daa98feac2d727ca5f78bfc", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/customize-screen.ts", "apps/web/src/record-fact-forms.ts", "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/move-condition.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/record-fact.ts", "packages/canonical-model/src/record-hold.ts", "packages/compiler/src/projections.ts", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/ai-draft.ts", "packages/customization/src/guard-move.ts", "packages/customization/src/index.ts", "packages/customization/src/patch.ts", "packages/customization/src/record-fact-draft.ts", "packages/customization/src/upgrade-replay.ts", "packages/postgres-provider/src/module-runtime-interpreter.ts", "packages/postgres-provider/src/move-conditions.ts", "packages/postgres-provider/src/record-facts.ts", "packages/postgres-provider/src/time-clock.ts", "scripts/run-matrix.sh", "test/architecture/repository-hygiene.test.ts", "test/evidence/BOOKING-EDGES-1.expected-red.json", "test/evidence/FACTS-1.expected-red.json", "test/evidence/GREEN-TAG-1.expected-red.json", "test/fixtures/g2/language-conformance/decisions/FACTS-1.json", "test/helpers/reachability-producers.ts", "test/helpers/record-facts-setup.ts", "test/postgres/booking-edges-check.test.ts", "test/postgres/booking-edges-hold.test.ts", "test/postgres/booking-edges-holds.test.ts", "test/postgres/booking-edges-moves.test.ts", "test/postgres/booking-edges-stages.test.ts", "test/postgres/record-facts-linked.test.ts", "test/postgres/record-facts.test.ts", "test/postgres/returned-unit-check.test.ts", "test/postgres/returned-unit-repair.test.ts", "test/postgres/returned-unit-stock.test.ts", "test/postgres/three-in-one-service.test.ts", "test/unit/guard-move-customize.test.ts", "test/unit/inventory-definition.test.ts", "test/unit/record-facts.test.ts"], "symbols": [{"path": "packages/canonical-model/src/record-fact.ts", "name": "RECORD_FACTS"}, {"path": "packages/canonical-model/src/record-fact.ts", "name": "endedAs"}, {"path": "packages/postgres-provider/src/record-facts.ts", "name": "RECORD_FACT_ANSWERS"}, {"path": "packages/customization/src/record-fact-draft.ts", "name": "recordFactCondition"}]}
```
