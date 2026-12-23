# Repair jobs: scenarios to prove on a database

All names and numbers are invented. Each scenario starts in a new blank company, "Northfield Workshop", in CAD.
Unless a scenario says otherwise:

- Customer Birch Dairy; technician Ana, sold at 64.00 an hour, paid 30.00 an hour.
- Part "Filter": 20 on the shelf at 7.50 (stock value 150.00), sells at 18.00.
- No sales tax, one revenue account, stock kept in the books at moving average cost.
- A job has stages Draft, Open, Completed, Closed, Cancelled, and lines that take stock.
- "Bill" means the two buttons that bill parts taken and time clocked; they draft one invoice, which a person issues.
- Test clocks are set by the test, so that hours are exact.

**Target** marks behaviour that is not built yet: the scenario states what it should do, and what happens today where that is known.
"Stock 17 / 127.50" means 17 units with a value of 127.50.

---

## First two: nobody has tried these

### S1. A job reopened after it was billed is never billed twice

1. Job "Pump": line Filter x 3. Open it, take 3, Ana clocks 2:00.
   Stock 17 / 127.50. Job cost: parts 22.50, labour 60.00.
2. Complete, bill, issue.
   Invoice 1 = 54.00 + 128.00 = **182.00**. Birch Dairy owes 182.00.
3. Press both bill buttons again. Nothing new to bill; no draft is made.
4. Reopen. Raise the same line from 3 to 5, take the 2 more, Ana clocks 0:30.
   Stock 15 / 112.50. Job cost: parts 37.50, labour 75.00.
5. Complete, bill, issue.
   Invoice 2 = 2 x 18.00 + 0.5 x 64.00 = 36.00 + 32.00 = **68.00**. Owed 250.00 in all.
6. Press again: nothing. The job shows invoiced 250.00.

**Undo.** Void invoice 2: owed 182.00, and 68.00 can be billed again. Put back the 2 filters: stock 17 / 127.50. Bill: only 32.00.

**Variations, each from step 3**
- a. The extra 2 are a new line instead of a raised one: the same 68.00.
- b. At step 4 the price on the line becomes 20.00: invoice 2 = 40.00 + 32.00 = 72.00. The 3 billed at 18.00 stay 54.00.
- c. Two people press Bill at the same moment at step 5: one draft of 68.00.
- d. Reopened and completed again with nothing added: nothing to bill.
- e. Invoice 1 is still a draft when the job is reopened: the same draft grows to 250.00; no second invoice.
- f. A job line that takes no stock, "Site visit" 90.00, was billed whole and issued. After reopening it is raised to 110.00. It must not be billed again at 110.00. Today the button says that it is already on an issued invoice; the 20.00 more needs its own line, and is then billed once as 20.00.
- g. A separate charge record of 85.00 was collected onto an issued invoice, then edited to 95.00, or archived and restored. It must not be billed a second time. **Known fault, being repaired: run this one first.**
- h. The first invoice was typed by hand for the same work. The program can only warn; it cannot refuse. Expect the warning, by invoice number, before the draft is confirmed.

### S2. A late correction of hours and parts after the invoice was issued

Part "Hose": 10 at 4.00 (40.00), sells at 11.00. Job "Tractor": take 5, Ana clocks 3:00, bill, issue.
Invoice = 55.00 + 192.00 = **247.00**. Stock 5 / 20.00. Job cost: parts 20.00, labour 90.00.
Each case starts from here.

| Case | Do | Expect |
|---|---|---|
| a. One hose was not used | Put back 1; "Credit what came back"; issue the credit | Stock 6 / 24.00. Credit **11.00**. Owed 236.00. Parts cost 16.00. A second press credits nothing |
| b. One hose was forgotten | Raise the line to 6, take 1, bill, issue | Stock 4 / 16.00. Second invoice **11.00**, owed 258.00. Parts cost 24.00 |
| c. Half an hour was forgotten (**target**) | Add 0:30 for Ana with a reason; bill | Second invoice **32.00**, once. Labour cost 105.00. The reason and who added it stay readable. *Today time cannot be added: only a typed invoice line of 32.00, and the job still shows 3.00 hours and 90.00* |
| d. Half an hour too much (**target**) | Correct 3:00 to 2:30 with a reason | The job says 0.50 h too much is billed; a credit of **32.00** is offered; owed 215.00; labour cost 75.00. *Today the clock cannot be corrected: a credit of 32.00 can be given on the time line, but hours and cost stay 3.00 and 90.00* |
| e. The invoice is still a draft (**target**) | Correct 3:00 to 2:30, then press Issue | Issue refuses the old 192.00; Bill again gives 160.00; invoice 215.00 |
| f. The invoice was paid in full | Void it | Refused: a payment is applied. The way out is the credit of case a; 11.00 then stays as the customer's credit or is refunded |
| g. The invoice had 10 % tax, 271.70 (**target**) | As case a | Credit 11.00 + 1.10 = **12.10**, owed 259.60. *Today a credit by line on a taxed invoice is refused: the tax rule is not decided* |
| h. Parts and labour post to two revenue accounts (**target**) | As case a | Credit 11.00 on the parts account only. *Today refused: more than one account* |

