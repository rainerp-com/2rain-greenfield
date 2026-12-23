# STEPS-2 — a list of steps may also set a field, take a slip and issue an invoice

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
Lane 2026-12-23, `packet/STEPS-2` from `packet/STEPS-1` f3ceabec9 with `packet/BATCH-260` 22f2e7c9f merged. Tier: Critical (money, stock, books). No permission, grant, change kind, AI exception, dependency or migration. Operation reader 191 and PostgreSQL shards 276 to 281 are provisional.
Round 1 (REVISE at d48884b07, `reviews/STEPS-2.md` on `origin/claude/review-STEPS-2`): B1, B2, S1 to S5 closed below; S6 to S8 listed. Round 2: ACCEPT at 8e3663f05; its small points 1 to 3 (words) done.

## OPEN, for the owner and the orchestrator: STEPS-TWO-ENTRIES-1
**Where a company keeps its stock in the books, one press cannot take the parts at cost AND issue the invoice.** The journal takes one entry in a transaction (`ledger.oneEntryPerTransaction`; ADR-0093, the order of locks, "Corrected 2026-11-26"), and a list is one transaction. Found in round 1 by the first test with costed stock; the review's reading did not meet it. Nothing wrong is posted: the review of the action refuses each time. Customize warns the owner and the approver of the change, and the page says why and what to do (L1). It works for parts counted by quantity only, and for a company without stock in its books. The cure is in the posting kernel (every lock before the counter for the whole transaction, then the one-entry check), which this packet may not touch.

## Start (what exists, what is missing, the slice)
- Exists (STEPS-1): a list moves records and prepares drafts; a person then confirms the slip and issues the invoice by hand.
- Missing: a step that writes a field; a step that posts, with the same figures its button shows.
- Built: (a) set a field; (b) take the slip the list makes; (c) issue the invoice the list bills, dated by the list if the owner wants. (d), receiving and crediting, is not built.

## Claims
1. All of a list happens or none of it: one transaction, no savepoint at a posting step, the number is given inside it. A refused list leaves no number, movement, entry or event (P2, P4, L1).
2. A posting step goes through the call of its own button: that button's review, right, checks and receipt. Nobody gets a right; Issue's separate right is asked (P4).
3. The yes binds what was read: total, tax, accounts, parts, customer, document date, due date, the company's day and the whole posted record. One moved since: nothing happens, and the page names what changed (P3, B2, W1).
4. For whom, dated when and due when is told before the yes, "No due date" when blank, an earlier month and a passed due date in words (W1, W2). The approver reads the same, and the invoice's lines, only with the right to read them (W6).
5. An approval covers the figures and holds for the company's day it was asked; asker and approver read that. A date moved since is asked again (A3, W6).
6. Each refusal of Issue in a list says what to do, and each sentence was followed until the job was Done: no date (W3, W7), closed period (B3), inactive account and missing tax account (B7), nothing new to bill (W4), nothing to take and nothing to charge (W8), two entries (L1).
7. A list that issues without dating the invoice is saved with a warning, and the form offers the date step, ticked.
8. "How to undo it" goes by the press's own request and what still stands of it: a job finished another way claims nothing, a void invoice and returned parts are left out (W5).
9. No step sets an amount, a quantity, a currency, a tax code, an account, a unit or a number the application gives. This check is of steps no live design can hold yet (rung 191), so nothing that is live becomes refused.
10. Only a person on the page confirms such a list (P5). An older runtime refuses the design.

## Decisions
- S2 of the review named the customer's key. Issue by hand takes that key only for a credit that names an invoice; for an invoice the two locks that crossed are the number series and the journal counter (L2, red first). Both sides now take a key for the series before the books; a list also takes the customer's for such a credit.
- The date warning is no refusal (ruled): a draft may be dated by hand.
- The customer, dates and lines are read through the person's own reads; who may not open the customer or the lines cannot approve, and who may not read the lines cannot ask. Round 1 found that the decision itself did not ask this, only the page; it does now.

