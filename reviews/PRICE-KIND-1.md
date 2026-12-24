Verdict: REVISE
2a46457ee31b22e7d3f356c538ac68c259f60371
Code review round 1 (Critical, money), against 088454c48. By reading only: nothing was run. The amounts below are worked out by hand from the code.

The core is right: one price store, one rule that chooses, the ruled order, unit and kind frozen at the hand-over, a swap keeps the price, a left-out price is never zero and never mixed, no price is refused in words. All four blockers are about **one thing: a price agreed on the record after a bill or a draft**. There the page promises one amount and the invoice carries another.

## Blockers
**B1. A price agreed while a draft exists is published, shown, and not charged.**
`usablePins` (`billing-charge-set.ts`) drops old pins only when NO line is live. With one issued line it returns all pins, also those a draft that was never issued left behind (`mergedPins`). `terms(at)` in `quote.ts` takes a pin before it looks at the new price.
- The usual rule (one stretch), large pump, billed weekly. Week 1 issued, 600.00. Agreed 500.00 from day 8; Generate drafts 500.00 and pins day 8. The customer gets 450.00; the person agrees 450.00, and the page says "It counts from ...". Generate drafts again: the pin of day 8 still names the 500.00 set. Charged **500.00, not 450.00**. Taking the price back fails the same way.
- A rule priced per 4 weeks, billed every 28 days: the draft of weeks 5 to 8 pins day 29 at 840.00. Agreed 700.00: charged **840.00** again. Without that draft it would be 700.00.
- With nothing issued: publishing does not move the record's revision. Review the price (stored), a colleague presses Generate (draft at the old price, same revision), then Confirm. `billing_publish` looks only at issued lines, the draft stays current and can be issued, its pin stays: the agreed price is never used for the whole hire.
Wanted: a pin holds only for time an ISSUED line bills; a draft older than the record's newest agreed or taken-back price is stale, and cannot be issued. Test all three on PostgreSQL, one control each.

**B2. Under a rule priced period by period the promised day is not true.**
`since` is worked out only for `serviceTerm`. Every rule with ONE time price is priced by month (`windowOf`), so this is a common rule, not a rare one. One price, 90.00 a day, billed every 7 days: week 1 issued, 630.00. Agreed 50.00; the confirmation says "It counts from [day 8] ... from then on it is charged CAD 50.00 per day", and the page repeats it. Week 2 is 14 x 90.00 - 630.00 = **630.00, not 350.00**, and so on until the next month opens. The same confirmation also carries "keeps the earlier price until its next pricing period opens", so it contradicts itself. The record lists this as a gap; the ruling (first period not yet invoiced, and the page says from when) and design change 3 do not allow it.
Wanted: charge from that day, or name the real day everywhere and nowhere the other one.
The same promise fails for a percentage component (a plan drafted through the assistant can have one): its rate is read at the FIRST stretch (`terms(base.opening)`). A 12 % fee agreed to 0 % after bill 1 stays 12 % for the rest of the hire, while the page lists 0 %. No test has a percentage or a fee together with `pricedBy`.

**B3. A discount can make the hire dearer, and nobody is told before Confirm.**
From the agreed day a new stretch begins and the weeks count again from zero. Small pump 90/330/840, billed weekly, 28 days. No discount: 330 + 330 + 180 + 0 = **840.00**. With 10 % off agreed after week 1: 330.00 + 21 days at 81/297/756 = 756.00, together **1,086.00**, which is 246.00 more. Taking a price back restarts the count too. The confirmation shows only the lower prices; "counted from the first time not billed yet" is first read on the invoice.
Wanted (for the orchestrator to choose): (a) keep one stretch: the whole time at the new prices, less what the billed time costs at the new prices. Here 756 - 297 = 459.00, together 789.00, billed time untouched. I recommend this. Or (b) keep the restart, but the confirmation says that days and weeks count again from that day and that the total can be higher.

**B4. After a void, an older agreement beats the newest one and cannot be taken back.**
Record prices are ordered by the day they count from, then by publication (`recordSets`, `headsAt`). Bill 1 (days 1 to 28) issued; 10 % agreed, from day 29; bill 1 voided; 20 % agreed for "The whole record", "No end". Days 1 to 28 get 20 %, from day 29 the older **10 %** (small pump, second 28 days: 756.00, not 672.00). While nothing is billed the page offers no "take back" for the day-29 price (`agreedOnRecord` looks at the start), and taking the new one back leaves it standing.
Wanted: the newest publication for the record replaces every earlier one from its own first moment on. Test: void, agree again; void, take back.

## To fix in the same round (not blocking alone)
1. `forCustomer` passes `frozenAt` only for `serviceTerm`, while the engine freezes the first period of every rule. Kind price 90.00 at the hand-over, 100.00 published on day 5 with a first day in January: the page says 100.00, the bill 90.00; and "10 % off" is taken off 100.00 = 90.00, no discount at all, where 81.00 is meant.
2. For a record's price the confirmation also says "Time that began before that day keeps the prices it started with until it ends" (`reachWords`), against "It counts from ...". Leave it out for kind `record`.
3. Under a rule priced by period a percentage agreed later is taken off the prices of the record's FIRST day, not of the period it starts in.
4. Two equal prices are refused, but not named (the design read asked for it; the record admits it).
5. The record still holds `@@CONTROLS@@` and `@@GATES@@`; no control stands for B1 to B4.

## Checked and right
- **Order:** record; customer for the unit, for the kind, then the list given to the customer (its price for the kind first); unit; kind; everyone. An end or a gap in dates falls to the next one, and the page says why. An ended price never revives an older one.
- **Frozen:** kind changed in mid-hire, unit exchanged, customer given another list, or prices published after the hand-over: the hire keeps what was found. A link that was empty at the hand-over stays empty (`CLEARED`), so a kind given later does not reprice.
- **Another kind booked before the hand-over:** the agreed price is refused in words until it is agreed again. Nothing booked: refused in words.
- **Issued invoices:** never changed; the database refuses a record price for issued time under Generate's own lock. Publish and Generate both take the record FOR SHARE, so I see no deadlock between them.
- **Hand check:** large 3 days 600.00; 7 days and an hour 1,200.00; 30 days 2,100.00; small 15 days 750.00, 16 days 840.00. The early bill and the cheapest rate read the same set (`offered`). Currency: a set in another currency than the plan is refused.
- **Company and rights:** every new read and the check of what a price is for are bound to tenant, environment and company. Prices for a unit or kind go to the publish action, in the program and in the database. No new right, account, tax or table. The older reads refuse such a rule instead of giving the list price; both callers use the new read.
- **What the customer reads:** the invoice line holds the kind's or unit's name only; no list name, no percentage, no price before it.
- **Apps without the choice:** the added keys are all optional and left out, and the selection order for customer, list and everyone is unchanged; the unit test pins a digest from the base (not run by me). Reader 206 keeps an older program out.
- **Migration 0272:** `billing_publish` and `require_record_archivable` compared line by line with 0068 and 0264: only the named additions. No later migration restates the four functions.
- **Controls:** 15, every mutated text stands exactly once at this head, every kill names a test that exists. The older controls that were re-pointed keep their meaning.

## Join
After PAUSE-RENT-1, before HIRE-CORRECT-1. PAUSE-RENT-1 must meet the stretches (`timeOf`, `ratingOf`): test a pause across the day an agreed price starts to count. HIRE-CORRECT-1 can move the first hand-over, and with it `frozen_at`: test it. 0272 must be renumbered and must carry any later text of the four functions it restates.

## For round 2
Only the changes for B1 to B4 and points 1 to 5, with their tests and controls.
