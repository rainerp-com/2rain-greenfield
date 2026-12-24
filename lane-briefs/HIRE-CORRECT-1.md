# HIRE-CORRECT-1: change the dates, and correct or take back a hand-over or a return
YOUR ID: HIRE-CORRECT-1
Critical: bookings, stock, money. TODAY: (a) the operation that moves the dates of a booking exists for every role, but no page offers it; (b) the booking engine can correct a recorded hand-over or return (`correctActuals`, migration 0062) but refuses it for a unit whose stock moves (packages/canonical-model/src/document-posting.ts) and no screen offers it.
WANTED: (a) "Change dates" on the record that carries the booking: longer or shorter, checked against the next booking of that unit (named), the price shown before the yes. (b) "Correct the time": the driver typed Tuesday 9:00, it was Monday 15:00: with a reason, the rent follows, the stock's own dates follow or it is refused in words when books of that period are closed. (c) "It never happened": a hand-over that did not take place is taken back, the unit is in its old place again, no rent, the hire can be handed over later; the same for a return pressed on the wrong unit. (d) What is already on an ISSUED invoice is never changed: the difference is shown and offered as a draft credit or on the next bill, by the way late corrections are handled today.
Same press twice, two people at once, a swapped unit, a return check that was opened by the return that is now taken back, another hire that already took the unit (refuse, name it). Offer (a) first as a finished slice.

