# PLAN-DATES-1 — A plan that keeps a fixed day, says what decided it, and lets two pieces of work begin together

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51891070960
Branch `packet/PLAN-DATES-1` from `packet/BATCH-272` f55ba1a51. No migration, role, permission, ledger role, account or tax rule; no STOP. Reader 236 (235 in the lane), only for a plan with the new link. Two trades: a workshop (Job on a Station) and a repair desk (Repair on a Technician).

## Looked first: what the plan did before (run on the base)
- "Not before" beside "What it waits for" was already kept in the dates: cutting ends 2 June, welding not before 8 June: 8 June; cutting ends 9 June: 10 June. What was missing was every word: which of the two decided, and that 10 June is 2 days later than asked.
- It did give way twice, as the design reader found: without a word beside an earlier fixed date, and with an untrue sentence beside its own booking.
- "Begin together" could not be said, and the plan knew hours a day but no time of day. A circle was refused without naming its records.

## What a person sees
1. **Customize, Work plan:** one more optional choice, **"What it starts together with"**, a second link from the type to itself. The same link for both is refused: "Choose two different links: one for what it waits for, one for what it starts together with."
2. **On the plan, under Start:** what decided (its own "not before" day, its fixed date, the work before it, its booking, or that of its partner), then who had no free hours and until when, and "2 calendar days later than asked".
3. **Not planned,** with the names: a circle; a partner outside the plan or not plannable; more partners on one machine than it does at once; no moment at which all are free.

