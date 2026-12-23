Verdict: REVISE
cac39212af73ecbbcecd051fc08b781924e4bcd3

First round. Only the packet's own commits (base 844167145). The amounts are right: no hire was billed twice, too much, or too
little in about 27,000 random hires against my own price search. Two findings block. Both are small, and B1 may be settled by
an owner's answer plus true words.

## Blocking

**B1. A hire handed over 13 days or more after its agreed start is not billed when its 28-day price is reached.**
`packages/domain/src/billing/arrears.ts:184` (`runningPeriod`) and `:214` (`reachedPeriod`).
- The price is counted from the hand-over, the 28-day bills from the AGREED start. `reachedPeriod` asks only whether the price
  of the running invoice period is final, never whether the hire's own first 28 days have reached the 28-day price.
- Run with the program's own functions, prices 25/100/400/1,000, unit still out, pressed every hour. Days from the hand-over:

  | Late by | First bill | Next bill |
  |---|---|---|
  | 0 to 12 days | day 15.2: 1,000 | day 43.2: 1,000 |
  | 13 days | day 14.2: 900 | day 42.2: 1,000 |
  | 14 or 17 days | day 10.2: 800 | day 38.2: 1,000 |
  | 19 days | day 8.2: 600 | day 36.2: 1,000 |
  | 22 days | day 3.2: 400 | day 31.2: 1,000 |

- Scenario: agreed 4 May, handed over 23 May (19 days late, the example RATE-START-1 is built on). 600.00 is billed on 31 May.
  On 7 June the 28-day price is reached and the customer owes 1,000.00 for certain, but the other 400.00 is not offered until
  28 June (or the return). The owner's rule is "as soon as we know the cheapest rental is 28 days ... generate and send".
- "At least every 28 days" holds and the sum is right in the end. The bill is late, and nothing says so: the record lists no
  such limit, and the form, preview and drafter promise "as soon as the 28-day price is reached"
  (`booked-record-draft.ts:106`, `component-registry.ts:2434`, `ai-draft-kinds.ts:337`).
- Fix, one of two: (a) under this setting also owe the running total when the price of the first (then each next) 28 days
  counted from the hand-over is reached; or (b) keep the periods on the agreed start, put this table's 19-day case under "For
  the owner", and say in the form, preview and waiting sentence that the 28 days count from the agreed start.
- Test: hand-over 19 days late, still out, asked at day 15 and 4 hours. (a) expects 400.00 more; (b) expects nothing and the
  sentence that says why. The packet's late hand-over tests check the invoice period's price only, so they cannot see this.

**B2. "Ready to bill" says something is due on records where that is not known.**
`apps/web/src/surface-runtime.ts:3997` and `:4023`, in `renderReadyPage`.
- The count adds `left.length`, and `left` also holds every refused row: a price not published, or "take too long to work out
  together". The next sentence repeats it: a record under "Not billed from here" "is one of them".
- Scenario: 25 records, 3 due, 4 not reached within the 2 seconds. The page says "Something is due now on 7 of them", while
  those 4 show "No figure" and may owe nothing.
- Fix: count only rows whose charge is due; say apart "N could not be worked out here: open them".
- Test: one due row and one refused row; expect "on 1 of them" and the other sentence.

## Non-blocking
1. The 2-second bound (`charge-so-far.ts:78, 207, 420`) covers every page of several records, old rules too, and its clock
   includes the database reads. The order never changes, so on a slow page the same last rows may never get a figure on the
   list. They are named and can be opened, so nothing is hidden. Starting with the rows left over last time would end it.
2. The list leaves out archived records (`includeArchived: false`) and does not say so.
3. A draft that went stale (after the return, for example) is offered again as "Due now" for its full amount. The press
   refreshes it and nothing doubles, but the page does not say a draft exists.
4. "Bill this again" leaves no mark in the receipt or audit row that a hold was lifted on purpose.
5. An ordinary Generate on the record also ends the hold, even if it bills only one of two voided periods again.
6. The form accepts this schedule for several prices without a 4-week price; "the 28-day price is reached" is then untrue.
7. A rule on agreed time without recorded use bills a short hire before its agreed end once its price is reached. The amount
   is right; say it in the preview.
8. "Due since" is shown in UTC, the reason beside it in the business's zone. They can name two different days.
9. The income date is honest and issue is allowed on the day of the review, as listed for the owner. Closed month: I found no
   test that issues an early draft after its month was closed; add one or name the test that covers it.

