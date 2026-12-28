# BATCH-286 — six finished pieces that each add a grant

Status: STOP (still being joined; not all pieces are ready yet)
CI tier: pull request
Branch `packet/BATCH-286` from `packet/BATCH-285` 8a8fe3d35, with its head 610ba33f9 merged. Integrator lane: no new feature. Critical: rights, money, what a person may not see. It goes into the queue only after the OWNER's yes to the grants below.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Every piece widens a block that exists (its own record names it); yes, on any record type. The join adds no page.

## Where this stands
TIME-RULES-1, SOURCES-MORE-1, BUTTON-ACTS-2, ROLE-SHARED-2 and BOOKS-GAPS-1 are joined and pushed. SCAN-1 is in its second round (its read of 28 December says REVISE) and joins last. Until then the gates run on the five: database files of the pieces, then units, architecture, clicks. Status stays STOP until all is in.

## Pieces, and what each means for the owner
| Piece | Taken at | Migration, reader | In plain words |
|---|---|---|---|
| TIME-RULES-1 | `df1bfd1f5` | 0397, operation 281, page 286 | A company chooses what a clock asks: what was done, a break, a reason. Hours of a period are approved once and then stay as they are. |
| SOURCES-MORE-1 | `30c0d169c` | 0398, pages 287, 288 | What waits for a yes, clocked time and papers sent are ordinary lists, which a company names, filters and takes off. Requests are answered from the list, one by one or ticked. |
| BUTTON-ACTS-2 | `6b924bbc0` | 0399, page 288 | Changing a link, marking as sent, email, merging, filling lines, the date of a lot, clocking in on named work and customer access are ordinary buttons. A company names, moves and takes off each. |
| ROLE-SHARED-2 | `cd306d9b8` | 0400, operation 282, page 289 | A tick on a role lets a person add a customer or supplier on the company's own form, and correct one that only this company uses. The form says when that name is there already. |
| BOOKS-GAPS-1 | `502ed376d` | 0401 | A posted journal is taken back by its exact opposite. Money moves between own accounts on one form. What a customer never pays is written off. Lists show what is still open before a month is closed. |

## The grants, for the owner's yes
| Function | Login | Reads or writes | What it asks inside | In plain words |
|---|---|---|---|---|
| `platform.time_periods(uuid,text,uuid,date,date)` | north_star_runtime | reads the hours of a period | the type's own right to correct time, in that company; refuses who sees only their own records | Who may correct time sees the hours of a week or month in one list, to approve them. |
| `north_star_internal.move_approval_rows(jsonb,uuid,uuid,bigint,text,date)` | north_star_module_runtime | reads the requests of a company that wait, or that were decided | whether this person may decide, or asked it and still may ask | Whoever decides sees every request that waits in one list. |
| `north_star_internal.move_approval_told(jsonb,uuid)` | north_star_module_runtime | reads one yes or no | the same | Whoever neither decides nor asks is told nothing. |
| `north_star_internal.open_item_sends_read(text,uuid[],uuid[])` | north_star_module_runtime | reads which papers were sent | what the read of one paper asks | A list can say which invoices were not sent yet. |
| `north_star_internal.time_entries_read(uuid,text,text,uuid,uuid[],date)` | north_star_module_runtime | reads clocked time of a type, with break, answers and approval | the Time right of that type in that company; for an assistant its person's too | Whoever may see time on a record sees it in one list. |
| `north_star_internal.time_spans_of(jsonb,uuid,uuid[],date)` | north_star_module_runtime | reads when people were clocked in elsewhere, with no record or company named | the Time right of every type in the sum | A day's sum can say that something is missing in it. |
| `north_star_internal.workflow_approval_rows(uuid)` | north_star_module_runtime | reads the plans of automations that wait | what the page of plans asks (0070) | Plans of automations wait in a list too. |
| `north_star_internal.workflow_plan_answered(uuid)` | north_star_module_runtime | reads this person's own answer to a plan | the person signed in | Nobody answers a plan twice when an answer was lost. |
| `platform.stock_lot_date_set(…,uuid,date)` | north_star_runtime | writes the day of a lot, with the key of its form | who may bring stock in there; the lot's own rule (0306, 0339) | It had this right already; the function takes two more values, so one form sets one day. |
| `platform.stock_expired_allow(…,uuid)` | north_star_runtime | writes a yes to an expired lot, with the key of its form | the same, and that the company lets expired lots go | It had this right already; one form gives one yes, however often it is sent. |
| `platform.stock_lot_form_did(uuid)` | north_star_runtime | reads what this person's own form did | the person signed in | After a lost answer a person is told what their own form did. |
| `platform.role_shared_press(uuid,text,uuid,jsonb,jsonb)` | north_star_runtime | reads one press of a role's tick: action, record, values, links; writes nothing itself | the tick in that company, the list of what a tick may write, a second lock on credit, tax, sign-in and costs, and that the record is this company's alone | Takes the place of `role_party_press`, which it had. A role with the tick adds and corrects contacts and nothing else of them. |
| `platform.role_shared_offer(uuid[],text,uuid)` | north_star_runtime | reads in which companies a tick opens a form, and which fields stay closed | the same tick and list | The page shows "New" and "Edit" only to who may really do it. |
| `platform.ledger_turn_back_review(uuid,text,uuid,uuid,date)` | north_star_runtime | reads the exact opposite of a posted journal | the journal's own Post and the right to post in the books | Before the yes a person reads what taking a journal back will write. |
| `platform.ledger_turned_back(uuid,text,uuid,uuid)` | north_star_runtime | reads whether and where a journal was taken back | the same | Each of the two entries names the other. |
| `platform.ledger_apply_turn_back(uuid,uuid,bigint,text,uuid,text,text,jsonb)` | north_star_runtime | writes the opposite entry, once | the same, an open month, and that nobody took it back already | A wrong journal is taken back once, never changed. |
| `platform.ledger_own_money(uuid,text,uuid,text)` | north_star_runtime | reads which accounts hold the company's money | the right to post in the books | The form for moving money offers only bank and cash accounts of one currency. |
| `platform.open_item_write_off_refusal(uuid,text,uuid[],boolean)` | north_star_runtime | reads why an invoice may not be written off | the right to post in the books beside the rights to the credit note | An invoice with sales tax on it is refused, in words. |
| `north_star_internal.bank_source_not_matched(uuid,uuid,bigint,boolean)` | north_star_module_runtime | reads bank lines that match nothing yet | the bank's own right, or the tick "prepares the month" in that company | A list shows what is still to match before a month is closed. |
| `north_star_internal.stock_source_beside_books(uuid,uuid,bigint,text)` | north_star_module_runtime | reads what stock is worth beside the books | the rights to both figures | A list shows where stock and books differ. |

