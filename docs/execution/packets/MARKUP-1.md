# MARKUP-1 — Cost plus a mark-up for more than parts, and outside work at the price of its order

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/MARKUP-1` from `packet/BATCH-274` 2d55460ef. Critical: money. All names and amounts are invented. No migration, role, permission, ledger role, account or tax rule; no new kind of change; no question for the owner. Closed in the real sign-in with its kind (`STAFF_KINDS_AFTER_OWN_REVIEW`), so `staff_member_closed_part` needs no new row. Code review ACCEPT at `dd2dc4ff5`; joined in BATCH-275.

## What a company can do now (Customize, "What a field starts as")
1. **A price starts from a cost on the line itself**, typed, worked out there, or itself taken from the ordered line, plus the owner's table by cost or plus so many percent (less with a minus). It may be typed over, and what was typed stays.
2. **Money in the currency its own record names** (jobs, orders) may start too. The currencies are compared at each save: two different ones leave the field empty and say so. Nothing is converted. The currency of the record that takes the amount is required and fixed at creation, or the rule is refused and names the field to fix (C4).
3. **One percentage counts for every line of a list** (ruling R1). Travel at 30 % and outside work at 20 % are two lists, each with its own rule and bill button, on one draft; or a table by cost. The form and the approver's text say it.

## The figures (by hand, in the tests)
| The line | Cost | Price |
|---|---|---|
| outside work ordered at 120.00, plus 25 % | 120.00 | 150.00 |
| travel and freight at 30 % | 31.20, 22.00 | 40.56, 28.60 |
| outside work at 20 % | 120.00 | 144.00 |
| 100 holes at 0.33 plus 25 %: 0.41 each | 33.00 | 41.00 |

REPAIR S14: one invoice of 395.16 and nobody types a price; pressed again nothing; void, and 395.16 again. REPAIR S33, one job with "Ordered cost", planned cost and margin, each amount once:

| Step | Posted | Ordered | Together | In the margin and beside the plan |
|---|---|---|---|---|
| ordered at 120.00, the customer billed 144.00 | 0.00 | 120.00 | 120.00 | nothing; the page says that what is ordered is in no margin |
| the supplier's bill of 135.00 issued | 135.00 | 0.00 | 135.00, "15.00 more" | 135.00 |
| that bill void | 0.00 | 120.00 | 120.00 | nothing |
| a bill of 110.00 instead | 110.00 | 0.00 | 110.00, "10.00 less" | 110.00 |

## When the cost changes afterwards
- **The price never moves by itself.** Its note says "Cost 120.00 plus 25 %. Since then: Cost 135.00 plus 25 %, which makes 168.75, 18.75 more than here", and that a person who empties the price and saves takes that. The same when the cost follows another order (R6), or the line works it out again because its job changed (R5).
- **Emptied by a person it is worked out again, on a drafted bill too** (B1). Before, the line came off the bill in silence. This holds for every starting value. One that was already empty is still not filled on a bill.
- On an issued bill, or once agreed, the note offers no way that is closed: "so it stays at 150.00. Now it would be 168.75, 18.75 more: put the difference on a line of its own", or for less, a credit.
- **The supplier's bill does not touch the line** (R3): the job says 135.00 and "15.00 more"; the line keeps its cost and price, and its note says nothing until a person sets the line's cost.
- 0.00 is a cost and makes 0.00, which stays; an empty cost makes no price and is filled later (R7).

## Who sees it
- A cost on a line is an ordinary field: whoever reads the line reads it. The approver reads which roles do. Hidden from a role, it takes the price, the note and every total made of them with it.
- A price shown without its cost (the tick) needs a mark-up that can be hidden. A percentage stands in the rule itself, so it is refused, by form and by hand, and so is a change from a table to a percentage while a role has the tick. The way out it names works: a table with one record gives the same price (B2 a).
- Refused as well when the role sees all that the hidden cost is worked out from, through any steps, or the ordered amount it was taken from; the fields are named (B2 b).

## The reviews (`claude/review-MARKUP-1`)
- Design read, REVISE at 3b458f066: B1, B2 (a) and (b) cured, R1 to R8 built in.
- Code review, REVISE at eac3ca6dc, five points, each with a test that was red first. **C1** the note always fits its 240 characters: names are shortened, then the advice goes, never an amount; before, a save lost it and an approved cost or an edit of the job failed. **C2** a company's own calculation runs after the price is made, so it may set nothing the price is made of, also through a formula, in either order. **C3** a price typed after the cost changed gets its own difference (160.00: 8.75 more). **C4** the currency, above. **C5** a cost that is a visible amount plus a percentage of the design, or plus a table the role sees, counts as seen for the tick.

## Company B
Its release bytes, offers, prompt and approver's text are the same. `company-rule-pins.json` moved for two digests: of 95 kinds only `declareStartingValue` reads differently (the new `percent` and its words); both texts were printed and compared. A rule without the new parts keeps its bytes and its reader; the new forms ask for operation reader 242.

## Limits
- The cost of a line that starts from an order is read once. A later change of the order changes no line, as with every starting value.
- After a change of the table or of the percentage a saved price says nothing until its cost changes: its note names the figures it was made with.
- "Where there is none, it starts as" is not offered for money whose record names its currency: a set amount would have none.
- The link of a line cannot be changed after it was saved (as before), so R6 is proved on a record of its own.
- A price once made with a percentage and then with a table can be shown by the tick; whoever can read the older design, or hears the percentage, can work the old costs out.
- A cost or price asked by the press of a move looks nothing up (as before, D5).

## Controls (`test/evidence/MARKUP-1.expected-red.json`), 10, each run red for its declared reason and restored
`mark-up-moves-by-itself`, `-two-currencies-as-one`, `-comes-off-the-draft` (B1), `-taken-twice`, `-tick-on-a-percentage` (B2 a), `-cost-worked-out-in-sight` (B2 b), `-on-an-older-server`, `-before-a-calculation` (C2), `-currency-changes-later` (C4), `-cost-plus-a-read-percentage` (C5). Five older ones whose text moved keep their claim, red and restored too: `start-converts-a-currency`, `start-adds-to-what-was-approved`, `start-forged-evidence` (LOOKUP-KEEP-1), `read-scope-tick-not-the-cost` (READ-SCOPE-1), `logic-block-site-rederive` (SANDBOXED-LOGIC-2). None was deleted.

## Gates (sandbox: Node 22.22.2, PostgreSQL 16)
- Types, production types, eslint and prettier on touched files, `regen-shared --check`, shard check, boundaries, release lineage, app-release, `expected-red validate`: green.
- PostgreSQL, 0 failed. Own: `mark-up` 12, `mark-up-links` 1, `proof2-repair-stock` 14 (S14 and S33 there). Neighbours: `starting-values` 11, `-billed` 5, `-links` 3, `-rights` 2, `-withheld` 7, `-clicks` 4, `-agreed` 7, `role-shown-prices` 9, `role-hidden-starts` 3, `mark-up-unseen` 5, `ordered-cost` 5, `-clicks` 1, `cost-plan` 11, `proof2-repair-hours` 22, `-clicks` 4, `proof2-cured` 8, `customer-own-rate` 3, `price-lists` 6, `line-fill` 1, `record-invoiced` 1, `logic-block-rederive` 1. Most neighbours ran on d7ae0dcfb, before the last change of the product (a20576179: the lowest price asks its currency, and the note where a table gives no answer); the three own files, `starting-values`, `-agreed`, `role-shown-prices`, `proof2-repair-clicks` and `proof2-cured` ran on it.
- Unit folder: 5,537 tests, 7 not ok. Cured and run again: company B's two digests, the list of reader numbers. Red on the untouched base too: `new-change-kind`, one case. The other four are `compile-perf-combined`, over its 90 s on the busy machine; alone it passes, 5 of 5.
- Part pairs, architecture, compiler, integration, agent and web: 2,882 tests, 11 not ok. Nine are red on the untouched base alike: eight need Docker or a user who is not root, one is the web renderer case that a later commit of BATCH-274 cures. Two are the compile budget, which asks for an idle machine; alone it passes, 7 of 7.

**Not verified:** full CI; a real model; the real sign-in, where the kind is closed; the new form in a browser (its input is tested as the form drafts it).

## For the join
Operation reader 242 (240 in the lane), shards 595 and 596 are provisional. `resolveStartingValues` and `resolveStoredValues` take the pinned view now. Nothing of LOST-UNIT-1A or -1B was read.

## Filed
- After a void the note says "on an issued bill" until the cost changes again; emptying works. Emptied on a drafted bill with no cost, or none the table covers, the price is blank and the line leaves the draft, named at the press.
- A currency emptied in the same save is compared with the old one. "Ordered cost" and a first bill for a part: SMALL-GAPS-271, not touched.
- The names of a rule are kept as the labels read when it was set, so a renamed "Cost" keeps its old name in the notes (as before).

## Test it yourself
1. Customize: on a job, a line table "Outside work" with Cost and Price. "What a field starts as": Price, from "Cost of the same record", 25 percent. Read the sentences, approve, go live.
2. Add a line with a cost of 120.00 and leave the price empty: 150.00, "Cost 120.00 plus 25 %".
3. Change the cost to 135.00: the price stays, and the note says 168.75, 18.75 more. Empty the price and save: 168.75. Do the same while the line stands on a drafted invoice, press the bill button again: the draft follows.
4. Issue the invoice and change the cost: the note names no way to change the price, only a line of its own or a credit.
5. "Ordered cost": order the work at 120.00 for the job, then issue the supplier's bill of 135.00: the job costs 135.00 and says 15.00 more.
6. Or (about 4 minutes): `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/mark-up.test.ts`
