# ASSET-LINES-1 — Each bill line on a fixed asset account is a journal line of its own

Status: BUILDING
CI tier: pending full
Branch `packet/ASSET-LINES-1` from `packet/BATCH-277` 13bc904ac. Critical: money. One migration, **0353**, provisional. No question for the owner: no new account, role, permission, ledger role or tax rule.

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
