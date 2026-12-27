# ASSET-LINES-1 — Each bill line on a fixed asset account is a journal line of its own

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/ASSET-LINES-1` from `packet/BATCH-277` 13bc904ac. Critical: money. One migration, **0353**, provisional. No question for the owner: no new account, role, permission, ledger role or tax rule. **Joined in BATCH-281: 0353 is `0374_asset_lines`.**

## What was wrong (TASKS-RENTAL, F1)
A bill with two lines of 14,400.00 on Equipment posts one journal line of 28,800.00. "Put asset in service" takes one journal line, so two machines can only become one. A workshop that buys two benches has the same.

## What exists and is reused
- `open_item_post_counter_plan` (last text 0326): the one plan that the review, the digest and the post share. Before it, `open_item_post_role_plan` adds up the lines of one role.
- A journal line has a `qualifier` (0071): what of its role it is. Tax lines name their tax there. The writer, the entry's digest, the exact void and the ledger's page carry it already.
- The register (0344), the guard of a purchase in service (0344), one asset for each journal line (0206), the refusal of a supplier credit on an asset line (0348): unchanged.

## What is new
1. **0353**: the text of 0326 keeps its body under the name `open_item_post_marked_plan`. A new, short `open_item_post_counter_plan` asks it and then, on a supplier's bill only (payable, debit), replaces the leg of the role `fixed_asset` by one leg for each bill line, in the order of the lines' IDs, with the line's ID as qualifier. All else returns the plan as it came, digest included.
2. Each leg is the line's own amount and its own tax that nobody claims back; both stand in the facts for each line, in whole cents. Their sum must be the leg they replace, or the post is refused.
3. The review of the bill names the line beside the account (`open-item-capability-executor.ts`).

## Case by case
| Case | Answer |
|---|---|
| Two lines of 14,400.00 | two journal lines, two machines, each with its own start, months and disposal |
| One asset line | one journal line as before, which now names its bill line |
| Asset and cost lines on one bill | asset lines apart, cost lines added up and marked as before |
| Tax | what is claimed back stays one tax line; the rest is on the line that bears it |
| Discount | is in the line's amount already |
| Freight | a freight line on the asset account is a line of its own. The shared-out landed cost (0261) takes cost lines into stock only and never meets an asset |
| Price difference (BILL-PRICE-1) | concerns bills whose lines all clear arrived goods: no asset line there. The two meet only in `open_item_post_claim_plan`, which calls this plan; it is not changed |
| Other currency | the entry stands in the bill's currency, each line exact in its own cents |
| Void | the writer's exact mirror, line by line |
| Supplier credit for one of the two | refused as today, with the asset's number; nothing moves |
| Bill posted before | keeps its one line; its void mirrors that one line. Nothing is rewritten |
| Bill approved before and posted after | "Something changed", review again |

## A line of 2 EA at 14,400.00: listed, not built
It stays one line of 28,800.00. Splitting it on "Put asset in service" is not small: a share column on the register, the rule "one asset for each cost line" replaced by "the shares never pass the line" under the source lock, three functions stated again, a new input on the shipped company page and its reader. Follow-up ASSET-SPLIT-1. Until then: two lines on the bill.

## Locks (ADR-0094 point 9)
The plan only reads. No lock is added, none changes its order.

## What changed
- `db/migrations/0374_asset_lines.sql`: the function above; `db/schema.snapshot.json` moves by these two functions only (cluster with C.utf8).
- `open-item-capability-executor.ts`: `billLineWords`; the review of a supplier's bill reads each line's name and number also without tax. Under "Component" an asset line says "Line 2" or "Line 2: " and the line's own words.
- The guarantees file, the row on fixed assets. Shards 729 and 730, provisional. Not `ledger_write_entry`, not the register, not a text of BILL-PRICE-1.

## Controls, both run red and restored in the sandbox (money)
`al-each-machine-its-own-line`, `al-machine-bears-its-own-tax`. No older control moves: the text of 0326 keeps its file. The check that the shares add up has no control of its own: the entry's balance would refuse the same fault.

## Review (origin/claude/review-ASSET-LINES-1)
ACCEPT at b0fa3457c, nothing blocking. After it only a test, its line in the control (run red again, six tests) and this record changed. Of the two tests it names, the other currency is here (10.01 + 20.02 = 30.03, void to 0.00). Machines on two asset accounts of one bill wait for the join: without BILL-ACCOUNT-1 a kind has one account in a bill.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16)
- Red first, without 0353: one journal line of 28,800.00.
- New: `asset-lines` 10/10, `asset-lines-taxed` 1/1, unit `bill-line-words` 1/1.
- PostgreSQL beside it, 0 failed: `credit-line-accounts` 1, `credit-line-accounts-taxed` 1, `asset-void-guard` 8, `fixed-assets` 24, `fixed-assets-product` 19, `intercompany-reversal-asset` 7, `result-marks-same` 9, `result-marks-bill` 12, `goods-marks-same` 7, `goods-marks-credit` 4, `supplier-tax-cost` 12, `supplier-tax-clicks` 5, `bill-price` 12, `bill-price-taxed` 4, `batch-273-taxed` 4, `builder-payable` 1, `open-item-payable-posting` 8, `prepaid-costs` 16, `posting-rule-mirror-guards` 1, `ledger-close` 23, `ledger-entry-plans` 10, `merge-records` 15, `standing-authority` 15.
- Types, production build, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate`, schema check (353 migrations): green.
- Unit files that name the executor, a migration or the guarantees: 306/306. Ten architecture files and `semantic-gateways`: 165 of 168; `repository-hygiene` 12 of 13.
- **For the orchestrator, they need a real Docker:** `dependency-boundaries` "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "matrix pre-lock guard does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition"; `repository-hygiene` "matrix lock and legacy-process waits fail busy at their bounded deadline".
- The whole unit suite (seven parts), compiler and integration at 494129ab2: 7,696 passed, 3 skipped, 0 failed.
- Not run: the other architecture files and the browser files; full CI; the real sign-in.

## For the joiner: BILL-ACCOUNT-1 states `open_item_post_counter_plan` again
Joined without a conflict in the text, one of the two would be lost in silence. If its migration runs after this one, its text belongs under the name `open_item_post_marked_plan`; if it runs before, the rename here carries it. In both cases the loop here then takes only the lines of the leg's own account: `AND coalesce(l->>'account',leg->>'accountId')=leg->>'accountId'` beside `l->>'role'=asset`. Without that line a bill with machines on two asset accounts is refused (`openItemPost.unbalanced`), never posted wrong. Run `asset-lines`, `asset-lines-taxed` and both controls on the joined tree, and the review's joined test: 14,400.00 on 1500, 14,400.00 on 1510, 120.00 on 6050; payable 28,920.00; void to 0.00.

## Filed
- ASSET-SPLIT-1, above.
- The review of "Put asset in service" shows date, account and amount of the journal line, not the bill line: two equal machines read alike there. The ledger's page shows the line's ID under "Qualifier", as it shows a tax's.
- From the review: a refused supplier credit names all machines of the bill, not the one of the line; the tax of each line is looked up line by line, slow on very long bills.
- Freight that belongs to a machine is typed into the machine's own line; no part shares it out over asset lines.

## Test it yourself
1. A supplier's bill with two lines of 14,400.00 on Equipment. Issue: the review shows two lines, "Line 1" and "Line 2", and what is owed is 28,800.00.
2. "Put asset in service" twice, with the entry's number and each of the two line numbers: assets #1 and #2, each with its own start and life. Dispose of #1: Equipment keeps 14,400.00.
3. `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/asset-lines.test.ts` (about 90 seconds).