## Rules
- **The later day stands,** also when the later one is "not before" and the other a fixed date; the page says the fixed date is not kept. Started work and a booking stand where they are; a booking before its "not before" day says so.
- **Together:** all work joined by the link, over several links too, gets one moment (day and time), the first at which each has a free place; then each goes on by its own hours. All are placed or none. The group takes the turn of whichever member comes first.
- **A partner that has started or is done** holds nobody, whoever named whom; two that were joined only through it no longer wait for each other. One whose hours are all used holds nobody.
- **A quote never moves agreed work** (orchestrator's ruling, one rule): agreed work is placed first, in its own order; quotes after it, also a quote with a fixed date and a group of quotes. A quote takes the moment of its agreed partner if there is room, else the first after it, and both say so; one that misses its fixed day says "agreed work goes before a quote". The only exception: agreed work whose own link waits for a quote starts after that quote, and the page says "Not agreed yet". A quote's booking stands. Left-out quotes hold nobody.
- **A circle** is looked for between groups, over both links mixed. Two that name each other as "together" say one thing twice. A record that names itself is a circle.
- **Rights:** a cause or partner the reader may not see, and hidden work before it, is only "other work": no kind, day, hour or machine.
- **Time of day** is known only for work that starts together. Work behind it on the same one-at-a-time machine starts after its end that day; the free morning before it goes to other work.

## The dates of the brief (unit tests with June 2026; PostgreSQL with the same weekdays ahead)
Welding Monday 8 June, by the day. Cutting ends Tuesday 9 June: Wednesday 10 June, by the work before, 2 calendar days late. Painting with welding: both 8 June 08:00. Booth taken until noon: both at 12:00, 4 h that day and 4 h on the 9th, "no free hours for Painting".

## Company B
- Compiled releases of the workshop and the repair desk without the new link: equal to the base byte for byte (603ecd21…, a4686330…; 153 MB each).
- Exceptions, all asked for: (1) a circle names its records; (2) "not before" later than a fixed date now stands; (3) a booking before a typed day no longer reads "before the work it waits for"; (4) new words where a typed day stands beside "waits for"; (5) agreed work goes before every quote, also one with a fixed date. The approver's sentences on the order and on "not before" say so.
- **Measured for (5):** of 3,000 made-up shops 444 plan otherwise than on the base (413 of them move agreed work). None of the 444 is without a quote, and none of the 3,000 differs from the base's planner with only this order put in. (Before this rule all 3,000 were equal.)

## Design review (claude/review-PLAN-DATES-1, REVISE at 5d240eb10): what changed
All four points as in Rules (point 1 by the orchestrator's note: the later day stands), each with the reviewer's own example as a test; the list "To mind" too. Scenario MAKE 21 expected the fixed Wednesday to win over the link: this brief decides otherwise, so "TODAY WRONG 21" became an ordinary test.
## Code review round 1 (REVISE at 2754e679b): what changed
1. **The day hidden work ends was told:** now "Decided by other work", no day and no "then no free hours", for work alone and in a pair (test for each, control `pd-hidden-end-unsaid`). That a hidden partner stands on the same machine is not told either.
2. **A quote pushed agreed work aside through another quote:** the one rule above. The made-up shops now have fixed dates; in each, agreed work stands exactly as without any quote.
3. Filed items taken along: a partner given up is named to who may read it; a booked quote gives the booking as the reason.

## Verdict
**ACCEPT at b487a96a4** (claude/review-PLAN-DATES-1), with one sentence to put right, done in 56cd939a7: a late quote says "agreed work goes before a quote" only where agreed work took the hours, not where the day is closed, booked or taken by another quote; test. No date moved by it (the same 444 of 3,000).

## Controls (`test/evidence/PLAN-DATES-1.expected-red.json`, 5; all red for the declared reason and restored)
`pd-hidden-partner-nameless`, `pd-hidden-cause-unsaid`, `pd-hidden-end-unsaid` (permissions); `pd-pair-in-booked-time`, `pd-booking-stays` (bookings). Another company's record cannot be a partner: the database refuses the link (test).
**Deleted, outside the five areas, their tests stay and pass:** `shop-plan-day-given-once`, `shop-plan-one-place-each`, `shop-plan-waits`.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
- On the last code, 56cd939a7: typecheck, production build, ESLint and Prettier on the touched files, boundaries, `check:app-release` (the shipped release did not move), `regen-shared --check`, expected-red validate (7,673 entries): green. PostgreSQL: `plan-dates` 6, `work-plan` 17, `proof2-make-plan` 10, together 33/0. The 8 nearest unit and integration files (the plan, pins, pair matrix, gateway's words): 247/0. My 5 controls and the 7 of SHOP-PLAN-1 on unit tests: red and restored.
- On earlier commits: release lineage (ea067de92); the 9 controls of SHOP-PLAN-1 on PostgreSQL, red and restored (2754e679b); the assistant's files `ai-builder-parity`, `customization-upgrade`, `customization-ai-draft-gates` (90bef4baa).
- On 9d5bea9ee: the 183 unit, compiler, integration and agent files that touch what changed, 2,749 passed, 4 red: three are red on the untouched base too (Filed), the fourth was the pin below, green since.
- `company-rule-pins.json`, `schema` and `words`: both texts printed and compared; the only difference is the new choice in the assistant's text for a work plan. Customer B's own form, prompt and approver's text did not move.
- Architecture, all 46 files: 6 cases red, all the sandbox: four need `docker ps` (`matrix lock and legacy-process waits...`, `matrix pre-lock guard sweeps...`, `... does not touch a concurrent lane...`, `matrix refuses to start when a recent planted container...`), two a folder root cannot write (`the matrix refuses to run when it cannot record its lease`, `the wrapper refuses...`).

## Not verified
Hosted CI; `check:language-coverage` and `check:reachability` (they need a full run's evidence); a real browser (the page is plain HTML, read as text in the tests); the real sign-in (closed there with the whole of `addWorkPlan`); a real model call.

## Test it yourself (Customize, a company with a work plan)
1. Add a link "Starts with" from Job to Job. **Customize → Work plan**: choose it under "What it starts together with". Approve, go live.
2. Cutting 16 h; Welding 8 h, waits for Cutting, not before next Monday; Painting 8 h, starts with Welding. Open **Job plan**: both on Monday at 08:00, decided by the day.
3. Book the paint booth on Monday until noon: both move to 12:00, and the page says it is for Painting.
4. Make Cutting 56 h: both move behind it, with the days late.

## Limits
One "together" link on a record (chain them for more); one machine or person per record; not across record types. On a machine that does several things at once a pair may be put later than the very first moment, never earlier. Dates count calendar days.

## Filed
- **Red on the untouched base too, for batch 272:** `staff-review-kinds` (`declareOpenItemCarryIn` has a field nobody ruled on, `dueDateField=new`); `g16-linked-reads-s2` (`waiting-stock.ts` is not on its list of readers of change documents); `customization-two-stage-draft` (stage 1 is 16,504 B, over its limit).
- Reader 235 and shard 540 are taken by other packets too: given at the join. The two pins are worked out again on the joined text; the assistant's text for a work plan grew, so its limit is measured again there.
