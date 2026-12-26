Verdict: REVISE
6fb437d16c316f2b002eaa1632483740acd9e845

Read by code only, with `git show` and `git diff`; no test was run. Read together with ASSET-LINES-1 (b0fa3457c7a3d5dd0e74ea9e058865da70d5508f). Line numbers are of `db/migrations/0353_line_accounts.sql` unless said otherwise.

## Blocking: 1

**A credit note on an invoice with months takes the money from the wrong income account, in silence.**

Scene: 4000 Sales is the account of the kind, 4010 Hire a second one. An invoice of 90.00 for January to March says 4010.

| Step | Entry |
| --- | --- |
| Run of January | deferred 31.00 to 4010 |
| Credit note of 30.00 in February, naming that invoice | debit **4000** 30.00, credit receivable 30.00 |
| Next run lowers the months left | debit deferred 30.00, credit **4010** 30.00 |
| End of March | 4010 shows **90.00**, 4000 shows **-30.00** |

- **Right:** 4010 60.00 and 4000 0.00. The total of 60.00 is right, so no check finds it. Before this piece both sides went to 4000 and were right.
- **Why:** the run credits the account kept with the months (495-496 and 511). The credit note itself posts to the account of the kind. Line 420 calls `ledger_recognition_credit_record`, which compares marks (job, shop) only, and nothing compares accounts. The branch's record says in its table that such a credit goes to "the account the line said"; that holds for the run, not for the credit note.
- **The same rule already exists for marks:** 0338's `open_item_marked_facts` gives a silent credit the one mark of the months, and `ledger_recognition_credit_record` (0326) refuses the rest.
- **Smallest cure:** do the same for the account, in the same two places.
  - The months hold one account and the credit line says none: the line takes that account.
  - The credit line says another account, or the months stand on several (rows without one count as the account of the kind): refuse in words.
  - Months where no row has an `account_id`: as today, byte for byte.
- **Tests:**
  1. The scene above: after March 4010 = 60.00, 4000 = 0.00, deferred = 0.00.
  2. The credit note voided: 4010 = 90.00 at the end, 4000 = 0.00.
  3. The credit line says 4000: refused, nothing posted.
  4. An invoice with 45.00 on 4000 and 45.00 on 4010, credited 30.00: refused in words.
  5. An invoice that says no account: the same bytes as before.

## In the same round, not blocking by itself
**Order of locks (ADR-0094 point 9).** `platform.open_item_post` now locks the header and then every line `FOR SHARE` for each type whose lines may say an account (591 and 607-609); before, only types with months did. Someone who saves a line locks the line first and then the header. One person issuing while another saves a line of the same bill can therefore meet in a deadlock. `request-context.ts:90` tries once more after a deadlock, so no wrong money follows, but the executor's own comment (`open-item-capability-executor.ts:4157`) says no line is ever locked after a header.
Cure: take the line locks only where the type has `recognition`, as before. The header lock already holds the lines still, and the check after the post catches a renumbered account.
Test: two people at one moment, no 40P01.

## Traced, and right
- **Silent papers.** No line says an account: facts, plan and digest are the same bytes. Two accounts of a kind without a choice are refused, as before.
- **What can be chosen.** Only an account of the paper's own company, of the line's kind, in use, not set aside. Tax, receivable, payable, stock and cost of goods can never be chosen: the kinds a line may have do not include them, and the account must be of the line's kind.
- **Switched off or renumbered** between draft, review and yes: refused; nothing is posted.
- **Tax, discount, other currency.** Tax nobody claims back goes with its line to the account said. Sums are exact per kind and account.
- **Supplier credit line by line** goes to the account kept by ID, whatever its number is since. **Void** mirrors every leg.
- **Goods and landed cost.** A line for goods that says an account is refused in words. Landed cost credits the account the entry really used.
- **Spread costs and a cost ended early** use the kept account. Switched off since: the run is refused by name.
- **Older releases and approvals.** Without the part nothing changes. A line changed after approval changes the set of lines, and the issue is refused. A stored number that is no longer offered stays in the form.
- **Rights.** No ledger role, right or grant is new; the new table is closed to every running role. `open_item_cash_choices` now also tells number and name of the accounts of the paper's kinds, only to a person who may issue that paper in that company, and the review shows them the same. Acceptable; no question for the owner.

## Tests owed (no round)
- A supplier credit with tax nobody claims back, over two said accounts: each account gets its own share of that tax, and the two shares add up to the tax of the credit to the cent.

## The join with ASSET-LINES-1: one last text
- `open_item_post_account_plan`: this piece's text, whole (116-203; the new part is 171-183).
- The 0326 body is called `open_item_post_marked_plan` after ASSET-LINES-1. It takes this piece's text (206-241) with both conditions `coalesce(l->>'account',leg->>'accountId')=leg->>'accountId'` (227 and 234).
- `open_item_post_counter_plan`: ASSET-LINES-1's wrapper, its loop reading only lines with `l->>'role'=asset AND coalesce(l->>'account',leg->>'accountId')=leg->>'accountId'`.
- **Order matters.** If this migration runs after ASSET-LINES-1, its CREATE OR REPLACE must name `open_item_post_marked_plan`. Left as it is, it overwrites the wrapper in silence, and two machines are one journal line again.
- `open_item_post_claim_facts`, `_saved_facts`, `_base_plan`, `_scheduled_plan`, `open_item_credited_roles`, the four `ledger_recognition_*`, `platform.open_item_post`, `open_item_cash_choices`: this piece's text, with the cure above.
- `open_item_post_claim_plan` (0348): unchanged by both.
- Controls that point at the text of the counter plan follow it to its new name.
- **Joined test.** One bill: 14,400.00 on 1500, 14,400.00 on 1510, 120.00 on 6050. Four legs: three debits and payable 28,920.00. The void leaves 0.00 on each.

## Batches
- **277 (BILL-PRICE-1):** this piece already starts from its text of `open_item_credited_roles` and `staff_part_waits`. Check at the join that no later commit of 277 changed 0348.
- **278:** takes migrations 0353 to 0355 and reader 261. This piece needs the next free numbers for both. None of its migrations restates a function of this piece.
- **279 (STAGE-BILLS-1):** also restates `staff_part_waits`, from the text of 0347, with `kind=rules`. Whoever joins second takes the other's text and adds its own condition; otherwise one closed part opens again in the staff sign-in. Lines that a stage drafts say no account: with two accounts and no map the issue is refused and asks, never guesses.

## Filed
- A supplier's usual account that fills in on a goods bill is refused until a person clears it.
- One switched-off account of a due month stops the whole run of the company; the refusal names it.
- Cash: once another line says an account, the map wins over a cash account named for the paper. The review shows it and the page never offers it.
- A typed bill without lines still cannot choose between two accounts of a kind.
- The record still holds `@@CONTROLS@@` and `@@GATES@@` (lines 50 and 52).
