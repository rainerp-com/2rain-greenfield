Verdict: REVISE
5d240eb10577fe8bbf7aeec98ed9a6d5c28dcdae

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
