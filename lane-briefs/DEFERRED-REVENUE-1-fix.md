FIX LANE DEFERRED-REVENUE-1. Continue branch packet/DEFERRED-REVENUE-1 from its current tip (git fetch origin; git switch packet/DEFERRED-REVENUE-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/L22.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (short round; change only what is listed). (1) CORRECTION: the earlier fix brief's reversal-date ruling is withdrawn. A recognition reversal is always dated the original run day; when that day is closed it is refused with a readable message that names the closed period (the owner reopens the period through the existing period-lock reopen operation). It never moves to another date silently. Remove the 'else today' branch, fix the test that asserts it, add one control, correct the record's ruling text. (2) A credit note must be for the same customer and company as the invoice it names; refuse otherwise, with a control. (3) Make revrec-negative-line a real control and add controls for the credit-note money guards the review lists. Migration number: keep yours; integration renumbers.

===== REVIEW =====
VERDICT: REVISE 15c8d93fd183408e4a1132e1a609d73d108c6747

Re-review of the fix lane. Reviewed: origin/packet/DEFERRED-REVENUE-1 at 15c8d93fd183408e4a1132e1a609d73d108c6747; diff read: ea5385ef2e0b8e2571dfc14710f6a1a42c82e5fc..tip (35 files). Read-only; nothing was run. The three commits after 8e5e5dedc change only the packet record.
You (the fix lane) have not seen this review. Everything below is an instruction to you. File = db/migrations/0184_ledger_recognition.sql unless stated. Continue the branch from its tip; never rebase or force-push; do not weaken any existing test, control or limit.

Reachability, one line: an owner CAN reach this from the product in code today (Customize "Recognize lines over time" and credit-note link; company page doors "Recognize revenue" / "Reverse last recognition"; permission in the role catalog; engine grant; committed gateway+executor test), but the lane never ran the page in a browser nor a full Customize draft -> preview -> independent approval -> activation for the new choices.

## Required change (the only reason for REVISE)

1. MEDIUM, silent — a reversal of a run whose day is in closed books is moved to today. This is the wrong rule.
   What the tip implements, exactly: lines 977-979
   `day := CASE WHEN closed IS NULL OR original.run_date > closed THEN original.run_date ELSE north_star_internal.ledger_business_day(company, clock_timestamp()) END;`
   i.e. "dated as the original while that day is open (correct), ELSE moved to the current business day (wrong)". The same rule is written in the header comment (lines 30-32), the function comment (lines 924-928), ruling 5 of the record, guarantee row 36 of docs/architecture/posting-kernel-guarantees.md ("dated the run day while open"), the Task description in packages/domain/src/bookkeeping/recognition.ts ("on its own day while that day is open"), and is asserted by test/postgres/ledger-recognition.test.ts:937-947 (`assert.equal(reversalDay, await today(owner))`).
   The earlier fix brief told you to do this ("otherwise in the current open period"). That instruction was wrong and is withdrawn. The governing rule (orchestrator correction) is: a reversal is the exact mirror, dated as the run it reverses, and is refused or held when that period is closed. The kernel's existing reversal row (posting-kernel-guarantees.md row 19) says the same about closed books: a reversal posts only on its own fixed date, and "a closed date ... holds only that obligation, with its reason, ... released by a reopen". It never moves to another period.
   Failing scenario: January run on 31 Jan credits income 40.00. January is closed. In June someone presses "Reverse last recognition": the mirror is dated in June (Dr income 40.00 in June), the rows are freed, and the next run books them again in its own month (test line 954-959 shows exactly this: February's run takes periods 1 and 2). Closed January still shows 40.00, June shows -40.00, February shows 80.00. Totals agree, three months are wrong, nothing says so.
   Fix:
   - Always date the mirror `original.run_date`; delete the CASE, the `closed` variable and the business-day branch. Refuse a closed day with a readable named refusal raised before the writer call (for example `recognition.reversalPeriodClosed: <closed-through>; reopen the books to reverse this run`), and keep the writer's own `ledger.closedBooks` behind it. No entry, no runs row, no postings, no reductions are written.
   - Review door (packages/postgres-provider/src/ledger-capability-executor.ts `#recognitionReview`, reverse branch): refuse up front with the same reason when `latestRun.date <= closedThrough`, so a person is told before confirming. `ledger_recognition_review` already returns `closedThrough`.
   - Texts: lines 30-32 and 924-928, the Task description in recognition.ts, guarantee row 36, ruling 5 (rewrite: "a reversal is dated the run's own day; if that day is closed it is refused until the books are reopened. Rejected: today (shifts a closed month's revenue)"), and the "Test it yourself" paragraph.
   - Tests: rewrite ledger-recognition.test.ts:935-960. After Close, the reversal must be refused by name and the ledger and the three recognition tables must be unchanged; after Reopen the reversal is dated 31 Jan and a re-run restores January exactly. Keep "reversing a run and running again restores exactly the original months" as is.
   - Catch-up of closed months (ruling 3, `ledger_recognition_plan` lines 745-748): that test reached it only through the moved reversal. Find out whether any product path still leaves an unrecognized row dated in a closed month (Close refuses while recognition is due). If none does, keep the branch as a safety net, cover it with a storage-level test, and say in the record that no product path reaches it; do not leave ruling 3 claiming a behaviour that is untested.
   - Controls: replace `revrec-reversal-date` (it mutates the deleted CASE). Two things: (a) a control that dates the mirror the business day instead of `original.run_date`; it must red "restores exactly the original months" and the new closed-day test (the reversal is then admitted, in another month); (b) add a kill to `revrec-closed-period` (the writer's check removed) expecting "a reversal posted into closed books", which shows the reversal has no path around the writer. A control that removes only your named refusal proves nothing (the writer still refuses), so do not add that one. Commit before running controls.

## Earlier review items, checked in the code at the tip (not the record)

- D1 unreachable run: fixed. Operations and one permission in packages/domain/src/bookkeeping/definition.ts and recognition.ts; `ledger_recognition_review` called by the executor; doors in apps/web/src/surface-composition.ts; `LEDGER_RECOGNITION_RUN_GRANT` engine grant; test runs through gateway and executor, commits, no trigger disabled.
- D2 line role: fixed. Lines 136-139 (`recognition.lineRoleNotIncome`: in the rule's own allowedRoleIds, class income, no control subledger, not tax), second check lines 586-587, account's own kind role re-checked lines 598-599.
- D3 double-booked month: fixed for an open day; wrong for a closed day (item 1 above).
- D4 AI pin: fixed. Lines 1019-1031 are 0157's body with the two capabilities added and nothing else changed; 0157's receipt check compares any pinned grant.
- D5 Close: fixed. Lines 797-806 (`ledger.closeRecognitionDue`), void guard lines 475-487.
- D6 fail closed: fixed. Lines 436-444.
- D7 negative line: fixed. Line 133.
- Credit notes: built (lines 500-527, 651-696). I traced invoice 1,200.00 over 12 months, credit 120.00, partial recognition, credit void, invoice void, and reversal of each run: deferred revenue ends at zero and income totals are exact in every order I tried. A credit issued through a path the wrapper bypasses is refused at commit (`recognition.creditUnrecorded`, lines 445-452), not lost.
- No ADR-0093 amendment: correct. The schedule is §4 by days (lines 50-59); the equal-month spread is withdrawn and left as an owner question.
- GRANT/REVOKE/SECURITY DEFINER/search_path of everything new: every function sets `search_path = pg_catalog, pg_temp`; new definers are the wrapper, review, two applies and six trigger functions; only the wrapper, review and two applies are granted to `north_star_runtime`; five tables are RLS forced, revoked from PUBLIC and runtime, append-only. Nothing wrong found.
- Existing tests: counts and lists only (CLASSIFIED 1233 -> 1242, tour 54/176 -> 56/178, anchored 6 -> 7, tenant tables 284 -> 286, fixture gains a credit link); TRAIN-10 `delegated-ledger-grant-identity` re-pointed to 0184 because 0184 now holds the live function. None weakened.

## Generic or one-off

Generic. Deferral and the credit-note link are choices on the existing `declareOpenItemPosting` Customize patch for any owner-built lined receivable type (targets `recognizable` / `creditLinks`), offered to the AI drafter through the same schema and prompt lines (ai-draft.ts, ai-draft-kinds.ts) with no new AI exception; the run acts on the company, not on a named record type. `reviewsRecognition` (packages/canonical-model/src/recognition.ts:180-192) keys only on the two ledger capability ids, so the compiler and gateway changes admit nothing else.

## Low items (fix while you are there; none blocks)

- "Revenue role" is implemented as role class `income`, which also admits `other_income` and `discounts_given` (a debit-normal contra account) when the rule allows them. Either refuse a debit-normal role in lines 136-139 and 586-587, or state in ruling 7 that every income-class role the rule allows is accepted. Recommended: refuse debit-normal.
- A credit dated in an open month that has no recognition share due is booked in whatever month the next run is dated (`earlierOpen`, lines 745-748, looks only at `recognize` rows). Close of that month does refuse. Make `earlierOpen` also consider `reduce`, `restore` and `undo` rows by credit date / void date, or say so in the record.
- Credit issue and invoice void can race: the credit checks "invoice not voided" (lines 515-516) and the void checks "no standing credit" at commit (lines 477-482), neither locks the other. Both can commit. Totals still come out right through restore; make the void take the same schedule-row lock (lines 508-510) or record the limit.
- `ledger_recognition_due` reads every schedule row of the company ever written, with per-row subqueries, on each review, run and Close. Record it as a known scale limit.
- A credit note is not required to belong to the same customer as the invoice it names (lines 500-527 check company, currency, void and amount only). A credit for customer B that names customer A's deferred invoice reduces A's deferred revenue. Refuse unless both items carry the same counterparty, or record why the link alone is enough.
- test/postgres/ledger-recognition.test.ts builds 40 schedule cases with `Math.random()`; a red run cannot be repeated. Use fixed cases or a printed seed.
- The record says the schema snapshot was both "NOT regenerated in lane" (Decisions) and "regenerated" (Gates). Say which.
- The record-claim head is 8e5e5dedc, not the tip; the difference is record-only. State that in the record.

## Announces-itself issues (one line each)

- A credit note type that names a link refuses any credit against an invoice with no dated line (`recognition.creditInvoiceNotDeferred`, line 513), even though that invoice needs no deferral treatment.
- Every single-step, no-input Task whose operation is engine-reviewed now gets a review door on composed pages (surface-composition.ts ~661-700), not only recognition; check no existing issue Task gained a second button.
- The review proposes one currency at a time (lowest code with moves due); a second currency appears only after the first is run.
- One unmapped or retired income account blocks the run of that currency and also blocks Close (the guard calls the same read).
- The demo role `local-demo-full-release` receives the new permission like every other binding (composed-application-runtime.ts `localDemoRoleBindings`); "owner only" holds for published roles, not this fixture.
- 0184 replaces `ledger_grant_immutable` (0157) and renames/moves three open-item functions; any other packet that touches the same functions must be integrated in a fixed order. Migration number 0184 is also claimed elsewhere; reader rung 127; five tenant tables.

## Controls (14 + TRAIN-10)

- Genuine: revrec-recognized-twice, revrec-total-differs (now removes the comparison itself), revrec-after-void, revrec-closed-period (shared writer 0155, stated), revrec-income-role, revrec-ai-pin (the green test demands the exact `ledger.approvalDelegation` message; but its kill text "a delegated recognition run accepted another issuance" is also what revrec-reachable produces for the same test, so declare node's missing-rejection text for the pin control so the two reds can be told apart), revrec-close-waits, revrec-binding-fail-closed, revrec-credit-stands, revrec-company-boundary, revrec-reachable, TRAIN-10 re-point.
- revrec-reversal-date: must be replaced (item 1).
- revrec-negative-line: a name-only control. With the check removed the line is still refused (`ledger.amountNotPositive`); it shows no harm. Keep it but say so in its claim, or drop it.
- revrec-permission: swaps the permission on the run only. Add the same for the reversal (line 950) and for the review (line 821).
- revrec-company-boundary: removes the company from the undo/recognize read only (line 706). The restore read (line 640) and the credit read (lines 652, 662) are not covered; add one mutation for the credit read.
- Several kills expect only "strictly equal" / "strictly deep-equal". Give those assertions messages that name the harm, as the others do.
- Missing for the new credit-note money rules: `recognition.creditExceedsInvoice` (line 521), `recognition.overReduced` (line 385), `recognition.amountChanged` (line 366), `recognition.entryMismatch` (line 417), `recognition.creditUnrecorded` (line 452), `recognition.reverseLaterRunFirst` (line 976), `recognition.previewChanged` (line 891). Add at least creditExceedsInvoice, entryMismatch and previewChanged.

## Rulings for the owner

- Ruling 5 (reversal date) is wrong for a closed day; replace as in item 1.
- Ruling 3 (closed-month catch-up) loses its only path once item 1 is fixed; re-state or withdraw.
- Ruling 7: say whether "income role" includes contra and other income (low item above).
- Rulings 1, 2, 4, 6, 8, 9 look right.

## On the review framing

The "silent harm" question fits. It did not steer me away from anything; the one required change is a silent period shift that the earlier brief itself asked for, so the record and the tests agree with the code and only the kernel rule shows it is wrong.
