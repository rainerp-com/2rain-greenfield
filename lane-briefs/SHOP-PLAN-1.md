# SHOP-PLAN-1: one plan for all the work of the shop
YOUR ID: SHOP-PLAN-1
Important. No block does this. WANTED: an owner says on any kind of record, through Customize: how many hours it needs, how many are done (from the clock), which machine or person does it, what it waits for, earliest or fixed date, due date, priority, and which stages mean quoted, agreed, started, done. A page then lays all of it out day by day.
SMALLEST GENERAL DESIGN (use it unless you find better in the code): 1. one change kind that names those fields. 2. Capacity, working days and days off come from the resources and booking plan that exist (migration 0197, X17-DISPATCH, TIMELINE-VIEW). 3. One pure function places the work in a fixed order: started or pinned, agreed before quoted, priority, due date, oldest; no day gives more hours than the machine and the person have left; nothing is stored; the same input always gives the same plan. 4. The page shows start, end, what it waits for, and days late or to spare; quoted work can be left out. 5. A person ticks and presses "Use these dates": the planned dates are written through the ordinary update, only if the plan is still the one shown, all or none.
Own example: a welder with 8 hours a day, a saw with 6; jobs of 12, 5 and 20 hours, one waiting for another, one due on Friday: write the plan by hand first, then test it. 300 open records within the page's time budget. Only what the person may read; what they may not read still takes its hours, shown as "other work". Slice 1: points 1 to 4 with one machine or person per record. Slice 2: several, then point 5. No industry word: "resource", "work".

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/SHOP-PLAN-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(SHOP-PLAN-1): design, ready to read`; go on building, a reader answers on claude/review-SHOP-PLAN-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(SHOP-PLAN-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration 0296 only if needed; reader 207 only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(SHOP-PLAN-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## Rulings on the design read (21:25Z)
GO WITH CHANGES (line 1 of claude/review-SHOP-PLAN-1 says REVISE only because the script knows no other word). Build every numbered change. Migration: the next free number without a gap; the join renumbers. Plus:
- Use `platform.booking_resource_window` (already granted) so that booked time is never shown as free; a machine that is down has 0 hours; "other work" is one sum per machine and day.
- One set-based read for the whole plan, measured with 1,000 jobs, figure in the record.
- "Use these dates" (slice 2): compares what the person SAW (the jobs, their dates and free hours of whole days), not what is left of today; refuses dates that a booking or a price rule reads.

## RULING after code review round 1 (REVISE at 6927901e6), 24 December
Read the whole review: origin/claude/review-SHOP-PLAN-1.
B1. A record's own booking counts however far ahead it is: a job booked for 17 December is never planned on 2 November. The same plan opened from two different days never contradicts itself; work that waits for the job waits.
B2. A double booking is said: the day shows that two things stand on one machine or person at once and names both as far as this person may read them; "12 h of 6 h" carries a plain mark.
B3. An ordinary busy shop gets its plan: 20 technicians with 3 bookings a day over 31 days, and 40 machines. When an answer would be cut, ask for less at a time (fewer machines, fewer days) under one limit on the total work, never show a cut answer as whole. Choosing fewer days on the page asks for fewer days. Measure again WITH bookings (1,000 jobs, 1,400 bookings) and put the figure in the record; raise no page or database limit without saying which and why.
Same round: how many records stand in stages outside the plan and how many machines are not listed; a booking made while the diary is read is tried again or said truly; a savepoint round the diary's question; the record's limits name working hours past midnight and the person who may not read another type's bookings (they get the plan with "other work", not no plan, if that shows nothing they may not read).
One control for each of B1 to B3. Push fix(SHOP-PLAN-1): round 1, code final. Do not begin slice 2 (moving work).

## Round 2: ACCEPTED at 442f82ba5 (01:22Z). Left, then you are done
The record only: the timing with bookings, 0273 and why the two limits were raised, the past-midnight limit, that 60 readings can take about 6 s before a refusal, the gates, and the red runs of the 5 new and 3 re-pointed controls with real output. Push `docs(SHOP-PLAN-1): record BUILT`. No more code.
