# BILL-ACCOUNT-1 — A line of a bill or an invoice says which account it goes to

Status: BUILDING (code final; waits for the independent review)
CI tier: pending full
Branch `packet/BILL-ACCOUNT-1` from `packet/BATCH-277` 13bc904ac. Critical: money. One migration, **0353**, and one reader rung, **261**, both provisional (ASSET-LINES-1 takes a 0353 too). No new account, role, right, ledger role, tax rule or table grant.

## For the reviewer to rule: the read of the accounts
No GRANT line is added. `platform.open_item_cash_choices(uuid,text,uuid)`, which the app may run already, is stated again: for a design with the new part it also lists the accounts in use of the kinds its lines may use (number, name, kind), to a person who may issue that paper in that company. Cash answers as before. So the app reads more through a grant it holds. If that needs the owner's yes, take the branch out of the function: a line then says its number without a list, and nothing else changes.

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
| Costs or income over months, a cost ended early, a credit on such an invoice | the account the line said, kept with the schedule; switched off since: the run is refused by name |
| Goods that came in, compared with their arrival | where they wait; an account on such a line is refused |
| Freight added to stock, statement by account, budget, a job's result | they read the entry's own lines, unchanged |
| Closed in the real sign-in | `staff_part_waits` and `staff-review-kinds.ts`; the brief names `staff_member_closed_part`, but parts of this kind stand in the other list |

## 0353, each from its last text
0181 `open_item_post_claim_facts`; 0198 `ledger_recognition_due_by_day`; 0238 `open_item_post_account_plan`, `open_item_cash_choices`; 0294 `ledger_recognition_rest`; 0326 `open_item_post_counter_plan`, `open_item_post_scheduled_plan`, `ledger_recognition_lines`, `platform.open_item_post`; 0338 `open_item_post_saved_facts`, `open_item_post_base_plan`; 0348 `open_item_credited_roles`; 0352 `staff_part_waits`. New: `open_item_line_accounts`, `open_item_accounts_offered`, `ledger_recognition_account` with a fourth argument, one table, one column on `ledger_recognition_schedule`. Locks: header, then its lines, as a paper with months took them already; nothing else is added.

## Where it meets the others
- **ASSET-LINES-1** renames `open_item_post_counter_plan` and wraps it. Whoever is second carries the two changed conditions (`coalesce(l->>'account', ...)`) into the renamed text, and the wrapper must take the bill lines of the leg's OWN account: with this part a bill can have two legs of the kind fixed asset.
- **BILL-PRICE-1** (in the base): its plan is not changed. **At the join** BATCH-277 has one commit more than this base (tests only).

## Decisions
- The line keeps the number, not an ID: a person reads, types, imports and prints it.
- The kind of a line ("Posting role") stays its own choice; the account must be of that kind.
- Who may write a line but not issue it types the number; the list is for who may issue.

## Filed
- A paper without lines (a typed amount) has no line to ask: two accounts of its kind still stop it, as before.
- A changed map of a currency alone: the draft may ask for an account although the map has one for that currency; Issue does not.
- The words of the older refusal ("Ask your bookkeeper ...") stay for types without the part.

@@CONTROLS@@

@@GATES@@

## Test it yourself
1. `export ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH`, then `node --import tsx --test test/postgres/line-accounts.test.ts` (1 minute): 850.00 rent on 6050 beside 120.00 on 6000, silent lines, five refusals, months, void.
2. By hand: put account 6050 Rent, kind expense, beside 6000. Customize, "The account of each line of" your bill, publish. Draft a bill: the line asks. Choose 6050 Rent, Issue: the review shows Rent.