**Undo.** Case a: void the credit: owed 247.00 again; the page says one hose more is billed than is out; take it again: stock 5 / 20.00. Cases b and c: void the second invoice; owed 247.00, and the 11.00 or 32.00 can be billed again.

---

## Machines and jobs

### S3. A machine needs one thing to recognise it by
Fields: number, serial, second serial, plate, make and model; a rule "at least one of these".
Save with all empty: refused in words. Save with only plate "KX 204": saved.
**Undo.** Empty the plate: refused. Archive the machine: gone from the list, can be restored.

### S4. One serial, one machine
Serial "ZT-88" belongs to Birch Dairy's machine. Add it again in other letters ("zt-88") for Birch Dairy, for Oak Farm, and as one of our own units: refused three times, one machine exists.
**Undo.** Archive the first one: record whether the serial becomes free, and whether a restore is then refused.

### S5. Only the owner's machine on the job (**target**)
Mower belongs to Birch Dairy. A job for Oak Farm that names it is refused; for Birch Dairy it is saved. Then change the customer of the saved job to Oak Farm: refused. The machine cannot be booked for hire at all.
*Today two links cannot be compared, so the first and third are accepted.*
**Undo.** Not needed; nothing was saved.

### S6. A meter does not go backwards in silence
Reading 410.0. Enter 398.0 without a reason: refused, still 410.0. With the reason "typed wrong last time": saved, meter 398.0.
Enter 405.0 for a day before the 410.0: accepted, it is judged by its own day; the current figure stays 398.0.
**Undo.** Archive the 398.0 reading: the meter is 410.0 again.

### S7. Work for a customer and work on our own machines
Job type with a choice "For": Customer or Ourselves.
- Customer without a customer name: refused at save.
- Ourselves, Filter x 1 taken, 1:00 clocked: cost 7.50 + 30.00 = 37.50. Bill: refused, no customer. Invoices: 0.
- A customer merged into another is no longer offered; the job of the old one leads to the kept one.

**Undo.** Put the filter back: stock 20 / 150.00.

### S8. Numbers by themselves (**target**)
Two estimates saved at the same moment get E-0001 and E-0002. Accepting E-0002 makes J-0001. No number is typed, none is given twice, an archived one is not used again.
*Today only invoices and other money documents number themselves.*

## Prices

### S9. The hourly price (**target** for the parts marked *)
General price 64.00; Birch Dairy has its own, 71.00.
- Birch Dairy, 1:30 clocked: **106.50**. Oak Farm, 1:30: **96.00**.
- * 80.00 typed on the job wins: 120.00.
- * Birch Dairy's price becomes 75.00 after the job was made, before it is billed: still 106.50. *Today the price is read when the bill is made: 112.50.*

**Undo.** Remove the draft invoice: the 1:30 can be billed again.

### S10. Price of a part from its cost, in bands (**target** for the cost and list price filling in by themselves)
Bands on the job: cost below 20.00 plus 50 %; from 20.00 to below 80.00 plus 30 %; from 80.00 plus 20 %. Unit price to three decimals.

| Cost | List price | Typed | Unit price | 2 of them |
|---|---|---|---|---|
| 8.25 | none | none | 12.375 | 24.75 |
| 8.25 | 14.00 | none | 14.000 | 28.00 |
| 8.25 | 11.00 | none | 12.375 | 24.75 |
| 8.25 | 14.00 | 13.00 | 13.000 | 26.00 |
| 20.00 | none | none | 26.000 | 52.00 |
| 80.00 | none | none | 96.000 | 192.00 |

Then change the first band to 60 %. The old job, also a line added to it now, stays 12.375. A new job gives 13.200.
**Undo.** Empty the typed price: 14.000 again.
*Today the calculation can be built if a person types cost and list price on the line.*

