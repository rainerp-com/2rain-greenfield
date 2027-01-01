# REPORT-PAGE-1 — Check each document once within a report row

Status: BUILT, independent read accepted at c9aab072e7
CI tier: pull request

## For the owner

A five-day print of 500 bills could ask for fewer days even though all 500
fit. The list now checks each row once for permission to see the document.
The type and number still belong to that same bill. If it is hidden, both
parts of its link stay hidden. Amounts, taxes and the deadline stay as before.

## What changed

In run 53128855271 the request returned narrow after 2,015 ms. PostgreSQL
can inline the lookup once for each use of a field in its answer. Migration
0520 materializes only the two bounded sets of rows in tax_report_page, for
one statement. The 500-row page and the 50 differences retain their filters,
order, company, snapshot and visibility function. The migration requires
the exact two existing query headers. No stored data or grants change.

## Verification

Use tax-report-size and tax-report-rights with the regular database runner.
The first checks the original bill once and each expected copy by number.
It also requires a refusal for a print over the limit. The second checks
access when company, user and permissions change. The two-second statement
budget still applies. The migration loads with the preceding 519 files.

Run 53134224924 printed all 500 in 1,126 ms and passed the access cases.
Run 53134221218 replayed all 520 changes. Only the report definition changed.
Timing varies with the worker. The limit applies to each SQL statement.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "REPORT-PAGE-1",
  "base": "383c2bbcc42e35347e831d4dabaa4c2b20d96f50",
  "head": "c9aab072e70878c52017789dcaabfd80b1351a4c",
  "changedPaths": [
    "db/migrations/0520_report_page_names.sql",
    "test/postgres/tax-report-size.test.ts"
  ],
  "symbols": []
}
```
