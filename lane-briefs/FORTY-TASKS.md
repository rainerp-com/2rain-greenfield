# Forty everyday tasks

One month at a company with three shops: rental, repair and fabrication. It starts blank and ends with closed books. A real owner and staff do everything in the real sign-in.

Written 2026-12-23 against the joined branch BATCH-263 (`088454c485`), which is not on main yet. Nothing was run. The amounts were added up by a script: every entry is even, and the end figures follow from the forty tasks.

**21 of 40 can be tried today; 19 wait.** Of the 21, 14 are made of steps that a test already clicks in the real sign-in, with other names and amounts and not in one run. For 7 the parts are there, but I found no such click test.

| Shop | Tasks | Can be tried today | Wait |
|---|---|---|---|
| Rental | 10 | 6 | 4 |
| Repair | 10 | 6 | 4 |
| Fabrication | 10 | 4 | 6 |
| Shared | 10 | 5 | 5 |

Each shop has 10 tasks of its own. The 10 shared ones (books, buying, stock, people) serve all three; spread evenly, that is about 13 per shop.

## Rules of the run

- **People.** Nora Vale owns the company. Theo Marsh runs the hire desk, Ilse Crane is the technician, Omar Pike runs the shop floor, Priya Holt does the office. All names are invented.
- **Money.** One currency, no sales tax. Tax waits for the owner's decision.
- **Accounts.** The starter chart, with 1000 switched off, because a refund needs one single cash account today. Account 5200, Stock differences, is an assumption until the owner chooses.
- **Time.** Day 1 to day 31 of one month; times are the company's own. The program refuses stock that is typed in more than 7 days late, so the month is lived day by day or the test's clock is moved. A person cannot type it all in on day 31.
- **Passed** means: the amounts, the stock and the entries are exactly these, then the undo gives back the amounts and the stock from before (the entries stay readable), and then the task is done once more so that the next one can start.
- **Stock accounts.** Each design that moves stock needs its accounts chosen once, after it goes live (tasks 2, 7 and 25).
- **The rental units** are equipment in the books and a bookable list for the desk. They are not stock.
- **State.** "Today, clicked" = a test clicks these steps in the real sign-in. "Today, not proven" = every page is there, this use was not clicked. "Waits" = names the part. Part and question numbers are those of `EVERYDAY-MAP.md`.

## Overview

| # | Day | Shop | Task | State |
|---|---|---|---|---|
| 1 | 1 | Shared | Open the books | Today, not proven |
| 2 | 1 | Shared | Install buying, stock and selling | Today, clicked |
| 3 | 1 | Shared | Give people their work | Today, clicked |
| 4 | 1 | Shared | Bring in the old customer list | Waits |
| 5 | 1 | Rental | Buy two loaders and put them in use | Today, not proven |
| 6 | 1 | Rental | Set up hires and their prices | Today, clicked |
| 7 | 1 | Repair | Set up repair jobs | Today, clicked |
| 8 | 2 | Shared | Pay the rent and a year of insurance | Waits |
| 9 | 2 | Rental | Quote, approve, sign and book a hire | Today, clicked |
| 10 | 3 | Rental | Take a deposit | Today, clicked |
| 11 | 3 | Fabrication | Turn a quote into an order with one press | Waits |
| 12 | 4 | Fabrication | See what 5 frames need | Waits |
| 13 | 4 | Fabrication | Ask for the goods and have it approved | Today, not proven |
| 14 | 5 | Rental | Take the loader back, bill it, settle the deposit | Today, clicked |
| 15 | 6 | Repair | Take a generator in, with photos | Waits |
| 16 | 7 | Fabrication | Order the bars and kits, receive in two parts | Today, clicked |
| 17 | 8 | Repair | Order pumps for one job | Today, clicked |
| 18 | 8 | Rental | The driver delivers a loader | Waits |
| 19 | 9 | Repair | Clock the work | Today, clicked |
| 20 | 10 | Repair | Take parts and put one back | Today, clicked |
| 21 | 10 | Repair | A large estimate needs the owner | Waits |
| 22 | 10 | Fabrication | Add the freight, match the bill, pay | Today, clicked |
| 23 | 11 | Rental | No rent while the loader is down | Waits |
| 24 | 12 | Repair | Bill the repair and get paid | Today, clicked |
| 25 | 12 | Fabrication | Take material to the work order | Today, not proven |
| 26 | 15 | Repair | Enter a forgotten hour and bill the hours | Waits |
| 27 | 16 | Repair | Know that a service is due | Waits |
| 28 | 17 | Rental | Bill a long hire when the 28-day price is reached | Today, clicked |
| 29 | 18 | Repair | A complaint, a credit, money back | Today, not proven |
| 30 | 19 | Shared | A bill that is higher than the order | Waits |
| 31 | 20 | Rental | A monthly bill that prepares itself and goes by email | Waits |
| 32 | 20 | Fabrication | Bill part of a project | Waits |
| 33 | 24 | Fabrication | Finish the frames into stock | Waits |
| 34 | 25 | Fabrication | Ship in two parts and bill | Waits |
| 35 | 29 | Fabrication | Use one frame ourselves | Waits |
| 36 | 30 | Shared | Count the store | Waits |
| 37 | 31 | Rental | What each machine earned | Waits |
| 38 | 31 | Shared | Budget against what happened | Waits |
| 39 | 31 | Shared | Bank the money and match the statement | Today, not proven |
| 40 | 31 | Shared | Close the month | Today, not proven |

