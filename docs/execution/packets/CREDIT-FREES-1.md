# CREDIT-FREES-1 — a whole credit gives back what it credits

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/CREDIT-FREES-1` from `2d55460ef` (packet/BATCH-274). PROOF-2 row HIRE S38. Money: Critical (one migration, 0333; 0327 in the lane). Code review REVISE at 34cdc1b44 (B1, B2), ACCEPT at `45a17629f`; joined in BATCH-275.

## Claims
1. **One mark, one question.** What is billed stands in `open_item_supplied_lines`. A Void sets `released_at` there, and every button, engine and list then finds the work unbilled. A credit answered "Bill it again" sets the same mark on exactly the lines it credits in full, in the Issue's own transaction, after its entry. The question, its table and both answers are Void's.
2. **All, or nothing.** 270.00 credited whole: one press drafts 270.00 again, once. A credit of one line frees only that line. 60.00 of 270.00 frees nothing, nothing is asked, and the review says "Only a credit of all of a line can say that it is billed again". 60.00 and later 210.00 make the whole: the question says that 60.00 was credited before, and 270.00 is due once.
3. **What was read is what happens.** The confirmed input names the lines credited whole, also none. A part that became the whole in between, or the other way round, is refused with "open the credit again".
4. **The credit voided:** its lines count as billed again. Refused, with the bill named, while ANY other live bill, issued or on a draft, bills the same work, whenever it was made. A bill voided with "Do not bill it again" still counts: the way out ("Bill it again" there) is said. A draft that somebody removed holds nothing.
5. **The same work** is, for rent, the record, the part of the rule and the days (a later month holds nothing). Where the design that drafted the other bill no longer bills that part (a newer version of the rule names it otherwise, or the rule moved between a record and its lines), the days alone decide; for hours, a shared entry; for goods, the slip line, or the order line with less out than was billed; for all else, the record line. What stood beside the line when it was freed (a correction of the hours) is no second bill.
6. **Shares** go back last first. A share billed again proposes its part of the deposit again; the button says that it belonged to the credited bill before, and that it is the customer's credit now if it was used there.
7. **The books** get nothing new: income and tax stand once (570.00, 500.00 + 70.00), the job's total is 387.50 again, a payment on the credited bill stays the customer's.
8. The credit's page says that its lines are billed again, who said so and when. "Ready to bill" holds the record as after a void, and says "credited".

Not asked, and left billed as before: a credit line made by the buttons for time not used or corrected time, goods that are all back, a step of another press, an automation. The assistant's review says where a person can choose. A credit that names no line frees nothing.

## Lock order: a credit that frees, and the void of a credit (review, B2)
1. The coverage rows of Generate: the record's own, then its units by ID, each by rule.
2. The customer's turn.
3. The documents by ID: the credit, its invoice and, for a void, the drafts that bill the work now, found without a lock.
4. The origin keys (0262), all in one order, before the books' counter. Behind them the void reads once more; a draft that came between is refused with "open the credit again".

## Doors and functions
| Where | Change |
|---|---|
| Migration 0333 | table `open_item_freed_lines` (append-only, forced row security, no grant); functions `open_item_credit_*`, `open_item_same_work`, `billing_part_drafted`, `open_item_freed_*`; `open_item_supplied_forward` is 0280's text, one condition longer: a line comes back only in the transaction that took it back; a guard for clocked time billed beside a line taken back. EXECUTE for the application's login only |
| `open-item-capability-executor.ts` | review and Issue of a credit by line; Void of a credit |
| `docgen-bill.ts` | the sentence about the deposit |
| `semantic-operation-gateway.ts`, `surface-runtime.ts`, `component-registry.ts`, `open-item-voids.ts`, `billing-page-facts.ts` | the answer, the question, the panel, the words |

No new role, permission, ledger role, account, tax rule, option or change kind. Nothing new can be added in Customize, so there is nothing to close in the real sign-in: a company without credits by line sees no difference.

## Design read (`origin/claude/review-CREDIT-FREES-1`, given at cdf8778b0): REVISE, answered
- **B1, right.** Cured by claims 4 and 5; tested for hours with one entry more, job lines and rent, and a control puts the fault back. June credited and freed, July billed: June's credit may be voided.
- **B2, right.** Order above; two connections, both ways round: the Issue goes through, the void is refused in words, no deadlock counted.
- Rulings 1 to 7 are built and tested. **Income by day over two months cannot be tested together:** the compiler refuses a credit by line for an invoice whose lines are recognized over months (0241), and the credit that lowers such months names no line, so it frees nothing.

## Code review (same branch, given at 34cdc1b44): REVISE with two points, both right, both cured
- **B1, money.** 270.00 under version 1, 240.00 under version 2 with another part name: the void of the credit was accepted, 510.00 for three days. Now refused, B-2 named. A version that keeps its parts holds nothing by a fee of its own. A rule moved from the order to its lines: refused both ways round. `credit-frees-rules`, red before the cure, with one control.
- **B2.** Every credit of a part said that work "may become due to be billed again". The lines are asked for only when there are any; the test asks that the sentence is absent (red before).

## Decisions
- Not the version's number but what the drafting design still bills decides: a number can be used again after a roll back, and an order's own fee beside the rent of its lines is no second bill of it.
- No reason is asked at a credit: it has a name and lines of its own.
- To change the answer later: void the credit and issue it again. No second button beside Void's.
- Rent billed again under another rule with other parts counts as the same work for the same days.

## Filed
- A discount on a line of its own below zero cannot be credited by line, so billing the rest again leaves it out. A void takes both.
- Shares: every share of one job line counts as the same work, so the void of the 60 % credit is refused while only the 40 % is billed again. Too strict, no money lost; compare the ranges.
- What stood "beside" a line is only what was live then: hours of 128.00 and their correction of 32.00, freed by two credits; after the first void the second is refused for good. The 32.00 stays billable.
- The deposit sentence comes again on each later share, also where the deposit is not billed again.
- A rule with another ID, or one that moved, drafted for the first time at the same moment as the void: its coverage row is not there to lock yet. Very narrow.
- A typed credit used on the bill caps the credits by line: such a line never becomes whole and is never asked about.
- After "Do not bill it again" the review still shows the table "What would be due to be billed again".
- No control for the new condition of `open_item_supplied_forward`.
- "Raised from" on the credited bill no longer names the record, as after a void.

## Controls and gates (sandbox PostgreSQL 16)
- **7 of 7 own controls red and restored**, in `test/evidence/CREDIT-FREES-1.expected-red.json`. The two that name the code changed last (B1, and the void taking back) ran again on c394369f6. One older one, `el-figures-not-frozen`, points at 0333 now; not run here. `validate`: 7,765 entries name live text.
- **Own files, on c394369f6, 0 failed:** `credit-frees` 16, `-taken` 6, `-work` 6, `-ahead` 6, `-rent` 7, `-shares` 1; new cases in `clock-corrections` 16, `sales-tax-live` 8, `sections-job-credits` 4, `proof2-hire-stock` 12.
- **Older files on the same doors, 0 failed:** 41 more, about credits by line, typed and returned, time ahead, goods taken, shares, Void, deposits, tax, supplier credits, "Ready to bill", merges, open items and `proof2-hire-money`. Seven of them ran on c394369f6, the others shortly before its last change (which Issue takes the two locks).
- **`migrations` 7 pass, 3 fail here, for the order of two old functions only** (`attest_booking_approval`, sorted by this machine's language files). With the picture made here all 10 pass. The committed picture keeps the base's order; GitHub decides.
- **Unit, compiler, integration, web:** all files, in two parts. Red here and on the base: `surface-runtime-contract` 5 (an import of payment-run) and `new-change-kind` "a dry run". Green when run alone: the two compile budgets and the language ledger (killed for memory). Green on Node 22.22.2: `determinism`, `zone-data-entries`. Everything else ran on Node 22.24.0.
- **Architecture:** 447 pass, 8 fail, the same 8 on the base: they need a real Docker or a user who is not root (`dependency-boundaries` 17 to 19, `repository-hygiene` 9, `test-lock-observability` 8, 16, 17, 20).
- tsc, eslint, prettier, boundaries, app release, shards and `regen-shared --check` are clean.
- **Not verified:** full CI; `check:language-coverage` and `check:reachability` (they need a run's files); an order with several units; the question clicked in a browser (posted as a form, in the local application and the staff sign-in); two people issuing two credits that free lines of one bill at once; no control for the lock order, only the test with two connections.

## Test it yourself
1. Bill a job line of 270.00 and issue it. Make a credit for that bill with one line of 270.00 on the bill's line and press Issue: it asks. Choose "Bill it again", confirm, and press the billing button on the job: 270.00 again. Press once more: nothing new.
2. Void that credit while the new bill stands: refused, the bill is named. Void the new bill, then the credit: the first bill counts again.
3. The same with a credit of 60.00: nothing is asked, nothing comes back.
