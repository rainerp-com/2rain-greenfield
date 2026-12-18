FIX LANE BANK-RECONCILIATION-1. Continue branch packet/BANK-RECONCILIATION-1 from its current tip (git fetch origin; git switch packet/BANK-RECONCILIATION-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L18.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS. (1) M1 is the priority: a bank fee or interest line posts at most once ever. Unmatching or discarding a statement whose line already posted must either reverse that entry (kernel reversal: dated as the original, refused if the period is closed) or keep the line bound to its entry so a re-import matches it instead of posting again; choose the one that never leaves an orphan entry, and add a control on bank_apply_line_post. (2) Outstanding items: a month CAN be completed with uncleared cheques and deposits in transit, provided each is listed as an outstanding item and the statement balance plus outstanding items equals the book balance; they carry to the next reconciliation. Build that now (it replaces the 'blocks completion' behaviour). (3) The CSV input must be a multi-line input so a statement can be started from the browser. (4) Either wire receiptReadable so the AI drafter's customerReceipt entry works, or remove the entry and the record's claim. (5) A reconciliation is chosen by account AND currency. Do not attempt broader product wiring (review screen, Customize block); one later lane does that for all accounting engines.

===== REVIEW =====
VERDICT: REVISE 176bce8c73ff81763afe6586d7bbe86350af882d

Re-review of the fix lane. Reviewed: origin/packet/BANK-RECONCILIATION-1 at 176bce8c73ff81763afe6586d7bbe86350af882d, diff 271f7776a928931ebb4d45c81a0239b6a6ba6c7c..tip (12 commits, 34 files). Earlier review: BANK-RECONCILIATION-1.md (REVISE on 271f7776a). Read-only; nothing was run. Code read at the tip, not the record.
You (the next fix lane) have not seen any review. Everything below is an instruction to you. File = db/migrations/0184_bank_reconciliation.sql unless stated; function names are given because line numbers move. Continue the branch; do not rebase; do not weaken any test, control or limit.

Summary: the seven defects of the first review are really fixed in the code. One new medium silent defect came in with the new fee/interest post (M1), and two things the record says work do not work in the running app (R1, R2). Fix M1, R1, R2; the low items can ride the same lane.

## Owner reach (one line)

Partly: the owner can reach deposits (and void, match, complete, reopen, discard) as typed-text Tasks on the company page, but a statement with lines cannot be started from the browser (R1), no screen shows waiting receipts, statement lines, proposals or the difference, and the AI drafter entry is not connected (R2) — so reconciliation is still an engine waiting for wiring.

## Earlier review items, checked in the code at the tip

- D1 receipt void while deposited: FIXED. Trigger `bank_receipt_void_guard` (BEFORE INSERT on platform.ledger_entries, WHEN reason_code = 'openItem.void') refuses `bank.receiptDeposited`; deposit and guard share `bank_receipt_lock`, both taken after the writer's counter lock; the deposit re-checks voids under it. The real open-item void (0083) writes the same (source_type_id, record_id), so the guard sees it. Note: both test suites issue and void receipts by calling `ledger_write_entry` directly with the reason code; neither drives the real open-item issue or void. Add one test that does.
- D2 dead end: FIXED. `bank.statementDoesNotAddUp: <gap>` at import; `bank_apply_discard` (reconcile permission, reason required, event row `discard`, matches released, `discarded` is terminal, one-open slot freed).
- D3 difference never read the books: FIXED as ruled (difference = closing - book balance at period end). See "Rulings".
- D4 void racing a match: FIXED (match takes the deposit row FOR SHARE; voided deposit entries refused).
- D5 dates: FIXED (`bank.depositBeforeReceipt`, `bank.voidBeforeDeposit`).
- D6 voider: FIXED (`void_principal_id`, `voided_at`).
- D7 AI pin: FIXED. `ledger_grant_immutable` = 0157's body plus the eight bank capabilities, nothing else changed; no other capability list exists. TRAIN-10's control retargeted to this file with the same text: correct, not a weakening.
- Manual "reverse" of bank entries: checked; reversal obligations are only written by the journal-draft post (0154), so a `bank.deposit` / `bank.fee` entry cannot be reversed behind the deposit's back.
- Executor entries, released operations, three permissions held only by the owner role (`localDemoRoleBindings`), committed gateway test with no trigger disabled: present.
- NOT FIXED: the brief's GENERIC / AI-drafter requirement (R2), and "a page" for the statement step (R1).

## Silent defect (must fix)

M1. MEDIUM — a bank fee or interest can be posted twice from the same statement line. `bank_apply_line_post` refuses only when the line has a live match (`bank.statementLineMatched`). The match can be released while the journal entry stays: by an unmatch of that line (`bank_apply_match`), or by `bank_apply_discard` followed by a new import — the flow ruling 7 tells the owner to use for a mistyped statement.
   Scenario: line 3 is a 25.00 fee; the owner posts it (Dr fees 25 / Cr bank 25). The closing balance was mistyped, so the owner discards and imports the file again. Line 3 is unmatched again; the owner posts it again; a second Dr fees 25 / Cr bank 25 is written. Fees and the bank balance are each 25.00 wrong from that moment. Nothing refuses or warns, no screen shows the first entry, and the later `bank.differenceNotZero` is not a clear signal because under ruling 4 the difference is also non-zero for every ordinary uncleared item.
   Fix: in `bank_apply_line_post`, before writing, refuse `bank.postedEntryWaiting: <entry number>` when an entry with reason `bank.fee` or `bank.interest` exists on this bank account and currency with the same signed amount and the same date and no live match; the person matches that entry instead. Say in the discard result and Task text that entries posted from the statement stay in the books. Add a test (post, discard, re-import, second post refused, match of the first entry admitted) and an expected-red control that removes the refusal.

## Record claims that are not true in the running app (must fix)

R1. "Start bank reconciliation" cannot take a CSV with lines in the browser. packages/domain/src/bookkeeping/bank.ts declares the `csv` input as `type: 'text'` with no presentation; apps/web/src/surface-composition.ts (the Task input renderer, the final `else` branch near line 4160) renders that as a single-line `<input>`, which drops line breaks, so the pasted file reaches `parseBankStatementCsvText` as one row and is refused at the header. Only the gateway test, which passes a string with `\n`, works. Fix: give the input `presentation: { kind: 'multiline' }` (or a file input) and add a web-level test that submits a two-line CSV through the Task form. Confirm by reading the rendered control; this was found by reading, not by running the app.
R2. The AI drafter entry is dead. `customerReceipt` (packages/customization/src/ai-draft.ts, ai-draft-kinds.ts) is offered only when the provider passes `DraftingOptions.receiptReadable`; packages/postgres-provider/src/customization-service.ts passes only `refundReadable` (near line 1885). Only test/unit/bank-receipt-selection.test.ts supplies it. Pass `receiptReadable` from the provider (the same trusted readable list the receipt form uses) and add a provider-level test. (`supplierReadable` is unwired in the same place; that predates this packet — report it, do not fix it here.) Correct the record sentence "the AI drafter now offers the same receipt".

## Low silent defects (same lane)

L2. A step named by bank account can act on the wrong reconciliation. `bank_resolve` picks `ORDER BY period_end DESC LIMIT 1` without the currency, while `bank_reconciliations_one_open` allows one open reconciliation per account AND currency. Scenario: CAD and USD statements open on one account; "Discard" by account code takes whichever ends later. Refuse `bank.reconciliationAmbiguous` when more than one row qualifies.
L3. The page never sends the revision the person saw: `bank_resolve` fills `reconciliationRevision` with the current value, so `bank.reconciliationChanged` cannot fire from the page. Complete re-checks everything; discard and reopen do not. Carry the revision once a review read exists.
L4. The comment on `bank_apply_complete` ("read FOR SHARE so no journal line lands on it meanwhile") is false: the writer also takes accounts FOR SHARE (0155, lock 5), which does not conflict. Correct the comment and the record; a posting dated in the period can land during or after completion and nothing re-checks (filed BANK-CLOSE-CHECK).
L5. `bank_apply_statement`: a line whose date is not a civil date passes the `NOT BETWEEN` check (NULL) and fails with a raw NOT NULL error. Add `IS NULL OR`.
L6. `bank_reconcile` alone lets a person post entries of any amount between the bank and a fees / other-expense / other-income account (the same person types the statement lines). Say so in the permission label.

## Announce-themselves issues (one line each)

- No read model or screen for `bank_reconciliation_review` / `bank_deposit_candidates` (filed BANK-REVIEW-READ): statement line numbers, proposals, figures and waiting receipts are invisible in the product.
- GENERIC: any owner-built document that posts to undeposited funds can be deposited (the Customize receipt form does: packages/customization/src/linked-document-draft.ts), but the bank steps themselves are fixed company-page Tasks, not Customize blocks, and no Customize path grants the three permissions to a staff role (filed BANK-ROLE-CUSTOMIZE).
- Record-claim head is ca2502e0d; the tip is 176bce8c7 (record-only commit).
- The record says `bank-completed-locked` "now also kills the discard test"; the JSON declares one kill. Make them agree.
- Claim text of control `bank-complete-difference` still describes the old arithmetic.
- `CREATE OR REPLACE ledger_grant_immutable` in 0184: any other packet replacing it must be merged by hand at integration (last writer drops the other's list). Number 0184 is still shared with DEFERRED-REVENUE-1; CLASSIFIED is now 1244; no reader rung claimed; regenerate db/schema.snapshot.json on CI.
- Not run by the lane: module-runtime and stock-serializer, which depend on the changed test/helpers/assert-composed-inventory.ts.

## GRANT / REVOKE / SECURITY DEFINER / search_path (checked line by line)

- Every function sets `search_path = pg_catalog, pg_temp`. SECURITY DEFINER: the eight `platform.bank_apply_*`, the two reads, and the trigger function `bank_receipt_void_guard` (it must read the bank tables under FORCE row level security). Helpers are invoker.
- All 25 routines revoked from PUBLIC; EXECUTE granted to `north_star_runtime` on the eight applies and two reads only. Tables: REVOKE ALL from PUBLIC and north_star_runtime, ENABLE + FORCE row level security.
- `ledger_grant_immutable` replaced in place (privileges kept); `ledger_write_entry` called, not edited.

## Controls

All 15 are genuine: each removes the protection it names and its kill test asserts the harm with the declared message (read: bank-receipt-void-guard, bank-statement-adds-up, bank-difference-books, bank-match-voided-deposit, bank-deposit-before-receipt, bank-void-principal, bank-ai-pin with its product test body, bank-deposit-permission, bank-void-while-matched). No existing test, control or limit was weakened; removed assertions were replaced by stricter named refusals; test/unit/bank-statement-csv.test.ts only gained a test.
Missing: `bank_apply_line_post` is the only new function that posts money and has no expected-red control at all (add M1's, the already-matched refusal, and the fee/interest account-role refusal). `bank_apply_discard` has none (state must be open; reason required). `bank.voidBeforeDeposit` has a test but no control.

## Rulings for the owner that look wrong

- Ruling 4 (orchestrator: zero difference = closing balance equals the ledger balance at the statement date). With every line matched, difference = -(outstanding), so a month with any uncleared cheque or deposit in transit cannot be completed. The record says this honestly and files BANK-OUTSTANDING. The usual rule is closing + deposits in transit - uncleared payments = book balance. Do not change it in this lane; recommend to the owner that BANK-OUTSTANDING be built before a first customer.
- Ruling 10: reconcile includes posting fees and interest of any amount; fine while owner only, label it before staff get it (L6).

## On the review framing

The "silent harm" question finds one thing here (M1). It under-weights what the owner would hit first: the statement step does not work from the browser and the AI drafter entry is not connected, although the record says both are done. Both are reported as must-fix although neither is silent.
