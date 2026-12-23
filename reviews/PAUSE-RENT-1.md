Verdict: REVISE
eae16716d0e2c8d1ec59e713b2e87a44937eeedd

**Design verdict: GO WITH CHANGES.** Build on. (Line 1 can only say ACCEPT or REVISE; no code was reviewed for landing.)

Design read, by reading only, against origin/packet/BATCH-263 (088454c48). I also looked at the code pushed since (881f0cdd9).
**The cause is right.** A rule billed by actual use gets the booking's pauses (`service-use.ts` `serviceUseCoverage`); only agreed-date rules get `pauses: []`. Using the engine's own `pause`/`resume` and adding no price code is the right choice.

## Changes, silent wrong money first
1. **The same money goes back twice while the hire goes on.** Week 1 issued at 210.00; on day 8 two days down are entered. `reviewPeriodStart` rates week 1 again: 150 - 210 = -60, and Generate refuses with "it has already issued more than the record now owes; that needs a credit". A person credits 60.00. On day 14 Generate drafts 360 - 210 = 150.00, because credits are not in the allocations. Received 210 - 60 + 150 = 300.00; owed 360.00. While the time goes on, say what `overBilledWords` says for the reached rule (the next bill takes it off, do not credit) and do not refuse. Use that mechanism (`overBilledOf`, `goesOn`), only where a pause stands. Test: the press on day 8, then on day 14.
2. **Taken back after a credit: never billed.** Hire over, 210.00 issued, a pause entered, 60.00 credited by hand, then the pause is taken off. Owed 210, allocated 210: nothing is due, nothing is said, 60.00 is lost. At the undo and in the review, name the credits standing on those lines (`creditedOnLines` exists) and say to bill that part by hand.
3. **Slice 2, a rule that charges to the agreed end (your question): refuse the stop, a warning is not enough.** Agreed 20 days at 30.00, stop on day 10, back on day 13: 10 days while it is out, then the committed time 13 to 20 is added: 17 days, 510.00. That is neither the stop (300.00) nor the rule (600.00). The same with a minimum term that ends later. Refuse in the place that refuses agreed-date rules (`pausesUnseenBy`).
4. **Hours by meter readings are left out without a word.** "Not changed by this packet" is not harmless: a pause splits the use, and `periodUsage` then answers "pending" (BILLING-G8's own test: "an edge pause"). Generate never reads `quote.pendingReadings`. 7 days, 100 h to 180 h, 8 h a day allowed, 10.00 an hour, 2 days down: right is 80 - 40 = 40 h, 400.00; the bill has no hours line at all. Refuse the choice beside a rule with `meterReadings`, in words, or require a reading at the start and the end of the pause. Use given as entries is right already.
5. **An exchange must not leave the pause open unseen.** Broken on day 3, exchanged on day 4, back on day 20: Return closes the pause, and 16 days (480.00) are never charged. The exchange is the usual answer to a breakdown. Its review must say "still marked down" and offer "works again from this moment" in the same press; Return's review must say how many days are not charged before the yes.
6. **Slice 2, a planned stop does not fit the engine as described.**
   a. `booking_effective_instant` refuses any later moment.
   b. Planned for Friday, back on Thursday: `booking_close_evidence` raises `inconsistentTimeline`, so **the Return itself is refused**. Return must void a stop that has not begun.
   c. One open pause at a time and no overlap: with a stop planned, a breakdown before it cannot be recorded; and a unit that is down cannot be stopped. Define both: a stop ends an open "down"; a "down" before a planned stop ends at the stop at the latest.
   d. "Until its time is on a bill" needs a check under the coverage lock, not only on the page.
7. **Time billed in advance belongs in the design.** The engine puts the opened period over any pause (`quote.ts`, `inAdvance`), so the page would say "not charged" for charged time. The code refuses it already (`billing-pauses.ts`): write it down, add a control, and keep it for the stop: stopped on day 26, back on day 30 would open a second 28 days.

## Amounts worked out by hand (all agree with the engine as read)
| Case | Worked out | Amount |
|---|---|---|
| 30.00 a day, 10 days, down 2 days and once 12 h | 7 days 12 h, 8 started days | 240.00 |
| 100/400/1000, 16 days, down 2 | 14 days, 2 weeks | 800.00 (without: 1,000.00) |
| 100/400/1000, every 28 days, 30 days, down 3 | 25 charged days, then 27 | 1,000.00, then 0.00 (without: 200.00) |
| **Both:** 12 %, early 28 days, down days 5 to 7, day 18 | 15 charged days cost 900 | nothing yet |
| the same when day 19 begins | the 16th charged day | 1,000.00 + 120.00, once |
| **Both, late:** billed 1,120.00 on day 18; days 5 to 10 down entered on day 20, back that day | 14 days: 800 + 96 | 200.00 + 24.00 too much: a credit |
| the same, but it goes on to day 22 | 16 days: 1,000 + 120 | nothing more, nothing back |
In the last case the periods end on days 28 and 34 and the third begins on day 35: no period twice, none left out. The table in the design is right too, the overlap row included.

## Asked and in order
- **Issued invoices** never change. A pause moves the use cursor: an unissued draft goes stale and its Issue is refused. Two people at once queue on the diary; Generate compares the cursor.
- **Rounding:** started days of charged time, unchanged. "6 hours not charged. The price of the time stays the same" is the right sentence.
- **Right:** I read it as you do: no new one. The undo's right exists and its approver was told a task would use it. Say in this approval that it now changes amounts.
- **Byte for byte:** `recordedAt` and `reason` stay out of `serviceUseCoverage`, so quotes and digests do not move. Prove it with one stored quote digest beside the release digests.
- No account, tax or shared setting.

## Small
- The migration is 0272 in the code, 0278 in the brief. The undo is limited by the START of the pause (`maxCorrectionAgeDays`): a long one can no longer be taken off; say so on the page.

## Join
FEE-28-1 first, then this, then CREDIT-AHEAD-1. Both edit `chargeReasons` in `billing-generate.ts` (a trial merge conflicts only there): keep FEE's branch for percentage lines and this packet's lead for time lines. Neither edits `quote.ts`. Add the two "both" rows as a test at the join.
