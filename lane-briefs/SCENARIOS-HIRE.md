# Scenarios for hiring out equipment

All names and numbers are invented. Each scenario starts from the same company and is run alone.

## The company
- Nordkai Pumps, one company, amounts in CAD, one time zone, no tax unless the scenario says so.
- Three serial-numbered pumps in stock at the Depot: P-1, P-2, P-3. Each cost 4,000.00, so stock is 3 pieces and 12,000.00. A pump that is out stands at the place "With customers".
- A hire is a record with a customer, a start, an end and one pump. Its stages: Draft, Agreed, Closed, Called off. A pump can be booked only while the hire is Agreed.
- Price rule "Hire": day 90.00, week 330.00, 28 days 840.00. The cheapest combination is charged, counted from the hand-over. A day is a started 24 hours by the local clock. Billed once, after the return, unless the scenario says otherwise.
- Customers: Alder, Birk, Cedar. Nothing is owed at the start.
- Past times are typed in. A run that goes further back than the installation allows sets the test clock first.
- "Stock" below means pieces at the Depot / pieces with customers. The stock value stays 12,000.00 unless stated: a hire moves a pump, it never changes its value.
- "Undo" is what a person can do, and what must then be true.

## Price of time

### S1. The cheapest combination
Seven hires, each out and back at 09:00.

| Days out | Charged | Made of |
|---|---|---|
| 3 | 270.00 | 3 days |
| 4 | 330.00 | 1 week |
| 10 | 600.00 | 1 week, 3 days |
| 15 | 750.00 | 2 weeks, 1 day |
| 17 | 840.00 | 28 days (2 weeks and 3 days would be 930.00) |
| 30 | 1,020.00 | 28 days, 2 days |
| 37 | 1,350.00 | 28 days, 1 week, 2 days |

Undo: remove a draft and generate again; the same amount comes back, once.

### S2. When a new day starts
Out Monday 09:00.
- Back Tuesday 09:00: 90.00. Back Tuesday 10:00: 180.00. Back Monday 09:20: 90.00.
- Out Saturday 09:00 and back Sunday 09:00 over the night the clocks change: 90.00, in spring and in autumn.
- Back Tuesday 09:05: write down what is charged. By the rule above it is 180.00; a business that counts whole hours expects 90.00.

Undo: none needed, nothing is issued.

### S3. Bills along the way add up to the whole
- P-1 is out 61 days, billed every 28 days: 840.00, 840.00, 330.00. Together 2,010.00, the same as one bill at the end.
- P-2 is out 17 days, billed every 7 days: 330.00, 330.00, 180.00. Together 840.00.
- After each bill press the button again: nothing is added.
- Two people press at the same moment: one bill, not two.

Undo: void the last invoice (330.00) and bill it again on purpose: 330.00 once, total 2,010.00.

### S4. Billing by calendar month
Billed at each month end, cut at midnight. Out 20 June 09:00, back 12 July 09:00.
- June: 660.00 (11 started days). July: 180.00. Together 840.00, the price of 22 days.

Undo: void July and bill again: 180.00.

### S5. Each customer's own billing rhythm
Alder is billed every 28 days, Birk by calendar month. Both hire from 1 June 00:00 to 1 August 00:00, 61 days.
- Alder: 840.00, 840.00, 330.00. Birk: 1,020.00 for June, 990.00 for July. Each comes to 2,010.00.
- One hire of Alder is set to calendar month: only that hire follows it.
- Alder has 30 days to pay, Birk 14: an invoice dated 1 July is due 31 July for Alder and 15 July for Birk.

Undo: set the hire back before its first bill; it follows Alder again.

### S6. Kept past the agreed end
Agreed for 3 days, back after 8.
- From the end of day 3 the hire is shown as late. Nothing extra is added for being late.
- Charged 420.00 (1 week, 1 day), not 270.00.
- Stock 2/1 until the return, then 3/0.

Undo: none needed before the bill; a draft can be removed.

