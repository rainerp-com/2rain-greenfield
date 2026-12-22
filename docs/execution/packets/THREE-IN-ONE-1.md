# THREE-IN-ONE-1 — One configured company sells from stock, repairs and rents, on owner-built record types only

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Branch `packet/THREE-IN-ONE-1` from `packet/BATCH-253` 3fe4ec9f6 with `claude/older-controls-254`. Tests and test data only: no product code, migration, reader rung, permission kind, grant, dependency or limit changed. Shards 203 to 207 are provisional.

## Start
- **Exists:** each business alone, clicked from a blank company (OWNER-DISTRIBUTION-1, OWNER-REPAIR-1, RENTAL-FORMS-1, UNIT-STOCK-2, OWNER-DEPOSIT-1), and a combined one on the platform's own orders with twelve frozen gaps (COMBINED-BUSINESS-1).
- **Missing:** all three in ONE company on owner-built types, run by signed-in people, with books that agree.
- **Slice:** `test/helpers/three-in-one-setup.ts` is the configuration, 25 changes, each drafted by the function the Builder's form or the assistant calls (the first six are the shipped starter, unchanged). It is compiled and installed as the company's application. Five browser journeys then run the daily work on it.
- **One of each:** one item list, one stock, one customer invoice type (sales, jobs and rentals all bill onto it), one payment type, one set of books. 28 owner-built types; they link only to Items, Locations and Parties. No platform order, invoice or bill is used.

## Claims (each by clicking on the deployed staff pages; figures read on the pages, then in storage)
1. **Distribution:** 7 received at CAD 2.50, order for 10, 7 shipped, 5 more at 3.10, 3 shipped, two invoices (35, 15), one paid, the first shipment back at CAD 17.50, its invoice voided, CAD 35 refunded. End: 9 on hand, value 23.70, receivable 15.00, cost of sales 9.30.
2. **Repair:** 3 parts off stock at CAD 7.50 on the job; an invited technician clocks in and out at a rate of CAD 36.00 an hour and the job shows that cost to the cent; invoice 165.00, paid. The technician's role opens no invoice.
3. **Rental:** the quote cannot book until the person holding the named role approves it; unit booked; CAD 300 held and shown as owed back; hand-over moves the unit in stock; back; one day at 45 and the fee of 25 billed once (a second press adds nothing); 70 of the deposit used, 230 given back.
4. **Repair between two rentals:** one press on the job puts the unit in repair. It cannot be booked, and a booking made earlier cannot be handed over, until it is back in service. This needed no new code.
5. **All three at once, unfinished:** 3 kits (7.50) and one loader (5,000.00, shown at "Out with customers"); inventory 5,007.50 equals the movements; receivable 165.00; deposit held 300.00; revenue 205.00; cost of sales 17.50; the trial balance balances.

## What works and what does not, for this configuration (the old frozen list is untouched)
| Step | State | What a person sees | Missing generic block, smallest slice |
|---|---|---|---|
| D1 Buy, receive at cost | works | | |
| D2 Ship part, then the rest | works | types how many; sees what is still owed | |
| D3 Invoice one shipment | workaround | types the invoice by hand; "Bill lines" bills the whole order | bill what a slip took: BILL-TAKEN-1, PRICED-SUPPLY-1 (place marked in the test) |
| D4 Take a whole shipment back | works | back at what it left at | |
| D5 Take part of a shipment back | blocked | only the whole slip | RETURN-PART-1 (0235) |
| D6 Money for a return | workaround | release, void, refund, issue: four steps | a credit note for part of an invoice |
| R1 Parts to the job at cost | works, owner helps | technician sees item and customer "not shown to you" and cannot prepare the slip; the owner does, the technician confirms. The slip page also says "Section unavailable" | a company role reading shared items and contacts: a permission ruling, yours |
| R2 Clocked time at a pay rate | works | labour cost and margin on the job, owner only; not posted | |
| R3 Bill the time | workaround | the charge is typed; hours are not turned into an invoice line | price clocked hours at a billing rate onto a line |
| R4 Profit of a job | partly | margin stays -7.50 after CAD 165 is invoiced | billed lines keep their job link |
| R5 Cost of a rental or of a unit | blocked | no cost panel: one record type per company can collect cost, and Jobs has it | cost objects of more than one type |
| N1 Quote approved by a named role | works | the approver reads price and dates, but the customer is "not shown to you" | as R1 |
| N2 Customer signs | not here | a person presses Agree | SIGNED-MOVE-1, CONTRACT-DRAFT-1 (place marked) |
| N3 Book the unit | workaround | start and end are typed again; nothing compares them with the order's | take the hours from the order's own dates |
| N4 Unit is stock; out, back | works | the review names the item and both places | |
| N5 Bill the time out and a fee | works | right amount, but the line's "From" is the agreed start, not the hand-over (seen: "20 Dec to 22 Dec", one day charged) | show the hand-over time; BOOKED-STAGES-1 for stages |
| N6 Deposit held, used, given back | works | release, void, apply, refund: several steps | one step that releases and voids |
| N7 Repair between rentals | works | a unit in repair is still in the pick list and refused at Confirm | leave blocked units out of the list |
| N8 Forgetting "Take unit in" | gap | plain Open and Close on a job leave its unit bookable; "Send to repair" does not say a customer is waiting | a move refused or warned by a linked record's state |
| N9 The fleet's wear | blocked | a loader stays at CAD 5,000 in Inventory | depreciation (groundwork only); accounting choice, yours |
| C1 Role screen | gap | three boxes read "Rental orders read (Rental orders)" | name the price rule on its two reads |
| C2 A used SKU | gap | "a reason this application cannot yet present in plain language" | a sentence for a duplicate code |

Not run here: supplier bill and payment (configured; run by STARTER-INSTALL-1).

## Fixtures (everything not done by a person)
- The configuration is installed as the deployment's own compiled application, as COMBINED-BUSINESS-1's shards do: the same parser, compiler and release verification, but not sent, reviewed and approved change by change.
- The two hosting steps (install, owner invitation), as in every clicked journey. The staff worker runs with its documented setting `STAFF_WORKER_UPGRADES=hold`. Home, the Staff and Decisions pages and handed-over addresses are opened by address.

## Controls (`test/evidence/THREE-IN-ONE-1.expected-red.json`)
CONTROLS_PLACEHOLDER

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
GATES_PLACEHOLDER

## Test it yourself
1. Install PostgreSQL as the lane brief says; `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`.
2. `node --import tsx --test test/postgres/three-in-one-together.test.ts` (about 4 minutes): one company sells, repairs and rents, and the books agree. `-distribution`, `-repair`, `-rental` and `-fleet` run each business through.
3. `node --import tsx --test test/unit/three-in-one-setup.test.ts` (20 s) reads the configuration alone.

## Decisions
- A job's own Open and Close stay for customers' equipment; "Take unit in" and "Return unit to service" are two more moves for our own unit, because a linked step stops when its link is empty.
- A rental order cannot be closed while its unit is out (the existing "release first" choice). A repair of our own unit is a job for a party named "Own fleet".
- The starter chart has two cash accounts and a refund needs one, so 1000 is switched off, as in the earlier journeys. No tax, currency or variance account was chosen.
- Five files rather than three, so each stays under 300 s.
