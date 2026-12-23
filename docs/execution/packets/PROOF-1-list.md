# PROOF-1: what was run on a database, scenario by scenario

Status: IN PROGRESS (first list; the rest follows)

"Passes" means: run on PostgreSQL, set up only by drafts of Customize's own forms that were saved, approved and made live, and by the operations the pages press; every figure is the scenario's own. "Wrong today" is a test whose name starts with TODAY WRONG; it states today's answer and turns red when the cure is in. Files: `test/postgres/proof-*.test.ts`.

## SCENARIOS-HIRE
| No. | Result | Expected and got, or the refusal word for word |
|---|---|---|
| S1 cheapest combination | passes | all seven amounts; the draft removed and made again, once. A draft is removed line first ("record has active dependent records" otherwise) |
| S2 when a day starts | passes | also both nights the clocks change. Back at 09:05: 180.00 |
| S3 bills along the way | passes | 840.00, 840.00, 330.00 and 330.00, 330.00, 180.00; pressed twice, two people at once, void and bill again, and two people with a void between them. Note: drafts nobody issued are made again after the return, one period a press, so one press shows 330.00 where 660.00 stood |
| S4 calendar month | passes | 660.00 and 180.00, void and again. The price form offers no calendar month; the rate plan form does |
| S5 each customer's rhythm | cannot be set up | one time price per record type: "Hires's time is already billed by rate plan ...; a second time charge would bill the same days twice. Put both rates in one plan." |
| S6 kept past the end | passes | 420.00; stock 2/1, then 3/0 |
| S7 a price for each kind | part: own price and its end pass (240.00 against 270.00) | a price per kind of pump cannot be set up: same refusal as S5 |
| S8 later price change | passes | 840.00 and 270.00 stay, new hire 300.00, back to 270.00. An issued line: `MODULE_POSTED_VALUE_FROZEN`. The hire's own start can still be typed over; the next charge then refuses in words |
| S9 discount for one hire | **wrong today** | expected 510.00 and 600.00; got 510.00 and 510.00: a discount belongs to the customer |
| S10 part of a period | 350.00, 450.00, 1,080.00 pass; **wrong today** | 8 days and 12 hours: expected 450.00, got 425.00 |
| S11 month by calendar days | passes as a monthly amount | set up as a price per month for the time used, July is 940.00, expected 930.00, without a word |
| S12 percentages | passes | 666.00 on three lines; 30.00; none; void and again |
| S13 at the reached price | rent alone passes (840.00 on day 16, then 180.00) | with percentages cannot be set up: "Billing as soon as the price is reached is for a rule of time prices only: ... a fee or a percentage is a rule of its own" |
| S14 no two hires at once | passes | the page names who has it. A hire that ends before it starts is saved and agreed; only its booking is refused, unless the owner adds a rule |
| S15 which pumps cannot be booked | passes | repair, lost, written off, on its way; also a late one |
| S16 ready in time | **wrong today** | booking it for next week: expected accepted, got `booking.resourceBlocked` |
| S18 changing the end | the booking's own end passes; **wrong today** | the hire has an end of its own: it can be typed past Cedar's booking, and no button of the page changes the booked hours |
| S19 calling off | passes by hand | the unused delivery job stays planned until a person calls it off |
| S20 hand-over and return | passes; **wrong today** when typed late | a hand-over typed after the agreed end can never be recorded: "This booking changed since you opened it. Check it and try again.", each time; later the page offers only a new hold |
| S21 delivery job puts it out | cannot be set up for a pump that is stock | "A linked step cannot hand over or return a unit whose stock moves with it. Use Hand over or Return on the booking." |
| S22, S23, S24, S26 corrections, never left, down time | cannot be set up | no change of Customize makes such a button; the engine has it (`correctActuals`, `pause`) |
| S27 exchange | passes | 600.00 for one and for two exchanges, also with bills along the way; the exchange opens the check |
| S28 check after the return | passes | |
| S29 closing | refused while out passes; **wrong today** | the hire of a lost pump cannot be closed: "Close cannot go ahead while this record has an open booking: Pump (in use). ..." |
| S30 lost at the customer | passes, without the 4,500.00 charge | 270.00 to the return |
| S43 customer on hold | passes with a trap | a customer whose "On hold" box is empty is refused as on hold too |
| S44 deleting | refused each time | but never with the reason: "record has active dependent records", and for a booked one a bare provider failure |

## SCENARIOS-MAKE
| No. | Result | Expected and got |
|---|---|---|
| 3, 4, 5, 6, 7, 8, 15, 18 | pass | every figure. 4 and 8 need two section types: "A total of a value that shows Sections's numbers can only be shown on Sections, over its own lines." |
| 9 labour type ends | **wrong today** | archiving one that a quote uses: expected archived, got "record has active dependent records" |
| 14 what was agreed is locked | price and new section refused; **wrong today** | an agreed section can still be removed: expected refused, got removed, and the agreed price falls from 10,000.00 to 0.00 |

## Signed in as ordinary staff (`proof-hire-staff`)
A clerk and a technician whose roles hold "party read", "item read", "location read", every right on hires and "Move Pumps stock with Pump", for this company.
Works: agree, hold, confirm, generate charges (90.00), close; the technician finishes the check and frees the pump. Stopped:
1. Customers, Items and Locations: "Access denied. Current policy does not allow this data to be shown."
2. New hire: "Relation choices unavailable. The complete set of permitted target records could not be loaded for this relation." A clerk cannot write a hire at all.
3. The hire, the pump and the invoice say "Customer not shown to you", "Stock item not shown to you"; the invoice list cannot be searched.
4. Hand over and Return stop at the last step: "You cannot see the item or the places this moves stock between, so it cannot be confirmed here. Ask whoever manages roles."
