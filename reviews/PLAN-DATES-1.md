Verdict: ACCEPT
b487a96a4d60655975e277f318b7d7e4e6fa3d5d

Reread of the difference from 2754e679b only (product code 90bef4baa), by reading; nothing was run. Both points are closed.

1. **The day hidden work ends:** not told any more. Alone, in a pair, and where only the work before the partner is hidden, the page says "Decided by other work", without a day and without "then no free hours" (`packages/postgres-provider/src/work-plan-read.ts:402-440`). By hand: hidden Cutting ends 9 June, the station is booked on 10 and 11 June: Welding on 12 June, "Decided by other work", "4 calendar days later than asked" (its own day). A hidden partner on the same machine is only "could not be planned"; so is "never free at one moment". The control is there.
2. **One rule for quotes:** right (`packages/canonical-model/src/work-plan.ts`, `compareWork` and `needed`). By hand:
   - A agreed on the saw, due 8 June; Q1 a quote fixed on 8 June; Q2 a quote on the saw together with Q1: A Monday 8 June, Q1 and Q2 Tuesday 9 June, Q1 "1 calendar day later than asked".
   - Chain agreed A, then quote Q, then agreed C, 8 hours each on their own machines, from Monday 8 June: A 8 June, Q 9 June, C 10 June; C says "Not agreed yet". Other agreed work that can go is placed before Q, and Q before every quote nobody agreed waits for. That also holds through several quotes in a row and through a pair of quotes.
   - A quote's own booking stands; the agreed partner does not go to it, and the page now gives the booking as the reason.
3. **It still always ends:** only the order changed, not who may go when; the search for the quotes that agreed work needs visits each record once.
4. The measure (444 of 3,000 made-up shops plan otherwise, none without a quote) fits the rule: a quote with a fixed date went first before.

## Filed
- "agreed work goes before a quote" is added to every quote that waited for free hours, also where no agreed work is in the way: a quote fixed on Saturday 6 June starts Monday 8 June because Saturday is closed. The dates are right; the reason should stand only where it is one, or read as a general remark.
- For the join: as in the list below; the new order of quotes also touches every test that plans a quote with a fixed date.

---

# Code review at 2754e679b (REVISE), for the record

Code review, by reading only; nothing was run. Base f55ba1a51, product code ea067de92. The work is good and nearly there: the dates, the groups, the bookings and the words come out right. Two defects are left, each a few lines.

## Blocking
1. **The day hidden work ends is told (permissions).** For work that waits for something and has a typed day, `begins` leaves the read unfiltered: `packages/postgres-provider/src/work-plan-read.ts:405` (`if (!t) return { begins: p.begins }`), and with a partner only the owners of the cause are looked at (`:410`), not whether the work BEFORE them may be read.
   *Example:* Cutting is outside this person's List and ends Tuesday 9 June. Welding, which they may read, waits for it, not before 8 June; its station is booked on 10 and 11 June. The page says "Waits for: Other work", and beside it now "Decided by the work before it (2026-06-10), then no free hours until 2026-06-12". So Cutting ends on 9 June. The base keeps exactly that back (`after.end` is null for hidden work), and the record says "no kind, day or hour". It needs no new link, so a company that never chose one is touched as well. In a group the same: "Decided by the work before Welding (2026-06-10)", then noon two days later.
   *Repair:* where the deciding cause is "the work before" and that work may not be read, send no day and no "then no free hours": "Decided by other work", as for a hidden partner. One test for each of the two paths, one control.
   *Same place, small, take it along:* "togetherSamePlace" tells that a hidden partner is on the same machine. With a hidden name among them say "What it starts together with could not be planned".

2. **A quote without a date still pushes agreed work aside, through another quote.** Two quotes that start together are one group, and "the group takes the turn of whichever member comes first" (`packages/canonical-model/src/work-plan.ts:926-958`). A fixed date goes before "agreed before quoted".
   *Example:* Monday 8 June, 8 hours a day. A: agreed, saw, 8 h, due 8 June. Q1: quote, bench, fixed date 8 June. Q2: quote, saw, 8 h, no date, starts together with Q1. Without the link: A Monday, just in time; Q2 Tuesday. With it Q1's turn brings Q2 along: Q2 Monday, A Tuesday, 1 day late, because of a quote nobody dated. That breaks the ruling "a quote never holds or lifts agreed work" and the approver's sentence about the order. The 1,500 made-up shops do not see it: they have no fixed dates.
   *Repair:* a group of quotes goes in the turn of its LAST member (or: only once no agreed work can still be placed). Give the made-up shops fixed dates.

