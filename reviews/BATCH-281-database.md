Verdict: ACCEPT
e5b7604a7bf1899b16d5c8627af7769675dce259

Join review, the database half, second reading: what changed from 758b5dce0 to this commit, and the merges. The first reading (REVISE at 758b5dce0, cd398afd0) had one blocking point. Read with git alone; nothing was run here.

## Blocking
None. **The point of the first reading is cured (3f7b327a9).**
- `contact_signature_context` is stated again in 0379 after `contact_sign`: 0371's text line by line, and in place of its one check the same condition as in `contact_sign` (the old question, OR `paper_sender` with `document_paper_by_tick`, both at the revisions of the paper). Its rights and its fixed `search_path` stand; the snapshot holds the same text.
- Morgan now gets "open" for the desk's contract of 270.00 and can sign; after the price went to 300.00, "changed", and nothing is signed. `role-sends-links` asserts both words. A paper with parts left out, or a tick taken off, still opens nothing.
- `cancelled-asks-a-signature` points at 0379, and its text stands there once. All 79 controls on a file this change touched find their text exactly once.

## Since 758b5dce0
**Merges (2b7aeca9d, d83b66ebb, 791638e3b, e5b7604a7): nothing is lost, because nothing new came in.** Each has exactly the tree of its first parent. Main 213eb83f9 has the tree of fea56e73a, which this branch held already; packet/BATCH-280 at 825692703 has the tree of 192383918; the three notes are empty commits. The one new line of 279 (`declareClockStart` among the kinds without fields, 7655c9f2e) stood in 280 and here before. So no file was changed on both sides, and no migration of main was added or renumbered.

**Figures the tests changed, each worked out again**
- *Books, end of the month:* current assets 30,398.10 + 3,090.00 + 193.80 + 1,320.00 = 35,001.90; fixed assets 28,896.90 - 600.00 = 28,296.90; together 63,298.80. Liabilities 158.00. Equity 60,000.00 + 3,140.80 = 63,140.80; together 63,298.80. The result: 5,188.00 - 462.70 - 1,584.50 = 3,140.80. Right.
- *Depreciation 6200 is `expense` again,* not `other_expense`: the way round for task 8 is gone, 600.00 for two loaders of 14,400.00 over 48 months is right, and the test is stronger: it stands beside the bills on the first cost account.
- *Customer with a role:* the role is archived first, then the customer; one that was used is still refused.
- *Hire desk:* it makes the contract (it was "not made") and sends the invoice of 160.00 itself. The page hides the address from it; that the email goes to office@brightwater.example, once, is still asserted at the end.
- *A closed month:* the same sentence, now through the page's own words.
- *`role-shared-parties`:* the same refusal, with more ticks on the role. Stronger.

**`document-stock.ts` (d86a0b21c):** a return type and nothing else. No stock moves differently.

## Compared
The whole batch, as read at 758b5dce0 and still so here: since then 0379 gained one function and the snapshot changed in one line, the text of that function.
"Before" is the text at 192383918. "Piece" is the branch text at the commit joined. Every function stated in 0340 to 0379 (320) equals its body in the snapshot.

| Name | Last migration | Whose texts | Result |
|---|---|---|---|
| `contact_signature_context` | 0379 | 0371 (CANCELLED-ASKS), with the condition of `contact_sign` (ROLE-SEND) | cured in 3f7b327a9; every other line is 0371's |
| `contact_sign`, `signature_parties`, `signature_sign_body`, `signature_staff_terms` | 0379 | 0130, 0138, 0237, ROLE-SEND | as the piece; the text before did not move |
| `contact_task` | 0371 | READ-LINK-90 (0366), CANCELLED-ASKS | nothing lost, 3 lines more ("over", only where no answer is stored); all of 280's words stand |
| `contact_version_allowed` | 0379 | 278 (`contact_paper_ended`), 280 (frozen source), ROLE-SEND | all stand; the disclosure rights moved whole into `contact_sent_as_before`; disclosed fields and worked figures still asked of everybody |
| `contact_staff_terms` | 0379 | 280 (`readableDays`, `answerHours`, the earlier link), ROLE-SEND | all stand |
| `contact_publications`, `contact_outstanding_grants` | 0379 | 278, 280, ROLE-SEND | ended papers left out, `standing` column kept, same shape |
| `contact_record_activity` | 0379 | dropped and made again with one column more | REVOKE and GRANT stated again; its reader takes the column |
| `contact_recipient`, `contact_left_out`, `contact_command_authority`, six `document_email_*` | 0379 | ROLE-SEND | as the piece; the text before did not move |
| `staff_part_waits` | 0379 | 278, 279, 280, FEE, BILL-ACCOUNT, ROLE-SHARED, ROLE-SEND | only added: `orWith`, `lineAccounts`, `rolePartiesAdd`, `roleMonthPrepare`, `roleSends`; no row lost |
| `staff_member_closed_part` | 0372 | 0362 with 279's rows, REPORT-OPENS, FEE | only added: `raised` and `booked` twice, `orWith`; no part opens |
| `staff_choice_grants` | 0379 | 0365 (own result), ROLE-SHARED, ROLE-SEND | 4 lines more; adding a party needs the tick for customers |
| `document_publish_stage` | 0370 | ROLE-PDF (0364), FILE-OFF | papers by tick kept; one more line, "not taken off" |
| `list_document_versions`, `contact_upload_publish`, `move_approval_attachments`, `transition_guard_evidence` | 0370 | FILE-OFF | as the piece |
| `open_item_post_counter_plan` | 0374 | 277's price difference (0326) renamed to `open_item_post_marked_plan`; ASSET-LINES around it | two machines stay two lines, now matched by account too |
| `open_item_post_marked_plan` | 0375 | 0326, BILL-ACCOUNT | states the inner name, so the wrapper of 0374 stands |
| other `open_item_*` and `ledger_recognition_*` | 0375 | BILL-ACCOUNT | as the piece; 278 to 280 did not touch them; two overloads of `ledger_recognition_account`, told apart by `said uuid` |
| `bank_apply_*`, `bank_match_review`, `ledger_*_recognition_*` | 0378 | ROLE-SHARED | as the piece; the run books the account that 0375 gives each row |
| `stock_*`, `inventory_gathered_movements` | 0376 | NUMBERS-MANY | the same bytes as the piece; two old signatures dropped, one caller, changed with them |
| 0368, 0373, 0377 | - | BUDGET-GROUPS, APPROVED-AMOUNT, IMPORT-FILE | the same bytes as the pieces |

