# BILL-CONTROL-1 — What a supplier's bill must pass before it is paid

Status: BUILDING (built; last gates running)
CI tier: pull request
Branch `packet/BILL-CONTROL-1` from 462244ce2 (`packet/BATCH-283`, not yet on main). Critical: money, rights. Invented names and amounts only.
**RULE ZERO, the test.** Which blocks make this? The approval of an action (`requireApproval`), the ticked rows, the money block (refund or hold of a credit) and the saved view of a list. Each was widened; no kind, page or button was added. Can a company build the same without us? Yes, in Customize, on every record type these blocks stand on. The tests use a bill, a payment and "loom agreements" a company made itself.

## Where this stands
All four points are built and clicked. Left: the neighbouring database files, the controls that need a database, the last type check.

## What each point does now
| Point | Before | Now |
|---|---|---|
| 1 Too high | Nothing; `document-tolerances` is used by no page and its right is held by nobody | "Ask for approval" has "because of a line": a figure of the line against a figure of the record it names (one or two links away), above by more than a percentage or an amount. The bill's page names each line with both figures. The yes needs a reason |
| 2 Approved first | Only for an action a person moves by hand, not for Issue of an open document | It may stand on Issue. The yes is bound to the stored bill and its lines, is used up inside the issuing transaction, and the one writer of states refuses the move without it. A draft is not owed, so nobody can pay it: one, ticked, or by a role |
| 3 Paid first | A payment before the bill stood on Payable; the money block knew customers only | The money block has a supplier's side: "paid in advance" on the asset account the company names, and "paid back". What we owe shows "Paid in advance" beside what is owed |
| 4 For the bank | A list had columns and order; no form of a date, no "these payments only" | A saved view may be "a file for another program" with a date form. After a press of ticked rows the page links to the file of exactly what it made; ticked rows are one too |

## Rules that hold
- Compared at Issue, under the lock of the bill and of what the lines name. Bills of one order line count together: ten ordered, six and six billed is over by two. Exactly at the limit nobody is asked; one cent more asks.
- A file, the assistant, a repeating plan and ticked rows meet the rule at the same writer. A bill changed after the yes needs a new one.
- Who asked does not decide, except a sole owner while nobody else can. Another company counts by itself.
- Who may not read the figure is told that a line waits, not the figure. Who may not read an account number finds it on no page and in no file; it is written to no log.
- A bill issued before the rule stays payable; the review of the rule says how many there are.
- No account is chosen silently: the form asks and says that which is right is the accountant's. Nothing of what the books post for a bill changed.
- A company that chose nothing keeps every figure, page and refusal.

## Decisions
- The right is the approval's own Approve right that exists; no new right, role, grant or change kind. `document-tolerances` stays unused.
- A line that names nothing passes, unless the company chose that it asks. A missing price or another currency cannot be compared, so it asks.
- The limit compares the figures of the line, before tax. Units are not converted: a price per box against a price per piece is compared as written.
- What is left of an advance after use is an unused payment on Payable until it is set aside again; the page says so before the press.
- A payment made by somebody who may not read the account number is made without it; the file's page says which rows have an empty place.
- Migration 0393 restates three functions (no table, right or grant). Number, readers 277 and shard 840 are provisional.

## Needs a decision of the owner (closed until then)
The signed-in form offers the limits by line (`approvalLines`) and the supplier's money (`supplierMoney`) only after each was opened by its name. Without that, both can be drafted by nobody in the real sign-in.

## Test it yourself
1. Customize, Approvals: on your supplier bill's Issue, ask when a line's unit price is above the agreed price by more than 5 % or 0.50. Agreed 10.00: a line at 10.50 issues; at 10.51 the bill's page names the line with 10.51 and 10.00 and asks for a yes with a reason.
2. Ten came. Bill six, issue. Bill six more: the page says it is above by 2.
3. Let somebody approve a bill, change a line, press Issue: it waits again. It is not in the list to pay.
4. Customize, the money block: a payment you made, "paid in advance", choose the account. Pay 500.00, set it aside: What we owe shows it as paid in advance. Use 200.00 on a bill, then record 300.00 paid back.
5. Customize, a saved view of your payments: columns in your bank's order, "a file for another program", day as 28.12.2026. Tick three bills of two suppliers, pay: the page links to a file with two rows.

## Gates (4-core cloud machine, PostgreSQL 16, Node 22.22.2)
GATES_HERE

## Controls (`test/evidence/BILL-CONTROL-1.expected-red.json`)
bc-limit-exact, bc-other-bills-count, bc-yes-for-these-lines, bc-reason-asked, bc-figure-hidden, bc-lines-closed-in-sql, bc-older-runtime, sm-closed-in-sql, sm-closed-worker, sm-only-named-accounts, sm-never-without-payment, bf-one-press-only.
Repaired, not removed: nine whose text moved (aba-every-step-used, aba-long-order-own-row, aba-owner-seat, batch-262-approval-covers-any-unit, refund-application-posted-source, refund-credit-direction, refund-debit-side, refund-choice-readable, x30-state-writer-undeclared); those of 0300 and 0379 point to 0393.

## Filed
- The Decisions page tells the rule about bills issued before without their number; the review of the change has the number.
- The file of an earlier press is found by its link or by ticking the rows; a payment does not store its press.
- The chooser of a payment for "paid in advance" offers all; the review refuses one that does not fit.
- The race of two people has a test and no control. More than ordered and more than arrived were already refused on an arrival.
- Files of other lanes touched, small: `staff-review-kinds.ts`, `staff-open-kinds.ts` (two parts), `record-merge-owed.ts`, `link-start.ts`.