PUBLIC gets nothing.

## The join
- **Product files whose text is neither side's:** `reader-rungs.ts`, `projections.ts`, `surface-composition.ts`, `patch.ts`, `render.ts`, `targets.ts`, `serving-gateways.ts` (TIME-RULES-1 with 285: both sides' lines, no line changed by both).
- `company-rule-pins.json`: derived from the joined tree. What customer B is offered changed by exactly the lines by which TIME-RULES-1 changed it on its own base (compared as text, line by line).
- With SOURCES-MORE-1: `component-registry.ts`, `list-declaration.ts`, `surface-runtime.ts`, `withheld-names.ts`, `engine-source-list.ts`, `list-behavior/index.ts`, `reader-rungs.ts`, `projections.ts`, `patch.ts`, `serving-gateways.ts` (both sides' lines); `time-entries-source.ts` (its function, TIME-RULES-1's columns); `time-clock.ts` (`daysOf` is gone, its sum lives in the list); **written here, read them first:** `time-source.ts`, `time-read.ts`, `0398_engine_rows.sql`.
- **Meeting point, clocked time:** the list "Clocked time" has Break, What was answered, To be filled in and Approved, in the words of the record's own Time list; "Time by day" and "Whole days" have the break and hours without it; a break is time on no job. Test: `time-rules-approved`, "a list over clocked time tells ..."; `time-rules`, "a day and a job run side by side ...".
- The four columns are always offered, so a list keeps them when a company takes its rule off; a ready list shows them only where a clock asks something.
- `time_told` is asked only of a time that can have something to tell: 13,200 times with nothing to tell cost 74 ms instead of 515, all with everything 0.9 s.
- **With 285's BILL-CONTROL-1 (approvals because of a line):** SOURCES-MORE-1 gave the approval one card for the record's page and for the act beside a row, so the lines above a limit stand in that card (`approval-card.ts`, `approval-answers.ts`): the same table, or how many they are to whoever may not read the figures. The lists of what waits hold a request on an engine's own act (Issue) too (`approvalBindings` asks `approvedMoveOf`). Files that are neither side's: `approval-card.ts`, `approval-answers.ts`, `move-approval-service.ts`, `surface-composition.ts`, `component-registry.ts`, `list-declaration.ts`.
- **With BUTTON-ACTS-2:** the hand-made pages it takes away stay away. What 285 had cured in them lives on in the buttons: the lines a fill adds write amounts as every page does (`design-words.ts` `value`, unit test `design-words`), and Merge duplicate asks the right to archive too (its engine did). The "Sent" column and filter are gone with SOURCES-MORE-1. **One reader for a button's own right (288) and one rule:** an act that rests on no operation says `needs: any`, so SOURCES-MORE-1's four answers say it too, and its engine asks the whole right. Files that are neither side's: `popup-actions.ts`, `step-catalog.ts`, `step-engines.ts`, `engine-button-words.ts`, `popup-admission.ts`, `document-send.ts`, `document-send-words.ts` ("not shown to you" has one home, `role-reads.ts`), `open-item.ts`, `design-words.ts`, `line-fill-action.ts`, `surface-runtime.ts`.
- **With ROLE-SHARED-2 (F7):** SMALL-CURES-1 hides "Edit" from who has no right to it, a tick gives that right: "New" on the list and "Edit" on the page of a record both ask the tick now (`offeredSurfaceOperations` in `surface-runtime.ts`), one question more only for who has no right of their own. Whether the one record may be corrected is said when the form opens. By clicking: `owner-clicks-role-adds`. The line "Operation … Record …" that 285 took out of a button's window stays out. Files that are neither side's: `surface-runtime.ts`, `surface-composition.ts`, `semantic-operation-gateway.ts`.
- **With BOOKS-GAPS-1:** `open-item-posting.ts` holds both new choices of a document of money, the supplier's side (BILL-CONTROL-1) and "Written off"; `step-catalog.ts` both sides' acts; `one-list-away.ts` both changes. Nothing else met.
- `customization-validation-record-button` still looked for the code of the action in a button's window, which SMALL-CURES-1 took out; it asks now that the code is not there. Red on 285's own head too.
- **Meeting point, "waits for this person's yes" tells a notice:** a view may tell without a link to a person where it asks an engine for an answer that is about the person looking ("Waits for you", marked `ofViewer`; `notice-source.ts`, `engine-written.ts`, the form in `customize-screen.ts`). Only who may decide the request is told. Tests: `approval-notice`, `find-and-notice`.
- **Meeting point, the search box and a role's tick:** who opens contacts by a tick finds them in the box, and what the tick does not show finds nothing. No product change was needed. Test: `role-shared-form`, last part, with "Edit" there and gone without the tick.
- The assistant's first call was 16,404 bytes with the five pieces; three kinds have shorter words (`declareBudget`, `declareStepDeadline`, `declareFirstPage`), it is about 16,250 now. `change-kinds.json` got `declareClockAsks` alone; `part-pairs.json` the four pairs of clock questions with far dates, late ends and paid bills.

