# FACTS-1 — What one block knows about a record, the rules of every action may ask

Status: PARTIAL (round 2 finished and measured at dcb627bab; review round 3 is being built on this branch)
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
- **Bound (N2).** More than 500 linked records that are not archived are refused in words; the number only for who may read them. One open among 50,000 is found in 0.2 s.
- **Asked once (N1).** The lines of a record are counted by one call. What each release said about counts is kept in its row of `progress_chain_releases` when it is first activated, so no old catalog is read. 200 lines, 50 releases: 158 s before, 0.2 s now; with one release 26 s and 0.16 s. N3, N4 (test and control each), N5 (a retired type stops no release), N7 (names the line, no cause that is not known).

## Review round 2 (REVISE at eada74ff5): what changed
- **B1 at the cause.** `record-wait-states.ts` follows every state of three records, two that link and the one they link to. Refused: a move that both can never make, only because of the rule, from where the action with the step begins (if they can really come to stand there) or from the first day. (a) "Plan again" and (b) the machine that goes round are refused, in every order. A move marked "cancels" is no way to finish, here or in the ring walk. One quote accepted and the others rejected stays allowed.
- **Measured against a truth apart from the code** (`record-wait-truth.test.ts`; by hand 79,440 designs, 19,440 of them a job and its visits): none that can end was refused, none that two can never both finish was accepted. Ordinary designs by hand: job and visits, rental with several units, purchase with receipts and bills, repair with a check, whole and parts, quotes: accepted.
- **Bounded.** Only links on a ring are followed and the work is counted, not timed. Too many: not refused; the approver reads "Not checked: ..." (24 types with two ruled links each: about 0.4 s).
- **B2.** Held: the live records and the archived ones that are not over. 500 live and 49,500 archived finished: 500 rows held, 0.2 s, while somebody else has an archived one in hand. The sentences name only ways out that exist.
- **For STEPS-1:** every linked move of an action is read; one with `whenRefused: 'goOn'` is no wait.
- **An answer as a value:** `unmetFacts` gives `{ sentence, value }`: record type, how many, and which (ID, title, stage); `value` is null for who may not read it. `unmetConditions` says the same words as before.

## Decisions
- `countedInFull` reads with the person's own rights. Without them the answer is "not known", never "nothing left": refused, and the approver reads so.
- The one call is `platform.progress_remaining` with revision 0, which no record has: so no new function needs a grant to the runtime. Answers for one line are still 0149's own text. Releases activated before 0257 have no stored row and are read from their catalogs (49 of them: 0.7 s).
- Archived records that are not over are held, unless they and the live ones are more than 500 together: then one brought back at that moment counts as brought back afterwards.
- In the walk, records of the types in between are taken to be linked to each other, and two links from one type to the same other type to name two records. A plain action without the step keeps a design allowed.
- Filters, papers and formulas cannot ask a fact; a change that tries is refused with a sentence.

