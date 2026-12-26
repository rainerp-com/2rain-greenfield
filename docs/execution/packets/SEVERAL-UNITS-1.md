# SEVERAL-UNITS-1 — one order holds several units, each on a line of its own, and one press bills it

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51891070960
Branch `packet/SEVERAL-UNITS-1`, with `packet/BATCH-270` 7d5a73a14 and `packet/BATCH-273` d977a47d0 (it holds 271 and 272) merged. Critical: money. Code review: ACCEPT at 438940067, reread ACCEPT at 6db97bf02; joined in BATCH-274. Built: slices 1, 2a and 2b, which go live together. Not built: 3 (kind beside name for stock, waits for the lost-unit lanes) and 4 (the rhythm follows the customer). Trades: rental yards, tool cribs, loan units of repair shops, events. No trade word stands in the code.

## What it is
1. **A price on a line.** The price form and the rate plan form take a line. Dates, booking and stage are the line's; customer and currency are its record's (`bindings.drafts.within`, reader 227). A rule without it keeps its bytes.
2. **One Generate, on the order**, no button on a line. It drafts the order's own charges and those of every line that is due onto ONE draft, in one transaction. Each invoice line names its unit and its days: "Unit 1, M-11, 1 to 4 June 2027. 3 days, …".
3. **Left out and named, holding up nobody**, is only a unit that is not handed over, whose hand-over was taken back, or in a stage that is not billed. Anything else wrong stops the whole press and names the unit.
4. **What no longer holds comes off the draft:** a hand-over taken back at the next press, a removed line at once, with its amount said before the yes. A line on an issued invoice is not removed, and the order keeps its customer.
5. **Page, preview, "Ready to bill" (one row for each order), closing and the daily run** speak of the whole order. The run makes one draft for each order and business day. Closing says what is not billed yet, of which units.
6. **Billed one way:** a time price on lines is refused beside "Bill lines", beside "Bill time" when the line books a person, and beside agreed days of the order itself, in whatever order they are added.

## The one order of locks, proved with two connections: ALL SIX HOLD (`two writers of one order`, 15 checks)
Coverage of the ORDER, then of each unit by ID; the draft; the lines by ID, then their order (ADR-0094 point 9, as everywhere); every booking in ONE call; agreed prices last. A return, and an edit of a line on an order with totals, beside the real Generate and the real Issue: each in its turn, PostgreSQL ends none.
| | Holds | The same done wrong |
|---|---|---|
| 1 Two Generates | the second waits, one draft, 720.00 | without the order's row: two drafts |
| 2 Two Issues sharing both units | the second waits, then goes on | one unit at a time, or a price lock between: PostgreSQL ends one (40P01) |
| 3 Issue beside the next period's run | one waits, both finish | as 2 |
| 4 Return or exchange of a unit | waits; the bill has the old use whole or the new | the cursor differs, so an old bill is refused |
| 5 Edit, add, remove, copy lines | they wait or go beside it; a new line is for the next press | the order held before a line that is there: 40P01 |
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
| 720.00 issued, voided and not billed again, then a third unit for 2 days | 180.00, and the page says 180.00 |
| 40 % of an agreed 1,000.00 beside a deposit and two units | 400.00 and 920.00 on two drafts; issued, voided both ways, billed again: once each |

**60 units on one order**, on this sandbox with other suites beside it: page 12 s, list 12 s, preview 15 s, press 21 s, Issue 4 s, daily run 74 s for its list and its item, each of which has a limit of 60 s. Before the reads were shared the preview took 65 s and the run hit its limit. An order whose figure takes longer than 12 s is listed by name and billed by its own step; those behind it go on. 120 lines and 600 periods in one press are the most; beyond that it is refused in words, never cut.

## Test it yourself
1. Customize: a record type "Orders" with a lines table "Units", dates on the lines, "Units" books a thing you own. Add a price rule and choose "Units" as what is billed; the form says who pays is of the Orders.
2. Make an order with three lines, hold and confirm a unit on each, hand over two of them.
3. Take one back after some days. Open the order: one sum, and "Left out: …" for the unit that never went out. Press "Generate charges": one draft, a line for each unit.
4. Remove a line that is on the draft: before the yes it says which amount comes off. Issue the invoice and try to remove another: refused, with the invoice's number.

