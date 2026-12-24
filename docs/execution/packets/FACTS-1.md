# FACTS-1 — What one block knows about a record, the rules of every action may ask

Status: BUILT (joined by batch 262; full CI green there)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51456582213
Branch `packet/FACTS-1` from `packet/GREEN-TAG-1` (88d578bd1) with `packet/BATCH-258` (ac148fb0c) merged in. Critical: rights to read, locks, one migration (0267). No table, permission, role, grant, dependency or AI exception added.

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
- **Asked once (N1).** The lines of a record are counted by one call. What each release said about counts is kept in its row of `progress_chain_releases` when it is first activated, so no old catalog is read. 200 lines, 50 releases: 158 s before, 0.2 s now; with one release 26 s and 0.16 s. N3, N4 (test and control each), N5 (a retired type stops no release), N7 (names the line, no cause that is not known).

## Review round 2 (REVISE at eada74ff5): what changed
- **B1 at the cause.** `record-wait-states.ts` follows every state of three records, two that link and the one they link to. Refused: a move that both can never make, only because of the rule, from where the action with the step begins (if they can really come to stand there) or from the first day. (a) "Plan again" and (b) the machine that goes round are refused, in every order. A move marked "cancels" is no way to finish, here or in the ring walk. One quote accepted and the others rejected stays allowed.
- **Bounded.** Only links on a ring are followed and the work is counted, not timed. Too many: not refused; the approver reads "Not checked: ..." (24 types with two ruled links each: about 0.4 s). **For STEPS-1:** every linked move of an action is read; one with `whenRefused: 'goOn'` is no wait.
- **B2.** Held: the live records and the archived ones that are not over. 500 live and 49,500 archived finished: 500 rows held, 0.2 s, while somebody else has an archived one in hand. The sentences name only ways out that exist.
- **An answer as a value:** `unmetFacts` gives `{ sentence, value }`: record type, how many, and which (ID, title, stage); `value` is null for who may not read it. `unmetConditions` says the same words as before.

## Review round 3 (REVISE at dcb627bab): what changed; ACCEPT at 1e5429a17 (round 4)
- **B1 beside a rule on the action itself.** "Finish closes the job", "Close waits until every visit is finished" and "Finish only while the job is open" were accepted together: without the rule only ONE of two visits could finish, so the code called it the owner's own dead end; with it none can. `ThreeRecords` now counts how many of the two get there with the rule and without it, and refuses when they are fewer. Tested through the real Customize in all six orders, with an empty link refused and allowed: visits, bills and orders, deliveries, repairs of a machine, a whole and its parts.
- **The truth had the same wrong definition.** It now counts too, its designs carry rules on the visit's own actions, and a second truth knows no action at all: a stage somebody could come to without the rule and nobody with it is never accepted.
- **Measured:** 11,520 designs of a job and its visits and 12,000 random ones of two types, one link, two linked records. Among these no dead one was accepted except where the rule asks only for stages nothing leads to (listed below), and none that can end was refused except by an action that can itself never be made (listed). Nothing is claimed for designs of other shapes. Ordinary designs by hand are accepted, also "accept one quote, reject the others" with and without "only while open".
- The bound is asserted by counted work, not by a clock; one answer at the bound takes 0.5 to 1.5 s, and one save asks more than once. **Since batch 262 the walk is asked only of the change being saved** (`recorded`, `apply.ts`), not by the compiler: it may be made stricter later without locking anybody out.

## Decisions
- `countedInFull` reads with the person's own rights. Without them the answer is "not known", never "nothing left": refused, and the approver reads so.
- The one call is `platform.progress_remaining` with revision 0, which no record has: so no new function needs a grant to the runtime. Answers for one line are still 0149's own text. Releases activated before 0267 have no stored row and are read from their catalogs (49 of them: 0.7 s).
- Archived records that are not over are held, unless they and the live ones are more than 500 together: then one brought back at that moment counts as brought back afterwards.
- In the walk, records of the types in between are taken to be linked to each other, and two links from one type to the same other type to name two records. A plain action without the step keeps a design allowed.
- Filters, papers and formulas cannot ask a fact; a change that tries is refused with a sentence.

