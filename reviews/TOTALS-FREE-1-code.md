Verdict: ACCEPT
25c1ab09b94d1aaae65742359e93f5fd1b18b7f7

Read: the difference 58f299aeaa to this head, the record, and the code around it. Reading only; nothing was run. Times and red runs are the lane's own.

## Is a total ever wrong, half or old?
- **No.** No total is kept. The database adds it up each time it is read, over live records of the same company, in one statement with the record. So one that is archived, brought back, moved or rolled back needs no repair.
- **Two at once.** A new, changed, archived or restored linked record still takes the lock on the record it counts at, before anything is written. Only the count after that lock is gone. A rule on that record therefore waits and reads a settled figure.
- **Moved.** The record it goes to is held; the one it leaves is not, as before. A rule there may be answered as if asked a moment earlier. The total itself is right at the next read.
- **Lines of a document** keep their count, their most and their words, also when a line moves to another record.

## Cost and waiting
- A save no longer grows with the number: about 20 ms at 10 and at 99,600; 20 people at once about 0.3 s for all. They still queue at the one record, each only for the other's save.
- A save of the counted record itself, with two rules, takes about 0.1 s at 99,600 and holds the others that long. Fine.

## Too large, rules, approvals, upgrade
- A sum too long for its room says so on the page; a rule that goes by it refuses. It is never cut, and saving a linked record is not stopped. A count has room for 19 digits in every design. The digits Customize names are worked out as the compiler does it.
- An approval's amount cannot go by linked records or clocked time: the compiler refuses it. Its lines keep lock and bound.
- An existing company: no byte of a design changes; the program decides by the kind of link. Totals with a smaller written bound work at once.
- Clocked time: 100,000 records and the record itself are exactly what the database function takes; one more says "Too large". The rights are asked before that is said, so nothing new is shown.
- Nothing new is opened. No grant, no migration, and no type, page or field is named in the code.

## Do the tests fail for the right reason?
Yes. The 1,001st, the one brought back and the 20 at once meet the old refusal. The rule is tried one record and one cent below the figure. In the race the rule allows exactly what stood there before the waiting save, so it can only refuse by reading after it. The older control on the lock still quotes its lines.

## Small things, no new round
1. **When this meets TOTALS-RULE-1** (not in this branch): both change `lockTotalledParents`. There the parents are first gathered in a list without the kind of link; carry the kind along and leave out linked records before the count, also in its "count once a list". Its sentences "adds up at most 100,000 records of each" and "that number stays" are then untrue for links and must go. Run `totals-free` and the `totals-rule` files on the joined tree.
2. Clocked time over 100,000 records was read, but only two of them had time on them, and it was not timed. The page now sends all those numbers to the database twice, where it said "too large" past 1,000 before. The sign-in service ends a statement after 10 seconds, which would close the page instead of one figure. Time it once with real clocks; if it is over a second or two, lower the one constant.
3. A total of totals (a customer's jobs, each adding its own lines) has no ceiling on linked records any more either, and was not timed. Put 100,000 records with a few lines each into the same measurement.
