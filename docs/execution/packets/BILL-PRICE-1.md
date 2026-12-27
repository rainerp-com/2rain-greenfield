# BILL-PRICE-1 — A supplier's bill at another price than the goods came in at: the difference follows the goods

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/52060747394
Branch `packet/BILL-PRICE-1` from `packet/COST-HOME-1` a17fc4750, joined with `packet/BATCH-276` d48331af3. Critical: money, stock, who sees a cost. One migration, **0348**, and reader **256**, both provisional. No new account, role, right or tax rule. Closed in the real sign-in.

## For the owner
10 came in at 12.00 and the bill says 13.00. What is still on the shelf is worth 10.00 more; what has left costs its job that much more. It is one booking, with the bill's Issue. The review says before the press what goes where. The bill's void takes all of it back.

## What is built
- **The choice.** In Customize, "add cost to stock" on a supplier bill compared with arrivals gets one tick more (`billPrice`). Without it nothing changes: same bytes, same refusals. Built-in supplier bills are untouched.
- **Issue.** One entry: received-not-billed at the arrival's cost, tax claimed back as today, the difference to stock and to cost of sales on the job each take named, payable as the bill says. A part of an arrival may be billed: only its own difference.
- **Review.** Each line: price received, price billed, the difference, how much to stock, to cost of sales, to which job. Goods that moved since are shown and asked again.
- **Void.** The mirror of the entry and of the stock value. Refused in words when goods left since with their part, were merged or went back, or when a day since could not bear it.
- **Sent back** after such a bill: at the bill's price (13.00), and the supplier's credit clears that. Of an arrival billed in part, the pieces not yet billed go back first at the receipt's cost (the orchestrator's ruling); one line that would mix both is refused and says to use two.
- **Shop and section (at the join).** What is gone goes to the shop, department or place each take was booked for (as 0330 does for freight), and counts for the section of the job its line names (0334). The mark is copied from the take: a shop archived since is not asked again.
- **0348 states these again, each from its last text on batch 276** (`bill-price-live-bodies` names every line that is gone): 0181 `bill_claim_complete`; 0182 `bill_void_exact`, `bill_void_complete`; 0248 `bill_goods_returned`, `stock_receipt_position`; 0250 `inventory_back_position`; 0261 `stock_cost_movement_guard`, `_source_guard`, `_facts`, `stock_books_reconcile_additions`; 0277 `staff_form_set_member`; 0309 `stock_books_reconcile_movements`; 0311 `delivery_undo_hold`; 0317 `bill_issue_exact_review`, `open_item_post_claim_plan`, `open_item_post_claimed`; **0330** `stock_finish_lines`, `stock_finish_plan`; **0334** `stock_cost_taken_keep`; **0347** `staff_member_closed_part`. **0338** `open_item_credited_roles` (one refusal more). Wrapped, body untouched: 0330 `stock_cost_review`, 0299 `stock_cost_undo_plan`, 0338 `ledger_mark_copied`.
- **ADR-0093 §3** carries the amendment of 2026-12-26 with who decided what; the kernel guarantees have a row.

## Design read (`claude/review-BILL-PRICE-1-design`, REVISE, four points), each red first
- **B1** two differing lines of one bill counted twice in finished goods (280.00 for 260.00): each entry's net counts once.
- **B2** a bill's own difference is no longer taken for a tax question by finishing a job.
- **B3** the ruling above.
- **B4** a take dated between a cheaper bill and its void is refused when that day could not bear it.
- Built in as asked: one order of locks with the undo of a delivery, receiving beside Issue on two connections, words for an archived job, two bills at two prices (mean 13.40), a merge, a closed month.

## Code review (`claude/review-BILL-PRICE-1-code`): **ACCEPT at ea0a17b8c**; what it asked for at the join is built
- 0330's, 0334's and 0347's texts, the next free numbers, the shop's result and the section's cost: above, each with a test and a control.
- **One order of locks:** Issue takes the items before the order, as receiving does. The race test now uses one order and asks that nobody holds it while waiting for goods.
- **A cheaper bill after the job was finished** is refused at the review, not only at the yes: bill at the received price and enter a credit note, or take the finished goods back first.

## Read of the difference (`claude/review-BILL-PRICE-1`): **ACCEPT at ab7927c5a**; its two tests found no fault
- A shop archived since its take: the bill and its void go through, on that shop, with a control on the new half of `ledger_mark_copied`.
- With shops: billed, 5 sent back, credited, credit void, taken in again, bill void. Stock value and books agree to the cent at each step, and every balance and shop ends where it began.
- A credit of the bill's own lines, one by one, now says the true cause ("issued at another price ... send the goods back"). Customize does not offer it beside arrivals, and the compiler refuses it; only a design put in place later could ask.

