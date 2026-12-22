VERDICT: FIX (record-only; the product SQL and the test changes can land as written)
1. Record header says "Behavioral, test infrastructure only". The diff contradicts it: the packet changes product SQL on the price-row write path (validateSelectionSources, PRICE_ROW_AMBIGUOUS), and Class A's own text calls it "a product write-path cost". Name the one product change in the header. (The header also says "no Critical path"; I did not check how the repo defines that term, so I do not rule on that half.)
2. Class A "Correctness" cites the "imported tie" assertion as evidence for this change. That assertion goes through readResolvedValue, which the packet does not touch; it would stay green whatever the rewritten query did. Only the tied-write assertion exercises the change. Drop or qualify it.
3. Class C says "a connection genuinely leaked open is still terminated and still surfaces". For a default pg.Pool that is no longer true (T1 below). Correct the sentence, or shorten the bound.

PLAIN SUMMARY (owner)
The price-clash check was rewritten for speed only; I read it clause by clause and it refuses and admits exactly the same rows as before.
No tie or overlap that was refused can now slip through, and no valid row is newly refused. Same permissions, same locking.
No declared test check is loosened and the new browser limits are tighter; one accidental leak detector in test teardown is narrowed.
Three statements in the packet's write-up are inaccurate and should be corrected before it lands; no code has to change.

SCOPE READ
origin/packet/CI-FLAKES-1 @ 081365a19, merge base 1875077fb; origin/main @ aae9fe1a0 (main has moved: LINK-SET-LATER-S1 merged since).
Code commits: 22d52fd91 (agent-world.ts), b407f10ba (interpreter), ee472a574 (browser spec). The other 5 commits touch only the record.
Nothing was executed (no database, no tests). Findings come from reading the diff, the three versions of the interpreter file, price-lists.test.ts, the Playwright configs, and pg-pool 3.14.0's source in a lane install (assumed to be the version this repo resolves).

1. PRODUCT SQL EQUIVALENCE — equivalent
Old: SELECT 1 FROM cand1 CROSS JOIN cand2 WHERE P1 AND P2 AND P12 LIMIT 1.
New: WITH c1 AS MATERIALIZED (SELECT cols FROM cand1 WHERE P1) SELECT 1 FROM c1 CROSS JOIN cand2 WHERE P2 AND P12 LIMIT 1.
All joins are inner and the WHERE is one conjunction, so filtering side 1 before the cross join yields the same relation. Predicate by predicate:
- P1 (now in the CTE): changed.record_id=$1; live(t1), live(r1), live(a1); the match-value predicates (t1 only, as before). candidates('1') is unchanged, so side 1's internal joins and its company scoping (r1~t1, a1~t1, a1~r1) are intact.
- P2 (outer): live(t2), live(r2), live(a2); candidates('2') unchanged.
- P12 (outer, each side-1 column read through the CTE): t1.record_id<>t2.record_id; company scope t1/t2, a1/a2, r1/r2; every dim (rank + match fields) t1=t2; assignment field; reference; minimum; valid-from IS NOT DISTINCT FROM; NOT isempty(r1 * a1 * r2 * a2 windows). Same operators, same order; none dropped, none added.
- Company scope: old guard `e.legalEntity && other.legalEntity` with other=e reduces to `e.legalEntity`, which is what scope1 tests. Same.
- Tenant scope: neither version has a tenant or environment predicate in this query; both read the same north_star_module tables through the same references, so whatever database-level scoping applies to those tables applies identically. (I did not read the policies themselves.)
- Projection: each side1() call pushes one uniquely named column (alias_index) and returns its c1 reference; `anchored` is fully populated before the query string is built (windows and pairwise are consts evaluated first). No column can be mis-mapped. Column types and collations pass through a CTE unchanged, so =, <>, IS NOT DISTINCT FROM and daterange behave identically.
- NULLs: unchanged. A NULL rank / match / reference / minimum never clashed before and does not now (pre-existing behaviour). Open-ended dates still become unbounded ranges.
- Rank ties, written row vs existing rows, same-list rows: unchanged (t1<>t2 excludes same-list pairs in both versions; those belong to the overlap check, which is untouched).
- Parameters: $1 and the match values ($2..) are all used inside the CTE in the same comparison contexts.
- Duplicates in c1 are kept (no DISTINCT) and the outer query is an existence test, so row multiplicity cannot change the result.
Admit-what-was-refused / refuse-what-was-valid: neither can arise from this rewrite.
Role/grants: the CTE and outer query reference exactly the columns the old query referenced (no SELECT *, no new column), so the column privileges needed are the same. Claim holds.
Concurrency: still one read-only statement, hence one snapshot and one command id for the CTE and the outer query; the row written earlier in the transaction is visible exactly as before. The READ COMMITTED check and pg_advisory_xact_lock ahead of it are untouched. No difference.
Merge: validateSelectionSources is byte-identical between the merge base and current main (diffed), so main's later edits to the same file do not overlap this hunk. The recorded full-CI run was on the old base; the merge queue's run will be the first on current main.
Performance, non-blocking for correctness: MATERIALIZED is a fence. When the written record is a price list (anchor t1), c1 is the full rows x assignments set for that list, built before any pairwise filter and while the per-rule advisory lock is held. The packet's timings cover row writes on fresh tables without statistics only; the list-header path and tables with statistics are unmeasured.