## The tasks

### 1. Open the books

Day 1. Shared. Books. **Today, not proven.**

- **Who:** Nora. **First:** nothing; a blank company.
- **Do:** Start the books on day 1. Take the starter chart. Switch account 1000 off. Add 1200 Inventory, 1590 Accumulated depreciation, 6200 Depreciation. Post one journal: the owner puts 60,000.00 into the bank.
- **Expect:** Bank 60,000.00, owner equity 60,000.00. The trial balance is even at 60,000.00.
- **Undo:** Reverse the journal: both back to 0.00, two entries stay readable.
- **State:** Books start and chart are clicked in every owner journey; this opening journal is not.

### 2. Install buying, stock and selling

Day 1. Shared. Buy, stock, sell. **Today, clicked.**

- **Who:** Nora. **First:** task 1.
- **Do:** Install the ready-made app in its six steps, one approval each. Add the location Main store and the items Steel bar, Hinge kit, Fuel pump and Oil filter. Choose the stock accounts: 1200, 2400 and 5000.
- **Expect:** Six kinds of record are live. Every item: 0 on hand. No entry in the books.
- **Undo:** An item that was never used can be archived. A live design cannot be taken out by the owner; that is a known gap.
- **State:** The app is clicked in full by `starter-install`; its items were others.

### 3. Give people their work

Day 1. Shared. Control. **Today, clicked.**

- **Who:** Nora. **First:** task 2.
- **Do:** Invite Ilse (technician), Theo (desk), Omar (shop floor) and Priya (office), each with a role. Ilse may clock time and confirm parts, and may not read invoices.
- **Expect:** Each signs in with a passkey. Ilse has no invoice list, and an invoice opened by its address is refused. She reads item and customer names.
- **Undo:** Take the role away: her next page is refused.
- **State:** Clicked for one technician; four people at once is not. Rights to files and to reports cannot be given yet, see 15 and 37.

### 4. Bring in the old customer list

Day 1. Shared. Control: data import. **Waits.**

- **Who:** Priya. **First:** task 2.
- **Do:** Import a file with 12 customers. Row 7 has no name; row 11 is the same as row 3.
- **Expect:** 10 customers made, row 7 refused with the reason, row 11 named as a double. No entry in the books.
- **Undo:** Undo the import: the 10 go, unless one was used, and that one is named.
- **State:** Waits for AI-IMPORT-S1 (built on its branch, second review round open). Until then: type them in. The treatment of doubles and the undo are what a person needs; I did not prove that the branch does both.

### 5. Buy two loaders and put them in use

Day 1. Rental. Books: fixed assets. **Today, not proven.**

- **Who:** Nora. **First:** task 1.
- **Do:** Enter one supplier bill with two lines of 14,400.00 on Equipment. Pay it on day 2. Put L-1 and L-2 in service from day 1, 48 months, nothing left over at the end.
- **Expect:** Equipment 28,800.00, payable 0.00, bank 31,200.00. The register shows two machines at 14,400.00.
- **Undo:** Take a machine back out of service while it has no depreciation; void the payment, then the bill: bank 60,000.00.
- **State:** The bill form and the register are each proven; not one after the other in the real sign-in.