## Proof (PostgreSQL, eight files)
- `bill-price` 11 cases: (a) 120.00 to 130.00; (b) 7.50 to stock and 2.50 to the job; (c) 10.00 on the job; (d) 11.00, the sign turned; (e) 6 of 10; asked again; void; sent back at 13.00.
- `-places` 5 cases: 1.00 on 4 of 10 gone is 2.00 for North, 1.00 for South, 1.00 unmarked, and its void; sections 24.00 and 12.00 become 26.00 and 13.00, 22.00 and 11.00 when cheaper; a job of two shops that makes one of its own goods.
- `-refused` 14 cases, `-finish` 4, `-cents` 6, `-taxed` 3, `-races` 6 with two connections.
- `-random`: 72 steps from a fixed seed; after each one stock, books and jobs agree to the cent.

## Decisions I made
- The difference is dated on the bill's day.
- A difference that comes after a job was finished stays in cost of sales; it does not reopen the finished goods.
- Two bills of one arrival: goods sent back leave at the mean, and the credit names one of the bills.

## Refused, as today
Another currency, tax not claimed back, a part of an arrival on a bill with sales tax, a closed month, another unit, a line without an arrival, an expense line on the same bill, no right to add cost to stock, costs hidden from the person.

## Controls (`test/evidence/BILL-PRICE-1.expected-red.json`, 24)
`bill-price-` gone-part, on-its-job, below-zero, before-void, without-right, hidden-cost, taken-apart, void-after-leaving, items-locked, goes-back-at, unbilled-first, counted-once, own-goods, other-bill-void, taxed-part, closed-for-staff, form-for-staff, compared-only; from the join: shop-of-each-take, section-part, own-goods-each-shop, order-not-held, finished-first, mark-of-the-take. All 24 red and restored through the runner: twelve on batch 276 (the six of the join, gone-part, items-locked, goes-back-at, both `-for-staff`, compared-only), the other twelve at ea0a17b8c, before it.
Older ones that follow their text to 0348 are pointed at it, none deleted; four of BILL-CLAIM-ISSUE-EXACT-1 have adapted text. Of all these five were run again, red and restored: `pbs-later-cost-forgotten`, `goods-finished-once`, `cla-entry-has-the-last-word`, `batch-266-shares-closed-for-staff`, `mib-place-closed-for-staff`. The others are only checked to name live text.

## Gates
Node 22.22.2, PostgreSQL 16, joined with batch 276.
- Types, ESLint and Prettier on changed files, `regen-shared --check`, app release, boundaries, language coverage, expected-red manifests (7,990 entries), schema snapshot on 348 migrations: clean.
- **PostgreSQL, 99 files, 595 tests, none failed** (the eight of this packet, on the final code, goods marks, sections, bills, credits, returns, freight, finished goods, direct delivery, costs, migrations). `lost-unit` and `inventory-valuation` failed first, out of memory and out of time on a full machine, and passed when run again. Most of the others ran at ab7927c5a; after it only the refusal for a line credit changed in the database, and the credit files ran on that. The other 24 stock files passed before the join only.
- **Unit:** the 116 unit, compiler and integration files that name a changed file: 1,675 of 1,676, the one file out of memory and green alone. The whole unit suite ran before the join: 7,107 of 7,118; the eleven are a register, pins and a coverage decision (cured), and time or memory (green alone). It was not run whole after the join.
- **Compiler and integration, whole:** 729 of 734: three skipped, two time budgets, green alone on an idle machine. **Web contracts:** 93 of 93.
- **Architecture, whole:** 451 of 457. **Six the orchestrator must run** (Docker, or a user who is not root): `matrix pre-lock guard sweeps a planted stale PostgreSQL container`, `... does not touch a concurrent lane container`, `matrix refuses to start when a recent planted container remains after lock acquisition`, `matrix lock and legacy-process waits fail busy at their bounded deadline`, `the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`.
- **Not verified:** hosted CI; the new sentences seen in a browser.

## Filed
- A bill dated before its goods, and an arrival of which goods went back before the bill, are refused at another price, in words.
- Goods a customer brings back keep their part of the difference on the job.
- Freight shared by value weighs the receipt's price, and its page shows "cost before" from the receipt.
- The last pieces of an item can be refused a cheaper bill when earlier takes left at the average.
- A part of an arrival on a bill with sales tax; freight on a bill that also has a difference is a bill of its own.

