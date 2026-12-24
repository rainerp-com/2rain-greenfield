Verdict: REVISE
4ac8c23c0f0fd5e0f99a2af43e495f379f20b60a
Code review, round 3 (Critical: bookings, stock, money). Only the changes since cffeba834, by reading. Nothing was run; amounts are worked out by hand on the code. The merge that came after (0f6419b5a) was not read.

It is really one sum now, and my two examples of round 2 are right. One way to lose rent in silence is left: "Change the dates", which works the sum out and then does not say it.

## Is it one sum?
Yes. `owedOf` (`charge-balance.ts`): what stands = lines of the charges + lines by hand with the mark - every issued credit on either; owed = the cost - what stands. No date, no order, no state is left in it (`creditedForCorrections` and the list of states are gone). `next` only splits what is owed into what Generate bills and what a person does; if that split is off, the sum shows it at the next look. "Nothing more is owed" comes only at exactly 0. An exchanged unit or a price that cannot be worked out says so, with every number. A void invoice, a void credit and a draft are left out on both sides.

## Blocking
**Dates changed shorter, credited, and changed back: 60.00 is lost and the page says the next charge settles it.** For a rule that bills by the agreed dates.
- By hand, 30.00 a day: 7 days, 210.00 issued. "Change the dates" to 5 days: the page asks for a credit of 60.00, and it is given. Change the dates back to 7 days. The cost is 210.00 and 150.00 stands: 60.00 is owed by hand.
- `issuedWords` (`booking-dates-review.ts`) has that sum with `kind: 'owed'`, and filters it out: only `tooMuch` and `unknown` are said. The person reads "the next charge settles the difference". It does not: Generate has 210 - 210 = 0, and `correctedUse` answers null for a rule that does not bill by use, so no note is said either: "Nothing new to charge".
- The comment there ("a credit is owed again only where a hand-over or return was corrected") is not true for such a rule. The credit was asked for by this same button.
- It was so at cffeba834 too; I missed it then.
- Say the `owed` words in this review as well, and give Generate and the record the same sum where the dates of the standing booking were changed. No test holds this sentence at all: one on PostgreSQL to the cent, and one control.

## Same round, small
**A credit that names no line is left out where the hand-over was taken back.** `standingOf` returns `loose`, but "It was never handed over. CAD 210.00 is billed: credit it (INV-1)" and the reminder for an earlier booking do not name it. Example: 210.00 issued, a credit note of 210.00 without a line is used on that invoice, then "It never happened": the record goes on asking for 210.00, and who does it gives the money back twice. The ruling: named with its number, never left out. Add the same "Not counted ..." words in both places.

## Replayed on this code
| Order | Result |
|---|---|
| Credited 210.00 first, taken back after, out again 5 days | 150 - (210 - 210) = **150.00** by hand. Right |
| To 5, credit 60, to 7, 60 by hand, to 5, credit 60 on the first invoice, to 7 | 210 - (270 - 120) = **60.00** by hand. Right |
| B1 booked again for 5 days | **150.00** by Generate. Right |
| B2 day 10, and at the end | **30.00**, **150.00** by hand. Right |
| B3 down time after a corrected hand-over | booking functions not touched since: **210.00**. Right |
| B4 out before the record begins, invoice issued | issued start still passed: **240.00**. Right |

Orders of my own that no test plays:
1. Taken back, 210.00 credited, booked again, 150.00 issued by Generate, THAT return corrected to 3 days, 60.00 credited, corrected back to 5: 150 - (150 - 60) = 60.00 by hand; nothing of the first booking gets in, because lines go by `since` and marks by booking. Right.
2. The dates to and fro, above. Wrong.
3. The credit without a line before a take-back, above. Wrong.

## The many-orders test
- The compared sum (`plain`) is written in the test on its own; the page's side goes through the real `addedUp`, `chargeBalance` and `balanceWords`. Fixed seed, 600 orders of 6 steps, every step compared, and at the end what is said is done and must come out even. All three kinds must be met more than 200 times.
- It would have found both holes of round 2: partial credits before a "never", and credits after a bill by hand, are ordinary draws. The two controls on them name it.
- It plays documents in memory. It does not play the reading from the database, a second booking, the dates button, a credit without a line, or a hire that goes on. Two of these are where I found something; add the dates to its steps if the sum is used there.

Every control text of the changed evidence files stands exactly once at this commit (27 of its own). No right is made or widened, and nothing writes to an issued invoice.

## Known and accepted by the ruling
A credit for bad service is now counted, so after any correction the page says "bill CAD 50.00 by hand" and "If a credit was given for another reason, leave that much out", with its number. That note stays for good. It is said, not lost.

## The merge must still prove
- With PAUSE-RENT-1: B3 (210.00), also for down time corrected or entered late after the return.
- With CREDIT-AHEAD-1: no by-hand amount where Generate bills its credits again (day 10 credited, corrected to day 12: 100.00 + 12.00, once).
