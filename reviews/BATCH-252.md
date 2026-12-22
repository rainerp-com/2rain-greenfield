Verdict: ACCEPT
Commit: c30deceada3025c06ed79432f3a9c76c8cbc8831 (base packet/BATCH-251L 12b491d256004e9f4fd028b28aaa3503a75188e3)

Review of the JOIN only. No silent defect of medium or higher severity found, nothing blocking in the code. Point 11 of the join notes is NOT done and the record is out of date.
Before the merge: PR 350 first; then a green full CI, the 115 new or changed controls and the schema snapshots on this head; then the record corrections below.

## Blocking defects
None.

## The 11 join points
1. DONE. `packages/postgres-provider/src/customization-service.ts` 4672, 5259, 6121: `#refuseStrandedUnits` refuses before approval; the old counting line is gone. All UNIT-STOCK-2 controls that change a migration point at 0224, no 0222 name left. `test/architecture/expected-red-live-target.test.ts:814` CLASSIFIED = 1558.
2. DONE. 0221 is the same git blob on both branches (3d5b94072b21); restored by ccff5e3eb.
3. DONE, by reading. Three test files enrol a company by insert. `unit-stock-custody.test.ts:614` adds the `ledger_companies` row; `open-item-issue-apply` adds it too; `bill-clearing-reconciliation` has no hand-over and is unchanged since 251.
4. DONE in code. `staff-design-draft.ts` 11 and 177 (`ownBookableTypes`), 38 and 276 (`staffSaveWaits`). `apps/web/src/surface-runtime.ts` 7782-7794: the company check stands before `if (confirm)` at 7796. Shard headers kept: rate-price-form 125, owner-clicks-rental 191. The rerun of the 17 rf1 controls has no result yet.
5. DONE. `db/migrations/0225_inventory_value_costs.sql:39` carries the unit custody rule.
6. DONE. 01c098d76, then 814041069 brought BATCH-251L to 12b491d25.
7. DONE in code. c30decead; `test/helpers/staff-deployed-processes.ts:124` `keepAlive: false`. The rerun of `distribution-request-beside-browser` has no result yet.
8. DONE. Both came in at their accepted tips (points 9 and 10).
9. Code DONE, rerun and record NOT DONE. 0cf8313d3. `apps/web/src/component-registry.ts:2902` keeps "Time is not posted."; `surface-runtime.ts` 4670, 4766, 8271, 8312, 8318, 8341 use `unusable`; the repair journey keeps the words of 37cf91e5b (`owner-clicks-repair.test.ts:252`); the "Jobs" digest is unchanged (`time-clock-customize.test.ts:268`).
10. Code DONE, rerun and record NOT DONE. 5e085eb5f. `BUILDER-PENDING-1.expected-red.json` lines 8 and 26 name 0223, line 19 the text "competing review changed stored data"; the only 0220 file is batch 251's labour rate lines; the batch's snapshot is kept. Reviews are on by default (`apps/api/src/staff-drafting.ts:76`).
11. NOT DONE. `test/postgres/combined-business-rental.test.ts` is unchanged since 251 (line 60, 470 s limit): no split, no measured times, no list. The join also put `rate-price-form` (estimate 130 s) on the same shard 125 (estimate 335 s). Files in a shard run one after another, so the test's own limit is not shared, only the shard gets longer. Worst case is a loud red run.
   Others with a 470 s limit: combined-business-publish-1 to 13, publish-set-1 to 3, combined-business-stock. In the green run 51007047275 whole shards took: 125 313 s, 149 212 s, 150 354 s, 151 335 s, 103 293 s. Times per test could not be read.

## What a merge may have dropped, doubled or changed
- Every merge commit was compared with its automatic merge, and every hand edit read. Every line a piece added, and every line of 251L, is in the join, except for: renumbered migrations, shard headers, CLASSIFIED, the combined "Time entries" sentence, the 0221 comment (left out on purpose), two catch branches of RENTAL-FORMS-1 replaced by the "being updated" answer, and the fixture change e2d195620 (assertions unchanged).
- Controls: 4961 entries in 445 manifests, no name twice, every target file exists, every `original` found exactly once. Against 251L: 82 new, 33 changed, 757 unchanged with a changed file, none gone.
- Shards 1 to 195: each in `ci.yml` once. New unit tests are in all three lists. 70 page messages in the catalog and in the test that counts them.
- Pieces that meet: Generate's new refusal of an unknown bill version is raised before the preview stops, so the preview shows it too. A booked record drafted on a unit whose stock moves is refused by the compiler with a sentence, never saved as a hand-over without stock.

