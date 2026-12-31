# SHOP-PLAN-3 — Work that waits for several others, for time to pass, and for a place to stand

Status: BUILT
CI tier: pull request
Branch `packet/SHOP-PLAN-3` from `packet/BATCH-296` b20d36da9. Third part of the work plan; charter `SHOP-PLAN-3-charter.md` on `claude/lane-briefs`, its design read done and settled there. Critical by content: bookings, rights, migration 0466. **On 31 December** `packet/BATCH-301` a7c40bb549 merged in, and the read at c63612536c (REVISE, `reviews/SHOP-PLAN-3-1.md`) cured: see “After the read”.

## FOR THE OWNER
**What a company can now choose on its work plan**, each by itself, under “More: waiting and places” in Customize:
1. *A list of what it waits for*, and *What it goes into*: work starts after the last of several others.
2. *Hours that must pass after it*, *Hours within which what follows must start*, and from which date and time they count.
3. For each machine or place: the work is there *with it and after it*, or *only after it*; for how long; on how many places.

**New in the database (migration 0466):** no table, no right, no role, no setting, no login. One index, so that old finished work does not slow the plan (`trust_business_change_documents_recent_idx`). Two functions that were there got lines more, in the text that stood in the database: `staff_member_closed_part` and `staff_part_waits`. Checked against the picture of the database: these three and nothing else.
**What stays closed in the real sign-in:** all of it. Work plans as a whole wait for a review of their own; the four new parts (`afterRows`, `intoRelationId`, `passing`, `stands`) are closed by their own words too, alone and in a set, also where work plans are opened.
**A company that chooses none of it** keeps everything: for four shops of the older kinds the design, the compiled release and the approver's sentences are the same bytes as on the base, and so are 300 made-up pages. In Customize it sees one folded line more.

## Rule Zero
The work plan block (`addWorkPlan`), widened; no new block, page, record type or private wire. A company builds it without us, on any type that can have a work plan. The tests are a workshop and a bakery that no code names.

## Rules, beside the charter
- **How long it stands:** the number of hours on the work; where that is empty, the time that must pass; 0 means that it stands nowhere.
- **A place for the first hours only that is also kept afterwards** is held from the end of its hours until the work's end and its time are over.
- **Counted back:** the start is the first second at which all is found. Where the end would jump over the end of a shift there is no first second (any start after 08:00 would do), so it starts at the next whole quarter: 8 hours whose place is booked from 17:00 to 22:00 start Monday 08:15 and end Tuesday 08:15.
- **Order at the beginning:** what is done and still stands; work with no hours left; those a booking needs; the places of booked work; then all other work in its order.
- **Told to a reader:** what a hidden list, a hidden piece or a hidden thing in a place means is only “other work”; no name, number, moment or mark. The dates are the same.
- **Why the work type's date-and-time field may be read here:** one path more in the list of what may read such a field (`date-time-field.ts`).

## Doors and functions
Schema `afterRows`, `intoRelationId`, `passing`, `stands`; `WORK_PLAN_WAITS_SURFACE_READER` 326, PostgreSQL suites 954 to 956, migration 0466: all provisional. `planWork` (several links, `done`, `standing`), `timedPlacer` (`standDone`, `standIdle`, `standBooked`, `beginAt`, `laterStart`), `workPlanPage`; new reads `awaitedBySeveral`, `doneSince`, `stillStanding` in the interpreter; the query gateway asks the right to the list by itself.

## Proof
- **Every date of the charter**, to the letter: `work-plan-waits` (unit); New York on 1 November in `work-plan-read`; most of them again on PostgreSQL.
- **1,000 made-up shops** against a slow, simple check (`work-plan-made-up-shops`): every start, end, person and place is equal, and the same work in another order gives the same plan. 15,000 more agreed once, by hand. It runs on real clock numbers since a fault that small numbers had hidden (halving above 32 bits).
- **By clicking**, in a real browser, for both trades: a plain plan, all choices, the approver's sentences, the date, taken off again, the page as it was.
- **Measured** (median of 5 on PostgreSQL): 1,000 jobs with 4,800 links 0.53 to 0.60 s; 200 with places after them 0.15 to 0.18 s; beside 10,000 old done ones 0.15 to 0.21 s, beside 100,000 0.23 s. Before and after, without the choices: 1,000 jobs 0.14 and 0.14 to 0.18 s, with 1,400 bookings 0.36 and 0.35 to 0.40 s.

