# PROOF-1: what was run on a database, scenario by scenario

Status: BUILT (first run of the three scenario files; what was not run is named as such)

"Passes" means: run on PostgreSQL, set up only by drafts of Customize's own forms (saved, approved and made live; for the runs on the signed-in pages compiled as the installed application), and by the operations the pages press; every figure is the scenario's own. "Wrong today" is a test whose name starts with TODAY WRONG; it states today's answer and turns red when the cure is in. "Not run" means exactly that: nobody knows yet. Files: `test/postgres/proof-*.test.ts` and `test/unit/proof-refusals.test.ts`.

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
| S10 part of a period | passes, with a corrected figure | 350.00, 450.00, 1,080.00. 8 days and 12 hours: 425.00. The scenario said 450.00 by counting 9 started days; its plan charges a part week by the time used (`prorate`), so 350.00 x 8.5 / 7 = 425.00 is right. A plan with a day of 50.00 charges started days: 450.00 (`billing-rules.test.ts`) |
| S11 month by calendar days | passes as a monthly amount | set up as a price per month for the time used, July is 940.00, expected 930.00, without a word |
| S12 percentages | passes | 666.00 on three lines; 30.00; none; void and again |
| S13 at the reached price | rent alone passes (840.00 on day 16, then 180.00) | with percentages cannot be set up: "Billing as soon as the price is reached is for a rule of time prices only: ... a fee or a percentage is a rule of its own" |
| S14 no two hires at once | passes | the page names who has it. A hire that ends before it starts is saved and agreed; only its booking is refused. With a rule of the owner it is refused in his words |
| S15 which pumps cannot be booked | passes | lost, written off, on its way; also a late one. In repair is S16: nothing recorded tells "tomorrow" from "next Monday", so it is accepted with the warning where the owner allows it (HIRE-RIGHT-1) |
| S16 ready in time | passes since HIRE-RIGHT-1 | booked for later with "P-3 is In repair now"; the hand-over refused while it is, 3/0; then 2/1. The owner ticks "can be booked for later" on the stage |
| S17 how many of a kind are free | cannot be set up beside pumps booked by name | "Pumps is booked by named record; a type is booked either by class or by named record, not both." |
| S18 changing the end | passes since HIRE-RIGHT-1, without a button | the booking's own end passes. Where Hold takes its hours from the hire's dates, the hire's end is not typed past the next customer: refused, with the way out. The button that moves both is HIRE-CORRECT-1 |
| S19 calling off | passes by hand | the unused delivery job stays planned until a person calls it off |
| S20 hand-over and return | passes; typed late since HIRE-RIGHT-1 | 2/1, 90.00 for the time typed, once; refused where another customer had the pump since, and that one is named |
| S21 delivery job puts it out | passes since DELIVER-UNIT-1 | also typed after the agreed end (HIRE-RIGHT-1), before and after the clock settled the booking |
| S22, S23, S24, S26 corrections, never left, down time | cannot be set up | corrections: no change of Customize makes such a button; the engine has it (`correctActuals`). Down time: can be set up since PAUSE-RENT-1; out 3 days, 1 down, 180.00 |
| S27 exchange | passes | 600.00 for one and for two exchanges, also with bills along the way; the exchange opens the check |
| S28 check after the return | passes | with the owner's rules the damage note and the meter reading (or why there is none) are asked |
| S29 closing | refused while out passes; **wrong today** | the hire of a lost pump cannot be closed: "Close cannot go ahead while this record has an open booking: Pump (in use). ..." |
| S30 lost at the customer | passes, without the 4,500.00 charge | 270.00 to the return |
| S35 deposit | paying from it passes | see SCENARIOS-MAKE 1; paying the rest back and the refusals were not run |
| S37 billed ahead, back early | cannot be set up | "prorateAndRefund requires customer credit balances": a bill made ahead gives nothing back by itself |
| S43 customer on hold | passes; an unanswered box since HIRE-RIGHT-1 | a customer whose "On hold" box was never answered is not on hold |
| S44 deleting | refused each time, with the reason since HIRE-RIGHT-1 | booked: "Cancel the booking first"; out: "Return it first"; later: the kind of record that still names it |

Not run: S25, S31, S32, S33, S34, S36, S38, S39, S40, S41, S42.

