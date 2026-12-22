Verdict: ACCEPT
dca943ee2de10fa6684d4f4a763b60dd2db1dfbc

Round 2. Range read: 2d908bb89..dca943ee2 (six commits), by reading only. No test, compiler or database was run.
Round 1 was ACCEPT with notes and no blocking defect; its text is in the previous commit of this branch.

## Blocking defects

None found.

## Round 1 notes: closed or not

- 1 and 2, first link: closed. The reviewer now reads that a unit already out is not moved and that its return moves no stock; "cannot go live" stays for a changed link only (`render.ts`). Both are tested.
- 3, stale page: closed at the cause. `previewUnitStock` answers "moves nothing" only when the booking is `inUse`; a cancelled, returned or foreign booking with no movement is refused, and the page says to reload. For a Hand over an answer of "nothing" cannot arise, because the read gives a movement or refuses. The one true case (a unit out since before its link) keeps its answer, tested in `unit-stock-custody`, so its Return is not blocked.
- 6, before the books start: closed. The new check in `stock_book_document` uses the same day function and comparison as 0164:492-495, runs before the obligation and the outcome are written, and fails closed when the ledger company row is missing. It applies to the custody branch only; receipts, issues and returns are untouched. Nothing else in the four replaced functions changed.
- 7, other callers of the swap: closed. All three swaps in `selectBootRelease` go through its one catch. An operator rollback and a start-up both say that units are out; a start-up keeps the old release live and stores the named code.
- 8, staff: closed. The worker asks before it stages any storage. The refusal has no closed code, so it is tried three times and then recorded with a sentence.
- 9, header of 0221: done, but see the first join note.
- 4 and 5: listed in the record, as ruled.
- Weak controls: closed. `unit-stock-neutral-decision` now writes no outcome at all, and `unit-stock-instant-compared` removes the database's own comparison. Rollback has a test and a control.

No grant, permission, table or limit changed. No older assertion was removed: the enrolled fixture in `unit-stock-custody` gained the books-start row that enrolment requires.

## Controls

The four new and two changed controls: `original` occurs once in its file, each removes what it names, and the declared text fits the assertion that would fail. A script counted all 271 controls of the repository that aim at a file this round changed: every `original` occurs exactly once at this tip.
`unit-stock-rollback-waits` has the same mutation as `unit-stock-release-waits`, with another test. That is honest: one check covers both.

## Non-blocking notes

1. A rollback pressed in Customize gets the ending "then publish this change again" (`refuseOnLiveRows` uses the default). It should say "then roll back again", as the operator path does. The publish test now pins the wrong ending for a rollback.
2. The comment in the new books-start test says the setter refuses a move "once it has stock". It refuses once there are LEDGER ENTRIES (0074:162). A company enrolled with only zero-value receipts could still move its start day later while a unit is out; the Return is then refused in words until that day. Loud and very rare: list it.
3. "Not tested: a hand-over racing an activation" is still true, and the record says so.

## Joining this tip into packet/BATCH-252 (d070f7484, holds 2d908bb89)

I made a trial merge in a scratch object store. Four files conflict; git follows the rename 0222 -> 0224 by itself.

1. `packages/postgres-provider/src/customization-service.ts`, the dangerous one. Only the old query is inside the conflict markers. The line that acted on its answer (`if (Number(stranded.rows[0]!.units) > 0) refuseStockUnitsOut(...)`) is already gone OUTSIDE them. Keeping the batch side would count the units and refuse nothing before approval. Take the packet's side, `await this.#refuseStrandedUnits(...)`, whole. Afterwards `refuseStockUnitsOut` and `const stranded` must not occur, and `#refuseStrandedUnits` must occur three times (staff preparation, approval, definition). Then run `unit-stock-release-said-first`.
2. `test/evidence/UNIT-STOCK-2.expected-red.json`. Take the packet's text of `unit-stock-neutral-decision`, then change FOUR `file` values from `0222_unit_stock_books.sql` to `0224_unit_stock_books.sql`. One is in the conflict; the other three (`unit-stock-instant-compared`, `unit-stock-before-books`, `unit-stock-rollback-waits`) merge WITHOUT a conflict and point at a file that does not exist.
3. `test/architecture/expected-red-live-target.test.ts`. Neither side is right (1555 and 1538). This round adds three, so 1558 is expected; recount.
4. `docs/execution/packets/UNIT-STOCK-2.md`. Keep the packet's lines and write 0224 for 0222.
5. One "(0222)" arrives without a conflict in the comment of `#refuseStrandedUnits`. In the batch 0222 is `named_approver`, so write 0224.
6. `db/migrations/0221_unit_stock_custody.sql`: LEAVE THIS HUNK OUT if batch 251 lands first. It changes only a comment, but the runner compares each applied file's checksum (`migrations.ts:316`). 0221 is in PR 350 with its old bytes, so every database installed from batch 251 would refuse to start with "applied migration 0221 differs from its checked-in file". The header of 0224 already says what changed. If the edit is kept, call it a re-baseline in the record.
7. `db/schema.snapshot.json` merges by itself: one function definition. Regenerate it once and expect no other difference.
8. `render.ts`, `composed-application-runtime.ts`, `inventory-posting-service.ts`, `semantic-operation-gateway.ts` and `unit-stock-books.test.ts` merged cleanly, and I found no clash of meaning. In the trial tree every parsed control on these files still matches once (259; the conflicted manifest could not be parsed).
9. New rule for the other rows: a hand-over or return in an enrolled company now needs a `ledger_companies` row whose books start on or before that day. In the batch only `unit-stock-custody` enrols by a direct insert and then hands over, and this tip repairs it. A later row that backdates a hand-over in an enrolled company, or enrols by insert, needs the same.
10. Run after the join: `unit-stock-books`, `unit-stock-custody`, `unit-stock-costs`, `unit-stock-publish`, `owner-clicks-unit-stock`, the staff review tests, `migrations`, and all fifteen controls of the packet.

## Not verified

- Nothing was run. The lane's counts (books 7/7, custody 17/17, six controls red and restored) are its own.
- Three snapshot comparisons in `migrations` are said to fail on an en_US.UTF-8 cluster, before and after this round; I did not check this.
- Whether any database that must be kept was already installed from batch 251 (join note 6).