### 6. Set up hires and their prices

Day 1. Rental. Sell. **Today, clicked.**

- **Who:** Nora. **First:** task 2.
- **Do:** Design a list of machines and a Hire that books one machine for a time, with the stages Quote, Approved and Contract, an approval and a contract to sign. Price: 120.00 a day, 480.00 a week, 1,200.00 for 28 days; a fixed fee of 30.00 once.
- **Expect:** After one approval per design: L-1 and L-2 on the machine list, both free. No entry.
- **Undo:** Before approval: withdraw the request. After it: change the price from a day on; older hires keep theirs.
- **State:** Every box is clicked, in separate journeys. All of them in one company was never tried.

### 7. Set up repair jobs

Day 1. Repair. Sell, stock. **Today, clicked.**

- **Who:** Nora. **First:** task 2.
- **Do:** Design a Job: customer, unit, story, work lines, clock in and out, parts from stock at cost, some parts may come back, and a customer invoice.
- **Expect:** Jobs in the menu; a new job is Draft, then Open, then Closed. No entry.
- **Undo:** Withdraw the request before approval.
- **State:** The part that comes back is clicked in its own journey.

### 8. Pay the rent and a year of insurance

Day 2. Shared. Books: prepaid. **Waits.**

- **Who:** Priya. **First:** task 1.
- **Do:** Enter and pay two bills: yard rent 850.00 for this month, insurance 1,440.00 for 12 months from day 1. Let the insurance be spread over its months.
- **Expect:** Rent cost 850.00. Insurance this month 120.00, still prepaid 1,320.00. Bank down 2,290.00.
- **Undo:** Take back this month's share: prepaid 1,440.00 again. Void payment and bill: bank as before.
- **State:** The two bills can be entered today. Waits for part 9, prepaid costs spread over months; until then the 120.00 is a journal by hand.

### 9. Quote, approve, sign and book a hire

Day 2. Rental. Sell. **Today, clicked.**

- **Who:** Theo, Nora. **First:** task 6.
- **Do:** Quote Aldo Reyes the loader L-1 from day 3, 09:00 to day 5, 09:00. Nora approves. Aldo reads and signs on his own screen. Book it. Then try the same machine for day 4 for somebody else.
- **Expect:** Agreed amount 270.00 (2 x 120.00 + 30.00). The quote books nothing; the contract does. The second booking is refused and names the machine. No entry.
- **Undo:** Go back to Quote before signing. Cancel after booking: L-1 is free again.
- **State:** Clicked in two journeys, by the owner. Theo's own role was not used.

### 10. Take a deposit

Day 3. Rental. Sell: money. **Today, clicked.**

- **Who:** Theo. **First:** task 9.
- **Do:** Take 400.00 from Aldo and hold it against the hire. Hand over L-1 at 09:00.
- **Expect:** Undeposited funds 400.00, customer deposits 400.00, income 0.00. L-1 reads as out.
- **Undo:** Release the hold and void the receipt: both 0.00.
- **State:** Clicked with other amounts.

### 11. Turn a quote into an order with one press

Day 3. Fabrication. Sell. **Waits.**

- **Who:** Omar. **First:** task 2.
- **Do:** Quote Delmar Gates 4 frames at 310.00. Press Make order; it takes over customer and lines.
- **Expect:** Order of 1,240.00 for 4 frames, linked to the quote. A second press makes no second order. No entry.
- **Undo:** Cancel the order: the quote can be ordered again.
- **State:** The button works in the demo. Waits for the full change list in the real sign-in (SIGNIN-KINDS-1, SIGNIN-PAGE-1). Today: type the order again.

### 12. See what 5 frames need

Day 4. Fabrication. Making. **Waits.**

- **Who:** Omar. **First:** tasks 2, 11.
- **Do:** Give the frame a parts list: 4 steel bars and 1 hinge kit. Make a work order for 5 (4 sold, 1 for our own use) and read what is missing.
- **Expect:** Needed: 20 bars and 5 kits. On hand 0, so 20 and 5 are missing. No entry.
- **Undo:** Change 5 to 4: 16 and 4. Cancel the work order: nothing needed.
- **State:** Lines from a parts list work in the demo and wait for the same opening as 11. One page with needed, on hand and missing waits for part 12, plan for made parts.