## Controls (`test/evidence/SEVERAL-UNITS-1.expected-red.json`, 16, each run red for its named reason and restored)
`su-`: order-row-first, use-held-together, two-cursors, billed-unit-never-left-out, stage-of-a-line, taken-back-comes-off, removed-line-comes-off, issued-line-stays, customer-stays, lines-billed-one-way, person-billed-one-way, days-billed-one-way, sum-is-whole, closed-in-sign-in, closed-in-sql, units-need-the-prices.
Older ones: 16 name 0325 now, which holds the live text of the functions restated here; not run again. Eight in `billing-generate.ts` follow the changed text and ran red again: bb1b2-use-cursor-fence-removed, rf1-preview-writes, rb1-periods-on-one-draft, bm1- (5). Two outside the five areas are deleted, their tests stay: batch-258-press-asks-for-a-second-connection, invoice-words-rates-name-nothing.

## Gates
Sandbox: PostgreSQL 16, Node 22.22.2, 4 cores, 15 GB.
- On the joined code: `several-units` 26/0 (locks and money), `-bills` 16/0 and its second world 1/0, `-joined` 4/0, `-sixty` 4/0. Neighbours, 33 files, none red: batch-273-let-go, bill-at-cap, billed-shares-money, billed-stands, billing-binding-possession, billing-many-bindings, booked-stages-billing, charge-so-far, -periods, charges-together, credit-ahead-issue, docgen-bill, generate-pool, hire-corrections, -bills, money-asks-hire, money-asks-let-go-rent, open-item-issue-apply, open-items, prepared-bills (5 files), price-kind-agreed, proof2-hire-money, rate-card, ready-to-bill, record-invoiced, sales-tax-rules, sections-one-bill, staff-finished-goods-closed, time-billing.
- Before the join only, none red: billing-many-possession, billing-supply-posting, charge-so-far-possession, invoice-words-charges, invoice-words-rates, pause-rent-exchange, priced-supply, ready-to-bill-refusals, staff-stored-charge.
- All 483 unit files of the five suites on the joined code: 6,438 passed. Three were red on the way: a list of reader numbers (ours, put right), one put right by the newer tip of 273, one ended by the sandbox for want of memory; each is green since. Not run: the walkthrough files and the compile speed file. `several-units-kind` 1/0.
- Typecheck, eslint and prettier on what changed, `regen-shared --check`, `expected-red validate` (7,741): clean. The schema snapshot was made anew here; two entries sort the other way in this sandbox's locale, so `check:schema` itself is for CI.
- Architecture: the files that hold lists this packet adds to are green on the joined code; all of them ran before the join. Not here, for want of Docker or of a user who is not root: `dependency-boundaries` 87 to 89, `repository-hygiene` 9, `test-lock-observability` 66.

## Not verified / gaps
- No page was clicked in a browser; full CI has not run.
- 120 units on one order were not measured.
- Units that are stock are not booked by kind beside a name (slice 3); payment rhythm by customer is slice 4.

## Decisions
- The migration is `0325_several_units`, the next free number behind 273. It adds one read (`billing_used_units`) and restates `billing_prepare_runs`, `staff_member_closed_part`, `staff_part_waits`, `booking_projection` and `booking_usage_owner` from their last texts; the last two only read the released design once instead of twice.
- Within one press the lines share the reads that are the same for all (prices of one rule and customer). Every booking is compared again under its lock before anything is written.
- The stages a line is billed in are those its booking rule names and what follows them, as BOOKED-STAGES-1 does for a record; the owner reads them before the yes. Without such a rule every stage is billed.
- Closed for signed-in owners until its own review, in the worker and in SQL; no name opens it.
- No new role, permission, account or tax rule. A line takes the tax code of its own charge.

## Beside 271 to 273 (`several-units-joined`)
What a void let go is kept for each unit, stops no other one, and the refusals name the true way out. Shares and units never join or take each other's draft. Closing asks once. A renewed charge goes on from the line of its own unit. No step of another press removes a line, agrees a price or generates charges; a test holds that list, because such a step would have to take the coverage rows first.

## Filed
- "Generate its charges on the record first" is said for a line with more than 60 periods; the press is on the order. A line whose booking was cancelled is called "not handed over yet". A monthly fee of the order beside unit prices is refused too.
- A price rule of the order itself without its dates stops the press of the whole order, in words.
- A stage that leads back to the booked one (reopen) is not billed, for a line as for a record today; the owner reads it beforehand.
