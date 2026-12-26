# TASKS-BOOKS — the ten shared tasks of the forty, one company, one database, from blank

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/TASKS-BOOKS` from `packet/BATCH-277` 3d865036a. Tests and records only: no product file, migration, role, permission, account or tax rule. No wrong money and no wrong stock was found.

## Questions for the owner (no test waits for them)
1. **May a role add customers and suppliers?** A person's role is held in one company; customers, items and places belong to all companies, so today only the owner adds them (tasks 4, 8, 13).
2. **May a role use the company page** (book the months that are due, prepare the bank)? The rights can be ticked on a role, and the page stays closed to a role of one company.

## Result
| Task | Result | In one sentence | Closed parts used |
|---|---|---|---|
| 1 Open the books | PASS WITH ANOTHER SET-UP | 60,000.00 even, back to nothing, posted again; a posted journal has no Reverse, so its undo is the same journal the other way round; the chart brings 1200 itself; 6200 is of the kind "other costs" (F2) | none |
| 2 Install buying, stock and selling | PASS WITH ANOTHER SET-UP | All live, every item 0 on hand, no entry; the six steps go live here with one approval (one by one, by clicking: `starter-install`, not run again) | none |
| 3 Give people their work | PASS | Four people with passkeys and roles at once, clicked; the invoice and its list are refused to Ilse, names are read; role away: next page refused; given again (F7) | `roleChoices` for the three who write documents |
| 4 Bring in the old customer list | MISSING | No page takes a file and no form makes one (F1); typed by the owner, the ten work; a used one stays, an unused one is archived | none |
| 8 Pay the rent and a year of insurance | PASS WITH ANOTHER SET-UP | 850.00 and 120.00 cost, 1,320.00 prepaid, bank 2,290.00 less; all undone and done again; the owner adds the suppliers and books the month (F3) | `declareOpenItemPosting` with `spreadCosts` |
| 30 A bill that is higher than the order | PASS WITH ANOTHER SET-UP | 80.00 received, 83.00 billed, the 3.00 go to the filters: 83.00, price difference 0.00; void: 80.00 again; the owner writes the arrival (F4) | `billPrice`, `roleChoices` |
| 36 Count the store | PASS | One kit lost, 23.10 on 5200, booked on day 30; reversed; counted again; Omar counts, only Nora posts | `stockDifferences`, `roleChoices` |
| 38 Budget against what happened | MISSING | Every account and the result are right (3,140.80 against 4,000.00: 859.20 worse); a changed line moves only the comparison; no line for a group of accounts (F5) | `declareBudget` |
| 39 Bank the money and match the statement | PASS | 1,043.00 and 1,230.00 banked, undeposited 0.00, ten lines matched, fee 14.50, 30,398.10 on both sides; reopened, fee taken back, completed again | none |
| 40 Close the month | WRONG, words only | Every figure is right; closed on 1 February, reopened with a reason, 300.00 taken back and run again, closed; the refusals say nothing (F6) | none |

## The end figures, worked out again
Changed against the table "The books at the end": task 30 as it is today (filters 83.00, price difference 0.00). Nothing else moved.
- Bank 60,000.00 - 28,800.00 - 2,290.00 - 130.00 - 104.00 - 491.40 - 45.00 + 1,043.00 + 1,230.00 - 14.50 = **30,398.10**.
- Stock 58.80 + 0.00 + 52.00 + 83.00 = **193.80**. Equipment 28,896.90 less 600.00. Prepaid 1,320.00. Owed to us 3,090.00, by us 158.00.
- Costs 439.60 + 0.00 + 23.10 = **462.70**; 970.00 + 14.50 + 600.00 = **1,584.50**. Result 5,188.00 - 462.70 - 1,584.50 = **3,140.80** (was 3,137.80).
- Everything we own **63,298.80** = 158.00 + 60,000.00 + 3,140.80 (was 63,295.80). Budget: 312.00 less income, 37.30 less cost, 584.50 more expenses, result 859.20 less.

## Findings, each a test that says TODAY WRONG or TODAY MISSING
- **F1, task 4, missing: a file of records.** The engine is there (`recordImport` on a page, `record-import-jobs.ts`), no change kind makes such a page. With a page written by hand (`tasks-books-import`) rows 7 and 11 are named and then none of the 12 is saved; right is ten saved and two named. It has no undo. Blocks: a form "a page that takes a file" for any record type; "save the good rows"; "take this import back".
- **F2, tasks 1 and 8, missing: which account, not only which kind.** With a second active account of the kind `expense` (Rent beside Operating expenses) no bill can be issued by anybody: "More than one active account matches this posting. Ask your bookkeeper to check the account assignment before you try again." Right: the line says the account, as cash already asks (MONEY-TO-BANK-1). `open_item_post_account_plan` (0238:115).
- **F3, tasks 4 and 8, missing: shared records and the company page for a role of one company.** The policy asks which company a press is for; a press on a customer or on the company names none, so it is denied (`current-policy.ts`, `extractLegalEntityScope`). A right that is ticked and does nothing is not said on the role form. Questions 1 and 2.
- **F4, task 30, wrong: a role of one company cannot receive goods.** The rule "quantity in the item's base unit" reads the item, which such a role may not, also with the ticks. In the real sign-in the header is saved, its line is not, and the page says "Operation refused ... a reason this application cannot yet present in plain language ... MODULE_VALIDATION_OPERAND_UNREADABLE"; the service says "Enter a positive quantity in the selected item's base unit." Right: the arrival is saved. Block: what a rule reads to check a line is read for the rule, not for the person (`item-flow.ts:401`, `module-runtime-interpreter.ts`). Every trade that buys stock needs it.
- **F5, task 38, missing: a line for a group of accounts** in the statement and its budget. A person sees 5000 "60.40 under budget" and 5200 "No budget"; right is also cost of sales 37.30 under and operating expenses 584.50 over. `ledger-statement-read.ts`.
- **F6, task 40, wrong words.** (a) A bill or an invoice in a closed month: "Save unavailable. The semantic operation could not be completed safely." Right: "The books are closed through 31 January". (b) Closing on the last day itself: the same, and "Earlier steps may have committed. The latest operation could not be verified", though nothing happened; right: "A month can be closed from the day after its last day". Both seen in the real sign-in too. `ledger.closedBooks` has its sentence in `step-actions.ts` and `monthly-books.ts`, not in `plain-refusals.ts`; `ledger.closeFuture` (0152:237) has none, `surface-composition.ts:8575`.
- **F7, task 3, wrong words.** Ilse's menu still names "Customer invoices"; opened, it says "Company access required. The requested company is unavailable, inactive ...", though her company is fine. Right: a list a person may not open is not in the menu, or the page says it is not theirs. `surface-runtime.ts:2300`.
- **F8, tasks 5 and 40, wrong: two machines on one bill.** Two lines of 14,400.00 on Equipment become one journal line of 28,800.00 (0238 groups by account), and a machine is put in service from a journal line: "No such line" for the second. Another set-up works and is used here: one bill for each machine. Block: a line on an equipment account keeps its own journal line.

## How it was run
- `tasks-books` (one company, one database): blank; two approvals; then day by day. Nora is the installed owner of the tests, given the rights by name that an owner's seat holds. Ilse, Theo, Omar and Priya are the demo's second sign-in in turn, each with the grants the platform's own functions derive from their role and nothing else. `tasks-books-people` gives the same four roles by clicking.
- The month is January 2026. The test's clock is the ledger's business day, the program's own "now" and the day a record says it was issued or voided; sign-ins keep the real one.
- **The short way for the other shops:** freight stands in the price the goods came in at (14.70, 23.10); hires, repairs and frames are typed invoices, payments, one credit and two refunds; the frames' cost is put right by one journal (96.90 to Equipment, 75.00 and 21.90 out of costs); two bills for the loaders (F8).

## Decisions
- January 2026 instead of a moving month: 31 days, no change of the hour, the same figures on every run.
- Task 38 and 4 are MISSING although most of each works: what the text expects is not on the page.

## Filed
- A posted journal has no Reverse button; "Reverse on" must be chosen before it is posted.
- Archiving a used customer says "record has active dependent records" and names none of them.
- With the box for names alone, a document form says "Access denied" at its place field; the ticks (`roleChoices`) open it.

## Controls
None: no protection was added.

## Gates (Node 22.22.2, PostgreSQL 16 en_US.UTF-8), on the last tree
- PostgreSQL, 0 failed, 0 skipped: `tasks-books` 23 tests (540 s beside the other two; 428 s alone, before F8 and the ticks were added), `tasks-books-people` 1 (318 s beside, 255 s alone), `tasks-books-import` 4 (84 s).
- Types, eslint and prettier on the touched files, `regen-shared --check`, `pack --check` (shards 729 to 731, provisional): green.
- `repository-hygiene` 12 of 13; red only `matrix lock and legacy-process waits fail busy at their bounded deadline` (needs Docker), for the orchestrator to run.
- **Not verified:** hosted CI; tasks 1, 2, 4, 8, 30, 36, 38, 39 and 40 by clicking (there a press is the form its page sends, or the operation behind it); the closed parts in the real sign-in; the whole unit and architecture suites, which no changed file touches.

## Test it yourself
1. Put account 6050, kind expense, beside 6000, and issue any office bill: refused (F2).
2. Close the books through last month, then issue a bill dated in it: "Save unavailable" (F6).
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/tasks-books.test.ts` (7 minutes).
