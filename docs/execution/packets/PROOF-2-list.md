# PROOF-2: every scenario of the three files, run on a database

Status: BUILDING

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
| S7 a price for each kind | passes since PRICE-KIND-1 | 600.00, 920.00, 700.00; 3 days of a barge 700.00, never 0.00; Birk's own 360.00, Alder 420.00; a kind without a price makes no bill and the page says "no price is published for it yet". `proof2-hire-money`; own price ended: `proof-hire-rules` |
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

## SCENARIOS-MAKE

| No. | Result | Expected and got, or the refusal word for word |
|---|---|---|
| 1 deposit used in step with each section | passes, the rest held again by hand | owed 2,400.00, 3,600.00, 1,500.00, 700.00; left 1,700.00, 500.00, 0.00; income 10,700.00. Each bill names its share (800.00, 1,200.00, 500.00). Three sections and 100.00: 966.67, 966.67, 966.66, nothing left. Two people at 40 %: one charge. South taken back: 500.00 held; the deposit is refused a void while North uses it. Each use still ends the hold on the whole deposit; `proof2-make-contract` |
| 2 a finished unit into the fleet | **fails with labour**; without it passes | 653.00 over 2 = 326.50 each, 1,000.00 over 3 = 333.34, 333.33, 333.33, a second press makes nothing, the undo to the last cent, refused while CART-01 is out: pass. Expected 450.00 each with 247.00 of labour, got 326.50. Expected 0.00 in cost of goods sold while building, got 551.00 there and 102.00 in expense until the finish. Expected CART-01 an asset of 450.00 and stock 1, got stock 2 / 653.00: a unit in the fleet stays stock. CART-02 sold for 700.00: cost 326.50, expected 450.00. Two numbered units take two finishes: "Put finished goods into stock one line at a time: one item, one quantity. Take the other lines off."; `proof2-make-build` |
| 3 hours and labour price | passes (PROOF-1, run again) | `proof-make-price` |
| 4 sizes fill tasks and materials | passes (PROOF-1, run again) | needs a second section type; `proof-make-price` |
| 5 prices stay as quoted | passes (PROOF-1, run again) | `proof-make-price` |
| 6 which price a part gets | passes (PROOF-1, run again) | `proof-make-price` |
| 7 outside work has its own cost and price | passes (PROOF-1, run again) | `proof-make-price` |
| 8 a section price, worked out or typed | passes (PROOF-1, run again) | `proof-make-price` |
| 9 labour types end | passes (PROOF-1, run again) | `proof-make-price` |
| 10 the customer's paper lists the sections | cannot be set up as described; typed again it passes | the worked-out total: "Each header binding must name a selected and admitted result field."; the sections of the job: "A table needs selected result fields from a declared child list with the same record ownership." With both typed on the job's own lines: 10,000.00, a later paper 10,700.00, the first unchanged. A made paper cannot be withdrawn; `proof2-make-contract`, `proof2-make-paper` |
| 11 one press makes every work order | **fails**; a press for each section passes | expected 2 with 2 and 1 tasks, got 3 with 0 tasks, also for the section without any; pressed twice and by two people: made once. The section's own button copies tasks, hours, person and note, once. Undo: after both are cancelled the press does not work again: "this record already raised one; open it from the link on that record." |
| 12 two sections share a work order | hours pass; parts cannot be set up | 5.00, 3.00 and 2.00 hours. A take posts its cost on the work order as a whole (the only choice is `record`), so 90.00 and 40.00 cannot be told apart; `proof2-make-build` |
| 13 the next work order follows | passes, set up through the work order | a finished work order makes the next section ready, a person presses; no second one after finishing again or after a cancel; by hand it can be started. Named on the section itself it is refused: "A linked step names another record type."; `proof2-make-contract` |
| 14 what was agreed is locked | passes (PROOF-1, run again) | `proof-make-price` |
| 15 an extra is asked, approved or declined | passes, now with its work order | 10,000.00, 10,700.00, 10,000.00; without an answer "“Answer” on Extra Rail is empty. Write it there first."; with a work order declining is refused, after its cancel it works. That an extra WITHOUT a price cannot be approved was not tried; `proof2-make-contract` |
| 16 an extra alone, joined or waiting | passes, joining by hand | alone: one new work order with 2 tasks; waiting: none; joined: the 2 tasks are typed on the open work order (no button adds them), and taken off again. Its hours by section: scenario 12 |
| 17 the paper for an extra | passes only as typed | -30.00 and 11,050.00 stand on the paper as typed; nothing works them out (as 10). Signature lines were not run; `proof2-make-paper` |
| 18 how long a section takes | passes (PROOF-1, run again) | `proof-make-price` |
| 19 one plan for one machine | all three cases pass | Mon B 6, A 2; Tue A 8; Wed A 2, C 4, and the two others; agreed before the quote; reading writes nothing. "Use these dates" does not exist (SHOP-PLAN-1, slice 2); `proof2-make-plan` |
| 20 the plan follows what happened | passes, but for the word "slipped" | 7 h left after 5 clocked; two days late; not planned on a day gone by; `proof2-make-plan` |
| 21 after another, with it, on a date | after passes; on a date **fails** beside it | P Thursday and Friday, Q Monday. Expected Q on Wednesday, got Monday with the mark that its fixed day is missed; a section that follows none starts on its date; without the date Monday again. "With P" cannot be set up: the plan knows one kind of waiting; `proof2-make-plan` |
| 22 hours belong to a task | passes, but for the running clock | 2.25, one clock at a time, 2.75 after clocking out. Expected 2.75 while 0.50 h run, got 2.25: "Open clocks and removed lines are not counted." Not beside a button that makes the tasks: "A total cannot count records the server writes itself (...). “Make work orders” makes Tasks itself. Total records that people add themselves, or take that action off first."; `proof2-make-build`, `proof2-make-contract` |
| 23 a missing part is ordered and kept | passes, but for the first 2 | 3 still to order, 3 on order, all 5 held, another job takes 0, cost 56.00, put back 5 / 56.00. Expected the 2 on the shelf held at once, got "Only 2 of VALVE is free at this location; line 1 needs 5. Nothing was held."; `proof2-make-build` |
| 24 free stock to the oldest waiting job | **fails** | expected K 4 and L 2, got 0 and 0; whoever presses Open first holds 4, the other is refused; `proof2-make-build` |
| 25 kit parts and materials | passes, the parts typed | 2, 8 and 30, each once; cancelled, nothing is held and stock is as before; an item that is not stock does not stop the work order. That a kit fills them in was not run (MAKE 4 fills lines from a library); `proof2-make-build` |
| 26 parts at real cost | passes | -29.00 / +29.00, one back 21.75; `proof2-make-build` |
| 27 outside work, ordered and billed | billed passes, ordered **fails** | billed 98.00, void 0.00. Expected ordered 102.00 and expected 102.00 on the job, got "1 EA on order" and no amount; `proof2-make-build` |
| 28 what a section cost and earned | cost passes, margin **fails** | cost 85.50 + 29.00 + 98.00 = 212.50; 183.50 with the parts back; a rate from tomorrow changes nothing. Expected margin 387.50 in one figure, got "Invoiced less cost: CAD 473.00" and "Margin after labour -212.50" side by side. An hour without a rate: REPAIR S25. Time on a task has no cost: "Time clocked on Tasks has no pay rate and cannot be billed yet: they are lines of Jobs, and only time clocked on the Jobs itself can."; `proof2-make-build` |
| 29 done, then ready to bill | passes, by stages | not finished with one task open; finished, reopened. No warning that hours run ahead of tasks is offered (not looked for on a page); `proof2-make-contract` |
| 30 billing by percent | passes, but for the undo's order | 33.00, 33.01, 34.00; 66, 50 and 101 refused; the last taken back: 66.01 at 66 %. Expected the first refused before the last, got it taken back; the rest is then billed once and comes to 100.01; `proof2-make-contract` |
| 31 when a section can be billed | passes | refused as a quote and before its work order: "... is Part of the job; bill it once it is In work or Done. Press “Start work” first."; 3,200.00; refused again after the undo. While the section still stands in work with its only work order cancelled it could be billed; `proof2-make-contract` |
| 32 the size of a deposit | **fails** | 2,500.00 and 1,800.00 are accepted; expected 10,000.01 and a second deposit refused, got both held; `proof2-make-contract` |
| 33 charges reach one invoice, once | passes for collected charges (PROOF-1); **fails** for sections billed in shares | expected one draft of 4,600.00, got three drafts, one for each section; `proof-repair-money`, `proof2-make-contract` |
| 34 tax on a deposit | cannot be set up | billing in shares is not offered onto a bill with tax, and a deposit is a payment without tax; tax is the owner's to decide; `proof2-make-contract` |
| 35 unbilled work and the customer's limit | **fails**; cannot be set up | expected refused at 12,200.00, got agreed: the limit on the customer counts nothing of these jobs, and no rule reads what a customer owes ("Expected 'linkedIn' \| 'notBooked' \| ... \| 'signed'"); CREDIT-LIMIT-1 is on hold; `proof2-make-contract` |
| 36 the work order never invoices | passes | closed with 5.00 h and 130.00: no invoice; 600.00 is the only income; void, the 130.00 stays; `proof2-make-build` |
| 37 a job closes when all is billed or dropped | passes by stages; the amount **fails** | refused, naming South and the extra; closes and reopens with the same amounts. Expected refused with South at 40 %, got closed once a person calls South billed; `proof2-make-contract` |
| 38 cancelling a work order | reason, clock and parts pass; a charge **fails** | expected refused while its section has a charge, got cancelled; `proof2-make-build`, `proof2-make-contract` |
| 39 back to a quote | work order and deposit pass; a charge **fails** | expected refused with 3,200.00 billed, got a quote again; `proof2-make-contract` |