### 13. Ask for the goods and have it approved

Day 4. Fabrication. Buy: request, control. **Today, not proven.**

- **Who:** Omar, Nora. **First:** tasks 2, 3.
- **Do:** Omar makes a request for 24 bars at 14.00 and 6 kits at 22.00 and asks for approval. Nora approves.
- **Expect:** Request of 468.00 (336.00 + 132.00). Omar is not offered Approve. No stock, no entry.
- **Undo:** Nora refuses with a reason, Omar changes it and asks again.
- **State:** Approval of a move is clicked by two people on another record. A request is a record made with the open form.

### 14. Take the loader back, bill it, settle the deposit

Day 5. Rental. Sell: money. **Today, clicked.**

- **Who:** Theo. **First:** task 10.
- **Do:** Return L-1 at 09:00. Generate the invoice and issue it. Use the deposit for it and give the rest back.
- **Expect:** Invoice 270.00, paid 270.00 from the deposit, 130.00 given back from the bank. Deposit 0.00, Aldo owes 0.00. Income 270.00.
- **Undo:** Void the refund, take the use back, void the invoice: deposit 400.00 held again, income 0.00.
- **State:** Each step clicked; one press does the whole deposit only from an issued invoice.

### 15. Take a generator in, with photos

Day 6. Repair. Support, control. **Waits.**

- **Who:** Ilse. **First:** tasks 3, 7.
- **Do:** Open job J-1 for Casey Lund with the story "does not start". Add two photos.
- **Expect:** J-1 is Open, with a story and 2 photos that the next person sees. No entry.
- **Undo:** Remove a photo: 1 left. Cancel the job.
- **State:** The job works today, and the owner can add photos. A technician cannot: the right to files cannot be given to a colleague (owner question 6).

### 16. Order the bars and kits, receive in two parts

Day 7. Fabrication. Buy, stock. **Today, clicked.**

- **Who:** Omar. **First:** tasks 2, 13.
- **Do:** Order 24 bars at 14.00 and 6 kits at 22.00. Receive 16 bars and 6 kits on day 7, and 8 bars on day 9.
- **Expect:** After day 7: 16 bars and 6 kits, worth 356.00; 8 bars still to come. After day 9: 24 and 6, worth 468.00; received and not billed 468.00.
- **Undo:** Take back the second arrival: 16 bars, 356.00, and 8 to come again.
- **State:** Clicked with other goods.

### 17. Order pumps for one job

Day 8. Repair. Buy, stock. **Today, clicked.**

- **Who:** Priya. **First:** tasks 7, 15 (the job; the photos are not needed).
- **Do:** From J-1, order 2 fuel pumps at 52.00. Receive them. Enter the bill and pay it.
- **Expect:** 2 pumps on hand, worth 104.00, and the order names J-1. Payable 0.00, bank down 104.00.
- **Undo:** Void payment, bill and arrival: 0 pumps, bank as before.
- **State:** Order for a record is clicked; bill and payment are clicked elsewhere.

### 18. The driver delivers a loader

Day 8. Rental. Sell. **Waits.**

- **Who:** Theo. **First:** task 6.
- **Do:** Hire H-3 for Tamsin Howe: L-1 from day 8, 09:00 to day 11, 09:00. The driver presses Delivered on the delivery job.
- **Expect:** After one yes: delivery done, L-1 out, the rent starts at 09:00. All three or none. No entry.
- **Undo:** Undo it on the booking: L-1 back in the yard, the delivery named.
- **State:** Waits for DELIVER-UNIT-1 (being built) and for the opening of linked steps in the real sign-in. Today: two presses, on the job and on the hire.

### 19. Clock the work

Day 9. Repair. Sell: time. **Today, clicked.**

- **Who:** Ilse. **First:** tasks 3, 7, 15 (the job).
- **Do:** Clock in on J-1 at 09:00 and out at 12:00, with a short note.
- **Expect:** One entry of 3.00 hours by Ilse with her note, on the job and in her own list. No entry in the books.
- **Undo:** None today: an entry cannot be corrected; see 26.
- **State:** Clicked with a clock time of seconds.

### 20. Take parts and put one back

