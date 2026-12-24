# PAUSE-RENT-1: rent stops while the unit is down
YOUR ID: PAUSE-RENT-1
Critical: money, bookings. THE GAP: the price engine already subtracts pauses (packages/domain/src/billing/quote.ts), and a booking can hold `pause` facts, but the figures that a record is billed from always get `pauses: []` (packages/postgres-provider/src/billing-quote.ts, two places). Read docs/design-notes/UNIT-DOWN.md first: use what stands there.
WANTED: a unit breaks on a hire at 9:00 on Tuesday and works again at 9:00 on Thursday. A person records that on the hire (start, end, reason; the end may come later). The rent for that time is not charged, in every way of billing: whole hire, day, week, month, every 28 days, early 28-day billing, billing to date. A pause that is still open counts to now. A pause entered or corrected after a bill was made changes no issued invoice: the next bill or a credit shows the difference and says why, by the way late corrections are already handled. Start, end and swap of the unit keep working with a pause; so do hours over the allowance (time paused is not used). The page, the review and the invoice line say "2 days not charged: unit down".
Prove the amounts against a small table worked out by hand (your own numbers), with pauses of part of a day, over a change of week and month, two pauses that overlap, and one that covers the whole hire (nothing to bill).

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/PAUSE-RENT-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(PAUSE-RENT-1): design, ready to read`; go on building, a reader answers on claude/review-PAUSE-RENT-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(PAUSE-RENT-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration 0278 only if needed; reader 195 only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(PAUSE-RENT-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

SECOND SLICE (added 21:00Z, same money, one design): the rent STOPS before the unit is back. The customer calls on day 10: "done with it, fetch it"; the truck comes on day 13. A person records "rent stops" (now, or planned for a date) on the hire; no rent from then on; the unit stays out, cannot be booked, and is still with the customer until Return; the return check opens at Return, not before. A planned stop may be moved or taken back until it is billed; if the customer goes on using it, the rent starts again. Finish pauses first and push them as their own slice.

## Rulings on the design read (21:20Z)
GO WITH CHANGES (line 1 of claude/review-PAUSE-RENT-1 says REVISE only because the script knows no other word). Build every numbered change, plus:
- Change 3: stopping rent beside "charged to the agreed end" is REFUSED in words. Change 4: a pause beside hours billed by meter readings asks for a reading at its start and at its end; without them it is refused, never dropped from the bill. Change 5: the exchange offers "works again" for the unit that leaves, and the new unit's rent runs.
- Changes 1 and 2: one place decides whether a paused day was already given back (by the next bill, by a credit); a day is given back once, and a pause taken back later is billed again once or the page says exactly which amount a person must bill.
- JOIN ORDER: FEE-28-1, then you, then CREDIT-AHEAD-1. Merge packet/FEE-28-1 when its code is final (one conflict: `chargeReasons` in billing-generate.ts). Migration: the next free number without a gap; the join renumbers.

## 21:55Z: FEE-28-1 is accepted
Merge packet/FEE-28-1 now. In `chargeReasons` keep both sides: percentage lines use its words without the pause text, time lines take the pause text (order of arguments: claude/review-FEE-28-1).

## RULING after code review round 1 (REVISE at 64ac96ee4), 24 December
Read the whole review: origin/claude/review-PAUSE-RENT-1.
B1. After an early 28-day bill a stopped charge can start again. "Already invoiced" means time that had really passed when the invoice was issued, not the future end of the period it covers. The example must pass at 100/400/1,000: billed on day 17, stopped on day 18, kept from day 20, back on day 40: 1,700.00 in all, nothing by hand. Also: charge again on day 18 itself, after day 28, after a void of the early bill, twice stopped and started; the issued invoice never changes; Issue and "charge again" pressed at the same moment. Tests with a stop beside the early rule and a control; `pr1-go-on-inside-a-bill` follows the new text.
B2. Down time entered late on hours billed by meter readings asks for the missing readings FIRST ("a reading is needed at ..."), never "change its start back". Tested through Generate, with a control.
Small points in the same round: "Do not credit, the next bills are smaller" is not said of metered hours of a past period; a planned stop that begins while the page is open is taken back whole or the page says which minutes stay uncharged; real results where the record says GATES_HERE.
Push fix(PAUSE-RENT-1): round 1, code final. CREDIT-AHEAD-1 stands on you and takes the repaired text.

## Round 2: ACCEPTED at cf70dc058 (01:28Z). Left, then you are done
1. The small fix the review writes out: after a pause that follows an early bill, the FIRST press of Generate on the record bills the second early bill (about day 46 of the example); it must never say "Nothing new to charge" while something is. One test. Push it as `fix(PAUSE-RENT-1): round 2, code final`.
2. The record: real green runs in place of GATES_HERE, every control red for its named reason. Push `docs(PAUSE-RENT-1): record BUILT`.
