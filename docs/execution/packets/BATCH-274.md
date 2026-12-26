# BATCH-274 — six accepted pieces joined, and their crossings with batches 271 to 273

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51891070960
Branch `packet/BATCH-274` from `packet/BATCH-273` `79e378220`, with 273 merged up to `e18868e4b` (it holds 271 and 272 with every cure). Join review: REVISE at `2d55460ef`, ACCEPT at `abbfa803b`. Integrator lane: no new feature.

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
8. **The four crossings with 273.** An invoice that was void, then a unit removed: 270.00 comes off the new draft, the void one keeps both lines (`batch-274-line-leaves`). An approval that is declined: nothing held, nothing planned; approved: 2 and 3 parts held and the work on its day in one yes; the parts are taken and no day moves (`batch-274-approved-plan`, two of the four). A paper made after a line was removed prints the section and its other line (`linked-paper`).

Owed by RECORD-FOLLOWS-1: (a) without any right on the second type the neutral sentence is said also where none is there yet; (b) what is left to do is read after "Save and place", after a save that leaves one alone, and where the record may not be read.

## Found on the way
- **Lock order, RECORD-FOLLOWS-1, cured.** A press from a page read the first record's company WITH a row lock, before the keys and before its lines. It reads it without one now.
- **Join review, REVISE at `2d55460ef`, one point, repaired.** A unit taken off a record with a follower held the draft invoice before the company; a line typed on that draft goes the other way. Now, as ADR-0094 point 9 has it: the order's coverage, its lines on drafts, the bookings, then the company, then the draft. The same cure covers "Filed 1": an edit of its line on the draft. Red before, green now, each on two connections (`batch-274-line-leaves`): beside Generate, beside a typed line or a line fill (company, then draft), beside an edit of the line; PostgreSQL ends none.
- **Can the coverage row cross with keys or turns? No.** The coverage is taken after every key and turn of the press, and Generate, which holds it, asks for no key and no turn.
- The assistant's short list (cured on 273 too), and `still-to-come.ts` on the list of doors that mint a confirmation (read by the join review: sound).
- **A test database that could not be fetched** ended two shards of batch 273 in the same second. `startTestPostgres` takes the same digest from the public mirror also when the registry cannot be reached, never once the image has arrived, and names docker's last words.
- A unit test of SHOP-RESULT-1A started a database through its helper; its design stands apart now. The scaffold of a new change kind looked behind a kind that no longer stood last. Two tests of SEVERAL-UNITS-1 dated an invoice by the UTC day and failed in the evening; they use the company's day now.

## The general rule: does a compile check become stricter for something that could be live?
No, for all: each new refusal needs the piece's own new choice. SEVERAL-UNITS-1: a price on a line was refused before. RECORD-FOLLOWS-1: "a button on a line makes one record, once" replaces a refusal of every button on a line.

## Customer B
Both texts compared after each piece: release, prompt and approver's text are the same bytes; new are only the offers, schemas and words of the new kinds.

## Shards
593, repacked once with 273's tags. The evidence download fails from 602: 8 are left.