## SCENARIOS-MAKE
| No. | Result | Expected and got |
|---|---|---|
| 1 deposit used in step with each section | the money passes, by hand | 2,400.00, 3,600.00, 1,500.00 and 700.00 are owed, 1,700.00, 500.00 and 0.00 are left, income 10,700.00. No button works out a section's share: a person types it. Each use ends the hold on the whole deposit, so the rest has to be held again. Odd cents, two at once and the undo were not run |
| 3, 4, 5, 6, 7, 8, 15, 18 | pass | every figure. 4 and 8 need two section types: "A total of a value that shows Sections's numbers can only be shown on Sections, over its own lines." |
| 9 labour type ends | passes since JOB-RIGHT-1, once the owner says it can end | archived while a quote uses it; 525.00 stays, 1,050.00 at 48; a new line is refused it; restored |
| 14 what was agreed is locked | passes since JOB-RIGHT-1, once the owner says what stays | an agreed section is not removed, its lines neither; the agreed price stays 10,000.00; a quote again, it can be |
| 26 parts at real cost | passes with the hoses of REPAIR S2 and S30 | the same buttons; the clamps themselves were not run |
| 33 charges reach one invoice, once | 3,900.00, 4,600.00, 4,600.00 again, void and once more: pass; **wrong today** | a charge on an issued invoice can still be changed, expected refused. It is never billed again. REPAIR S1 g wants that edit to be possible, so the owner decides which of the two is right |

Not run: 2, 10 to 13, 16, 17, 19 to 25, 27 to 32, 34 to 41.

## SCENARIOS-REPAIR (arrived 21:49)
| No. | Result | Expected and got |
|---|---|---|
| S1 a job opened again is not billed twice | passes, steps 1 to 6 and the undo | 182.00, then 68.00, owed 250.00; stock and costs exact. After the void 68.00 again; with the 2 filters back only 32.00 |
| S1 a, b, c, d, e | pass | 68.00 on a new line; 72.00; two windows at once: one draft of 68.00; nothing; the draft grows to 250.00 |
| S1 f "Site visit" | cannot be set up on a job that bills what was taken | the line is billed by no button: "Visit on Pump f, 90.00, does not come from stock and is not billed by this button." A person types it on an invoice |
| S1 g a charge collected, then edited or archived and restored | passes | the known fault does not show here: "Nothing new to collect for this customer and period." each time |
| S2 a one hose came back | passes | credit 11.00, owed 236.00, once. Voiding that used credit is refused with "CAD 11.00 of it is applied to other records" and what to release first (HIRE-RIGHT-1); then 247.00 again |
| S2 b one hose forgotten | passes | 11.00, owed 258.00, void and again |
| S2 f a paid invoice is not voided | refused, with the reason since HIRE-RIGHT-1 | "A payment or credit of CAD 247.00 is applied to it", and what to release first |
| S11 an hour without a price | passes | refused and named; 64.00 once it has a price; the draft removed and made again |
| S25 what an hour costs | passes | 60.00 + 33.00 = 93.00; an entry without a rate is named |
| S30 parts come back at the cost they left at | first case passes | 14 / 70.00, job cost 12.00. A broken one to another place was not run |
| S31 average to the cent | second case passes | 3.33, 6.67, 0.00, and 3 / 10.00 again |
| S34 complete, close, reopen | passes with two rules the owner adds ("clocks stopped", "parts taken"); without them both go through | refused while somebody is clocked in, whether or not there is a rule on Close; Close refused while 1 filter is owed. Tasks, checklist, "Close anyway", roles and two at one moment were not run |
| S36 cancelling | passes since JOB-RIGHT-1, with a rule the owner adds to Cancel | a job with 3 filters taken: the review names 3 EA, CAD 54.00, and the press is refused; put back, it is cancelled |
| S37 when a job is billed | an open job, and 95.00 with 182.00 on one draft of 277.00: pass | a Cancelled job bills nothing. Draft, "Complete makes the draft" and the due date were not run |

Not run: S1 h, S2 c, d, e, g, h, S3 to S10, S12 to S24, S26 to S29, S32, S33, S35, S38 to S41. Of these S2 c, d, e, g and h, S5, S8, S13, S14, S22, S24, S26, S33 and S38 are marked as not built yet in the file itself, in whole or in the main part.

## Signed in as ordinary staff (`proof-hire-staff`)
A clerk and a technician whose roles hold "party read", "item read", "location read", every right on hires and "Move Pumps stock with Pump", for this company.
Works: agree, hold, confirm, generate charges (90.00), close; the technician finishes the check and frees the pump. Stopped:
1. Customers, Items and Locations: "Access denied. Current policy does not allow this data to be shown."
2. New hire: "Relation choices unavailable. The complete set of permitted target records could not be loaded for this relation." A clerk cannot write a hire at all.
3. The hire, the pump and the invoice say "Customer not shown to you", "Stock item not shown to you"; the invoice list cannot be searched.
4. Hand over and Return stop at the last step: "You cannot see the item or the places this moves stock between, so it cannot be confirmed here. Ask whoever manages roles."
