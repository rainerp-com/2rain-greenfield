VERDICT: FIX

M = db/migrations/0141_ledger_books_close.sql, T = test/postgres/ledger-close.test.ts,
R = docs/execution/packets/CLOSE-1.md. Head origin/packet/CLOSE-1 b1e43136d, base origin/packet/TRAIN-3 5ea65f0fd.

BLOCKS MERGE

1. Close does not refuse while a scheduled reversal is due on or before the close date, and no packet owns the check.
   M never reads platform.ledger_scheduled_reversals. R:36 hands "reversal" to CLOSE-2 (drawn as not Critical);
   REVERSE-1.md:46 says "CLOSE-1 owes no due reversal on or before the close date" (its review item 6). Design
   section 6 lists it among the checks Close makes at confirm.
   Failing example: accrual journal dated Jan 31, Reverse on Feb 1. The worker is in backoff or held for another
   cause on Feb 1. On Mar 1 a person closes through Feb 28: admitted. The worker then gets ledger.closedBooks and
   holds the reversal (REVERSE-1 0141:527-530) until someone reopens February. The January accrual is never
   reversed, February is wrong by the full amount, and nothing on the close said so.
   Fix: in ledger_close_findings (M:116), after the lock, count the company's rows with state <> 'posted' AND
   reverse_on <= day; Close refuses by name (ledger.closeReversalDue: N), not acknowledgeable. Race-free as placed:
   the obligation row is written while the writer holds the company row FOR SHARE (REVERSE-1 0141:459-464) and a new
   one always has reverse_on > journal date > closed_through (:353). One test and one expected-red control.
   Can it be added before REVERSE-1 lands? Yes, but only as a by-name read that tolerates a missing table
   (to_regclass + EXECUTE), tested against a stand-in table as T already does for coverage. Unlike coverage, "absent"
   must mean "none", so it fails open if the table or its columns are renamed at merge. So either (a) add the guarded
   read now and bind the integrator to run a close-with-due-reversal test on the merged tree, or (b) write in both
   records that the second lander of CLOSE-1/REVERSE-1 adds the static check as a Critical item. Recommended: (a).

2. Close and Reopen have no crossed-company or crossed-tenant test.
   Every test principal is tenant-wide (T:146 inserts legal_entity_id NULL). ledger_may's own company clause has an
   inherited control (test/evidence/ACCOUNTING-1-s1a-ii.expected-red.json:167), but the new access function
   (M:96-107) and the two definers that feed it are never driven with a company-scoped member or a second tenant.
   Failing example: change M:104 to pass a company other than the target to ledger_may (or drop `company` from the
   event/setter keys); by reading, no subtest in T would fail, and a bookkeeper for company A closes company B.
   Fix: one subtest with a closer and a reopener whose membership is company A (ledger.unavailable on B, admitted
   on A) and a grant attested in a second tenant (refused); one control on M:104.