Day 10. Repair. Stock. **Today, clicked.**

- **Who:** Ilse. **First:** tasks 17, 19.
- **Do:** Take 2 pumps to J-1. One is not needed: put 1 back.
- **Expect:** On hand 0, then 1. Cost on J-1 104.00, then 52.00. Inventory for pumps 52.00.
- **Undo:** Put the other one back too: 2 on hand, 104.00, cost 0.00.
- **State:** The full take is clicked by a technician, the part put back by an owner.

### 21. A large estimate needs the owner

Day 10. Repair. Control: approval by amount. **Waits.**

- **Who:** Priya, Nora. **First:** tasks 3, 7.
- **Do:** Rule: an estimate of 1,000.00 or more needs Nora; below that, Priya may decide. Enter estimates of 980.00 and 1,450.00.
- **Expect:** Priya approves 980.00. For 1,450.00 she is not offered it; Nora is. If 980.00 becomes 1,020.00, its approval falls away. No entry.
- **Undo:** Take the approval back before work starts.
- **State:** Waits for part 4, approval by amount and in steps. Today one role approves whatever the amount is.

### 22. Add the freight, match the bill, pay

Day 10. Fabrication. Buy: matching, stock value. **Today, clicked.**

- **Who:** Priya. **First:** task 16.
- **Do:** Bill the goods against what arrived: 468.00. Enter the carrier's bill of 23.40 and add it to the goods by value. Pay both.
- **Expect:** Freight 16.80 on the bars and 6.60 on the kits: a bar now costs 14.70, a kit 23.10. Inventory for the two 491.40. Received and not billed 0.00. Bank down 491.40.
- **Undo:** Undo the added cost: 14.00 and 22.00 again, 23.40 back in expenses. Void the payments and bills.
- **State:** On the joined branch BATCH-263, not on main yet. By value is described and tested; the click test used other amounts.

### 23. No rent while the loader is down

Day 11. Rental. Sell. **Waits.**

- **Who:** Theo. **First:** task 18.
- **Do:** L-1 broke on H-3 from day 9, 09:00 to day 10, 09:00. Write that on the hire. Return it on day 11, 09:00, bill it, take the cash.
- **Expect:** Invoice 270.00: 2 days at 120.00 and the fee of 30.00. Without the pause it would be 390.00. Undeposited funds up 270.00.
- **Undo:** Void the invoice and correct the pause to nothing: the next bill is 390.00.
- **State:** Waits for PAUSE-RENT-1 (being built).

### 24. Bill the repair and get paid

Day 12. Repair. Sell: money. **Today, clicked.**

- **Who:** Priya. **First:** tasks 19, 20.
- **Do:** Put 3 hours at 95.00 and 1 pump at 88.00 on J-1. Invoice, issue, and take the payment.
- **Expect:** Invoice 373.00 (285.00 + 88.00), paid. Undeposited funds up 373.00, Casey owes 0.00. The job shows parts cost 52.00.
- **Undo:** Void the payment and the invoice: owes 0.00, the job can be billed again.
- **State:** Clicked with other amounts. The labour amount is typed.

### 25. Take material to the work order

Day 12. Fabrication. Stock, making. **Today, not proven.**

- **Who:** Omar. **First:** tasks 16, 22; a work order, entered as an own record with lines.
- **Do:** Take 20 bars and 5 kits for the 5 frames.
- **Expect:** Cost on the work order 409.50 (294.00 + 115.50). Left: 4 bars, 58.80, and 1 kit, 23.10.
- **Undo:** Put all back: 24 bars and 6 kits, 491.40, cost 0.00.
- **State:** The same form as for jobs. Without the parts list (12) the numbers are typed.

### 26. Enter a forgotten hour and bill the hours

Day 15. Repair. Sell: time. **Waits.**

- **Who:** Ilse, Priya. **First:** task 7.
- **Do:** Ilse forgot to clock job J-2 for Ruben Oak. Enter 2.00 hours for day 14 with a reason. Press Bill time at 95.00.
- **Expect:** The entry says typed, by whom and why. Invoice 190.00, not paid. A second press adds nothing.
- **Undo:** Correct 2.00 to 1.50 before issue: 142.50. After issue: only by a credit.
- **State:** Waits for part 5, time entered or corrected by hand, and for the opening of the bill-time button in the real sign-in.

