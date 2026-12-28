Verdict: ACCEPT
d9c1789b2f7a7273a7cbbb758178e2cf0a6a1117

Read with git only; nothing was run. Two of the join's own checks are certainly red as it stands (filed 1 and 2). They stop it loudly before it lands, so they are work for the gates, not blocking points.

## Read
- The join record and all notes to the lane; every merge as "what the join typed itself" (remerge-diff), the two commits of its own (46737cde9e, 24d81e0837), and the merge of BATCH-282 4740b4b0b (no manual resolution).
- By script over the whole tree: lines each piece added and lines 282 had, against the joined tree; all 698 control files; all migrations from 0386; all readers; every test file against tags, `ci.yml`, `package.json`, `run-matrix.sh`, the producers and the hygiene list.
- In full: `tick-run.ts`, `tick-engine-rows.ts`, the engine list in `serving-gateways.ts`, the entries `issueBill`, `carryIn`, `settle` of the step catalogue, `declare-file-import.ts`, `popup.ts`. In part: `open-item-step-engines.ts`, `record-file-import.ts` (one row and its step), `upgrade-replay.ts` (the join's change), `open-documents-read.ts`.

## Blocking
None.

## The six questions
1. **Lost changes: none found.** Every line of a piece or of 282 that is gone is explained by a newer text of the same piece, a renumbering, a rename, or a piece that took the page away. The joined tree has 8,534 controls. Eleven of 282's are gone, each removed by a piece in its own accepted work (BOOKS-REPORT-1 eight, IMPORT-BOOKS-1 two, WRITTEN-AT-APPLY-1 one), none by the join. Every control still finds its text in its target file. One test file is gone, `budget-paste.test.ts`, by IMPORT-BOOKS-1 with its page.
2. **Money and stock: nothing wrong found.**
   - One engine list; two engines of one kind stop the start of the program. IMPORT's engines for `issueBill` and `move` carry no ticked half, and those entries have no engine button. So ticked rows still go through each record's own door, and a file row through the engine: neither path took over the other. `carryIn` is offered for no ticked row.
   - A second press asks first what this very form did already. After a lost answer that is asked again; if it cannot be told, the row is "unknown", never refused and never done twice. A row of a file is keyed by its record, its mode and its part.
   - The new kinds of change settle once, when drafted. An approval and an upgrade copy what is stored and do not look in today's catalogue. A page with a step, a button of an engine and a button over ticked rows are judged at drafting only; later they are idle and stop no upgrade.
3. **Migrations: right.** 0386 to 0392 in order, the six lane migrations byte for byte those of the pieces, once each. The only function stated again and again is `staff_member_closed_part`; its last text (0392) holds 282's rows and every lane's. No code names an old number. Pages 273 to 276 and operations 275 and 276 are unique, above 282's (272 and 274).
4. **Note 67: cured rightly.** `lineHostOf` asks the parent link in the definition, then in the operation catalog, and cuts `_lines` only last. Lines without a key have that link to the same header, so nothing changes for them. `mainLinesOf` takes the line type with the lowest order, which is the first one made. Tests with `_order_lines` cover the definition, the operation catalog and the applied change. Notes 61 to 66 are done as ruled. 67(d), the test runs, is still owed; the record says so.
5. **CI: every test runs, but the layout is not finished.** All 1,446 database files have one tag. The 835 shards are the same set in the tags, the four matrices (208 or 209 each), `package.json` and `run-matrix.sh`. Every unit file is in one part, in the same order in both lists, and in the hygiene list. No job or suite was dropped. Too full: filed 1.
6. **RULE ZERO: no breach.** The join wrote no page. The list of hand-made pages only gets shorter. Its new entries are blocks (the report block, ticked rows, the import page), and engines are reached through the shared catalogues.

## Filed
1. **Before the pull request's CI: thirteen shards hold more than the budget** of 480 s for a shard of several files, because the pieces chose the same numbers. 282 had none.
   | Shard | Estimate | Files |
   |---|---|---|
   | 631 | 1,370 s | 7 |
   | 627 | 1,339 s | 5 |
   | 790 | 1,290 s | 5 |
   | 834 | 1,033 s | 2 |
   | 628 | 898 s | 6 |
   | 632 | 720 s | 3 |
   | 795 | 710 s | 3 |
   | 626 | 680 s | 4 |
   | 623 | 670 s | 5 |
   | 808 | 650 s | 3 |
   | 633 | 565 s | 3 |
   | 705 | 560 s | 3 |
   | 833 | 550 s | 2 |

   `test-reachability.test.ts:778` refuses this, so the architecture job is red. The first three would also take about 21 to 23 of their 30 minutes before setup. Cure: `node scripts/pack-postgres-shards.mjs`, then `node scripts/regen-shared.mjs`.
2. **Before the pull request's CI: `declareOwnCompanyBills` has no entry in `test/fixtures/change-kinds.json`.** It came with 282; the list came with WRITTEN-AT-APPLY-1. `change-kind-ids.test.ts` is red. Cure: that test once with `UPDATE_CHANGE_KINDS=1`, which adds only the missing kind.
3. The unit parts are estimated at 1,985 to 2,048 s, summed over files that run three at a time; BATCH-280 kept them at or under 1,900. By UNIT-PARTS-1's measure that is about 12 minutes of 25, so no danger. But many new files have no measured time and count as 10 s. Look at the real minutes of the first full run.
4. `expected-red-live-target.test.ts:850`: the comment says 0380 `approved_changes`; it is 0390. Wording only.

## Not read
- Who may see or do what: the other reviewer's.
- The pieces themselves, beyond where two meet.
- `upgrade-replay.ts` from about line 420 on, apart from what the join changed there; the web part of IMPORT-BOOKS-1's merge; the end of `ticked-button-customize.test.ts`.
- Whether any test passes, and how long any job really takes: nothing was run, and the times are the estimates in the files.
