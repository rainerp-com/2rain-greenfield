# Scenarios: making things to order

All names, items and numbers are invented. Each scenario starts in a blank company, uses only record types made with Customize, and is meant to run on a database. A scenario passes only when every figure is exact and the undo restores the earlier state. Money is in one currency, with no tax unless stated.

**Words.** Job: the work agreed with a customer. Section: one priced part of a job, with tasks and materials. Extra: a section added after the job was agreed. Charge: the amount billed for a section up to a percent. Work order: what the workshop works from.

**Rounding.** Amounts round to the cent, halves up. Where a scenario names a half cent, the design must state its rounding, because another default gives another answer.

## First two: nobody has tried these

### 1. A deposit credited in step with each billed section
**Set up.** Job "Gate": section North 8,000.00, section South 2,000.00, total 10,000.00. Deposit 25% = 2,500.00, billed and paid. North's share is 2,000.00 and South's is 500.00.

| Step | Work billed | Deposit used | Customer owes | Deposit left |
|---|---|---|---|---|
| North to 40% | 3,200.00 | 800.00 | 2,400.00 | 1,700.00 |
| North to 100% | 4,800.00 | 1,200.00 | 3,600.00 | 500.00 |
| South to 100% | 2,000.00 | 500.00 | 1,500.00 | 0.00 |
| Approved extra, 700.00, to 100% | 700.00 | 0.00 | 700.00 | 0.00 |

**Expect.** 2,500.00 + 2,400.00 + 3,600.00 + 1,500.00 + 700.00 = 10,700.00, the price of the job. Income is 10,700.00 and the deposit held is 0.00.
**Odd cents.** Three sections of 1,000.00 and a deposit of 100.00: 33.33, 33.33 and 33.34 are used. The customer owes 966.67, 966.67 and 966.66. Nothing is left.
**Also.** Bill North to 40% twice at the same moment: one charge.
**Undo.** Take back South's charge: deposit left is 500.00 and South is at 0%. Take back the deposit while North still uses it: refused.

### 2. The cost of a finished unit carried into the fleet
**Set up.** Stock: 10 frames at 140.00 and 10 axles at 65.50. A build order for 2 carts takes 3 frames (420.00) and 2 axles (131.00). Clocked labour is 6.5 h at 38.00 = 247.00. An outside coating is billed at 102.00.
**Expect while building.** Work in progress 900.00. Frames 7 (980.00), axles 8 (524.00). Cost of goods sold 0.00.
**Finish.** Two carts, CART-01 and CART-02, at 450.00 each. Finished stock 2 (900.00), work in progress 0.00. A second press makes nothing.
**Into the fleet.** CART-01 becomes an asset of 450.00. Finished stock is 1 (450.00).
**Sell the other.** CART-02 for 700.00: cost of goods sold 450.00, margin 250.00, finished stock 0.
**Odd cents.** 1,000.00 over 3 units: 333.34, 333.33 and 333.33.
**Without labour in the cost.** 653.00 over 2 units: 326.50 each.
**Undo.** Before CART-02 is sold: take CART-01 out of the fleet (asset 0.00, finished stock 2 at 900.00), then undo the finish (work in progress 900.00, no carts), then put the parts back (frames 10, axles 10). While CART-01 is out on hire, the first undo is refused.

## Pricing the work

### 3. Hours and labour price
24 metres at 0.35 h a metre = 8.40 h; at 62.50 an hour = 525.00. Then 5 pieces at 0.25 h = 1.25 h at 47.30 = 59.125, so 59.13.
**Undo.** Set 24 metres to 0: 0.00 h and 0.00. Set it back: 525.00.

### 4. Sizes fill the tasks and materials
Library section "Rail": weld 0.35 h a metre, set-up 2.00 h fixed, end caps 0.10 h a cap, tube 1.25 kg a metre at 3.20.
Add it with 24 metres and 6 caps: weld 8.40 h, set-up 2.00 h, caps 0.60 h, tube 30.0000 kg = 96.00. Change metres to 26: weld 9.10 h, tube 32.5000 kg = 104.00, set-up and caps unchanged.
**Undo.** Set metres to 24: the first figures return, and a price typed on a line stays as typed. Remove the section: no tasks or materials are left and the library is unchanged.

