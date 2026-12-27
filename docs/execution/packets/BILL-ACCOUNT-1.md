# BILL-ACCOUNT-1 — A line of a bill or an invoice says which account it goes to

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BILL-ACCOUNT-1` from `packet/BATCH-277` 13bc904ac. Critical: money. One migration, **0353**, and one reader rung, **261**, both provisional (ASSET-LINES-1 takes a 0353 too). No new account, role, right, ledger role, tax rule or table grant. **Joined in BATCH-281: 0353 is `0370_line_accounts`, operation reader 267; the counter plan it states is `open_item_post_marked_plan`.**

## The read of the accounts
No GRANT line is added. `platform.open_item_cash_choices(uuid,text,uuid)`, which the app may run already, is stated again: for a design with the new part it also lists the accounts in use of the kinds its lines may use (number, name, kind), to a person who may issue that paper in that company. Cash answers as before. The review: "Acceptable; no question for the owner."

## What was wrong (TASKS-BOOKS, F2)
With two active accounts of one kind and none chosen in the account map, no paper that posts to that kind could be issued.

## What holds now
1. **The part.** In Customize a posting type's lines get an "Account number", for a new posting or for a type that posts already ("The account of each line of ..."), which then changes in nothing else. A credit that follows its invoice or its goods has none.
2. **On the draft** the number is chosen from a list, "6050 Rent". A line that must choose is asked at the line, and above the record's lines, before anybody presses Issue; the review says the same words.
3. **Looked up in the paper's own company:** not there, switched off, of another kind than the line's, or set aside for another company is refused, naming the line and the number.
4. **A line that says nothing** takes the account of the map, else the only one in use, as before. With several it is refused, never chosen. Where no line says one, facts, plan and digest are the same bytes.
5. **What was booked is kept** by the account's ID beside the entry (`open_item_line_accounts`, no grant): a number changed since moves neither a credit nor a month.
6. **It may start from a linked record** (LINK-START-1): of a bill's lines this one field, from the supplier's or the item's own text. What a person typed stays.

## Every door, and the account
| Door | Account |
|---|---|
| Issue of a bill, an invoice, an expense or a typed credit with lines | each line's own; tax nobody claims back goes with its line, other tax keeps its account |
| Another currency | the same, in its own cents |
| Void of any of them, reversal of a month | the exact opposite of the entry |
| Credit line by line, customer or supplier | the account its line was booked on; one switched off since is refused by name, and only for that line |
| Costs or income over months, a cost ended early | the account the line said, kept with the schedule; switched off since: the run is refused by name |
| Credit note on an invoice with months | the ONE account all lines of that invoice stand on, also when its own line says nothing; another account is refused, and so is an invoice on several, with the way out: a credit note that names no invoice and says each account, or a new invoice |
| Goods that came in, compared with their arrival | where they wait; an account on such a line is refused |
| Freight added to stock, statement by account, budget, a job's result | they read the entry's own lines, unchanged |
| Closed in the real sign-in | `staff_part_waits` and `staff-review-kinds.ts`; the brief names `staff_member_closed_part`, but parts of this kind stand in the other list |

## 0353, each from its last text
0181 `open_item_post_claim_facts`; 0198 `ledger_recognition_due_by_day`; 0238 `open_item_post_account_plan`, `open_item_cash_choices`; 0294 `ledger_recognition_rest`; 0326 `open_item_post_counter_plan`, `open_item_post_scheduled_plan`, `ledger_recognition_lines`, `platform.open_item_post`; 0338 `open_item_post_saved_facts`, `open_item_post_base_plan`; 0348 `open_item_credited_roles`; 0352 `staff_part_waits`. New: `open_item_line_accounts`, `open_item_months_account`, `open_item_accounts_offered`, `ledger_recognition_account` with a fourth argument, one table, one column on `ledger_recognition_schedule`. Locks: the header; its lines only where they have months, as before.

## Where it meets the others
- **ASSET-LINES-1** renames `open_item_post_counter_plan` to `open_item_post_marked_plan` and wraps it. If 0353 runs after it, 0353 must name the RENAMED function, or it overwrites the wrapper in silence. The wrapper must take the bill lines of the leg's own account (`coalesce(l->>'account', ...)`). Joined test: 14,400.00 on 1500, 14,400.00 on 1510, 120.00 on 6050.
- **STAGE-BILLS-1** (batch 279) states `staff_part_waits` again: whoever is second keeps both conditions.
- **BILL-PRICE-1** (in the base): its plan is not changed. Batch 278 takes 0353 to 0355 and reader 261: this piece needs the next free numbers.

## Review (`origin/claude/review-BILL-ACCOUNT-1`): ACCEPT at ce58743f9; REVISE before it at 6fb437d16 and at 543a3ee0c, one point each, both right
- **A credit note on an invoice with months debited the usual account** while the months were lowered on the account said: 90.00 on 4010, 30.00 credited, 4010 ended at 90.00 and 4000 at -30.00. Red first (2a92c1b55), cured at 908c36213: 60.00 and 0.00. Its void, another account, two accounts, an account switched off and an invoice that says none have a case each.
- **Round 2: a line WITHOUT months was not asked.** Delivery 30.00 on 4000 and hire 90.00 over months on 4010: a credit took the delivery from 4010. Red first (1703a3f4a), cured at de0235258: refused, whatever the credit says. The refusal names a way out only where it is there (the link may stay empty, the lines say their account), and that way is tested: the delivery credited by itself ends at 4010 90.00, 4000 0.00; 10.00 and 30.00 at 60.00 and 20.00. Owed tests built: two parts of 30.00 around a booked month and all undone, and a closed month.
- **Locks:** the issue took every line after the header; now only where lines have months. `line-accounts-saving` is red with the old order.
- **Owed test:** a supplier's credit of tax that was not claimed back is refused in words, on two accounts as on one, so there is no share to add up.

## Decisions
- The line keeps the number, not an ID: a person reads, types, imports and prints it.
- The kind of a line ("Posting role") stays its own choice; the account must be of that kind.
- Who may write a line but not issue it types the number; the list is for who may issue.

## Filed
- Review: a line of 0.00 on another account also makes such a credit note refused; leaving it out would be kinder. A second account of a kind the credit's lines may not use leaves only void and issue again. A credit note that names no invoice does not stop a later void of it, as today.
- A paper without lines (a typed amount) has no line to ask: two accounts of its kind still stop it, as before.
- An invoice without months, all on 4010, and a credit note that names it and says nothing: the usual account is debited, and the review shows it; its line can say 4010.
- A draft credit note that may take the account of its months is not asked on the draft; Issue asks where it must.
- A supplier's usual account that fills in on a bill for goods is refused until it is cleared. One switched-off account of a due month stops the company's run, by name.
- A changed map of a currency alone: the draft may ask for an account although the map has one for that currency; Issue does not.
- The words of the older refusal ("Ask your bookkeeper ...") stay for types without the part.

## Controls (`test/evidence/BILL-ACCOUNT-1.expected-red.json`, 11), each red for its declared reason and restored
`ba1-` + `goes-where-it-says`, `no-silent-choice`, `own-company-only`, `own-kind-only`, `month-where-it-said`, `list-needs-the-right`, `credit-by-the-account-kept`, `goods-take-no-account`, `closed-in-sql`, `credit-where-the-months-stand`, `credit-asks-every-line`. 39 older ones follow their function to 0353. Run again here: `prepaid-account-at-issue`, `revrec-company-credit` (it now names two more cases it kills) and `builder-guarded-bill-review`, whose text changed. The other 37 are only checked to name live text.

## Gates (Node 22.22.2, PostgreSQL 16 en_US.UTF-8)
- **PostgreSQL, 0 failed, 0 skipped.** Own: `line-accounts` 11, `-credited` 1, `-goods` 1, `-credit-months` 12, `-saving` 1. On the last code: all five, ledger-recognition 26, prepaid-costs 16, result-marks-credit 5, open-item-posting 9, migrations 10. After round 1: open-item-issue-apply 37, -payable-posting 8, credit-line-accounts 1, -taxed 1, money-to-bank 1, bill-price 12, staff-finished-goods-closed 1, engine-grants-explicit 6.
- **Before the review only, 0 failed:** result-marks-bill 12, -same 9, -taken-back 2, credit-invoice-lines 1, -after 1, sales-tax-live 8, open-item-taxed-posting 10, -line-cost-object 4, -accounts 10, supplier-credit 14, link-start 14, starting-values 11, posted-freeze 1, bank-receipt-ai-provider 1.
- **Unit, compiler, integration, agent, 592 files, before the review:** 8,213 tests, 3 skipped, 8 red. Five were lists and pins that wanted an answer (cured), or ran without the zone files (green with them); two compile budgets and one file out of memory are green alone. After the review the files it touched, and web contracts 93: green.
- **Architecture, 47 files:** 457 tests, 13 red. Seven asked for the class of the new table (cured, both files green again). Four need Docker, for the orchestrator: `dependency-boundaries` "matrix pre-lock guard sweeps a planted stale PostgreSQL container", "... does not touch a concurrent lane container", "matrix refuses to start when a recent planted container remains after lock acquisition"; `repository-hygiene` "matrix lock and legacy-process waits fail busy at their bounded deadline". Two ask for a user who is not root: "the matrix refuses to run when it cannot record its lease", "the wrapper refuses when it cannot record its own lease".
- Types, eslint, prettier, boundaries, app release, language coverage, schema snapshot, `regen-shared --check`, `expected-red validate`: green.
- **Not verified:** hosted CI; the part added by clicking in a browser (the form's change, its approver's text and the pages are tested without one); a real sign-in; the join with ASSET-LINES-1.

## Test it yourself
1. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`, then `node --import tsx --test test/postgres/line-accounts.test.ts` (1 minute): 850.00 rent on 6050 beside 120.00 on 6000, silent lines, five refusals, months, void.
2. By hand: put account 6050 Rent, kind expense, beside 6000. Customize, "The account of each line of" your bill, publish. Draft a bill: the line asks. Choose 6050 Rent, Issue: the review shows Rent.