## The nine questions
1. **Design points:** 1 (not before), 2 (partner done or started) and 3 (days late in a group) closed; 4 closed for a quote with agreed work, open for quotes among themselves (blocking 2).
2. **"A quote never moves agreed work":** with agreed work as partner: holds, whoever named whom, also left out. A booking of the quote: it stands and takes its hours, as every booking; the agreed partner does not go to it. Two older ways remain, both from the base, both typed by a person: agreed work that WAITS FOR a quote starts after it, and a quote with a fixed date of its own goes before agreed work without one. Changing either moves the dates of companies that use nothing new, so no defect here; the lane's comparison leaves the first out without saying so. If the ruling is meant to reach that far, it is a decision of its own.
3. **Dates by hand:** 8 June; 10 June, 2 calendar days; both 08:00; both 12:00 with 4 h and 4 h. Right too: own booking (Thursday 10:00, the partner comes to it or both say that they do not start together), partner started or done, partner archived or given up (not planned, with the reason), days without hours, two places at once with one taken until 11:00 (both 11:00), a circle over both links and between groups. **It always ends:** circles are taken out over the same links that decide whose turn it is, so somebody can always go; the search for a moment only goes forward and stops after 366 days. All are placed or none, and what was taken is given back. Several hundred records are no problem; the lane's test holds 2,000 under a second.
4. **Rights:** a hidden partner leaves no name, kind, day or hour; hidden work BEFORE does (blocking 1). Another company's record cannot be linked, the database refuses it.
5. **Bookings:** never moved; placed first, the rest of the hours goes behind them, the group comes to them.
6. **Rule J:** holds. Quoted, agreed, started and done are only what the plan declares; no stage name is read.
7. **Company without the new link:** release bytes: only `withRelationId` raises the reader, so unchanged. The three named exceptions are right. A fourth belongs in the list: the new words where a typed day stands beside "waits for".
8. **The three deleted controls:** rightly deleted. They guard the arithmetic of a plan that stores and books nothing (hours of a day once, one place each, waiting). What guards bookings is still there (`shop-plan-booked-counts`, `-own-booking-once`, `-shared-day-once`, `-booked-elsewhere`, `-far-booking`, `-double-booking`, and two new ones). The three tests stay.
9. **Real sign-in:** stays closed; the whole of `addWorkPlan` is on the closed list, the new field with it.

## For the join
- **Reader 235 is taken twice:** `LINKED_PAPER_SURFACE_READER` in BATCH-273 and `DUE_TERMS_OPERATION_READER` in CUSTOMER-TERMS-1; 234 as well (BATCH-271, BATCH-273, RECORD-FOLLOWS-1). Renumber `WORK_PLAN_TOGETHER_READER` and the record's sentence.
- **Shard 540 is taken** by BATCH-273, RECORD-FOLLOWS-1 and CUSTOMER-TERMS-1.
- Everybody's lists (`ci.yml`, `package.json`, `run-matrix.sh`, `reader-rungs.ts`, `repository-hygiene.test.ts`, `reachability-producers.ts`, `staff-kind-fields.json`): BATCH-271, BATCH-273, SEVERAL-UNITS-1, RECORD-FOLLOWS-1, CUSTOMER-TERMS-1. `staff-kind-fields.json` also with BATCH-272.
- `company-rule-pins.json`: BATCH-271, 272, 273 and CUSTOMER-TERMS-1. Work the two pins out again on the joined text, never take one side.
- `line-host.test.ts`: BATCH-271, BATCH-273, CUSTOMER-TERMS-1. `PROOF-2-list.md`: BATCH-271 and 273. `proof2-make-plan.test.ts`: BATCH-271.
- `module-runtime-interpreter.ts`: BATCH-271, BATCH-273, SEVERAL-UNITS-1, RECORD-FOLLOWS-1, each in other functions than `readWorkPlan`. `link-set-dependents.ts`: BATCH-271 and RECORD-FOLLOWS-1, only added entries. `semantic-query-gateway.ts`: BATCH-271.
- The assistant's text for `addWorkPlan` grew; BATCH-272 has just brought its short list of changes within its limit: measure again.

