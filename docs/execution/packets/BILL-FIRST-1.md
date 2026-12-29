# BILL-FIRST-1: the paper that comes first decides the way

Status: CODE FINAL
CI tier: pull request
Branch `packet/BILL-FIRST-1` from `packet/BATCH-286` 3a11c645a. Critical: money, stock, rights. No PR, no full run. Invented names and amounts only. Design accepted at 40e96d095; the check at the end of the transaction at 9f1ef98e8 (`reviews/BILL-FIRST-1-*.md` on the review branches).

**For the owner first: no new role, right, table, table grant or function grant.** One new column, `platform.bill_clearing_claims.movements`: which arrivals a bill clears; IDs only, read by the database's own functions.
**The owner should know:**
- *A supplier's bill may be booked in the same press as the goods it is for, and with no other goods.* The check at the end of the transaction was stated again for it, as the reader worded it.
- Goods whose item moved since come in on the later day, and the review says so before the yes. The paper keeps its own day.
- When the bill of an arrival is void, a button that makes "one only" says it made one already: the books' own Void is no stage the button knows. The ready-made buttons "Make the bill" therefore may be pressed again; two that stand never bill the same goods. To let every such button see a void needs one more internal function (0308): not done, it was not in the design.

**The test of RULE ZERO.** Which blocks make this, and can a company build the same in Customize without us? Steps of an action, a button that makes a record, a type's posting, the limit of dates, a move that waits, and the starter's steps: yes, on its own record types. All proofs stand on "Reed ..." and "Loose ..." types and on a business in which nothing has its first name.

## What it does
10 filters at 12.00 came on the 10th without an order; the bill of 120.00 is entered on the 14th. One press, one review, one yes: order, arrival of the 10th and bill stand. 10th: stock 120.00 / owed without a bill 120.00. 14th: that 120.00 / payable 120.00.
1. **Days back** (`declareFarDates`): a company chooses how far back goods are dated, for all or one type; 7 when nothing is chosen. The closed month stays the wall.
2. **The arrival alone** (`receiptComparison`): a bill compared with the arrival's supplier, item, quantity and price, only where arrivals count on no order. Such goods go back alone, never more than came.
3. **Steps on what a step made** (`addLinkedStep`): its moves, the next record, a day copied from the paper, its goods (`moveGoods`), its bill (`issueBill`). All in one transaction or nothing; never by a rule, an assistant or a company's code.
4. **No other record says the same** (`guardMove`, `noOther`): chosen fields and stages. It sees papers a person may not read, or that are not their own where they see only their own, and then names none.
5. **Ready-made, as data** (`bill-first-steps.ts`): "Supplier papers", "The same paper is never taken twice", "The bill comes first", "No orders". Offered on Customize, ticked for nobody, renamed by the company, closed in the signed-in Builder like every step made of parts.

## Never twice
| What happens | What stands |
|---|---|
| the answer is lost | the first one is told again |
| two press at once | the second reads that it is booked |
| the same paper again, also after a void or by hand | refused: "Another Grower letters record with this Number and Supplier is Booked already (First letter)." |
| the bill is void | the arrival that stands makes the next bill: 10 filters, never 20 |
| who waits for the goods changed during the press | nothing is done: "try again" |

## Found by clicking, and cured
A list that moves goods asked the company's calendar on a second connection. For a person who signed in it waited for the list itself, so every such press was refused; no test without a sign-in saw it (`document-stock-executor.ts`). Also: the review called a supplier a customer, named an item by one of its lists, and "How to undo it" left out the goods.

## Decisions
- "Arrival only" is refused for arrivals that count on an order, by the compiler. Goods of an order never go back uncounted.
- A day is copied only into a record the list makes. An action that needs an approval does not go on with records it makes; a bill that needs one: the list ends at the drafted bill (take the last step off).
- In "the same", capitals and spaces do not count; an empty part is refused; archived records count.
- A bill dated before its goods: the review says so. If it also says another price, it is dated on the arrival's day, because a price follows only goods that are there.
- No action takes such a list back. "How to undo it" names each record: void the bill, then send the goods back.
- An arrival names its paper, not only its supplier: the kernel wants a record of the same company there.
- A rule on an action is a change of its own on Customize, so "never taken twice" is a step of its own; it is ticked once the papers are taken.

