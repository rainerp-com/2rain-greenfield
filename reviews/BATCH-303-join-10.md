Verdict: REVISE
9755d6fb0908009233cf51583336f96d4b0ec83c

The tenth read of the join BATCH-303, with git only; no suite was run. Read: the whole difference 9e62aba19d..9755d6fb09 on packet/BATCH-303-cure, five commits. The program is right. One required check goes red because of it.

## Musts

1. **`test/architecture/write-fence-placement.test.ts` will be red.** It counts the calls `this.#begin(view, context, ...)` in `move-approval-service.ts` and wants twelve. `takenBack` no longer calls `#begin` (23246dccf4), so there are eleven. I counted with the test's own expression at both commits: equal at 9e62aba19d, not equal at 9755d6fb09. **Cure, in the test alone:** take one 'false' out of the list `flags`, with the line "UPGRADE-REPAIR-1: and one reads which requests ...", and take `['async takenBack(', 'false']` out of the methods. That second entry stays green today only because the search runs on into `worklist` below, so it proves nothing. Better: ask in its place that the body of `takenBack` holds `withTrustedRequestRead(` and no `#begin(`. The test guards which writers take the fence; a read that goes through a read-only snapshot needs none, so nothing is weakened.

## Shoulds (they need not hold up the landing)

1. **`serving-gateways.ts`, `takenBack`, hands over `.storage`, which is null where the gateways are composed without files.** Then the answer is an empty list and nobody is told that their request was taken back; before, the plan was read from the database whatever was composed. The staff application and the demo both compose files, so no person is hit today; the host for programs does not, and draws no page. Cure: `.storageTarget` of the same object, which is always there; the parameter then needs no null.

## The four questions

- **What was taken back.** The function in the database (0480) still says itself who asked: company, environment and person come from the identity of the connection, and it answers only for `requested_by` of that person. The snapshot sets that identity when it opens. What it keeps lives in one open snapshot; another identity ends that snapshot and begins with nothing kept. The key names type, record and company, and the record is a UUID at a fixed place, so two keys cannot be one. It runs as the same role as before, in the snapshot and outside it. The type and whether it has a company come from the release of the very view.
- **Files.** `takesMoreFiles` asks the same function as the same login; what is kept for half a minute is one word for a company's environment, as before. `roomUsed` still wants that the person can read the record (`withRecord` reads it as they would). Without the right to open files they get null before anything is asked, and `file_room_told` wants the right to add files on top. Whoever has neither files nor papers is refused by the list, which is asked first. So nobody learns more than before; whoever only makes papers gets their list back and no figure of the room.
- **What is held.** The same answer in every case. Both ways read `stock_holds_of(company, false)`. The table lets a hold be either an item with a lot of 1 to 160 characters or a place, never neither, so no hold can fall out of both sets. No company, or more than one, goes by the old statement. Both answers are of one snapshot. Compiling is turned off in the same cases.
- **The tests.** None asks less. `test-clock-away.ts` says the same moment while the table is away and brings the clock back also after an error; the one other test that drops the table (`pause-rent-safe`) gives the clock another text itself. `files-dropzone` has the new words for files, and still refuses a text file and 21 MB for the picture. `look` measures the footer button that is seen, and is red when none is.

## Also checked

- `part-pairs.json`: 16 sets and 12 single orders more; nothing was lost from it, and no refusal came or went.
- All 450 control texts that point into a changed file are found there exactly once, as before.
- The sentences on the room for files (page and command) now agree with 0484, and the two records say what is true: the shoulds 1 and 3 of the ninth read are cured.

## Rule zero

No page, record type or trade is named by the program in this difference.

## For the owner

Nothing opens, and there is no new function, login, right or table.

## What I could not check

Whether the page budget is green and whether the two lists of files come: GitHub says it. The cures of `calendar-set-button`, `record-codes-clicks` and `workflow-clock` were not on the branch yet; they want a read of their difference, together with the cure of the must.
