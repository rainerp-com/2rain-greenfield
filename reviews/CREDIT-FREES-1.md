Verdict: REVISE
cdf8778b0aa2a99c60dc54f3f2cc56704f7bf560

Design read of `docs/execution/packets/CREDIT-FREES-1.md`, with migration 0327 and the executor on the branch. By reading only: nothing was run. Two findings block. The rest are rulings: build them, no question goes back. Prices are 90.00 a day, 330.00 a week, 840.00 for 28 days.

## The core stands
One mark (`released_at`) for a void and for a credit "billed again", Void's question and words, the exact lines in what is confirmed, "stays billed" when nobody is asked. This is general (hire, hours, deliveries, shares), adds no right and is no second way. What was freed (`open_item_freed_lines`) is told apart from what was never billed. A part credit frees nothing: right.

## Blocking

**B1. Two credits voided one after the other bill the same days twice.**
Hire 1 to 3 June, 270.00.
1. B-1 270.00 is issued. C-1 credits it whole, "Bill it again".
2. B-2 270.00 is issued. C-2 credits it whole, "Bill it again". Nothing is billed now.
3. Void C-1: allowed, no live bill stands. B-1 counts as billed again.
4. Void C-2: allowed too. `open_item_freed_billed` looks only at bills with `n.supplied_at > f.freed_at`. B-1's line was supplied before C-2 freed anything, so it is not seen.
Result: B-1 and B-2 both stand, 540.00 for 270.00 of time. No index stops it: 0082 covers only drafts, 0159 only `consume_once`, and rent lines are not that. Clocked time can do the same when B-2 gathered one more entry, because its key then differs, and `open_item_time_taken_back` runs on INSERT only.
Ruling: a take-back asks whether ANY other live line, draft or issued, bills the same work, whenever it was supplied, also one that another void took back. It refuses and names that bill.
- "The same work" is: rent, the same record, component and days (`covers`, or the occurrence); hours, a shared entry; goods, the quantity rule you have.
- Do not only drop the time condition. A hire with June and July billed, where June was credited, freed and never billed again, must still let June's credit be voided while July stands.
- Red tests on PostgreSQL: the four steps above (step 4 refused, 270.00 stands); the same with hours and one entry more; June and July as just said (accepted).

**B2. The locks are not in the design, and the code takes two of them in the reverse order.**
Void of a credit takes the origin keys (`open_item_credit_billed_since`) and then the header of the draft bill (`FOR NO KEY UPDATE OF h`). Issue takes that draft's header first and the origin keys after it (`open_item_mark_supplied`).
Example: 10 parts at 20.00, 200.00, credited whole and billed again on draft D-2. One person issues D-2 (holds its header, waits for the key) while another voids the credit (holds the key, waits for the header). PostgreSQL ends one of them with 40P01, and it can be the Issue, which was right.
Ruling: write the order in the record, and keep it in both presses (Issue of a credit that frees, Void of a credit that takes back):
1. coverage rows, the order's first, then its units by ID; then bookings, where they are needed;
2. company and customer turns;
3. document rows (credit, its invoice, the draft bills) by ID;
4. origin keys, last.
Find the draft bills without a lock, lock them, take the keys, then read once more; if another draft appeared, refuse with "open it again". Today coverage comes after the credit's own row: move it to the front, as `lockUnusedTimeRecord` does. Test with two connections: Issue of D-2 beside Void of the credit, both orders; one is refused in words, none with 40P01.

## Rulings to build
1. **B-2 voided with "Do not bill it again" keeps its claim.** Void of C-1 is then refused with "Void that bill first", and it is void already. Say the way out: "Bill it again" on B-2, then void the credit. Test.
2. **Part credits that add up.** 60.00 (price too high), then 210.00 with "Bill it again": the line is whole, and the next press bills 270.00, not 210.00. The result follows from the answer. The question must show 270.00 and that 60.00 of it was credited before. Test: 270.00 due once, never 210.00 and 270.00.
3. **Part when read, whole when issued.** A second person issues the other part in between: the first person was never asked. Refuse with "open it again", as for any changed `dueLines`; do not leave it silently billed.
4. **Time not used, then the rest by hand.** 1,000.00 ahead for 28 days, back after 10; 300.00 by the button, 700.00 by hand, whole, "Bill it again": the next press bills 700.00, not 1,000.00. Test.
5. **A corrected line.** 182.00 credited whole and freed while a difference of 91.00 for the same hours stands: 182.00 is due again, the 91.00 stays. Test.
6. **Void of a credit after a LATER period was billed.** Allowed when the days differ (B1's rule).
7. **Shares** go back last first, as you do. With an agreed deposit: 40 % of 10,000.00 with deposit 1,000.00 takes 400.00 of the deposit. Credited whole and billed again, the new bill proposes 400.00 again. Test that the 400.00 used on the credited bill and the 400.00 on the new one do not together take 800.00; if they can, say on the new bill that it was used before.

## Books: nothing new, one test each
By reading, the credit's own entry handles these and the mark changes none of them. Freeing after the entry (your last commit) is right. Test together, credit then bill again: income by day over two months, sales tax (once net), and the job's total (270.00, not 540.00 and not 0.00).

## Filed
- Migration 0327 is also taken by RHYTHM-CUSTOMER-1; whoever joins second renumbers.