### S7. A price for each kind of pump
Small: 90 / 330 / 840. Large: day 140.00, week 500.00, 28 days 1,300.00. Barge: week 700.00, 28 days 2,000.00, day left empty.
- 10 days: small 600.00, large 920.00.
- Barge for 7 days: 700.00. The empty day price is "not offered", never 0.00.
- A kind with no price at all: no bill is made and the page says which price is missing. It is never billed 0.00.
- Birk's own price for the large pump, day 120.00: 3 days cost Birk 360.00 and Alder 420.00.

Undo: end Birk's price; Birk's next hire of a large pump costs 420.00 for 3 days, a hire already billed keeps 360.00.

### S8. A later price change leaves a running hire alone
P-1 goes out at 90.00 a day and its first bill is issued. The day price then becomes 100.00.
- P-1 stays at the first prices: 3 days cost 270.00.
- A hire that starts afterwards: 3 days cost 300.00.
- Nobody can change the price or the dates of time that is on an issued invoice.

Undo: publish 90.00 again; new hires follow it, the two above do not change.

### S9. A discount for one hire
Two hires of Alder, 10 days each. The first gets 15 % off.
- First 510.00, second 600.00. No other hire of Alder or Birk changes.

Undo: take the discount off before the bill: 600.00.

### S10. Part of a period, no day price
Week 350.00, 28 days 980.00.
- 3 days: 350.00, the smallest charge. 9 days: 450.00 (a week and two sevenths). 30 days: 1,080.00.
- 8 days and 12 hours count as 9 days: 450.00.

Undo: none needed.

### S11. A monthly price by calendar days
930.00 a month. Out 11 June 00:00, back 1 August 00:00.
- June 20/30: 620.00. July: 930.00. Together 1,550.00.

Undo: void July and bill again: 930.00.

### S12. Percentages on the rent
Protection 8 % and an environment charge of 3 %, 10 days.
- Alder: rent 600.00, protection 48.00, environment 18.00, total 666.00, on three lines.
- Birk has 5 % protection: 30.00. Cedar has none: 0.00.
- Alder's percentage changes to 10 % after the bill: the bill still says 48.00.

Undo: void and bill again: 666.00 once.

### S13. Billed as soon as the 28-day price is reached
The same percentages. P-1 is still out.
- After 15 days nothing is due. When day 16 starts, 840.00 is reached: one invoice for the 28 days, rent 840.00, protection 67.20, environment 25.20, total 932.40.
- Back on day 20: nothing more, nothing back.
- Another pump, back after 30 days: a second bill of 180.00 rent, 14.40 and 5.40, total 199.80.

Undo: void the first invoice; it is billed again only when a person asks for it: 932.40 once.

## Booking

### S14. One pump, no two hires at once
- Alder books P-1 from 1 June 09:00 to 4 June 09:00. Birk books it from 4 June 09:00: accepted.
- Cedar asks for 3 June to 5 June: refused, and the page says who has it, if that may be read.
- Two people book P-2 for the same hours at the same moment: one gets it, the other is told.
- A hire without a customer, without a pump, or that ends before it starts is refused.

Undo: Birk's booking is cancelled; Cedar still cannot start on 3 June, but can on 4 June.

### S15. Which pumps cannot be booked
Set one state at a time on P-1 and ask for tomorrow: in repair; lost; written off; on its way between two depots. Each is refused by name. With "usable, small remark" it can be booked after a warning.
- P-1 is with Alder, whose agreed end has passed. It stays unavailable until it is really back.
- Hire of P-2 is confirmed, then P-2 is lost before the hand-over: the hand-over is refused. Stock stays 3/0.

Undo: P-1 is set back to available and can be booked at once.

### S16. A pump that will be ready in time
P-3 is in repair until Friday. Alder wants it from next Monday.
- The booking is accepted with the words that P-3 is in repair now.
- Handing it over while the repair is open is refused. Stock 3/0.
- The repair is finished on Friday; on Monday the hand-over works. Stock 2/1.

Undo: cancel the booking; P-3 stays in repair and nothing else changes.

