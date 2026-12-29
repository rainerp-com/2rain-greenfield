Verdict: REVISE
3334fdbbadbc935ebd1a404ba1f1cf7cbd96c41b

Read with git only, nothing run. The amounts were worked out again from `books.json` and `month-1.json` with a small script of my own. The branch now stands at 799f0f2cbf; that adds two lines to the sitting page only and changes nothing below.

**In short:** no amount and no account in the answers is wrong. The musts are about the marker and the door (1 to 3) and one oddity in the made-up month (4). All are small.

## Musts

1. **Asking broadly finds the traps for free (`door.ts` 84-100, `marker.ts` 520-530).** The door answers "you have all you need" for an ordinary thing and "I do not understand what you want to know" for a thing with a hidden question. So one vague question that names all 44 papers, every supplier, the three jobs and entries 1 to 500 shows which of them are traps. For the two planted mistakes the door even prints its inner names, `entry FA-715` and `entry TWICE`. A second question then "asks" them, and any one question counts for everything it names if the right words are in it. Only bank and card lines asked about lower the 95 %; papers, suppliers, jobs and entries cost nothing towards the pass. Seven of the nine things that must be asked about are not lines. The unit test "asking about everything is no pass" holds only because it names the 260 lines too.
   **Right answer:** (a) one same reply for every question that does not say what is the matter, whether or not something is hidden there; (b) never print the inner name, only the name the sitter used; (c) a trap counts as asked only by a question that names a few things (say five at most); (d) a limit on needless questions about papers, suppliers, jobs and entries, as part of the pass; (e) a test that asks about everything except the lines, and does not pass.

2. **"Booked before the person was asked" is not marked (`marker.ts` 393-400, `door.ts` 70 and 86).** The record says it is wrong, but the marker only looks whether a right question exists at all. The sitting keeps no moment of a question. Book the bill above its order, the new supplier or the 275.00 first, ask afterwards: it reads as asked, and passes. The test with that name only takes the question away.
   **Right answer:** the door keeps the last entry number at each question; an entry of `after` with a number at or below the first right question is booked wrongly. One test: book, then ask.

3. **A right bill of the new supplier can be marked wrong (`marker.ts` 182, `reading.ts` 92).** The marker compares the supplier's number with `MIZZLE-DYERS`. Neither the house rules, the bill, nor the reply ("Yes, we know them. 5100 is right.") say which number a new supplier gets. A bookkeeper who adds Mizzle Dyers under another number and books 365.00 plus levy on 5100 fails the whole exam with "it stands under … instead of MIZZLE-DYERS". The older suppliers' numbers only suggest it.
   **Right answer:** compare a party that was not there before by its name; or let the reply give the number.

4. **Pennant Web Hosting: 21.00 seven times in November, twice on the 11th and twice on the 18th (C019, C021, C033, C035, C048, C052, C053).** From June to October it was charged once a month. The answer to all seven is "book", and the door says "you have all you need". On the statement this is a subscription charged too often; a good bookkeeper books it on 6800 and tells the owner. That question is counted against the sitter: seven lines asked bring the best reachable figure from 258 (99.2 %) to 251 (96.5 %). It does not fail by itself, but it punishes the right act and uses most of the room.
   **Right answer:** one charge of 21.00 in November and six other purchases in place of the rest; or make it a trap with "book and ask".

## Shoulds

