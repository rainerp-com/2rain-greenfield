# CHANGE-COUNT-3 counts original lines with stock still out

Status: Awaiting joined evidence
CI tier: pull request

A company can take stock for the same order line on two slips. That line counts once while any of its stock is out. Returning some of the quantity leaves the line open. Returning the remainder on both slips clears it. Preparing a slip alone leaves the count unchanged.

## Scope

Migration 0555 (0517 on the original branch) adds a private function for the fixture owner. It checks the current release and generation, company, Take operation and record types. It follows the stored links between the original line, each slip and each return. The posted movements must agree with those records in both directions. If the links, states or quantities cannot prove a count, the answer is unknown.

This proof covers ordinary lines and confirmed Takes. Sets, reservations and unfinished slips need separate checks. The count grants no access, changes no stock, starts no action and cannot authorize ending a rule. A future caller would need permission to see every record in scope and a fresh check under the release lock.

## Evidence

Both PostgreSQL files passed in run 53138482372. They cover whole slips, partial returns, a whole return after a partial one, two slips on the same line, and separate companies. All six deliberate changes failed at their named checks in run 53138486502, including a slip that disagreed with its movement and a missing original record. The combined build and schema check remain with the join.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"CHANGE-COUNT-3","base":"c451c864ea026959aaa7d578b8aa2bc217c65f84","head":"61c57e0a23344b33128dbef24dfae6e2c72010a2","changedPaths":["db/migrations/0517_change_stock_work.sql","test/architecture/expected-red-live-target.test.ts","test/evidence/CHANGE-COUNT-3.expected-red.json","test/helpers/change-count.ts","test/postgres/line-stock-part-return.test.ts","test/postgres/line-stock.test.ts"],"symbols":[{"path":"test/helpers/change-count.ts","name":"stockCount"}]}
```
