# SEVERAL-UNITS-1 — one order holds several units, each on a line of its own, and one press bills it

Status: BUILDING (code complete; last suites running)
CI tier: pending full
Branch `packet/SEVERAL-UNITS-1`, with `packet/BATCH-270` 7d5a73a14 merged. Critical: money. Built: slices 1, 2a and 2b, which go live together. Not built: 3 (kind beside name for stock, waits for the lost-unit lanes) and 4 (the rhythm follows the customer). Trades: rental yards, tool cribs, loan units of repair shops, events. No trade word stands in the code.

## What it is
1. **A price on a line.** The price form and the rate plan form take a line. Dates, booking and stage are the line's; customer and currency are its record's (`bindings.drafts.within`, reader 227). A rule without it keeps its bytes.
2. **One Generate, on the order**, no button on a line. It drafts the order's own charges and those of every line that is due onto ONE draft, in one transaction. Each invoice line names its unit and its days: "Unit 1, M-11, 1 to 4 June 2027. 3 days, …".
3. **Left out and named, holding up nobody**, is only a unit that is not handed over, whose hand-over was taken back, or in a stage that is not billed. Anything else wrong stops the whole press and names the unit.
4. **What no longer holds comes off the draft:** a hand-over taken back at the next press, a removed line at once, with its amount said before the yes. A line on an issued invoice is not removed, and the order keeps its customer.
5. **Page, preview, "Ready to bill" (one row for each order), closing and the daily run** speak of the whole order. The run makes one draft for each order and business day. Closing says what is not billed yet, of which units.
6. **Billed one way:** a time price on lines is refused beside "Bill lines", beside "Bill time" when the line books a person, and beside agreed days of the order itself, in whatever order they are added.

## The one order of locks, proved with two connections: ALL SIX HOLD (`two writers of one order`, 15 checks)
Coverage of the ORDER, then of each unit by ID; the draft; the order, then its lines by ID; every booking in ONE call; agreed prices last. Generate, Issue, Void and Return alike.
| | Holds | The same done wrong |
|---|---|---|
| 1 Two Generates | the second waits, one draft, 720.00 | without the order's row: two drafts |
| 2 Two Issues sharing both units | the second waits, then goes on | one unit at a time, or a price lock between: PostgreSQL ends one (40P01) |
| 3 Issue beside the next period's run | one waits, both finish | as 2 |
| 4 Return or exchange of a unit | waits; the bill has the old use whole or the new | the cursor differs, so an old bill is refused |
| 5 Edit, add, remove, copy lines | they wait or go beside it; a new line is for the next press | a line held before its order: 40P01 |
| 6 Void, and a price agreed on a unit | a Void is seen whole when all is read in one statement | unit by unit: half of it; price before coverage: 40P01 |

## Exact figures on PostgreSQL
| Case | Amount |
|---|---|
| 90.00 a day: A 3 days, B 5 days, exchanged on the way | 270.00 + 450.00 = 720.00 on one draft; issued, voided, billed again once each |
| three people press at once | one draft, 720.00 |
| daily run, three units out on two days, 28 days | 2,520.00 each on two drafts, one for each day |
| a deposit of the order beside two units | 200.00 + 270.00 + 450.00 on one draft |
| 28 days ahead with 12 %, back on day 22, found out later | 1,680.00 billed, 224.00 given back, of that unit alone |
| 60 units, 28 days | 151,200.00 |

**60 units on one order**, on this sandbox with other suites beside it: page 11 s, list 10 s, preview 15 s, press 17 s, Issue 3 s, daily run 66 s for its list and its item, each of which has a limit of 60 s. Before the reads were shared the preview took 65 s and the run hit its limit. 120 lines and 600 periods in one press are the most; beyond that it is refused in words, never cut.

## Test it yourself
1. Customize: a record type "Orders" with a lines table "Units", dates on the lines, "Units" books a thing you own. Add a price rule and choose "Units" as what is billed; the form says who pays is of the Orders.
2. Make an order with three lines, hold and confirm a unit on each, hand over two of them.
3. Take one back after some days. Open the order: one sum, and "Left out: …" for the unit that never went out. Press "Generate charges": one draft, a line for each unit.
4. Remove a line that is on the draft: before the yes it says which amount comes off. Issue the invoice and try to remove another: refused, with the invoice's number.

## Controls (`test/evidence/SEVERAL-UNITS-1.expected-red.json`, 16, each run red for its named reason and restored)
`su-`: order-row-first, use-held-together, two-cursors, billed-unit-never-left-out, stage-of-a-line, taken-back-comes-off, removed-line-comes-off, issued-line-stays, customer-stays, lines-billed-one-way, person-billed-one-way, days-billed-one-way, sum-is-whole, closed-in-sign-in, closed-in-sql, units-need-the-prices.
Older ones only follow functions restated here (11, in APPROVE-BY-AMOUNT-1, BATCH-266, BATCH-268, BOOKING-1, CLOCK-FIX-1, LINK-DAYS-1, PREPAID-SPREAD-1, ROLE-CHOICES-1): the file they name is 0304 now; not run again.

## Gates
Running.

## Not verified / gaps
- No page was clicked in a browser; full CI has not run.
- The time of the daily run for 60 units is near its limit on a slow machine: scheduled work decides every right anew, by design. More than about 60 units still out on one order: press by hand.
- Units that are stock are not booked by kind beside a name (slice 3); payment rhythm by customer is slice 4.

## Decisions
- The migration is `0304_several_units`, not 0310: the runner refuses a gap in the numbers. The join renumbers. It adds one read (`billing_used_units`) and restates `billing_prepare_runs`, `staff_member_closed_part`, `staff_part_waits`, `booking_projection` and `booking_usage_owner` from their last texts; the last two only read the released design once instead of twice.
- Within one press the lines share the reads that are the same for all (prices of one rule and customer). Every booking is compared again under its lock before anything is written.
- The stages a line is billed in are those its booking rule names and what follows them, as BOOKED-STAGES-1 does for a record; the owner reads them before the yes. Without such a rule every stage is billed.
- Closed for signed-in owners until its own review, in the worker and in SQL; no name opens it.
- No new role, permission, account or tax rule. A line takes the tax code of its own charge.

## Filed
- A stage that leads back to the booked one (reopen) is not billed, for a line as for a record today; the owner reads it beforehand.
