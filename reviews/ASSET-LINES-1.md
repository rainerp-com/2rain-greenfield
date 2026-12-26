Verdict: ACCEPT
b0fa3457c7a3d5dd0e74ea9e058865da70d5508f

Read by code only, with `git show` and `git diff`; no test was run. Read together with BILL-ACCOUNT-1 (6fb437d16c316f2b002eaa1632483740acd9e845).

## Blocking
None.

## Traced, and right
- **Every other entry.** `open_item_post_counter_plan` (`db/migrations/0353_asset_lines.sql`) returns the old plan untouched, digest included, unless the paper is a supplier's bill with lines and the plan holds an equipment leg. Customer papers, supplier credits and typed bills never reach the new part.
- **Two machines.** 14,400.00 twice gives two debit lines of 14,400.00 and one payable of 28,800.00. The parts must add up to the old leg in the smallest unit, otherwise nothing is posted.
- **Tax.** Tax nobody claims back goes to its own line; tax that is claimed back stays one tax line, as before.
- **Discount and other currency.** The discount is already in the line amount. Another currency is counted in its own smallest unit, line by line, under the same sum check.
- **Goods, price difference, landed cost.** The claim plan replaces all counter legs with clearing legs, so no equipment leg is there. Landed cost reads expense lines only.
- **Costs over months.** The scheduled plan goes through the same function; the waiting line is not an equipment line.
- **Void.** The writer mirrors line by line with account, qualifier and amount, so two lines go back to 0.00. A machine already in service still refuses the void (guards of 0206 and 0344).
- **Bills posted before.** Nothing posted is read or changed; their void mirrors the one line they have.
- **Approved before, issued after.** The plan differs from the one confirmed, so `openItemPost.previewChanged` asks for a new review. Nothing is posted unseen.
- **Supplier credit for one of two.** Still refused in words (`openItemPost.creditAssetLine`); nothing moves.
- **Rights and locks.** No grant, role, right, account or lock is new; the two functions stay closed.

## Tests owed (at the join; they cost no round)
1. Two machines on two equipment accounts on one bill. See the join.
2. A bill in another currency: machines of USD 10.01 and 20.02 give debits 10.01 and 20.02 and payable 30.03; the void leaves 0.00.

## The join with BILL-ACCOUNT-1: one last text
- `open_item_post_marked_plan` (the 0326 body): BILL-ACCOUNT-1's text, with its two conditions `coalesce(l->>'account',leg->>'accountId')=leg->>'accountId'`.
- `open_item_post_counter_plan`: this piece's wrapper. Its inner loop reads only lines of the leg's own account: `WHERE l->>'role'=asset AND coalesce(l->>'account',leg->>'accountId')=leg->>'accountId'`.
- Without that condition a bill with 14,400.00 on 1500 and 14,400.00 on 1510 is refused (`openItemPost.unbalanced`), because each leg counts both lines. It is never posted wrongly, but it could not be issued.
- **Order matters.** If BILL-ACCOUNT-1's migration runs second, its `CREATE OR REPLACE ... open_item_post_counter_plan` must name `open_item_post_marked_plan`. Left as it is, it overwrites this wrapper in silence, and two machines become one line of 28,800.00 again.
- `open_item_post_account_plan` and all other shared functions: BILL-ACCOUNT-1's text; this piece does not touch them.
- `open-item-capability-executor.ts`: both change it in different places; keep both.
- **Joined test.** One bill: 14,400.00 on 1500, 14,400.00 on 1510, 120.00 on 6050. Four legs: three debits and payable 28,920.00. The void leaves 0.00 on each account.

## Batches
- **277 (BILL-PRICE-1):** its `open_item_post_claim_plan` (0348) calls the wrapper by the old name and needs no change.
- **278:** takes 0353, 0354 and 0355, so this needs a new number. None of its migrations restates a posting function. The executor is touched in both, in other places.
- **279 (STAGE-BILLS-1):** its migration touches no posting function. Only the executor and generated files meet.

## Filed
- One line for 2 machines (quantity 2) is still one journal line, so one machine.
- One bought machine cannot be returned to the supplier by a credit; the refusal names all machines of the bill, not the one of the line.
- The ledger page shows the line's ID under Qualifier.
- "Put asset in service" reads alike for two equal machines.
- The tax of each line is looked up line by line, which is slow on very long bills.