FIRST: read FIX-252.md in this folder (working rules, PostgreSQL here, owner's decisions) and the top of docs/execution/current-plan.md. Branch packet/HIRE-CORRECT-1 from the newest origin/packet/BATCH-263. Model claude-opus-5-6. Search the code, the records and unmerged branches for a block that already does it before you build one.
GENERAL: a shared part that at least two trades use (name them in the record); no industry word in code; no shared setting: an app that has not added it stays byte for byte the same, prove it (release digests before and after). Released from the hold by the owner on 2026-12-23, for exactly this gap and no wider.
WAY OF WORKING: one page of design in the packet record, pushed alone as `docs(HIRE-CORRECT-1): design, ready to read`; go on building, a reader answers on claude/review-HIRE-CORRECT-1. Then red-first tests on PostgreSQL with exact amounts, one control per claim that a wrong amount, a repeated posting or a crossed company cannot happen, undo, the same press twice, two people at once, an older release and a rollback. Also through Customize by clicking and through the assistant's draft.
NEVER in this public repository: a name, a file or a number of any other product of the owner.
STOP AND ASK (push `docs(HIRE-CORRECT-1): STOP, a question`): a new or wider right, a new ledger account, tax, anything that posts or sends without a person's yes.
NUMBERS: migration 0294 only if needed; reader 205 only if needed. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often. Push the code alone as `fix(HIRE-CORRECT-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## Rulings on the design read (21:25Z)
GO WITH CHANGES (line 1 of claude/review-HIRE-CORRECT-1 says REVISE only because the script knows no other word). Build every numbered change. Migration: the next free number without a gap; the join renumbers. Plus:
- JOIN ORDER on the same bookings: FEE-28-1, DELIVER-UNIT-1, PAUSE-RENT-1, PRICE-KIND-1, you, CREDIT-AHEAD-1. Slice 1 may join alone and early.
- The limit of 31 days counts, for a wrong return, from that return; for a wrong hand-over, from that hand-over. Never longer than the books allow today.
- Until CREDIT-AHEAD-1 decides whether a credit counts as billed: show the credit and the exact amount a person has to bill by hand; never bill nothing in silence.
- Bookings that share one pair of dates move together or the correction is refused, naming them.

## RULING after code review round 1 (REVISE at b130b0a4c), 24 December
Read the whole review: origin/claude/review-HIRE-CORRECT-1.
B1. No rent is lost in silence. What was billed and credited for one booking belongs to THAT booking; another booking on the same record is billed by Generate from its own first day: 210.00 issued, taken back, credited, booking called off, the right unit booked for 5 days: Generate makes 150.00. If the engine can not tell them apart, the page and Generate say the amount that is owed; "Nothing new to charge" is never said while something is. Look at ALL bookings of the record, not the last one.
B2. "To be billed by hand" is only what is due up to now and not covered: one day into the second hire it says 30.00, not 210.00; with nothing due it says nothing. The note goes away, or counts down, once somebody has billed it by hand. A credit given for another reason (bad service) is never asked back.
B3. After a corrected hand-over and a return taken back, down time follows the real return again: the example costs 210.00. PAUSE-RENT-1 restates the same two functions and was sent back; when it says round 1, code final, merge it and prove this again on the merged text.
B4. A hand-over moved to before the record's start with an issued invoice: one true way out in one sentence, and it works when followed. Design change 6 for the issued case.
One control for each, all four on PostgreSQL to the cent. The small points in the same round: a shorter time says a credit is needed; an old draft after a take-back is named and the page says to archive it; the stock check in the narrow case; the missing tests the review lists (old draft issued after a correction, part-paid invoice, available count, another company, refusal words).
Push fix(HIRE-CORRECT-1): round 1, code final.

## Ruling after code review round 2 (REVISE at cffeba834, 01:24Z)
Full text: claude/review-HIRE-CORRECT-1. Two holes of one kind, both in `creditedForCorrections`: rent is skipped in silence.
1. 210.00 issued, 210.00 credited, THEN "It never happened", and the booking goes out again for 5 days: it must say 150.00.
2. 210.00 issued; return to 5 days, 60.00 credited; back to 7, 60.00 billed by hand; to 5 again, 60.00 credited on the first invoice; back to 7: 60.00 is still owed (150.00 stands for 210.00).
**Do not patch the two orders. Make it one sum that does not know the order:** for one record and unit, what STANDS = every issued line for this rent (Generate, early, and by hand when it carries the mark) minus every issued credit on those lines, whenever each was made. What is OWED = the right amount for the hire as it now stands, minus what stands. More than 0: say it, with the amount. Less than 0: say the credit, with the amount and the invoice. Exactly 0: "Nothing more is owed", and only then. A line or credit whose cause can not be told is named with its number, never left out in silence. Where the sum can not be known in full (a unit swapped, several prices), the page says so in words and does not say nothing is owed.
- The two examples to the cent, each with a control; B1 150.00, B2 30.00 and 150.00, B3 210.00, B4 240.00 stay.
- One unit test that plays many short orders (correct longer, correct shorter, never happened, out again, credit, bill by hand; up to 6 steps, a fixed seed, some hundreds of orders) and compares the page's amount with a plain sum written separately in the test. This is the test that ends this kind of round.
- Small: once the record is rebooked, the reminder to credit a by-hand bill of the old booking stays until it is credited.
If the one sum turns out larger than about a day's work, stop, push what you have and write why.
Push `fix(HIRE-CORRECT-1): round 2, code final`; only this is read again.

## PAUSE-RENT-1 is ACCEPTED (cf70dc058): after your one sum, merge it yourself
Your migration restates three booking functions from the OLD text: take PAUSE-RENT-1's text and add your own lines. New silent case: a wrong return removes a planned stop, and taking that return back does not restore it, so rent runs on. Taking a return back restores the stop; a corrected return also moves the end of a stop. Tests to the cent for both. Then B3 (210.00) again on the merged functions, also for down time corrected or entered late after the return.
Push the sum first (`fix(HIRE-CORRECT-1): round 2, code final`), then `merge(HIRE-CORRECT-1): PAUSE-RENT-1, code final`. Both are read together.

## Before CREDIT-AHEAD-1 meets yours (its reviewer, 02:05Z): the one money risk
Your page asks a person to bill "owed again" credits by hand. Under CREDIT-AHEAD-1's rule Generate already bills them: the time would be billed twice. Your one sum leaves that sentence out where `hasBillingUnusedTimeCredit(plan)` is true (origin/packet/CREDIT-AHEAD-1). Merge CREDIT-AHEAD-1 (cc5d2df6d or later; it contains PAUSE-RENT-1) instead of PAUSE-RENT-1 alone. Test: credited for day 10, corrected to day 12: only 100.00 + 12.00, once. Its credit reads use your list WITHOUT the earlier booking's lines; keep its `creditsOfLines` (per line) beside your sums per credit note.

## Ruling after code review round 3 (REVISE at 4ac8c23c0, 02:14Z): the sum is right, one page does not say it
Full text: claude/review-HIRE-CORRECT-1.
1. **"Change the dates" under a rule that bills by the agreed dates.** 210.00 issued; shortened to 5 days, 60.00 credited; back to 7: the sum finds 60.00 owed, `issuedWords` in booking-dates-review.ts filters it out, Generate says "Nothing new to charge": 60.00 is lost in silence. NO page filters the sum: every place that speaks about money after a correction (this review, Generate's answer, the record, the earlier-booking reminder) shows the sum's own answer. Where Generate will really bill it, it says that; where it will not, it says the amount to bill by hand. One PostgreSQL test that reads the review, Generate and the record beside each other, one control.
2. A credit note that names no line, after a take-back: name it with its number and amount, there and in the reminder; never ask for the full 210.00 again beside it.
3. The many-orders test also plays the dates button, a credit without a line and a second booking. If it stays under a minute, 600 orders; else fewer.
Then your merge with CREDIT-AHEAD-1 proves: B3 with a pause, also down time entered late; credited for day 10, corrected to day 12: 100.00 + 12.00 once.
Push `fix(HIRE-CORRECT-1): round 3, code final`. The next read covers this AND the merge, together.

## Ruling after code review round 4 (REVISE at a960900e0, 03:20Z): one blocker, then your merge of BATCH-266
Full text: claude/review-HIRE-CORRECT-1. Round 3 and your merges are right.
1. **Blocker, a rule that gives time back.** 1,120.00 issued for 28 days, "It never happened", 1,120.00 credited by hand as the page asks, the same booking goes out again for 10 days: Generate still counts the 1,120.00 as billed, and the one sum is switched off for such rules, so 784.00 is lost in silence. Cure: a credit on lines from before a taken-back hand-over makes them not billed, for every rule. **And the one sum is never switched off without a word:** where a rule makes it unusable, the page and Generate say the amount they can not judge and what to do by hand. One PostgreSQL test that ends at 784.00, one control. The many-orders test also runs under a rule that gives time back.
2. A stop on day 10, a return corrected from day 5 to day 14: the review shows 420.00 and 300.00 is billed. The review asks the bill's own question: 300.00.
3. The two wording points in the review.
4. **Merge origin/packet/BATCH-266 yourself, in the same push.** Your 0273 takes the next free number (PRICE-KIND-1 does the same on its own branch; the joiner settles it). `booking-capability-executor.ts` and `inventory-posting-service.ts` meet DELIVER-UNIT-1: a delivery step's hand-over after a take-back uses the corrected stock path; one test. db/schema.snapshot.json last, on a cluster with --locale=en_US.utf8.
Push `merge(HIRE-CORRECT-1): BATCH-266, code final`; only this is read, then `docs(HIRE-CORRECT-1): record BUILT`.

## ACCEPTED round 5 at 842043439. Only the record is left
F1 (the tick closed in worker and form), `billedQuantities` and the planned price are done in the join, by BATCH-268: do not touch them here. Name them in your record as owed there. Then `docs(HIRE-CORRECT-1): record BUILT`, line 4 exactly `CI tier: pending full`, and stop.
