# BATCH-276: notes for the join (kept by the orchestrator; the join lane starts after 275 is joined)
Base: packet/BATCH-275 when it is joined, then main. Every piece claims migration and reader numbers that clash: renumber. staff_member_closed_part is restated by several: write ONE last text that keeps every row.

## Accepted
1. JOB-GAPS-276: ACCEPTED and BUILT at 6042bc342 (code read to c90593f43, after it only the record; review: origin/claude/review-JOB-GAPS-276). Migration 0327, readers 240 and 241 there. Run what the review lists, with job-gaps-276-rights and line-host.
2. SCAN-CLEAN-2: code ACCEPTED at 25f983030 (review: origin/claude/review-SCAN-CLEAN-2). Four older places are being added: join its newest commit once it says CODE FINAL. No migration. Read the code scan on the batch PR.
3. CHARGE-FAST-1: code ACCEPTED at e6caa86d3 (review: origin/claude/review-CHARGE-FAST-1). One line, times and gates follow: join its newest commit once it says CODE FINAL. Migration 0327 there, restating booking_usage_owner from 0325: LOST-UNIT-2 and others may restate bookings too.
4. APP-SIZE-1: code ACCEPTED at 1687ca5ce (review: origin/claude/review-APP-SIZE-1). Its second session (from 05:07 UTC) fills in the gates: join its newest commit once it says CODE FINAL. Renumber 0327, also in the two renewal controls; snapshot, shards and the CLASSIFIED count again; app-size-once on the joined tree; PROOF-3's "holds 55" test turns over. The compile budget at the new size needs a quiet machine.
5. MADE-UNIT-1: code ACCEPTED at e5a8bb501 (review: origin/claude/review-MADE-UNIT-1). Its second session (from 05:06 UTC) adds one test and the gates: join its newest commit once it says CODE FINAL. No migration, reader 240 there. Run the neighbours the review lists.

## Still at work
OPENED-FILLS-1, EXCHANGE-ASKS-1, MOVE-IN-BOOKS-1, CREDIT-LINE-ACCOUNT-1, START-UNDO-1, SELL-HOME-1, LOT-EXPIRY-1, ORDERED-PARTS-1, LOST-UNIT-2 (only after its own review and the rerun of the hidden examples), PRICES-HOME-1.

## Where they meet
- CREDIT-LINE-ACCOUNT-1 (in repair) with CREDIT-FREES-1 of batch 275: "Bill it again?" would also be asked on supplier credits in a customer's words: ask it for customers only, with a test. Its migration comes after 0330 and 0331 (ledger_mark_copied).
- ORDERED-PARTS-1 (in repair) with MARKUP-1 of batch 275: `cheaperShop` in test/helpers/proof2-repair-stock-days.ts becomes 110.00 / 10.00 / 120.00 with the new sentence; its surface reader follows 275's 242.
- EXCHANGE-ASKS-1 (in repair) at the join: BATCH-275 holds migrations up to 0333 and surface readers up to 244, renumber both; restate `staff_member_closed_part` and `staff_part_waits` from 275's 0332 text. LOST-UNIT-2 restates `booking_fulfil`, `booking_owner_live`, `booking_linked_state` and `staff_member_closed_part` too: the later migration starts from the other's text and keeps both sets of lines. Add one test: an exchange, and its undo, on a booking with a reported loss. The full list is in origin/claude/review-EXCHANGE-ASKS-1.
- LOT-EXPIRY-1 (in repair) at the join: 275 uses migrations 0327 to 0333, so renumber and move the paths of its 5 + 6 controls; six files conflict; in `surface-runtime.ts` keep both sides of `showIssue`. List in origin/claude/review-LOT-EXPIRY-1.
- START-UNDO-1 (in repair) at the join: its migration follows 275's 0333; restate both closed-part functions from 0332, not 0325; move the reader rung up; `open_item_freed_lines` needs an answer in its list. With LOST-UNIT-2 and EXCHANGE-ASKS-1 keep the closed-part rows of all. LOST-UNIT-2's `addLine` on the pressed record must refuse the undo, or a new start doubles the line: one test. List in origin/claude/review-START-UNDO-1.