## Left, listed
- **Accepted although dead:** a rule that asks only for stages nothing leads to (the owner's own dead end); a ring over three or more types that is dead only by the ORDER of work (between more than two types a stage once reached still counts as reached); two that wait for each other through other records than the one they both link to.
- **Refused although another action ends in the same stage:** an action that waits for the job to be closed while the job waits for every visit: that action itself can never be made.
- Changing or taking off a live rule: RULE-CHANGE-1.
- After the action a visit can still be added or reopened on the closed job; the approver reads it. A rule on the visit's own action stops it.
- A ring of three types made only of the OLDER rule (one record each) is still accepted, as before: refusing it could stop a design that is live.
- The walk looks at a type linked to itself alone, not together with a third type.
- The approver is not told which final stages were left unticked (N6). A move looks at four things at most.
- "In full" for a count of a count compares with what was delivered so far. A page that asks one line still reads the old catalogs.
- For STEPS-1: a step that runs only when its record may already move. For more readers: `source`, `key`, `reader` in each entry of the table.

## Join notes
- **Numbers, provisional.** Migrations 0255 and 0256 are GREEN-TAG-1's two, **0257 is this packet's** and restates 0149's `progress_chain_activation` and `progress_remaining`. Readers 183 to 185 are GREEN-TAG-1's three, 174 is this packet's. **A design with a new fact also asks for 183, so at the join this packet's reader must be the highest of the four.** Shards 265 to 277 clash with others.
- **BOOKING-EDGES-1 round 6 replaces the hold files.** This packet's lines in `record-hold.ts`: the import, the `else if` with `waitsHere` and the list `steps` in `typeOf`, `waitProblem` with `mutualWaitUnchecked`, and `manyWaitProblem(revision, type, ...)` at its end. There `mutualWaits` is a list with `older`: the ring joins it as `older: false`, in the before AND the after list of `apply.ts`. The older pair walk still reads the first step only (`step`) and takes a `goOn` step as a wait: STEPS-1's join.
- **`unitNow` is lost without a conflict:** BOOKING-EDGES-1 asks the unit after an exchange inside `linkedIn` in `move-conditions.ts`; here that code is `linkedFact` in `record-facts.ts`. Carry it over, with its import.
- **Reader** above BOOKING-EDGES-1's (176 to 178) and GREEN-TAG-1's, below STEPS-1's. `doneByOwnStep` must not count a `goOn` step.
- `booking-task.ts`: `name()` takes the first plain get; use `pinnedRecordReadQuery` (READ-RIGHT-1).
- `inventory-posting-service.ts`: the exchange's `joined` client stands before `writerConnection`; keep both. Still owed by GREEN-TAG-1's join: `writeTogether` in `commitConfirmedSteps`, `lockedStatesOf` in `openedStagesProblem`. ONE-DOOR-1: conditions are asked before `recordMoveAfter`.
- `block-pairs.ts` is not in the base. Changed: rule+count and stage+time (silent to together, with a limit); rule+link is no longer "not their stage": it is together, with B1 refused.

## Controls (`test/evidence/FACTS-1.expected-red.json`, 29 at dcb627bab)
- **Round 2, new, red for their declared reason and restored:** `facts-cancelled-is-not-finished`, `-once-reached`, `-second-step-unread`, `-too-many-is-said`, `-archived-and-over-held`, `-archived-and-open-let-go`, `-value-for-a-stranger`.
- **Their text moved, run again, red and restored:** `-last-of-many`, `-whole-and-parts`, `-hidden-line-named`, `-people-counted-for-a-stranger`.
- **Code around them changed, run again:** all red and restored: `-many-not-held`, `-looks-before-it-holds`, `-many-counted-for-a-stranger`, `-hidden-visit-named`, `-reopened-at-the-same-moment`, `-added-at-the-same-moment`, `-not-known-is-not-nothing`, `-order-closes-short`, `-open-visit-lets-go`, `-ring-of-three`, `-old-bytes`, `-return-lines-not-asked`.
- Red in round 1, not run again: `-hidden-figure-told`, `-hidden-item-named`, `-condition-lost-in-the-release`, `-running-clock-unsaid`, `-earlier-release-not-asked`, `-record-count-forgets-returns`, and the re-pointed `gt-refused-check-keeps-the-stock`, `p2p2-dispatch-decided-once`.

## Gates of round 2, at dcb627bab; round 3's commits are not in them (Node 22.22.2, sandbox PostgreSQL 16)
- `tsc --noEmit` clean, also the line round 1 left open (`progress-record-remaining.test.ts`). eslint and prettier on touched files, `regen-shared --check`, expected-red `validate`: clean.
- PostgreSQL, 0 failed: `record-facts` 2, `-linked` 6, `-many` 3, `progress-record-remaining` 1, `guard-move` 7, `linked-step-move` 14, `booking-edges-moves` 6, `-stages` 5, `-check` 7, `-hold` 2, `-holds` 4, `returned-unit-rules` 6, `-check` 1.
- Unit 3,985, compiler 244, agent 109: 0 failed (the two compile-time budgets and one agent file on their own, with an idle machine and the database).
- Architecture, 39 files: the same 6 tests as in round 1 fail here only for the sandbox (4 need a real docker, 2 an unwritable lease that root can write).
- Not run again, their code did not change (green in round 1): `progress-chain` and its neighbours, `returned-unit-stock`, `-repair`, `time-clock`, `unit-exchange`, `check:schema`.
- **Not verified:** full CI and hosted runners; `check:language-coverage`; the new forms sent, approved and published by clicks; `time-billing` after the merge.

## Test it yourself
1. Customize, "Rule on an action": "Jobs waits for every Visits record", action Close, tick Finished. Send, approve, go live.
2. Open a job with two visits, finish one, press Close: it names the other and changes nothing. Finish it, press Close again.
3. Now add "Finish on Visits also does Close on the Job": it is refused, and says what to do instead; also when a cancelled visit can be planned again.
4. Sign in as somebody who may not see visits: the refusal says only that something is waiting.
5. On a purchase order choose "waits until its Order lines are counted in full"; receive half; Close names the line and what is left.
6. Clock in on a job, close it: its Time list and My time say "Still running on a finished record".

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "FACTS-1", "base": "614a1375d35cb2dc90bdd381df525039377bb08c", "head": "dcb627bab8b1ca8256a6d10cfa8488c8dc532f5c", "changedPaths": ["package.json", "packages/canonical-model/src/move-condition.ts", "packages/canonical-model/src/record-hold.ts", "packages/canonical-model/src/record-wait-ring.ts", "packages/canonical-model/src/record-wait-states.ts", "packages/customization/src/guard-move.ts", "packages/postgres-provider/src/move-conditions.ts", "packages/postgres-provider/src/record-facts.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/FACTS-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/postgres/progress-record-remaining.test.ts", "test/postgres/record-facts-many.test.ts", "test/unit/record-fact-values.test.ts", "test/unit/record-facts.test.ts", "test/unit/record-wait-ring.test.ts", "test/unit/record-wait-truth.test.ts"], "symbols": [{"path": "packages/canonical-model/src/record-wait-states.ts", "name": "ThreeRecords"}, {"path": "packages/canonical-model/src/record-wait-ring.ts", "name": "manyWaitProblem"}, {"path": "packages/canonical-model/src/record-hold.ts", "name": "mutualWaitUnchecked"}, {"path": "packages/postgres-provider/src/move-conditions.ts", "name": "unmetFacts"}]}
```