## Left, listed
- **Accepted although dead:** a rule that asks only for stages nothing leads to (the owner's own dead end); a ring over three or more types that is dead only by the ORDER of work (between more than two types a stage once reached still counts as reached); two that wait for each other through other records than the one they both link to. Also: the cancelled visit nobody ticked (Close waits until every visit is Finished and Finish closes the job; the refusal names the cancelled one); a visit begun before the job was opened, where "Open" waits until every visit is Planned; a finished visit that must be reopened and finished twice.
- **Refused although another action ends in the same stage:** an action that waits for the job to be closed while the job waits for every visit. No visit that was there before the closing can use it; one made AFTER the closing could, until the job is reopened. "Let the rule only warn" is the way on.
- **Refused although it works, one winner and the others cancelled:** "Accept a quote also awards the job" (with or without "only while the job is new"), "Award waits until every quote is accepted or rejected", and Reject ticked as cancelling; the same for contracts on one machine with Cancel ticked. Two ways on: leave the step off and do Award by hand, or let the rule only warn. With an ordinary Reject it is accepted. "Let the rule you add now only warn" is also said when the last change is a step or an action.
- After the action a visit can still be added or reopened on the closed job; the approver reads it. A rule on the visit's own action stops it. For STEPS-1: "the last visit closes the job", a step that runs only when its record may already move. `doneByOwnStep` must not count a `goOn` step.
- A ring of three types made only of the OLDER rule (one record each) is still accepted, as before: refusing it could stop a design that is live. The walk looks at a type linked to itself alone, not together with a third type.
- The approver is not told which final stages were left unticked (N6). A move looks at four things at most. Changing or taking off a live rule: RULE-CHANGE-1.
- "In full" for a count of a count compares with what was delivered so far. A page that asks one line still reads the old catalogs. The table for more readers, as the review says: `source`, `key`, `reader` into each entry; a form that takes the client for BILL-LINES-STAGE-1's "nothing left to bill".

## Join notes
- **For 262, read first:** the join notes at the end of `reviews/FACTS-1.md` on `origin/claude/review-FACTS-1`, of rounds 3 and 4. The silent ones: the hold data of `manyWaitProblem` is written anew from BOOKING-EDGES-1 round 8's `stepDoes`, `stepOutcome` and `takesAnew` WITH `keeps` (an empty stand-in compiles and accepts dead designs: test it with a real hold); moves marked `retired` are not given to the walk; `older: false` stays; each design is walked once a save; `mutualWaitUnchecked` stays exported and reads the same walk; `readQueryId` and `name()` take `pinnedRecordReadQuery`; migrations 0257 to 0261 are taken on 259 to 261, and this packet's reader stands above every number on the tip, below STEPS-1's.
- **Numbers, provisional.** Migrations 0255 and 0256 are GREEN-TAG-1's two, **0257 was this packet's, 0267 since batch 262,** and restates 0149's `progress_chain_activation` and `progress_remaining`. Readers 183 to 185 are GREEN-TAG-1's three, 174 was this packet's, 190 since batch 262. **A design with a new fact also asks for 183, so at the join this packet's reader must be the highest of the four.** Shards 265 to 277 clash with others.
- **BOOKING-EDGES-1 replaces the hold files.** This packet's lines in `record-hold.ts`: the import, the `else if` with `waitsHere` and the list `steps` in `typeOf`, `waitProblem` with `mutualWaitUnchecked`, and `manyWaitProblem(revision, type, ...)` at its end. There `mutualWaits` is a list with `older`: the ring joins it as `older: false`, in the before AND the after list of `apply.ts`. The older pair walk still reads the first step only (`step`) and takes a `goOn` step as a wait: STEPS-1's join.
- **`unitNow` is lost without a conflict:** BOOKING-EDGES-1 asks the unit after an exchange inside `linkedIn` in `move-conditions.ts`; here that code is `linkedFact` in `record-facts.ts`. Carry it over, with its import.
- `inventory-posting-service.ts`: the exchange's `joined` client stands before `writerConnection`; keep both. Still owed by GREEN-TAG-1's join: `writeTogether` in `commitConfirmedSteps`, `lockedStatesOf` in `openedStagesProblem`. ONE-DOOR-1: conditions are asked before `recordMoveAfter`.
- `block-pairs.ts` is not in the base. Changed: rule+count and stage+time (silent to together, with a limit); rule+link is no longer "not their stage": it is together, with B1 refused.

## Controls (`test/evidence/FACTS-1.expected-red.json`, 30)
- **This round, 13 run red for their declared reason and restored** on the final code: new `facts-one-could-before`; `-last-of-many`, `-whole-and-parts`, `-ring-of-three`, `-cancelled-is-not-finished`, `-once-reached`, `-second-step-unread`, `-too-many-is-said`, `-archived-and-over-held`, `-archived-and-open-let-go`, `-value-for-a-stranger`, `-hidden-line-named`, `-people-counted-for-a-stranger`. Fault to know: the first case of that test ("Bills") was refused before too, because its order can be reopened; "Deliveries" is the one that turns red.
- Run again red in round 2, text unchanged since: `facts-many-not-held`, `-looks-before-it-holds`, `-many-counted-for-a-stranger`, `-hidden-visit-named`, `-reopened-at-the-same-moment`, `-added-at-the-same-moment`, `-not-known-is-not-nothing`, `-order-closes-short`, `-open-visit-lets-go`, `-old-bytes`, `-return-lines-not-asked`. Red in round 1, not run since: `-hidden-figure-told`, `-hidden-item-named`, `-condition-lost-in-the-release`, `-running-clock-unsaid`, `-earlier-release-not-asked`, `-record-count-forgets-returns`, and the re-pointed `gt-refused-check-keeps-the-stock`, `p2p2-dispatch-decided-once` (0257).

## Gates (Node 22.22.2, sandbox PostgreSQL 16), round 3
- `tsc --noEmit`, `tsconfig.build.json`, eslint and prettier on touched files, `regen-shared --check`, expected-red `validate` (5,648 entries): clean. No migration, table or stored byte changed this round. The suites below ran at 17aac5bbd; after it only a comment beside `manyWaitProblem` changed, and typecheck, the ring and the truth tests (12) ran again.
- PostgreSQL, 192 tests in 23 files: `record-facts`, `-linked`, `-many`, `progress-record-remaining`, `progress-chain`, `-chain-release`, `-quantity`, `-customize`, `returned-unit-rules`, `-stock`, `-check` and `-repair` (clicked), `booking-edges-moves`, `-stages`, `-check`, `-hold`, `-holds`, `guard-move`, `linked-step-move`, `time-clock`, `unit-exchange`, `-books`, `owner-clicks-unit-exchange`: 191 passed together. `returned-unit-check` failed in that run ("Page crashed", the machine was out of memory) and passed alone, unchanged.
- Unit, all four parts and compile-perf: 4,059 of 4,060 in the four parts; `language-conformance-ledger` ran out of memory there and passed alone, 24 of 24. Compiler 237 passed and 0 failed, agent 109 of 109.
- Architecture: 403 of 409. The six are those of round 1, for the sandbox: four need a real docker, two (an unwritable lease) fail as root, on BATCH-258 too.
- **Not verified:** full CI and hosted runners; `check:language-coverage` (needs a full run); the new forms sent, approved and published by clicks; `time-billing` after the merge.


## Test it yourself
1. Customize, "Rule on an action": "Jobs waits for every Visits record", action Close, tick Finished. Send, approve, go live.
2. Open a job with two visits, finish one, press Close: it names the other and changes nothing. Finish it, press Close again.
3. Now add "Finish on Visits also does Close on the Job": it is refused, and says what to do instead.
4. Sign in as somebody who may not see visits: the refusal says only that something is waiting.
5. On a purchase order choose "waits until its Order lines are counted in full"; receive half; Close names the line and what is left.
6. Clock in on a job, close it: its Time list and My time say "Still running on a finished record".

The claim below is this round's range.
```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "FACTS-1", "base": "85b6aca4c08f3b4ca6157cad73e6d6e9627c2f3f", "head": "f22332566e18800c2509596077f75e7b263def5a", "changedPaths": ["packages/canonical-model/src/record-wait-ring.ts", "packages/canonical-model/src/record-wait-states.ts", "packages/postgres-provider/src/record-facts.ts", "test/evidence/FACTS-1.expected-red.json", "test/unit/record-facts.test.ts", "test/unit/record-wait-ring.test.ts", "test/unit/record-wait-truth.test.ts"], "symbols": [{"path": "packages/canonical-model/src/record-wait-states.ts", "name": "ThreeRecords"}, {"path": "packages/canonical-model/src/record-wait-ring.ts", "name": "MAX_WAIT_WORK"}, {"path": "packages/canonical-model/src/record-wait-ring.ts", "name": "manyWaitProblem"}]}
```
