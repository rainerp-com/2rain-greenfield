# SHOP-PLAN-1 — One plan for all the work: day by day, by what each machine or person has left

Status: BUILT (joined by BATCH-267; its record says what the full CI showed)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51539038018
Branch `packet/SHOP-PLAN-1` from `packet/BATCH-263` 088454c48. Released from the hold by the owner on 2026-12-23, for this gap only. **Slice 1 only: slice 2 (several machines or people per record, and "Use these dates") is not built.** Critical by path: migrations 0285 and 0286.

## Start
- **Reused:** the resource timeline surface (tab, admission, gateway read under one snapshot); a resource type's booking plan (working hours, days off, how many at once; 0197); the booking diary (`booking_resource_window`, 0110); clocked seconds (0161); the change-kind descriptor.
- **Missing:** nothing worked out when work starts or ends from hours, capacity and order. Searched: main, SCHED-*, SCHEDULER-SHARED, X17, RESOURCE-ALLOCATION, codex/reservation-capacity.
- **Trades:** a workshop (job on a station) and a repair desk (repair on a technician); both are in the tests.

## Claims
1. **One change, `addWorkPlan`,** names the hours needed, the link to the machine or person, what it waits for, earliest, fixed and due date, priority, the date its age counts from, the resource's own hours a day, and which stages mean quoted, agreed, started, done. One live plan per record type. It stores no date and adds no table, right or operation; it adds the page and, where missing, the two booking reads the booking calendar uses, under the rights that exist.
2. **One pure function** (`work-plan.ts`) places the work: started, fixed date, agreed before quoted, priority, due, oldest, name, ID. Whole seconds; the same input gives the same plan.
3. **No hour is given twice.** A day has its working hours, less days off and booked time, times how many at once. One piece of work never takes more than one person works.
4. **Bookings count.** Booked time is taken off; a record's own booking is its fixed time and counts once, **however far ahead it is** within the plan's 366 days, on every page. A down machine gets no work. Who may not see when a machine is booked gets no plan and a sentence.
   **A double booking is said:** on the record, and on the day with each name this person may read, else "something not shown here"; its hours are all in the sum ("12 h of 6 h"). A cut diary answer is asked again for half the machines, then half the days, under one limit of 60 answers; never shown as whole.