## Migrations 0223 to 0226
- Order is right. `db/` differs from 251L only by these four files and the snapshot. 0223, 0224 and 0226 are byte for byte the accepted ones; 0225 differs only by the custody branch and its comment.
- Every replaced function starts from its last earlier text and only gains the declared additions. No function is replaced by two of the four, so none loses another's work. The last definition in the files equals the one in `db/schema.snapshot.json`.
- A database on batch 251 upgrades, by reading: no old checksum changes, four files are appended, none changes business rows. Not run.

## Storage reviews on by default: safe with everything joined
- STORAGE-ON-1 L1 is fixed in this tip. The new forms go through the same review, matchers compare the whole change, and units that are out are checked before storage is prepared.
- Still open, loud: the go-live of a choice field waits for a table lock without a limit. A change is given up after five failed passes, and with GO-LIVE-WAIT-1's early passes five can go by in under a minute.
- Way back without code: `STAFF_ERP_DRAFTING=no-storage`. A plain `git revert c69724ebd` stops on conflicts.

## Record: sentences no longer true, and the text to put there (53 lines now, 54 after)
- Line 1: `# BATCH-252 — seven finished pieces and one test helper joined onto batch 251`
- Line 3: `Status: BUILT (joined: every piece and BATCH-251L at its accepted tip. The full CI of this head must be green before the merge.)`
- Line 4: may stay until that run is green, then `CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/<id>`
- Line 5, first sentence: ``Branch `packet/BATCH-252`, started from `packet/BATCH-251L` `cacd284d7`, now holding it at `12b491d25`.``
- Line 7: `## Open, from the reviews`
- Line 8: ``- STORAGE-ON-1 L1 is fixed (`d7505773a`, merged in `5e085eb5f`). Storage reviews are on by default. One deployment is switched without code by `STAFF_ERP_DRAFTING=no-storage`; a plain `git revert c69724ebd` stops on conflicts. Still open, loud: a choice field's go-live waits for a table lock without a limit, and five failed passes give a change up.``
- Line 12: ``- OWNER-REPAIR-1's review round is accepted and merged (`160379982`). N1 is fixed: a task with a section the person cannot read is refused, unless it only clocks time.``
- Line 16, add at the end: ``; OWNER-DISTRIBUTION-1 `c12649b26` -> `d070f7484`; OWNER-REPAIR-1 `160379982` -> `0cf8313d3`; BATCH-251L `12b491d25` -> `814041069`; STORAGE-ON-1 `d7505773a` -> `5e085eb5f`; TEST-PROXY-1 `9ec943f14` -> `c30decead`.``
- Line 23, last words: `the settle takes at most 16 of each of its three kinds a pass.`
- Line 29: replace `0226 renames the 0210 plan and wraps it.` with `0226 renames the role plan of 0188 and wraps it.`
- Line 34, start: ``- Clean on `ccff5e3eb`, before the last merges (OWNER-REPAIR-1, BATCH-251L, STORAGE-ON-1, TEST-PROXY-1), and not repeated in the lane:`` and at the end add `On this head there are 4961 entries in 445 manifests (counted by the join review).`
- Line 35, from "Still running": `The second run of these files, 28 others and the unit, compiler, agent, web, integration and architecture suites ended without a result in the lane. The full CI of this head (PR 351) is the proof.`
- Line 38: ``Run in the lane: none. The new and changed ones (115) were started on GitHub as run 51026634321; name its result here when it ends. The 757 older ones have not been run on the join. Base: `12b491d25`.``
- Line 39: `New (76)` becomes `New (82)`. Add to OWNER-REPAIR-1: `unread-lines-task-refused stored-time-entries-same-words`. Add to STORAGE-ON-1: `plain-leftover-index-stops-nobody leftover-index-with-an-empty-column search-key-union-read-again go-live-keeps-refused-options`.
- Line 44: `Full CI on this head, the control runs on GitHub, and the 757 older controls.`
- New line after 44: `Join note 11 is not done: combined-business-rental still has one 470 s limit, and nothing was split or measured.`
- Line 52, last two sentences: `At the end every accepted piece was merged at its accepted tip, OWNER-REPAIR-1 and STORAGE-ON-1 last.`
- Checked and still true: lines 9, 10, 11, 15, 17 to 22, 24 to 28, 30, 31, 40, 41, 47 to 49, 53.

## Not blocking
- `STORAGE-ON-1.md` line 57 still says "three" failures; it is five.
- owner-clicks-rental is estimated at 420 s alone on shard 191; watch it with shard 125.
- The new controls are listed and point at real text; whether each turns red is for the GitHub run.

## Not verified
- Nothing was executed: no test, control, type check, migration or page. The merge of the PR head into main was not compiled here.
- At about 09:58Z on 22 December no job had failed. Full CI 51026743994 had 34 jobs green, controls 51026634321 10, snapshots 51026735236 none; the rest were waiting or running.