### 5. Prices stay as quoted
Quote 8.40 h at 62.50 = 525.00. Change the labour type to 70.00 and the tube to 4.00. Then edit only the note on the quoted task.
**Expect.** The quote still says 525.00 and 96.00. A new quote for the same work says 588.00 and 120.00.
**Undo.** Set the labour type and tube price back: a third quote says 525.00 and 96.00, and the second keeps 588.00 and 120.00.

### 6. Which price a part gets
Rules: up to 20.00 cost add 50%; above 20.00 and up to 100.00 add 30%; above 100.00 add nothing.

| Part | Customer's price | Cost | List price | Expect |
|---|---|---|---|---|
| Latch | 18.00 | 10.00 | 16.00 | 18.00 |
| Bolt set | none | 10.00 | 12.00 | 15.00 |
| Hinge | none | 40.00 | 55.00 | 55.00 |
| Motor | none | 150.00 | none | 150.00 |

Test the edges as well: cost 20.00 gives 30.00 and cost 20.01 gives 26.01.
**Undo.** End the customer's price for Latch: the next quote says 16.00 (cost plus 50% is 15.00, so the list price wins). The saved quote keeps 18.00.

### 7. Outside work has its own cost and price
Coating: cost 102.00, price 140.00, both typed. The section price rises by 140.00 and the expected cost by 102.00. Changing one leaves the other as typed.
**Undo.** Remove the line: both figures fall back.

### 8. A section price, worked out or typed
Labour 525.00 + parts 2 x 45.00 = 90.00 + outside 140.00 + materials 96.00 = 851.00. Type 800.00: 800.00. Type 0: 0.00. Clear it: 851.00. A second section is typed at 400.00: the job is 1,251.00.
**Undo.** Archive the second section: the job is 851.00.

### 9. Labour types and library entries end without changing old work
Labour type "Bench", 62.50. A second active "Bench" is refused. Archive it: it is no longer offered, and the old quote still shows Bench at 62.50 and 525.00.
**Undo.** Restore it: it is offered again.

## From quote to workshop

### 10. The customer's paper lists the sections
Job "Gate" with North 8,000.00, South 2,000.00, an extra waiting at 700.00 and an extra declined at 300.00.
**Expect.** Two rows and a total of 10,000.00. With task detail on, task names and hours appear but no task price or cost. After the 700.00 extra is approved, a new paper says 10,700.00 and the first is unchanged.
**Undo.** Withdraw the first paper: it is marked withdrawn and can still be read.

### 11. One press makes every work order, or none
Three sections: North with 2 tasks, South with 1 task, Notes with none. Press once: 2 work orders with 2 and 1 tasks, each carrying planned hours, person and note. Press again, or two people press together: still 2. If one of them cannot be made, there are 0.
**Undo.** Undo the press: both are cancelled, the job can be edited and the press works again. With 0.50 h clocked on one: refused, and both stay.

### 12. Two sections share a work order
P and Q share work order W-1. P gets 3.00 h and parts of 90.00. Q gets 2.00 h and parts of 40.00.
**Expect.** W-1 shows 5.00 h and 130.00. P shows 3.00 h and 90.00. Q shows 2.00 h and 40.00.
**Undo.** Put Q's parts back: W-1 shows 90.00 and Q 0.00. P is unchanged.

### 13. The next work order follows when the earlier section is done
South follows North. Finish North: one work order for South is proposed, and the person says yes. Reopen and finish North again: no second one. Cancel South's work order and finish North again: still no new one by itself.
**Undo.** Cancel South's work order: South can be started by hand.

### 14. What was agreed is locked
Agree the job at 10,000.00 and make a work order. Changing North's price, removing North or adding an ordinary section is refused. Adding an extra works. Once 40% of North is billed, 3,200.00 stays as billed.
**Undo.** With no work and no charge, take the job back to a quote: editing works again.

### 15. An extra is asked, approved or declined
Job at 10,000.00. Add an extra of 700.00: waiting, job 10,000.00. An empty extra cannot be approved. Approve with "R. Moss, order 118, phone": job 10,700.00. Back to waiting: 10,000.00. Decline: 10,000.00. Approve it again and make its work order: declining is now refused.
**Undo.** Cancel that work order while nothing happened: declining works again.

