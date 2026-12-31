# SHOP-PLAN-3 (charter): work that waits for several others, for time to pass, and for a place to stand

Status: PROPOSED, 27 December 2026; the owner chose it before the 3D work (`docs/design-notes/MODELS-1.md`, slice 4a) and said "check, then build". Design read: REVISE, eight points, all settled below. Facts read on main 8cbfe2c74. Nothing built.

**Outcome, in the owner's words:** "everything a fabricator could imagine and need to know to plan". A frame is welded when its last piece is cut. The second coat goes on when the first is dry, though nobody works at night. A shop with two drying places does not paint a third door before one is free.

**Rule Zero.** *Which blocks make this?* The work plan block (`addWorkPlan`), widened; no new block, page, record type or private wire. *Can a company build it without us?* Yes: each choice is optional, set and taken off in Customize, on any type that can have a work plan. No code, sentence or helper in `packages/` or `apps/` says paint, coat, dry, weld or rack.

**Only for who needs it** (owner: "many companies won't need them so they must not be needed for all companies and fill their screens").
- Three choices of their own, off until a company makes them. Without them: no field, column, word, mark or question, on any page. Nothing is asked for before work can be saved or planned; an empty field means none and says nothing.
- With one, only the work it applies to speaks of it. **One exception, said to the author and the approver:** slices 2 and 3 plan by time of day, so every line of that plan, and of the company's plans that share a machine with it, then shows an hour.
- In the Customize form they stand folded under "More: waiting and places". The assistant offers them when somebody speaks of the need. Taken off, they leave the pages; fields and what was typed stay.

## What the plan does today
- `afterRelationId` is one single link to the same type. A second piece cannot be named, so the date comes out too early and nothing says so.
- Nothing says "16 hours after". Done work holds nobody (`awaited`), so a waiting time would vanish at Done. Work behind other work goes on at that moment only on the same one-at-a-time machine; otherwise the next day (`endOf`, `freeAfter`), also in a plan with times.
- Places beside the first start with the work. Free time is cut to working hours (`dayRoom`), so a booking at night is not in it. The plan tries only the moments at which free time begins.
- Reused: `planWork` with its order, circles and words; `timedPlacer`; `workPlanPage`, which alone decides what a reader is told; the history as `step-late-read.ts` reads it (`recorded_at` holds the exact time).

## Slices, each complete in itself
**1. Waits for several.** Beside today's link, together or alone: (a) **"A list of what it waits for"**, a line table on the work whose rows link to the same type; (b) **"What it goes into"**, a single link to the same type read from the other side: a frame waits for every piece that points to it.
- It starts after the last of them, each by today's rule. Named twice counts once. Archived rows and archived pieces that point to it do not count. Not done and not in the plan, or not plannable: not planned, all such named. A circle over all kinds of link names its records. Started work waits for nobody.
- **A quote that points to agreed work does not hold it,** and the page says so. Only the agreed work's own link or list may name a quote, as today.
- The page names the one that decided, how many readable ones it waits for, and "and other work" without a number. A reader without the right to the line table gets the same dates and reads only "other work"; rows are never dropped in silence.
- Over 20,000 links: no plan and a sentence.

**2. Time that must pass.** Two number fields of the work, in hours: **"must pass after it"** and **"what follows must start within"**. The first makes the plan count by time (`plansByTime`).
- What follows starts at **the later of today's rule and the end plus that time**, so a longer time never gives an earlier start. Real hours count: nights, days off, a change of the clock. Nobody's hours are used.
- **It holds on after Done,** by the time alone: from a date-and-time field the company names, else from the last move out of a stage that is not done into one that is (Done to Invoiced does not start it again); made or imported as done, from its first record in the history. All hours used and not done: from now, rounded up to the quarter hour as today's hours are, and the page says that it cannot tell.
- Too late for the second field: planned where it fits, with a mark; both figures only when the reader may read both pieces, else no mark. The plan does not move work to avoid it. A booking stands; "booked too early" compares moments, not days, where a time is set.

