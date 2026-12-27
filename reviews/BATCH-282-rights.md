Verdict: ACCEPT
3f84f4a42b4362b2b73f88a5abe87bd3b5d24d6c
Read so far: all five points (base 5391a5478): migrations 0380 to 0385 whole, their TypeScript, the button gateway and screen, the baseline and its test. Not read yet, and not going to be: batch-282-linked-together.test.ts and the other new test files beyond their case names (ledger-file rights cases were read); surface-client.ts beyond its diff; nothing was run, read only.

No blocking finding.

Filed (not blocking):
1. A company that turned on numbers, moving a saved line, or Correct time before this batch loses the old link and has no button until its owner presses "Add these buttons" in Customize (customize-screen.ts, `data-acts-without-button`). No data is lost and it can be undone, but the release notes must say it, or three existing acts seem gone.
2. LedgerFiles.detail (ledger-file-read.ts) does not itself ask the journal inquiry right. Nothing calls it in this batch. Batch 283 must ask it at the door it adds.
3. `more` of intercompany_bill_pairs can tell somebody who holds BOTH companies that a link exists which they cannot open. It names nobody and gives no count.
4. The bill at the other company does not check whether its date fields are hidden from the presser's role there. The dates come from the invoice, which that person may read.
5. company-moves.ts answers "not allowed" and "not found" differently for one line; it tells only that a random ID exists.

Notes:
- Point 1 READ, clean: 0382 (92 rows) is the last text of staff_member_closed_part; compared by script with all 32 earlier texts (0277..0372), no row missing; differs from 0372 only by addPopupActionRevision/engineAction. The kinds that can carry `buttons` with engineAction (declareNumbering, declareCostPlan, declareTimeCorrections, declareOwnCompanyBills) are all in STAFF_KINDS_AFTER_OWN_REVIEW, so not openable.
- Point 4 so far: 0380, 0381, 0383, 0385 READ, clean (every SECURITY DEFINER asks its own right, search_path pinned, PUBLIC revoked). 0384 being read.
- Point 4: 0384 READ too, clean. The three functions 0382/0384 state again (staff_member_closed_part, stock_books_reconcile_movements from 0348, stock_difference_read from 0309) were diffed with their true last earlier text: only the named additions.
- Point 2 so far: companies-together.ts, ledger-file-read.ts, own-company-bills.ts, own-company-bill-step.ts READ, clean. No route or assistant tool reaches the combined report or the ledger file in this batch (runtime fields without a consumer).
- company-moves.ts (bar its middle 170 lines: half/refusal), company-move-step.ts, step-engines.ts READ, clean on rights (right asked in both companies at offer, read, yes; digest covers release, button, press, answers, reading).
- Point 3: step-button.ts (web), submitStepButton, line-cost-move.ts, time-correction-action.ts, give-numbers-action.ts, step-catalog.ts (most), session.ts READ, clean: every engine asks the right in the record's own company; a yes needs the digest of the review; assistant offers only Tasks, never an engine button. Left: engine-button-draft.ts, popup.ts apply, same-origin check of the POST, general-blocks baseline and test, gaps of the three deleted pages.
- Point 2 rest: company-moves.ts middle part READ (half, naming, refusal): companies and products are named only once both companies are proved to be this person's. ledger-file.test.ts proves "own result" only, one company only, and the database asked alone.
- Point 3 rest: a `stepButton` POST from another origin or as a fragment is refused before anything runs (surface-runtime.ts, "BUTTON-ACTS-1: a button of this page"). popup.ts apply and engine-button-draft.ts READ, clean. "Company" here: a design belongs to the tenant, so another customer never sees the button; two legal companies of ONE customer share the design, and the right is asked in the record's own company.
- Point 5 READ, clean: the one new `general` row (step-button.ts) draws by kind of part and knows no engine, type or page by name. The three deleted pages (give-numbers.ts, line-cost-move.ts, time-correction.ts) have no address or link left; their acts are buttons a company can rename, order and take off. Their tests were rewritten to the button with the same proofs (rights, stale yes, double press, fault half way, numbers hidden from a role), not dropped.