## Listed (follow-ups)
- **STEPS-TWO-ENTRIES-1**: above.
- **STEPS-EMPTY-1**, on hold (owner's direction, 2026-12-23; nothing built): a step "only when there is something to take or bill". STEPS-1's "only when it can" does not carry it: that is a savepoint, which a posting step may not have. Instead the form says that such a record cannot be moved by the action, and the refusal names what to undo and the button that leads to the same stage without the step.
- **TAKE-AND-BILL-1**, on hold (the same): "bills exactly what it took" is NOT here; the bill uses the line's amount. It needs BILL-TAKEN-1's `$taken` key and its lines in `step-locks.ts`, and the test "takes 3, bills 3, the next Bill bills nothing". 262 refuses it in words: keep that.
- S6: another automatic number on the posted record changes at each press; a record made by somebody else in between reads as "changed".
- S7: the hint of Issue's page about a stopped source record is not in the list's review; the engine still refuses.
- S8: each review leaves one unusable approval row for the slip and one for the invoice (P1): bound to a transaction that cannot commit.
- Issue by hand of a draft that holds lines of the very record another person finishes can still end with "try again": it locks the invoice first, a list the lines (as in STEPS-1). A receipt numbered by the hosted card page takes no key for its series.
- The credit's customer key has no PostgreSQL test: no credit can be made by a list on this base.

## For the integrator (batch 263), silent ones first
- J1 Keep 262's `lines.kind === 'relation'` in `linkableAction`; this branch's `!== 'time'` would offer "bill what was taken" untested.
- J2 `LINKED_STEP_FIELD_OPERATION_READER` goes above every rung, above LINE-HOST-1's 192 too. Equal numbers merge without a conflict.
- J3 `LINKED_STEP_LIMIT` stays 6, `STEPS_1_LIMIT` stays 4 for the reader.
- J4 262 leaves `toStateId` empty where a move may stay: run `stepListProblem`'s order rules again with such a move before a slip or a bill.
- J5 262's outcomes `stillHeld`, `letGo`, `goesOn`, `notAsApproved`: the catalogue and the family check in one commit.
- J6 HAS-NOW-1 asks "may it finish?" at the action, before the later steps: test Finish with "clock out" in its own list.
- J7 HOLDS-HOME-1 and 262 change `line-stock-hold.ts`: `takes` stays in one lock plan. Run `last-piece-held-twice`, `lowered-hold-outside-stock-lock`, `hold-identity-locks`.
- J8 262's `apply/linked-step.ts` reads "remove, no link" as an opened record unless a step matches: test taking off a field step and a posting step.
- J9 Migration 0261 here is 0268 in 262: one copy only. Conflicts in about 24 files, among them `linked-step-runner.ts`, `module-runtime-interpreter.ts`, `semantic-operation-gateway.ts`.
- `g16-linked-reads-s2.test.ts` finds files by their place in a list; `step-postings.ts` moves the numbers below it, and git shows nothing.
- New here: `lockIssueNumbers` stands before the one call of `open_item_allocate_number` in `#issue`; keep it there when 261 changes Issue. A credit made by a list (RETURN-CREDIT-1) meets `creditedCustomers`: test it then.

## Gates
Node 22.22.2, sandbox PostgreSQL 16 through `fake-docker.sh`, the machine's Chrome.
- PostgreSQL, 0 failed (counts include the file's own test). This packet's: `step-posting-words` 9, `step-posting-books` 8 (B6 clicked), `step-posting-locks` 3, `step-posting` 6, `step-posting-approval` 5, `step-field` 7. Beside it: `step-actions` 10, `step-list` 8, `step-edges` 12, `step-edges-locks` 5, `approved-linked-step` 8, `linked-move-approval` 7, `linked-step-move` 14, `docgen-bill` 21, `credit-invoice-lines` 1, `credit-invoice-after` 1, `open-items` 18, `open-item-issue-apply` 37, `document-tax-issue` 14, `stock-issue-cost-object` 10, `approval-composes` 11, `x30-approval-block` 30.
- On the final code: the first five of this packet's files, 475 unit tests (steps, Customize, block pairs, readers) and the architecture tests. Before the last changes of words, not again: `step-actions`, `step-edges-locks`, `approved-linked-step`, all unit files; and before the change of the approval's decision too: `step-field`, `step-list`, `step-edges`, `linked-*`, `docgen-bill`, `credit-*`, `open-item*`, `document-tax-issue`, `stock-issue-cost-object`, `approval-composes`, `x30-approval-block`.
- Unit, all files: 4,124 tests, 5 not ok in two files. `g16-linked-reads-s2` lists every reader of change documents: `step-postings.ts` is added, with the check that it reads keys and no value; 29/29 now. `compile-perf-combined` ran out of time beside other suites; alone, as CI runs it, 5/5.
- Architecture: 415 passed, 6 failed, the same six STEPS-1 lists as this sandbox (four need a real `docker ps`, two a lease that cannot be written).
- Typecheck, eslint and prettier on touched files, `regen-shared --check`, `expected-red validate` (5,843 entries): clean.
- Controls, all 22 of this packet run red and restored (the last words after that touch the text of one, `step-refusal-has-a-way`: red again). Eleven older: `step-field-own-change-written-over`, `-linked-change-written-over`, `-repeated-press`, `-older-runtime`, `-never-an-amount`; `step-post-figures-moved`, `-without-approval`, `-approval-figures`, `-figures-told`, `-older-runtime`, `-by-machine`. Eleven new: `step-issue-dates-told`, `step-issue-approver-told`, `step-issue-lines-right`, `step-approve-reads-figures`, `step-undo-still-stands`, `step-number-series-first`, `step-undated-issue-warned`, `step-never-a-currency`, `step-refusal-has-a-way`, `step-stock-commits-alone`, `step-same-request-twice`. And two of STEPS-1 that follow renamed lines: `step-actions-same-request-once`, `step-edges-engine-keys-first`.

## Not verified / limits
- **STEPS-TWO-ENTRIES-1** (top of this record). Example: a job with one part at cost 12 and an invoice of CAD 21, stock kept in the books: Finish is refused each time and nothing is posted.
- An approver reads the first 60 lines of an invoice, then "And N more lines".
- No live model call, no GitHub run. Only Finish was clicked in a browser (B6); the approval and the Customize form are posted from the rendered page.
- Refusals not met on a database, only in the unit test: a date after today, a date before the books start, a line without a tax code.
- The customer's name changed between review and press (bound; unit test only). A connection lost between commit and answer, slips with serial numbers, kits.

## Test it yourself
1. Customize: on "Finish" of a job add "Bill lines", then "Issue on the Invoice that Bill lines makes". Leave "also set the document date" ticked, and once untick it: the page warns you.
2. Open a job and press Finish. You read the lines, the total, the customer and both dates. Nothing is posted yet. Confirm: the invoice has its number and the job is done.
3. Bill a job by hand, date the draft last month, add a line and press Finish: the page says in which month it counts, and whether it is overdue already.
4. Change the due date in another window before you confirm: nothing happens, and the page says that the due date changed.
5. Open the finished job: "How to undo it" names your invoice. Void it and look again.
