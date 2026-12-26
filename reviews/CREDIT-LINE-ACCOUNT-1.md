Verdict: REVISE
94126959844d778fe6fade4bed8c0afd6f97a317

# Design read
Read with git show, diff and grep only. No test was run. The core is right: the invoice's own issue says the account kind of each line, its entry must agree to the cent, and otherwise the credit is refused. Two gaps are to be closed in the record and the code; the lane can go on meanwhile.

## Blocking
**1. As listed, the 15.00 on 4500 is refused, and a changed or rolled back setting does matter.**
- The next plan down, `open_item_post_account_plan` (last text 0238, line 76), refuses every line whose kind is not in the allowed kinds of the CREDIT's own rule in today's release (`openItemPost.lineRoleInvalid`). The drafted credit allows one kind (`openDocument`: `allowedRoleIds: [role]`). The design names neither this check nor what the credit's own rule holds.
- Example: 30.00 on 4000 and 15.00 on 4500 are billed, then the setting goes back to one account. The credit of the second line now carries the 4500 kind, today's credit allows only the 4000 kind: refused. What is left is the typed credit, 45.00 off 4000, which is the fault itself.
- The place of the choice has the same weakness. `open_item_credit_names` gets TODAY's storage. After a roll back that has no "Posting role" field, the column is not found, the kind is empty, and the credit is refused.
- Smallest cure, all inside the functions already restated:
  a. After rule 2 holds, `open_item_post_base_plan` hands the next plan a binding whose allowed kinds are exactly the kinds proven from the invoice's entry (the way `open_item_post_scheduled_plan` adds the deferred kind). Never more: tax and control accounts stay refused below.
  b. `open_item_credited_roles` finds the line's column in the storage of the release the invoice was ISSUED with, not in the one passed in.
  c. `bindOpenItems`: the credit type keeps one default kind and gets NO account choice of its own. A choice field would be a second answer beside the invoice's, and `suppliedLineCells` would refuse the drafted credits (`openItem.supplyRoleInvalid`).
- Red tests: 45.00 billed on two accounts, setting back to one, credit whole (30.00 / 15.00) and 5.00 of the second line (4500 only); the same with the account map changed.

**2. The supplier's side is missing from the doors, and there the wrong account stays silent.**
- A supplier's bill may let its lines choose between cost accounts, and it has no credit line by line. 30.00 on Expense and 15.00 on Other expense, credited 45.00 against Expense, takes all 45.00 off Expense. PROOF-3's review named this as the same fault. The design lists only "credit of a supplier's goods", which is another path (one account by rule, unchanged).
- Smallest cure: list the typed credit of a supplier's bill as a door with the account it lowers, say that no line by line credit exists there, and show the planned sentence in both directions. No new block is asked for in this packet; a credit line by line for supplier bills is a later one.

## Checked, no fault found
- Whole: 45.00 to 30.00 off 4000 and 15.00 off 4500. Part: 12.00 of the first line, 4000 only.
- One after another: 10.00 + 10.00 + 10.00 on line 1, then 7.50 + 7.50 on line 2; the next is refused by the limit per line. Amounts are whole cents, so nothing is rounded per account.
- Tax 10 %: 4.50 on the bill; credits give back 3.00 and 1.50 on the tax account. It is counted per tax over the whole bill, not per income account, so two accounts or several rates change nothing. The program has no price including tax.
- Discounts: lines are never below zero and hold the net amount; a discount is not a line of its own.
- Money held and deposits: never an account a bill line may choose. Unchanged.
- Income by month: still refused at compile. A bill issued with months and a setting without them today: the entry shows deferred income, rule 2 refuses.
- Shop marks: the kind is set before the marks are read, which is needed, as `open_item_marked_facts` looks the mark up by kind.
- Lines cannot change after Issue (draft-only guard), so two equal lines, 30.00 and 30.00, cannot be swapped unseen.
- Void of a credit mirrors its own entry. Void of the bill stays refused while a credit lives.
- Older bills: a one-account release gives the default kind, the entry confirms it. Bills from before the books and opening bills have no issue entry and stay refused.
- Shares: each line is counted up to a percent. 33.33 %: 10.00 + 5.00; up to 66.67 %: 10.00 + 5.00 more; to 100 %: the rest; 30.00 and 15.00 to the cent. `lineBillingMember` already carries the account; only the try-out in `billingTargets` leaves it out.
- One-account companies: same legs, same digest. No new role, right, account kind or tax rule. The new function reads only and takes no lock.

## Filed
- An old and a new credit on one bill: together never above 45.00, but not per account. Old typed 10.00 off 4000, then line 1 whole: 40.00 off 4000 where 30.00 was billed. That follows the rule (the line's own account); name it in the record with a test. The way to put an old one right: void it, then credit line by line.
- The typed credit is posted at Issue, before it is used on a bill, so a sentence at its use comes after the entry. Say it also in the form that sets up such a credit, for a bill type with several accounts.
- `open_item_credited_roles` must answer, not fail, when the bill has no entry or grant, so `creditInvoiceNotPosted` keeps its own words.
- One account out of use refuses the credit of a line on the other account too (0297, `retired`). Safe, wider than needed.
- `creditInvoiceAccounts`, `LINE_CREDIT_LEFT_OUT` and the assistant's texts ("its own account", "untaxed") need new words. The guarantees file, the credit row, still says that an entry on several accounts is refused.
- A share button has one account for all its lines, like a whole-line button: two accounts need two buttons.

## Runs wanted
None for the design.