### S17. How many of a kind are free
Three small pumps, all in stock. For 10 to 12 June, Alder has P-1 and Birk asked for "one small pump" without choosing which.
- Free: 1. If P-3 is lost, free: 0.
- Cedar asks for two: the page says that only 1 is free. The business chooses whether that stops the hire.
- At Birk's hand-over a person picks P-2; it leaves stock, 2/1.

Undo: cancel Birk's booking; free: 2.

### S18. Changing the end of a hire that is out
P-1 is out from 1 June 09:00, agreed to 4 June 09:00. Cedar has P-1 from 7 June 09:00.
- Move the end to 6 June 09:00: accepted, expected price 330.00.
- Move it to 9 June 09:00: refused, Cedar's booking is named, the end stays 6 June.
- Move it to before the hand-over: refused.

Undo: move the end back to 4 June 09:00: expected price 270.00.

### S19. Calling a booking off
P-1 is confirmed for Alder, a delivery job is planned, nothing is out.
- Cancel the booking and take the hire back to Draft: P-1 is free, the unused delivery job is called off. Stock 3/0, no charge.
- A second hire is already out: going back is refused and the page says that the pump must come back first.
- A third has a delivery job with half an hour of recorded work: the job is closed and the half hour is kept.

Undo: agree the first hire again and book P-1 again.

## Out and back

### S20. Hand-over and return
Alder, P-1, agreed 1 June 09:00 to 4 June 09:00. No signature is on file.
- The page says that the contract is not signed. The hand-over is still possible, at 1 June 09:00. Stock 2/1. The rent counts from 09:00.
- Return on 4 June 09:00: stock 3/0, bill 270.00.
- Pressing either button twice moves the pump once.

Undo: void the invoice; the hire and the stock stay as they are.

### S21. The delivery job puts the hire out
The driver presses "Delivered" on the delivery job at 10:15.
- Before the yes the page names P-1, the Depot and 10:15. After it the job is done, the hire is out since 10:15, stock 2/1. All or nothing.
- The office had already recorded the hand-over at 10:00: the driver's press does not change 10:00 and moves no second pump.
- The collection job does the same on the way back: stock 3/0.

Undo: by the hire's own way of taking back a hand-over; the delivery job is named.

### S22. The hand-over was typed wrong
Recorded out 1 June 09:00, really 2 June 09:00. Back 5 June 09:00.
- A person with the right corrects it, with a reason: 270.00 instead of 330.00. The pump's stock history shows 2 June. Stock 3/0.
- A time before P-1 came back from its previous hire is refused.
- If the 330.00 was on an issued invoice, that invoice does not change: a credit of 330.00 and a new bill of 270.00, owed 270.00.

Undo: correct it back to 1 June with a reason: 330.00.

### S23. It never left
P-1 is recorded out on 1 June; on 2 June it turns out that it never left.
- Take the hand-over back, with a reason: stock 3/0, nothing to charge, P-1 is free, the history keeps both entries.
- Refused when the pump was exchanged, is back already, or its time is on an issued invoice.

Undo: hand it over again.

### S24. The return was typed wrong
P-1 out 1 June 09:00, recorded back 5 June 09:00, really 4 June 09:00.
- Corrected with a reason: 270.00 instead of 330.00.
- Refused when it would fall before the hand-over, or when P-1's next hire has already started before the new time.

Undo: correct it back: 330.00.

### S25. The rent stops before the pump is back
P-1 out 1 June 09:00. Alder says on 6 June that the hire stops on 8 June 09:00. It is collected on 10 June 08:00 and in the Depot at 09:00.
- Until 8 June 09:00 the rent runs. Charged 330.00 (7 days), not 510.00 (9 days).
- One collection job is made when the stop is recorded. If the stop moves to 9 June, the same job moves with it. It is done when the pump is in.
- P-1 cannot be booked until 10 June 09:00. Stock 2/1 until then, 3/0 after.
- Without a recorded stop, the rent ends when the pump was collected.
- If it is collected on 7 June 09:00, before the planned stop, a person confirms that the rent ends then: 330.00 (6 days).
- Refused: a stop before the hand-over; collected before the stop that was already reached; any time in the future except the stop itself.

