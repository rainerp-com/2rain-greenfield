Verdict: ACCEPT
ce58743f97f5afe2500b497d61f79c0125e51964

# BILL-ACCOUNT-1, round 3
Read: only the difference 543a3ee0c..ce58743f9. Nothing was run by the reviewer; results of tests and controls are the lane's own.

## Blocking
None. The point of round 2 is cured.
- `open_item_months_account` (0353) now asks the months AND the accounts kept for every line of that invoice's entry (`open_item_line_accounts`, by the entry of the months, inside tenant, environment and company). More than one account: refused, whatever the credit says. Delivery 30.00 on 4000 and hire 90.00 on 4010 never ends at 60.00 / 30.00 any more. Control `ba1-credit-asks-every-line` takes exactly that half out.
- Owed tests are there, with the figures: two parts of 30.00 around the run of February end at 4010 30.00, and all undone at 0.00 everywhere; a credit dated in a closed month is refused and nothing is posted.

## Is the way out true? Yes
- "Make the credit note without naming this invoice, and choose the account on each line": without the link no month is looked at and none is lowered, so the credit debits the accounts it says and the months run on in full. The delivery alone: 4010 90.00, 4000 0.00. 10.00 and 30.00: 4010 60.00, 4000 20.00. Both are tests.
- It is offered only where the link may stay empty (`relationColumn.nullable`, which is `not required`) and the credit note's lines can say an account. Elsewhere the text names only void and issue again.

## Does the refusal hit ordinary papers? No
- All lines on one account: one account is found, the credit goes there; 120.00 on 4010, credit 40.00, ends at 80.00 (test).
- An invoice of before, or one that says no account: no kept row and months without an account, so nothing is found and plan and digest are the same bytes (test of round 1, unchanged).
- An invoice without months: not asked at all, as before.

## Filed (round 3)
1. A line of 0.00 (free delivery) that stands on another account counts too, though no money is there: the credit is refused, with the way out. Leaving out lines without an amount would be kinder.
2. Where the second account is of a kind the credit note's lines may not use, the first way out ends in the refusal of the kind; void and issue again stays.
3. A credit note that names no invoice does not stop a later void of that invoice, as every such credit note today.

## Join notes
Those of rounds 1 and 2 below hold, unchanged.

---
# Round 2, at 543a3ee0cd0a1d00e416e2018f18f96f0184acd2: REVISE (its point is cured above)
# BILL-ACCOUNT-1, round 2
Read: only the difference 6fb437d16..543a3ee0c. Nothing was run by the reviewer; results of tests and controls are the lane's own. Line numbers are of `db/migrations/0353_line_accounts.sql`. The scene of round 1 is cured. One case beside it still books on the wrong account in silence. My cure of round 1 spoke of the months only, so the gap is in my wording as well.

## Blocking: 1
**An invoice with months on one account and a line WITHOUT months on another: a credit note takes everything from the account of the months.**

Scene: 4000 Sales is the account of the kind. One invoice of 120.00: delivery 30.00 with no dates on 4000, hire 90.00 for January to March on 4010.

| Credit note in February | Booked now | At the end of March | Right |
| --- | --- | --- | --- |
| 40.00, its line says nothing | debit 4010 40.00 | 4010 50.00, 4000 30.00 | 4010 60.00, 4000 20.00: the run itself counts 30.00 of the 40.00 for the hire (40 x 90/120) and 10.00 for the delivery |
| the delivery, 30.00, line says 4000 | refused: "Clear Account number on that line, or choose that account" | cleared as told: 4010 60.00, 4000 30.00 | 4010 90.00, 4000 0.00 |

- The total is right each time (80.00 and 90.00), so no check finds it. In the second row the program's own sentence leads the person there.
- **Why:** `open_item_months_account` (46-60) reads the accounts of `ledger_recognition_schedule` only, and that table holds only lines with dates. The delivery line stands in `open_item_line_accounts`, written at the same issue (line 656), and is not asked. The comment at 51-52 says a line of the paper always has an account, which is true, but only months are looked at.
- **Smallest cure:** in that one query, add the accounts kept for the invoice's other lines: `UNION ALL SELECT k.account_id FROM platform.open_item_line_accounts k` for the `issue_entry_id` of those months. More than one account: the refusal that is there already, with "The lines of this invoice go to more than one account". An invoice that says no account has no row in that table, so it stays as it was, byte for byte.
- **Tests:** the invoice above: a credit of 40.00 that says nothing is refused and nothing is posted; the same credit saying 4000, and saying 4010, is refused in the same words. Delivery and hire both on 4010 (120.00), credit 40.00: at the end 4010 80.00, 4000 0.00. Control: take the added half out, the first case goes red.

## What was asked, and the answer
- **Round 1's scene:** cured. 90.00 on 4010, credit 30.00 in February: 4010 60.00, 4000 0.00, deferred 0.00. Another account, months on two accounts, and an account switched off are refused in words. The control `ba1-credit-where-the-months-stand` removes the money half.
- **Months booked and not booked:** the credit note debits the account of the months in full; the next run gives back, on the same account, the part that falls on months not booked yet. Both now meet on one account, whatever is booked. The split to the cent is the older code, unchanged.
- **Void:** the credit note's void mirrors its entry, and the run restores the months on the account the reduction was booked on. The invoice cannot be voided while a credit note stands on it (`ledger_recognition_void_guard`, unchanged), so the only order is credit note first, then invoice.
- **Credits in parts, a closed month:** each part takes the same account; the limit of the invoice, the closed books and the day of the run are unchanged code. Neither has a test of its own with a said account (owed below).
- **A supplier's credit on a cost spread over months:** a credit note that lowers months exists for customers only (`open-item.ts:1165`, receivable). A supplier's credit line by line on such a bill is refused in words, as before (`creditInvoiceAccounts`: the bill stands on prepaid, not on the line's account). It never books wrong.
- **The table `open_item_line_accounts`** was there in round 1; new is its classification. One company's rows by key and by both foreign keys; row security on and forced; no grant to any running role; append-only; kept as the posted entries are. It is written after the entry in the same transaction and takes no lock of its own.
- **An older bill without rows in it:** no account is found, the facts stay as they are, plan and digest are the same bytes; there is a test for the credit on such an invoice.
- **Locks:** lines are locked after the header only for types with months, as before this piece; tested while somebody holds a line.
- **Real sign-in:** nothing new is open. `staff_part_waits` has not changed since round 1. The new function is revoked from every running role.

## Tests owed (in the same round)
1. Two credits of 30.00 each on the 90.00 invoice, one before and one after the run of February: 4010 30.00, 4000 0.00, deferred 0.00. Then both voided, then the invoice: every account 0.00.
2. A credit dated in a closed month: refused, nothing posted.

## Filed (round 2)
- An invoice of 90.00 on 4010 without any months, and a credit note that names it and says nothing: 4000 is debited, the usual account, as the record says for a silent line, and the review shows it. Where every kept line of the named invoice stands on one account, the same query could answer 4010. Worth taking along; it does not block, since the line can say 4010.

## Join notes
Those of round 1 below hold. New: `open_item_months_account` and the longer `open_item_line_accounts` come from this piece alone; ASSET-LINES-1 states neither.

---
# Round 1, at 6fb437d16c316f2b002eaa1632483740acd9e845: REVISE (its point is cured above; kept for the join notes)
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
