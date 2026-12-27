Verdict: REVISE
758b5dce0c4eb727a9a15f3307798b1504fe245e

Join review, the database half: migrations 0368 to 0379, `db/schema.snapshot.json`, and the program where it meets them. Read with git alone; nothing was run here. One blocking point. It is small, and the join made it: neither piece has it alone.

## Blocking
**1. Signing: a contract that a role sent by its tick can never be signed on the customer's page.**
- **Where:** `db/migrations/0371_cancelled_asks.sql:51-72`, line 69 (`contact_signature_context`, CANCELLED-ASKS-1), against `db/migrations/0379_role_sends.sql:836-838` (`contact_sign`, ROLE-SEND-1).
- **What met:** 0371 says of an open signature "changed" where `contact_sign` would refuse, "by the same check": `document_generated_allowed(..., true)`. That was 0130's check. 0379 widened it in `contact_sign`: that check, OR `paper_sender` with `document_paper_by_tick`. 0379 does not state `contact_signature_context` again, so its last text keeps the old question alone. ROLE-SEND-1's branch has no 0371: there the page read 0130's text, which returned the stored status.
- **Why the old question is always "no" for a role:** `contact_live_grant` sets the sender as the person who asks. The paper's company line goes through `document_source_allowed` for `'shared'`, which needs the right to read companies held in no company; a role holds its rights in one. This is the very reason ROLE-SEND-1 changed `contact_sign` ("which reads no company").
- **Example:** a desk with the ticks customers, papers and send makes the hire contract L-1 of 270.00 and asks for the signature. Nothing changes. Morgan opens the link and reads 270.00. `/signing` answers `status: "changed"` and the page says "This agreement is not open for signing. Contact the person who sent it." (`apps/api/src/contact-http.ts:144`). `/sign-open` refuses as well (`:661`, `check(ctx.status === 'open')`). A new link does the same, so none can be signed. The same contract sent by the owner is signed.
- **Why no test is red:** `test/postgres/role-sends-links.test.ts:507` takes `contact_signature_context` for its IDs and never looks at `ctx.status`, then calls the SQL functions itself. The page would have stopped.
- **Not a leak:** too much is refused, nothing is signed wrongly, and `roleSends` is closed in the real sign-in until its yes. It blocks because the piece's claim 6 ("The customer signs what the desk sent") is false in the joined tree.
- **Cure:** in 0379, after `contact_sign`, state `contact_signature_context` again: 0371's text, with `contact_sign`'s condition on `v` in place of line 69 (`document_generated_allowed(...,true) OR (paper_sender(g.company_id::text,g.entity_id) AND document_paper_by_tick(...,true))`). Snapshot with it. In `role-sends-links`, assert in `signed` or beside it: status `open` for the 270.00 contract before it is signed, `changed` after the price went to 300.00. The control `cancelled-asks-a-signature` must point at the last text.
- The tip 8c52c6bd2 changes only tests and records since this commit, so the point stands there too.

## Compared
"Before" is the text at 192383918. "Piece" is the branch text at the commit joined. Every function stated in 0340 to 0379 (320) equals its body in the snapshot.

| Name | Last migration | Whose texts | Result |
|---|---|---|---|
| `contact_signature_context` | 0371 | 0130, CANCELLED-ASKS; ROLE-SEND's new rule in `contact_sign` | **Blocking 1** |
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
1. For a role, `signature_record_lines` (0301) asks the same old question for "changed since". A desk that may open files can read on its own page that a contract changed since it was sent, though it did not. Words only, and older than this batch; the same condition would cure it.
2. `paper_opening_note` writes before the right to download is asked. She sees the paper whole, so nothing leaks.
3. 0371's comment "by the same check" is true again only after the cure.
