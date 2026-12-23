Verdict: REVISE
777385ff4f3fb768731a0fd4b7e6d600915178d8

Base: origin/packet/BATCH-261 (98a3b7ed40). The tip moved during the review from aaa1da0696 to 777385ff4f; the one new commit adds two lines to a parity test. The known debts (gates, control counts, batch 262, part d) are not held against the lane.

In short: the counting of hours, the rights and the release guards are sound by reading. I found no lost, doubled or smaller hours, no wider access and no lock-out. One thing must change: what the owner and the approver read about the hours is untrue in two reachable cases, and in both the hours are then seen nowhere on the record. The fix is small and in one file.

## Blocking defect

B1. The text about hours of lines is untrue in two cases (packages/customization/src/line-hours.ts, `clockedLines` and `clockedLineSentences`). Both were reproduced with pure functions.

(a) A total that is refused for good is promised. In the three-in-one company, add Time entries to the lines of Customer invoices. Customize accepts it. The approver reads: "The hours of these lines are not shown on the Customer invoices yet. Once this change is live, add them in Customize: 'Hours of its lines', Customer invoices: Lines." The owner does that and is refused: "A total cannot count records the server writes itself...". The offer stays on the screen for ever and never works. So a person clocks 3 hours on a slip line, and the record can never show them, although the approver agreed on the word that it could. The same holds for the lines of Supplier bills, Credit notes and both slips (Sales orders, Jobs). The record of the packet (line 35) knows the total is refused; the owner is told the opposite.
  Fix: let `clockedLines` say whether the total is possible, from the same list the binder uses (`directlyWrittenEntityIds`). Where it is not: say "The hours of these lines cannot be added up on the <record>: the server writes these lines itself", in the preview, the approver's text and the assistant's list, and do not offer the total. Not offering the clock there would also do.
  Test: one server-written line type; the sentence, and no offer.

(b) "The Job shows the hours of these lines together." is said when no page and no list shows them. Draft "Hours of its lines" with no place ticked (or let the assistant draft the totals without a place). `shown` becomes true because the total exists. When the clock and the totals go live in one release, the approver's text holds both "The Job shows the hours of these lines together." and "'Hours on tasks' is shown on no page and in no list yet", and the offer disappears.
  Fix: `shown` is true only when that total stands on a page or in a list. If the total exists but stands nowhere, say that and point to the existing "show a total" form; do not draft a second total.
  Test: the two totals without a place; the sentence must not claim that the Job shows them.

## Small points (S1 and S2 are worth doing in the same round)

S1. `hoursName` looks only at names of totals, not of stored fields. If the owner's lines already have a typed field "Actual hours" (likely in practice), the offer drafts a second "Actual hours" and is always refused with "A field of this record already uses that name", while the owner had typed "Hours on tasks". Fix: add the entity's own fields to `taken`.
S2. The forms "Time entries", "Work log" and "Add a total" list only the label, not `lineOf`. Three-in-one has five types called "Lines"; an owner can put the clock on the wrong one. Show "Lines (lines of Customer invoices)".
S3. Lines that count progress (Purchase orders, Goods receipts) are offered a clock and then refused at compile with "A capability writer of a progress record requires a posting seat with the progress block." Nothing is lost and records themselves behave so today, but nobody can understand it. Do not offer it, or say it in words. The brief asked for a test of this; there is none.
S4. `draftLineHours` never states a line maximum (default 1000). If another total over the same lines has another maximum, the offer is refused ("Every total over one relation declares the same line maximum."). Take the existing maximum.
S5. Removing a line that carries hours lowers the record's total. The page says so beside the total; the list does not, and the person who removes the line is not told.
S6. When the parent is archived or may not be read, the line's page has no way back and the "Merge duplicate" link appears again. No name leaks.
S7. No test proves that an automation on the line type starts on a clock, which the approver's text claims ("One on Tasks does"). The test sees only the recorded event.
S8. One change that removes a time bill and adds another says nothing about unbilled line hours, because the count of uses stays equal.

