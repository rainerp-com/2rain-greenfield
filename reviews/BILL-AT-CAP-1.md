Verdict: REVISE
796f490a4f968aa74a637e003e2b0ab3e65eb9d0

Round 2. Only the packet's own commits after cac39212a, merges left out. The new periods are right: round 1's two findings are
closed at the cause. Two findings block, and a third, rarer one belongs to the same few lines. All three are in `arrears.ts`
and need a correction, a pause or an early return; an ordinary hire is billed right.

## How it was checked
My own price search and my own period model against the program's functions, pressed at random moments (about 63,000 presses,
7,000 hires, 11 seeds; nine price sets; late, early and corrected hand-over; late and open pauses; returns; extensions;
quantity 1 and 2; voids; both clock changes).
- Without corrections: 24,854 presses, every amount and every moment equal to my model.
- With corrections, pauses and voids: no NEW bill ever takes the bills above what is owed at that moment. What is wrong is
  silence about bills already made (B1), a crash (B2), and an owed period not offered (B3).

## Blocking

**B1. A customer can be billed too much for weeks or months, the program knows it, and nobody is told.**
`packages/domain/src/billing/arrears.ts:373-383` (the `takesBack` loop; line 383 returns "not due" without a word). Prices
25/100/400/1,000, bills issued.
- Example 1 (business allows 31 days back). Billed 1,000 on 19 May, 16 June and 14 July. On day 76 a standstill since day 45
  is recorded, and it goes on. The time costs 2,000, billed is 3,000. Days 76 to 111 the page says "needs a credit". From
  day 112 it says only "Nothing more is due now." for as long as the standstill lasts. Nothing changed but the date.
- Example 2 (the default, 2 days back). Second bill on day 43.3, total 2,000. A standstill from day 42.5 is recorded on day
  44.5: the time costs 1,900. For as long as it lasts the page says not due yet, "can be billed from" a date that moves on
  every day. It never says that 100.00 too much is billed.
- Example 3 (a rule with no early-return choice, agreed for 90 days, returned on day 42, recorded day 44.5): told at first,
  silent from day 84 to 90. Agreed for 120 days with a pause at the return: silent from day 60 to 120, 900.00 too much.
- "Ready to bill" does not show such a record at all. The largest case found: 5,388.00; the longest: 70 days.
- Why it blocks: ADR-0083 (line 134) wants the reduction kept "as a visible unresolved correction", `chargeSetOf` says it
  "stays visible", and rules without the setting do say it. The record's own sentence, "only the end of the hire asks for a
  credit", is not what happens either (example 1, day 76), and "Limits" names only the ended hire.
- Fix: do not stop the billing again. Return the amount with the answer and say it in one sentence that stays the same every
  day, on the record page and in "Ready to bill" (own group): "Billed 3,000.00; the time until now costs 2,000.00. Nothing
  more is billed until it costs more, or give a credit of 1,000.00." Drop "can be billed from" while this stands.
- Test: example 1 on days 76, 112 and 160 and example 2 on days 45 and 80 say the same words and amounts; a hire that catches
  up is billed only the difference. One control that removes the sentence.

**B2. An ordinary short hire that comes back early cannot be billed at all until its agreed end ("Invalid billing prefix").**
`arrears.ts:248-271` (`rate`), reached from `:242`; thrown at `packages/domain/src/billing/quote.ts:474`. New in 11b8abd88.
- Rule with "Charge until the agreed end" (offered on the form), agreed for 21 days, handed over 10 minutes late. 1,000.00 is
  billed on day 15.4 for a block that ends on day 28 plus 10 minutes. The unit comes back on day 18.4. From then until the
  agreed end every review throws, because the next block begins after the hire's last moment.
- The page says the charge could not be worked out. Generate fails as a system error and drafts nothing, so any OTHER price
  rule of that record (delivery, a deposit) cannot be billed either. On time, or with "Charge only until it is returned": fine.
- Fix: first line of `rate`: `if (periods[0]!.start >= end) return null;`. Tried in my copy: gone, nothing else moved.
- Test: that hire on day 18.5 is "nothing due"; a second rule on the record is still billed. Same with no early-return choice.

**B3 (rare, silent, same function). A period that has ended is owed but not offered, and its draft goes away.**
`arrears.ts:355-373`: a press that finds nothing new still stores a checkpoint, and it stays when the draft before it goes.
- Handed over one day late; first press on day 29.5 drafts 1,000.00 and an empty charge set behind it. On day 30 the hand-over
  is corrected to 20 hours late. The draft is withdrawn, nothing takes its place, and the page says "2 June to 30 June: not due
  yet". The 1,000.00 waits until day 43 or 44, then comes as one line of 2,000.00 named 2 June to 30 June. Voiding the first
  invoice and "Bill this again" would show the same nothing.
- Needs 31 days back for a hand-over; with the default 2 days, a pause at days 27 to 27.5 taken off on day 28.4 is enough. 2
  to 4 in each run of about 8,000 presses. It breaks the owner's 28 days and the record's claim 2 ("none certain waits past the next press").
- Fix: when `early` is set and there is no cycle, review the last closed period of `early.periodsOf(...)` first and put
  `evidence.periodStart` there. Tried with B2's line: seeds 12, 13, 23, 24 again, 32,683 presses, none under, no errors.
- Test: this hire, and the void before the correction.

## Round 1
- Its B1 (hand-over 13 days or more late): closed. 19 days late: 600.00 on day 8.2, 400.00 on day 15.2, then day 43.2.
- Its B2 ("due" counted unknown records): closed; only `due` is counted, the others are said apart; control bc14.
- The missing tests are there: hold, touched draft and amount under the lock, a half-way failure, another company, a closed month.

