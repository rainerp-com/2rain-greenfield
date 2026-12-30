Verdict: REVISE
7b81745d1d1ac73214f6421a99e2080e08260c82

Read: the difference from 5cfdc2a30c, whole but for the shard lists, and what it calls. Git only. Nothing was run; "green" and "red" are the lane's words, figures are worked out from the code.

All that was ordered is built, and all of it but the must is right. The must is cured for the texts of my examples, not for the way the same words usually stand in a statement. What is left is one small change in one file. **The lanes may take this head now;** the cure touches `find-parts.ts` and its tests only, and the next read is that difference alone.

## Must
**1. The two worst cases still come back "exact" when the number or the name is written the usual way.** `packages/canonical-model/src/find-parts.ts:141-170` (`reader`) and `:441-460`. The check against an answer uses the same strict reading as the proof for it. For a proof strict is right; for a doubt it is the wrong way round.
- *Number.* Line 850.00, "ALDER WORKS INVOICE 1001". INV-1001 is open with 1,200.00, INV-1010 of the same customer with 850.00. "INVOICE 1001" is not "INV 1001", so nothing is named; the customer's name proves INV-1010. Exact, ticked, wrong invoice. The same with "INV NO 1001" and "1001". The series writes six digits by itself, INV-000071, and hardly anybody types the zeros. The record has this as a limit ("neither proves nor stops anything"). That it proves nothing is right; that it stops nothing is the must of the first read.
- *Name.* "North Pier" owes 500.00; the other customer stands in the books as "North Pier Marina Ltd". Line 500.00, "NORTH PIER MARINA". The longer name is not whole in the text, because the bank leaves out "Ltd", so it raises no doubt. Exact on North Pier: the wrong customer is paid.

**Cure, for the doubt only; what proves stays as it is.**
(a) An open amount outside the answer also stops it where its digits, without leading zeros and at least three, stand as a number in the text; with fewer digits only behind its own letters ("INV 71" for INV-000071). The amount itself does not count, as now, and no stop where a paper of the answer has the same digits.
(b) A longer known name also stops it where the text has the short name together with the next word of the longer one, before or after it: "NORTH PIER" and "MARINA".
Red first: "INVOICE 1001", "1001", "INV 71", the name with "Ltd". Stay exact: "ALDER WORKS INVOICE 1010" for INV-1010, "NORTH PIER 04", and "NORTH PIER" beside a known "North Pier Ltd". Take the sentence about "1001" out of the limits. The control that stands covers it.

## The must of the first read, as ordered
- **Number:** any amount, day or sign, and a rule of the company does not get past it. Right. Nothing is ticked.
- **Outside the days:** alone or in sets of up to four, to the cent or within the difference, of the same party or named. Right. Papers are read nearest first whatever their day, 400 at most, and more is never exact.
- **Longer name:** all names of the type are asked, also of who owes nothing, and only for a person who reads all of them; who may not read the papers or parties of the line's own direction gets no exact answer. No name is told that the person may not read. Right.
- **Capitals, accents, punctuation:** right on both sides. Short and long name both in the text: it asks. The long customer itself: exact. Named by its number: the name spoils nothing.
- **Time:** at most 300 entries and 400 papers reach the finder. The new search over sets can at worst double its time, and runs only where something lies outside the days. Names are one query and one pass; ten thousand are a matter of milliseconds. The test at 240 invoices stands. No test has thousands of names; not needed.

**Where it asks often now**
- A customer with an old open invoice of the same amount: right, every month, until the old one is settled.
- An answer named by its own number and to the cent still asks when an equal one is open. That is the record's rule ("whatever the name").
- A customer with many old invoices, where the company allows a difference: see should 1.
- The same firm kept twice, "Alder Works" and "Alder Works Inc": asks when the bank writes the long form. Right.

## Shoulds
1. **Sets outside the days by chance.** With 20 old invoices of a customer there are 6,175 sets of two to four. Where a difference of 2.50 is allowed, some of them nearly always come near any larger amount, so nothing of that customer is exact again. Let a set outside the days count only to the cent, and a single one also within the difference.
2. **Bills carry two numbers.** The text of money out names the supplier's own number; the finder gets only ours. Where the type has such a number, give it as a second one in `numbers`. Not in this round.

## The shoulds that were ordered
1. **Proof under 20,000 bytes:** best answer with up to 100 parts, of the others number and sum. A unit test with five answers of 400 parts, and one press on 40 of 42 invoices. Right.
2. **Papers not offered are told,** only while one is open, and nothing is exact then. Tested on a page. An account that is no cash account is a written limit; good enough.
3. **The paper's day** is among the fields asked about. Tested.
4. **By itself from the channel:** below.
5. **Missing tests:** all there. The use refused after the payment was made, with everything unchanged and the second press going through; void beside the press, four rounds; an older payment taken off beside it; a second answer before the locks.
6. **Difference never above the line:** form, finder and act use the same smaller figure, so 0.50 on an invoice of 3.00 is a part of it. Tested.
8. **The refusal of an undo** names the page and the field, and both exist by these names. It can only come after a finished statement was opened again, and there the older step works.

## By itself, from the channel (0414)
Right. The yes is used up before the act begins and gets a fresh number of its own; the act looks for exactly that number, this step and the channel of a press. A yes used twice, older than fifteen minutes, of another person, for other contents or another channel is refused before that. An ordinary press, also by the tick of who prepares the month, carries the channel of the page and stays a person's. What comes over the assistant's channel without its run is refused. The older step with pairs does not come this way and is unchanged. Only this one function differs in 0414, and the snapshot has the same text.

## Controls and tests
Three new controls, each red for its own reason: the other number ("exact" comes back), the second look behind the locks (the booking happens), the yes without a press (it passes). The older test is turned round and asks for the reason, not only for the doubt. Longer name and outside the days have unit tests that are red without the cure, and no control; enough.

## Made worse by the cure
Nothing that books. Only that it asks more often, as above. No new function, right, table or login.

## Conditions
**Slice 3:** starts after the must. Money between own accounts has no party and mostly no name: it must count as a rival of papers and entries, and its own proof needs a rule of its own, not the amount alone. The locks on two accounts go by ID, as the record says.
**PAY-ONLINE-1:** may take this head. The finder moved to `packages/canonical-model/src`; yours still has it in `packages/domain`. Numbers 0413 and 0414 clash with yours and move. A payment that came online is an entry with its own number; do not give it the number of the invoice it paid, or the text of the bank raises a doubt against it.
**BANK-RULES-1:** may take this head. **Nothing is booked by itself before the must is accepted.** Every such act goes through `matchItself`, on the assistant's channel and with its run; without a run the books refuse it. A rule never gets past a number in the text.
**CURRENCY-1:** may take this head. `ledger_entry_planned` stands whole in 0414 and in your 0415: put both texts together by hand, with the undo and the difference of a match. A paper in another currency is not seen by the finder, also where the text names it: once you offer such papers, the check of number and name has to see them all, whatever their currency.
**The joiner:** as in the first read; `staff_member_closed_part` and `ledger_entry_planned` are the two that a later number overwrites without a conflict.
