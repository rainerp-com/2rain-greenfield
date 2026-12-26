# CREDIT-LINE-ACCOUNT-1 — A credit lowers the account its line was billed to

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51982220225
Branch `packet/CREDIT-LINE-ACCOUNT-1` from `packet/BATCH-274` 610cd3762. Critical: one migration, `0338_credit_line_accounts` (0327 in the lane). No question for the owner: no new role, permission, ledger role, account, tax rule, change kind or reader rung.

## What was wrong
A bill may let each line choose its account. The credit line by line (CREDIT-PART-1) was refused for such a bill, so only a typed credit against ONE account was left: 30.00 on 4000 and 15.00 on 4500 came back as 45.00 off 4000. A supplier's bill had no credit line by line at all. And after the owner took “Result by ...” back, a credit lost the shop its invoice was booked for (an older fault, added here by note).

## What holds now
1. **Each credited line lowers the account its own line was billed to**, whole or in part, with or without sales tax, for a customer's invoice and a supplier's bill. Tax goes back to its own account, as before.
2. **The bill's own issue decides, never today's setting.** The bill's issue names the release it was issued under; that release says whether its lines chose their account and in which field.
3. **The entry has the last word.** The bill's lines added up by account kind must equal its entry to the cent, or the credit is refused in words. Then the credit may lower exactly those kinds, and each leg goes to the account in the entry.
4. **The credit has no account choice of its own.** A bill whose lines name a job, bill goods that arrived or are spread over months still has no credit line by line; the form says so.
5. **A retired account** stops only a credit that goes back to it. Before, it also stopped a credit of a line on the other account.
6. **A line that bought a fixed asset is refused in words**, registered or not: the asset register keeps its cost by itself. The sentence names the asset to who may see the register, and sends the bill of a sold or scrapped one to the bookkeeper. The bill's other lines can be credited.
7. **Marks by the same rule.** A credit lowers the shop, department or place its invoice was issued with, also after that kind was taken back; for months it takes the one mark they carry. An invoice issued without the kind stays unmarked when it is turned on later.
8. **Row (11):** billing in shares is offered onto a bill whose lines choose their account, and asks that account, as for a whole line. A button has one account; two accounts need two buttons.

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

## What else keeps a book of its own beside a bill line
Goods that arrived (stock): no credit line by line, refused when it is set up; the credit for goods sent back does it. Spread over months, or naming a job: refused when it is set up, and a bill issued with months under an earlier design is refused because its entry differs. Fixed asset: refused (6). Prepaid without months, bank fees, other cost and every income kind: no register, safe.

## Changes
- **0338**, five functions that only read (`open_item_credited_roles`, `open_item_issued_under`, `open_item_issued_storage`, `open_item_linked_paper`, `open_item_mark_credited`), no execute for anybody. From their last text: `open_item_post_saved_facts` and `open_item_marked_facts` (0326), `open_item_post_base_plan` (0297). `ledger_mark_copied` is renamed and wrapped, not stated again.
- `bindOpenItems`; `record-members.ts` (the choice for suppliers); the drafts, the approver's text and the assistant's; the words of review and page, which speak of a bill and a supplier on that side.
- A design without such a credit keeps its bytes. An older program refuses the new design aloud.

## Reviews (origin/claude/review-CREDIT-LINE-ACCOUNT-1)
- **Design read, REVISE at 941269598:** the credit's own setting allowed one account (cured: exactly the proven ones), and the supplier's side was missing (cured in the same place).
- **Code review, REVISE at 31e059b01, B1:** 1,200.00 on Fixed asset could be credited while the register kept it. Red first, both orders; cured as point 6.
- **Second read: ACCEPT at 3942c58a1.** Its two sentences are in dd30ef781.