### 16. An approved extra joins open work, starts alone or waits
The same extra, tried three ways. Alone: one new work order. Joined to open W-1: its 2 tasks are added, W-1 keeps its own, and hours count on the extra. Waiting: no work order, and the approval stands.
**Undo.** Remove the 2 tasks while nothing is clocked: W-1 is as before.

### 17. The paper for an extra shows the new total
Agreed 10,000.00, earlier approved extra 700.00, this extra 350.00, its price typed over a worked-out 380.00.
**Expect.** An adjustment of -30.00, then 10,000.00 + 700.00 + 350.00 = 11,050.00 before tax, and two signature lines. An extra approved later does not change this paper.
**Undo.** Withdraw the paper: the job's figures are unchanged.

## Planning

### 18. How long a section takes
Eight hours a day unless stated. 26 h with 2 people: 2 days. 3 h with 1 person: 1 day. 30 h with 2 people at 7.5 h a day: 2 days. 26 h with 5 days typed: 5 days.
**Undo.** Clear the typed 5: 2 days.

### 19. One plan for one machine
One saw, 8 h a day, from Monday. Job A: 12 h, agreed, due Thursday. Job B: 6 h, agreed, due Wednesday. Quote C: 4 h.

| Case | A | B | C |
|---|---|---|---|
| Earliest due date first | Mon 2, Tue 8, Wed 2 | Mon 6 | Wed 4 |
| A has started | Mon 8, Tue 4 | Tue 4, Wed 2 | Wed 4 |
| Saw off on Tuesday | Mon 2, Wed 8, Thu 2 | Mon 6 | Thu 4 |

**Expect in the first case.** B ends Monday with 2 days to spare, A ends Wednesday with 1. No day holds more than 8 h. The same input gives the same plan every time. Give C the highest priority: A and B do not move, because agreed work comes first.
**Undo.** Reading the plan writes nothing. After "Use these dates", take them back: the earlier dates return. A due date typed by a person never changes.

### 20. The plan follows what happened
A has 12 h planned and 5 h clocked when Tuesday starts: 7 h are left, so it ends Tuesday. B was planned for Monday and has not started: it is planned from Tuesday, never on Monday, and says that it slipped. A section due Tuesday that ends Thursday is 2 days late.
**Undo.** Reopen a finished section with 3 h left: it takes 3 h of the plan again.

### 21. A section starts after another, with it, or on a date
P takes 2 days from Thursday, so Thursday and Friday. Q after P starts Monday. Q with P starts Thursday. Q set to Wednesday starts Wednesday.
**Undo.** Clear Q's date: it starts after P again.

## Working

### 22. Hours belong to a task
Ana clocks 1.50 h on Weld and 0.75 h on Grind: the section shows 2.25 h. She cannot clock in on the work order without a task, or on a second task while one clock runs. With a clock running for 0.50 h, hours so far are 2.75. Hours on a task that was never quoted count too.
**Undo.** Clock out: 2.75 h are finished and none are running.

### 23. A missing part is ordered and kept for the job
The job needs 5 valves; 2 are on the shelf at 10.00 and are held. It shows 3 not ordered. Order 3 at 12.00: 3 on the way. Receive 3: all 5 held, and another job can take 0. Take 5: cost 56.00, stock 0.
**Undo.** Put 5 back: job cost 0.00, stock 5 worth 56.00.

### 24. Free stock goes to the oldest waiting job
Job K has waited since the 3rd for 4, job L since the 5th for 4. A receipt of 6 names no job: K holds 4 and L holds 2.
**Undo.** Let go of K's 4: they are free. Taking the receipt back leaves K and L waiting for 4 each.

### 25. Kit parts and materials reach the work order
A section holds a kit of 2 latches and 8 bolts, and 30 kg of tube. Its work order needs 2, 8 and 30, each once. An item that is not kept in stock shows as to buy, and the work order still stands.
**Undo.** Cancel the work order: nothing is held or needed and stock is unchanged.

### 26. Parts cost what they really cost
Take 4 clamps at 7.25: stock -29.00, cost of goods sold +29.00, section cost 29.00.
**Undo.** Put 1 back: 21.75 on the section and in cost of goods sold.

### 27. Outside work, ordered and then billed
Order a coating at 102.00: ordered 102.00, billed 0.00, expected 102.00. The bill arrives at 98.00: ordered 0.00, billed 98.00, expected 98.00.
**Undo.** Void the bill and reopen the order: ordered 102.00, billed 0.00.