## Filed
- A partner outside the plan is called "other work" even for who may read it: its ID is not among the names asked for (`work-plan-read.ts:729`), while the record says "with the names".
- A quote that does not start with its agreed work because the quote itself is booked reads "a quote never holds agreed work"; the booking is the reason.
- The fourth exception (question 7), and the two older ways a quote counts (question 2), one line each in the record.

---

# Design review at 5d240eb10 (REVISE), for the record

Design read, by reading only; nothing was run. Code: f55ba1a51. The approach is right: one pure function, no table, no right, words first, work that begins together as one group. Four gaps in the rules, each repaired by a sentence or two in the design. Go on building meanwhile.

## "Looked first": who is right?
**The lane, for both kinds of date.** `packages/canonical-model/src/work-plan.ts:201-220` takes the later of the typed day and the end of the work before it, for "not before" and for a fixed date alike.
- The earlier test (`test/postgres/proof2-make-plan.test.ts:305`, MAKE 21) is about something else: a fixed date that is EARLIER than the end of the work before. P ends Friday, Q is fixed on Wednesday, Q starts Monday, and the scenario expected Wednesday, so there the date was to win over the link. The page does mark it ("It does not start on its fixed date"), without the number of days. Under this brief's rule (the later of the two, late with its days) Monday is right; the scenario's Wednesday is not.
- **But a typed "not before" does give way in two other cases:** point 1.
- Other doors: one function and one page work out these dates; the timeline and the booking calendar show stored times, and the assistant only drafts the plan's setup. No other place was found where a typed day is dropped.

## Blocking
1. **"Not before" is still passed over, once without a word and once with an untrue one.** Design, plan rule 1: "as today".
   a. *Beside a fixed date.* Today is Monday 1 June. Cutting ends Tuesday 2 June. Welding: not before 8 June (the steel), fixed date 3 June. `from()` reads the fixed date and never looks at the other (`work-plan.ts:206-210`): welding stands on Wednesday 3 June, no mark. That is the fault this brief names.
   b. *Beside its own booking.* Welding, not before 8 June, is booked on its station on Thursday 4 June; cutting ended 2 June. It stands on 4 June, rightly, a booking is promised. But the page says "It is booked before the work it waits for ends" (`work-plan.ts:271`, `apps/web/src/work-plan.ts:52`). That is false; it is booked before its own "not before" day. "Decided by the day, 8 June" would be false as well.
   The approver reads "Nothing starts before its “Not before”" (`packages/customization/src/work-plan-revision.ts:614`), which is untrue in both.
   *Smallest repair:* say what happens in both cases, in the design and in that sentence. (a) Either the later of the two days counts, or the fixed date stays and the page says "3 June is 5 calendar days before its “Not before”, 8 June". The second moves nobody's dates and is the advice. (b) Its own booking decided; it stands before its "not before" day. Name this as the second exception to "the same to the byte".

2. **Work whose partner is DONE falls out of the plan.** "Not planned: what it starts with is outside the plan", and only STARTED work is excepted (rule 5). Done work is not among the rows read; for "waits for" a second question finds what is done (`packages/postgres-provider/src/module-runtime-interpreter.ts:15869-15885`), and the design names nothing like it for the new link.
   *Example:* two units are delivered together on Monday 8 June, 4 hours each; unit 2 names unit 1. At noon unit 1 is done, unit 2 is still agreed. Unit 2 becomes "not planned", its 4 hours look free, and other work takes them. Had unit 1 named unit 2, unit 2 would stay: the result hangs on who named whom.
   *Smallest repair:* a done partner counts as one that has begun: it holds nobody, and the page says so. "Outside the plan" is only for cancelled, archived or a stage without a meaning, as for "waits for".

3. **In a group the days late are missing for the member that has no work before it.** Rule 1 gives them only for "a typed day AND work before it".
   *Example:* priming ends Tuesday 9 June; painting waits for priming; welding, not before 8 June (or fixed on it), waits for nothing and starts together with painting. Both start Wednesday 10 June. Welding is 2 days later than asked, and no rule produces that number. The brief's point 3 asks for the number of days, always.
   *Smallest repair:* day asked and days late for every member of a group that has a typed day. Company B has no groups, so its plan does not change.

