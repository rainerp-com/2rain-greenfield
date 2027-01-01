Verdict: REVISE
21ab3b1c800f0a0d499fc4dd083486fdfe01ca80

Independent Git read of BATCH-309 from f9fe04076414c3181b801e630d21e736edab7d90, including the last merge from ecc97bbfdf798c73ab7c4efabe9c5eedbc1707f2. I ran no tests or controls.

## Must

1. The check of a payment signed for in advance can read another company's application. In 0519_standing_yes_books.sql around lines 49–55 standing_linked reads a row by tenant, environment and ID. Lines 189–198 and 218–221 use standing_record_value from 0498 lines 540–550 with the same gap. Each takes the first matching row. storage.ts lines 843–853 and the application write in open-item-capability-executor.ts lines 5841–5862 include the company in the key. Two companies can have different rows with that ID.

   workflow_record_now refuses an ambiguous original at the start. The new payment and its application do not yet exist when that check runs. The count and the deferred check both run as the database owner and read through the same functions. A different company's link or amount can refuse a correct payment or count the wrong figure against the signed limit. The check of the ledger company does not establish which company's module rows supplied those values.

   Include the proposal's company in every read of the payment, application and bill in the new paths, including the final balance and issue amount. Use the declared company column. Refuse a missing row. Exercise standing-yes-pays.test.ts lines 191–244 by moving the application alone to another company in the rollback helper, then the payment alone, then the bill alone. Each check must refuse. Also leave a row with the same ID and different values in the other company and verify the authorized one is the only one counted. This extends my earlier limited acceptance of the zero-balance repair. That check is necessary but does not establish company identity.

## Should

- Say explicitly that the pilot keeps the program powers closed. In code_open the new words are available outside pilot mode. A request alone still gives no authority.
- Keep the simultaneous warning case in the suite. The two price paths now use withWarnings after the earlier bill and tax differences. It would be easy to lose one of these at a future join.

## Checked at this join

The earlier Rule Zero, stock location, company choice, destination, setup, bill type, quantity, history and fallback findings are cured here. A company's own types use the shared choices and action result. A warning stays visible. Both book and outside-book price reports now carry the warnings field. readByAPerson stops an automatic issue. The older-bill duplicate test lets PostgreSQL compute generated columns and rolls back on failure. The type control now names both affected assertions.

0518 and 0519 are byte-identical to the two migrations on 2d4c69786b. The snapshot preserves the changes from both parents, including the new typed stock_line_out and the corrected two 0517 checks. No other change to a routine disappeared. There are 10,480 original control targets in 888 manifests. Every target occurs once and every referenced test file exists. All 147 entries in the 13 changed manifests name cases in their files. All 2,126 database test files have a group. The four lists of 917 groups match their scripts and split 230, 229, 229 and 229. The 839 core unit entries are distinct. billed-arrivals.test.ts and standing-wish.test.ts use fallback estimates. These counts do not demonstrate that a control fails for the right reason. Check the hosted results and rerun the affected controls on the repair.

## For the owner

No new login, role, user permission or background job. The one new table, program_wishes, keeps requests from an app for its company and connection. Those requests give it no right to act. If these powers are opened and signed, a program could book and pay a bill it helped create up to a signed limit, without anyone reading it first. Booking payment does not instruct a bank. Stock corrections can change both stock and books. The remaining risk concerns which company's figures are checked.

- 0513 adds left_at on workflow_roles. The new internal workflow_roles_left trigger marks abandoned roles and clears pending choices. The page login still reads workflow_role_standing, now with the reason the role remains.
- 0514 gives the page login stock_reasons_shown and stock_reason_set. A member can read the company choice. Only the owner sees the latest 20 changes or sets the choice. The setting and its history are kept together.
- 0515 changes staff_act_opened. Add stock and Take off stock start closed and require separate opening plus the person's posting rights. 0516 changes staff_open_change_kinds and staff_member_opened. Designers can propose names, editable links, history and trees. Another person approves. A trip can include its resources, slots, sets and places. Totals from below still exclude book cost.
- 0517 gives the page login stock_line_out with a line type, open_item_outside_books and open_item_void_tried. They count delivery quantities, find older bills and test whether a void would work. A trial always rolls back.
- 0518 gives the program login program_wishes_say and the revised program_asks. The page login has the revised standing_yes_askers for the owner. The module login has standing_wishes_open to ask whether wishes are open.
- 0519 adds written_xact on ledger_entries and standing_ask on ledger_approval_grants and open_item_approval_grants. The approval issuer has new forms of ledger_attest_approval and open_item_attest_approval that identify the use of the owner's signature. The guards check the use. Internal functions standing_issue_of, standing_pays, opened_key, standing_pays_pairs, standing_linked, standing_runs and standing_pays_its_own find the issue, the payment, its steps and links, the act and any overlap between making and paying a bill.
