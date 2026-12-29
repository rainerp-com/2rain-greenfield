Verdict: ACCEPT
a264869eecc22fc0d7a36403d940de93fcaa9716

Read with git only, difference 1c16d367c6..a264869eec. Nothing was run by the reviewer: test results are the
lane's own. Paths without a folder are in `packages/postgres-provider/src/`.

## Blocking
None.

## Small (none stops it; 1 and 2 are worth doing before a company sees it)
1. **Fees, deposits and least amounts are in the total, and nothing says so.** `price-of-time.ts:603` says "Before tax" and
   what is NOT in it, but not that everything the price rules charge is. The lane's own test has it: units 270.00 and 450.00
   and a deposit of 500.00 give "Price of the time 1,220.00". The bill asks the same 1,220.00, so the amount is right, but in a
   list a reader takes 1,220.00 for the time alone. Cure: one more sentence, "With all that its price rules charge, also fees,
   deposits and least amounts."
2. **The two seconds are not kept inside the first 50 parts.** `price-of-time.ts:741-753` looks at the clock only before each
   group of 50. `charge-so-far.ts:154-157` says that a long time priced by the hour can take most of a second for one record;
   25 such records would then run far past two seconds. No amount is wrong. Cure: ask the clock in `tellPart` too, for every
   record but the first. Must be done before visitors from outside can ask.
3. **A rule that no bill drafts counts in the total.** `familyOf` (`:152`) takes every rule with agreed dates. A type with a
   drafted rule of 270.00 and a second one that only quotes, 7.00, reads 277.00; the button bills 270.00. The record says this
   was chosen, and `priceForDates` does the same today. Cure: name such a rule as "not billed by the button".
4. **A hand-over that was billed and then taken back.** The planned price takes over the prices of issued lines (`pricesOfBilled`,
   `billing-quote.ts:860`). Example, by reading only: 1 to 4 June billed at 90.00 a day and issued; hand-over taken back; start
   moved to 3 June; price now 100.00. For three days this can say 270.00, where a new booking is billed 300.00, because
   Generate sets the lines of the earlier booking aside (`billing-generate.ts:1133`). Very rare. Cure: when `price.issued` is
   not empty, say that an earlier hand-over was billed, or give no total.
5. `PlannedDates.neverOut` is trusted as it comes. Its one caller is right (question 1), but nothing compares it with the record.
   Cure: refuse in `plannedPrice` when its owner is not `row` at `row.revision`, or when it holds use.
6. A later return is not mentioned: "costs more if it is out longer" would help. The label does say "agreed time".
7. One record that changed between the list and the price (`billing.sourceChanged` in `stageStop`) makes the whole column read
   "The price cannot be shown now". Safe, only blunt.
8. Not tested: more than 120 lines, more than 50 parts, the two seconds, and a price that changes in the middle.

## Worked examples (by hand, through the same calculation as the bill)
Rates A: hour 25, day 100, week 400, month 1,000. Rates B: day 100, week 400, 28 days 900. Rate C: 930 a calendar month.

| Case | Said before | The bills add up to | Same |
|---|---|---|---|
| One started day, A | 100.00 | 100.00 | yes |
| 9 days, A: a week and two days | 600.00 | 600.00 | yes |
| 27 days, A | 1,000.00 | 1,000.00, also when billed every 7 days | yes |
| 29 days, B, billed when the 28-day price is reached | 1,000.00 | 900.00, then 100.00 | yes |
| 11 June, 51 days, C, over a month's end | 1,550.00 | 620.00 and 930.00 | yes |
| 5 March, 240 hours, C, clocks go forward: 11 started days | 330.00 | 330.00 | yes |
| 30 October, 96 hours, A, clocks go back | 400.00 | 400.00 | yes |
| 3 units on one line, 9 days, B, by the agreed dates, no meter | 1,800.00 | 1,800.00 | yes |
| The same line with a meter | no amount, the meter is named | time and hours | said |
| 3 booked, billed by hand-over | no amount, "3 are booked on it" | by what really goes out | said |
| 9 days agreed, back after 12, A | 600.00 until it goes out, then none | 800.00 (two weeks) | refused once out; see Small 6 |