## Not blocking
- "Work out the rest": the 2 seconds start before the database reads, and a page of two or more can admit no row, so pressing
  again may never get further on a slow day. Always admit the first row.
- A standing draft that is no longer owed is not on the list (its amount is 0.00 now). It can still be issued, too high.
- "Needs a credit" while the hire goes on: a credit frees no charge, so the credited part is never billed later. Say so there.
- `CHARGE_STOPS`: on the list and the charge so far the stop's own sentence is lost. `bindingRefusal` turns it into "they could
  not be worked out from this record" (`billing-generate.ts:185`); Generate and the press keep it. Use the stop's message.
- 28 days at 5,000: billed day 25, not 28; and early income counts on the day it is made. Both are listed for the owner. Right.
- Rules without the setting: the new code runs only when `early` is set; byte, reader and identity tests are unchanged; an old
  program refuses the setting. An old rule keeps "needs a credit" even once the time costs more again: older, not this packet.

## Controls
All 14 name text that occurs once, and each removes the protection it names; bc5 and bc10 still do after they were re-pointed.
The other 141 older controls on files changed here also occur once each. None found that is not genuine. Missing: B1, B2, B3.
The five PostgreSQL ones and the three moved older ones are "running" in the record: wait for their counts.

## Join notes for BATCH-258 (BATCH-257 e6a60db35, tried with git merge-tree only)
1. Text conflicts in 15 files. By meaning: `arrears.ts`, `quote.ts`, `billing-generate.ts` (4 places), `charge-so-far.ts` (5),
   `billing.ts`, `render.ts`, `surface-runtime.ts`, `component-registry.ts`; the rest is lists (regen-shared).
2. Migration 0237 is taken; 0247 is the last there: take 0248 or later. DAILY-STEP holds 0246 and BILL-TAKEN-1 0243, both must
   move as well. Snapshot again.
3. Reader 148 is `DOCGEN_PRICED_SURFACE_READER` there, 147 `LAYOUT_FILL`, 145 and 146 are taken too. The top is 156 there and in
   BILL-TAKEN-1. RATE-START-1's 147, this 148, EARLY-OUT-1's 154, BOOKED-STAGES-1's 153 and BILL-TAKEN-1's each need their own
   number above 156, this one above RATE-START-1's. Test that no two readers share a number. Shards there go up to 257.
4. GENERATE-POOL-1: every read under the coverage lock must be in `readsOnHeldConnection(ctx.pool, r.context, client, ...)`. The
   press's `untilNothingIsDue` here still uses `withinHeldStaffSession` and would take a second connection: change it, and run
   GENERATE-POOL-1's pool test with presses from the list. `refuseStoppedCharge` must read there as well.
5. BILLING-FOLLOWUPS-1 (in 257): `refuseChargedBefore` is given only the first period of each rule; for a list press it must
   see ALL periods in `drafting`. `owedThrough` spreads this evidence: take `owed: 'priceReached'` out of it, or a
   PriceNotReached reads as "days not known" and the line covers the whole hire. Its reason for the days must see the FINAL
   evidence (after the loop at :373). Test: billed early on day 15, the rule replaced on day 20: refused by name, not twice.
6. RATE-START-1 48c013864: `otherFormLines`, `usablePins` and `formUnknown` merge as text. Its refusal must come before this
   packet's review in `reviewChargeBinding`, and in the list as well. Conflicts only in lists.
7. BOOKED-STAGES-1: its `refuseChargeStage` takes the transaction's client and one more argument, the action's precondition, and
   sits in `execute` only. Make it one entry of `CHARGE_STOPS`, reading through `onClient`, and keep the check under the lock.
   Fix the lost sentence first (above). Test: a quote is under "Not charged now" with its own words.
8. EARLY-OUT-1: `startService` must run before `reachedPeriod`. Its `movedPeriodStart` and `movedTermPins` (`moved-start.ts`) use
   the agreed 28-day grid; under this setting the periods come from `reachedPeriods`, and a corrected hand-over with a pause would
   land on the wrong one. Give it the same periods, then run its corrected-hand-over test with this setting on.
9. BILL-TAKEN-1: keep both sides in `charge-so-far.ts` and the open-item executor. A draft can then hold goods and time: the
   amount on the list is the time's only, so name the draft's total beside it, and check that "touched" ignores its lines.
10. MARK-SENT-1: an invoice made here is a plain issued document, and its table keeps sends apart from the document; it refuses a
    draft and a void. Nothing to change. Add one walk: list, issue, mark as sent, then the list still shows nothing due.
11. CREDIT-PART-1: with B1's words, a credit already given must be taken off "too much billed", or it is asked for twice.
12. DAILY-STEP, to do this by itself later (owner's yes first): X is `billingPageFacts` with the charge so far, 25 at a time,
    without the 2 seconds; Y is Generate through `pressedOnList` with the amount just read, never "again". Hold, touched, stopped
    and B1's records end as "needs a person", with the reason. It also needs the company named in Generate's audit row, a
    standing authority instead of a person, and issuing and sending as steps of their own. A daily run is enough: up to one day late.

## Not verified
- No database, no browser, no suite was run. The list, press, void and lock tests were read, not run. Of the packet's tests I
  ran only `bill-at-cap-late` (3 of 3); `ready-to-bill` (unit) could not load here (a font package is missing in my copy).
- Item 4's second connection and items 5 and 8 come from reading. Full CI and the fresh-tenant replay have not run.
