# CREDIT-LINE-ACCOUNT-1 — A credit lowers the account its line was billed to

Status: BUILDING
CI tier: pending full
Branch `packet/CREDIT-LINE-ACCOUNT-1` from `packet/BATCH-274` 610cd3762. Critical: one migration, `0327_credit_line_accounts` (provisional). No question for the owner: no new role, permission, ledger role, account, tax rule, change kind or reader rung.

## What was wrong
A bill may let each line choose its account. The credit line by line (CREDIT-PART-1) was refused for such a bill, so only a typed credit against ONE account was left: 30.00 on 4000 and 15.00 on 4500 came back as 45.00 off 4000. A supplier's bill had no credit line by line at all.

## What holds now
1. **Each credited line lowers the account its own line was billed to**, whole or in part, with or without sales tax, for a customer's invoice and a supplier's bill. Tax goes back to its own account, as before.
2. **The bill's own issue decides, never today's setting.** The bill's issue names the release it was issued under; that release says whether its lines chose their account and in which field.
3. **The entry has the last word.** The bill's lines added up by account kind must equal its entry to the cent, or the credit is refused in words. Then the credit may lower exactly those kinds, and each leg goes to the account in the entry.
4. **The credit has no account choice of its own.** A bill whose lines name a job, bill goods that arrived or are spread over months still has no credit line by line; the form says so.
5. **A retired account** stops only a credit that goes back to it. Before, it also stopped a credit of a line on the other account.
6. **Row (11):** billing in shares is offered onto a bill whose lines choose their account, and asks that account, as for a whole line. A button has one account; two accounts need two buttons.

## Every door, and the account it lowers
| Door | Account |
|---|---|
| Credit line by line, typed by a person: whole bill, some lines, part of a line | each line's own, from the entry |
| Buttons that draft that credit: goods that came back, time not used, hours corrected, a changed price of time | the same; they name the bill line and are issued by the same step |
| Typed credit of a customer or a supplier | the ONE account chosen when the credit was set up. Said in the form that sets it up and in the review of its use on a bill whose lines chose their accounts |
| Credit for goods sent back to a supplier | what those goods wait at, and Price difference; unchanged |
| Void of a bill or of a credit | the exact opposite of its own entry, on every account; a bill with a live credit is not voided |
| Refund, deposit used, payment | no income or cost account |
| The assistant | drafts the same choices; it is told to prefer line by line where lines choose their account |

**Posted wrongly before:** a typed credit already issued stays as it is and is not repaired by itself. To put it right: void it, then credit line by line. If it stays and the lines are credited too, one account can go below what was billed to it (10.00 typed off 4000, then the line of 30.00: 40.00 off 4000), never the whole bill; this is tested.

## Changes
- 0327: `open_item_credited_roles` (new, reads only, no execute for anybody); `open_item_post_saved_facts` (last text 0326) asks it before the marks are read; `open_item_post_base_plan` (last text 0297).
- `open-item.ts` `bindOpenItems`; `record-members.ts` (the choice for suppliers); `linked-document-draft.ts`, `document-generation-draft.ts`, `render.ts`, `ai-draft-kinds.ts`; the words of the review and the page (`open-item-capability-executor.ts`, `surface-runtime.ts`, `component-registry.ts`), which speak of a bill and a supplier on that side.
- A design without such a credit keeps its bytes. An older program refuses the new design aloud.

## Design read (REVISE 941269598) and its answers
- **B1**, the credit's own setting allowed one account: cured, exactly the proven ones. The field is looked for in today's storage and then in that of the bill's release; a column's name follows from its ID, so both name the same one. Test: setting put back, field gone, 45.00 and 105.00 on two accounts, also after the account map changed.
- **B2**, the supplier's side: cured in the same place, not only named.
- Filed remarks: the old and the new credit together, the sentence in the form, the retired account, the guarantees file and the texts are done.

## Gates
Running; filled in with real counts at "code final".

## Filed
- A supplier's bill whose cost was added to goods in stock (FREIGHT-COST-1) cannot be voided until that cost is taken out, but a credit of it is not stopped: the cost account can go below zero. A typed credit has this today; a credit line by line now has it too.
- Tax on a supplier's bill that was not claimed in full: the credit is refused in words, as for goods sent back. Whether it may be given back is a tax question, not decided here.
- Where today's map gives an account kind no account at all, the credit is refused aloud like every other posting, although the entry names one.
- **PROOF-3 join:** in `proof3-company.ts` the credit "Mixed credits" takes `creditRole: CREDIT_INVOICE_LINES`; in `proof3-days.ts` its lines name `invoice` and `invoice_line`, and the expected entry is 1100 -45.00, 4000 30.00, 4500 15.00. In `proof3-refusals` `twoAccounts()` becomes `[1, 1]`. That branch is not in this base.

## Test it yourself
1. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`, then `node --import tsx --test test/postgres/credit-line-accounts.test.ts` (4 minutes): 30.00 and 15.00 credited whole and in parts, a changed account, a setting put back, an old typed credit, a void, a share, a supplier's bill. `credit-line-accounts-taxed`: the same with invented taxes.
2. By hand: Customize, "New credit note", a bill whose lines choose their account, "Its lines’ own accounts, line by line"; publish. Credit two lines on two accounts: the review shows one row for each account.