### 27. Know that a service is due

Day 16. Repair. Support. **Waits.**

- **Who:** Ilse. **First:** task 7.
- **Do:** Rule for the generator of Casey Lund: service each 250 hours. The meter read 1,000 at the last service. Enter 1,262.
- **Expect:** The list Due shows it, 12 hours over. After a service at 1,262 the next is due at 1,512. No entry.
- **Undo:** Correct the reading to 1,226: not due, 24 hours left.
- **State:** Built (SERVICE-DUE-1, on BATCH-263) for the demo. Waits for the opening in the real sign-in.

### 28. Bill a long hire when the 28-day price is reached

Day 17. Rental. Sell: money. **Today, clicked.**

- **Who:** Theo. **First:** task 6.
- **Do:** Hire H-2 for Brightwater Farm: L-2 out since day 2, 09:00, agreed to day 30, 09:00. Look at Ready to bill on day 16, 10:00 and on day 17, 10:00. Bill it. Payment on day 25.
- **Expect:** Day 16: not due (2 weeks and 1 day are 1,080.00). Day 17: due, 1,200.00 for the whole 28 days and 30.00 once: invoice 1,230.00. Back on day 28: nothing more and no credit.
- **Undo:** Void the invoice: it is offered again, once.
- **State:** Clicked with other prices and without the fee.

### 29. A complaint, a credit, money back

Day 18. Repair. Support cases, sell. **Today, not proven.**

- **Who:** Priya. **First:** tasks 24; a list Cases, made with the open form.
- **Do:** Open case C-1 for Casey Lund, link the job in its story, credit 45.00 of the labour, pay it back from the bank, close the case.
- **Expect:** Income from J-1 328.00. Casey owes 0.00. Bank down 45.00. The case reads Closed.
- **Undo:** Void the refund, then the credit: income 373.00. The case can be opened again if the design has that step.
- **State:** Credit and refund are clicked. A list of cases was never made as a test. A reminder when a case is too old waits for part 17.

### 30. A bill that is higher than the order

Day 19. Shared. Buy: matching. **Waits.**

- **Who:** Priya. **First:** task 2.
- **Do:** Receive 10 oil filters ordered at 8.00. The bill says 8.30 each.
- **Expect:** The page shows 80.00 received, 83.00 billed, 3.00 more. After a yes: 10 on hand at 80.00, price difference 3.00, payable 83.00.
- **Undo:** Void the bill: price difference 0.00, received and not billed 80.00.
- **State:** The arrival works today; the bill is refused. Waits for part 1 and the yes to use account 5100 for ordinary bills (owner question 2).

### 31. A monthly bill that prepares itself and goes by email

Day 20. Rental. Sell: repeating, email. **Waits.**

- **Who:** Theo. **First:** task 6.
- **Do:** Brightwater Farm rents a yard place for 160.00 each month, on day 20. Read the prepared draft, issue it, send it by email.
- **Expect:** One draft of 160.00 on day 20, with its rule and period. After a yes it is issued, and the email with the bill waits or is sent, once. Brightwater owes 160.00.
- **Undo:** Before the yes: remove the draft; it is not made again for this month. After: void.
- **State:** Waits for REPEAT-BILL-1 and SEND-MAIL-1 (both being built), the yes to scheduled work, and an email service.

### 32. Bill part of a project

Day 20. Fabrication. Projects. **Waits.**

- **Who:** Nora. **First:** task 2.
- **Do:** Project Canopy for Elm Yard, agreed 5,000.00, with the phases Design and Build. Bill 30 % now.
- **Expect:** Invoice 1,500.00. The project shows 30 % billed, 3,500.00 to go. A bill for 80 % more is refused.
- **Undo:** Void it: 0 % billed, 5,000.00 to go.
- **State:** Billing by percent works in the demo and waits for the opening. "Billed so far" waits for part 14, totals over records made from this one.

### 33. Finish the frames into stock

Day 24. Fabrication. Making. **Waits.**

