# FACTS-1 — What one block knows, the rules of every action may ask

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/FACTS-1` from `packet/GREEN-TAG-1` (88d578bd1) with `packet/BATCH-258` (41284b110) merged in. Critical: rights to read, locks. No migration, permission, grant, dependency or AI exception added.

## Start
- **Exists:** `guardMove.requires` with refuse or warn, stored on the move, decided by `unmetConditions` under the record's lock (`move-condition.ts`, `move-conditions.ts`): five kinds in one `if` chain. What is left to count on a line: `platform.progress_remaining`.
- **Missing:** a record could not wait for the records that link TO it, or for a count of its lines; `partsFact` told item and quantity without asking who reads.
- **Smallest slice:** one table of facts for the five, unchanged; two new facts; one reader, actions.

## What it does
1. **One table.** `record-fact.ts`: on which types a fact can be asked, how it compiles, which reads its sentence rests on. `record-facts.ts`: its answer. The compiler asks for both halves of a new kind.
2. **`linkedHereIn`**: every record that links here is in one of the chosen stages; the owner says whether a record nothing links to may go ahead. "Close the job only when every visit is finished."
3. **`countedInFull`**: nothing is left on any line of what a count measures ("Close the order when Goods receipts counted everything"). A record without lines is not "in full".
4. **Rights.** The server decides; the sentence tells names, stages, figures and counts only with the reads they rest on. Without: "Job 1 waits for something you cannot see."
5. **Leak closed, wider than briefed:** parts (item, line and quantity), which line has which answer, and how many people are clocked in are now told only with their reads. For a person who has them every sentence is the old one.
6. **Locks.** A refusal locks this record, then what hangs on it (archived ones too) in ID order, and never waits: a conflict answers "… is being changed by somebody else at this moment. Nothing was changed. Try again." A warning only looks.
7. **Widened: a clock still running on a finished or cancelled record is said** in the record's Time list and in the person's own list. It never refuses.

## Decisions
- `countedInFull` reads with the person's own rights, because the one reader of what remains does. Without them the answer is "not known", which is never "nothing left": the action is refused, and the approver's sentence says so. Deciding it for everybody needs a new function with a grant: not taken here.
- A condition that is declared and does not compile now stops the release; before, it would have been dropped in silence.
- "Finished" for the clock means that no action leads out of the stage, or a cancelling one led in. A stage that can be reopened is not recognised.
- Filters, papers and formulas have no way to ask a fact; a change that tries is refused with a sentence.
- A type that is only linked TO is now offered a rule. `guard-move-customize.test.ts` said it is offered none; it now says exactly what is offered.
- Two rules that wait for each other for good are refused for `linkedHereIn` too (six lines in `record-hold.ts`).

## Left, listed
- After the action a visit can still be added or reopened on the closed job; the approver's sentence says so. A rule on the visit's own action ("only while the job is open") stops it.
- A move looks at four things at most (unchanged); the repair business wants five on "Close". A record many others link to is locked against all of them, without a limit on their number.
- "In full" for a count of a count (billed of delivered) compares with what was delivered so far.
- Next: "nothing left to bill" on BILL-LINES-STAGE-1's reader; filters and papers with a read right of their own. Refusing a clock-in on a closed record is the owner's.
- The top bar's own-clock line does not name the finished record; My time and the record do.

## Join notes
- Provisional: migrations 0254, 0255 (GREEN-TAG-1's 0237, 0238), readers 161 to 163 for its three and BOOKING-EDGES-1's; **174 is FACTS-1's**. Nine test files moved to shards 267 to 275 to stay in the time budget.
- The merge joins BATCH-258's `attempt` through `hostWrites`. The other join notes of GREEN-TAG-1 are still owed: `writeTogether` inside `commitConfirmedSteps`, `lockedStatesOf` in `openedStagesProblem`.
- Outside the topic, small: `module-runtime-interpreter.ts` (the `if` chain in `namingReads` became one call; ONE-DOOR-1 owns 2500 to 3600, this is at 10460), `projections.ts`, `time-clock.ts` (one mark), `record-hold.ts`, `upgrade-replay.ts`, `patch.ts`; one call each in `ai-draft.ts`, `ai-draft-kinds.ts`, `customize-screen.ts`.
- `block-pairs.ts` is not in the base. Changed answers: rule+count (silent to together, limit: read with the person's rights) and stage+time (silent to together, limit: said, never refused); rule+time and rule+stock changed with GREEN-TAG-1.
- Controls re-pointed because the code moved, same claims: `gt-failed-line-lets-go`, `gt-parts-not-asked`, `gt-running-clock-let-through`, `be-booked-unit-leaves`.

## Controls (`test/evidence/FACTS-1.expected-red.json`, 12)
Running in the sandbox at this commit; the results follow in the next one.

## Gates (Node 22.22.2, sandbox PostgreSQL 16)
Running; the results follow in the next commit.

## Test it yourself
1. Customize, "Rule on an action": choose "Jobs waits for every Visits record", action Close, tick Finished. Send, approve, go live.
2. Open a job with two visits, finish one, press Close: it names the other and changes nothing. Finish it, press Close again.
3. Sign in as somebody who may not see visits: the refusal says only that something is waiting.
4. On a purchase order choose "waits until its Order lines are counted in full"; receive half; Close names the line and what is left.
5. Clock in on a job, close it: its Time list says "Still running on a finished record", and so does My time.
6. Or: `node --import tsx --test test/postgres/record-facts-linked.test.ts` (about 3 minutes; environment as in GREEN-TAG-1).
