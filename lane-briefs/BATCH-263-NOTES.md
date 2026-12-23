# BATCH 263, notes for its joining lane (the newest version is on origin/claude/lane-briefs)

## QUANTITY-1: JOIN NOW at its branch tip, 4978985df or later (review: reviews/QUANTITY-1.md on origin/claude/review-QUANTITY-1)
- `draftedElsewhere` has a sixth argument `suppliedClaims(view, rows)`; keep `slip` AND `revision`.
- Shards 281 and 286 are used on both sides: pack again. STEPS-1 conflicts in `line-stock-hold.ts` and `block-pairs.ts`; `BLOCK-GAPS.md` with four pieces.
- Its record must show gates and control runs of the final code before you finish.

## HAS-NOW-1: JOIN NOW, second, at e35be22e0 or later (ACCEPTED; see its section at the end)
- FACTS-1's and GREEN-TAG-1's ways to ask about running clocks go through `hasNow`. `giveBackAction` reads ALL steps of an action.

## HOLDS-HOME-1: JOIN NOW, third, at 6085ece26 or later (ACCEPTED; section at the end). LINE-HOST-1: JOIN NOW, fourth, at 25145c90f or later (ACCEPTED; section at the end). STEPS-2: JOIN NOW, fifth and last, at 8e3663f05 or later (ACCEPTED; section at the end)

## LINE-HOST-1: silent clashes (from its first review; still wait for JOIN NOW)
1. MOST DANGEROUS: `booking_move_open` (migration 0265 of 262) and the rule "nobody is clocked in" count only clocks on the record itself: somebody clocked in on a LINE passes unseen and no test turns red. Count the lines, with a test. Before that merge, search for EVERY reader of `time_entries` that asks by record.
2. Reader 185 is taken in 262 (up to 190), STEPS-1 186, STEPS-2 191: renumber above all.
3. HAS-NOW-1 finds clocks on lines but says "on this record": name the line. `mustGiveBack` leaves out holds of parts for bookings only, NOT for clocks: keep it so.
4. A clock step of STEPS-1/STEPS-2 can reach a line over a link: test it or refuse it in words.
5. Shards 286 to 288 collide with 262, HOLDS-HOME-1 and QUANTITY-1. Read by hand: `surface-composition.ts`, `customize-screen.ts`, `targets.ts`, `render.ts`, the provider's `time-clock.ts`, `block-pairs.ts`, `line-totals.ts` (QUANTITY-1 edits it too).

## From 262's join review
262 gets one more code commit ("join review done, code final"): merge it as soon as it stands. STEPS-2: a new outcome word goes into the catalogue AND the family check in one commit (a missing word made every press of three outcomes impossible). If a list may ever move one link twice or hold an exchange, `passedLinks`, `stagePutBy`, `holdLinks`, `pairProblem` ask the LAST step. HAS-NOW-1 reads holds through `record_hold_counts` and `unitNow`, never through the link. A new way to open a record asks "already open" and says who gets the unit in all three cases. Migrations from 0269, readers from 192.

## HAS-NOW-1 beside the others (review: reviews/HAS-NOW-1.md on origin/claude/review-HAS-NOW-1). Nothing turns red by itself: a red test first for each
1. Its 0261 and 0262 ARE 262's 0263 and 0264: keep 262's. Its own 0263 goes above 0268 and runs after 0266; its controls point at the new names.
2. STEPS-1: Return may also move the job, or name a trailer the hire never took: the check then drops Return and Write off is silent again. Decide by where the OTHER record stands now. Red test: Return takes the loader back AND sets the job Done.
3. A step marked "only when it can" never stops its action: it does not count as unsure. Steps that are not moves (a slip) can refuse: they do.
4. Close with "Clock out" in its own list is refused for the very clock it is about to stop: leave out the pressing person's own clock when the list stops it.
5. GREEN-TAG-1: an opened record lets go of its unit when it finishes; HAS-NOW-1 does not know: an inspection's "Fail" would be refused and told to press "Pass". Leave out the links `finishedLinks` returns.
6. `clocksStopped` reads `hasNow`, or clocks on lines are missed and forgotten clocks lock records there. The sentence names the line. Tests: a fresh and a forgotten clock on a line; Close at the same moment as a clock-in on a line.
7. The random test again with lists of steps, BOTH directions.

