Verdict: ACCEPT
0782c319cc8af2e62079b118f74e9a3001028579

Round 1, laptop review. Base 41284b110, the packet's eight own commits. Read: the whole diff, the live bodies it rests on (0070, 0075, 0077, 0078, 0097, 0098, 0133, 0242), the consumer, the workflow gateway and execution, the slip writer, the renderer. Run: `workflow-happened.test.ts` (6 of 6) and one design compiled on the base and on the tip.

## Blocking defects
None found.

## What was checked, by the questions asked
1. **Migration 0254.** `time_apply` was compared by program: the base snapshot's definition equals 0133's body to the byte, the tip's equals 0254's, and the only difference is one comment line and one `PERFORM`. Owner, SECURITY DEFINER, search_path, time zone and grants are the same. The one new function is not SECURITY DEFINER and is revoked from PUBLIC; nobody but the owner may execute it.
   - Tenant, environment, company and record come from the revision row the same call just wrote. `engine_facts` reads the record again by all four and refuses unless it finds exactly one. Another company, tenant or environment cannot be named.
   - The call stands inside the function's inner block, after the last refusal that returns, and before the evidence. A later failure rolls the fact back with the entry. A fact without its receipt refuses the commit (0077's deferred key).
   - A failing fact stops the clock write. For a clock out that would lock a person in, so the ways to reach it were looked for: no code moves a record to another company or deletes a record row, and an archived record is still found. None reachable today.
   - Other readers of the occurrences table all name their kind or a writer column; the reservation trigger of 0242 looks only at reservations. A clock row disturbs none of them.
2. **What a run may read and make.** The event carries the entry ID, record, company and the two values: no person, no time. A run acts as the automation's own principal, cut by the approver's rights captured at go-live, under the current policy epoch and release pin; none of that code changed. A read model (the Time list) is refused to automations at compile and in the gateway. The trigger principal is stored and shown nowhere.
3. **Loops and floods.** Only a HUMAN clocks, so a clock has no cause and starts at depth 0. An automation can create a slip in Draft where its approver granted that, but only the draft step makes it Ready, so no engine closes a loop. A move is recorded on the slip's header: 100 lines are one start. A replayed request answers from its receipt before the write. The emit uses the writer's own connection and takes no new lock. The limits of 0067 (120 starts an hour for one automation) still hold.
4. **Trigger check.** Compiled with part returns on, a slip offers Ready from Draft, Taken from Ready, Discarded from Ready; a return the same with Returned. Each has a writer that records it: `moveState` (`line-stock-draft.ts:193`), `document-stock.ts:651`, and the generic Discard. `receiving` also declares moves and stays unread; no other type gained a stage. A silent writer is still refused.
5. **Old designs and reader 172.** The same design has the same release root, floors and operation catalog on base and tip. No earlier release can hold such a trigger, so none changes its floor. Compile, release verification and serving all ask the one floor function. An older worker beside the new database resolves an unmatched clock fact as "not for me", as it does for bookings.
6. **The 18 moved controls.** Same mutation in all; each original stands once in 0254; no control still points at the dead text in 0133. Seventeen kill the same sentence. See the note on the eighteenth.

## Non-blocking notes
- `workflow-start-words.ts:55-63`: for a date the approver reads which field starts it, not "3 days before"; for a condition, not which condition. A change from 3 to 30 days is now shown, but in the same words as before the change. Better than "a posted goods receipt starts it", still not enough to decide by. Say offset and condition.
- A follow-up made at clock out tells everybody who may read follow-ups that somebody left this job, and when. Not who. A person without "See time" could not see that before. The owner chooses it by approving, but the approver's sentence does not say so; one sentence would.
- `time-entry-company-is-record-company` now dies on the fact's refusal, before the test compares the entry's company. The harm is still stopped, but the test's own assertion is no longer shown to fail. Mutate a copy that also silences the emit, or assert the refusal in words.
- `happened-older-runtime-refuses` proves only the clock's half of the floor; the slip's half has a unit assertion and no control.
- A person removed from a company can still clock out, and that starts an automation there. It runs on the automation's rights, not theirs. Fine; worth a line in the record.
- The clock facts of a type nobody listens to stay unresolved until somebody does, and then drain 64 at a time (as bookings do).
- By reading only: taking the stock lines away while an automation listens to the slip should be refused at compile, with IDs and not in words.

## Is it general? (question 7: not blocking)
Nearly. The port, the consumer, the trigger check, the assistant's list and the approver's words are generic. In the way of "one declaration and one line":
- The reader floor names the clock by hand (`workflow-trigger-events.ts:113`). Let a fact declaration carry its own `reader`, as a move now can; then the next engine edits no shared file.
- `engine-transition-moves.ts:100` names the draft step by hand. A flag "records its transitions" on the capability, as posting engines have, would do.
- `engine_facts` can be called only from SQL the migration owner owns. An engine whose writer is TypeScript needs a SQL door first, and each SQL writer must be restated whole to add its line.
- A fact needs a company-owned record, a subject with a UUID and an integer revision, and an invocation row in the same transaction. A count that is complete has no such subject of its own yet.

## Join notes (batch 259 or 260)
- **Migration number.** 0254 is also taken by BATCH-259 (0254, 0255), FACTS-1 (0254, 0255) and MERGE-RECORDS-1 (0254, 0255). Renumber, then change the file name in the comment of `time-clock.ts`, in HAPPENED-1's control and in the 18 of TIME-CLOCK-1. No other lane restates `time_apply`; whoever does later must start from this body. Regenerate the snapshot.
- **Readers.** 172 is in the surface family, and a runtime reads every rung up to its highest. BATCH-259 (165) and FACTS-1 (163, surface) must be in the same tree when 172 lands, or be numbered above it; otherwise a runtime with 172 accepts a release it cannot read. ONE-DOOR-1 (173) and FACTS-1 (174) are in the operation family: no clash.
- **FACTS-1.** Clean in source. It moves code inside `line-stock-draft.ts` but keeps `moveState` and its `recordTransitions`. A clock out on a finished record still names its fact and starts an automation; both lanes agree that such a clock is never refused.
- **BOOKING-EDGES-1.** Adds `writeOwnMove` in `moveState`, after `recordTransitions`: no clash. Keep `recordTransitions` in the join, or "Ready" goes silent while the check still calls it heard.
- **ONE-DOOR-1.** A linked move goes through the one state writer; no clash. If it ever lets a step take parts or clock, question 3 must be asked again, for that step could then run without a person.
- **TOTALS-KEPT-1.** Its follow-up "Issue and void should declare their moves" does not make them heard: only the draft step's declared moves are read.
- **MERGE-RECORDS-1.** Refuses a merge while a clock runs, which this packet now relies on: a clock out must find its record.
- Trial merge with FACTS-1 conflicts in `ci.yml`, `package.json`, `reachability-producers.ts`; with BATCH-259 also in the count of `expected-red-live-target.test.ts` (add up, do not pick one). Shards 250 and 257 are provisional.

## Not verified
- No PostgreSQL file, browser journey or control was run here: the counts and "red and restored" are the record's word.
- The return's automation end to end (the record says so too), and what the real model drafts.
- That the clock test's database stays under 256 MB; the record gives a size only for the stock test.
- Full CI, and the joined tree with any of the lanes above.