- **Who:** Omar. **First:** tasks 25; the frame as an item with serial numbers.
- **Do:** Enter the bill for galvanising, 75.00, on the work order. Press Finish for 5, serial numbers F-001 to F-005.
- **Expect:** 5 frames on hand at 96.90 each, 484.50 in all (409.50 + 75.00). Cost of the work order 0.00. Payable 75.00.
- **Undo:** Undo the finish: 0 frames, 484.50 back on the work order.
- **State:** Waits for MAKE-STOCK-1 (being built). The accounts shown follow today's: cost goes to 5000 and 6000 first and comes back. Own hours are left out: owner question 3.

### 34. Ship in two parts and bill

Day 25. Fabrication. Sell: part shipments. **Waits.**

- **Who:** Omar. **First:** tasks 11, 33.
- **Do:** Ship F-001 to F-003 on day 25 and F-004 on day 27. Bill what went out.
- **Expect:** After day 25: 2 on hand, 1 still owed. After day 27: 1 on hand, 0 owed. Invoice 1,240.00. Cost of sales 387.60. Delmar Gates owes 1,240.00.
- **Undo:** One frame comes back: 2 on hand, 96.90 back in stock, credit 310.00.
- **State:** Shipping and billing in parts are clicked today with bought goods. Waits only for the frames of 33.

### 35. Use one frame ourselves

Day 29. Fabrication. Making, fixed assets. **Waits.**

- **Who:** Nora. **First:** task 33.
- **Do:** Move frame F-005 from stock to our own equipment, in service from the first day of next month, 24 months.
- **Expect:** Frames on hand 0. Equipment up 96.90. No depreciation this month, 4.04 next month (96.90 / 24 = 4.0375, rounded).
- **Undo:** Move it back before the first depreciation: 1 frame at 96.90.
- **State:** Waits for part 11, a made or bought item becomes own equipment (owner question 4).

### 36. Count the store

Day 30. Shared. Stock: counts. **Waits.**

- **Who:** Omar, Nora. **First:** tasks 16, 25.
- **Do:** Count: 4 bars, 0 kits, 1 pump, 10 filters. The program expected 1 kit. Give the reason Lost. Nora approves.
- **Expect:** Difference 1 kit, 23.10. Kits on hand 0. Stock differences 23.10. The others: no change.
- **Undo:** Post the opposite count: 1 kit, 23.10.
- **State:** Counts work only in a company without stock in its books. Waits for OWNER-COUNT-1 (stopped on its branch) and the account (owner question 1).

### 37. What each machine earned

Day 31. Rental. Reports, charts. **Waits.**

- **Who:** Nora. **First:** tasks 14, 23, 28.
- **Do:** Report: hire income of this month by machine, with a chart. Open a figure to see its invoices.
- **Expect:** L-1 540.00 (270.00 + 270.00), L-2 1,230.00, together 1,770.00. The yard place, 160.00, is not in it.
- **Undo:** Nothing to undo; a report changes nothing.
- **State:** Reports work in the demo. Waits for the opening, the right to report figures (owner question 5) and part 15, charts.

### 38. Budget against what happened

Day 31. Shared. Books: budget. **Waits.**

- **Who:** Nora. **First:** task 1.
- **Do:** Budget for the month, entered on day 1: income 5,500.00, cost of sales 500.00, operating expenses 1,000.00. Compare.
- **Expect:** Income 5,188.00 against 5,500.00: 312.00 less. Cost of sales with differences 465.70 against 500.00: 34.30 less. Operating expenses with fee and depreciation 1,584.50 against 1,000.00: 584.50 more. Result 3,137.80 against 4,000.00: 862.20 less. The bank fee of 39 and the depreciation of 40 must be in first.
- **Undo:** Change a budget line: only the comparison changes, never the books.
- **State:** Budget records are built on BUDGET-1 (stopped, not merged). Waits for that and part 10, the comparison.

### 39. Bank the money and match the statement

Day 31. Shared. Books: bank. **Today, not proven.**

- **Who:** Priya prepares, Nora presses. **First:** tasks 5, 8, 10, 14, 17, 22, 23, 24, 28, 29.
- **Do:** Bank the waiting receipts on day 15 and on day 26. Paste the bank's file for the month, match every line, post the fee of 14.50, complete.
- **Expect:** Deposits 1,043.00 (400.00 + 270.00 + 373.00) and 1,230.00. Undeposited funds 0.00. Statement end = books = 30,398.10. Without the waiting tasks: deposits 773.00 and 1,230.00, end 32,418.10.
- **Undo:** Reopen the month's match with a reason; undo the fee: 14.50 back. Complete again.
- **State:** Banking the receipts is clicked on staff pages; matching is proven on the same program, but I found no click test of it in the real sign-in. Only the owner has this right.