## HOLDS-HOME-1 beside the others (review: reviews/HOLDS-HOME-1.md on origin/claude/review-HOLDS-HOME-1)
1. Its 0263 becomes the next free number (0269 or later, 262 goes to 0268); `rollback-counts-every-hold`, comments, record and a fresh snapshot move with it.
2. The exit test turns red on the joined tree with four more steps. "A job does not close while its unit is in repair" is a new step on the same cost wire: add it. The two Rental roles and "The named role approves a rental quote" are NOT wires: 262 names the right by the label "Rental orders read (Rental orders)", which exists only while the built-in orders are there. Name the right by its permission ID; do not put these three on the list.
3. STEPS-2: `last-piece-held-twice` now sits in `takeIdentities`: run it again; new kernel code asks `binding.holds`.

## STEPS-2: first notes (it is ACCEPTED now, section at the end). Silent points of its join (review: reviews/STEPS-2.md on origin/claude/review-STEPS-2)
1. 262 allows only bills of RECORD LINES as a step and refuses "bill what was taken" in words: keep ITS line, STEPS-2's looser one offers an untested case.
2. Its reader goes above 262's and LINE-HOST-1's. Its 0261 IS 262's 0268: one copy.
3. The step limit is 4 in 262 and 6 in STEPS-2: keep 6. In 262 a move may have no fixed end stage: run the list's order rules with such a move.
4. HAS-NOW-1 must not refuse Finish for a clock the same list stops; HOLDS-HOME-1's and 262's stock lock code: run the three hold controls again.
5. Test taking off a field step and a posting step against 262's "opened record" removal.

## 262 is accepted at 813d56cfa
Two small cures follow there ("two small cures, code final"): merge them. A new refusal code that carries a sentence goes into `WORDED`, `refusalForMoveCode` and the page's list in one commit. After any new PostgreSQL file: `scripts/pack-postgres-shards.mjs`, then `scripts/regen-shared.mjs` (261 went red on it).

## LINE-HOST-1 beside the others (ACCEPTED at 25145c90f; review: reviews/LINE-HOST-1.md on origin/claude/review-LINE-HOST-1). Silent first
1. **An untrue sentence stays.** It tells owner and approver that a rule "does not see people clocked in on its Tasks yet". Your dc09fbed5 makes it see them: remove the sentence, and turn `line-host.test.ts`, which still asserts the old words, into a test that they are gone and that the rule sees the line's clock.
2. **A dead button (red test first).** "Done" on a Job bills its lines in one press and works. The owner accepts "Hours of its lines": from then on every press of "Done" is refused and undone, no cause named. LINE-HOST-1 repaired the read-back after a press for the clock only; the other engine buttons (bills, documents, stock, bookings) have the same fault, from 262. Cure it once, at the common place, for every engine step AND for the single buttons; a test per engine family with an hours total on the record; one control, also for the repair that came with LINE-HOST-1.
3. A PostgreSQL test and a control: Close, and a move with the rule, are refused while somebody is clocked in on a LINE and pass after Clock out.
4. **The race, ruled:** a clock-in on a line locks the line, then its record, in the mode the clock on a record uses today, so Close and a clock-in at one moment come one after the other: Close says who is clocked in on which line, or the clock-in meets the closed record and does what a clock-in on a closed record does today. The packet's own test asserts the old behaviour: change it. Clocking OUT is never refused and never waits longer than today.
5. Smaller: offer the rule on records whose people clock only on lines; the number of people only to someone who may read the lines' time; a line as the target of a step over a link: test it or refuse it in words; the reviewer's first four small points if quick; shards from 304.
6. QUANTITY-1 (b315ac1d0 or later) and HAS-NOW-1 have newer tips than those you joined: merge again before you finish.

## Owner's direction, 2026-12-23: join what is accepted, widen nothing
No new change kind, and no new option on an existing one, that configures what an action does. In "LINE-HOST-1 beside the others", point 5: do NOT offer the rule on more kinds of record; list it as open. Faults of the join, words, checks and tests go on as written. If wrong money or stock can only be cured by such an option, stop and write it down for the orchestrator. The plan carries this now (docs/execution/current-plan.md on this branch, by the orchestrator): keep that text when you merge.