2. CONTROL (AND FALSE in the CTE) — real, but narrow
It is a true discriminator of the silent harm on the path it covers: an empty c1 means the check never fires, and the tied-write assertion (price-lists.test.ts ~986-994, "equal ranked rows were admitted") goes red through the product write path.
Limits:
- It proves the check is wired, not that each predicate survived; equivalence rests on the reading above.
- That assertion writes a price ROW (anchor r1). Repo-wide, price-lists.test.ts is the only test file that has ever carried PRICE_ROW_AMBIGUOUS (git log -S), and it has no assertion that a tie created by writing an ASSIGNMENT (a1) or by editing the LIST itself (t1, e.g. rank or status) is refused. Those two paths use the same SQL text apart from the anchor alias and read correctly, but no test would catch a regression there. Pre-existing gap, not caused by the packet; worth a follow-up.
- The "imported tie" assertion (~1013) is a read-path test (FIX 2).

3. TEST INFRASTRUCTURE — no declared gate weakened; one incidental detector narrowed
agent-world.ts dropWorldDatabase: polls pg_stat_activity every 25 ms, bounded 10 s on performance.now() (monotonic), then DROP ... WITH (FORCE) as before. No retry, no skip, no assertion touched.
 T1 (behind FIX 3): the 10 s bound equals pg-pool's default idleTimeoutMillis (10000, pg-pool/index.js:98-99). A test that never ends its pool used to have its idle client force-killed at once (uncaught 57P01, test fails). Now those idle clients time out by themselves within the wait, the drop finds nobody to kill, and the leak passes silently. Reasoned from the library default, not reproduced. It was an accidental detector, not a declared gate, but the record claims it still fires. The race the wait closes needs milliseconds, so a bound of 1-2 s would keep the fix and the detector.
 T2 (nit): the count is not limited to client backends, so an autovacuum worker on the world database can hold teardown for up to 10 s. Time cost only.
Browser spec: three clicks (two Draft, Roll back) gain timeout 180 s. The shared Playwright config sets no actionTimeout (default: unlimited), so they were bounded only by the 600 s test timeout; these are tighter, not raised. test.setTimeout(600_000), expect timeouts and every assertion are unchanged; no retries added.
The stall report (afterEach + catch) only prints; the catch rethrows the original error. Nit: if the diagnostic connection itself hung, the original step error would be replaced by a test timeout.

## Orchestrator ruling (2026-12-10 19:50Z)
FIX folded, no further read. Product SQL: LAND as written (equivalent clause by clause). Fold record items 1-3 (header names the one product change; drop the imported-tie citation; correct the leak sentence). T1: shorten the dropWorldDatabase wait bound from 10 s to 2 s (tighter, below pg-pool default idleTimeoutMillis 10 s) so a test that never ends its pool still fails on the forced drop; keep the monotonic clock. Lands via the next integration train with full CI.
