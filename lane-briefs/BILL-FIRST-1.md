RULE ZERO COMES FIRST: GENERAL BLOCKS ONLY, NEVER A HAND-MADE PAGE. `git show origin/claude/lane-briefs:lane-briefs/RULE-ZERO.md`. It wins over this brief.
YOUR ID: BILL-FIRST-1
THE PAPER THAT COMES FIRST DECIDES THE WAY: receiving goods and issuing a supplier's bill become ordinary steps of a chain, and an order is no longer compulsory.
THE OWNER, 28 December 2026: "there should be enough customization space using blocks, customer code and engines that any flexibility needed by companies (for example a company that doesn't do three way matching and just uses supplier bills to retroactively create po and receive item) can be accounted for". Critical: money, stock, rights.

BASE: branch packet/BILL-FIRST-1 from origin/packet/BATCH-286 at 3a11c645a. Merge packet/BATCH-286 again when its record says BUILT, later origin/main; never rebase. Migration number provisional (0410); whoever joins you renumbers by the scripts.
READ FIRST: in lane-briefs RULE-ZERO.md, OWNER-RULES-1225.md, CI-RULES-1227.md, "INSTALLS" and "POSTGRES IN THE SANDBOX" of FIELD-MEANING-1.md. In the tree AGENTS.md, docs/architecture/posting-kernel-guarantees.md, docs/design-notes/BILL-CLAIM.md, ADR-0093, the records of BILL-PRICE-1, BILL-CONTROL-1, BUTTON-ACTS-1 and -2.

THE EXAMPLE THAT MUST WORK (by clicking, set up in Customize only): 10 filters at 12.00 came on 10 December without an order. On 14 December the supplier's bill of 120.00 is entered. One press, one review, one yes: the purchase order, the arrival dated 10 December and the match stand. Books: 10 Dec stock 120.00 / costs owed without a bill 120.00; 14 Dec costs owed without a bill 120.00 / payable 120.00. Never twice, also when two people press at once, the answer is lost, or the same paper is entered again.

WHAT STANDS TODAY (read in the code, not run; prove each by a test before you build on it)
- A record "Supplier paper" of the company's own, "Make a record from this" to the order, from the order to the arrival, from the arrival to the bill: works by the rules, in several presses.
- Receiving can never be a step ("never a receipt", linked-step.ts:1265), nor issuing a supplier's bill. A day is not copied: the button puts in now. A bill line for goods must point to a receipt line (apply/open-item-posting.ts:36-76).
- A receipt without an order books, but its bill is refused: the comparison wants exactly one order line behind each receipt line (0348_bill_price.sql:174, 0181_bill_issue_exact.sql:38-127; 0375_line_accounts.sql:181-185). The debt would stand for ever.
- Days back: 7, fixed in apps/api/src/composition-root.ts:170; the engine takes 0 to 3,650 (conformance.ts:4607-4630).

BUILD, in this order
1. A company sets its own limit for days back, for all or for one record type, in Customize; 7 stays when nothing is chosen. The closed month stays the wall. Who presses still needs the right.
2. The order side of the comparison is optional, chosen per kind of bill: "against the order and the arrival" (as today), "against the arrival only". Without an order the arrival's own price stands in for the ordered one, and the price difference rule goes on working from it. A receipt with an order still compares with it.
3. "Receive" and "issue this paper" are steps of the existing chain, on a record an earlier step made or one that exists, on any record type that receives or posts (also a transfer, a return, a rental unit coming in). A step may copy a day from a field. All in one transaction or nothing; one review shows every record, every movement of stock and every entry that will stand; one yes by a person who holds each right that the steps need, asked again in the database. An approval that a step would need (a limit on the bill) stops the chain before anything is written, and says whose yes is missing. Nothing runs without a person's yes; the assistant and a company's own code may only propose it.
4. Two set-ups as ready-made customizations a company takes, changes or leaves (data, no page): "The bill comes first" (order, arrival and match behind it) and "No orders" (bill to arrival). The same with other names on a type no code names.
OUT: tax that is not claimed back inside the cost of goods, freight on the goods' own bill, goods on the way as an account, consignment. Write down where they would join.

RIGHTS: no new role and no wider right. If a database function needs a grant, stop at the design and list it with one plain sentence each: the owner says yes first.
WAY OF WORKING: a design of at most 120 lines first (docs/execution/packets/BILL-FIRST-1.md, Status: DESIGN): what the chain promises, locks and their order, what a lost answer does, every refusal in words, the review page, the grants, and what the four proofs above showed. Push it with a first line "DESIGN READY BILL-FIRST-1" and go on with part 1 while it is read. Then build, red first, with controls only for money, stock, rights and company separation. "CODE FINAL BILL-FIRST-1" when the gates of what you touched are green.

