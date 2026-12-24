Verdict: REVISE
64ac96ee4645301857f6e42626b487ca4ed44f8b

Code review, round 1, by reading only. Base: f9c42edcf (FEE-28-1, reviewed on its own) on origin/packet/BATCH-263 (088454c48). The design read is now reviews/PAUSE-RENT-1.design.md.
The core is right: amounts come from the engine's own pauses, a paused day is given back once, issued invoices stay as they are. Two things must change; both sit where this packet meets the ways of billing the brief names.

## Blocking
**B1. After an early 28-day bill, a stopped charge cannot start again when the customer goes on using the unit.** `db/migrations/0272_booking_down_time.sql`, `booking_time_invoiced` and its use in `resume` of `booking_fulfil`.
- The check refuses when an issued line has `period_end > effective`. An early bill is issued when the price is reached, but its line runs to the end of the 28 days, so its end lies in the future. It settled nothing about a stop that came later.
- Example, 100/400/1,000, billed early. Billed and issued on day 17: 1,000.00, days 0 to 28. Charge stopped on day 18. On day 20 the customer keeps the unit; it comes back on day 40.
- "Charge again" on day 20 is refused. The sentence says "Choose the day that invoice ends, or later", which is day 28, but a later moment is refused as well (`booking_effective_instant`). So nothing can be recorded until day 28.
- Owed: 38 charged days, 1,000 + 700 = 1,700.00. Entered on day 28: 30 charged days, 1,200.00; 500.00 is left to "bill by hand", for days the customer's invoice already names. Forgotten: 18 days, 1,000.00. A 12 % fee is short in the same way.
- This is against the ruling "if the customer goes on using it, the rent starts again". No test has a stop beside the early rule (`charge-stop.test.ts` is weekly only).
- Fix: refuse only for time that had really passed when the invoice was issued, for example `least(l.period_end, d.issued_at) > at_time`. The weekly case (week 1 issued on day 7, again from day 5) stays refused. The next bill is a running total, so it comes out right by itself.
- Test: the example above with 12 %: accepted on day 20, in all 1,700.00 + 204.00.

**B2. Down time entered after a bill with metered hours is refused with the wrong reason, and the record cannot be billed.** `billing-generate.ts:990` (`refuseUnreadPauses`) against `quote.ts` (meter: `read === null` then `continue`; end of `calculate`: `if (allocations.size) throw issuedChargesUnmatched`).
- Example: week 1 issued with 210.00 time and 400.00 hours (readings on days 0 and 7). On day 8, down from day 2 to 4 is entered without readings.
- The hours of week 1 are now pending, so no line takes up their issued 400.00, and the calculation throws before `refuseUnreadPauses` is reached.
- The person reads "Charges already issued for this record were worked out from its start on 4 May ... Change its start back to 4 May". That is untrue and no way out; nothing on this record can be billed until somebody guesses that readings are missing.
- Ruling on change 4: the pause "asks for a reading at its start and at its end". For a late entry, the main case of this packet, it does not.
- Fix: ask for the readings before the unmatched charge is thrown (in the review, or by catching that refusal where a pause has no reading at an edge).
- Test, through Generate and not only the function: the example above names 6 May and 8 May; with both readings entered it bills on. Today the only test calls `refuseUnreadPauses` with a hand-made list.

## The special points
| Point | Result |
|---|---|
| A paused day given back once | Yes. Week 1 at 210.00, 2 days late: goes on 360 - 210 = 150.00; over 150 - 210 = credit 60.00. A credit given too early is named with its amount |
| Taken back later, billed again once | Yes. Without a credit the next bill has it; with one, "bill 60.00 by hand" |
| Stop beside "to the agreed end" or a minimum term | Refused in the form, the drafter and the compiler, whichever came first |
| Hours by meter readings | First bill: right. Late entry: B2 |
| A swap ends the pause for the new unit | Yes, "works again" is chosen beforehand, and the review says it. A stop is left as it is, and that is said |
| Return before a planned stop | The stop is taken off, 9 days = 270.00 |
| Early 28 days, 2 days down, 12 % | 15 charged days 900.00, waits; the 16th 1,000 + 120, once. Late: 14 days, 800 + 96. Right. With a stop: B1 |

## Also checked
- `booking_fulfil` against 0088, `booking_apply` and `booking_owner_live` against 0254, line by line: every earlier rule is kept, only marked lines differ. No grant, no new right; new functions are revoked from PUBLIC. The late entry asks for the existing correction right.
- A planned stop that has not begun, and a pause of no length, drop out of the calculation (`union`).
- `recordedAt` and `reason` stay out of the coverage, so stored quotes keep their digests; a test holds one.
- A role without the choice keeps its bytes; reader 195 is asked for only with the new key.
- No account, tax, shared setting or trade word.

## Small, not blocking
- `overBilledByPauseWords` says "the next bills are smaller by it: do not credit it" also when the amount is hours of a past period, which no later bill lowers. At the end the credit is named, so no money is lost.
- A stop planned for 09:00 and taken back from a page opened at 08:59: the review says "taken back", but by then it has begun, so it is ended instead and some minutes stay uncharged.
- After any pause was ever taken back or a stop moved, a credit given for something else also brings the "bill by hand" sentence. It says "if", so it is true.
- The record still holds the placeholder `GATES_HERE`, while its status says that the gates are green.

## Controls
All 15 name their kill, and each mutated text is there exactly once, as are the older controls that now point to 0272. The second kill of `pr1-late-entry-without-right` is only a consequence of the first. `pr1-go-on-inside-a-bill` must follow the new text of B1. Add one control for B1 (the early bill does not block) and one for B2.

## Join
After FEE-28-1, before CREDIT-AHEAD-1. Migration 0272 and the older controls that name it are renumbered; whichever other packet restates `booking_fulfil`, `booking_apply` or `booking_owner_live` must take these texts. Reader 195 and shards 304 and 305 are new; `ci.yml` and `package.json` are regenerated.

## Not verified
Nothing was run. Not read: `ci.yml`, the Customize screen, the clicked test, and the lock of Issue against a "charge again" at the same moment (the next bill would put that right).