### S11. An hour without a price is not given away
Remove every price for Ana. Clock 1:00, bill: refused, naming Ana; no draft. Her pay of 30.00 is nowhere used as a price.
Give the price 64.00, bill: **64.00**.
**Undo.** Remove the draft: 1:00 can be billed again.

### S12. Free of charge
Job marked "Free of charge": Filter x 3 and 2:00 clocked. The customer owes **0.00**; stock 17 / 127.50; job cost 22.50 + 60.00 = 82.50.
*Today lines of 0.00 are left out and named, so there is no paper with zeros on it: decide whether one is wanted.*
**Undo.** Take the mark off before billing: 182.00 can be billed.

### S13. One agreed price instead of the real work (**target**)
S1 up to the bill, but the job says "Agreed price 150.00". Invoice: one line, **150.00**. Cost stays 82.50. Reopen, 0:30 more: nothing new to bill.
Without an agreed price an accepted estimate of 150.00 limits nothing: the invoice is 182.00.
**Undo.** Void the invoice, empty the agreed price, bill: 182.00.

### S14. Other costs on the same invoice (**target**)
Job with Filter x 3 (54.00), 2:00 (128.00) and three costs from a second list: travel 48 km at 0.65 = 31.20, freight 22.00, grinding by another shop 120.00. Bands as in S10.
Sold at: travel 31.20 x 1.30 = **40.56**, freight 22.00 x 1.30 = **28.60**, grinding 120.00 x 1.20 = **144.00**.
One invoice: 54.00 + 128.00 + 40.56 + 28.60 + 144.00 = **395.16**. A cost marked "do not bill" stays a cost and is not on it.
*Today one record type has one button for lines and one for time onto an invoice type; a second list has none.*
**Undo.** Void: all five parts can be billed again, once.

### S15. Tax: to the cent, and one customer without tax
Tax code 5 %. Two lines of 10.05.
- Tax worked out once for the document: 20.10 x 5 % = 1.005, so **1.01**; total 21.11. *This is what the program does.*
- Tax worked out per line would be 0.50 + 0.50 = 1.00; total 21.10. **The owner decides whether the cent matters.**
- A customer with a zero-rate code: tax 0.00, total 20.10.

**Undo.** Void: the tax is taken back on the same figures, 1.01.

## Estimates

### S16. An estimate moves nothing
Estimate: Filter 3 x 18.00 = 54.00; labour 2.5 x 64.00 = 160.00; other 1 x 40.00. Total **254.00**, worked out, never typed.
A line with an amount of 100.00 for 7 shows a unit price of 14.286.
Stock 20 / 150.00 and the trial balance are the same before and after. There is no Take, Complete or Bill on it.
**Undo.** Archive the estimate.

### S17. Yes makes the job
Accept S16. The estimate can no longer be edited. One job exists with the three lines, quoted hours 2.50, worked hours 0.00, agreed amount 254.00. Nothing is taken: stock 20.
Accept again: refused. Raise the job's Filter line to 4: the estimate still reads 3 and 254.00.
**Undo.** Cancel the job: stock 20, no hold left.
Also with 101 lines: today at most 100 are copied; expect a refusal in words, not 100 lines.

### S18. No is written down
Reject S16 with the reason "too dear". It is in its own last stage, the reason shows, no job can be made. Ana's role has no such button, also when she sends the request by hand. Reject without a reason: refused.
**Undo.** None by design; copy the estimate.

### S19. The customer reads it by link (**target** for the days)
Send S16 by link for 21 days. Birch Dairy reads the frozen copy of 254.00; change the estimate afterwards: the link still shows 254.00. After 21 days, or after withdrawing it, the link opens nothing. The office writes down the yes.
*Today a link lives at most 24 hours, for a named contact who signs in with a passkey.*

## People and hours

### S20. Tasks per person and day
Tasks with person, day, order and status. Ana has "Drain" (order 1) and "Weld" (order 2) on Monday. She finishes Drain only. On Tuesday her list, "mine, not finished, by day and order", starts with Weld. Tasks of Draft jobs are not on it. Ben sees none of them.
**Undo.** Set Drain back to open: it is first again.

### S21. One clock at a time
Ana clocks in on job 1, then on job 2: refused, and told where the clock runs. Clock out, clock in on job 2: works. Two presses at one moment: one entry.
**Target:** clock in on a Draft, Closed or Cancelled job is refused. *Today it is accepted.*
**Undo.** None today; see S24.