## Test it yourself
1. Customize: on your supplier bill type tick that a bill at another price is taken, and publish.
2. Receive 10 at 12.00 and take 5 for a job. Draft the bill of 10 at 13.00 and press Issue: the review says 5.00 to stock, 5.00 to that job.
3. Inventory value shows 5 at 13.00 = 65.00; the job's cost shows 65.00. If the job names a shop, that shop's result holds the 5.00.
4. Do the same with an item nobody takes, then void its bill: its stock is back at 12.00 each.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BILL-PRICE-1", "base": "d48331af3e54364c7d3b251fee91addde0dc1be4", "head": "583400fe2b1097139607dc29b9d695a3e91ee31c", "changedPaths": [".github/workflows/ci.yml", "db/migrations/0348_bill_price.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/decisions/ADR-0093-ledger-and-posting-rules.md", "docs/execution/packets/BILL-PRICE-1.md", "package.json", "packages/canonical-model/src/document-posting-engines.ts", "packages/canonical-model/src/reader-rungs.ts", "packages/canonical-model/src/stock-cost.ts", "packages/customization/src/apply/declare-stock-costs.ts", "packages/customization/src/change-kinds/declare-stock-costs.ts", "packages/customization/src/stock-cost-words.ts", "packages/postgres-provider/src/bill-price-words.ts", "packages/postgres-provider/src/document-stock-back-cost.ts", "packages/postgres-provider/src/document-stock-cost.ts", "packages/postgres-provider/src/document-stock-executor.ts", "packages/postgres-provider/src/document-stock-part-return.ts", "packages/postgres-provider/src/document-stock.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/inventory-valuation.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/staff-review-kinds.ts", "packages/postgres-provider/src/supplier-credit-words.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BATCH-266.expected-red.json", "test/evidence/BATCH-268.expected-red.json", "test/evidence/BATCH-271.expected-red.json", "test/evidence/BILL-CLAIM-ISSUE-EXACT-1.expected-red.json", "test/evidence/BILL-CLAIM-VOID-1.expected-red.json", "test/evidence/BILL-PRICE-1.expected-red.json", "test/evidence/BILL-VOID-ACCOUNT-EVIDENCE-1.expected-red.json", "test/evidence/BUDGET-CHARTS-1.expected-red.json", "test/evidence/BUILDER-ISSUE-BOOKS-1.expected-red.json", "test/evidence/COUNT-BOOKS-1.expected-red.json", "test/evidence/CREDIT-LINE-ACCOUNT-1.expected-red.json", "test/evidence/CREDIT-PART-1.expected-red.json", "test/evidence/DROP-SHIP-1.expected-red.json", "test/evidence/FREIGHT-COST-1.expected-red.json", "test/evidence/INV-BOOKS-RECEIVE.expected-red.json", "test/evidence/JOB-GAPS-276.expected-red.json", "test/evidence/MADE-PLAN-1.expected-red.json", "test/evidence/MAKE-STOCK-1.expected-red.json", "test/evidence/MERGE-RECORDS-1.expected-red.json", "test/evidence/MOVE-IN-BOOKS-1.expected-red.json", "test/evidence/ORDER-SHIPMENT-BOOKS-1.expected-red.json", "test/evidence/PAPERS-LINKED-1.expected-red.json", "test/evidence/PARTS-BY-SECTION-1.expected-red.json", "test/evidence/SALES-TAX-T7A.expected-red.json", "test/evidence/SELL-HOME-1.expected-red.json", "test/evidence/SHOP-RESULT-2.expected-red.json", "test/evidence/SMALL-GAPS-275.expected-red.json", "test/evidence/SUPPLIER-CREDIT-1.expected-red.json", "test/evidence/X9-RECEIVE-BOOKS-1.expected-red.json", "test/fixtures/company-rule-pins.json", "test/fixtures/g2/language-conformance/decisions/BILL-PRICE-1.json", "test/helpers/bill-price-design.ts", "test/helpers/bill-price-world.ts", "test/helpers/live-bodies.ts", "test/helpers/reachability-producers.ts", "test/helpers/supplier-credit-world.ts", "test/postgres/bill-price-cents.test.ts", "test/postgres/bill-price-finish.test.ts", "test/postgres/bill-price-places.test.ts", "test/postgres/bill-price-races.test.ts", "test/postgres/bill-price-random.test.ts", "test/postgres/bill-price-refused.test.ts", "test/postgres/bill-price-taxed.test.ts", "test/postgres/bill-price.test.ts", "test/postgres/goods-marks-same.test.ts", "test/postgres/goods-marks-taken.test.ts", "test/unit/bill-price-customize.test.ts", "test/unit/bill-price-live-bodies.test.ts", "test/unit/credit-invoice-lines.test.ts", "test/unit/fixed-asset-depreciation.test.ts", "test/unit/line-host.test.ts", "test/unit/staff-review-kinds.test.ts"], "symbols": [{"path": "packages/canonical-model/src/stock-cost.ts", "name": "hasBillPrice"}, {"path": "packages/canonical-model/src/stock-cost.ts", "name": "comparedBillTypes"}, {"path": "packages/canonical-model/src/stock-cost.ts", "name": "billPriceSentence"}, {"path": "packages/postgres-provider/src/bill-price-words.ts", "name": "priceDifferenceSentence"}, {"path": "packages/postgres-provider/src/bill-price-words.ts", "name": "priceDifferenceSummary"}]}
```
