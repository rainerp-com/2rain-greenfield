# TASKS-REPAIR — the ten repair tasks of the forty, in one company that starts blank

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/TASKS-REPAIR` from `packet/BATCH-277` 3d865036a. Tests and records only: no product code, migration, role, permission, account or tax rule. No question for the owner beyond the closed parts below. No amount, stock figure or entry was found wrong.

## Result
| Task | Result | In one sentence | Closed parts used |
|---|---|---|---|
| 7 Set up repair jobs | PASS | a job is Draft, Open, Closed; a saved change that nobody approved changes nothing; no entry | none by name; everyday kinds |
| 15 Take a generator in, with photos | MISSING | Ilse opens J-1 with story and 2 photos, Priya sees them, a job is cancelled; no photo can be removed (F2) | `roleChoices` |
| 17 Order pumps for one job | WRONG | 2 / 104.00, payable 0.00, bank -104.00, undone and again; but Priya cannot type the line of the arrival, Nora does (F1) | `roleChoices`; for the undo `goodsBack` |
| 19 Clock the work | PASS | 3.00 h by Ilse with her note, on the job and in her own list; no entry | for the undo `declareTimeCorrections` |
| 20 Take parts and put one back | PASS | on hand 0, then 1; cost 104.00, then 52.00; the other one back: 2, 104.00, 0.00 | `roleChoices` |
| 21 A large estimate needs the owner | PASS WITH ANOTHER SET-UP | Priya approves 980.00; for 1,450.00 only Nora is offered it; 1,020.00 asks Nora | `approvalAmount` |
| 24 Bill the repair and get paid | PASS | 285.00 + 88.00 = 373.00 on one invoice, paid into undeposited funds; void, billed again | `declareDocumentGeneration` (Bill time) |
| 26 Enter a forgotten hour and bill the hours | PASS WITH ANOTHER SET-UP | 190.00, once; 142.50 before the issue; after it a credit of 47.50; the office enters the hours | `declareTimeCorrections`, `declareDocumentGeneration` |
| 27 Know that a service is due | PASS | 1,262: 12 over; 1,226: 24 left; after the service the next at 1,512 | none by name; everyday kinds |
| 29 A complaint, a credit, money back | PASS | 45.00 credited and paid from the bank, 328.00; undone 373.00; the case closes and opens again | `roleChoices` for Priya's role only |

At the end: bank -149.00, undeposited 373.00, Ruben Oak owes 190.00, stock 52.00 (1 pump), income 518.00, cost of sales 52.00.

## Findings
- **F1, WRONG, task 17 (rights and words).** *Seen:* Priya holds the arrivals and the tick “Items”. Saving 2 EA of a pump whose unit is EA she reads “Enter a positive quantity in the selected item's base unit.” (`MODULE_VALIDATION_OPERAND_UNREADABLE`). *Right:* the line is saved; or, where the item may not be read, a sentence that says so. *Block:* a rule on a line that reads a field of a shared record it links to, for a person whose role counts in one company. The read asks for the right to the list itself, which such a role never has for a shared list, and not for the tick that stands for it. Any trade that lets a colleague receive goods meets it. The same person saves order, bill and return lines, and confirms the receipt. *Where:* `packages/postgres-provider/src/module-runtime-interpreter.ts`, `#authorizeValidationReads` and `#grantedReads`; the sentence: `packages/customization/src/apply/item-flow.ts`. Proof that it is this: with the same role given for all companies the line was saved (tried by hand, no test kept).
- **F2, MISSING, task 15.** *Seen:* a photo that was added stays; nobody has a button. *Right:* removed with a reason, 1 left, the history still says it. *Block:* taking a file off a record, for every record type with files. *Where:* `packages/runtime/src/document-gateway.ts` has list, read, upload and history, and no way to remove; no function of the database does it either.

## Set-ups that differ from the text
- **21:** the form's limit is what is still free, so “1,000.00 or more” is 999.99. The estimate has lines and the approval goes by their total: a record type with lines is edited in its first stage only, so an approved one is refused an edit, is taken back and then asks again. An approved record type *without* lines stays open for editing: 980.00 became 1,020.00 there and stayed Approved (tried by hand). APPROVE-BY-AMOUNT-1 names this limit (“After the action”); `packages/canonical-model/src/opened-stages.ts`.
- **26:** the right to correct time covers everybody's time on a job, so the office has it and Ilse is refused. The entry says typed, by Priya Holt, and why.
- **17:** the arrival is undone by sending the goods back. The order counts for J-1 until it is closed, else the next order for the same line is refused with “covered already”. Who receives at cost must also read the built-in orders, receipts and bills.
- **19:** the text knows no undo. Today the entry is taken off with a reason; the second round is 13:00 to 16:00.
- **7:** withdrawing a review that was sent is proved in the real sign-in by `staff-review-requests`; here the change is only saved.

## Closed parts, the list for the owner's yes
Nothing was opened. In the real sign-in these are closed until opened by name, and were used here with the installed owner of the tests:
1. `approvalAmount`: who approves depends on the amount (21).
2. `roleChoices`: what a role may see of shared lists, take without seeing the cost, and do with files (needed by 15, 17 and 20; both roles carry ticks in every task).
3. `goodsBack`: goods go back to the supplier (undo of 17).
4. `declareTimeCorrections`: time typed or corrected by hand (26, undo of 19).
5. `declareDocumentGeneration` for “Bill time” (24, 26).

Everyday kinds the installer's command may open, used too: `extendLifecycle`, `addField`, `addLink`, `addRecordType`, `addLineTable`, `addDerivedValue`, `declareLifecycle`, `addDocumentField`, `addUploadCategory`, `addMeterReading`, `declareDue`. Jobs, orders, arrivals, bills, payments, credits and refunds come from ready forms.

## Set up by the test, not by an owner
- Tasks 1 to 3 the short way: no opening journal; the ready-made company's buying steps and its goods going back are there when the company opens; the rest is one change of Customize's drafts, saved, approved and made live.
- Ilse, Priya and Nora are accounts written as rows, Nora in the owner's seat. The form of a role takes both roles as they are; the rights are then given as rows, because each role would be approved as long as the whole company.
- The books' day, the time clock and “due” follow the days of the text. The clock of stock and of meter readings cannot be moved, so day 12 is today: the arrival of day 8 is typed four days late, takes are of today, and the readings of day 16 carry day 12.
- A second process takes the files, with the demo's scanner, which finds every photo clean.
- Stock accounts, prices of an hour and the machine are entered by the demo's manager; pages are read as that person sees them.

## Controls
None: no protection was added.

## Gates (Node 22.24.0 and PostgreSQL 16 of the sandbox, en_US.UTF-8)
- PostgreSQL: `tasks-repair`, 12 of 12 inside its one test, twice from blank, 376 and 409 s alone; at most 493 MB on disk, of 1,024. Shard 729, estimate 480 s, provisional (the batch packs them).
- Typecheck, eslint, prettier, `regen-shared --check`: green.
- `test-reachability` and `repository-hygiene`: 37 of 38; red only `matrix lock and legacy-process waits fail busy at their bounded deadline`, which needs Docker: for the orchestrator to run.

## Not verified
Hosted CI; Node 22.22.2; the pages by clicking (a press here is the operation its page sends); the roles published and given by the owner's signed decision; a real virus scanner.

## Test it yourself
1. Give a colleague a role with Goods receipts and the tick Items, sign in as them and add a line to an arrival: the sentence of F1.
2. Add a photo to a job and look for a way to remove it.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/tasks-repair.test.ts` (about 6 minutes).
