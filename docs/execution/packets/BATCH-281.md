# BATCH-281 — the cures of the forty tasks, joined on top of batch 280

Status: BUILT (all pieces joined; the pull request's own full run is the gate)
CI tier: pull request
Branch `packet/BATCH-281` from `packet/BATCH-279`, then `packet/BATCH-280` up to `192383918a` (it holds 277, 278 and 279). Integrator lane: no new feature. Critical: money, stock, permissions, access from outside.

## Pieces
| Piece | Joined, accepted at | Migration, reader | For the owner |
|---|---|---|---|
| CLOSED-WORDS-1 | `3c55a6aeb`, `18a339d9e` | none | Every refusal says what stopped it and what to do. A menu leaves out lists a person may not open. |
| STEP-REQUIRED-1 | `d7df147b7`, `5b5f3f77e` | none | An action that also does a step on a linked record can go live when that link is required. What it does is unchanged. |
| BUDGET-GROUPS-1 | `728886565`, `20a9b2c53` | 0368 | Statements, the budget and the report by shop have a line for each group of accounts. No figure of an account changes. |
| REPORT-OPENS-1 | `cdf4e8703`, `61f224ba1` | 0369, page 261 | A figure of a report opens the records it adds up. Invoices can be grouped by what they were raised from. |
| FILE-OFF-1 | `98c09f487`, `8f46c0245` | 0370 | A file can be taken off a record with a reason, and put back. A file that was sent, signed or issued stays. |
| CANCELLED-ASKS-1 | `d52af567d`, `73291ac91` | 0371 | A cancelled record asks for nothing more: no work, no order, no signature. The customer's page says so. |
| FEE-AT-28-1 | `f51592730`, `717dd4a67` | 0372, page 262 | A fee charged once can go on the first bill of its time. It is billed once, also when the time is corrected. |
| APPROVED-AMOUNT-1 | `b4131b4d4`, `87a80b355` | 0373 | An approved amount changes only after the approval is taken back. The refusal names the action that does that. |
| ASSET-LINES-1 | `d280fef53`, `b0fa3457c` | 0374 | Two machines on one bill are two lines in the books. Each goes into service by itself. |
| BILL-ACCOUNT-1 | `bf49bf8e9`, `ce58743f9` | 0375, operation 270 | A line of a bill or invoice can say its account. Rent no longer has to stand with other costs. |
| NUMBERS-MANY-1 | `7d305a50d`, `39f860b5e` | 0376 | Several units with their own numbers come into stock in one press. A person sees the numbers before the yes. |
| ROLE-LINE-1 | `05b574155`, `96ed1e1c0` | none | A role that sees items may save lines whose rule reads the item. Without that right the rule tells nothing. |
| IMPORT-FILE-1 | `cd0b338d4`, `d98981456` | 0377, operation 271 | A list takes a file of records; wrong rows come back as a file. An import can be taken back, but for what was used since. |
| ROLE-SHARED-1 | `a55b89103`, `815bfd2cf` | 0378, operation 272 | A company can tick that a role books the month's due costs and prepares the bank, in its own company. Closing and completing stay with the owner. |
| ROLE-SEND-1 | `97d1a7b59`, `d44ad9326` | 0379, operation 273 | A company can tick that a role sends customers the papers it can open, after a yes each time. Taken off, its open links and waiting emails stop. |
| BLOCKS-ONLY-1 | `6d0761e60`, `6fee01518` | none | Every new screen is made of general blocks; a test refuses a new hand-made page. Its list needed no new line on this tree. |
| TASKS-REPAIR, -RENTAL, -BOOKS, -MAKING | `ede00f94a`, `f0aaaeacd`, `5fbbc2aa6`, `b536396df` | tests only | Forty tasks of three small companies, done as a person does them. |

**The forty tasks.** Turned right: repair 15, 17; rental 5, 6, 9 and 31 (the desk makes and sends its papers by its ticks), 18, 28, 37; books 4, 8 (rent on its account; the office books the month by its box), 30, 38, 40; making 12, 16, 33, 34. Two stay “today missing”: books 8, a role of one company adds no supplier (the tick waits for the ordinary form of a contact, ROLE-SHARED-2), and making 35, goods of stock put in service by one act (the owner's question C).

## The notes, answered
1. **The bill posting** has one text: 0375 states every function; `open_item_post_counter_plan` stays ASSET-LINES-1's wrapper (0374) and reads only the lines of its leg's own account; the old body is `open_item_post_marked_plan`. `batch-281-machines-by-account`: 14,400.00 on 1500, 14,400.00 on 1510, 120.00 on 6050, payable 28,920.00, the void 0.00.
2. **`contact_task`** (0371) is READ-LINK-90-1's text with the answer "over". On a link without answers the page says it at once (`contact-http.ts`), for one day and for 90. `cancelled-asks-link`.
3. **`document_publish_stage`** (0370) starts from 0364: `document_link_off` and `document_paper_fields`, `document_paper_allowed` stand in it. `file-off`, `role-papers` green.
4. **`staff_part_waits`** (0379), **`staff_choice_grants`** (0379), **`staff_member_closed_part`** (0372): compared line by line with every earlier text, no row lost. One table in the worker says which tick waits for which yes (`ROLE_TICK_PARTS`).
   **`contact_version_allowed`, `contact_staff_terms`, `contact_outstanding_grants`, `contact_publications`** (0379): ROLE-SEND-1's `contact_sent_as_before` and `paper_opening_stands`, with `contact_paper_ended` (278) and `contact_frozen_source` (280) in them: a paper sent by the tick for 90 days is asked as every such link is.
5. **STEP-REQUIRED-1 with 279:** the check uses `actsOnTarget`, so a required and an optional link both go live; it also compares which move and yes the review names (`linked-step-witness`, unit).
6. **APPROVED-AMOUNT-1 with 278 and 279:** a link changed later leaves an approved 980.00 and the page says "Stays as it was"; after Reopen it fills 1,050.00. A stage makes no bill from an amount changed since. `batch-281-approved-doors`.
7. **FEE-AT-28-1 with 279:** the charge stops on day 18: 1,230.00 once, or 930.00 at the return; the next run bills nothing. `batch-281-fee-and-stop`.
8. **FILE-OFF-1:** an issue and a file taken off race both ways: `batch-281-file-off-issue`. A press overtaken by the issue reads "unavailable", the next one says "was issued with it".
9. **REPORT-OPENS-1, BUDGET-GROUPS-1 with 280:** whoever has only "own result" gets no kinds of accounts and opens no report and no paper behind it: `own-result`, `own-result-doors`. The scene owed "a role without State" cannot exist: the save refuses to hide State.
10. **NUMBERS-MANY-1:** only its own lines (`batch-281-numbers-own-lines`). A role with a hidden field read no word about it; cured in `document-editor.ts` and clicked in `numbers-many-clicks`.
11. **ROLE-LINE-1 with 278:** `rulesRead` is gone, only `ASK_RULE_READS` asks. `batch-281-rule-of-later-link`.
12. **IMPORT-FILE-1:** a record whose link was changed later stays when the import goes back (`file-import-changed`). A type whose bill a stage makes, or whose lines say an account, is not offered.
13. **CLOSED-WORDS-1:** sentences for the new codes of 278 to 280 and of ROLE-SHARED-1. The page of the role's own company opens by its tick (`role-shared-month`); no menu entry leads there, because the list of companies stays closed.
14. **ROLE-SHARED-1:** both rows of its closed tick stand in 0379, `addParties` is offered nowhere. No new table names a contact as a company's use, so `party_of_one_company` keeps its list.

15. **Join review at 758b5dce0:** code ACCEPT (9d0af54f1), database REVISE with one point (cd398afd0), cured: the customer's page of a signature asks by the same check as the signature, so a contract that a role sent by its tick is open, and “changed” once its price is another (`role-sends-links`).
16. **A press of 200 numbers:** taking them out again takes 12.6 s here instead of 27.6 s, putting them in 6.8 s instead of 12.2 s. The accounting day was asked for every cost of the item (41,610 times), now once a line. The lines of a document are read in one snapshot of the invocation; when a right is withdrawn meanwhile, all are read again. An AI employee and scheduled work are asked live at every read, as before. Accepted at `e194e363a`.
17. **The clock beside a close** (`batch-263-line-clock-beside-close`) stayed green with its lock taken away, because two locks hold the record since batch 271: the clock-in of 0359 and `time_stage_allows` of 0307. The product was right; the control now takes both away and is red.
18. **The sales order page** read its order once more (CANCELLED-ASKS-1): 57 statements, 56 allowed. It now asks as the page itself does, and is at 56.

## Stated more than once: function, last migration
The last of them: 0370: `list_document_versions`, `transition_guard_evidence`, `move_approval_attachments`, `contact_upload_publish`, `document_publish_stage`. 0371: `contact_task`. 0372: `staff_member_closed_part`. 0374: `open_item_post_counter_plan`. 0375: `open_item_post`, `open_item_post_saved_facts`, `_account_plan`, `_scheduled_plan`, `_base_plan`, `open_item_credited_roles`, `open_item_cash_choices`, `ledger_recognition_lines`, `_account`, `_rest`. 0376: `stock_cost_movement_guard`, `stock_books_reconcile`, `stock_book_document`, `stock_finish_lines`, `_undo_plan`, `_review`, `_book`, `_unbook`, `inventory_gathered_movements`. 0378: `bank_apply_head`, `bank_apply_match`, `bank_match_review`, `ledger_apply_recognition_run`, `ledger_recognition_review`. 0379: `staff_part_waits`, `staff_choice_grants`, `contact_version_allowed`, `contact_staff_terms`, `contact_publications`, `contact_outstanding_grants`, `contact_recipient`, `contact_left_out`, `contact_command_authority`, `contact_record_activity`, `signature_staff_terms`, `signature_parties`, `signature_sign_body`, `contact_sign`, `contact_signature_context`, the six functions of an email.

## The general rule: does a compile check become stricter for something that could be live?
No, for all: STEP-REQUIRED-1, REPORT-OPENS-1 and ROLE-LINE-1 refuse less; the others refuse only inside parts that are new here.

## Numbers
- **Controls of 279 to 281:** 475 on GitHub at `44e151cb5`: 453 red and restored, 19 named older words or a second test they redden, 3 not finished when read (`sign-slot-c12`, `sign-slot-rerequest-new-consent`, `x30-adr-replay-arguments`). 60 again at `e194e363a`: 58 good; `role-sends-right-of-the-tick` is cured, red and restored in 52105944744; `read-link-count-asks-the-right` never finished (four runs): its red left the right taken away. The test gives it back before it judges the answer; its own run is 52109923377, and the pull request is not queued before that is green.
- **Click tests:** all 103 at `604a29bfb`: 100 green. `owner-clicks-role-clerk` and `-role-technician`: the one page left in a menu group was called by the group's name, cured. `owner-clicks-distribution`: a clear message had become "Not done", cured (`saidForGeneral`).
- **Faults of the join found by them and cured:** a link inside a nested rule could not be set to "may be changed later" (`linkReferencePaths`, `batch-279-when-later` green again); a robot could stand as the person who opened a paper (`paper_openings`).
- **Database picture:** made again from every migration at `e194e363a`, the same.

## Gates in the lane (sandbox: Node 22.22.2, PostgreSQL 16, no real Docker)
- **The tree `97765582f`:** types, production build, eslint and prettier on what changed, boundaries, both release checks, `regen-shared --check`, 8,395 control texts, `git diff --check`: clean. GitHub's quick jobs on it: unit 7,359/0 in seven parts, walkthroughs 519/0, all others green.
- **Here:** `test:contracts` 93/0, compile-perf 5/0, speed limits 7/0, page budget 1/0 (sales order page 56 of 56). PostgreSQL: 149 files green when last run, some before later commits; the files of the press, stock, prices and import were run after it.
- **Red here at the end, cured:** two lists of the whole database did not know this batch's functions and column (`standing-authority`, `price-difference-account`). Green after the cure.
- **Not verified here:** `inventory-backup-restore` (it needs `pg_restore` in a real container), six architecture tests (real Docker, or a user who is not root), the Playwright specs, and every database file outside the 149. The full run covers them.

## Debt to replace (RULE ZERO)
Hand-made screens this batch brings: the page "Import … from a file" (IMPORT-FILE-1; IMPORT-BOOKS-1 widens it into the general block) with its panel "Brought in from a file"; the list of records behind a figure on a report page (REPORT-OPENS-1); "Taken off", the files of a record (FILE-OFF-1). Smaller, on pages that stand: "Several numbers" on a line (NUMBERS-MANY-1), "Choose the account first" (BILL-ACCOUNT-1), the amount of now on an approval (APPROVED-AMOUNT-1). ROLE-SEND-1 adds lines to the hand-made email page of SEND-MAIL-1 and to the buttons for customer links.

## Filed
- CodeQL names 10 places on the pull request: four patterns on short labels, one name that needs SHA-1, one loader for tests, four test helpers. None is a hole; none was changed.
- A rule that compares a started value with its own link refuses a later change of that link before the value follows (278): too much is refused, nothing wrong is saved. A role that sees items by the tick alone cannot change such a link either.
- "If it goes on, their price is reached" is also said after the charge was stopped (words only).
- CANCELLED-ASKS-1 and FILE-OFF-1 each have a question for the owner in their record.

## Test it yourself
1. Post a supplier bill with two machines of 14,400.00: two lines in the books, each with "Put asset in service".
2. Drop a quote that waits for its customer, then open the customer's link: "This no longer waits for your answer", and no buttons.
3. Customers, "Import from a file": twelve rows, two wrong: ten are saved, two come back as a file. "Take this import back" archives the ten.