## Controls
- Red and restored here: `batch-274-no-right-not-told` (new), `bc1-write-does-not-wait-for-issue` (repaired, its line changed), `follows-` 2, `ct-` 5, `sob-mixed-draft-joined`, `su-removed-line-comes-off`, `su-issued-line-stays`.
- Deleted, outside the five areas, tests stay: `ci9-shard-estimate-table-drift` (named a shard tag every packing moves); by the lanes: `shop-plan-day-given-once`, `shop-plan-one-place-each`, `shop-plan-waits`, `batch-258-press-asks-for-a-second-connection`, `invoice-words-rates-name-nothing`.
- **Run on GitHub, each red for its named reason and restored** (runs 51883189627, 51883193023, 51883196535, 51883199816 on `fa483090e`): the 37 new ones (BATCH-274 1, CUSTOMER-TERMS-1 5, PLAN-DATES-1 5, RECORD-FOLLOWS-1 2, SEVERAL-UNITS-1 16, SHOP-RESULT-1A 8) and the 94 that were re-pointed or changed: ACCOUNTING-1 s1a-i 15 and s1a-ii 3, OO-1 7, REVERSE-1 7, ME-3a 6, BILLING-MANY-1 5, JOB-MARK-1 5, X22-S1A-GATES 4, BATCH-268 3, DEFERRED-REVENUE-1 3, POSTING-RULES-1 3, PREPAID-SPREAD-1 3, BOOKING-1 2, JOB-PROFITABILITY-1 2 and -2 2, X21-S1-COST-OBJECT 2, and one each of APPROVE-BY-AMOUNT-1, BATCH-266, -271, -272, BILLED-CHARGE-1, BILLING-BINDINGS-1B2, BUDGET-CHARTS-1, CLOCK-FIX-1, CLOSE-1, COST-MANY-1, DOCUMENT-POSTING-s1, G12-DOCUMENT-POST-s1, INV-BOOKS-RECEIVE, LEDGER-ENTRIES-1, LINK-DAYS-1, MADE-PLAN-1, PAPERS-LINKED-1, RENTAL-FORMS-1, REPEAT-BILL-1, ROLE-CHOICES-1, SALES-TAX-T4A, SALES-TAX-T5.

## Gates
On the last code: types, production build, ESLint on the whole tree, boundaries, app and demo release, `regen-shared --check`, packing, expected-red validate (7,755), `git diff --check`: clean. Database picture on `C.utf8`: 326 migrations, no drift, `released uuid` first; the fresh-tenant picture came out unchanged. Page budget 1/0; `compile-perf-combined` 5/0.
- **Unit, compiler and integration: 546 files.** 7,815 passed; two files were red and are green since: the scaffold (above), and the language ledger, which the sandbox had ended for want of memory (24/0 alone). Most ran on `2d55460ef`; every such file that changed afterwards ran again.
- **Architecture: 449 passed, 6 red, all the sandbox** (no Docker, or root), for the orchestrator: `matrix pre-lock guard sweeps a planted stale PostgreSQL container`, `matrix pre-lock guard does not touch a concurrent lane container`, `matrix refuses to start when a recent planted container remains after lock acquisition`, `matrix lock and legacy-process waits fail busy at their bounded deadline`, `the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`.
- **PostgreSQL, 44 files, none red on its last run.** New: batch-274-units-due 3, -line-leaves 7, -followed-plan 1, -approved-plan 1. several-units 26, -bills 17, -joined 4, -sixty 4, -kind 1; customer-terms 11, -sections 2, -steps 3, -supplier 1; record-follows 9, -people 5, -doors 5, -steps 5, -clicks 5 (Chromium), -posting 1, -billed 1; result-marks-bill 12, -credit 5, -journal 5, -same 9, -goods 1; plan-dates 6, work-plan 17; linked-paper 12, taken-line 9, put-back-rollback-later 3, batch-272-menu 7, batch-272-sections 6, batch-273-let-go 4, money-asks-void 10, -deposit 9; docgen-bill 21, billable-sources 10, sections-one-bill 6, step-posting-words 10, opening-bills 18, job-months-invoice 5, standing-authority 15, staff-finished-goods-closed 1, migrations 10 (on `C.utf8`; on `en_US` its picture sorts otherwise).

## Not verified
- The full run on GitHub is green: https://github.com/rainerp-com/2rain-greenfield/actions/runs/51891070960 (`2b9e9fda4`, 634 jobs, the six architecture tests among them). It holds batch 273 whole: pull request 374 left the queue because one machine could not start its database, and comes to main with this one.
- Most PostgreSQL files ran before the last merges of 273, whose changes to the product are the menu's question, `stock_read_held` and the tax report.
- `check:language-coverage` needs the token of a full run.
- The shop on an invoice for several units stays empty until somebody fills it in: "Not marked" until then.
