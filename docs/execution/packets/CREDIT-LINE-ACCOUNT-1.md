# CREDIT-LINE-ACCOUNT-1 — A credit lowers the account its line was billed to

Status: BUILDING
CI tier: pending full
Branch `packet/CREDIT-LINE-ACCOUNT-1` from `packet/BATCH-274` 610cd3762. Critical: one migration, `0327_credit_line_accounts` (provisional). No question for the owner: no new role, permission, ledger role, account, tax rule or change kind.

## Design
**Today.** An invoice may let each line choose its account. The credit line by line (CREDIT-PART-1) is refused for such an invoice, in the form, by the model and by the database. What is left is a typed credit against ONE account: 30.00 on 4000 and 15.00 on 4500 come back as 45.00 off 4000.

**Reused as it is.** The credit line by line: its limits per line and per invoice, its locks, its tax given back, its marks, its void, and the five doors that draft one. The issue's grant, which names the release and action the invoice was issued with. The entry of the invoice.

**New, in the two functions every issue of a credit runs, for the review and for the post:**
1. *Which account did a line go to?* Asked of the invoice's own issue: its grant gives the release, that release says whether lines chose their account and in which field, the stored line gives the choice. Never today's setting. A changed or rolled back setting, default or account map changes nothing.
2. *The entry has the last word.* The invoice's lines added up by that choice must equal the entry's amounts to the cent, one account each. If not, the credit is refused with today's sentence (`creditInvoiceAccounts`), never guessed.
3. Each credit line then takes the account kind of its invoice line, so the plan has one leg per account, and each leg goes to the account in the entry. Tax is untouched: it returns to its own account, as now.

**Changes, by function**
| Where | Change |
|---|---|
| 0327 `open_item_credited_roles` (new, reads only, no execute for anybody) | 1 and 2 above |
| 0327 `open_item_post_saved_facts` (last text 0326) | a credit's lines take those kinds BEFORE the marks are read, since a mark is looked up by kind |
| 0327 `open_item_post_base_plan` (last text 0297) | several accounts allowed when 2 holds; the count of two goes |
| `open-item.ts` `bindOpenItems` | an invoice whose lines choose their account may have a credit line by line; jobs, months and stock lines stay refused |
| `linked-document-draft.ts` | the form and the assistant offer it for that invoice; the words follow |
| the review of a typed credit used on such an invoice | says that one account was lowered, and which credit does it line by line |
| `document-generation-draft.ts` (row 11) | shares are tried WITH an account, as a whole line is; the question, the key and the press exist |

**Doors that lower or void, all through the same issue** (to be proven, then listed with the account): typed credit; credit line by line, whole or in part; goods returned; hours corrected; time not used; price or charge corrected; void of an invoice; void of a credit; credit of a supplier's goods.

**Not repaired by itself:** a credit already posted against one account stays as it was posted.

**Reader rung:** none. An older program refuses the new design aloud when it binds it, and a design without it keeps its bytes.
