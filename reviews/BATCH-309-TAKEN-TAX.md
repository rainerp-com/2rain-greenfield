Verdict: ACCEPT
9e9e9a740ce01f2a38d25515563595a76743567e

Independent read of working test blobs for #407 over the base above. No tests run. Confirm the committed candidate in CI.

- `taken-claims.test.ts` 2c664d33f4. Migrations 0262 and 0517 grant the two- and three-argument stock lookups to the runtime. The test now compares both exact signatures, schemas and callers, omits only each function's owner, requires no delegation and still allows no caller of the private lock. Expanding the default ACL also exposes an unintended public privilege.
- `tax-report-size.test.ts` 9c1329ef1d. The same five days must return a report with 500 numbered documents. It now requires exactly 500 rows and 500 distinct nonempty numbers. The copying fixture numbers its rows by sequence. Paging, totals and refusal of oversized prints still stand. Timing is diagnostic. This changes no deadline and cannot cure a slow report on its own.

I found no weakening or shipping change. No role, grant, function, table or amount changed.