## Functions stated again (each keeps its owner, grants and callers)
`staff_member_closed_part`, `staff_part_waits` (the new parts stay closed in the real sign-in) · `bill_issue_exact_terms`, `bill_issue_exact_review`, `bill_issue_exact_lock`, `match_posted_source` (the arrival alone) · `open_item_post_claimed` (writes `movements`) · `ledger_entry_planned` (a bill beside its arrival) · `stock_book_document_v7` (a held arrival is refused in a list) · `bill_claim_posted` (above; SECURITY DEFINER stays).

## Migration number
It stands at **0402**, which BATCH-286 uses as well. The loader refuses a gap, and `renumber-migrations.mjs` refuses until that branch is merged here; its record still says STOP. At that merge the script gives the next free number (0410 is meant), then both schema snapshots are made anew.

## Out, and where each would join
Tax not claimed back in the cost of goods: `open_item_post_claim_plan` (TAX-IN-COST-1 joins there and must keep `movements`). Freight on the goods' own bill: `bill_issue_exact_review`. Goods on the way: an entry of the order before the arrival. Consignment: an arrival without a clearing entitlement.

## The code read (REVISE at fc5f3327b): three cures
- **Rights.** The refusal named another person's paper to somebody whose role sees only its own. It is named now only when it passes that very rule (`isTheirs`: `ownRecordsFor`, `isOwnRecord`; not known counts as no). Test on "Jobs", a made-up type: the own one is named, one of somebody else and one of nobody are not, all are refused; it is red without the cure.
- Who waits is asked again also when nobody waited at first. No test: in the ready-made set-up nobody can begin to wait then. Opening an order waits for the stock key the press holds, and an open one takes no new line.
- `copy-day.ts` puts the cast on the arrival line's side. **It brings no index into use:** the only one with the movement's line has it in eighth place, so the read still grows with the movements. An index of its own would be a migration: for the orchestrator.

## Proof
PostgreSQL, each file whole and green; since the last of them only tests, texts and this record changed: `bill-first-days-back` 4, `-arrival-alone` 7, `-chain` 6, `-same-paper` 6, `-beside` 7, `-waiting` 3, `-clicks` 1 (a signed-in owner, in a browser), `step-actions` 11, `step-posting-locks` 26, `supplier-credit` 14, `staff-stored-charge` 2, `stage-bills-shop` 12, `starter-complete` 1 (three rounds, clicked).
Unit, compiler, integration and architecture files this touches: 405, all green but six tests that need a real Docker or a user who is not root (`dependency-boundaries` 17, 18, 19; `repository-hygiene` 10; `test-lock-observability` 8, 20) and `performance-budget` 1 and 2, which want an idle machine. Types, lint, `regen-shared --check`, language coverage, `check-schema` (402 applied) and `check-expected-red.sh` are green.
After the three cures, whole files, all green: the eight `bill-first-*` (39), `step-posting-locks` 26, `step-posting` 7, `step-actions` 11, `role-reads` 12, `credit-limit` 6; the 19 unit and integration files that name a changed file (369). Types, ESLint, Prettier, `regen-shared --check` and `check-expected-red.sh` are clean. No control added or changed. Architecture: the nine files that name one, 54 of 55; the one is `repository-hygiene` 10 below, which needs Docker.
Controls seen red and restored: `bill-first-days-of-the-type`, `-supplier-of-the-arrival`, `-only-its-own-goods`, `-no-held-arrival-in-a-list`, `-one-paper-at-one-moment`; of the older ones on functions stated again `claim-history-backing` and `b271-plan-forgets-the-payment`. The other older ones were pointed at 0402 and read: each quotes the line of the way with an order. No control for "an order is not hidden": two walls refuse it (`bill_issue_exact_review`, `match_posted_source`), so no single change lets it through; its test stands.

**Not from this work, red on the base 3a11c645a as well:** `staff-receipt-payable.test.ts` line 305: the address `/?merge=` now leads to Today. With those lines left out in a throwaway copy the rest of it is green here, so the exact comparison with an order holds. Its owner has to say where the merge page went. `starter-complete.test.ts` counted 21 steps where the base has 24; the numbers are corrected here.

## Test it yourself
1. Customize, "Starter app": take purchase orders, goods receipts and supplier bills, then tick "Supplier papers", then "The bill comes first", then "The same paper is never taken twice".
2. Company page: start the books, set up the chart and the stock account of "Receive stock (Goods receipts)".
3. Supplier papers, New: number F-7, dated today, came on four days ago, one line of 10 at 12.00. "Check", then "Book it": read, then confirm. Stock 10, worth 120.00; payable 120.00.
4. Enter F-7 again and press "Check": it is refused and names the first.
