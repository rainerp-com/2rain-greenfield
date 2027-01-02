# CHANGE-FILL-1 counts older records that need an answer

Status: CODE FINAL (checks pending)
CI tier: pull request
- After a shop adds a required text field such as Seal, it can leave old records as they are until someone edits them. This first check asks how many could take one answer in a named company.
- Four numbers distinguish older blanks open for edits, blanks in locked stages, archived blanks and active records that already have an answer. The same record number in another company contributes nothing.
- The count is internal to the existing local bulk service. No one can start a job, approve a write or enter through a new page or API. No new rights, grants or database changes.

## What the count checks
- An ordinary list must cover exactly the chosen company. The caller must be able to see the whole list, read the field and edit the records there. A hidden field, a partial view or a missing right gives no count and no judgment of the typed answer.
- Only one required text field due on edit is covered. The ordinary input checks must accept its value. The edit must be allowed both before and after the proposed change. Lines, links as the answer, facts, approvals, unique keys, bound checks and calculations are outside this proof.
- The existing read snapshot keeps one release and one view while the list is read in pages of 100. The review value covers the caller, company, release, list, operation, field, proposed answer, eligible record IDs and revisions, and all four numbers. It grants no right.
- Before starting any future job, count and compare again. Its writer must recheck rights, current revision, blank value, stage and ordinary restrictions on each edit. Preserve individual history, stop and retry and prove a second run cannot repeat the change. Change review and the separate right to approve a change stay closed.

## Evidence and limits
- From `f5585eb349`, the PostgreSQL proof `older-fill` crosses a page, changes the answer and a revision separately, revokes each right and compares an edit against an ordinary validation. The archive on this base also contains prior verification records. The check counts those visible blanks separately. Repeat with the trial isolation in PUBLISH-CLEAN-1 at the join.
- The bound rule example refuses Blue and accepts Red on an ordinary edit. Counts are withheld for either answer wherever this check would run. No large-list rate, restore or full joined suite is claimed here.
- At `208f460f23`, the PostgreSQL case passed in 53127567534. The first count of 104 records plus archived trials took 58 ms on that runner. The build could not name the result type. It also flagged two existing typing errors in `older-may-lack-asked`.
- The independent read caught the separate checks at save time. At `7aa65ed7bf`, the counter rules out bound calculations and validations and checks the proposed image. All four intentional breaks failed for the expected reasons on 53128102093. The unchanged runs passed, including the ordinary validation refusal.
- At `941cca2487`, the two methods explicitly name the exported result. Independent review accepted that correction. Local lint, both reader checks and 27 test inventory checks passed. All 10,427 control targets were live. The joined build and type check remain due after the parallel repair to `older-may-lack-asked`.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "CHANGE-FILL-1", "base": "f5585eb349b1d2989728641e97e2379bd8524649", "head": "941cca248716680c161912d2881e6fce720991e3",
 "changedPaths": [
  ".github/workflows/ci.yml", "packages/postgres-provider/src/bulk-jobs.ts", "packages/postgres-provider/src/older-fill.ts", "test/evidence/CHANGE-FILL-1.expected-red.json", "test/fixtures/must-readers.json",
  "test/postgres/older-fill.test.ts"
 ],
 "symbols": [
  {"path": "packages/postgres-provider/src/older-fill.ts", "name": "countOlderFill"},
  {"path": "packages/postgres-provider/src/bulk-jobs.ts", "name": "BulkJobs"}
 ]
}
```