**3. A place to stand.** For each machine or place: **with the work** (today), **with it and after it**, or **only after it**. How long: a number field of the work, else the time that must pass. How many places it takes: a whole-number field, empty is 1. It switches on times too.
- **Standing goes round the clock:** the place is read with its bookings uncut, and nights, closed days and its days off end nothing. One that is down takes nothing new. Such a place needs working hours and a readable diary, as every planned one does. Beyond day 366 only what the plan knows is asked.
- **No place at the end: the work does not begin.** It starts at the first moment that finds everything; starts are also counted back from the moment a place frees. More places than exist: not planned, with that reason.
- **Work that cannot wait keeps its time:** started or booked work stands and is marked "no place afterwards". Work with its hours used holds its places from now.
- **Done and still standing keeps its place** until its time is over, before anything else is placed: done work of every plan that shares the place, also of another company or outside the list, not archived; its own booking counts once. Where the plan had chosen the place nothing was saved: it takes one that suits, and the page says that it is not known which. Old done work must not slow or stop the plan: only moves within the longest time set are looked at; an index for that is allowed.

## Dates to prove (June 2026, Monday to Friday 08:00 to 16:00; slice 1 by the day)
- Pieces end Monday 8, Tuesday 9 and Thursday 11, each on its own machine: the frame starts **Friday 12**; with only the first named, Tuesday 9. A 40-hour quoted piece that goes into it: still Friday 12.
- Ends Tuesday 9 at 15:00. 16 hours: **Wednesday 08:00**. 20 hours: **Wednesday 11:00**. Ends Friday 12 at 15:00, 16 hours: **Monday 15 at 08:00**, 65 hours later; "within 48" is marked.
- Ends Monday 10:00, next on another machine, 0 or 2 hours: both **Tuesday 08:00**; on the same one: 10:00 and **12:00**.
- Done Wednesday 10 at 09:30, 24 hours: **Thursday 09:30** at every reading, also after a second done stage at 14:00.
- New York, 31 October 22:00, 12 hours, a machine open all day: **1 November 09:00**.
- One booth, three jobs of 2 hours, two places after it for 24 hours: Monday 08:00, 10:00, then **Tuesday 08:00**. The only place frees Tuesday 10:30: **Tuesday 08:30**, not 10:30. A place booked Monday 17:00 to 22:00 is not free from 16:00. A booth kept 16 hours after Monday 10:00: next **Tuesday 08:00**.

## Proof
Two trades that no code names, a workshop and a bakery, in real PostgreSQL and by clicking in Customize: add each choice, read the approver's sentence, see the date, take it off. Company B, without them: design, compiled release, every page and date equal to the base. One choice shows nothing of the others. The same input in another order gives the same plan. 1,000 made-up shops against a slow, simple check: nothing starts before its last piece, its time or its place, **and nothing could have started earlier**.
**Silent harm, one control each:** a second piece left out; time lost at Done, or begun again later; a place given twice, by night too; a done piece that no longer stands there; a quote that moves agreed work; a hidden piece told by day, number or mark. **Measure:** 1,000 jobs with 5 links each; 200 with places after them; 10,000 and 100,000 old done jobs. Today: 0.27 to 0.85 s and 0.26 to 0.34 s.

## Lease and risk
In `packages/canonical-model/src`: `work-plan*`, `resource-timeline*`, `link-set-dependents`, `reader-rungs`; `packages/postgres-provider/src`: `work-plan-*` and `readWorkPlan` in `module-runtime-interpreter`; the plan part of `packages/runtime/src/semantic-query-gateway`; `packages/customization/src`: `work-plan-revision`, `change-kinds/add-work-plan`; `apps/web/src/work-plan*`; the language-coverage decisions and pinned texts; their tests.
Cut from main **after batch 283**, which changes `work-plan-revision`, `reader-rungs` and `link-set-dependents`. Critical by content (bookings, rights): one design read (done), one code review. No permission, role, ledger, tax or outside service is expected; one that proves needed is a STOP. "Use these dates" keeps its rules.

## Not here
Moving earlier work so that the next is not too late; waiting for another type of record or for goods to arrive (today: "not before"); places by square metre; what stands until the next step fetches it; a certificate that runs out; shared set-ups.
