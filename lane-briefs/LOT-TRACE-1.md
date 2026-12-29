YOUR ID: LOT-TRACE-1
FOLLOW A NUMBER THROUGH WHAT WAS MADE FROM IT, AND STOP IT WHEREVER IT LIES. DESIGN FIRST for the stop. Migration 0455.

Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole.

STANDS TODAY (read, not run): "Where did this number go" lists the movements of ONE lot or serial number (packages/postgres-provider/src/stock-number-trace.ts); it does not step from a part to what was made of it, though the data is there (platform.stock_finishes, the record goods were used for). A place can be marked as quarantine: then its stock is not "available", but posting does NOT refuse to ship from it (ADR-0069, decision 4). Every way out asks already whether a lot is expired (packages/postgres-provider/src/stock-lot-expiry.ts): the example to follow.
BUILD
A. **The trace, both ways,** through any record that took numbers and finished numbers, over as many steps as there are (loops and size limited, said when cut): from one bad lot to all that was made of it and every partner who got it, with quantities and papers; and from a finished one back to every lot in it and who delivered it. Goods without a number that went in are named as "not followed". As a list a company can filter, print and hold against. What a person may not see stays "hidden", counted.
B. **The hold:** a hold with a reason on one lot, one number, or a place, wherever it lies. EVERY way out and every use obeys: ship, issue, transfer, finish, hand over, count, return to supplier (that one a company may allow). It is asked in the database in the same transaction, so two people at once cannot slip through. What is held is not "available" and is shown as held. From the trace one press holds all lots in it. Release with a reason; history shows both. A place marked as quarantine today: say how it becomes a hold without changing what a company agreed to, and change ADR-0069 openly.
   Who may hold and who may release are two rights a company ticks, off by default: list them for the owner.
DONE WHEN: a bad lot in three finished things sold to two partners is found from both ends; held, nothing of it can leave by any way; released, it can. Two sessions at once. A second company with the same lot number is untouched.

THE READ OF THE DESIGN: REVISE at 0b17f62dc (29 December, 02:15Z). Full text: `git show origin/claude/review-LOT-TRACE-1-design`. The direction is right. Take all seven cures and all "take along" with their tests; write them into the design in short words and build. NO second read of the design; the read of the code asks for each by its test. RULINGS:
- Collecting a recalled lot: a person who may hold stock MAY move goods inside the company that are still held where they arrive (held by number, or into a held place). This changes what this brief said about transfers. The review of the move names the hold. Nothing else may take held goods.
- An assistant or automation: this packet writes no "never" of its own for them. The owner said on 28 December that limits come from the company; the platform's general answer for them holds here as elsewhere, and every press still needs the yes it needs today. Say it so in the owner's list.
- 4. Every figure of free stock is named in the record with the way it learns of a hold. For the compiled list engine: cure it, if one shared place does it for all; else the figure says beside it that held stock is not taken off, and the record says what the cure would cost. The buying list and the plan for made parts must be right, not only worded: they decide what is ordered.
- Quarantine stays as it is, "Marked, not held", with both sentences the read proposes (page of the place, review of a shipment). They are ready with this packet, not behind the closed part.
- A corrected hand-over time of a held unit: refused, in words.
Then CODE FINAL LOT-TRACE-1 when the gates of what you touched are green.


## THE CODE READ, 29 December: REVISE at 0a76e755b, four small cures (claude/review-LOT-TRACE-1-code). The stop is sound: no way out passes it.
1. A long trace is cut without a word and then held as "everything found" (`stock-trace.ts` 138, 261 to 280, 369): count before filtering, set `cut` in both callers. BETTER where it is cheap: read on in portions until the 2,000 rows of the trace are full, so that one lot in 300 jobs of 14 parts is found whole. A cut trace says it above the rows, in the file, to the assistant and in the review of the hold, and is never held as the whole. Test with that example.
2. The buying list and the plan for made parts buy too little when the held number was reserved (`held-stock.ts` 334): the whole held number comes off the stock and its reservations out of `reservedElsewhereSql`. Test: X 6 held with 4 reserved, Y 4: usable 4, suggested 20.
3. RULING: a customer who had the goods and gave all of them back is a ROW of the trace, "had 4, all came back on 3 December", after those who still have some; the same for a part that came back. A recall must be able to call them. The sentence above the rows counts them.
4. The two missing tests: a row "also came in" or "maybe", and a trace that changes between the review and the yes.
The eight small points of the read, those that take minutes. In the owner's table: a role given for all companies counts in all of them; the reason is read by everybody who tries to take the goods, and the page where it is typed says so.
Push CODE FINAL AGAIN LOT-TRACE-1; the same reader looks at these alone.
OF THE SMALL ONES these three are needed too: an order whose reserved lot is held says so on its own page and list ("6 of 10 are on hold"), since it reads as covered today; a corrected hand-over time makes no "came back" that never was; the review of a hold says when an own company got some of the goods.
