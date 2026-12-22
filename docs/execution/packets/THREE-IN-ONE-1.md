# THREE-IN-ONE-1 — One configured company sells from stock, repairs and rents, on owner-built record types only

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/THREE-IN-ONE-1` from `packet/BATCH-253` 3fe4ec9f6 with `claude/older-controls-254`; since round 1 also `packet/RATE-CARD-1` d4175e954 (merged for the rates). This packet itself is tests and test data only: no product code, migration, reader rung, permission kind, grant, dependency or limit changed. Shards 204 to 211 are provisional.

## Start
- **Exists:** each business alone, clicked from a blank company, and a combined one on the platform's own orders with twelve frozen gaps (COMBINED-BUSINESS-1). **Missing:** all three in ONE company on owner-built types, with books that agree.
- **Slice:** `test/helpers/three-in-one-setup.ts` is the configuration: 26 changes. 21 are drafted by the function the Builder's form or the assistant calls (six are the shipped starter); five are change data written by hand (Fleet units, Pay rates, "A job may take a fleet unit", Rental orders, "the named role approves"). All pass the same parser and apply path.
- **One of each:** one item list, one stock, one customer invoice type for sales, jobs and rentals, one payment type, one set of books. 28 owner-built types link only to Items, Locations and Parties. No platform order, invoice or bill is used.
- **EACH OF THE EIGHT JOURNEYS INSTALLS ITS OWN FRESH COMPANY.** Same configuration, eight copies. Only claim 1 shows the three businesses in one company; claims 2 to 6 each show one part, alone.

## Claims (clicked on the staff pages; figures read on the pages, then in storage). The OWNER presses every step unless another person is named
1. **One company finishes all three (`-together`).** Open at the same time: 4 kits sold, invoiced 40 and paid; a job with 3 kits (7.50), a technician's clocked time, invoiced 165; a loader out with a customer, deposit 300 held. The books then: inventory 5,007.50, receivable 165, deposit 300, revenue 205, cost 17.50. Then all is finished: the job paid; the unit back after two days and billed 225 (200 and a fee of 25), 225 of the deposit used and 75 given back; the 4 kits returned at 10.00 and 40 refunded. End: 7 kits and the loader, inventory 5,017.50, receivable 0, deposits 0, revenue 390, cost 7.50, the trial balance balances. Not in this company: a shipment in parts, a unit's repair, the other rates.
2. **Distribution (`-distribution`):** 7 received at CAD 2.50, order for 10, 7 shipped, 5 more at 3.10, 3 shipped, two typed invoices (35, 15), one paid. End: 2 on hand, value 6.20, receivable 15.00, cost 26.80. Supplier bill and payment are not run, so CAD 33.00 stays accrued. **Goods back (`-goods-back`):** a paid shipment comes back whole at the 17.50 it left at although a dearer lot came in between; invoice voided, 35 refunded.
3. **Repair (`-repair`):** 3 parts at CAD 7.50 on the job. The TECHNICIAN clocks in and out and confirms the slip the owner prepared. At CAD 36.00 an hour the job shows the labour of a few clocked seconds to the cent; this cost is on the job only, not in the books. Invoice 165.00, paid. The technician's menu names the invoices, but the list and the invoice both answer with a refusal.
4. **Rental (`-rental`):** a quote cannot book before it is approved. The APPROVER (named role) approves. A CLERK with the very same permissions in another role is offered no Approve, and the same decision sent without the button is refused; the owner, who asked, is offered none either. Then unit booked, CAD 300 held as owed back, out, back within the hour: one started hour at 25 and the fee once (a second press adds nothing); 50 of the deposit used, 250 given back.
5. **What a rental costs (`-rates`),** 25 an hour, 100 a day, 400 a week, 1,000 a month in one rule, fee of 25 apart: 3 hours 75; agreed from day 9 but collected on day 7 and back early on day 5: 200 (from the agreed start it would be 400); agreed two days, back after nine: 600; three weeks: 1,000 (not 1,200). The page says why each time.
6. **Repair between two rentals (`-fleet`):** "Take unit in" on the job puts the unit in repair and it cannot be booked until the job returns it. A unit booked earlier and then sent to repair with the unit's own "Send to repair" cannot be handed over.

## What works and what does not, for this configuration (the old frozen list is untouched)
| Step | State | What a person sees | Missing generic block, smallest slice |
|---|---|---|---|
| A1 Ordinary staff sell, receive, rent, take money | **not tested, probably blocked** | the owner, who holds every permission, did it all. A role given for one company does not see shared items and customers (seen with technician, approver, clerk) | a company role reading shared items and contacts: a permission ruling, yours |
| D1 Buy, receive at cost | works | supplier bill and payment not run here (STARTER-INSTALL-1 ran them) | |
| D2 Ship part, then the rest | works | types how many; sees what is still owed | |
| D3 Invoice one shipment | workaround, **double billing possible** | types the invoice; nothing ties it to the slip, and "Bill lines" afterwards drafts the whole order again (seen: CAD 50 billed, then CAD 50 more) | BILL-TAKEN-1, PRICED-SUPPLY-1 (place marked in the test) |
| D4 Take a whole shipment back | works, with a trap | back at what it left at, but owed to the customer again until a person closes the order (seen: 7) | a return that asks "send again?" |
| D5 Take part of a shipment back | blocked | only the whole slip | RETURN-PART-1 (0235) |
| D6 Money for a return | workaround | release, void, refund, issue: four steps | a credit note for part of an invoice |
| D7 Bank the money received | gap | receipts stay in 1050 Undeposited funds, refunds leave 1010 Bank, so Bank ends below zero (seen: -115) | a deposit slip that moves receipts to the bank |
| R1 Parts to the job at cost | workaround | technician sees item and customer "not shown to you" and cannot prepare the slip; the owner does. Their role must also read purchase orders, receipts and supplier bills | as A1 |
| R2 Clocked time at a pay rate | works | labour cost and margin on the job, owner only; not posted | |
| R3 Bill the time | workaround | the charge is typed | HOURS-TO-BILL-1 |
| R4 Profit of a job | partly | margin stays -7.50 after CAD 165 is invoiced | billed lines keep their job link |
| R5 Cost of a rental or of a unit | blocked | one record type per company can collect cost, and Jobs has it | COST-MANY-1 |
| N1 Quote approved by a named role | works | the approver reads price and dates, the customer is "not shown to you" | as A1 |
| N2 Customer signs | not here | a person presses Agree | SIGNED-MOVE-1, CONTRACT-DRAFT-1 (place marked) |
| N3 Book the unit | workaround | start and end are typed again; nothing compares them with the order's | take the hours from the order's own dates |
| N4 Unit is stock; out, back | works | the review names the item and both places | |
| N5 Bill the time out and a fee | works | right amount at the cheapest rates | BOOKED-STAGES-1 for stages |
| N6 Deposit held, used, given back | works | release, void, apply, refund: several steps | one step that releases and voids |
| N7 Unit in repair, one job | works | still in the pick list, refused at Confirm | leave blocked units out of the list |
| N8 Unit in repair, **two jobs** | **gap** (`-one-unit`) | job B's "Take unit in" is accepted as "already In repair"; job A returns the unit, and it is booked while job B still says "Unit in repair". By reading, "Back in service" on the unit does the same. A job's plain Open and Close never block its unit | BOOKING-EDGES-1: each record keeps its own hold |
| N9 **A booked unit looks like free stock** | **gap** (`-one-unit`) | on hand 1, owed 0; a sales order shipped it, and the hand-over then said "not enough" | stock issue and "available" read the bookings |
| N10 Several units, or a replacement | workaround | one hand-over per order: "Start a new Rental orders for the next rental" | several hand-overs on one record |
| N11 Hand-over typed in after the booked time ended | gap | "This booking changed since you opened it", each time (seen) | record a late hand-over, or say what is wrong |
| N12 Stock recorded more than 7 days late | gap | refused with a code instead of words; no screen changes the 7 days | a sentence, and a company setting |
| N13 The fleet's wear | blocked | a loader stays at CAD 5,000 | depreciation; accounting choice, yours |
| C1, C2 | gap | the role screen shows three boxes "Rental orders read (Rental orders)"; a used SKU has no plain sentence | name the price rule on its reads; a sentence |

## Fixtures (everything not done by a person)
- The configuration is installed as the deployment's own compiled application, as COMBINED-BUSINESS-1's shards do: the same parser, compiler and release verification, but not sent, reviewed and approved change by change.
- The two hosting steps (install, owner invitation), as in every clicked journey. The staff worker runs with its documented setting `STAFF_WORKER_UPGRADES=hold`. Home, the Staff and Decisions pages and handed-over addresses are opened by address.

## Controls (`test/evidence/THREE-IN-ONE-1.expected-red.json`)
Six, each red for its declared reason and restored green here, in a worktree of its own: `tio-return-wrong-cost` (distribution), `tio-technician-sees-invoices` (repair), `tio-quote-booked-unapproved` and `tio-rental-billed-agreed-time` (rental), `tio-unit-in-repair-booked` (fleet), `tio-deposit-as-income` (together). Three change the configuration, three change the product. On an earlier order of the fleet journey the fifth also showed the unit being booked while in repair.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- PostgreSQL, 1/1 each: `three-in-one-distribution` 242 s, `-repair` 237 s, `-rental` 234 s, `-fleet` 266 s, `-together` 268 s, measured with one to three other jobs beside them (`-rental` 280 s with three). About 85 to 110 s of each is the install. Database 114 MB at the end; the fixture uses `LINEAGE_INSTALL_VOLUME`.
- Unit `three-in-one-setup` 5/5. Architecture, whole suite: 398 of 404; the six reds are the known ones that need a real docker or a non-root user (four matrix lock cases, two lease cases).
- `tsc` (5120 MB) 0 errors; eslint and prettier clean on touched files; `regen-shared --check` current; expected-red `validate` OK (5086 entries).
- **Not verified:** full CI and hosted runners; the older journeys (no file of theirs was edited); the configuration sent through review and approval; what a worker without the `hold` setting does to this application.

## Test it yourself
1. Install PostgreSQL as the lane brief says; `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`.
2. `node --import tsx --test test/postgres/three-in-one-together.test.ts` (about 4 minutes): one company sells, repairs and rents, and the books agree. `-distribution`, `-repair`, `-rental` and `-fleet` run each business through.
3. `node --import tsx --test test/unit/three-in-one-setup.test.ts` (20 s) reads the configuration alone.

## Decisions
- A job's own Open and Close stay for customers' equipment; "Take unit in" and "Return unit to service" are two more moves for our own unit, because a linked step stops when its link is empty.
- A rental order cannot be closed while its unit is out (the existing "release first" choice). A repair of our own unit is a job for a party named "Own fleet".
- The starter chart has two cash accounts and a refund needs one, so 1000 is switched off, as in the earlier journeys. No tax, currency or variance account was chosen.
- Five files rather than three, so each stays under 300 s.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "THREE-IN-ONE-1", "base": "a970f63e3ff8cfeed98984dc830af63d17d9bdf6", "head": "c8513ecb11d69c578e67d84714a499a377490336", "changedPaths": [".github/workflows/ci.yml", "package.json", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/THREE-IN-ONE-1.expected-red.json", "test/helpers/reachability-producers.ts", "test/helpers/three-in-one-setup.ts", "test/helpers/three-in-one.ts", "test/postgres/three-in-one-distribution.test.ts", "test/postgres/three-in-one-fleet.test.ts", "test/postgres/three-in-one-rental.test.ts", "test/postgres/three-in-one-repair.test.ts", "test/postgres/three-in-one-together.test.ts", "test/unit/three-in-one-setup.test.ts"], "symbols": [{"path": "test/helpers/three-in-one-setup.ts", "name": "composeThreeInOne"}, {"path": "test/helpers/three-in-one.ts", "name": "withThreeInOne"}]}
```
