VERDICT: MERGE
Third confirming read of origin/packet/REVERSE-1 @ 706713aad (fix round 3 = git diff 702521f31..706713aad, 4 commits, no main merges inside).
Read-only (git show/diff/archive into a private scratch dir); nothing run. M = db/migrations/0150_ledger_scheduled_reversals.sql, T = test/postgres/ledger-document-post.test.ts, C = test/postgres/ledger-cost-objects.test.ts,
S = apps/web/src/surface-runtime.ts, O = packages/domain/src/app/order-entry.ts, R = docs/execution/packets/REVERSE-1.md.
No production defect and no blocking test gap. FOR THE ORCHESTRATOR (item 1: a decision, not a defect; not blocking)
1. No screen can now enter a Reverse on date, carded or not. O:985-990 removes the field from the one Books journal editor (form and detail);
   the job-costed (carded) journal is the same record type and editor (C:130-140 sets the date through the API). Ruling 8 said hide it "until a
   review card exists"; the fix hides it always. I found no Customize route that puts a first-party field back (targets.ts:869-876 lists only
   tenant-made fields). So scheduled reversals are reachable only by API / assistant / import, and R "Test it yourself" step 2 (R:70-71) cannot
   be done on a screen as written. Nothing wrong posts; the feature ships dark. Two side effects: the refusal sentence says "Clear Reverse on"
   (apps/web/src/ledger-refusals.ts:10) on a page that has no such field, and the draft detail page no longer shows a date an API/import set
   (the review card still names it). Accept, or file "show Reverse on when the journal has a card" as a follow-up.
RULING ITEMS, CHECKED AS FIXED
2. Ruling (1), carded not-after proof. C:486-606 posts two carded drafts (same day; earlier day) through prepare + confirmed invoke, expects
   ledger.reverseOnNotAfter and zero journal/obligation rows. Control reverse-on-after-date now runs C only; with M:358 removed the post succeeds
   and the assertion at C:594-598 reds on its declared text. The guard name can no longer be supplied by M:361 because the draft is carded.
3. Ruling (8), hide + plain words. O:985-990; apps/web/release/app.authored.json differs from the base by exactly those two editor entries
   (4 leaves removed, 0 added); the field, role and operations stay. S:3213-3218 turns the two reverse-on refusals into sentences (422, "Not
   posted"); unlisted ledger names fall through unchanged. Page test T:1532-1596 drives the real form twice and asserts the sentence is shown and
   the name is not. Controls reverse-on-hidden (unit test reads both the definition and the shipped release) and reverse-needs-review-words.
4. Ruling (10), last fault on the due row. M:70-72 (two columns, both-or-neither check, 200 chars), written at M:563-564 only for a non-ledger
   fault, cleared on post (M:556), returned by the read (M:585-586). The guard trigger (M:88-94) still allows only non-posted rows to change.
   Test T:1324-1348 reads as a member with journal read only. Controls reverse-last-error-stored / -read each red that one assertion; the
   earlier asserts in the subtest (T:1306-1321) still pass under them, and the older controls' assertions come before the new one.
5. Ruling (10), injected clock. M:515-517 ledger_reversal_clock(), owner-only (REVOKE FROM PUBLIC, no grant; only its owner can replace it);
   the worker reads it once (M:522) and no statement_timestamp() remains in the worker. Same instant as before in production (statement time).
   T:1194-1211 probes the day before (2099-06-30) with the fault on that one original; a red run's backoff then lies in 2099, so a slow host
   cannot red later subtests. T:1270-1285 proves posting on the day (2098 row) by the injected clock; control reverse-clock-injected reds there.
ROUND-1 FINDINGS STAYED FIXED (ruling (9) recorded as accepted, R:36, R:76): before-date (stronger, item 5), cost-set mirror and card naming the date (C untouched above 483; executor
   summary untouched), hold stored/reported/read (worker TS untouched; read only widened), isolation and backoff text unchanged except now_.
NO NEW HARM FOUND: no new grant (clock has none; read keeps ledger_may_read and tenant/environment/company predicates); amounts and mirror
   build untouched; no new caller input to the worker; last_error holds SQLSTATE + message only (no row detail), visible to that company's
   journal readers.
CONTROLS AND COUNTS: 26 entries; every `original` occurs exactly once in its file; every kill name and message exists in its test file.
   CLASSIFIED 711 -> 714 = the 3 new migration-targeted entries. T subtests 22 -> 23, C 7 -> 8, unit +2 tests (1458 -> 1460) all match.
   Compiled release gained exactly one lineage entry (5 -> 6). db/schema.snapshot.json shows the two columns, checks and the clock function;
   the fresh-tenant replay snapshot does not contain this table at all, so "unchanged" is consistent. Record-claim head 6639ca34e vs tip: R only.
   package.json / reachability-producers / repository-hygiene all list the new unit file, appended in producer order.
MINOR, NO ACTION OWED
6. S:2877 (the "Issue unavailable" branch) is where a carded reverseOnNotAfter reaches a person, since the review raises it before any card;
   no page test or control covers that line (the unit test covers the sentence lookup only).
7. A row with a transient fault that is later held keeps the old last_error beside held_reason on the read; cleared only on post.
COULD NOT VERIFY
- Nothing executed: 23/23, 8/8, the 26 control runs (1-16 on ef584dd8, 17-26 on 6639ca34), 1437/23 unit counts, the "same 21" pre-existing
  failures and the re-recorded booking-slot digests are the lane's statements; no CI run for this head (R:4 says so).
- Undeclared collateral kills under each mutation (e.g. reverse-needs-review leaves a due reversal for later subtests): read only.
- That no other unposted obligation is due at the 2098 poll (exact outcome list); by reading, earlier subtests end posted and the forged
  2026-01-02 row is rolled back (T:1045-1059).
- Whether any Customize path other than the one read can show a first-party field on the journal editor (item 1).

## Orchestrator ruling (2026-12-11)
MERGE on the Fable round-3 confirm.
The CLOSE-1 trap binds whichever train carries both: REVERSE-1's test/postgres/ledger-document-post.test.ts:1016 must set closed_through through the close setter, never a plain UPDATE.
(1) Follow-up REVERSE-2: no screen can enter a Reverse on date now. Put the field back on the Books journal editor where it can post, keep it hidden where it cannot, and add a page test.
(6) Owed with REVERSE-2: a page test and a control for the "Issue unavailable" wording.
(7) Owed with REVERSE-2: clear last_error when the row is held.