## Tests and controls
- All nine controls name text that occurs exactly once in its file, and no older control of a touched file went stale.
- Missing control: the checks under the lock in Generate (`billing-generate.ts:1198` hold, `:1199` touched, `:1225` amount
  changed). bc7 breaks only the page's own check, bc8 and bc9 the shared reader, so by my reading (not run) those three lines could go and all stays green.
- I found no test for: another company's record in a press; one record failing in the middle through a real error; a later
  period added to an existing untouched draft.
- The packet's sum test compares the engine with itself. My independent model agrees with it, see below.
- The `todo` test is honest. Alone, this tip bills a corrected hand-over again at the dearer price. With RATE-START-1 at
  7854c738e ("review round 1 done") merged in my own folder it passes, and so do the other 11. **Before going live:** that
  merge, the mark removed, the test green in CI. A pick-up before the agreed start stays unbilled until EARLY-OUT-1.

## What I ran (pure functions, my own price search)
- This tip: 6,405 hires, 28,007 presses, 2,906 early bills, 0 differences. At each press: never before the period's price is
  reached, never missed after it (by the packet's own period, see B1); at the end the sum is the price of the whole hire. Ten
  price sets, late hand-over to 40 days, both clock changes, pauses, unit swaps, quantity 1 and 3, prices published in between.
- With RATE-START-1 merged: 4,963 more hires, 0 differences. 4,682 hires with corrected hand-over, pause or return and doubled
  prices published in between (and 2,237 on this tip without new prices): the right sum, or the spoken "needs a credit" refusal.
- With random voids, extensions, early-return rules, and 7-day, 28-day, monthly and calendar-month bills: 9,600 hires, all equal (17 more refused: collected after their agreed end, so no use to bill).
- By reading: once reached, the price cannot fall through a later pause, return, swap or extension, because every block of the
  cheapest cover has begun. Only a correction of past time lowers it, and that is refused in words.
- One search with its reasons for a hire of 730 days: 0.1 to 0.5 s, also where an hour costs about 1/21 of a day.
- 0237 only reads, checks tenant, environment and company grant, takes at most 50 records and is closed to PUBLIC. No finding.
  Rules without the setting keep their bytes and their reader (unit test run).

## Join notes for BATCH-257
- **Numbers.** Migration 0237 is taken (256 goes to 0242; SCHED-3A and BILL-TAKEN-1 bring their own 0237). Readers clash
  SILENTLY: 148 here is `DOCGEN_PRICED` there, 147 is `LAYOUT_FILL`, 149 to 152 are taken, BOOKED-STAGES-1 takes 153. Go above
  and correct the test text that names 147 and 148. Shards: BOOKED-STAGES-1 uses 252 to 257; 222 to 224 here must move.
- **RATE-START-1 (7854c738e).** Conflicts only in ci.yml, package.json, run-matrix.sh, rate-hires.ts, reachability-producers.ts.
- **BILLING-FOLLOWUPS-1 (255).** `options.owed = owedThrough(plan, evidence)` is set after the point where the reached path
  returns: set it there too, and drop `owed: 'priceReached'` from the evidence given to it, or every earlier moment is refused
  and the line counts as covering every day. `refuseChargedBefore` must run for each period of `untilNothingIsDue`, on the list
  too. Test: billed early to day 28, back on day 20, beside a retired rule's charge.
- **BOOKED-STAGES-1.** Its stage refusal stands in Generate, so a press is refused, but the list and its amounts do not know it:
  a cancelled or quoted record with used time would stand under "Due now", ticked, for ever. The list must use
  `chargeStageRefusal` and show such rows apart. The record's sentence that its charges "are not time prices" does not cover
  this. Test: a record in a refused stage is not under "Due now".
- **GENERATE-POOL-1.** It replaces `withinHeldStaffSession` with `readsOnHeldConnection`; the list press's own
  `untilNothingIsDue` call must use it too, or each further period asks for a second connection.
- **256.** `quoteBillingCycle` gains `explained`; keep it beside `spare`. `untilNothingIsDue` moved here from charge-so-far.ts to
  billing-generate.ts: delete the old copy. `against` is restated by both sides (`presses`, `owed`, `together`).
- **SCHED-3A.** Generate names no company in its audit row, so a run without a person is refused until BILL-RUN-A adds it.
- **CREDIT-PART-1:** a credit holds nothing; right as built. **HOURS-TO-BILL-1:** shared lists only. **BILL-TAKEN-1:** also
  charge-so-far.ts and the open-item executor; keep both sides.

## Not verified
Nothing was run on PostgreSQL or in a browser. The controls were read, not run. Locks, two people at once, page speed with 25
real records and the full CI were judged by reading only. The joins with 255 and 256 were looked at as conflicts, not built.
