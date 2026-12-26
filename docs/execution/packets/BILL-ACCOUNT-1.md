# BILL-ACCOUNT-1 — A line of a bill or an invoice says which account it goes to

Status: BUILDING
CI tier: pending full
Branch `packet/BILL-ACCOUNT-1` from `packet/BATCH-277` 13bc904ac. Critical: money. One migration, **0353**, and one reader rung, both provisional (ASSET-LINES-1 takes a 0353 too). No new account, role, right, ledger role, tax rule or table grant.

## For the reviewer to rule: the read of the accounts
No grant is added. `platform.open_item_cash_choices(uuid,text,uuid)`, which the app may run already, is stated again: for a design with the new part it also lists the active accounts of the kinds its lines may use (number, name, kind), to a person who may issue that paper in that company. Cash answers as before. If this counts as a new read that needs the owner's yes, the page falls back to a typed number and nothing else changes.

## What was wrong (TASKS-BOOKS, F2)
With two active accounts of one kind and none chosen in the account map, no paper that posts to that kind can be issued.

## What exists and is reused
- Cash (0238): list of accounts, no choice in silence, the plan's own check of an account, digest over the account, review naming it.
- Credit line by line (0338): the invoice's own issue decides, its entry has the last word.
- What a field starts as (LINK-START-1): the new field is an ordinary text of the line, so a supplier, an item or a kind of line may fill it in. Nothing new is built for that.
- An account chosen in the company's account map stays the answer for a line that says nothing.

## What is new
1. **The part.** `declareOpenItemPosting` takes `lineAccounts`: the lines get a text "Account", which holds the account's NUMBER; `counterRole.lineAccountFieldId` names it. It can be sent for a new posting, or later for a type that posts already, where it adds this and changes nothing else. Not for a bill compared with arrivals (its lines clear what came in), nor a credit that follows its invoice or its goods. Closed in the real sign-in (`staff_member_closed_part`, one row more).
2. **The line.** A number is looked up in the paper's own company: unknown, switched off, of another kind than the line's, or set aside for another company: refused, naming the line and the number.
3. **A line that says nothing** takes the account of the map, else the only active one, as today. With several it is asked for on the draft, on the line, before Issue; the review refuses in the same words.
4. **When no line says an account,** facts, plan, digest and entry are the same bytes as before.
5. **What was booked is kept**: at the post, a table without any grant holds each line's account ID beside the entry. A number changed later moves nothing.

## Functions of 0353, each from its last text
- `open_item_post_line_facts` (reads the number), a new `open_item_line_accounts` (looks it up), `open_item_post_saved_facts` (0338) calls it.
- `open_item_post_account_plan` (0238): one leg for each kind AND account. `open_item_post_counter_plan` (0326): the marks split the leg of that account.
- `open_item_credited_roles`, `open_item_post_base_plan` (0338): each credited line goes back to its own account; the entry is compared account by account.
- Months: a column on `ledger_recognition_schedule`; `ledger_recognition_lines` (0326), `ledger_recognition_due_by_day`, `ledger_recognition_rest`, `platform.open_item_post` (0326).
- `open_item_cash_choices` (0238), `staff_member_closed_part` (0348).
Not touched, they follow the entry: void and reversal (exact mirror), freight into stock (`stock_cost_sources` reads the entry's lines), statement by account, budget, a job's result.

## Case by case
Tax nobody claims back goes with its line; claimed or collected tax keeps its own account. Another currency: the entry's own cents, per account. A paper without lines has no line to ask: as today, listed.

## Where it meets ASSET-LINES-1
Both change `open_item_post_counter_plan`. Theirs replaces the leg of the kind fixed asset by one leg a bill line; with this part there may be two such legs, so theirs must take the lines of the leg's own account.