- **Order and running on 0367:** 0001 to 0367 are untouched. 0368 to 0379 run in order: no function names a column or a table that a later one makes. They add 50 columns, 6 relations and 5 triggers and remove none. Three unique keys are replaced by wider ones (cost additions, finishes), with names that stand since 0348. `record_creation_occurrences` gets a number column; old rows are numbered as they lie.
- **Grants and search_path (snapshot, 192383918 against 758b5dce0):** all 50 new functions (by name and arguments) have a fixed `search_path`. The 21 new grants go only to `north_star_runtime` and `north_star_module_runtime`, each on a SECURITY DEFINER function; helpers have none, PUBLIC has none. The one grant that went belongs to the replaced `stock_finish_review`. New tables: row security on and forced. No policy, rule or column right was taken away.
- **Locks:** taking a file off takes release, rights, record, documents, the order of a publication. A stage that bills takes the source lines, then the header (`docgen-bill.ts:2681-2704`); the approved amount is asked after both (`:2708`), so point 9 of ADR-0094 keeps its order. The press on a party takes rights, merge, row. The bank and the run of due costs ask the role before their own locks. I found no two pieces that take one pair in opposite order.
- **Readers:** 270 `LINE_ACCOUNT`, 271 `FILE_IMPORT`, 272 `PRESS_TICKS`, 273 `ROLE_SENDS`; pages 261 and 262. No number is used twice in its own row.
- **Parts and ticks in the worker:** `ROLE_TICK_PARTS` names the same four ticks as the SQL; sending waits for making papers too; `addParties` is offered nowhere and stays closed in SQL.

**ROLE-SEND-1's small change (d44ad9326 to 97d1a7b59):** good. A person who opens a paper by a wider right gets it noted as opened only if `mayOpen` over all its parts, asked as by the tick, says yes. Rights are read before that question, and a send asks in SQL again: same release and rights, same version, nothing left out, no other person's record. Nothing goes out that the person may not see in full.

**Money by hand**
1. **Bill with two machines and a rent line, then void.** 14,400.00 and 14,400.00 on 1500, 120.00 says 6050. The plan by account gives 1500 D 28,800.00, 6050 D 120.00, 2000 C 28,920.00. The wrapper splits 1500 into 14,400.00 and 14,400.00 and refuses if they do not make 28,800.00: debit 28,920.00, credit 28,920.00. The second machine on 1510: the wrapper takes only lines of the leg's own account, so 14,400.00 each. The void mirrors the four lines: 0.00 on each account.
2. **Fee once, charge stopped on day 18.** 120.00 / 480.00 / 1,200.00: eighteen days by weeks and days are 960.00 + 480.00 = 1,440.00, so 1,200.00 stands; with the fee of 30.00 the bill is 1,230.00 at the stop. 100.00 / 300.00 / 1,000.00: 600.00 + 400.00 = 1,000.00, three weeks are 900.00; with the fee 930.00 at the return. The fee has one occurrence, and it is covered: the next run bills 0.00.
3. **Approved amount and a stage that prepares the bill.** Approved at 980.00, the line set to 1,020.00 since: the stage makes its draft and then asks; it refuses and the whole press goes back, so there is no bill, and the stage does not move. Unchanged: one bill of 980.00. A link changed later leaves 980.00; after Reopen it fills 1,050.00.

## Filed
1. `tasks-rental-world.ts`: the exact number of the desk's rights became "more than its named rights and three", and later the same number again. The rights now come from the real `staff_choice_grants`, which is better; two or three refusals by name (it reads no books, approves no amount) would say more than a number.
2. The record: `@@NUMBERS@@` still stands in BATCH-281.md, and ROLE-SEND-1.md still says BUILDING.
3. From the first reading, words only and older than this batch: `signature_record_lines` (0301) asks the old question for "changed since", so a desk that opens files can read on its own page that a contract changed though it did not.
4. `paper_opening_note` writes before the right to download is asked. She sees the paper whole, so nothing leaks.
