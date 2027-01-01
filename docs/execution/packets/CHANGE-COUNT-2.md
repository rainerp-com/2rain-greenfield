# CHANGE-COUNT-2 distinguishes unpaid papers from applications

Status: CODE FINAL (checks pending)
CI tier: pull request

A paper counts while it is open or partly settled. A payment application counts until it is undone, even when both papers have no balance. Adding those counts would count some work twice.

## Boundaries

- Migration 0555 (0516 on the original branch) adds two invoker-only functions in `north_star_internal`. No role receives new access. The fixture owner alone calls them. There is no release decision, change to permissions, change to postings, new reversal, tax treatment or customer entry point.
- The current pointer and generation supply the operation and storage definitions. The reader checks the company directory, active types, dedicated table ownership and exact keys. The names of tables and columns come from the release. Values are bound separately.
- For a paper, the stored balance, applied amount and state must agree. For an application, both typed endpoints belong to the same company as the application and name the same counterparty and currency. The records on either end must still support its amount. An archived application no longer counts. A paper put away while something is owed on it gives no answer.
- An absent or inconsistent binding, a filtered table and an unsupported selector yield no answer. This is a limited proof for ordinary issue and apply bindings. The stored balance is the source of the amount. There is no independent reconstruction of historical postings or tax. No company can infer whether a different company has work through a customer operation.
- A future caller would have to establish authority over every record in scope and repeat the check under the switch lock. Ending the role and preserving the exact way back still need their own review.

## Evidence

- The released fixture was compiled and both endpoint bindings matched the issuing types. Focused TypeScript diagnostics and ESLint passed. All 13 migration control tests passed and 10,476 registered breaks named live text.
- The PostgreSQL open-items suite passed in run 53137414650. It exercised partial payment, full settlement by credit, undo and equal IDs in different companies. All four deliberate breaks failed as intended in run 53137417723. The combined build and regenerated schema remain due at the join.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "CHANGE-COUNT-2", "base": "f7c18ff1b40683693fd0451481b60b0a045e30f5", "head": "c451c864ea026959aaa7d578b8aa2bc217c65f84",
 "changedPaths": [
  "db/migrations/0516_change_open_work.sql", "test/architecture/expected-red-live-target.test.ts", "test/evidence/CHANGE-COUNT-2.expected-red.json",
  "test/helpers/change-count.ts", "test/postgres/open-items.test.ts"
 ],
 "symbols": [
  {"path": "test/helpers/change-count.ts", "name": "paperCounts"},
  {"path": "test/helpers/change-count.ts", "name": "withoutGrants"}
 ]
}
```