## What I looked for and found
1. **Shared billing code: no billed amount can move.**
   - `billing-quote.ts`: the changes stand in the branch for a planned price, which no bill's own lines go through. `asOf` is
     only given back. `'asAgreed'` and `neverOut` have one giver, `price-of-time.ts:390-391`. The two other callers of
     `billingPlannedPrice` (`billing-generate.ts:1503`, `charge-so-far.ts:1366`) build what they hand over field by field, so
     neither can carry a history by accident. True as claimed.
   - `recordsOfQuotes` is set around one read only. Generate asks its quote outside it and then calls the review directly.
   - `billing-corrected.ts`: `correctedUse` is the same read, cut in two; the same cases still give null, in the same order.
   - `billing-generate.ts`: only a narrower type for the two stops. `charge-so-far.ts`: `maySee` moved out unchanged; the
     fields no longer handed to the stops are read by neither.
   - So the periodic run, first and last bill, corrected bill, meter, minimum, 28-day price, calendar month, part days,
     several units, returns and credits run the code they ran before.
   - The history handed over is the same record's, read in the same snapshot moments before, and use in it is refused first.
2. **The total.** An unknown part, a part not readable, two currencies in a part or between parts, and no rate each leave no
   total. Null is never 0. Lines without a price are named, or told of in general. Tax is said; fees and deposits are not (1).
3. **Rights.** The reads of every rule of the record and of its lines are asked before anything is read; one missing gives
   "withheld", with no rule, list or line named. Each line is then read as this person, in this company. A record of another
   company and one that does not exist take the same path and get the same words. A name field that finds records cannot be
   hidden by a role, so a line's name gives nothing away. No new right, grant or query, so nobody reads a price they could not
   ask for before. **For later visitors:** the reasons name lists that fit equally well, stages, and how many are booked. The
   design says outsiders get "ask us" for all of them; that has to be built with the outside door, it is not here.
4. **One moment.** The whole read is one repeatable-read snapshot, also for the second group of 50. A price published in the
   middle is seen by no line. The time printed is the latest of the reads in it.
5. **Same as the bill.** One path: `reviewArrearsCharges` with `whole`, then `quoteBillingCycle`. See the examples and Small 3, 4.
6. **Input.** Dates come from saved records only. An end before the start, more than 3,660 days, and a search that grows too
   large give a reason and no amount. More than 120 lines are refused in words; a list asks for 25 records at a time.
7. **Rule zero.** Kept. Types are found from the design (rules and line relations); no type, trade, page or company is named.
   It is an engine that a list column or a page part shows, and appears only where a company puts it.
8. **Tests.** Asked, then really billed and issued, to the cent: eight fixed cases, six of any dates, one order. The five controls
   each cut a protection that matters. The helpers gained choices whose default is the old behaviour (`currency` CAD,
   `installed` off, `more` empty). The `RUNNING-CHARGE-2` control quotes the same line at its new indent and still removes the
   same check. Nothing is weakened.

## For the join
- **Main itself (5d5a975ddf) meets the money files, more than the four branches do.** It changed `billing-quote.ts`,
  `billing-generate.ts`, `charge-so-far.ts`, `engine-source-list.ts` and `engine-source-reads.ts` since this branch began.
  `billing-quote.ts` is a real conflict.
  - Main has `askingTheRecordOnly`, the same thing as `recordsOfQuotes` here. Keep ONE (main's) and let `price-of-time.ts` use it.
  - Main now leaves out the time after a record was cancelled (`called-off.ts`). A cancelled line that never went out will
    then come to 0.00 without a word, inside a total. The amount is right; add "It was cancelled" and a test with one cancelled
    line of two. Keep both `calledOff` in the evidence and `asOf` in the answer.
  - Main's `start: planned?.start ?? booked.start` stays, beside `booked` as it is worked out here.
  - `storageOf` moved to `release-payload.ts` and is passed on by `charge-so-far.ts`, so the import still holds.
  - After it run: the four new files, `charge-so-far*`, the cancelled-charges tests, `billing-possession`, `several-units-bills`.
- **All four branches** also change `ci.yml`, `package.json`, both composition roots and `surface-runtime.ts`. Keep every gateway
  line. Test shards 850 and 851 are taken by TAX-IN-COST-1, 850 to 852 by BATCH-286: give 850 to 853 here new numbers.
- **BUILT-IN-OUT-1:** none of the billing files; nothing more than the list above.
- **CASH-BASIS-1, TAX-IN-COST-1, BATCH-286:** also `ledger-styles.ts`, `page-part-answers.ts`, `canonical-model/src/index.ts`,
  `composed-application-runtime.ts`, `engine-source-list.ts`, `run-matrix.sh`. In `engine-source-list.ts` keep `shownFigureValues`
  in place of the old loop; in `page-part-answers.ts` keep `revision: record.revision`, or this figure reads "could not be read".
- **CASH-BASIS-1** also `engine-source-reads.ts`. **BATCH-286** also `engine-answers/composed.ts` (conflict) and `index.ts`: keep both.
- The record names two reds that are not of this part; both have to be settled before the full run.
