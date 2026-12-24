# PROOF-2: every scenario of the three files, run on a database

Status: BUILDING (HIRE below; MAKE and REPAIR are being run)

"Passes" means: run on PostgreSQL, set up only by the drafts of Customize's own forms (saved, approved, made live) and by the operations the pages press; every figure is the scenario's own unless the row names another. "Wrong today" is held by a test whose name starts with TODAY WRONG and turns red with its cure. "Cannot be set up" gives the refusal word for word. A file name is one of `test/postgres/*.test.ts` or `test/unit/*.test.ts`.

## SCENARIOS-HIRE
| No. | Result | Expected and got, or the refusal word for word |
|---|---|---|
| S1 cheapest combination | passes | all seven amounts, and the undo. `proof-hire-price` |
| S2 when a day starts | passes | also both nights the clocks change. Back at 09:05: 180.00. `proof-hire-price` |
| S3 bills along the way | passes | 840.00, 840.00, 330.00 and 330.00, 330.00, 180.00; pressed twice, two at once, void and again. `proof-hire-price` |
| S4 calendar month | passes | 660.00 and 180.00, void and again. `proof-hire-price` |
| S5 each customer's rhythm | part | the amounts pass with a record type for each rhythm: 840.00, 840.00, 330.00 and 1,020.00, 990.00, each 2,010.00 (`proof2-hire-rhythm`). A rhythm that follows the customer cannot be set up: "a second time charge would bill the same days twice. Put both rates in one plan." (`proof-refusals`). 30 and 14 days to pay: no change of Customize has a due date worked out from the customer; looked for, not found |
| S6 kept past the end | passes | 420.00; stock 2/1, then 3/0. `proof-hire-price`, `proof-hire-stock` |
| S7 a price for each kind | passes since PRICE-KIND-1 | 600.00, 920.00, 700.00; 3 days of a barge 700.00, never 0.00; Birk's own 360.00, Alder 420.00; a kind without a price makes no bill and the page says that no price is published. `proof2-hire-money`; own price ended: `proof-hire-rules` |
| S8 later price change | passes | 840.00 and 270.00 stay, new hire 300.00, back to 270.00. `proof-hire-price` |
| S9 discount for one hire | passes since PRICE-KIND-1 | 510.00 and 600.00, Birk 600.00; taken off again 600.00. `proof2-hire-money`. A discount written in the price rule still belongs to the customer (`proof-hire-plans`) |
| S10 part of a period | passes, with a corrected figure | 350.00, 450.00, 1,080.00. 8 days and 12 hours: 425.00, scenario 450.00: a part week is charged by the time used (`prorate`), 350.00 x 8.5 / 7. `proof-hire-plans` |
| S11 month by calendar days | passes as a monthly amount | 620.00 and 930.00. Set up as a price per month for the time used, July is 940.00. `proof-hire-plans` |
| S12 percentages | passes | 666.00 on three lines; 30.00; none; void and again. `proof-hire-plans` |
| S13 at the reached price | passes since FEE-28-1 | nothing after 15 days; an hour later 840.00 + 67.20 + 25.20 = 932.40, once; back on day 20 nothing; 180.00 + 14.40 + 5.40 = 199.80; void and again once. `proof2-hire-rhythm` |
| S14 no two hires at once | passes | the page names who has it. `proof-hire-stock` |
| S15 which pumps cannot be booked | passes | lost, written off, on its way; a late one. `proof-hire-stock` |
| S16 ready in time | passes | "P-3 is In repair now"; refused while it is, 3/0; then 2/1. `proof-hire-stock` |
| S17 how many of a kind are free | cannot be set up beside pumps booked by name | "Pumps is booked by named record; a type is booked either by class or by named record, not both." `proof-refusals` |
| S18 changing the end | passes | the booking's own end; the hire's end is not typed past the next customer. `proof-hire-stock`; the button that moves both: `hire-dates` |
| S19 calling off | passes by hand | the unused job stays planned until a person calls it off (`proof-hire-stock`); one with 0.5 hours is called off and keeps them (`proof2-hire-stock`) |
| S20 hand-over and return | passes | 2/1, 3/0, 270.00; twice pressed moves once; typed late. `proof-hire-stock`. That a contract is not signed is said only where the owner adds a signature |
| S21 delivery job puts it out | passes since DELIVER-UNIT-1 | out since 10:15, 2/1; the office first at 10:00: the job is done, still 10:00, no second pump; Collected brings it back, 270.00. `proof2-hire-stock` |
| S22 hand-over typed wrong | passes; the credit by its difference | 330.00, 270.00, 330.00 again; before Birk was back: refused, he is named. On an issued invoice: "It costs CAD 270.00, and CAD 330.00 stands billed. That is CAD 60.00 too much: give a credit for CAD 60.00"; owed 270.00. `proof2-hire-stock` |
| S23 it never left | passes; **its undo is wrong today once the agreed hours are over** | 3/0, "It was never handed over, so there is nothing to charge."; handed over again while the hire runs: 2/1. After the agreed end: expected 2/1, got 3/0 and `booking.stockTransferRequired` ("... is stock, and this step would not have moved its stock. ... Use Hand over or Return on the booking.", which is the button that was pressed). After an exchange: refused. A return is taken back first. `proof2-hire-stock` |
| S24 return typed wrong | passes since HIRE-CORRECT-1 | 330.00, 270.00, 330.00; before the hand-over and after the next hire began: refused, that hire is named. `proof2-hire-stock` |
| S25 rent stops before it is back | passes since PAUSE-RENT-1 | 330.00, without a stop 510.00; collected before the stop 330.00; taken back 510.00; not bookable until it is in. The collection job is made and moved by a person, not by the stop. `proof2-hire-stock` |
| S26 out of order | passes since PAUSE-RENT-1 | 330.00, the bill says "3 days not charged: unit down"; undone 600.00; a start to come or before the hand-over: refused. "The customer pays on" is to record no down time. `proof2-hire-stock` |
| S27 exchange | passes | 600.00 for one and for two exchanges. `proof-hire-price`, `proof-hire-stock` |
| S28 check after the return | passes | `proof-hire-stock`, `proof-hire-rules`. Photos were not run |
| S29 closing | part; **wrong today for a lost pump** | refused while out, and without the readings. The hire of a lost pump: expected closed, got "Close cannot go ahead while this record has an open booking: Pump (in use). ..." `proof-hire-stock`, `proof-hire-rules` |
| S30 lost at the customer | passes | the rent runs on; 4,500.00 billed once, credited, owed 0.00. `proof-hire-stock`, `proof2-hire-stock` |
| S31 selling a pump | @S31@ | `proof2-hire-sold` |
| S32 fees beside the rent | passes, on two invoices | 231.00 while it is out; then 270.00 and 60.00, together 561.00. Expected one invoice of 330.00, got one of 270.00 and one of 60.00: each button drafts its own. A fee has no "later": it is written when the pump is back. 40.00 only on its hire; credited, it is not billed again. `proof2-hire-money` |
| S33 more hours than agreed | passes | included 162, used 180, over 18, nothing charged; without hours a day nothing is worked out; 126.00 once. The days are typed and a month counts as 30 of them. `proof2-hire-money` |
| S34 tax by line | cannot be set up | "BILLING_DRAFT_TARGET_INVALID: every component on a taxed document names a tax code"; a second price rule: "Hire invoice is taxed: choose a tax code for more_hires_rate."; and nothing in the program lets a person enter a tax code or a registration. `proof2-refusals` |
| S35 deposit | passes | held 400.00, no income; 270.00 used, 130.00 left; more than the invoice needs and another customer's: refused; taken back 400.00 and 270.00; a damage of 50.00 paid from it, the rest given back. `proof2-hire-money` |
| S36 payment in advance with tax | cannot be set up | as S34 |
| S37 billed ahead, back early | passes in its own tests | `credit-ahead-press`, `credit-ahead-amounts` (300.00 and 36.00 given back, voided and due again), at their prices; not run at the scenario's 240.00 |
| S38 wrong invoice issued | part | the issued line cannot be edited; a credit of 60.00: owed 270.00. 330.00 credited whole: expected a next bill of 270.00, got "bill CAD 270.00 by hand, and write “...” in the text of that invoice line". An approval above an amount cannot be set up: an approval names a move, never an amount. `proof2-hire-stock`, `proof2-hire-money` |
| S39 bills prepared | passes since REPEAT-BILL-1, when a person presses | 840.00 and 840.00, none for the others; twice at once: the same two; next morning 330.00; none has a number; a removed draft: "not prepared. Its draft invoice was removed, and it was not billed again since." The run without a press waits for an owner's permission (`prepared-bills`). `proof2-hire-rhythm` |
| S40 two pumps on one order | cannot be set up | a hire holds one pump: `booking.slotOccupied`; a second place with its own price is refused as in S5. `proof2-hire-stock` |
| S41 numbers of quote and contract | cannot be set up | a field that numbers itself: "field.type: Invalid option: expected one of "text"|"number"|"date"|..."; only money documents number themselves. `proof2-refusals` |
| S42 signing | not run here; engine tests exist | `contract-sign-browser`, `contract-signatures`; no drawn signature was found |
| S43 a customer on hold | passes | on hold (`proof-hire-rules`); no longer active and may only buy: refused in the owner's words, a quote is still written, then agreed (`proof2-hire-rhythm`) |
| S44 deleting | passes | `proof-hire-stock`; with a deposit of 400.00 held: refused (`proof2-hire-money`) |