## Controls (`test/evidence/SHOP-PLAN-3.expected-red.json`, 12)
`sp3-every-piece-holds`, `sp3-quote-holds-no-order`, `sp3-time-after-done`, `sp3-time-begins-once`, `sp3-place-taken-once`, `sp3-place-by-night`, `sp3-done-still-stands`, `sp3-typed-code-stops-nobody`, `sp3-used-quote-moves-nobody` (bookings); `sp3-list-needs-its-right`, `sp3-hidden-piece-untold`, `sp3-hidden-standing-said` (permissions). All red for their reason and restored. `pd-hidden-end-unsaid` points at the new text; it and 18 older ones were run before the merge and not again.

## Gates
All on the merged tree, 31 December; Node 22.22.2, PostgreSQL 16 in the sandbox. **PostgreSQL:** `work-plan-waits` 9, `-many` 2, `-clicks` 3; neighbours `work-plan` 19, `shop-several` 17, `shop-several-stock` 1, `plan-dates` 6, `batch-279-work-begun` 1, `proof2-make-plan` 10, `approval-steps-closed` 4, `button-lists` 12, `role-choices` 12, `own-result` 15, `stock-hold-edges` 10, `batch-280-role-ticks` 3; `migrations` 10, `application-grants` 4, `engine-grants-explicit` 6, `trust-substrate` 3: all pass.
**Unit, compiler, integration:** the plan's own files and their neighbours, and all 118 others that name a source file touched here (1,593): pass. **Architecture**, 17 files: pass but for one test of `repository-hygiene`, which needs a real `docker ps`. Both type projects, ESLint, Prettier, boundaries, language coverage, `regen-shared --check`, `check-expected-red.sh`: clean. All 12 controls red for their reason and restored. Schema picture taken again: one index, two functions, nothing else.
**Measured again**, alone: 1,000 jobs with 4,800 links 0.28 s (slowest 0.72), 200 with places 0.21 s, beside 10,000 old done ones 0.23 s.
**Not run:** the whole suites (GitHub's), `check:reachability`, a real model call for the draft.

## After the read
1. **Must 1, cured:** hours are cut at 1,000,000 in the SQL and in the arithmetic (`passingSeconds`), also for the time that must pass: above some 100 million hours the page named no day either. On PostgreSQL a bar code typed on our own done work and on that of another company leaves everybody the plan.
2. **Must 2, said:** by the second way that the read allows, in a sentence to the approver and under Limits; the arithmetic that was read stays.
3. **Should 1, cured:** a quote with its hours used takes its places when its turn comes, after agreed work; the slow check has the same rule. **Should 2, cured:** done work in a place that is not on the page is left out. **Should 3** stays: only a word.

**For the joiner:** this migration comes after the last that states or changes the two functions; 0488, as asked, cannot be given here, for the program refuses a gap. `last-function-text.ts` is that of BATCH-303, word for word.

## Limits
- Two or more places where the plan chooses, together with a place afterwards: it tries the people of the first of them in turn, not every mixture, so a start could be later than the very first moment; never a place twice.
- Work that starts together and also needs places afterwards: the same.
- The whole plan is not made over 20,000 links between open work, and says so.
- **A place by night:** work that goes on the next day holds its place only in the hours in which it is worked on. Between them the plan can put there what only stands there, in either order, and marks nothing. The approver reads it in a sentence; a test holds both orders. A booking does hold the night.
- What stands in a place is not in “Planned 5 h of 8 h” of that place: the day says “Stands here” with the names.
- Hours that stand or must pass are cut at 1,000,000 (over a hundred years). A wrong “Hours it stands” on old done work makes the plan look at as many years of changes.

## Test it yourself
1. Customize, Work plan of a type with a list whose rows link back to it: under “More: waiting and places” choose the list, and hours that must pass after it. Read the sentences, approve, activate.
2. A frame whose list names three pieces: the plan starts it after the last, names that one and says “The last of 3 it waits for”. Fill in 16 hours on the last piece: the time moves.
3. Add a kind of place, “Only after it”, and how many hours: a second job waits until the place is free when it ends. Take everything off again: the page is as it was.

## Filed
- `test/architecture/expected-red-live-target.test.ts` is red on the base too, with the same three names (`as-closed-sql`, `b296-closed-part-inside-a-set`, `xp1-every-pair`). `test-lock-observability.test.ts` too: `test:unit:core:7` starts a PostgreSQL under a shared lock.
- The PostgreSQL type project needs more than the 5,120 MB of the brief; with CI's 6,144 it is green.
- `g16-linked-reads-s2`, which says who may read the history of changes, was red since this piece was built and nobody had run it. It now pins what the plan's three reads do: compare the stage, and return an ID or a moment.
- **The read of the difference from c63612536c by somebody else (READ-SHOP-PLAN-3-2) is still owed and not yet asked for:** that takes a push to `claude/board`, and this lane may push to its own branch alone.