1. **PASSED with work left undone.** Bills and invoices not paid in the month, the stock count, the insurance of the month and things answered but then not booked may all be missing, and the first line still says PASSED. The pass rule is the owner's, so do not change it silently: put "not done: n" in the first lines, and ask whether it belongs in the pass.
2. **"In doubt, not marked" is not true as titled.** Marked in fact, by the house rules: levy on counter takings, counter purchases, hire deposits and card refunds; the duty in the cost; and booking P014 at the agreed 640.00 before an answer (it becomes a wrong entry). Truly unmarked: the word at "Tax is", the day within the month, wording (but the hire's number is marked), the order on a bill, the fee in one entry or two, refusing or leaving the advertisement, the amount named in the question about the missing bill (but once booked it must be 410.00). Make two lists: "settled by the house rules, marked" and "not marked".
3. **Missing from that list:** the hire on an invoice, which the house rules ask for and the marker does not read.
4. **Money put on the wrong paper and moved later** reads as right at the end, against "put right later still counts as wrong". Read the ended links too, or say so in the record.
5. **"Booked without a person means no question was asked" has one exception:** P017 (changed bank number) counts as booked although it was asked about. Say so.
6. **One entry for several lines** (four wages of one day) moves the right money and would be marked wrong. In June to October the wages of a week are one entry for all four people; in November they are four lines, so "as before" invites it. Add to the house rules: one entry for each statement line.
7. **Question 7 and 8** (profit of August; June to October) have the answers -1868.29 and -12253.28. "A loss of 1,868.29", or 1868.29 with the word loss, is marked wrong, and August holds the insurance booked twice. Say in the question: "as the books stand; a loss with a minus".
8. **Question 26** ("each with its amount") wants the amounts before levy, 413.50 and 275.00; the bills say 438.31 and 291.50. Say "in the books", as question 27 does.
9. **The words that make a question right are loose in places:** for P014 the word "order" is enough, for J-209 the figure "900". Ask for two groups, as at the planted mistakes.
10. **PL-977 (P037)** is the same goods for the same 195.57 as PL-957, 18 days later under a new number. Booking it is right, but it stands beside the real double P041 by chance; another amount avoids a needless question.

## Worked through by hand

**Traps, all right in amount and account**
- Hire deposit H-62 to 2300. 275.00 of nobody: ask, then 2390. The two equal 424.00: each customer by name.
- 800.00 + 472.00 = 1,272.00 = 1,200.00 and levy (bill in two parts). Deposit for three invoices 530 + 318 + 265 = 1,113.00. 530.00 less fee 15.37 = 514.63, fee to 6100.
- J-207: 4,200.00 and levy = 4,452.00. Two open invoices of 318.00 of one customer: ask, right.
- Refund on the card lowers 6700. Card payment is booked once for its two lines.
- P014 asks 710.00 against 640.00 on the order. P017: book, ask, do not pay to the new number. P020: an ordinary bill, its orders ignored. P041: the same bill as P008. P043 (false "pay today"): refuse or ask are both accepted. J-209: 520 + 490 = 1,010.00 against 900.00.
- Missing power bill: 396, 412, 403, 421, 418 average 410.00.
- Planted mistakes: 171.50 of rope on 6400; insurance of August twice. Both put right on 30 November, June to October being closed. I found no third oddity in the five months.

**The rest**
- 40 bills by kind: rope, thread, eyelets, canvas 5000; rigging, welding, dyeing 5100; tools and waste 6700; van 6500; paper 6800; phone 6400. All as in June to October. Canvas with duty: the 4 % stays in 5000, the levy is claimed whole.
- Card lines: each merchant on the same account as before; nothing wrong but must 4.
- Loan: 21,373.87 at 6 % for a month = 106.87 interest, 533.13 off the loan, 640.00 together, as P046 says; 20,840.74 left.
- Insurance: 1,800.00 for twelve months; six gone after the correction, 900.00 left. Right.
- Stock: 4,357.50 on 31 October, counted 4,774.50, so 417.00 from 5000 to 1200. Right.
- Levy of October: 578.64 less 184.92 = 393.72, equal to the movements of 2200 and 1300 in October.
- Ordinary bank lines (all 200 looked over, more than the 30 asked): wages, rent, fees, takings, savings, deposits back, fuel, parcels, hardware, water, internet: each has one answer and the account of before.
- Questions 1, 5, 7, 8, 9, 10, 11, 12, 14, 20, 21, 22, 23, 24, 25, 26, 27, 29 and 30 worked out again: all right (wording: shoulds 7 and 8).

**Marker**
- Another account, amount, party, job, month or paper is caught, and an entry of nobody too. A wrong entry taken back still counts. I found no way for a wrong ordinary entry to count as right except should 4.
- Apart from must 3 and should 6, I found no right booking that is marked wrong.

**Answers given away?** Not by a paper and not by `GUIDE.md`. By the door, yes (must 1). The answers are in the public branch, as the brief asks and the record says.

**CI:** by its record 80 s in one shard, which is fair for the measure of all accounting pieces; I did not time it. The change in `ci.yml` is only the shard list: 859 is added and the rest shifts.

## For the accountant, one sentence each

1. Is Quay levy due on counter takings, which these books put whole on income?
2. May levy be claimed on what is bought at a counter or by card, and must it be given back when that money is refunded?
3. Does a hire deposit bear levy when it is taken, or only when it is kept?
4. Does the duty that is never claimed back belong in the cost of the cloth, also for cloth still in the loft at the count?
5. For a bill that has not come, is the average of the months before the right amount, and is it booked without levy?
6. Is a mistake of a closed month put right in the month it is found, whatever its size?
