VERDICT: FIX

FINDINGS

1. BLOCKER (measured) - a NaN rate is recorded and the lookup answers it.
   db/migrations/0142_dated_factors.sql:69 (function guard) and :41 (CHECK factor > 0).
   In PostgreSQL numeric, NaN equals itself and sorts above every number, so `value <= 0` is false,
   `value <> round(value, 12)` is false and `factor > 0` is true; numeric(24,12) stores NaN.
   Example run: dated_factor_record(NULL,'currency','USD','CAD','2026-02-02','NaN','manual',NULL,recorder) returned a
   stored row with factor "NaN", revision 1; dated_factor_on(companyA,'currency','USD','CAD','2026-02-03','manual')
   then answered that row. FX-1 would multiply an amount by NaN. Claims 1 ("factor numeric(24,12) > 0") and 6 are
   false for this input; the oracle (test/helpers/dated-factor-oracle.ts:69) refuses NaN while SQL admits it (claim 7
   itself, the lookup over the fixture, holds). The row is append-only, so it can never be removed, only
   superseded by a next revision.
   Fix: refuse it in both places - function: `OR value = 'NaN'::numeric` (or `value::text !~ '^[0-9]'`); table:
   `CHECK (factor > 0 AND factor <> 'NaN'::numeric)`. Add 'NaN' to the "recording refuses rather than rounds" cases
   (test/postgres/dated-factors.test.ts:267) and one expected-red control for the new guard.

2. MUST FIX (measured) - "the company's row precedes the environment-wide row on that date" (claim 3) is not held by
   any test; the mutant survives.
   db/migrations/0142_dated_factors.sql:101; test/postgres/dated-factors.test.ts:373-400; no manifest entry.
   With `(f.company_id IS NULL), ` deleted from the ORDER BY the suite stays 9/9 green. In the test both rows on
   2026-01-22 are revision 1, so without the rule the tie order is unspecified and the assertion at :391 proves nothing.
   Failing example the suite cannot see: company row revision 1 = 1.4000, shared row corrected to revision 2 = 1.3900
   on the same date; with the rule removed the company would be given 1.3900.
   Fix: in the test record a correction of the shared row (revision 2) after the company row and assert company A
   still reads 1.4000 while company B reads the revision-2 shared row; add control "fx-rates-company-precedence"
   (remove `(f.company_id IS NULL), `) naming that assertion.

3. MUST FIX (lookup measured; by-ID by reading) - the tenant half of the boundary has no test and no control
   (claims 1 and 5, "tenant keyed").
   db/migrations/0142_dated_factors.sql:97 and :112-113; test/postgres/dated-factors.test.ts:69-100 creates one tenant.
   Mutant `WHERE f.environment_id = e AND t IS NOT NULL` at :97 stays 9/9 green. The environment control
   (fx-rates-environment-boundary) keeps `f.tenant_id = t`, so nothing reds if the tenant predicate is lost.
   Failing example the suite cannot see: platform.environments is keyed (tenant_id, id)
   (db/migrations/0001_platform_tenancy.sql:16), so two tenants may hold the same environment UUID. Tenant 2 records
   USD/CAD 1.5000 in that environment; with the tenant predicate lost, tenant 1's lookup answers tenant 2's rate.
   Fix: in the test create a second tenant with the SAME environment UUID and a row for the same key and day; assert
   tenant 1's lookup and by-ID never answer it; add a control that drops the tenant predicate from :97 (and one for
   :112-113). A second tenant with a different environment UUID would not kill this mutant.
   Related, smaller (measured): the by-ID environment predicate has a test (:368-372, it reds when the predicate is
   removed) but no manifest entry. Add one.

4. SHOULD FIX (measured) - by-ID reads any company's row; claim 5 says "(lookup and by-ID)".
   db/migrations/0142_dated_factors.sql:108-115. dated_factor_by_id takes only the row ID; the probe read company A's
   row with no company in the call. The test only checks by-ID across environments (:368).
   Example: FX-1 or ME-8 code running for company B, handed company A's row ID, gets A's private rate.
   Fix: either narrow the claim in the record to "by-ID is bounded by tenant and environment only; the caller owns the
   company check" (acceptable for ME-8 pinning, where the ID comes from the pinning fact), or add a company parameter
   and refuse a company row that is not the caller's or shared. Say which, and test it.

