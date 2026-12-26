# SHOP-PLAN-2 — Several machines and people at once, wait or stretch, and "Use these dates"

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/SHOP-PLAN-2` from `packet/BATCH-276` 0b441ccf4. Second slice of SHOP-PLAN-1. Critical by content: bookings, rights. No migration, role, permission, ledger role, account or tax rule; no STOP, no question for the owner. Page reader 248 (provisional), PostgreSQL shards 675 and 676 (provisional). Two trades: a fabrication shop (a booth, two welders, a helper) and a repair shop (a technician and one of its lifts).

## Reused
`planWork` with its order, links and words; `planAroundDiary`, `dayRoom`; `readWorkPlan` under one snapshot; `workPlanPage`, the one place that decides what leaves the read; the change `addWorkPlan`; the ordinary Edit; `FollowHost` and `pressed` of RECORD-FOLLOWS; the change documents and receipts every write leaves.

## What a person sees
1. **Customize, Work plan:** up to five times "It also needs, at the same time": which machine or person, for how many hours from the start, and "Nobody chosen: the plan chooses one of …" (a yes/no or a choice on that machine or person, such as "Can weld: yes"). The same choice for the first machine. "Work that does not fit before the end of a shift": goes on over it, waits, or waits where a yes/no or choice of the record says so. Whose hours the clock adds up. The two dates "Use these dates" writes.
2. **The plan:** start and end with their time of day, who does it, "chosen by the plan", for whom it waited, "Due Fri …, planned Tue …", and a list "Written dates that no longer fit".
3. **Use these dates:** ticks, then old and new dates, what stays and why, missed due dates and what follows; one yes writes all of it or none.

## Rules
- **At once:** work starts at the first moment at which all it needs are free, goes on only while all it still needs are free, and none of them is planned elsewhere meanwhile. One whose hours are used is free again.
- **Chosen by the plan:** a chosen name stays. People are matched to places, so one who can do two things is not wasted; the longest place is filled first; then the earliest end, then name, then ID. Nothing chosen by the plan is saved: a sick person or a machine that is down shows at the next reading.
- **Nobody chosen:** a further place is needed only where its hours are filled in and the plan may choose. Hours filled in where it may not: a mark says that nobody is chosen.
- **Wait:** uncut from start to end, also round a booking. What fits into no shift is not planned, and says so.
- **Each kind keeps its own hours, days off and bookings.** All plans that share a machine or person are placed together. Kinds that only another plan names count and are never shown.
- **A booking stands,** and whom agreed work needs then is held for it before anything is placed. One who is not free then is named and keeps all his own hours: behind the booking the work needs all its places together again, a place without anybody is chosen anew, and the last of them is the end (booth and Ann 12 h each, the booth booked Tuesday 8 h, Ann away: Wednesday both, Thursday Ann until 12:00). Never together again: not planned, with the reason.
- **Typed by hand:** the last change of the field is looked up in the history. A write of this button has a request key made of the record and its revision, so a date is the plan's own only if this button wrote it last and nothing changed it since, not even back to the same day. Empty dates are written; dates set by an import or another rule stay like typed ones. A due date is never written.
- **Work that has begun keeps its start:** neither compared nor written, only its end. Begun is a stage named "started", or time on its own clock, stopped or running. Time on what belongs to it: "may have begun", the start stays. A person who may not see its time reads that it cannot be told: its end is neither compared nor written, in whatever stage. All hours used: no date at all.
- **A date that decides something is held:** by an invoice that collects, a stored amount, a price, a booking, a posting, an automation that starts by it (read from the release at the press) or a follow rule that writes it. So is a date a follow rule hands on, over as many followers as there are, to one that decides something: the planned end by whose pickup day a fee goes. A handover whose day decides nothing stays allowed. Held unless it stands only where a design shows it (`ONLY_SHOWN`), so a kind of rule nobody has built yet holds its dates too. Not offered in Customize; where the rule came later, the press leaves the date, names it and says the way out. No amount is worked out here.
- **The yes** is bound to the dates read, their revisions and the sentences of what follows. Anything else: nothing is written and the page shows what stands now.

## Doors and functions
Schema `plannedWork` (`anyOf`, `also`, `clockedBy`, `whole`, `startFieldId`, `endFieldId`), `workPlanProblem`, `workPlanFields`, `timelineReader`; new `timedPlacer` (`work-plan-times.ts`), used only where a plan names several places, a choice or uncut work; `readWorkPlan`; the query gateway asks the right to read every kind of machine and person; new `invokeAll` (gateway, routed by release) and `pressAllWithFollowers`; new `workPlanDates`; `useWorkPlanDates` (page).
**Refused in Customize:** one link twice; a choice without its hours field; a kind without working hours or readable bookings; a date the plan reads itself, or one that is held.

## Measured
200 pieces of work, each with two welders of ten and some with a helper: through the database median 258 to 343 ms (5 reads each); the arithmetic alone 30 ms. **50 repairs with a handover each,** the most one press takes: read in 2.6 to 3.9 s, written in 2.4 to 3.6 s; the limit of a rehearsal is 15 s. 2,000 pieces with 60 people: 1.2 s of arithmetic. A count of steps ends it (120 million, some 3 s) with "too many machines and people to choose from"; it reads no clock, so the same input gives the same answer.

## Company B
A shop with SHOP-PLAN-1's plan, and one with "starts together": the authored design, its compiled size and the approver's sentences are the same as on the base. The planner of before is untouched for them; over 200 made-up shops the new one gives plain work the same days. Customer B's pinned texts moved in one place, the offer of a work plan (`says`, `written`): both texts compared, the pin taken again.

## Review: REVISE at 285e34c9e (claude/review-SHOP-PLAN-2), answered
- **B1** begun work got a new start each day; **B2** the plan went on without whoever missed the booking; **B3** money dates could be written: as in Rules, each with the reviewer's own figures as a test.
- **Small points:** a press counts as done before only when every one of its edits is (two tabs, each repair with its handover, four rounds); longest place first; own hours a day are now a budget of the day at whatever time of the shift, so nobody is "not free" untruly.
- **Tests owed:** B1 with stage, running clock, hours used and no right to the time; made-up shops now have bookings and short days, and every place gets all its hours; 50 with followers; two jobs that hold parts written while a truck with the same part arrives (`shop-several-stock`, six rounds); a stage closed for editing; "all or none" asserts the real answer.
- **Of its Filed list, done too:** no first candidate named where nobody is chosen; no record named where the locks refuse; "agreed work goes before a quote" only for full days. Found by the wider unit run: the history is asked whether it left a date and hands out no value.

- **Second read (REVISE at 350d99eac), answered:** "not seen" is asked before the stage; a date is held along the follow rules; automations are read at the press; a report, an import and a colour rule only show a date. Filed by the reviewer: the page of the dates does not repeat that hidden hours were planned in full; 50 repairs take some 4 s and nothing on the page says that it works.
- **Third read: ACCEPT at bb4f54d79.** Its one line is done: the reports are served beside the queries, so a report no longer holds a date at the press either.

## Controls (`test/evidence/SHOP-PLAN-2.expected-red.json`, 9)
`sp2-crew-held`, `sp2-booking-holds-crew`, `sp2-further-booking-once`, `sp2-behind-booking-all-places` (bookings); `sp2-people-need-their-right`, `sp2-elsewhere-unnamed`, `sp2-unseen-first` (permissions); `sp2-money-date-held`, `sp2-fee-behind-follower` (money). All red for the declared reason and restored.
**Three older ones point at the new text,** red and restored: `shop-plan-booked-elsewhere`, `shop-plan-far-booking`, `shop-plan-nameless-said`. None deleted. The other older entries of the changed files still find their text once (validate: 7,971); they were not run again.
Hidden work of another company, "all or none", a typed date and two people at once are ordinary tests in `shop-several`.

## Gates (Node 22.22.2, PostgreSQL 16 in the sandbox)
**Green on the code of eb17bcc32:** typecheck, ESLint and Prettier on the changed files, boundaries, the production build, `check:app-release`, the language-coverage and records checks, `regen-shared --check`, expected-red validate. Unit files nearest to the last change: 372 pass, 0 fail.
**PostgreSQL, same code:** `shop-several` 17, `shop-several-stock` 1, `work-plan`, `plan-dates`, `record-follows`, `charge-so-far`, `record-invoiced`, `workflow-scheduled-field` (a real automation holds its date). The nine controls: three on this code, the other six on b0f115487; all red and restored.
**Earlier in the lane, before the last two fixes:** all unit files (one failure, the history reader that handed out a value, since fixed and green), integration 483, compiler 246, the other `record-follows-*`, `record-pairs`, `opened-fills`, `dispatch-window`, `proof2-make-plan`. The two compile budgets first read "indeterminate" on a busy machine; alone they pass (7 of 7).
**Architecture:** 449 pass, 8 fail here. Six need what this sandbox has not: four matrix tests `docker ps`, two a user other than root. Two (language-coverage digest, "the checker never writes") failed under load and pass alone.
**Not verified:** hosted CI, `check:reachability`, a journey in a real browser (the pages are proven by rendered HTML and by clicking through the runtime), a real model call for the draft.

## Test it yourself
1. Customize: a type Person (Name, "Can weld" yes/no) with working hours under bookings. On Job three links to it (Welder one, Welder two, Helper), "Welder hours", "Helper hours", "In one go", "Planned start", "Planned end".
2. Work plan of Job: the two welders with "Welder hours" and "Can weld: yes", the helper with "Helper hours", waits where "In one go: yes", and the two dates. Approve, go live.
3. A job on the booth with 2 welder hours: the plan names two who can weld. Choose one by name: that name stays. Set a person to Away: the next reading has another.
4. Tick jobs, "Use these dates", read, write. Type another start by hand and press again: it stays, and the page says so.

## Limits
- Several pieces that start together (link "Starts with") and choose from the same few people may start later than the very first moment, never twice with one person.
- Work booked and then not plannable (what it waits for has no plan) still holds whom it needs at that time.
- "Hours needed" is the time of the first machine; people beside it have their own hours. Without a choice under "whose hours", clocked hours count as one after the other.
- A record in a stage closed for editing has no tick; Customize names those stages.
- One press writes 50 pieces of work at most. Working hours past midnight still cannot be declared.
- Closed in the real sign-in: `addWorkPlan` waits whole for its own review, so `staff_member_closed_part` needs no row; the page's button is wired in the local app only.

## Where it meets others
**CLOCKS-1** changes what a sum of hours says while a clock runs. At the join: its running time comes into `clocked` in `readWorkPlan`, so the sentences here and on the page that a running clock is not taken off become untrue, and CLOCKS-1's words count. Begun work already counts a running clock (`clocking`), and "not seen" is asked first; keep both: run "work that has begun keeps its start" again on the joined text, and add one test of `clockedBy` with two running clocks. `company-rule-pins.json` and `staff-kind-fields.json` are changed by both: take them again. **LINK-START-1:** a start value read from a planned date holds that date, which is right and named. Page reader 248 and the shards are given there.

## Filed
- Customer B's assistant text for a work plan grew by the new choices.
- The page is worked out afresh at each press: a plan that takes 0.3 s is read twice for one "Use these dates".
