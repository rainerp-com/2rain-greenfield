Verdict: ACCEPT
1c26196654f3057ab0dd1459d3e57e2169593fbd

Join review of BATCH-257 (six pieces onto 256 `38bb5b898` and main `652cfb2aa`). Read only: nothing was run except small read-only scripts over the tree. The pieces themselves were not reviewed again.
This says nothing against the join was found by reading. It does not replace the full run: "CI full" 51243575779 was still queued when this was written.

## Blocking defects
None.

## What was checked, and held
1. **Merges.** All 13 merge commits against git's own automatic merge. Six have no hand edit. In the other seven every resolution keeps both sides. Each line that a piece or batch 256 had and the tip lacks is a renumbering, a shard tag or a deliberate rewrite of the join. No test or product file was dropped.
2. **Restated functions.** 0245 `ai_attribution_guard` is 0156 plus one branch; `move_approval_is_person` is 0222 plus the robots; `stock_tracking_owner` is 0244 with `is_not_a_person`; 0246 is 0231 plus the named place. `stock_movement_complete` and `booking_availability` keep their 0242 bodies. No clause is lost.
3. **Numbers.** 247 migrations, each number once. Readers 153 to 156 each once, each wired, top 156; nothing is silently low. The release lineage keeps all 20 releases of main and adds one. Every test file has one shard, every shard is in the workflow, longest estimate 946 s.
4. **Both schema pictures.** Old entries keep their order. The function bodies of 0243 to 0247 in `db/schema.snapshot.json` equal the migrations, and `human uuid, released uuid` stands first. The fresh-tenant picture changes only by the number columns, the item tracking field, dimension set v2 and two search columns that now include the number.
5. **Binding notes.** Each is answered in code and by a test, not only in the record. Packet records say `CI tier: pending full` once each. `git diff --check` is empty.
6. **The integrator's own code.**
   - Sales job: 7 and 4 files, the same 11 as before, once each; `reachability` needs both halves and the CI gate needs `reachability`.
   - Person columns: worked out again from the schema picture, 41 not guarded, exactly the closed list, none missing and none stale. A column that belongs to a staff account by foreign key is left out, which is sound.
   - `current-policy.ts`: an AI employee's and a standing authority's decision is still read live every time; it only uses the connection the caller lent. It writes nothing, so rolling back the read loses nothing.
   - The rollback guard asks about the release being entered; the test tries the switch itself in SQL.
   - `4738d0495` removes one assertion rightly: the floors function returns only the highest number first, and the line above still checks it.
7. **Pieces meeting.** "To whom" is withheld in the one reader that page, list, export, confirmation and assistant use, and it fails closed. A numbered part return refuses a wrong number and half a serial; the kernel checks again that the same number comes back, also at another place. Set-aside goods are not held for the order again. New presses (send, take back, tracking switch, Put back) end one transaction before they start another.
8. **Controls.** All 5,473 entries name text that occurs exactly once. The ten new ones remove what they claim. The re-pointed ones follow moved text with the same meaning.
9. **Rights.** The join gives nobody a role, right or grant. The 15 new EXECUTE rows and 5 column rows all come from the pieces.
10. **Owner's text.** Every sentence agrees with the code or with the pieces' measurements (about 6 s instead of 9 is CUSTOMIZE-OPEN-1's own timing on a quiet machine).

## Small, not blocking
- `packages/postgres-provider/src/customization-service.ts:6244`: the early check of a rollback does not say that the design being ENTERED is the cause; only the database's own refusal does. The answer is right, the words are the general ones.
- The guard reads the storage plan of every release that was ever live when a part return waits: may be slow after many go-lives.
- "To whom" is asked once for all companies on a page: a person who may read the customer in one company of two sees it in neither. Safe side.
- Person columns that nobody guards yet are listed truly in the record: `time_entry_heads.principal_id`, `dated_factors.recorded_by`, `document_tolerances.principal_id`, `customization_patches.authored_by`.
- The JOIN marks for CREDIT-PART-1 (`apps/web/src/line-position.ts`, `owner-clicks-put-back.test.ts`) still say "credit the customer separately". True, but it does not name the credit step.

## Controls not genuine
None found by reading. None was run.

## Join notes for batch 258
- Next free: migration 0248, reader 157, shard 258.
- A second connection comes back WITHOUT a conflict in GREEN-TAG-1 (`booking-capability-executor.ts:879`, raw `pool.query` inside the host's transaction) and BILL-AT-CAP-1 (`billing-generate.ts:1243`): use `readsOnHeldConnection`, then run `generate-pool` and `pool-of-one`.
- RATE-START-1 keeps BOTH fence keys in `billing-generate.ts`; its reader 147 clashes without a conflict.
- BOOKED-STAGES-1: its reader 153 is taken; `settleSignedTerms` is now `settleEditLimits` (only the typecheck shows it).
- BILL-TAKEN-1: "still to bill" must subtract the quantity a return closed.
- MERGE-RECORDS-1 and SUPPLIER-CREDIT-1 restate `stock_movement_complete`: start from 0242 and keep `booking_stock_keep`. MERGE-RECORDS-1 must also refuse or carry numbered stock. SUPPLIER-CREDIT-1 keeps `planReturnClosing` and `closeReturnedLines` around the posting, and needs its own question at a rollback.
- Whoever restates `ai_attribution_guard`, `move_approval_is_person` or `stock_tracking_owner` starts from 0245, and the part-return functions from 0246 and 0247.
- A new `recorded_by`, `principal_id` or similar column goes into the trigger list (as in 0245) or into the closed list in `test/postgres/standing-authority.test.ts`; that test turns red otherwise.
- BOOKED-NUMBER-1 is not built: a booked D-2 can still be sold; the hand-over then refuses loudly.

## Not verified
No PostgreSQL test, control, migration replay, typecheck, build, browser or timing was run by me. Full CI on pull request 357 (run 51243575779) had not started its jobs. The two halves of the sales job have no measured time yet. Generated release files were checked by index and lineage only, not compiled again.
