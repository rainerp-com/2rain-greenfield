Verdict: REVISE
2d0b11df671e253d146eb1ec637105f0a4d99e50

**For the owner.** The rule is right and holds: a second bill of one delivery is refused by name, also when two people press at once, and it costs a fraction of a second. Three things have to be put right first.
1. Somebody types −10 instead of 10 on a second bill of 50.00. It is issued, and then the same ten can be billed a third time. Nobody is told, not even on the page of the delivery.
2. A bill of 10 at 5.00 with an amount of 150.00 is issued without one word about the price. Three times the price was one of the faults that started this work.
3. A wrong bill from before the books began can be neither made void nor credited. From now on it blocks its delivery for ever: the right bill is refused, and the advice "make it void first" is refused too.

## Musts (tests: `BILL-TWICE-1/must.proof.ts`, all five red here for the reason named, RAN)
- **M1, goods billed again.** `beyondArrived` leaves a bill alone where its quantity comes to 0 or less, and `sum` takes a line below nothing off the bills of others (`billed-arrivals.ts`). 10 billed; a bill of −10 for 50.00 goes; ten more for 50.00 go: 150.00 for one delivery of 50.00, page of the delivery empty. A quantity of 0 with 50.00 goes too. In the books neither stands. Cure: refuse a line that names an arrival with money and no quantity above 0, and never subtract one. RAN with 10 lines changed: both tests green.
- **M2, the price is told from the wrong figure.** `otherPriceSentence` works with the typed price; what is owed is the line's amount (`billed-price.ts`). 10 at 5.00 for 150.00: nothing is said. 6 at 6.00 for 30.00, which is what they cost: "CAD 6.00 more". 3 at 3.33 for 10.00, exactly the cost: "CAD 0.01 less". In the books the first and the third are refused. Cure: the difference is the line's amount less quantity x cost, told whenever it is not 0. RAN with 15 lines: both tests green. The sentence should also say the amount.
- **M3, an honest bill with no way on.** Stock outside the books, books begun after the old bill. Old bill on the wrong delivery: right bill refused; void `openItemPost.voidBeforeBooks`; a credit used on it `openItemPost.carryInRequired`; right bill refused again. The same where an old bill has half of a delivery in "pcs" and the arrival says "EA": the other half can never be billed. ADOPT-1 will open that door, but its button is not built. Smallest cure: where every other bill in the way was issued before the books and never entered them, tell it before the yes, by name and quantity, and do not refuse; refuse again once it can be made void. Not tried by me. If you would rather refuse, this has to land after ADOPT-1's button.

## 1. Refused wrongly? (`BILL-TWICE-1/EXPECT.md` was pushed before the first press; `press-days.proof.ts`, `press-books.proof.ts`)
- RAN, as expected: a part; two halves; void and written again; two lines over two deliveries; one line over both (refused, split it goes); thirds to the last 0.000000001; USD; boxes (void, then twice 12 EA: goes); goods taken in twice and one sent back (the bill of the right one goes).
- **A bill before the goods.** Refused for every company from now on. The way on works, RAN: enter the payment alone, take the goods in, issue the bill, use the payment on it. Right for a bill paid in advance, and it was so in the books already. Say it in the refusal: today it says only "receive the goods first" (should).
- **Freight and services** cannot stand on such a bill at all, before or after: each line has to name an arrival (READ, `draftChargeRecord`). Nothing changes.
- **10 came, 4 went back, the paper says 10 and a credit of 4.** Refused at 10. Outside the books 6 for 50.00 and an ordinary credit of 20.00 go, RAN. In the books that is refused with its own advice; 6 at 5.00 goes there (READ).
- Bills that stand twice: paying, crediting and voiding never ask the rule (READ: only `#issue` and `#carryIn` do). Voiding one is in the lane's test, RAN. Before the books: see M3.

## 2. What still goes twice?
- M1. The rest holds, RAN: two types of bill; a bill issued while the other is made void (6 lags: refused, or the other is void); a second bill after a credit, and after that credit was made void; goods straight to the customer (`direct-delivery-money` green).
- READ: a list, ticked rows, a plan, a program and own code end in the same `#issue`; an old bill comes by `#carryIn`, which asks too; a paper of ADOPT-1 was issued before, so it counts already. Rows carry tenant, environment and company in every query.
- READ: a type goes only by taking a whole release back, and no change replaces `stockLines`. Rare; filing it is enough.

## 3. The cent and the piece
- Quantities are exact to 18 places, no rounding. Half cents round up, as in the books. M2 is the one wrong cent.
- Who may not read the other bill, RAN with the right taken away: "another bill for 10 EA has it already", and "its delivery"; no number, no name. The quantity is told; without it the refusal explains nothing.

## 4. The same moment and time
- RAN: two types over four lines in opposite order with a third press, 6 rounds: one bill stands, under 0.4 s. Issue against goods sent back, 6 lags: both end, under 0.4 s.
- READ: a list holds the books before it takes the arrival lines, Issue by hand the other way round. Only two types of bill over one arrival meet there; PostgreSQL ends one and `withIdempotentTransaction` tries again. Nobody waits for ever.
- RAN, before and after, in seconds. Issue: 1 line 0.13 / 0.13; 50 lines 0.12 / 0.16; 500 lines 0.20 / 0.97; one line with 1,000 older bills 0.15 / 0.21. The page before the yes: 0.05 / 0.15; 0.06 / 1.0; 0.07 / 2.6; 0.06 / 0.18. More than twice as long, which was my own bar, but short.

## 5. Hooks and RULE ZERO
- READ: every issue and every old bill passes `#onceBilled`, under the lock of the bill. No type, page or trade is named; the notice is an entry of the shared catalogue. RULE ZERO is kept.

## 6. The words
- They say which bill, how much, and what to do. Followed, RAN: void; take off; bill at most; write in EA. Fails: M3. On a bill that is paid, "make it void first" meets "something is applied to it"; taking the payment off first works, RAN. Say that step (should).

## 7. Controls, and going together
- RAN, both red for the harm they name, restored and green: `bt-other-bills-count` (3 tests), `bt-one-turn-each` (1).
- No control: the credit that is counted, goods that went back, the old bill (`#carryIn`), M1, M2.
- `packet/BOOKS-WORDS-1` (b54c3ed8ad) and `packet/ADOPT-1` (bdef2f2612): each merges with this commit without a conflict, RAN; the two changes of the executor do not touch each other, READ. The joined program was NOT CHECKED by a run.
- NOT CHECKED: a browser; sets of goods; a list that issues two types; closed months; the lane's 54 other files. With the cures of M1 and M2: the 12 cases of `bill-twice` stay green; two unit tests turn red, one because it expects a quantity of 0 to pass, one because it does not give the amount. Both change with the cure (`cure-m1-m2.patch`).
