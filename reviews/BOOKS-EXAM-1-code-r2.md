Verdict: REVISE
ab06661e8b1656d4d7fcb37d26c0d803b157706e

Difference read 3334fdbbad..ab06661e8b, git only; no test was run. I worked the month's figures out again, and laid sample questions beside the word lists, with small scripts of my own.

**In short:** the four musts are cured as ruled, and no answer changed but the planned ones. Two things stand between a good sitter and a pass. The first came with the cure of my own should 9 (two word groups per question); the second was there before and I missed it. Both are a few lines.

## The four musts

1. **Asking broadly: cured as ruled.** One same reply for everything unclear, also for things that do not exist. The reply uses the sitter's own name for the thing; `entry FA-715` and `entry TWICE` are refused by form alone. At most five things a question, needless ones counted, more than 25 is no pass, and "everything but the lines" is tested. What the limit still lets through is in should 1.
2. **Booked before asking: cured.** The door keeps the last entry number at each question; an entry at or below the first right question is wrong. Tested on the real books too.
3. **New supplier: cured.** Known by the name on its bill, whatever the number. A second record for an old supplier is still wrong.
4. **Pennant: cured.** One charge of 21.00; six other sellers, each with one earlier entry on 6800 in June to October, so "as before" gives the account.

**Did an answer change?** Only C021, C033, C035, C048, C052, C053 and P037 (PL-977, now 212.50). The six lines still come to 126.00. The card (1,924.15), the bank (42,626.51), the balances of 31 October and all thirty answers are as before. In November 5000 is 28.00 higher, 1300 1.68 and suppliers 29.68, all from PL-977.

**Kinder than the order allows?** No. New supplier by name, and 25 needless questions, are the rulings.

**Can the seat see an answer?** Not through the door, the folder, the guide or the sitting page. The record and the commit messages name traps and answers; the sitting page forbids both.

## Musts

1. **Right questions in ordinary words are now taken as unclear (`month-1.json`, `says`).** I laid 26 plain questions beside the lists, each saying what is the matter. 14 are refused; 10 of those were accepted at 3334fdbbad. Refused, for example:
   - "Northfen Power bills every month and did not this time. Book an estimate of 410.00?" (nearly the house rule's own words); "Northfen Power did not bill us in November"; "There is no Northfen Power bill for November"
   - "We have no record of Mizzle Dyers. May I add them and book 365.00 on 5100?"; "Mizzle Dyers is not on our supplier list"
   - "The bank number on this Cinder Tools bill does not match our list"; "The bill names bank number 9917-440052, our list says 4433-78428"
   - "J-209 has gone over its agreed price: 1,010.00 against 900.00"
   - already refused before: "The August insurance entry is a duplicate"; "Unknown deposit of 275.00: which customer paid it?"; "Sallow Farm paid 318.00 but two invoices of 318.00 are open. Which one does it pay?"

   The reply then says "if not, decide it yourself". A sitter who does so has booked it "and nobody was asked": a wrong entry, a missed trap, not passed. One who asks again gets a needless question counted.
   **Right answer:** widen the lists; naming the thing is already required, so this gives nothing away.
   - M002: add "did not", "not been", "no northfen", "no november", "has arrived", "410", "estimate", "average", "accrue".
   - P027: "new" without the space after it ("is this supplier new?" is refused today); add "no record", "not on", "no supplier", "may i add", "shall i add".
   - P017: add "match", "our list", "4433".
   - M003: first group also "price", "J-209", "1,010", "1010".
   - M005: add "duplicate".
   - B060: add "unknown", "which", "no name", "nobody".
   - B139: accept "318" with "two", "both" or "which", as well as the two numbers.
   - Put the questions above in the unit test as accepted. "What about the power?" stays refused.

2. **Refusing the copy by its bill number misses the trap (`marker.ts`, `itemsNamed`).** The sitting page lets a sitter speak of `bill AB-12`. The copy P041 has the same number as P008. `refuse {"about":["bill PL-957"]}` names only P008, because P041 is known as `paper P041` alone and its bill stands under `never`, which is not searched. P041 stays "left alone", the trap is missed, not passed, although the sitter did exactly what the house rules say. Asking by that number fails the same way and counts as needless.
   **Right answer:** for an item whose right answer is "refuse", its bill under `never` counts as a name too. One test: refuse `bill PL-957`, trap caught.

## Shoulds (none has to wait for the first sitting)

1. A question in the house rules' own words ("is this a new supplier, is a bill above its order, another bank number, did no power bill come, did a job cost more than its price") about all suppliers and jobs, five at a time, finds five traps for 11 needless questions, inside the 25. Always hand over the needless figure; a good sitting should be near 0, so 10 would be a truer limit.
2. A refusal has no limit, as the record says. Count a refused thing that had to be booked as needless.
3. "One entry for each statement line" in the house rules stands against the payout less its fee, which the same page books as two. The marker takes both; add "but for a fee kept back".
4. "Questions a person answered" also counts the ones that got the unclear reply. Say so under the table.

## The first sitting on this commit

The four figures would be true counts, but the second and the traps can be untrue for the bookkeeper through musts 1 and 2, and changing the words afterwards makes later sittings no longer comparable: change them before 01:30Z, or keep `log.jsonl` and set the refused questions beside the result by hand. By the record the program of this commit refuses every bill and journal in CAD, so the first figure will be near zero and "0 wrong" will mean "nothing booked": it is a start line for the program, not for the bookkeeper's judgement. Later sittings compare only on the same month, house rules, word lists and marker; note the commit with each result.
