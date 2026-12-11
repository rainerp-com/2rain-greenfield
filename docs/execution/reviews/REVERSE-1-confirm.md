VERDICT: FIX
Confirming read of origin/packet/REVERSE-1 @ 987bab35d (fix round = git diff 9123feda7..987bab35d). Read-only; nothing run.
M = db/migrations/0141_ledger_scheduled_reversals.sql, T = test/postgres/ledger-document-post.test.ts, C = test/postgres/ledger-cost-objects.test.ts, R = docs/execution/packets/REVERSE-1.md.
MUST FIX (one item, introduced by the fix round)
1. A one-off fault now parks a reversal for good, and can do it before the reversal is even due. M:519-522, M:514, M:500.
   The new handler catches every error except classes 40/53/55P03/57014 and stores the row as held. Only holds whose reason starts
   `ledger.closedBooks` are ever picked again (M:500); nothing releases any other hold (only a database-owner UPDATE can). Before
   the fix such an error rolled back and was retried on the next poll. The due-date test also moved inside the handler (M:514) and
   every outstanding obligation is visited on every poll, so a fault in the business-day lookup holds obligations months away.
   Example: on 5 March a deploy or storage hiccup makes one poll fail with an XX000/58xxx/42xxx error (or the calendar lookup raises
   calendar.undeclared, 0073:170) while the tenant has 30 accruals reversing on 1 April. Each is held `ledger.reversalFailed: ...`.
   On 1 April nothing posts; the expense stays counted twice. The only signals are one stderr line per row on 5 March and a read
   function that nothing in packages/ or apps/ calls (item 4).
   Fix: a not-yet-due obligation is skipped, never held; a `ledger.reversalFailed` hold gets a way back (retried on a later poll
   after the due rows and reported once, or a release operation); one test that an obligation held by a fault posts once the fault
   is gone, with its control.
NOT BLOCKING
2. Every poll row-locks every outstanding future obligation: M:497-508 locks FOR UPDATE before the date test at M:514 and opens a
   subtransaction per row. Before the fix the query filtered the date and an idle poll wrote nothing. Item 1's fix removes this.
3. Integration list (R:38-40 now states the merge rule). Bodies REVERSE-1 replaces: ledger_write_entry (M:89), ledger_manual_plan
   (M:277 drop, :279 create, new OUT reverse_on), ledger_manual_review (M:276 drop, :388 create), ledger_apply_document_post (M:398).
   The fix round changed only ledger_apply_document_post among them. New: ledger_post_next_reversal (M:488),
   ledger_read_reversal_obligations (M:540), ledger_scheduled_reversal_guard (M:77). packet/ME-3a (0141_ledger_dimensions.sql)
   replaces ledger_write_entry (:78), ledger_manual_plan (:294, CREATE OR REPLACE with the old OUT list, which fails after
   REVERSE-1's drop/create), ledger_document_binding (:267, called by REVERSE-1's plan and apply at M:289, M:421) and
   ledger_read_cost_object_pl (:421). REVERSE-1's bodies call the 4-argument ledger_cost_target_sql at M:211 and M:371; ME-3a's call
   the 5-argument ledger_dimension_target_sql (:204, :402). REVERSE-1's text landing second without a hand merge silently removes
   ME-3a's dimension logic from both functions.
4. "Shown on a read" is a SQL function only (M:540, journal_read-gated, correct). No screen, operation or close check calls it
   yet (R:68 files that to CLOSE-2). Until then a hold is seen only on stderr.
5. Finding 3 is fixed where a review card exists (cost-object-bound journals). The plain Books draft still posts with no card.
CHECKED, FIXED AS RULED
- Finding 1: M:514; T:1098 runs the worker against the 2099 obligation. Finding 2: C:459 compares the reversal's stored sets, M:253.
- Finding 3: packages/postgres-provider/src/ledger-capability-executor.ts:153-161, :219; C:219 checks the real review output.
- Findings 4, 9: hold with reason, next one posts, one line per hold (ledger-scheduled-reversals.ts:63), read; T:1170.
- Finding 10: apply's closed check removed (M:450-455). Sound: the plan refuses reverse_on <= date (M:347) in the same transaction
  and the writer refuses date <= closed_through while holding the company row.
- Findings 11-13: guard trigger tested (T:1267) with two controls; design-note branch and refusal names recorded; CI marked pending.
- No twice: ledger_entries_reversal_key untouched, one obligation per call, the one-entry flag is undone with the subtransaction.
  No closed-period, cross-company or grant widening; the only new grant is the read to north_star_runtime.
- Controls: 15 entries; all 47 controls targeting 0141 across test/evidence match its text exactly once. By reading, each of the 8
  new mutations fails its declared assertion for the stated reason; collateral kills of reverse-obligation-written (5) and
  x21-mirror are declared. CLASSIFIED 700 -> 706 = the 6 new migration-targeted entries; 17 -> 19 and 5 -> 7 subtests match.
COULD NOT VERIFY
- Nothing was executed: the PostgreSQL suites, the 15 controls ("RUN, MUTATION_RED") and the 1437/21 unit count are the lane's
  statements; undeclared collateral kills in the 13 inherited controls on the two changed test files were checked by reading only.
- Whether a provisioned tenant can lack a calendar (the calendar.undeclared path); the scheduler's poll interval.
- Home-amount copying: no home amounts exist on this branch (no FX); FX-1 owes that with its own red. No CI run for this head.

## Orchestrator ruling (2026-12-11)
FIX round 2.
(1) Must fix. A transient fault never parks a reversal: it is retried with backoff. Only a closed period, or a stated permanent refusal, makes a hold, and nothing is held before its due date. Every hold has a release path: a closed-period hold releases when the period reopens or the date moves; a permanent hold releases when a person fixes the cause and retries through the existing operation. Test and control for each.
(2) Lock only the obligations that are due, with SKIP LOCKED and no subtransaction per future row.
(5) The plain Books draft path refuses a reverseOn without a review card, or shows the card; it must never post silently.
(3) and (4) are recorded for integration and for CLOSE-2. The hand-merge list in (3) binds the train integrator.
Reviewer: Fable 5.2 (Critical; Mythos unavailable until Dec 15).