## STEPS-2 beside the others (ACCEPTED at 8e3663f05; review: reviews/STEPS-2.md on origin/claude/review-STEPS-2). Silent first
1. **Two readers are both 191** (262's list reader, STEPS-2's field reader). Put STEPS-2's above every rung in use, 192 included.
2. `linkableAction`: keep 262's `lines.kind === 'relation'` with its refusal of "bill what was taken", and STEPS-2's `default` branch beside it.
3. Step limit 6 (yours is 4), `STEPS_1_LIMIT` stays 4.
4. `lockIssueNumbers` stays right before `open_item_allocate_number`; you changed the lines above it. Run L2 again.
5. Words inside a list for the newer refusals: `openItem.supplyOverTaken` and those of credit lines.
6. "Press another button" compares end stages: leave out actions whose end stage is empty.
7. `recordReadState` lost `readBackQueryId` here and can answer `undeclared`: follow it into the approver's rights. BOTH `boundSteps` and `stepFigures` go into the approval digest and the decision.
8. The four new outcomes into the catalogue AND the family check, one commit.
9. HAS-NOW-1 must not refuse Finish for a clock the same list stops (test).
10. Taking off a field step and a posting step against 262's "opened record" removal (test).
11. No unit or quantity field of QUANTITY-1 or LINE-HOST-1 is offered to a step. `takes` in one lock plan; the three stock-lock controls again. A test for `creditedCustomers` only if a list can make a credit.
12. One copy of 0261/0268; new shards; all 49 STEPS controls (12 and 37) after the join.
13. Add no choice while joining (the owner's direction).
When all five are in: push the code ALONE as `merge(BATCH-263): all five pieces joined, code final`; the join review starts there.

## Beside you: LEDGER-ENTRIES-1 (starts 19:25Z on your branch)
It lets one confirmed transaction write more than one journal entry (ADR-0093 R4), with STEPS-2's list as its first caller. It is NOT part of batch 263: do not wait for it, do not join it. Keep `ledger.oneEntryPerTransaction` and STEPS-2's warning words as they are. Migration 0275 is its number: yours go up to 0274.

## Red in the first full run (51428876372 at 088454c48), 23 December 20:45Z. The owner wants speed: do these now, side by side
Join review: ACCEPT, nothing blocking (reviews/BATCH-263.md on origin/claude/review-BATCH-263; take its four small points if quick).
WORK ON packet/BATCH-263-WORK (create it from origin/packet/BATCH-263, push there often). Push packet/BATCH-263 only ONCE, when all of this is cured, as `fix(BATCH-263): the red of the first full run cured, code final`: every push there restarts 330 jobs. No force, no PR.
A. KNOWN, cured on packet/BATCH-262-WORK or packet/BATCH-262 (merge that branch when its lane has pushed "cured, code final"; do not cure twice): unit tests 205, 206, 208 (catalogue read before the ordinary door), g16-linked-reads-s2, owner-clicks-merge-customer, standing-authority's `stock_cost_additions.principal_id` and price-difference-account come with packet/BATCH-261 62c4a32ad.
B. NEW, yours. Cure at the cause, never raise a limit or loosen a test:
 1. `test/postgres/returned-unit-exchange.test.ts` 4 and 5: after an exchange and the end of the record the SAME unit gets TWO checks (88c3… twice). Treat it as a real fault: who opens the second one, the list of steps, the linked record, or the reader of who has it now? One return, one check, in the database, not only on the page. A test for each way a unit comes back, and a control.
 2. `test/postgres/returned-unit-check.test.ts` 10: Confirm Pass does not offer one "Review Pass" (0 found). Find what changed for a check that is moved by its own button.
 3. `test/performance/page-budget.test.ts`: purchase order detail 39 statements for 38, sales order detail 59 for 56. The limits stay. Find the new reads (who has it now, one count, rules over lines, clocked in on lines?) and do not ask on a record whose release has none of these parts: an app that has not added a part pays nothing for it.
 4. Unit tests 210 (owned gateway sources expose one authority each, closed keys) and 283 (a move that needs an approval is asked for, waited for, never run without it): read whether the code or the test's list is behind; 283 guards an approval: be sure no move runs without its yes.
C. More jobs may still go red: `gh`-free lanes cannot see them; the orchestrator adds them here.
Then the 112 controls and the record, as before.

D. (21:00Z) Merge origin/packet/STEPS-2 at 97b53a8ae too (ACCEPTED after the join; reviews/STEPS-2.md): words and one rights question of refusals. Product code merges by itself; two files conflict: `test/unit/g16-linked-reads-s2.test.ts` (keep THIS branch's side everywhere) and `docs/execution/packets/STEPS-2.md` (take STEPS-2's gates and limits, keep what 263 added). Then run `step-posting-words`, `step-posting`, both unit files and control `step-stock-commits-alone` (this branch holds its old form, which expects the wrong red). Add one test with a control: a button the person may not press is left out of the refusal. Drop point 6 of "STEPS-2 beside the others". Price-difference-account (shard 219) comes with packet/BATCH-261: merge it at its newest head e19532514.