### 40. Close the month

Day 31. Shared. Books: close, reports. **Today, not proven.**

- **Who:** Nora. **First:** all before.
- **Do:** Run depreciation. Compare who owes what with the books. Read the income statement and the balance sheet. Close the month. Try to post one more bill in it.
- **Expect:** Depreciation 600.00. Income 5,188.00, result 3,137.80. Balance sheet 63,295.80 on both sides. Owed to us 3,090.00, owed by us 158.00, stock 190.80, each equal to its account. The late bill is refused and names the closed month. Without the waiting tasks: income 1,828.00, result 752.00, balance sheet 60,752.00.
- **Undo:** Reopen the month with a reason, reverse one machine's depreciation (300.00), run it again, close.
- **State:** Each page is part of the real sign-in; I found no click test that closes a month there. A journal with a "reverse on" date blocks this step today (SIGNIN-CARE-1 is being built).

## The books at the end

The second column is all forty. The third is only the tasks that can be tried today, each done in full; task 40 is then the last one. A minus is a credit balance.

| Account | All forty | Today's tasks only |
|---|---|---|
| 1010 Bank | 30,398.10 | 32,418.10 |
| 1100 Receivable | 3,090.00 | 0.00 |
| 1200 Inventory (added) | 190.80 | 133.90 |
| 1400 Prepaid | 1,320.00 | 0.00 |
| 1500 Equipment | 28,896.90 | 28,800.00 |
| 1590 Accumulated depreciation (added) | -600.00 | -600.00 |
| 2000 Payable | -158.00 | 0.00 |
| 3000 Owner equity | -60,000.00 | -60,000.00 |
| 4000 Revenue | -5,188.00 | -1,828.00 |
| 5000 Cost of sales | 439.60 | 461.50 |
| 5100 Price difference | 3.00 | 0.00 |
| 5200 Stock differences (assumed) | 23.10 | 0.00 |
| 6000 Operating expenses | 970.00 | 0.00 |
| 6100 Bank fees | 14.50 | 14.50 |
| 6200 Depreciation (added) | 600.00 | 600.00 |
| **Sum** | **0.00** | **0.00** |

| | All forty | Today's tasks only |
|---|---|---|
| Income | 5,188.00 | 1,828.00 |
| Cost of sales, price and stock differences | 465.70 | 461.50 |
| Operating expenses, bank fee, depreciation | 1,584.50 | 614.50 |
| **Result** | **3,137.80** | **752.00** |
| Everything we own | 63,295.80 | 60,752.00 |
| What we owe | 158.00 | 0.00 |
| Owner equity with the result | 63,137.80 | 60,752.00 |

All forty, in detail:

- **Owed to us, 3,090.00:** Ruben Oak 190.00, Brightwater Farm 160.00, Elm Yard 1,500.00, Delmar Gates 1,240.00.
- **Owed by us, 158.00:** galvanising 75.00, filters 83.00.
- **Stock, 190.80:** 4 bars 58.80, 1 pump 52.00, 10 filters 80.00, no kit, no frame.

Today's tasks only: stock 133.90 (4 bars 58.80, 1 kit 23.10, 1 pump 52.00), nothing owed to us or by us. The material for the frames, 409.50, then stays in cost of sales, because nothing can be finished into stock yet.

## What I inferred and could not prove

- That all designs of tasks 2, 6, 7, 13, 25 and 29 live together in one company when an owner makes them alone. All three businesses in one company were proven only with a setup that we installed.
- That the rent and a separate fixed fee come on one invoice when the 28-day price is reached early (task 28). Proven apart, not together.
- That staff other than the owner can do the tasks given to Theo, Omar and Priya. The click tests are mostly the owner's. Bank, close and fixed assets are the owner's only.
- The accounts in 30, 33, 35 and 36. They depend on parts that are not built and on the owner's answers.
- The wording of refusals is what a person should read, not always what the page says today.
- Not in the forty: sales tax, lots with an expiry date, pick lists, hiding a single field, a payment run, opening balances. They are in the map as missing or as questions; add a task when each one lands.