### S22. The working day beside the job (**target**)
Ana clocks in on job 1 at 7:00; her day starts at 7:00 too. She clocks out of the job at 9:00: the day still runs. She ends the day at 15:30: day 8:30, job 2:00.
*Today one clock per person: a day and a job cannot run together.*

### S23. Typed and clocked hours together
1.25 typed, 1:10:00 clocked (4,200 seconds). The job shows 1.25 + 1.1667 = **2.4167** hours. No rounding to a quarter.
**Undo.** Empty the typed hours: 1.1667.
Note which of the two a button can bill: clocked time can; typed hours only as a line of their own.

### S24. Correcting the clock (**target**)
Entry 8:00 to 11:00. Change the end to 10:30 with a reason: 2.50 hours. Without a reason, ending tomorrow, or over another entry of hers: refused. Remove it with a reason: 0.00 hours, the entry and both reasons still readable.
**Undo.** A new correction back to 11:00: 3.00 hours, three steps in the history.

### S25. What an hour costs
Ana 30.00 from 1 December, 33.00 from 9 December. 2:00 on the 8th and 1:00 on the 9th: 60.00 + 33.00 = **93.00**. Ben has no rate and clocks 1:00: the job says one entry has no rate; it is not counted as 0.00. The price to the customer stays 64.00 an hour.
**Undo.** Give Ben a rate of 28.00 from that day: 121.00.

## Parts

### S26. A technician asks for a part (**target**)
In an Open job Ana adds "Filter x 2" from the catalogue: 2 are held at once (free 18). She adds "bracket, about 20 cm" without a catalogue part: nothing is held. She may change her own request until somebody acts on it, and not Ben's.
*Today a role in one company cannot read the shared list of parts, holding happens only when the job changes stage, and there is no "only my own lines".*
**Undo.** She removes the line: free 20.

### S27. Held, taken, still owed
10 Hoses at 4.00. Job A needs 6 and is opened: held 6, free 4. The job shows ordered 6, taken 0, still owed 6.
- Job B asks for 6: at most 4 can be held, and it is told so.
- Lower A to 4: held 4, free 6.
- Take 5 for A: refused, 4 are owed. Take 4: shelf 6 / 24.00, held 0, owed 0.
- Take 7 for B with 6 on the shelf: refused, the shelf never goes below zero.
- Job C has the same part on two lines, 2 held for the first. Take for the second when nothing else is free: record whether C's own hold may serve it.

**Undo.** Put 4 back: shelf 10 / 40.00.

### S28. Lots and serial numbers
Oil in lot L7 (12) and L8 (5); drill with serials D1 and D2, 40.00 each. Take 3 oil without a lot: refused; from L7: L7 has 9. Take serial D1: one unit, 40.00. Take D1 again for another job: refused.
**Undo.** Put back D1: it is D1 that is on the shelf again.

### S29. Parts that are not from our shelf
Line "customer's own belt": stock unchanged, cost 0.00, price 0.00. Line "special bolt", 2 bought at 15.00 on a supplier bill that names the job: stock unchanged, job cost **30.00** once.
**Undo.** Void the supplier bill: job cost 0.00.

### S30. Bringing parts back at the cost they left at
10 Hoses at 4.00. Take 3 (12.00): 7 / 28.00. Receive 7 at 6.00: 14 / 70.00, average 5.00. Take 2 more (10.00): 12 / 60.00. Job cost 22.00.
- The job needs 3, not 5: put back the 2 of the last slip: 14 / 70.00, job cost **12.00**. Then lower the line to 3: still owed 0.
- One of the first 3 comes back broken, to the place "Broken": on hand 15 / 74.00, available 14, job cost **8.00**.
- Lower or remove the line before putting anything back: it must not lose the parts in silence. Record what is said.

**Undo.** Take the 2 again: they leave at the average of that moment, not at 5.00 by right.

### S31. Average cost to the cent
8 at 4.00 and 4 at 7.00: 12 / 60.00, average 5.00. Take 3: 15.00, left 9 / 45.00.
3 bought for 10.00 in all: take 1: 3.33, left 2 / 6.67. Take 2: 6.67, left 0 / **0.00**.
**Undo.** Put back the 2, then the 1: 3 / 10.00.

### S32. Bought for a job
Job A needs 3 and the shelf is empty. Order 5 for its line, receive 5 at 7.50: 3 held for A, 2 free. Take 3: job cost 22.50; stock 2 / 15.00.
If A was cancelled before the goods came: 5 free, 0 held.
**Target:** 3 arrive with no job named while A (older) and B each wait for 2: A holds 2, B holds 1. *Today they are free for anybody.*
**Undo.** Put 3 back, then return the receipt: 0 on the shelf, value 0.00.