## Controls (`test/evidence/CREDIT-LINE-ACCOUNT-1.expected-red.json`, 4, all money)
`cla-each-line-its-own-account`, `cla-entry-has-the-last-word`, `cla-marks-as-issued`, `cla-asset-line-refused`: each red for its declared reason and restored. Ten older ones now point at 0338 and were run the same way: five of CREDIT-PART-1 (`credit-on-one-of-two-accounts` has a new line to break), `jp2-document-line-keeps-link`, two of SALES-TAX-T3A, two of SHOP-RESULT-1A.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- **On the final code (22aa9e751), 0 failed:** `credit-line-accounts` 1, `-taxed` 1, `result-marks-taken-back` 2, `credit-invoice-after` 1, `billed-shares-money` 1, `fixed-assets` 24, `supplier-credit` 14, `sales-tax-live` 7. `tsc`, the real build, `check:app-release`, `check:demo-release`, `check:schema` (327), `check:boundaries`, `page-budget`, `regen-shared --check`, `validate` (7759 controls), eslint and prettier on the changed files.
- **Before the asset line was refused, 0 failed:** `posted-freeze` 1, `result-marks-same` 9, `-bill` 12, `-journal` 5, `-goods` 1, `-credit` 5, `credit-invoice-lines` 1, `-typed` 1, `ledger-recognition` 26, `migrations` 10, `sales-tax-returned` 6, `proof2-repair-records` 19, `supplier-credit-note-clicks` 1, `owner-clicks-part-purchase` 1. Before the marks as well: 28 files of posting, credits, tax, shares and returns; two of them ran out of time on the busy machine and are green in this list.
- **Unit, 488 files:** no real red. Four files that ran out of compile time or memory on the busy machine are green when run alone. The first 163 files ran before the marks and the asset line. Compiler 247, integration 480 and 2 skipped, assistant 110: green.
- **Architecture:** 455 tests, 6 red, all for want of a real Docker: `dependency-boundaries` 17, 18, 19, `repository-hygiene` 9, `test-lock-observability` 8 and 20 (the last three are red on the base too; the first three were not run there). The orchestrator runs these.
- **Not verified:** full CI and hosted runners; the “New credit note” form clicked in a browser for a supplier; the buttons for goods back, time not used and corrected hours on a bill of two accounts (they draft the credit that is tested here).

## At the join
- **Numbers and order:** SHOP-RESULT-2 and STOCK-SPEED-1 state `ledger_mark_copied` again; this migration must come AFTER both, then all three changes hold. A later full text would drop the wrapper. CREDIT-FREES-1 has a 0327 too, and its question “Bill it again?” is for customers only (`direction === 'receivable'`).
- **PROOF-3** (not in this base): in `proof3-company.ts` the credit “Mixed credits” takes `creditRole: CREDIT_INVOICE_LINES`; in `proof3-days.ts` its lines name `invoice` and `invoice_line`, expected 1100 -45.00, 4000 30.00, 4500 15.00; in `proof3-refusals` `twoAccounts()` becomes `[1, 1]`.

## Filed
- A supplier's bill whose cost was added to goods in stock (FREIGHT-COST-1) cannot be voided until that cost is taken out, but a credit of it is not stopped: the cost account can go below zero. A typed credit has this today; a credit line by line now has it too.
- Tax on a supplier's bill that was not claimed in full: the credit is refused in words, as for goods sent back. Whether it may be given back is a tax question, not decided here.
- Where today's map gives an account kind no account, or two and none chosen, the credit is refused aloud, although the entry names one.
- Voiding the bill of a sold asset takes its cost off twice (older, 0212): a piece of its own, by the reviewer.
- After a kind was taken back, the review of a credit has no shop column; the entry has the shop.
- “A setting put back” is tested by taking the field out of the stored design, since no form of Customize takes that choice off a bill type; the shop is really rolled back through Customize.

## Test it yourself
1. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`, then `node --import tsx --test test/postgres/credit-line-accounts.test.ts` (4 minutes): 30.00 and 15.00 credited whole and in parts, a changed account, a setting put back, an old typed credit, a void, a share, a supplier's bill, a machine in the asset register. `result-marks-taken-back`: the shop taken back. `credit-line-accounts-taxed`: the same with invented taxes.
2. By hand: Customize, "New credit note", a bill whose lines choose their account, "Its lines’ own accounts, line by line"; publish. Credit two lines on two accounts: the review shows one row for each account.