4. **A quote pulls itself in front of agreed work.** "The group takes the turn of whichever member comes first."
   *Example:* one saw, 8 hours a day, Monday 8 June. A: agreed, saw, 8 h, due 8 June. D: agreed, on the welder, priority 1. C: only quoted, saw, 8 h, starts together with D. Today A is on Monday, just in time, and C on Tuesday. With the design C goes with D's turn: C Monday, A Tuesday, one day late because of a quote. That breaks "agreed before quoted" (SHOP-PLAN-1, claim 2) and makes the approver's sentence about the order untrue. And "Leave out quoted work" would make the agreed D vanish: its partner is then outside the plan.
   *Smallest repair:* a quoted partner does not hold or lift agreed work. The agreed work is placed as if alone; the quote is planned from that moment on, in its own turn, and where it cannot be there the page says that they do not start together. If the lane sees a better rule: any in which a quote never makes agreed work later and D stays in the plan.

## The brief's dates on the design's rules, by hand: all right
- Cutting ends Tuesday 2 June, not before Monday 8 June: 8 June, by the day.
- Cutting ends Tuesday 9 June on another station: Wednesday 10 June, by the work before, 2 later (calendar and working days agree here). On the SAME one-at-a-time station with cutting done at noon it is 9 June, 1 later: as today.
- Painting with welding: both at the opening hour. Booth taken until noon: both at noon; welding 4 h Monday and 4 h Tuesday 9 June. It is noon whether a booking or work placed earlier takes the booth.

## Groups, the other cases
Chains, closed days, different lengths (20 h beside 1 h: same moment, then each its own hours) and two groups on one machine come out right. The order of the records does not matter, as long as group and members are always taken by `compareWork`, which leaves no two equal. The search ends: 366 days. Cost: 300 jobs in 150 pairs, 366 days, some 6 stretches a day is under a million small steps, a few hundredths of a second beside the 0.3 to 0.7 s measured for 1,000 jobs. That holds only if the stretches of a day are kept, not worked out anew for each candidate moment. A record has one machine or person, so "a member with two" cannot occur.

## To mind while building
- **All or nothing:** find room for every member first, then take the hours. One that fails after another took its hours leaves hours that belong to nobody.
- **No common moment:** one machine free only in the mornings, the other only in the afternoons. "There is no free time for it in the next 366 days" is untrue there; say that no moment was found at which both are free.
- **More members than places** in general: three on a machine that does two at once is the same refusal as two on a machine that does one.
- **Where work stands in the day must be remembered for all work** once a group touches that machine and day: work behind a group member that ended at 14:00 sits after 14:00, and a second group there must not begin on top of it. A member's own booking has to reach the plan with its hour, not only its seconds.
- **Circles** are to be looked for between groups: A with B, C with D, B waits for C, D waits for A is one, though no single record comes back to itself by "waits for". Three records that name each other round (all "together") say one thing three times: a group, as with two. Started work breaks a circle, as today.
- **A started member** gives its partner no turn: otherwise the partner jumps before all work with a fixed date. Say also whether A and C still wait for each other when the B between them has begun.
- A member with all its hours used but not started holds nobody.
- **"Later than asked":** the design counts calendar days; the page must say "calendar days", as it does for due dates. Fixed Friday 5 June, cutting ends that Friday: Monday 8 June, "3 calendar days later", with no working hours in between.
- **Two causes in a row:** cutting ends 9 June, the welder is full until Friday 12 June. "Decided by the one before" alone is half the truth: say 10 June by the work before, then no free hours until 12 June. The same when the day decided and that day is full.
- **Rights:** for a partner the reader may not see, only "other work": no kind of cause, no machine, no typed day, no hour of its booking, also in the list of a circle. One test for it, with a control (permissions).
- **Company separation holds:** a link to another company's record is refused when it is made (`module-runtime-interpreter.ts:13459`), the plan is read per person as today, nothing is stored or moved. A company without the new link needs one test that plan and release are equal to the byte, with the exceptions named.
- Generic, moves no started work, guesses nothing: yes, after point 2.

## Filed
- The register of links that a change of a link touches (`link-set-dependents.ts`) and the assistant's list of choices (`ai-draft.ts`) are missing from the doors touched.
- Reader 235 is free on this base (highest 234); check again at the join.
- "Left out" may add: one machine or person per record.
- The scenario MAKE 21 expects the date to win over the link; the record should say that this brief decides otherwise, and the name "TODAY WRONG 21" goes.