## SCENARIOS-REPAIR

| No. | Result | Expected and got, or the refusal word for word |
|---|---|---|
| S1 a reopened job is not billed twice | passes | steps 1 to 6, the undo and a, b, c, d, e, g by PROOF-1 (`proof-repair-bill`, `proof-repair-money`). f passes with a list of other costs and a button of its own: 90.00 once; raising it: "“Sold at” cannot change: it is on issued job invoice JI-..."; then 20.00 once. h passes: "Check JI-... (182.00 typed by hand) of the same customer before you issue the new draft". `proof2-repair-hours` |
| S2 a late correction | a, b, f pass (PROOF-1); c, d **wrong today**; e, g, h cannot be set up | c: expected 3.50 h and 105.00, got 3.00 h and 90.00 while a typed line of 32.00 is billed once. d: expected 2.50 h and 75.00, got 3.00 h and 90.00, owed 215.00 by a credit typed by hand. e: nothing changes a clocked entry. g: on a taxed invoice the form offers no credit "line by line". h: not run |
| S3 machine known by one thing | cannot be set up: the rule; archive and restore pass | "At least one of these" over two or more texts is refused: "The compiler could not prove both a satisfying and violating create example." The first field of a record type is always required. `proof2-repair-records` |
| S4 one serial, one machine | passes | refused three times, also in other letters: "“Serial” already has this value on another active record."; one machine. Archived, its serial is free, and the restore is then refused with the same words. `proof2-repair-records` |
| S5 only the owner's machine | part | two links are not compared ("A required rule must name a supported field on this record."). With an account number typed on customer, machine and visit, a visit for Oak Farm is refused and one for Birch Dairy saved. The customer of a saved record cannot be changed at all. `proof2-repair-records` |
| S6 a meter does not go backwards | passes | 398 refused without a reason, still 410; with it 398; 405 for an earlier day accepted, 398 stays; archived, 410 again. `proof2-repair-records` |
| S9 the hourly price | passes | 106.50, 96.00, 120.00 typed on the job, 106.50 also when the customer's price is 75.00 later; the draft removed and made again. `proof2-repair-hours` |
| S10 price of a part from its cost | passes | all six rows, 13.200 on a new job, 12.375 on the old one, 14.000 after the typed price is taken off; cost and list price are typed by a person. `proof2-repair-records` |
| S11 an hour without a price | passes | PROOF-1, `proof-repair-bill` |
| S12 free of charge | passes without a mark | nothing is owed as long as nobody bills it, 17 / 127.50, 22.50 + 60.00; billed after all 182.00. A part at 0.00 is left out and named. `proof2-repair-hours` |
| S13 one agreed price | passes by its own button | 150.00 alone; reopened, 0:30 more: nothing new to bill; void, 214.00 with that half hour. The buttons for the real work stay there and bill it beside the agreed price if pressed. `proof2-repair-hours` |
| S14 other costs on the same invoice | passes | 395.16 on one draft; a cost at 0.00 is left out and named; pressed again nothing; void, and all five once more. `proof2-repair-stock` |
| S15 tax to the cent | amounts pass; cannot be set up by an owner | 1.01 and 21.11; 0.00 and 20.10; void takes them back. No page writes a tax code, the company's registration or the tax account: "ledger.unmappedRole: northstar.ledger:role.tax_payable ca.gst". The test writes them as an installer. `proof2-repair-hours` |
| S16 an estimate moves nothing | passes | 254.00 worked out, never typed; 14.286; no action on it takes, completes or bills. `proof2-repair-records` |
| S17 yes makes the job | passes | one job, three lines, 2.50 hours, 254.00; again refused; the estimate keeps 3 and 254.00; 101 lines: "There are more than 100 lines to copy. Nothing was changed." `proof2-repair-records` |
| S18 no is written down | passes, the role apart | "“Reason” on S18 is empty. Write it there first. Nothing was changed."; then Rejected, and Accept is refused. `proof2-repair-records` |
| S20 tasks per person and day | passes; **wrong today** for Draft jobs | a kept list "My open tasks": each person their own, by day and order. Expected without the tasks of Draft jobs, got them too: a list cannot be cut by the stage of a linked record. `proof2-repair-records` |
| S21 one clock at a time | passes; **wrong today** for finished jobs | the second job refused, two presses one entry. Expected refused on a Draft, Closed or Cancelled job, got accepted. `proof2-repair-hours` |
| S23 typed and clocked hours | passes | 1.1667 and 2.4167; emptied 1.1667. `proof2-repair-hours` |
| S24 correcting the clock | **wrong today** | no press changes or removes an entry; the only ones are Clock in and Clock out. `proof2-repair-hours` |
| S25 what an hour costs | passes | PROOF-1, `proof-repair-bill` |
| S28 lots and serial numbers | passes | without a lot: "Choose which numbers to take."; L7 9; D1 40.00; again: "number D1 is not on hand"; back, D1 is on the shelf. The owner turns on "Track lots and serial numbers" first. Not where an open job holds its parts: "this step cannot hold numbered stock yet". `proof2-repair-hours` |
| S30 parts come back at their cost | passes; **wrong today** for a removed line | 14 / 70.00 and 12.00; one broken: 15 / 74.00, 14 to take, 8.00; two more leave 13 / 64.00. A line with 5 out is lowered or removed: expected a word, got none; the cost and the slip stay. `proof2-repair-hours` |
| S31 average to the cent | passes | 9 / 45.00 and back (`proof2-repair-hours`); the second case PROOF-1, `proof-repair-money` |
| S37 when a job is billed | part | 5 January 2027 is due 19 January; an open job and 277.00 on one draft: PROOF-1 |
| S38 voiding an invoice | **wrong today** | expected a reason and a question, got neither; the work is always billed again, 182.00. A rule on Void is refused: "“Void” on Job invoice is moved by the system, so it cannot wait for other records." `proof2-repair-hours` |
| S39 due by hours or by date | passes, on days counted from today | 25 left; 18, soon; -1, overdue; overdue by date; next at 1,446 or in four months; without hours refused; opened again 1,240. `proof2-repair-records` |
| S40 the closest rule counts | passes | 700 and 650; "not known" (never done); 700 again. `proof2-repair-records` |