5. SHOULD FIX (measured) - refusals that are not `ledger.rateInvalid`.
   db/migrations/0142_dated_factors.sql:68-71 vs :41-43. Measured: factor 1000000000000 or 'Infinity' -> raw
   "numeric field overflow" (22003); source 'Manual!' -> raw check violation dated_factors_source_check (23514);
   source_ref of 501 characters -> raw check violation (23514). Claim 6 says recording "refuses ... instead of
   rounding" by name; these refuse, but with database messages FX-2 would have to map.
   Fix: validate range, source pattern and ref length in the function and raise ledger.rateInvalid; add the cases to
   the test at :267.

6. SHOULD FIX (by reading + measured) - no test of "two corrections cannot take one revision".
   db/migrations/0142_dated_factors.sql:74-75. Deleting the advisory lock leaves the suite 9/9 green; the record
   lists the lock as a decision. Without it two simultaneous corrections end in a raw unique violation for one caller
   (no wrong data, the unique key at :48 still holds). Under REPEATABLE READ the lock does not help either (the
   snapshot predates it).
   Fix: either a two-session test (second correction gets revision n+1, not an error) with a control, or drop the
   sentence from the record and state that the unique key is the guarantee.

7. NOTE (measured) - a recorded row can never be withdrawn, and nothing bounds its date or its company.
   db/migrations/0142_dated_factors.sql:36, :40, :56, :68-70. Measured: factor_date 9999-12-31 is accepted; a company
   UUID that is not a provisioned ledger company is accepted (no reference to platform.ledger_companies).
   Example: a rate typed on Saturday 2026-01-10 by mistake answers every lookup for 01-10 and 01-11 for ever; the only
   "correction" is another invented value on that date. Not a defect against the design read (append-only is ruled),
   but FX-2 (rate operations) must own date and company validation and a way to void a row; file it in the record.

8. NOTE (by reading) - land-time items, not code defects.
   - ADR-0093 on the branch still reads "Currencies stay separate in v1, with no conversion"
     (docs/decisions/ADR-0093-ledger-and-posting-rules.md:19, :320). The record says the D1 amendment is owed before
     merge; it is still owed.
   - Migration number 0141 is used by about 18 other packet branches (TRAIN-4, CLOSE-1, REVERSE-1, ME-1a ...). A
     renumber at landing also touches the 8 `file` paths in test/evidence/FX-RATES.expected-red.json and the comments
     naming 0141 in the oracle and the test. The tenant-completeness table count (242) and CLASSIFIED (701) are
     absolute numbers that will collide on rebase once another packet lands.

EVIDENCE
Read origin/packet/FX-RATES @ 3098980b3 against merge base 5ea65f0fd from a git archive (no checkout, no pnpm, nothing
committed); design read at origin/packet/GL-CLOSE-FX-DESIGN @ e229ad809. Measured on the suite's PostgreSQL image, one
container at a time: branch suite 9/9; all 8 manifest controls red on exactly the named subtests and messages;
surviving mutants: company precedence (finding 2), tenant predicate (3), advisory lock (6). Shard 64 estimate
270 + 20 = 290 s agrees with the record; the other cited gates and full CI are unverified. Scope: 13 files, snapshot
additions only.

FOR THE OWNER
The exchange-rate table does what it says for ordinary rates, but it will accept and hand back a "not a number" rate, which would poison any amount later converted with it; that must be closed before this merges.
Two of its promised rules (a company's own rate wins over the shared one; one customer's rates never reach another customer) work today but have no test that would catch them breaking, so those tests are owed too.

## Orchestrator ruling (2026-12-11)
FIX: findings 1-6. (1) Blocking: refuse NaN and infinities in the function and a CHECK; test and control. (2) Pin company-before-shared precedence with a control. (3) A second tenant with the same environment UUID; control for the tenant predicate. (4) Add the company check to the by-ID read (do not narrow the claim). (5) Every bad input refuses with ledger.rateInvalid, never a raw PostgreSQL error. (6) Test and control for the advisory lock. (7) Filed for FX-2: withdrawing a rate, a date ceiling, and refusing unprovisioned companies. (8) The ADR-0093 D1 amendment lands with OWNER-DECISIONS-2026-12-11 (in its fix round now); the migration takes the next free number at integration. Reviewer: Fable 5.2 (Mythos unavailable until Dec 15).