## Functions stated by more than one piece
| Function | By | Last text |
|---|---|---|
| `platform.time_entries_for_record` | TIME-RULES-1 0397, SOURCES-MORE-1 0398 | 0398: reads through `time_entries_read`, which carries TIME-RULES-1's `time_told`; an entry answers the same keys as before |
| `platform.stock_lot_date_set`, `platform.stock_expired_allow` | BUTTON-ACTS-2 0399 alone | 0399 |

## Hand-made pages
- **Gone:** Change what a record is linked to, Merge duplicate, My time, Record approvals (the last two are lists a company makes; their old addresses lead there).
- **Left** (`general-blocks.baseline.json`, shorter than on 285): Journals that repeat; Order from this list; Ready to bill; What the pick list is made of; Expiry dates of lots; Who owes us and What we owe; Tax report; Sales tax; Where did this number go; Approvals; My result; Statement of one customer or supplier. One line was added to its list of blocks, not of pages: `declare-clock-asks.ts` (TIME-RULES-1).

## Controls for GitHub
- **New, all of these manifests:** TIME-RULES-1 (8), SOURCES-MORE-1 (6), BUTTON-ACTS-2 (5), ROLE-SHARED-2 (7), BOOKS-GAPS-1 (11).
- **Pointed at a new text or file (86):** all of ROLE-SHARED-1 (15; `role-shared-adding-not-offered` ended, its record says why), CLOCK-FIX-1 (14), TIME-CLOCK-1 (23), TIME-NOTES-1 (4), BUTTON-ACTS-1 (4); and `b250f-m2d-workflow-asks-read-gateway b254-lapsed-because-role-stands batch-263-line-clock-beside-close linked-doc-admission clocks-day-of-ones-own-clock revrec-permission held-money-is-not-income happened-clock-named-in-write le1-yes-where-refused le1-day-changed-in-silence taken-back-send-still-counts sending-action-as-ordinary-button lapsed-own-approval-is-replaceable held-shown-not-in-books read-scope-the-page-asks-too return-credit-merge-return-told role-sends-changed-unseen email-second-unseen email-earlier-went-unseen ss1-yes-used-twice ss1-date-without-the-right small-gaps-271-running-rights tio-deposit-as-income x14-sign-record-request x30-company-history notice-tells-only-the-person`.