3. Close's own permission has no expected-red control; only Reopen's does.
   Failing example: change 'permission.books_close' to 'permission.books_reopen' at M:194; no manifest entry declares
   the red, so the check can rot unnoticed. The test exists (T:892 block, "a principal granted reopen closed the
   books"). Fix: one manifest entry for that mutation.

4. No test closes books that hold real journal lines, so the balance check's passing path is unproven.
   Every admitted close in T is on a company with no entries (the gateway case's manual entries roll back,
   T:1008-1025; the mismatch case hand-inserts one balance row, T:728).
   Failing example: if the FULL JOIN at M:142-153 mismatched on an account with credits only in a month, every real
   close would refuse ledger.closeProjectionMismatch and T would stay green.
   Fix: commit entries through the writer in two months (one account debit-only, one credit-only, one both), close
   through the second month: admitted; then the existing broken balance: refused.

LANDING CONDITIONS (bind the integrator)

5. Close has never run against the real ledger_posting_coverage.
   T replaces it with a fixture (T:233-243) whose seek keys have four parts (T:247); the real ones have two
   (ACCT-DOC-COVERAGE 0141:126). By reading, signature, epoch format and answer shape fit.
   Failing example: a rename of `rows[].seek` or `missing[].count` in the real function makes M:129-133 see "unknown"
   forever (close never works) or, for seek, a digest that binds only the count.
   Fix: on the merged tree, one test closing on the real function with no missing documents and one with a missing
   document acknowledged by digest.

6. The route table for "nothing posts into a closed date" (design section 9(3), design-read amendment 24) is absent.
   T drives only kind `manual` at the closed date (T:1008); R:47 leans on older controls.
   Failing example: a route added later (REVERSE-1's worker, an instant-dated payment) that reaches the journal
   outside the writer's check would not be caught by any close test.
   Fix: on the merged Books chain, after a real Close, drive manual, opening, open-item issue and void, instant-dated
   payment, stock gates and the reversal worker at the closed date: each refused.

7. AR/AP control = subledger and "no held items" were moved out of CLOSE-1 by a lane decision.
   The design's packet table gives CLOSE-1 "all checks of section 6 except registered checks"; R:36 moves them to
   CLOSE-2 under Decisions with "Stops: none". CLOSE-2 is drawn as not Critical and without a migration.
   Failing example: receivables control account 10,000.00, customer balances 9,400.00; Close is admitted.
   Fix: orchestrator ruling; if deferred, CLOSE-2 becomes Critical because it replaces the Close definer.

SHOULD FIX

8. Consider: the "no move without a record" rule sits in the setter, not on the column.
   Failing example: any owner-run statement or future definer doing UPDATE platform.ledger_companies SET
   closed_through moves the date with no event row, as fixtures do today (test/postgres/ledger-journal-core.test.ts:726,
   776, 1034, 1274; hosted-card-collection.test.ts:1641, 1661, 1667, 1692; open-item-posting.test.ts:381, 400).
   Fix: a BEFORE UPDATE OF closed_through row trigger carrying the M:85-88 test. Cost: those fixtures (some reset the
   date to NULL, which neither the setter nor the event table can express) need an owner fixture path. Runtime roles
   cannot reach the column today, so this is hardening, not a live hole.

9. Three controls turn red on the refusal's name only; a second guard still refuses the move.
   `close-coverage-unknown`: exception_count NOT NULL (M:48) still refuses (the manifest says so).
   `close-forward-only`: the mutated close asks an unanswered window, and the direction CHECK (M:58-59) refuses.
   `reopen-reason`: the CHECK at M:60 still refuses a reopen with no reason.
   Failing example: remove both the named check and its second guard; only then does the harm occur, and no control
   covers the second guards. Low. Fix: accurate claim text.

10. Untested refusals: ledger.closeCheckTooLarge (M:141, 219); a "narrow" coverage answer; reopen to a date after the
    stored one (T:829 tests only the equal date); a reason over 500 characters.
    Failing example: change `day >= prior` to `day = prior` at M:278; T stays green by reading (the table CHECK still
    refuses, unnamed). Fix: four short cases.

11. The acknowledged exception set is not kept.
    The event row stores count and digest (M:233). Failing example: three missing invoices are acknowledged, later
    posted; the audit can no longer say which three were waved through. Fix: store the (at most 50) keys on the row.

12. Nothing in the product reads the review, the audit rows or the reopen reason.
    platform.ledger_close_review has no TypeScript caller; boundary_lock_events has no read. The digest a person
    must type reaches them at best inside a raw SQL error; whether the app shows that text was not verified, and T's
    gateway case passes acknowledged ''.
    Failing example: a company with one missing document; the person cannot see what to type, so cannot close.
    Fix: a gateway test of refuse-then-acknowledge; file the mount (and amendment 3's assistant read) on CLOSE-2 by name.

13. Granting Close also grants journal read (packages/postgres-provider/src/ledger-capability-executor.ts:158-172).
    Failing example: a role given only "Close books through" can now read the company's whole journal. Needed for
    the count; R's claims do not say it. Fix: record it.

14. Two refusals have no stated way forward: over 50 missing documents (M:216), and over 50,000 journal lines in the
    months spanned (M:134-141).
    Failing example: one month with 50,001 lines can never close at any step size, because the scan always covers
    whole months. Fix: say what the person does (Task text, packages/domain/src/bookkeeping/close.ts:124), and bound
    the line scan per month or make it a keyed check.

Notes
- Secret-shaped literals: none added. Three 64-hex content-digest pins re-recorded (not secrets):
  test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json:3, v2-rental-chain.base-79fdcdac3.json:3,
  test/unit/inventory-definition.test.ts:317. T:596 builds a 64-character placeholder by repetition.
- Checked by reading and found true: claims 1-7 in SQL; READ COMMITTED enforced (0071:234) so checks after FOR
  UPDATE (M:201-202) see later commits; separate capability grant and ledger permission per move; the writer's
  closed-date refusal untouched (0103:73, :214); no float arithmetic; scope within the packet.
- Not done: nothing was run (no pnpm, no PostgreSQL). The record's gate results and "10 controls killed" are
  unverified. The record-claim head is 56bc0952b; the branch head is b1e43136d (a docs-only commit later).

For the owner
Closing a month cannot be undone without a named person and a reason on file, but today it will let you close a month while an automatic reversing entry for that month is still waiting; that entry then never posts and the next month's numbers are wrong until someone reopens.
Before this merges it needs that one refusal added and proof that a bookkeeper for one company cannot close another's books; closing also stays switched off until the "documents missing from the books" count lands.

## Orchestrator ruling (2026-12-11)
FIX.
(1) CLOSE-1 owns the due-reversal check. After taking the lock, Close refuses by name while any scheduled reversal is due on or before the close date. Until REVERSE-1 lands, this is a guarded by-name read: the check is a no-op only when REVERSE-1's obligation table does not exist. Whichever of CLOSE-1 and REVERSE-1 lands second adds a merged-tree PostgreSQL test and a control.
(2) Add crossed-company and crossed-tenant tests for Close and Reopen, using a company-scoped principal.
(3) Add an expected-red control for Close's own permission check.
(4) Add a test that closes books holding real journal lines, so the balance check's passing path is proven.
(6) Add a route-table test that drives every posting kind on this base into a closed date and expects refusal.
(8) Put "no move without a record" on the column itself (a trigger), not only in the setter.
(9) Make the three controls red on the commit, not on the refusal name.
(10) Add tests for closeCheckTooLarge, narrow coverage, reopen to a later date, and a reason over 500 characters.
(11) Keep the acknowledged exception set on the audit row.
(13) and (14) State both in the record. (14): the refusal names the limit and points to CLOSE-2 for paging. No limit is raised.
Accepted and recorded: (7) the subledger and held-items checks move to CLOSE-2; (12) reading the close review and audit rows is CLOSE-2's.
Landing (5): the integrator runs Close against the real ledger_posting_coverage in the merged tree.
Reviewer: Fable 5.2 (Critical: money).