Undo: take the stop back before the collection; the rent runs on and the unused collection job is called off.

### S26. Out of order while it is with the customer
P-1 out 1 June 09:00, back 11 June 09:00, down from 4 June 09:00 to 7 June 09:00.
- "The rent stops": 7 days are charged, 330.00 instead of 600.00. The bill says that 3 days were not charged.
- "The customer pays on": 600.00. "Still works": 600.00.
- Down and not yet ended: the time counts as stopped up to now.
- A start in the future or before the hand-over is refused.

Undo: take the down time back before the bill: 600.00.

### S27. Exchange
P-1 goes out for 10 days. After 4 days it breaks and P-2 takes its place.
- One bill: 600.00. (Two separate hires would have been 330.00 and 330.00.)
- At the exchange: P-1 back at the Depot, P-2 out, stock 2/1, at one moment.
- P-1 goes into a check or a repair and cannot be booked. A delivery and a collection job are made.
- Only a free pump of the same kind is offered, and a reason is asked.
- P-2 can be exchanged for P-3 later; still one bill of 600.00.

Undo: exchange back while P-1 is free and in order. Two more movements, the same 600.00.

### S28. Check after the return
The return opens a check with its questions: hours on the meter, fuel, two photos, damage yes or no.
- Until it is finished P-1 cannot be booked. Stock 3/0.
- Damage without a note is refused. No meter reading asks for a reason.
- "In order": P-1 is free at once.
- "Damage": a repair opens with the failed points; P-1 is free only when that repair is finished.

Undo: a wrong answer is corrected while the check is open; a finished one is followed by a new check.

### S29. Closing
- P-1 is still out: closing is refused, by name. After the return it works.
- The meter reading or the fuel level is missing: refused, with the name of the field.
- Closing all the same needs a reason and is kept in the history.
- P-1 was lost at the customer: the hire can be closed without pretending that the pump came back. Stock then shows what is really there: 2/1, and 2/0 after it is written off, value 8,000.00.

Undo: reopen the hire, if the business has that step.

### S30. Lost at the customer
P-1 is out and is marked lost on day 3.
- New bookings are refused and it is no longer counted as available.
- The rent runs on until a person stops it. Nothing is charged for the pump by itself.
- A person adds a charge of 4,500.00: billed once.

Undo: mark it found: it can be booked again after its return. The charge is credited, 4,500.00.

### S31. Selling or writing off a pump
- P-1 is with Alder, or in a check, or in repair: selling and writing off are refused, each with the reason.
- P-2 is free in the Depot: sold for 5,200.00. Stock 2/0, value 8,000.00, cost of the sale 4,000.00, profit 1,200.00.

Undo: take P-2 back and credit 5,200.00: stock 3/0, value 12,000.00.

## Money and papers

### S32. Fees beside the rent
A hire of 3 days: delivery 75.00; transport 1.5 hours at 80.00; fuel 20 litres at 1.80; collection 60.00.
- While P-1 is out the bill has delivery 75.00, transport 120.00 and fuel 36.00, together 231.00. The collection fee waits.
- After the return: rent 270.00 and collection 60.00, together 330.00. All together 561.00.
- The fuel price on this hire is changed to 2.00 before it is billed: 40.00, only here.

Undo: a fee on an issued invoice is credited; it is then billed again only when a person wants that.

### S33. More hours than agreed
Included: 6 hours a day, 30 a week, 120 a month. Charged from 1 April to 9 May, both days counted: a month, a week and two days, so 162 hours. The meter goes from 500 to 680.
- Used 180, over by 18. The hire shows it. Nothing is charged.
- The same hire where no hours per day are filled in, although two days are left over: no limit is worked out and nothing is shown.
- Fuel out 100 %, in 60 %, and no fuel fee: shown, not charged.
- A person adds 18 hours at 7.00: 126.00, billed once.

