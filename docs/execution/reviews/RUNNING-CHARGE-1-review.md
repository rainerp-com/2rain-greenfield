VERDICT: FIX (4 items below; no wrong amount and no cross-company or cross-tenant read found)
The faster page read gives the same amounts as the one-record quote; I found no path that prices another company's row.
A viewer without permission gets no column, and a foreign row gets a blank cell with a reason, never a price.
Not ready to land: no test would fail if customer A got customer B's prices, and speed was measured only on the simplest plan type, on a developer machine.
The column is the total charge to date, so the record should not say it always equals what Generate drafts.

Reviewed: origin/packet/RUNNING-CHARGE-1 at 7fd68ccb9 (record-claim head 3c455d4af), base aae9fe1a0.
How: read-only, nothing executed (no pnpm, no database). Every timing and "reproduced red" figure below is the record's, not re-measured. The three-dot diff could not be produced in this sandbox, so I read the files at the packet head plus the option A commits (6e1a20a23, 0e4512e2c, 1f6d9d2b7, 3c455d4af, 7fd68ccb9) as patches. The earlier fork-A work (web cell, customization, compiler, release repository, reader rung) was not read.

FIX LIST

1. The new code has no discriminating control. Both expected-red mutations sit in code that existed before option A (the gateway's eligibility line; module-runtime-interpreter.ts:13760). Nothing added by option A (migration 0138, page-batch.ts, readQuoteTermsPage) is mutated, and the equivalence case cannot see the failure it is named for.
   - test/postgres/billing-running-charge.test.ts, "the page's numbers are the single quote's and Generate's": the world publishes one base rate table and no list assignment (billing-drafts-world.ts publishRates, selector {kind:'base'}). All three customers have identical terms; the three amounts differ only by start date (-3, -10, -17 days). A batched read that returned customer A's terms under customer B's key would stay green. The only runtime guard ("Assignment owner mismatch" in billing-quote.ts) needs an assignment to exist.
   - The permission check inside billing_quote_terms_page runs on every page read, but its refusing branch is never exercised: "hidden without the quote grant" is withheld earlier by previewEligibility, before any SQL. Deleting the RAISE insufficient_privilege line in 0138 would stay green in this file. The same holds for the 50-customer cap (BILLING_TERMS_PAGE_INVALID): the 51-row test is refused in the gateway.
   Wanted: (a) give at least one of the three rows a customer-specific price (customer override or price-list assignment) so a key mix-up moves a number; (b) one expected-red inside option A code, for example dropping the customer correlation in 0138 or keying the result map wrongly; (c) a direct call of billing_quote_terms_page as north_star_runtime without the quote or evidence grant -> insufficient_privilege, and with 51 customers -> refused.

2. "One read snapshot per page" and the 3 s budget are shown only for an agreed-interval plan. Found by reading, not by running.
   - The test world is built with { member: true, runningCharge: true }: the plan source is agreedInterval, billed in advance (billing-drafts-fixture.ts, bindRatePlanMember).
   - For a plan whose arrears source is a service-use evidence query (possession billing, the rental "On rent" case), each due row runs the service-use fence through withTrustedRequestTransaction (billing-quote.ts, readServiceUseArrearsCycle). request-context.ts routes that to snapshot.runOutside, which commits and closes the snapshot. The next row opens a new one (BEGIN, role check, identity, policy epoch) and the per-snapshot memos (grant set, company-operand lookup) are read again.
   - So for that plan kind a 50-row page can be up to 50 snapshots plus 50 fence transactions, not "1 snapshot, 1 grant-set read, 100 record reads", and nothing measures it against 3 s.
   Money stays safe there: a reopened snapshot must see the same policy epoch or the read throws, and a moved record revision refuses the row. This is a claim and budget gap, not a wrong amount.
   Wanted: a 50-row budget case on a possession plan (the fixture already has a `possession` option), and claim 7 and the statement profile scoped to what was measured. Also qualify claim 3 "no lock": service-use-fence.ts describes a comparison that "holds until commit" in "the provider's own lock order". That predates this packet, but the claim is unqualified.

3. No CI evidence for option A. The record's "CI tier: full .../48615944662" is the run that failed on the pre-option-A head (670fd986e, 3695 ms). The option A head has no CI run; the 212 ms figure is local, where the old code also passed (915-959 ms). The record says so openly ("full CI after COMPILE-PERF-1"), so it is honest, but the STOP was a CI-only failure and must be closed in CI. Land only after shard 96 is green on the final head with the 50-row line reported, and replace the CI line with that run. The four architecture inventory pins are also "verified locally, not yet re-run in CI".

4. Record wording on Generate. Claim 3 ("equal to what Generate drafts") and "Test it yourself" step 4 are unqualified. The quote is stateless (periodStart at the anchor, no prior coverage), while Generate passes prior coverage. The packet's own test shows the consequence: after Generate drafts 210.00 the cell is unchanged ("after" deepEquals "before"). The column is therefore the charge to date before tax, including amounts already drafted, and equals a Generate draft only for a row not yet billed. Say so in the claim, and consider it for the column's help text: an owner may otherwise read it as "still to bill".

ANSWERS TO THE FIVE QUESTIONS

(1) Money correctness: no divergence found in what option A changed.
- 0138 against billing_quote_terms (0057; not redefined since, only billing_projection was, in 0084): same verification block; same tenant, environment, company and plan-digest filters; assignments ordered by effective_from, revision_id, limit 129; rate tables base OR customer OR price list in that same limited set, ordered by effective_from, version_id, limit 257; same publishedAt formatting in UTC to milliseconds. The old CTE referenced twice is now two subqueries in one statement on one snapshot.
- Single quote and Generate, diff checked (6e1a20a23): the `alone` branch sends the same SQL text, the same four parameters and the same pricing expression through withTrustedRequestRead as before.
- Rounding, period boundaries, time zones, ended contracts, zero and negative amounts are all computed after the terms read by code option A does not touch. centsAmount handles negatives ("-5" -> "-0.05"); a quote with no lines but a currency shows "0.00", the quote's own answer. A zone mismatch refuses the row.
- Terms changed mid-page: better than before. All rows share one terms statement and one as_of; previously each row had its own.
- Residual, low: as_of is statement_timestamp() of the terms read, which runs after the page's record reads inside a REPEATABLE READ snapshot taken earlier. A price published between snapshot start and that statement is not visible although as_of is later. Display-only, gone on the next load; Generate reads live in its own transaction.
- Versus Generate: see fix 4.

(2) Isolation: holds.
- Tenant and environment come from the trusted session settings; a snapshot refuses a second scope (ReadSnapshotScopeError).
- Every row goes through gateway.invoke of the quote get with the page's company, then readEngineRoles with the same company; both lower through the company predicate at module-runtime-interpreter.ts:13760. A row of another company never reaches the terms read, because its customer comes from the company-filtered evidence read.
- A mismatch neither prices the row nor drops it silently: the cell is { status: 'refused', reason }. It is a refusal of that row, not an exception for the page, as designed ("each row independent").
- The batch key is requestId + release + company + canonical pricing plan; the row key is the customer; the SQL filters each customer's rows by that customer; a missing key rejects ("A page read did not return its key") and never falls back to another row's terms.
- The row catch-all turns any error, including infrastructure errors, into a blank cell ("The quote could not be read."). Fail-closed; the snapshot's final policy-epoch check still throws for the whole page.

(3) The batched SQL: sound.
- SECURITY DEFINER with search_path pinned (pg_catalog, pg_temp). The permission check is present and identical to the single function: both query grants resolved from the plan in the pinned release, plus the legal-entity read scope, against the session principal and the passed company.
- Grants: REVOKE ALL FROM PUBLIC, EXECUTE to north_star_runtime only, the same as billing_quote_terms. Schema snapshot checked (1f6d9d2b7): one function entry and two grant rows (north_star_runtime and the owner), no PUBLIC.
- Bounded: at most 50 customers (a NULL array or more raises), each at most 257 tables and 129 assignments.
- Nit: base rate tables are repeated in every customer's array, so the worst case is 50 x 257 table bodies held at once (before: 4 rows at a time). Fine with few price versions; untested with many.
- Nit: a NULL element in the array is not refused (it returns base tables under a NULL key). The only caller never sends one.

(4) Controls.
- running-charge-row-company: the original string is unique in the file (the similar line at 13780 is a different string). The replacement removes the parameter() call together with its placeholder, so no bound $n is left unreferenced and later numbering stays consistent. With the predicate gone the moved row is read and priced in the page's company, so the test goes red for the declared reason. A real discriminator, but of pre-existing code: see fix 1.
- running-charge-quote-grant: unchanged; judges the column by the list grant; red for the declared reason by construction.
- "(1 killed, 7 passing)" does not add up for a file with 6 subtests and one parent; please state the runner's actual counts.

(5) Record honesty.
- Matches the code: cap 50, concurrency constant 4, the 3 s assertion is unchanged (elapsed < 3_000) and the option A commits did not touch the budget test; billing_quote_terms untouched; single quote and Generate still read alone; the hoisted items are the ones listed.
- Overstated: "one read snapshot" and the statement profile (fix 2); "equal to what Generate drafts" (fix 4); the CI line (fix 3).
- Minor: "4 rows at a time" holds until the batched read; after it all parked rows resume together. Harmless on PostgreSQL, where the snapshot serialises reads on one connection.
- Minor: design note sections 1 and 5 still name the old column kind, shard 82 and a "system role" probe; section 6 corrects them.

Not checked: nothing was executed; the billing arithmetic under packages/domain was not re-read (option A does not change it); what a member-bound possession source compiles to was inferred from the fixture and billing-quote.ts, not traced through the compiler.

## Orchestrator ruling (2026-12-11)

FIX round 2, all four items (owner accepts the orchestrator's rulings):
1. Controls inside option A: (a) give at least one row a customer-specific price so a key mix-up moves a number;
   (b) an expected-red inside option A code (drop the customer correlation in the page function or key the result
   map wrongly), bound parameters kept referenced; (c) direct calls of billing_quote_terms_page without the grant
   (insufficient_privilege) and with 51 customers (refused).
2. A 50-row budget case on a possession (service-use arrears) plan. If it does not fit the unchanged 3 s budget,
   STOP with the profile; never raise the budget. Scope claims 3 and 7 to what is measured.
3. CI: rides an integration train; the record's CI line is replaced by the train's green run with the 50-row line.
4. Reword claim 3 and Test it yourself step 4: the column is the charge to date before tax, including amounts
   already drafted; equals a Generate draft only for a row not yet billed. Column help text says so.
Then a Critical confirm read.