### 28. What a section cost and earned
2.25 h at 38.00 = 85.50, parts 29.00, outside 98.00: cost 212.50. Billed 600.00: margin 387.50. A rate of 40.00 from tomorrow changes nothing. Hours without a rate are named as missing, never counted as 0.00 in silence.
**Undo.** Put the parts back: cost 183.50, margin 416.50.

### 29. A section is done, then ready to bill
Two tasks. Finish one: the section cannot be finished. Finish both: it can, and it appears under "ready to bill" until 100% is billed. With 5 of 10 h used and 1 of 5 tasks done, it warns that hours run ahead (50% against 20%).
**Undo.** Reopen a task: the section leaves "ready to bill".

## Billing and books

### 30. Billing by percent loses no cent
Section price 100.01. To 33%: 33.00. To 66%: 33.01. To 100%: 34.00. Total 100.01. Then 66% again, or 50%: refused. Above 100%: refused.
**Undo.** Take back the last charge: billed 66.01 at 66%. Taking back the first before the last: refused. A charge on an invoice: refused until that invoice is void.

### 31. When a section can be billed
Refused while the job is a quote, or while the section has no live work order. Allowed from the work order on, before the work is finished: 40% of 8,000.00 = 3,200.00.
**Undo.** Take back the charge and cancel the work order: billing is refused again.

### 32. The size of a deposit
25% of 10,000.00 = 2,500.00. A typed 1,800.00 is accepted. 10,000.01 is refused. A second deposit on the job is refused.
**Undo.** Take back the deposit before any charge uses it: 0.00 held and a new one is allowed.

### 33. Charges reach one invoice, once
Charges of 2,400.00 and 1,500.00: one draft of 3,900.00. Add 700.00 and press again: the same draft, 4,600.00. Press again: 4,600.00. Issue it: receivable 4,600.00. Changing or archiving one of the charges now: refused.
**Undo.** Void the invoice: receivable 0.00, and the three charges can be billed again, once.

### 34. Tax on a deposit is not charged twice
Invented rate 10%. Using scenario 1: 250.00 + 240.00 + 360.00 + 150.00 + 70.00 = 1,070.00, which is 10% of 10,700.00.
**Undo.** Void the 1,500.00 invoice: tax falls by 150.00 to 920.00.

### 35. Work not billed yet counts toward a customer's limit
Limit 12,000.00, unpaid invoices 1,500.00. A job of 10,700.00 would make 12,200.00: refused, and nothing is made. The owner may allow it with a reason. Then a deposit of 2,500.00 is billed and paid: 8,200.00 stays unbilled and 9,700.00 is used. A new order of 2,300.00 fits; 2,300.01 does not.
**Undo.** Cancel the job and refund the deposit: 1,500.00 is used.

### 36. The work order never invoices
Finish a work order with 5.00 h and 130.00 of parts: no invoice and no unbilled amount. The section's charge of 600.00 is the only income and goes to the account chosen for section charges.
**Undo.** Void the invoice: income 0.00, and the cost of 130.00 stays.

## Finishing, cancelling, going back

### 37. A job closes when everything is billed or dropped
North 100%, South 40%, an extra approved: closing is refused and names South and the extra. Drop the extra and bill South to 100%: it closes.
**Undo.** Reopen: the job is agreed again and all amounts are the same.

### 38. Cancelling a work order
Only the owner or a manager may, with a reason. Each of these alone refuses it: someone is clocked in, a part is used, its section has a charge. With none of them and the reason "drawing withdrawn", it is cancelled and the reason is kept.
**Undo.** Make a new work order for the section: allowed.

### 39. Back to a quote
Refused with a live work order, a charge, or a deposit. With none of them: it is a quote again and its price is unchanged.
**Undo.** Agree it again: the same total.

### 40. Who may do what
Office: edits jobs, cannot bill, take a deposit or change a rate. Owner: can do all of it. Workshop: sees and clocks its tasks, and cannot open jobs, prices or pay rates, even by address.
**Undo.** Take the owner's role from a second person: their next press is refused.

### 41. Units are made once
A build order lists two units, SN-1 and SN-2. Finish: two unit records. Press again: still two. A missing number or one already used: refused, and no unit is made.
**Undo.** Archive SN-2 before use: SN-1 stays, and the press does not make SN-2 again by itself.