Undo: remove the fee before the bill.

### S34. Tax by line
Tax "Standard" is 5 %. Rent 270.00 with Standard, protection 21.60 without tax.
- Alder: tax 13.50, total 305.10.
- Birk is exempt with a certificate: tax 0.00, total 291.60.
- A hire at a place with another rate, 12 %: tax 32.40, total 324.00.
- A line without a tax code: the invoice cannot be issued, and the page says which line.

Undo: void the invoice; the tax goes back with it.

### S35. Deposit
Alder pays 400.00 as security. The bill is 270.00.
- While it is held the 400.00 is owed back to Alder. It is not income.
- 270.00 of it pays the invoice, 130.00 is paid back. Then: held 0.00, owed by Alder 0.00.
- Using more than the invoice still needs, or for another customer's invoice, is refused.
- The security is kept for damage: a charge is billed, and the deposit pays it.

Undo: take the use back: held 400.00, invoice open 270.00.

### S36. Payment in advance with tax in it
Birk pays 630.00 in advance, 5 % tax included.
- 600.00 and 30.00 tax. It later pays an invoice of 600.00 plus 30.00; the tax is counted once.

Undo: pay it back: 630.00, of which tax 30.00.

### S37. Billed ahead, back early
28 days are billed ahead: 840.00.
- Back after 10 days: the time kept costs 600.00, credit 240.00.
- Back after 17 days: the time kept costs 840.00, credit 0.00.
- A business that gives nothing back: no credit in either case.

Undo: void the credit: 840.00 is owed again.

### S38. Wrong invoice already issued
Four days were billed, 330.00; three were right.
- The issued invoice cannot be edited. One press credits 330.00 and frees the time; the next bill is 270.00. Owed 270.00.
- The same after Alder has paid the 330.00: credit left 60.00.
- Above an amount the business sets, a second person approves the credit.

Undo: void the new bill and then the credit: 330.00 is owed as before.

### S39. Bills prepared without anyone pressing
P-1 has been out 28 days, P-2 56 days with one bill already made, P-3 5 days. A fourth hire is only Agreed.
- In the morning two drafts are ready: 840.00 and 840.00. None for P-3 or the fourth hire.
- The same morning's work runs twice: still two drafts. P-3 comes back after 5 days: next morning a draft of 330.00.
- Nothing is issued or sent without a person.

Undo: remove a draft; it is prepared again only when a person asks for it.

### S40. Two pumps on one order
Alder orders P-1 and P-2 together. P-1 is out 10 days, P-2 4 days.
- One order, one invoice with two lines: 600.00 and 330.00, together 930.00.
- With billing every 28 days both pumps are cut at the same moments, counted from the first hand-over of the order.
- The order cannot be closed while one of them is out. Stock 1/2, then 2/1, then 3/0.

Undo: void the invoice; both lines can be billed again, once each.

### S41. Numbers of quote and contract
- The quote gets Q-1. When it is agreed, the contract gets C-1.
- The hire goes back to Draft: C-1 no longer counts and is kept in the history. Agreed again: C-2.

Undo: going back to Draft is the undo. No number is used twice.

### S42. Signing
Alder opens the contract from a link, types a name and signs.
- The signed paper can be opened later exactly as it was signed.
- The dates change while Alder has the page open: signing is refused and the new text must be read.
- Where the business asks for it, a drawn signature stands on the paper beside the typed name.

Undo: the signature is voided with a reason; the hire asks for a new one.

### S43. A customer on hold
Cedar is on hold.
- "Agree" is refused with that reason, for a hire and for a sale. Writing a quote is still possible.
- The same for a customer who is no longer active, and for one who may buy but not hire.

Undo: the hold is taken off and "Agree" works.

### S44. Deleting
- An empty draft can be removed and brought back.
- Refused, each with the reason: a closed hire; one whose pump was ever out; one with recorded work, a sale or an issued invoice; one that still holds a deposit of 400.00.

Undo: a removed draft is brought back with the same contents.
