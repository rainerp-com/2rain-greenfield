# BATCH-313 — Money stays with the company and the paper it belongs to

Status: BUILT. Independent reads cover the joined work.
CI tier: pull request

## For the owner

Two of your companies can hold a bill, a credit or a payment with the same
number or ID. Until now one company's paper could slip into the other's
sums. Now a bill of 100.00 with a credit of 40.00 still has 60.00 to credit,
whatever the other company credited. The same holds for what is paid, what
may be held as a deposit, what a job earned, which work may be billed again
and the exchange difference of a payment. Two kinds of paper with the same
ID are kept apart too. Where the program cannot tell which paper is meant,
it stops or shows no figure. It never guesses.

Older unpaid bills can be read as one step of Start the books, before any
balance goes in. A debt must not be counted twice. A part such as Lending
can end in one company while another keeps it. Both stay closed in the real
sign-in, and bills with sales tax still wait for the accountant.

A person who may read the new kind of bill, but not an earlier kind on the
same line, no longer sees how much of that line was billed.

These are corrections inside the existing engines and blocks. Nothing new is
opened, no tax treatment is decided, and nothing posts or pays by itself.

## Pieces and independent reads

| Piece | Read | Migration |
| --- | --- | --- |
| ADOPT-3 | ACCEPT at 4524789e89 | 0538 |
| PARTS-2-BEGIN-END | ACCEPT at d40144c42b | 0539 |
| SERVICE-END-COMPANY-1 | ACCEPT at 800ea090ae and 102dc78a99 | 0540 |
| BILLED-STANDS-COMPANY-1 | ACCEPT at 466ef3b842 | None |
| APPROVE-FAST-1 | ACCEPT at b3e423259c | None |
| PAYMENT-LINE-CLOCK-1, SETTLEMENT-COMPANY-1, PAYMENT-TYPED-ID-1 | ACCEPT at f4ec48f9d7 | 0541 to 0543 |
| HOLD-COMPANY-1, HELD-WORTH-COMPANY-1 | ACCEPT at f4ec48f9d7 | None |
| CREDIT-FREED-COMPANY-1, CREDIT-AMOUNT-TYPED-1 | ACCEPT at f4ec48f9d7 | 0544, 0547 |
| PAYMENT-EARNED-DATE-1, PAYMENT-TARGET-COMPANY-1 | ACCEPT at f4ec48f9d7 | 0545, 0546 |
| OPEN-DRAFT-COMPANY-1 with its five pieces | ACCEPT at 918e9f4d90 | None |
| BILL-AGAIN-COMPANY-1 | ACCEPT at 0a017f73d7 | 0548 |

## Database and access

No new table, login, role or business permission.

- 0538 changes `open_item_adopt_groups`: each older paper carries the yes it was agreed with.
- 0539 adds five functions for the database's owner alone. `part_work_directory` finds where a part's open work is listed, `part_work` counts it in one company, `part_still_open` says whether any remains, `part_company_review` makes the review of each company, and `program_company_fills` checks the values a program may write. It changes `part_reads`, `part_boxes_held`, `part_go_live`, `staff_member_closed_part` and `program_act_write`.
- 0540 writes `billing_things_back` and `bookings_of_records` again with type and company. `north_star_runtime` may call them, as before.
- 0541 changes `open_item_settle`: taking a payment off asks about running clocks in home money too.
- 0542 adds three private functions: `currency_uses_bound`, `currency_owed` with its company, and `currency_uses_to_end`. The old `currency_owed` goes. It changes `open_item_settle`, `open_item_settle_preview` and `open_item_verify_legs`.
- 0543 adds the private `open_item_target_shape` with both types. It changes `open_item_consume_leg` and `open_item_verify_target`.
- 0544 adds nine private functions: `open_item_paper_at`, `open_item_other_lines`, `open_item_paper_lines`, `open_item_credited_before`, `open_item_credit_claims`, `open_item_credit_named`, `open_item_credit_whole`, `open_item_freed_for` and `open_item_freed_billed`. The four older forms without a company go. With the callers they had, it writes again `open_item_post_typed_facts`, `open_item_mark_supplied`, `open_item_credit_due`, `_coverage`, `_origins`, `_free`, `_billed_since` and `_take_back`.
- 0545 changes the inner `open_item_post`: an earned date counts only for the paper's own lines.
- 0546 writes `open_item_verify_credits` again: the bill is looked up in the company that pays.
- 0547 adds the private `open_item_invoice_credits_typed` and writes `open_item_invoice_credits` and `open_item_post_base_facts` again.
- 0548 writes `open_item_note_void`, `open_item_bill_again` and the private `open_item_lines_let_go` again: a void is kept for the company of the bill it voided, "Bill it again" frees only its own bill's lines, and a void counts only in its own company.

## Known and left open

- Two types of bill with one ID in one company: a void of one also marks the other's work as not to be billed again. A credit on the other bill could come out too low, and its goods could be billed once more when they come back without a credit and go out again. Older than this batch.
- Before the books start, the review of a credit shows earlier credits without their tax. The database counts the tax and sets the limit.
- A bill whose type is gone from the release stops a payment check or a deposit. It could name that bill.

## Test it yourself

Run `test/postgres/taken-claims.test.ts`, `test/postgres/paid-amount-credits.test.ts` and `test/postgres/sections-job-credits.test.ts`.
