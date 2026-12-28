Verdict: REVISE
d053093d1a441389a7fabcf3a19e3fd3937fc419

Code review of CANCELLED-CHARGES-1, `git diff d11d42a25 d053093d1`. By reading only (git show, diff, grep). I ran no test, database or pnpm. The known faults of the base (point 74) are not counted.

One blocking finding. The rest of the money path reads right.

## Blocking

### B1. Billed ahead, but not yet billed at the cancel: charged for days after the cancel, and the page says the opposite

Where:
- `packages/domain/src/billing/quote.ts` 1172-1189 (`meanwhile`), 1274-1295 (`advancedThrough`, `notAhead`)
- `packages/canonical-model/src/billing-running-charge.ts` 213-247 (`chargeCalledOffOf`), 290-311 (`calledOffWords`)
- pinned by `test/unit/cancelled-charges.test.ts` 395-398 and 448-449

Case 1, cancelled for good. Record type "Moorings", 100.00 a day, billed in advance per 28 days, the plan says nothing of an early end. Berth 7 starts 4 May 10:00 and is struck off 9 May 10:00. Nobody had pressed Generate.
- The days before are 5 = 500.00.
- Generate after the cancel bills 2,800.00, 23 days of it after the cancel.
- The page says "Cancelled on 9 May ..., and its charges stopped then: CAD 2,800.00 for the time before is still to bill."

Case 2, opened again. The same berth is struck off on day 5 and opened again on day 9, still with nothing billed. Generate bills all 28 days, 2,800.00. Without days 5 to 9 it is 2,400.00. The page says of those four days "Not charged from ... to ..., while it was cancelled", while they are in the amount.

Against the ruling: both stop at the moment of cancelling; opened again counts on "never for the time between"; only what is already billed stays. Here nothing was billed.

What I tried in order to disprove it:
- The amount follows an older rule: absent `earlyEnd` means `keepPaidPeriod` (`billing.ts` 184), and Customize tells the owner "an early end keeps the paid period" (`render.ts` 3694). The lane record names this as the brief's "existing choice". That defends a plan that STATES the choice. A plan that says nothing has not "said so", and "paid period" does not describe one that was never billed.
- The sentence has a form for a rule that charges on ("its price rule charges on until ..."). It does not apply here: `until` is taken only from a `serviceEnd` later than the cancel, and `endCalledOff` (`arrears.ts` 1053-1077) sets `serviceEnd` to the cancel. So the false sentence stands even if the amount is ruled right.

Cure:
1. After a cancel, keep an opened advance period whole only where it stands on a bill, or where the plan states `keepPaidPeriod`. Otherwise charge it to the cancel, and after a reopening without the time between. A period already billed stays as it is: no credit, nothing more.
2. Where a stated `keepPaidPeriod` does charge on, give the sentence that period's end as `until`, and do not say "Not charged" of days a kept period holds.
3. Tests for both cases, with the sentence asserted beside the amount.

If the coordinator rules that silence in the plan is the choice, part 1 falls away; parts 2 and 3 remain needed.

## Filed

F1. **A closing stage after the cancelled one.** `bill-stages.ts` 35-51, `called-off-times.ts` 49-54. "Struck off" leads by an ordinary action to the end "Filed". "Filed" has no mark, so the record counts as opened again and 100.00 a day runs on to the agreed end. The same happens to older records if the `cancels` mark is later taken off, or if a second unmarked action into the stage is added: stages are read from today's release, so 90 days struck off become 9,000.00. Not blocking, because the platform's stated rule is that an unmarked end cannot be told from a finished one, and marking "File" as cancelling cures it. But nothing warns: `bill-stage-words.ts` 123 speaks only of bill buttons, not of charge plans. Cure: an end that only cancelled stages lead to stays cancelled, and the approver of such a change is told. This is the first one I would take.

F2. **A line moved to another record.** `called-off-times.ts` 241-262 reads only the present parent, for the line's whole life. `lines-moved.ts` 612-668 stops billed, booked and clocked lines, not an unbilled line that is priced by its own dates. A place moved from live Rack A to Rack B, which was struck off on days 5 to 15 and opened again, loses 10 days = 1,000.00. Moved the other way, a cancelled stretch is charged. Cure: ask each parent only for the time the line was in it, or stop such a move.

F3. **A record in a cancelled stage with no stored change of it.** `calledOffTimes` starts the cancel at the moment of each review, so it charges on. I found no way to create or import one in such a stage, but did not read import. Cure: refuse, or use the creation moment.

F4. **Upgrade.** A record cancelled before this change keeps its revision, so a draft made after its cancel is not stale. I did not verify what Issue does with it. Pre-tenant, so filed.

F5. Whoever may read a line reads when its parent was cancelled, without a right on the parent being asked. Only the moment, never by whom.

F6. More than 256 cancellings of one record make its evidence refuse. A parent's parent is not asked. Metered use while cancelled still counts in the reading difference.

F7. Tests missing: a preview and a press at different moments (the test clock is frozen); one line of a rack cancelled alone, which the file's header promises; a break together with a booking's use; a second company.

F8. The lane record still says BUILDING and holds `GATES_HERE`.

## Read and found right

- 09:00 and 23:30 of the company's day (12 and 13 days, 1,200.00 and 1,300.00), by month and by 28 days: the tests' figures agree with the rule as I read it.
- Cancelled before the start: nothing, also no fee and no least amount.
- Cancelled twice, opened again (arrears): the time between is cut out, also across a whole period.
- A bill already issued stays; no credit and no new period. A draft from before the cancel becomes stale by the record's revision and is worked out anew. A yes given on the older figures is refused.
- Two presses: the coverage rows are locked before the read, the record and its parent are held.
- Tenant and environment are bound in every new query.
- Rule Zero: no record type, page or stage name in runtime code; the stage is found by its marks; the sentence is one general sentence.
- No existing test seen weakened. In `cancel-effects.test.ts` the words "billing cycles" left the "not yet" list because it is now done, with a new assertion in their place. Two re-pointed controls keep their meaning.

## New grants and migrations

None: nothing under `db/`, no permission, role or grant. `called-off-times.ts` is one more reader of the change documents, added to the list in `g16-linked-reads-s2.test.ts` with an assertion that it answers only with a moment and whether the stage was a cancelled one.

## Not read, or only skimmed

- Skimmed: `ci.yml`, `package.json`, `run-matrix.sh`; the third re-pointed control (`pr1-costless-period-hides-the-next`).
- Not read: `cover.ts` and `calendar.ts` (day counting), `service-use.ts`, `meter-readings.ts`, `reached-periods.ts`, Issue (`open-item-capability-executor.ts`), how the daily run picks its records, import.
- The gates' results: they were still running.
