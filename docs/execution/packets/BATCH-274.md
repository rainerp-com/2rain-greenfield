# BATCH-274 — six accepted pieces joined, and their crossings with batches 271 to 273

Status: BUILDING (all pieces joined at `2d55460ef`, join review repaired; the last checks run, batch 273 is not BUILT again yet)
CI tier: pending full
Branch `packet/BATCH-274` from `packet/BATCH-273` `79e378220`, with `d42f5db7b` merged (272 and 273 as they were BUILT). Integrator lane: no new feature.

## Pieces
| Piece | Accepted, joined | Migration, reader | For the owner |
|---|---|---|---|
| PLAN-DATES-1 | `b487a96a4`, `214e32a70` | none, 236 | The work plan keeps a "not before" day and says what decided each start and how late it is. Two pieces of work can be set to begin together. |
| SEVERAL-UNITS-1 | `6db97bf02`, `3634ed936` | 0325, 227 | One order holds several units, each with its own days and price. One press bills all that is due on one draft and names what is left out. |
| CUSTOMER-TERMS-1 | `0013535c8`, `31e0df4fe` | none, 237 | An invoice's due date follows the order, then the customer, then the company. It is read before the yes and never moves afterwards. |
| RECORD-FOLLOWS-1 | `012fcc3d0`, `79e9b5f87` | none, 238 | A job can follow another record: it is made, moved and called off with it, in one yes. One that has begun stays and is named. |
| SHOP-RESULT-1A | `4305e5548`, `a5a4022fd` | 0326, 239 | Income and costs can be kept apart by shop, department or place. Without one the amount says "Not marked". |
| CI-TIMES-1 | `dbfd1a188`, `2d55460ef` | none | The long test machines start first. Nothing changes for a user. |

## Where they meet
1. **Units and due date.** Two units of a 45-day order: one draft, 720.00, dated 3 June, due 18 July. One unit with 14 days of its own: refused with both dates, and only "type the one due date on this draft" is offered. `batch-274-units-due`.
2. **Units and income over months (owed by SEVERAL-UNITS-1): NOT as asked, for the orchestrator to judge.** A generated charge cannot carry months at all, for one unit or several, and could not before these pieces: months typed on its line are refused at Issue by the unit's name, and Generate puts the line back. Changing that is a new feature. The test holds what is true: that refusal; each unit earned by the end of its own days (a draft dated before the second one's last day is not issued); and 90.00 typed by hand over June and July beside the two units, 44.26 and 45.74.
3. **Units and followers.** A line carries the button that gives unused time back and the one that makes its one follower, in either order (`several-units-twice`). A removed unit: the page says that 270.00 comes off the draft and that its collection is called off, one yes does both; where the collection has left, the unit stays on the order. Only for a line; a record of its own is still not archived while its follower is there. `batch-274-line-leaves`.
4. **Followers and the doors of 271 to 273.** Receive with direct delivery, Issue and Void tell what is left to do. Taking an order line off "still to come" goes through the same door and refuses in words. Waiting stock, shares and "do not bill it again" move no stage of the owner's (read in the code, not tested apart).
5. **Followers and the plan.** A job made or moved with its unit stands on its new day at once; agreed work first, the quote after it. `batch-274-followed-plan`.
6. **Days to pay and the other doors.** Issue is the one door; an opening bill and a typed date keep theirs (`opening-bills`, `customer-terms`).
7. **Shops and units.** An invoice for several units leaves its shop empty: "Not marked" until a person fills it.
Owed by RECORD-FOLLOWS-1: (a) without any right on the second type the neutral sentence is said also where none is there yet; (b) what is left to do is read after "Save and place", after a save that leaves one alone, and where the record may not be read.

## Found on the way
- **Lock order, RECORD-FOLLOWS-1, cured.** A press from a page read the first record's company WITH a row lock, before the keys and before its lines. It reads it without one now.
- **Join review, REVISE at `2d55460ef`, one point, repaired.** A unit taken off a record with a follower held the draft invoice before the company; a line typed on that draft goes the other way. Now, as ADR-0094 point 9 has it: the order's coverage, its lines on drafts, the bookings, then the company, then the draft. The same cure covers "Filed 1": an edit of its line on the draft. Red before, green now, each on two connections (`batch-274-line-leaves`): beside Generate, beside a typed line or a line fill (company, then draft), beside an edit of the line; PostgreSQL ends none.
- **Can the coverage row cross with keys or turns? No.** The coverage is taken after every key and turn of the press, and Generate, which holds it, asks for no key and no turn.
- The assistant's short list (cured on 273 too), and `still-to-come.ts` on the list of doors that mint a confirmation. **For the join review: please read that door too.**

