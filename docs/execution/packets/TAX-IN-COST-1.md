# TAX-IN-COST-1 — Tax a company cannot claim back is part of what the goods cost

Status: STOP (the three small things are done; the books check gives a false alarm after F3, see the next paragraph)
CI tier: pull request
Branch `packet/TAX-IN-COST-1` from `packet/BATCH-286` 3a11c645a. Critical: money, stock, tax, who sees a cost. The owner said yes, 28 December 2026.
Rule zero: no page, block or button is made. The bill, "Add cost to stock" and "Put into stock" a company sets up in Customize give another figure; "Zorbel note", a paper no code names, proves it.

## Open, for the orchestrator: the books check calls right books wrong
Found by a control on 29 December; it is in the accepted eb603675e as well, and not from the ceiling. `unshared_receipts` in `stock_books_reconcile_movements` (0384) wants a line that is gone whole to have given back exactly its worth. F3 lets it give a cent more or less. Then `first_movement` names that return although `difference` is 0 and the journal is right to the cent.
- **Every time, without tax:** 1 comes at 10.00, 3 at 10.01, the 3 are billed, 1 is used, the 3 go back at 30.02 (their bill's share is 30.03). **By chance:** `tax-in-cost-back`, "two lines of one arrival", when the line that takes the cent (the lower ID) is the one that goes whole; the later `agree` of the same file is then red. So this file can be red in a full run.
- **The cure is not small, so it is not done:** the function is stated again here, that clause allows up to 5 cents where the return emptied the item, 18 controls on 0384 follow, both live-body tests name it, and somebody reads it, because it loosens a check of the books. MADE-COST-1 (its 0402) states the same function again: one text must hold both.

## For the owner: rights
- No role, right or grant is new, and no function is opened to anybody. One migration, **0402** (the brief's 0430 cannot stand: numbers may have no gap; provisional).
- Goods can have been taken for a job that the person who enters bills may not open. Their share of the tax is still booked on that job, because the stock record names it and the person chose nothing. They are not told which job. A price difference keeps asking for the right.

## The rule
A bill line costs its amount plus its own tax that is not claimed back, the share the tax evidence already freezes. An expense, own equipment and a job had it. New: goods that arrived get it by the one road of a price difference (0348), one fact for each line, price and tax together.

## The entries, each seen on PostgreSQL (tax A 5 % claimed, B 7 % not; 10 parts came at 12.00)
| | received, not billed | stock | cost of sales | tax claimed | payable |
|---|---|---|---|---|---|
| A. bill 120.00 | D 120.00 | D 8.40 | | D 6.00 | C 134.40 |
| B. 4 gone before | D 120.00 | D 5.04 | D 3.36 on their job | D 6.00 | C 134.40 |
| C. B claimed by half | D 120.00 | D 4.20 | | D 6.00 + 4.20 | C 134.40 |
| F1. billed at 13.00 | D 120.00 | D 19.10 | | D 6.50 | C 145.60 |
| F2. 6 billed, then 4 | D 72.00, 48.00 | D 5.04, 3.36 | | D 3.60, 2.40 | C 80.64, 53.76 |
| F3. second line 5 at 10.00, A only | D 170.00 | D 8.40, first item | | D 8.50 | C 186.90 |
| F4. B printed 8.41 | D 120.00 | D 8.41 | | D 6.00 | C 134.41 |
| G. 4 go back, credit | C 51.36, D 51.36 | C 51.36 | | C 2.40 | D 53.76 |

D. A carrier's 50.00: 50.00 into the goods when claimed, 52.50 when 2.50 is not. E. The same note on a job of 120.00 of parts: 170.00 and 172.50 made; its parts billed with B: 128.40. A void is every leg turned round. Three lines of 3.33: 0.24, 0.23, 0.23. Price lower and tax can cancel to 0.00: nothing moves in stock, the settlement keeps both.

## The design read (REVISE at 24166b6de; no second read), each point with its test
1. Goods back before the bill: asked only for another price. 8 of 10 billed: 6.72 on the 8. With 3 taken before 2 went back 2.02 goes to the job (3 of 8 would be 2.52): the trace stays as it is, the split is off by 0.50, the total is right. What follows: the 5 left are worth 64.70 and would go back at 64.20; see F3.
2. A bill dated before its goods keeps its day, over a month end. Stock shows the tax without goods for those days.
3. The split is taken out in the database after the digest (`bill_plan_told`), for both callers; tested on the raw answers.
4. "The rest on another return", through to both credits. Only the press knows the limit; the return page still offers all.
5. Each credited line gives back its own unclaimed part, by 0317's weight, never more of either part than the bill has left: a tax without a number, two lines claimed differently, ten credits of 0.10 with a void between. Archived job: its share goes to it. "Issued at another price" has words of its own for tax alone.

## The code read (REVISE at 47d8c5d0d): three cures, `tax-in-cost-back` tests each
- **F1.** A cent can be left unclaimed though every line of a credit is claimed in full (50.00 in full, 53.50 by half, 7 %: 3.49 left of 3.50). It is shared by the tax alone and stands on Price difference. Both orders, each with its void.
- **F2.** A return line asks about every bill of the arrival. 6 billed without tax, 4 with, 8 go back: refused, at most 6; then 6, 2 and 2 with their credits, Price difference 2.02 less 1.01 less 1.01 = 0.
- **F3.** The return that takes the last of an item takes what stock holds, when that differs from the bill's share by at most one cent for each movement of the item since the arrival; the credit puts it on Price difference. 10 at 12.50 with 8.75, 1 used: 9 go back at 120.37, not 120.38. 8 at 19.99, 4 used: 85.55, not 85.56. `lastOfItem` (TypeScript) and `stock_return_last` (database) are the one rule; if they differ, the return is refused. A transfer moves no cost and is not counted; a line not billed yet is left as it was; of several lines the one that arrived first takes the cents. It holds for every billed arrival, with tax or not.
- **A ceiling** (second read, ACCEPT at eb603675e): never more than 0.05 as rounding in one return, over all its items and however often they moved. After seven movements 0.05 goes and stands on Price difference, 0.06 is refused; two items with 0.03 each are refused in one return and go in two. So a return of the last of six items or more, each a cent off, has to be split.
- **More than rounding is still refused**: the 0.50 above. The words now name the tax beside freight, and its way out: take the goods out as used, enter an ordinary credit note.

## What else changes
- **A credit by line of an expense bill** whose tax was not claimed was refused by the same function; it now gives back both parts, each where it stands (22.00 owed less, 1.00 of tax, 21.00 of cost). Two older tests say so.
- Every bill with unclaimed tax gets the price road's after-effects: a take dated before the bill's day is refused, and so is the void once goods left with a part; the words now say tax too.
- Still refused although the bill without that tax would pass, each with its way out: an item with movements not booked yet (release them), and goods gone without a cost of sales account (name it).
- Of an arrival on two bills, goods leave at the mean of both, as before: a difference can stand on Price difference until the rest goes back. Where a bill has tax a return stands on the bill with most left; without tax the choice is as before.

## Functions stated again, none with another signature (`tax-in-cost` unit test names every line that is gone)
0348: `bill_issue_exact_review`, `open_item_post_claim_plan`, `open_item_post_claimed`, `bill_price_plan`, `bill_price_agrees`, `bill_void_exact`, `stock_receipt_position`, `stock_finish_plan`, `ledger_mark_copied`. 0330: `stock_cost_plan`, `open_item_post_credit_plan`. 0317: `tax_compute_credit`. 0322: `open_item_post`, `open_item_post_preview`. 0297: `open_item_issue_posting_review`. 0394: `open_item_credited_roles`. 0261: `stock_books_send_back` (one line more). New, granted to nobody: `bill_tax_claims`, `bill_cost_told`, `bill_plan_told`, `stock_bill_left`, `stock_bills_taxed`, `stock_return_one_bill` (a guard), `stock_return_last`.
**For whoever joins:** state each again from its last text. BILL-FIRST-1 adds to the same INSERT in `open_item_post_claimed` and to the comparison; MADE-COST-1 rewrites `stock_finish_plan` round the check that goes here. Owed at the join: "bill first, tax not claimed, all in one transaction", and a bill with unclaimed tax among CASH-BASIS-1's drawn cases.

## Controls (`test/evidence/TAX-IN-COST-1.expected-red.json`, 9)
`tic-` split-hidden, closed-record-unnamed, price-asks-for-the-record, goes-back-with-its-tax, return-on-one-bill, credit-each-line-its-part, issue-locks-the-goods, void-locks-the-goods: all run red and restored.
Taken off, because the owner's yes makes their claim untrue: `t7a-goods-unclaimed`, `late-cost-tax-refused`, `finish-taxed`, `bill-price-taxed-part`. 65 older ones follow their text to 0402; five of them with adapted text.

## Gates
Node 22.22.2, PostgreSQL 16, in the sandbox. Types, ESLint, Prettier, `regen-shared --check`, `check-expected-red.sh`, schema snapshot on 402 migrations, grants: clean.
- **PostgreSQL, 46 files, all green**: the three new ones (36 cases on fresh databases), eight of bill price, supplier tax, credits and returns, later costs, finished goods, sales tax and its credits, tax report, marks, grants, migrations. **Unit, compiler, integration:** the 40 files that name a changed file, green. **Architecture:** nine files, 89 of 93. **The orchestrator must run four** (they need Docker): `matrix pre-lock guard sweeps a planted stale PostgreSQL container`, `matrix pre-lock guard does not touch a concurrent lane container`, `matrix refuses to start when a recent planted container remains after lock acquisition`, `matrix lock and legacy-process waits fail busy at their bounded deadline`.
- Of the five controls with adapted text four ran red and restored. **Not run: `exact-full-quantity`**: its browser test (`staff-receipt-payable`, "cannot be merged yet") is red on the base 3a11c645a in the same way, here at least. The other 60 are only checked to name live text. Not verified: hosted CI, the whole architecture and unit suites, the new sentences seen in a browser. BATCH-286 is not BUILT yet, so it is not merged again.
- **After the three cures** (only what they touch): types, ESLint, Prettier, `regen-shared --check`, `check-expected-red.sh`, new schema snapshot: clean. **PostgreSQL, 31 files, all green**: the four of this packet and those of returns, supplier credits, later costs, bill price, supplier tax, marks, direct delivery, grants, migrations. **Unit:** the 18 files that name a changed file, green. **Architecture:** eleven files, green but for the four above and two that need a user who is not root (`the matrix refuses to run when it cannot record its lease`, `the wrapper refuses when it cannot record its own lease`), red in the same way at 47d8c5d0d; one of `preflight.test.ts` ran out of time beside other work and is green alone. **Controls**, red and restored: `tic-last-goods-only-rounding` (new; its first run, beside other work, found no test in the restored half; alone it ran through), `tic-return-on-one-bill`, and `late-cost-sent-back-counts-cost` and `supplier-credit-value-below-nothing`, which follow their text to 0402. `void-claim-digest` ran red and restored, in a throwaway copy without the four lines that ask the old merge page (`staff-receipt-payable`, "cannot be merged yet", red on the base too).
- **After the ceiling:** types, ESLint, Prettier, `regen-shared --check`, `check-expected-red.sh` clean, new schema snapshot. PostgreSQL, 18 files, 128 tests green, `tax-in-cost-back` among them (see "Open"); unit, the 8 files that name a changed file, 97. `tic-last-goods-only-rounding` did not pass again: its own test goes red as declared, the chance failure above comes on top.
- **For the batch:** `almost every unit file has a time of its own` is red here and at 47d8c5d0d: 15 unit files have no time, 14 of them not from this packet (limit 10).

## Filed
The return page offers the whole arrival though one bill has less left. Weighing by the units that stayed, for goods taken before a return.

## Test it yourself
1. Tax codes: one tax claimed at 100, one at 0. Receive 10 at 12.00, take 4 for a job.
2. Bill the 10 at 12.00 with both taxes and press Issue. The review says 8.40 is part of what the goods cost, 5.04 in stock, 3.36 on the job.
3. Inventory value shows 6 at 12.84. Void the bill: 12.00 again.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "TAX-IN-COST-1", "base": "3a11c645adce54caa1fede2e457d840093ecf797", "head": "89fb0525fa94bb2d23f7778f74e3734fe7222ed7", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/document-tax-refusals.ts", "apps/web/src/refusal-words.ts", "db/migrations/0402_tax_in_cost.sql", "db/schema.snapshot.json", "docs/architecture/posting-kernel-guarantees.md", "docs/decisions/ADR-0093-ledger-and-posting-rules.md", "docs/execution/packets/TAX-IN-COST-1.md", "package.json", "packages/canonical-model/src/stock-cost.ts", "packages/canonical-model/src/stock-finish.ts", "packages/postgres-provider/src/bill-price-words.ts", "packages/postgres-provider/src/document-stock-back-cost.ts", "packages/postgres-provider/src/document-stock-cost.ts", "packages/postgres-provider/src/inventory-posting-service.ts", "packages/postgres-provider/src/open-item-capability-executor.ts", "packages/postgres-provider/src/supplier-credit-words.ts", "scripts/run-matrix.sh", "test/architecture/expected-red-live-target.test.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BILL-CLAIM-ISSUE-EXACT-1.expected-red.json", "test/evidence/BILL-CLAIM-VOID-1.expected-red.json", "test/evidence/BILL-PRICE-1.expected-red.json", "test/evidence/BILL-VOID-ACCOUNT-EVIDENCE-1.expected-red.json", "test/evidence/CREDIT-LINE-ACCOUNT-1.expected-red.json", "test/evidence/CREDIT-PART-1.expected-red.json", "test/evidence/FREIGHT-COST-1.expected-red.json", "test/evidence/G12-DOCUMENT-POST-s1.expected-red.json", "test/evidence/G12-S2-TAXED-POST.expected-red.json", "test/evidence/G12-S3-PAYABLES.expected-red.json", "test/evidence/MAKE-STOCK-1.expected-red.json", "test/evidence/MONEY-TO-BANK-1.expected-red.json", "test/evidence/SALES-TAX-T3A.expected-red.json", "test/evidence/SALES-TAX-T5.expected-red.json", "test/evidence/SALES-TAX-T7A.expected-red.json", "test/evidence/SHOP-RESULT-2.expected-red.json", "test/evidence/SUPPLIER-CREDIT-1.expected-red.json", "test/evidence/TAX-IN-COST-1.expected-red.json", "test/helpers/bill-price-design.ts", "test/helpers/bill-price-world.ts", "test/helpers/reachability-producers.ts", "test/helpers/supplier-credit-world.ts", "test/helpers/supplier-tax-world.ts", "test/helpers/tax-in-cost-world.ts", "test/postgres/bill-price-taxed.test.ts", "test/postgres/bill-price.test.ts", "test/postgres/credit-line-accounts-taxed.test.ts", "test/postgres/line-accounts-credited.test.ts", "test/postgres/stock-cost-races.test.ts", "test/postgres/stock-finish-again.test.ts", "test/postgres/supplier-tax-goods.test.ts", "test/postgres/tax-in-cost-back.test.ts", "test/postgres/tax-in-cost-carried.test.ts", "test/postgres/tax-in-cost-rights.test.ts", "test/postgres/tax-in-cost.test.ts", "test/unit/declare-stock-costs-customize.test.ts", "test/unit/tax-in-cost.test.ts"], "symbols": [{"path": "packages/postgres-provider/src/bill-price-words.ts", "name": "taxInCostSentence"}, {"path": "packages/postgres-provider/src/document-stock-back-cost.ts", "name": "lastOfItem"}, {"path": "packages/postgres-provider/src/document-stock-back-cost.ts", "name": "ROUNDING_OF_ONE_RETURN"}]}
```