5. **Other work** (another company, outside the List's filter, another record type on the same machine) takes its hours and leaves the read as one sum per machine and day: no name, size, number or date. One place decides it: `workPlanPage`.
6. **Hours done** come from the clock under the Time list's own right. Without it the full hours stay and the page says so. A running clock is not taken off, and the page says so.
7. **Never silent:** "Not planned" gives a reason for each: no hours, nothing chosen, down, a circle, waiting for work not in the plan or unplanned, no free time in 366 days. The page also gives the number of records in stages outside the plan and of machines not listed, and says when a booking lies outside working hours or work may count twice. Over 2,000 open records: no plan.
8. **An app without it stays byte for byte the same:** compiled releases of base and branch are equal for one record type (8760107a…) and for a shop with bookings, clock and an ordinary timeline (b262be23…). Reader 207: an older runtime refuses the release.

## Migrations 0285 and 0286
`time_seconds_for_records` decided the reader's right for each record, about 16 ms each: 1,000 records took 16 s. It now decides it once per company. Same signature, grants and answers; its older controls point at the new text.
**0286 raises two limits of `booking_resource_window` (0110), for the plan alone:** 32 to 368 days asked at once, 100 to 1,024 stretches a page. Why: B1 needs a year of bookings, and each call costs 70 to 100 ms however little it asks: 40 machines took 26 calls and 2 s, with 1,400 bookings 39 calls and 3.3 s. 20 machines and 1,024 bookings an answer stay; same signature, grants, checks. The query gateway still refuses anybody else more than 31 days or 100 stretches (control). It patches the live text and stops if that text differs, so the controls on 0110 stay true.

## Measured (sandbox, 5 reads each)
1,000 open jobs in waiting chains on 40 stations: median 0.27 to 0.71 s. The same with 1,400 bookings, three a day for 22 working days on 20 of them (999 live, the rest completed): median 0.84 to 0.85 s, slowest 0.96 s. Fewer days on the page read fewer days of the machines without work; a machine with work is always read to the plan's end, or its dates would depend on the page.

## Design read (claude/review-SHOP-PLAN-1): what changed
1 bookings (my reason for leaving them out was wrong), 2 down machines, 3 one sum, 4 set-based read and measurement, 5 hidden is never 0, 6 waiting for a cancelled or archived record, and the small points on breaks, calendar days and priority across types: all built. The reviewer's tables are tests.

## Code review round 1 (REVISE at 6927901e6): what changed
- **B1, B2, B3** as in claim 4. On the old code the new PostgreSQL tests are red for B1 (dates 45 days too early) and B2 (no "other 6"); B3's cut answer is red in the unit test only: PostgreSQL gave the old code a plan there, in 3.2 s.
- Small ones: numbers instead of "not every"; a booking made during the reading is read again, up to 3 times, then said (all of it is one snapshot, so it should not happen); a savepoint round each question to the diary.
- **The review's "no plan for a person who may not read another type's bookings" is not what happens:** that person is told the time without a name, so they had a plan in which such work silently counted twice. Now the page says it. The same holds for work of another company.

## Controls (`test/evidence/SHOP-PLAN-1.expected-red.json`, 19)
All 19 red and restored, in three copies side by side, just before the two commits that only add register entries; no file they change moved since. **Five new:**
- shop-plan-far-booking (diary read for a month): `A 2026-11-02` instead of `A 2026-12-17`.
- shop-plan-double-booking (overlap not looked for): `1 A 6` instead of `1 A 6 other 6`, no mark.
- shop-plan-cut-is-never-whole (cut answer taken as empty): `end: 2026-11-02` instead of `2026-12-14`.
- shop-plan-nameless-said (nothing said): `someBookingsHidden` false instead of true.
- shop-plan-calendar-limits-stay (anybody may ask for more): `Missing expected rejection`.

**Four re-pointed to the new code:** -shared-day-once (a gets 4 h, not 6), -booked-counts (no "other 6"), -no-diary-no-plan (no `bookingsHidden`), -down (no `resourceDown`). The other ten are unchanged. X17's `dispatch-detail` on 0110 was run with 0286 in place: red and restored, so 0286 keeps 0110's text under control.

## Gates
Code accepted at 442f82ba5; after it one test-only commit, 23089bb5d (a type error in the new limits test that would have made CI's typecheck red). Typecheck, eslint, prettier, `regen-shared --check` clean. `work-plan` 17/17 on PostgreSQL; `dispatch-window` 16/16, `dispatch-exact-set-serving` 2/2, `dispatch-day` 5/5, `timeline-view-tenant-shared` 1/1; `expected-red validate` OK (6,287 entries). Unit groups: 1,314, 1,307 and 1,429 passed, none failed.
Architecture, whole folder before the last fixes: 416 of 426. **Four reds were this packet's from slice 1 and are fixed, green when run again:** the waiting link was not in the register of links, seven optional fields had no language-coverage decision, and the plan's page and form were not in the closed list of page files (added as the calendar's part and a Customize form). The other six are the sandbox: four need `docker ps`, two expect a folder that root cannot write.
`db/schema.snapshot.json`: only the entries of the two changed functions; the generator again put `attest_booking_approval`'s rows in the other order here, so the committed order was kept. Not run again: the time-clock and time-totals files (0285 is unchanged), the fresh-tenant snapshot, a browser.

## Test it yourself (in Customize; the working hours must exist first)
1. Make **Station** (Name, Hours a day) and **Job** (Name, Hours needed, Due) with stages, a link Station and a link Waits for. Give Job a booking role on Station, and set Station's working days and hours under bookings.
2. **Customize → Add view → Work plan** on Jobs. Choose the link, the hours and what each stage means. Read the draft, approve, go live.
3. Make two stations of 6 and 8 hours and jobs of 12, 5 and 20 hours, the last waiting for the first. **Jobs → Job plan** shows each day, start, end and days late.
4. Book the first station for a morning: the plan moves by those hours.

## Limits and gaps
- **The signed-in Builder of a hosted company does not offer it,** as it does not offer timelines; the Customize screen and the assistant's draft do. No owner journey by clicking was built: the form was filled in with a real browser against the renderer only.
- The machine or person must be bookable with working hours; the form says which is missing.
- A record that is both booked and planned counts twice for a person who is not told whose booking it is, so dates may be later, never earlier; the page says so. One person kept as two records is two persons.
- **Working hours past midnight** (22:00 to 06:00) cannot be declared (older than this packet), so a night shift gets no plan.
- A booking more than 366 days ahead is not read; the page names the 366 days. Two bookings that are both hidden from this person arrive as one stretch, so their clash is not seen; on a machine that does several things at once, neither is one hidden booking too many.
- Over 60 diary answers (1,200 machines with work, or some 30,000 bookings) there is no plan, and it is said; reaching that limit can take about 6 s (60 answers of about 0.1 s, worked out, not measured).
- On a machine that does several things at once, a hidden booking takes all its places that time. Units promised to a class of units are not taken off.
- A machine shared by all companies shows its bookings only to people with the right in every company; others get no plan.
- A stage added later is outside the plan until the plan is changed.
- Not run: a rollback on PostgreSQL (the release before it asks for no reader 207; nothing is stored).

## Decisions
- Records keep no creation time, so "oldest" uses a date field the owner names, else the name.
- Work that waits starts the same day only on the same one-at-a-time machine, otherwise the next day.
- Today counts what is left of its hours, in whole quarters of an hour.
- Days off typed the wrong way round are still days off.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SHOP-PLAN-1","base":"088454c48549dfc1430d2dbb2cf1700dbc8aaee7","head":"23089bb5dcc0e5ed83c821115b722325363226c1","changedPaths":[".github/workflows/ci.yml","apps/web/src/calendar.ts","apps/web/src/customize-screen.ts","apps/web/src/ledger-styles.ts","apps/web/src/surface-runtime.ts","apps/web/src/work-plan-form.ts","apps/web/src/work-plan.ts","db/migrations/0285_time_seconds_by_company.sql","db/migrations/0286_booking_window_whole_plan.sql","db/schema.snapshot.json","docs/execution/audits/AI-COVERAGE.md","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/link-set-dependents.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/resource-timeline-schema.ts","packages/canonical-model/src/resource-timeline.ts","packages/canonical-model/src/resource-window.ts","packages/canonical-model/src/work-plan-binding.ts","packages/canonical-model/src/work-plan-page.ts","packages/canonical-model/src/work-plan.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply/shared.ts","packages/customization/src/board-revision.ts","packages/customization/src/change-kinds/add-work-plan.ts","packages/customization/src/change-kinds/index.ts","packages/customization/src/change-member.ts","packages/customization/src/index.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/resource-rows-revision.ts","packages/customization/src/targets.ts","packages/customization/src/timeline-view-revision.ts","packages/customization/src/work-plan-revision.ts","packages/dev-tooling/src/surface-runtime-seam.ts","packages/postgres-provider/src/booking-window.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/work-plan-read.ts","packages/runtime/src/semantic-query-gateway.ts","packages/runtime/src/timeline-read.ts","test/agent/build-eval-cases.ts","test/architecture/repository-hygiene.test.ts","test/evidence/LINE-HOST-1.expected-red.json","test/evidence/SHOP-PLAN-1.expected-red.json","test/evidence/TIME-TOTALS-1.expected-red.json","test/fixtures/g2/language-conformance/decisions/SHOP-PLAN-1.json","test/helpers/block-pairs.ts","test/helpers/reachability-producers.ts","test/helpers/work-plan-shop.ts","test/postgres/invoice-words-charges.test.ts","test/postgres/invoice-words-other-link.test.ts","test/postgres/ledger-intercompany.test.ts","test/postgres/work-plan.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/customization-work-plan.test.ts","test/unit/line-host.test.ts","test/unit/work-plan-read.test.ts","test/unit/work-plan.test.ts"],"symbols":[{"path":"packages/canonical-model/src/work-plan.ts","name":"planWork"},{"path":"packages/postgres-provider/src/work-plan-read.ts","name":"workPlanPage"}]}
```