### S33. Work done by another shop (**target**)
Grinding ordered at 120.00 for the job: expected cost 120.00. Bands as in S10: sold and invoiced at 144.00. The other shop bills 135.00: job cost **135.00**, and 162.00 - 144.00 = **18.00** is offered for the next invoice, once. Had it billed 110.00: job cost 110.00, a note of 12.00 less, nothing credited by itself.
*Today the cost appears when the supplier's bill is issued; before that only the order shows it, and the difference is typed by hand.*
**Undo.** Void the supplier bill: cost back to the expected 120.00.

## Finishing

### S34. Complete, close, reopen
Job with tasks Drain and Weld, a checklist line "Test run" and Filter x 3 of which 2 are taken.
- Complete with Weld open: refused, naming Weld. With Ana's clock running: refused. With "Test run" unanswered: refused. All done: completed; the open filter does not stop it.
- Close from Open: no such button. Close from Completed: refused, 1 filter is still owed. The owner's "Close anyway" with a reason works; with a clock running it does not.
- Completed: the office can change a line; Ana cannot. Closed: nobody can change anything, by page, assistant or direct request.
- Reopen: not for Ana. The owner without a reason: refused; with a reason: open again, invoice and costs unchanged.
- Two at one moment: a task is added while Complete is pressed. Exactly one succeeds.

**Undo.** Reopen is the undo; 18 on the shelf throughout.

### S35. Closing lets go of what is still to come
Empty shelf. Job A needs 5: 5 ordered for it, 3 received, 2 still to come; 1 taken, 2 held. Close anyway: held 0, free 2.
**Target:** the 2 still to come are cancelled on the order if they were only for this job, and the buyer sees it. *Today they stay on the order and are called free stock.*
**Undo.** Reopen: nothing is ordered again by itself.

### S36. Cancelling
- A new job with nothing on it can be archived.
- A job with 3 filters taken: Cancel is refused until they are put back (**target**; *today only a waiting slip, a booking and a clock stop it*).
- A job with an invoice that is not void: Cancel is refused and names the invoice (**target**; *today it warns about what is not billed yet*).
- Otherwise the owner cancels with a reason; Ana cannot. Nothing more can be billed.

**Undo.** None by design; a new job.

### S37. When a job is billed
- Draft and Cancelled jobs: Bill is refused. An Open job: a person can bill it, 182.00 as in S1.
- One "Complete" can also make the draft of 182.00. It is not issued without a person's yes.
- Issued on 5 January 2027 with 14 days: due 19 January 2027.
- A hire of 95.00 and this job, both for Birch Dairy, collected on one draft: **277.00**, each once. Then Bill on the job: nothing.

**Undo.** Remove the draft: 182.00 can be billed again.

### S38. Voiding an invoice (**target** for the question)
Invoice 182.00, nothing paid. Void asks for a reason and whether the work is billed again.
"Bill again": next press 182.00. "Let it go": next press nothing, and the job shows 182.00 let go, by whom and why.
With 10.00 paid: refused until the payment is taken off. After issue no amount can be edited, paid or not.
*Today void always frees the work to be billed again, and asks no reason.*
**Undo.** After "Let it go" the owner can make it billable again: 182.00.

## Service that comes back

### S39. Due by hours or by date, whichever is first
Rule: every 200 hours or 4 months; due soon from 20 hours or 14 days before. Last done 10 August 2026 at 1,040 hours: due at 1,240 hours or on 10 December 2026.

| Reading, day | Says |
|---|---|
| 1,215 on 1 October | not due, 25 hours left |
| 1,222 on 1 October | due soon, 18 hours left |
| 1,241 on 1 October | overdue by 1 hour |
| 1,100 on 11 December | overdue by date |

Finish the service on 20 November at 1,246 hours: next at **1,446** hours or on 20 March 2027. Finish without hours: refused.
**Undo.** Reopen that service: due at 1,240 hours or on 10 December 2026 again.

### S40. The closest rule counts
Type "Press": every 200 hours. Press 3 has its own: every 150. Last done at 500 for both: Press 2 due at 700, Press 3 at 650. Press 4 has no service on record: "not known", never "not due".
**Undo.** Empty Press 3's own figure: 700.

## Always

### S41. Another company sees nothing of this
Before and after all changes above, company "Southfield" has the same screens, stock 20 / 150.00 and invoices.