THE READ OF THE DESIGN: REVISE at 91ca5daa0 (28 December, 21:12Z). The full text: `git show origin/claude/review-BILL-FIRST-1-design` (the review file on that branch). The approach is right. All eight points and all "take along" are taken with the cures the review names. Rulings where it left a choice:
- 1. The day of the paper as it is where no item moved since; on a day with movements the moment right after the item's last one. If an item moved on a later day, the arrival cannot stand on the paper's day: the review says so before the yes, names the item and the earliest day that works, and offers that day; the person's yes covers the later day, and the paper keeps its own. So the paper is never locked out. The cost rule itself is not changed.
- 3. The movement ids stand on the claim before the writer runs; none found is a refusal. If that needs a new column, say it in the list for the owner.
- 5. In a list, an arrival whose entry would be held is refused, with the month or the missing account by name.
- 6. Both: the refusal names the way by hand, and the company may choose that the list ends at the drafted bill, which then waits for its yes and is issued by its own button. The ready-made sets keep the buttons; one test walks each way to the end.
- 7. Goods that came alone can be sent back alone (2 of 10, 24.00), capped by the arrival. It is part of this lane: "No orders" is not finished without it.
- 8. As the review says; the control names the price.
- "Days back" for all reaches documents that bring goods in or send them back, nothing else. The number the company chooses can only be chosen in Customize by who may change the design.
- "The same paper twice" sees all papers of that company and type, also those the person may not read, and then says only "Another one is Booked already". If this needs a function of its own, it is a new one: name it, its narrowest reach (yes or no) and its right for the owner, and build it only after the yes.
- After a void of the bill the ready-made sets let the paper leave Booked.
Go on with part 1 (days back) and part 2 (the arrival alone, with sending back). Write the design again (at most 150 lines) with the list of every function you state again, one plain sentence each. Push "DESIGN READY AGAIN BILL-FIRST-1". The same reader reads only the difference. No code of 3a to 3c before that.

THE SECOND READ OF THE DESIGN: ACCEPT at 40e96d095 (28 December). `git show origin/claude/review-BILL-FIRST-1-design-2`. No third read of the design. Two musts go into the design and the code, each with its test, and the read of the code asks for them:
1. "The same paper" counts several stages (Booked, Bill void, By hand), and after a void the arrival that stands makes the next bill, so nothing comes into stock a second time (10 filters, never 20). A paper of 6,000.00 done by hand cannot be entered twice either.
2. A held arrival is refused in a list where it is truly held: `stock_book_document_v7` (0301), not `stock_books_receive_whole` (0261).
The smaller ones under "take along" as the review says. Part 1 is right as code. Build 2, 3a, 3b, 3c and 4 now. No yes of the owner is needed for what the design lists; anything beyond it is.

THE CHECK AT THE END OF THE TRANSACTION (28 December): build it, in the TIGHTER form of `git show origin/claude/review-BILL-FIRST-1-same-press`: every stock entry of the transaction is a document's arrival, of the same company, written by this very transaction, and EVERY costed line of it is settled by this bill; it reads the settlements, not the names in `movements`. Restate the function with SECURITY DEFINER (0181 set it by ALTER; a plain CREATE OR REPLACE drops it) and check its owner and grants afterwards. All the tests the review names: those that turn red without the condition, and the two that must pass (6 of 10; void, then bill again). It is told to the owner in one sentence; it needs no wait. Put the sentence among what the owner should know, and take the question off the top of the record.


## THE CODE READ, 29 December: REVISE at fc5f3327b, one cure, then done
The whole read: claude/review-BILL-FIRST-1-code. Money and stock: no fault.
1. (B1, rights) `same-record.ts`: the refusal names the other record only if it passes the own-records rule for the person who presses (`ownRecordsFor` + `isOwnRecord`), beside the questions already asked; otherwise "Another one is Booked already." The refusal itself stays. One PostgreSQL test with a role that sees only its own papers, on a made-up type, and the unit test that set the title to null itself goes through the real way.
2. `module-runtime-interpreter.ts`: "who waits now" is asked again also when nobody waited at first (drop `&& hosts.length`).
3. `copy-day.ts`: cast the other side, so the join on stock movements uses its index.
Push CODE FINAL AGAIN BILL-FIRST-1. Do not merge anything: it joins after batch 287 together with TAX-IN-COST-1 and MADE-COST-1.