## Answers to the questions

1. Hours. Every live line is read without narrowing to a company; more lines than the maximum is an error, not a smaller sum. One line without the right, or of another company, hides the whole total. The entity type is in the join, so time on the record and on its line is not mixed. Seconds are added and rounded once. Running clocks are left out, and the page says so. A sum built on a hidden total is hidden too. A merge is refused while somebody is clocked in on a line of the duplicate; ended hours stay with that record's lines.
2. Rights. The link to a line shows only when page and list ask the same right; a typed address runs the same read. The record's name comes only from the person's own read. Clocking on a line and seeing its time are two new rights, named to the approver.
3. `blockHost` keeps every former refusal. Two parents and a line of a line cannot be stored; a plain link is not a parent. One difference: a retired parent link no longer makes a type a line; I found no way to reach that.
4. No refusal is newly added to live designs. The billing and pay-rate refusals existed; only their words changed. Clock and total put before 32 further steps of three-in-one: all apply and compile.
5. No migration and no change of stored designs. The floor (185) is raised in the compiler, the release store and the request view.
6. The clock locks only the line, so it cannot cross ADR-0094 point 9. Clocking out needs no read of the record. Tests exist for an archived line, an archived record and the race with closing.
7. See B1. Not billed and no pay rate are said in both orders of the steps.
8. All seven controls: the original text occurs exactly once, each kill names an existing full title, and the expected text is in the test. By reading each would be red for its reason. All 594 older mutations on the changed files still match once. The browser helper looks for /usr/bin/google-chrome. No test is weakened; one refusal sentence in time-clock-customize was lengthened. A control for the finish is still owed with part (d).

## Join notes, silent clashes first

J1. Reader 185 is already taken in batch 262 (BOOKING_PERIOD_SURFACE_READER) and 262 goes up to 190; STEPS-2 uses 191, STEPS-1 186. Git joins them without a conflict. Give LINE_TIME_TOTAL_QUERY_READER a number above all of them. The unit test on the query maximum is red if this is forgotten.
J2. Batch 262, migration 0265 `booking_move_open`: `clocks` counts only clocks on the record itself. A move that waits until "nobody is clocked in" would pass while somebody is clocked in on a line. Nothing turns red. Count the lines too, and add a test. This is the most dangerous clash.
J3. HAS-NOW-1 `record_has_now` already walks the lines, archived ones too, and finds their clocks; `mustGiveBack` looks up the clock-out by the holder, which is right for a line. But its sentence says people are clocked in "on this record" and tells them to press Clock out; for a line it must say on which line. Its migrations 0261 to 0263 also meet 262's numbers.
J4. HAS-NOW-1: `mustGiveBack` drops holds of parts (`one.part`) for bookings only, not for clocks. Keep it so.
J5. STEPS-2: a step clocks a person in only when the clock's type is the step's target, so a line can be a target if a link leads to it. Add one test, or refuse it in words.
J6. Shards 286 to 288 are used by batch 262 (286 to 298), HOLDS-HOME-1 and QUANTITY-1. Take 299 or higher and run regen-shared.
J7. With 262 git reports conflicts only in ci.yml, BLOCK-GAPS.md, package.json, run-matrix.sh, expected-red-live-target.test.ts and reachability-producers.ts. Read these silently joined files by hand: surface-composition.ts, customize-screen.ts, targets.ts, render.ts, provider time-clock.ts, and the counts in block-pairs.ts.
J8. QUANTITY-1 also edits line-totals.ts; read it again after the join. HOLDS-HOME-1 meets only in generated lists.

## Not verified

No PostgreSQL, browser, gate or red run by me; those claims rest on reading. The wide unit suites, among them stored-release-reads, were not finished. Run and green: line-host.test.ts (8) and ai-builder-parity.test.ts (48). Two failures in line-rows.test.ts came from my copied folder (the compile sandbox refuses linked modules), not from the packet. Documents, exports and the assistant were read only as the existing paths for hidden totals. Part (d) does not exist yet.