## The general rule: does a compile check become stricter for something that could be live?
No, for all: each new refusal needs the piece's own new choice. SEVERAL-UNITS-1: a price on a line was refused before. RECORD-FOLLOWS-1: "a button on a line makes one record, once" replaces a refusal of every button on a line.

## Customer B
Both texts compared after each piece: release, prompt and approver's text are the same bytes; new are only the offers, schemas and words of the new kinds.

## Shards
594 (CI-TIMES-1's measured times kept, no repack asked). The evidence download fails from 602: 7 are left.

## Controls
- New here, red and restored: `batch-274-no-right-not-told`. Repaired: `bc1-write-does-not-wait-for-issue` (its line changed).
- Deleted, outside the five areas, tests stay: `ci9-shard-estimate-table-drift` (named a shard tag every packing moves); by the lanes: `shop-plan-day-given-once`, `shop-plan-one-place-each`, `shop-plan-waits`, `batch-258-press-asks-for-a-second-connection`, `invoice-words-rates-name-nothing`.
- **To run on GitHub:** the 37 new ones (BATCH-274 1, CUSTOMER-TERMS-1 5, PLAN-DATES-1 5, RECORD-FOLLOWS-1 2, SEVERAL-UNITS-1 16, SHOP-RESULT-1A 8) and the 92 that were re-pointed: ACCOUNTING-1 s1a-i 15 and s1a-ii 3, OO-1 7, REVERSE-1 7, ME-3a 6, BILLING-MANY-1 5, JOB-MARK-1 5, X22-S1A-GATES 4, BATCH-268 3, DEFERRED-REVENUE-1 3, POSTING-RULES-1 3, PREPAID-SPREAD-1 3, BOOKING-1 2, JOB-PROFITABILITY-1 2 and -2 2, X21-S1-COST-OBJECT 2, and one each of APPROVE-BY-AMOUNT-1, BATCH-266, -271, -272, BILLED-CHARGE-1, BILLING-BINDINGS-1B2, BUDGET-CHARTS-1, CLOCK-FIX-1, CLOSE-1, COST-MANY-1, DOCUMENT-POSTING-s1, G12-DOCUMENT-POST-s1, INV-BOOKS-RECEIVE, LEDGER-ENTRIES-1, LINK-DAYS-1, MADE-PLAN-1, PAPERS-LINKED-1, RENTAL-FORMS-1, REPEAT-BILL-1, ROLE-CHOICES-1.

## Gates
On the joined tree `2d55460ef` unless said. Types, production build, ESLint on the whole tree, boundaries, app and demo release, `regen-shared --check`, packing, expected-red validate (7,758 entries), `git diff --check`: clean. Database picture made again on `C.utf8`, drift check PASS, 326 migrations; `released uuid` stands first.
- PostgreSQL here: batch-274-units-due 3, -line-leaves 6 (with the repair), -followed-plan 1; several-units-joined 4, -bills 17, -kind 1; customer-terms 11, -sections 2, -steps 3, -supplier 1; record-follows 9, -people 5, -doors 5, -steps 5, -clicks 5 (Chromium), -posting 1, -billed 1; result-marks-bill 12, -credit 5, -journal 5, -same 9, -goods 1; docgen-bill 21, billable-sources 10, sections-one-bill 6, batch-272-sections 6, step-posting-words 10, opening-bills 18, batch-273-let-go 4, job-months-invoice 5: none red.
- Units: running; the counts follow.

## Not verified
- The full run on GitHub, and the controls above.
- The shop on an invoice for several units stays empty until somebody fills it in, so its income is "Not marked" until then.
- 273 after `d42f5db7b` (the page budget's cure of 272): merged once its record says BUILT again; the page budget is run then.
