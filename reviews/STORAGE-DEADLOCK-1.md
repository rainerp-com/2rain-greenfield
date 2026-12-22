Verdict: ACCEPT
3e92b4955503b87c9a39f837c2730c96ba1c6fcd

Read by text only: the packet's own commits 70a58a03e, d12db6a29, 34ffba7f2, 154d38c4e, d7b2be878, 3e92b4955 and the merge 1bc64e409
(no hand edits in that merge). Trial merges were made with `git merge-tree`; no test was run.
MSM = packages/postgres-provider/src/module-storage-materializer.ts.

## Blocking defects

None.

## What was asked, and what the code shows

1. **New deadlock from the early lock: none found that did not exist before.**
   - Two preparations at once: every caller goes through `beginLocked`, one advisory lock for the whole database. Two changes can never
     lock source and target in opposite orders against each other.
   - Source then target is the order ALTER TABLE ... ADD FOREIGN KEY takes, in the same mode. A link to the same table locks it once.
   - Posting and save: they take ROW EXCLUSIVE on what they write and ROW SHARE for foreign-key checks. ROW SHARE does not conflict with
     SHARE ROW EXCLUSIVE, so a save that only refers to a company, an item or a place is not stopped.
   - Company, then period-lock table is now the same order as the trigger that creating a company fires.
   - Go-live switch: it takes the pointer and its own rows; the preparation takes no pointer lock after its table locks. No cycle seen.
   - Not removed (design, end of section 2, and the record's follow-ups): a preparation that locks several live tables against a save that
     writes the same tables in another order; and a change that links to a table AND adds a field to it (SHARE ROW EXCLUSIVE, then an
     upgrade to ACCESS EXCLUSIVE). Both end loudly as 40P01, and an ordinary save repeats once (request-context.ts, withIdempotentTransaction).
2. **How long live users can be blocked.** In `prepare` each wait ends after 5 s (`lock_timeout`, MSM:339). Writers queue behind that wait.
   Once held, the lock lasts until the preparation commits; nothing bounds that part. STORAGE-ON-1 measured 0.1 to 7 s for a preparation.
   Reads and foreign-key checks go on. New cost: when the new record type's table exists already (a second company makes the same type), the
   company table is now locked against company edits for that time. The design accepted it. A first install already locked it harder.
   **In a go-live step there is no time limit on this branch** (see join note 1). That is as before: ALTER TABLE waited without limit too.
3. **Borrowed grants.** Every GRANT and its REVOKE run in one transaction (`prepare`, or one attempt step). On any error the transaction
   rolls back and the grant with it, so no `finally` is needed. The confirmed-fact TRIGGER grant is now revoked right after use; before, only
   the REVOKE at the end of `createManagedTable` took it back (that one is still there). The companion's REFERENCES grant is also shorter.
   Nothing between needs either right. No grant is wider than before.
4. **The two 'held' callers are right.**
   - Confirmed fact: ENABLE and FORCE ROW LEVEL SECURITY just above hold ACCESS EXCLUSIVE.
   - Companion: its table and its trigger are always made by one `prepare`, and the trigger lookup returns early otherwise. If a companion
     ever existed without its trigger, the element would run in a go-live step and 'held' would be untrue there. That would bring back
     only the old small deadlock window, never a wrong result.
   - LOCK TABLE needs UPDATE. Only the companion lost it, and no relation can point at a companion, so no new 42501.
5. **The reproduction is real.** B holds what ANALYZE holds, A is seen waiting for the table, then B asks for the catalog row. Without the
   lock A already rewrote that row, so the cycle is closed; B's own check is put off to 30 s, so A is the one cancelled. The count
   of deadlocks is asserted as well. It goes red without the fix by the logic of the locks, and the lane reports it did.
6. **The hang guard hides nothing.** `closingOnFailure` rethrows the set-up's own error and prints a closing error. No time limit was
   shortened or lengthened. The only number changed is the read buffer for `docker logs`. The log printer never throws, and it prints
   to stderr; expected-red matches the failure message of the named test, so a printed log line cannot make a control look red.

## Non-blocking (one small fix is worth making at the join)

- **N1. apps/web/src/customize-screen.ts, `databaseConflict`: it walks `cause` before the error's own sentence is looked at.**
  `VERIFICATION_LEFTOVER_CLEANUP_FAILED` carries the database error as `cause` (release-verification-service.ts:597-607). If clearing an
  earlier check's test records loses to a deadlock twice, the owner used to read "An earlier check of this change left test records behind and
  clearing them failed ... ask support and quote the listed records". Now they read "Nothing was changed. Pressing Approve again is safe", and
  the list is gone. The same happens to a 40P01 whose `cleanupError` had put its sentence first. It is loud and the advice (press again)
  is still right, so it does not block. Fix: leave an error alone when `explainVerificationRefusal(error)` answers; test: approve rejects with
  that code and a 40P01 cause, and the page keeps the first sentence.
- N2. "Nothing was changed" is exact when the preparation itself is cancelled. When the conflict comes later (the check after a committed
  preparation), empty tables and perhaps test records stay until the next try. "Nothing went live and nothing was approved" is always true.
- N3. A conflict inside a go-live's storage step still reads "the storage change did not become ready: RECONCILING". Listed by the record.
- N4. A database error that carries its state only in `providerMetadata.sqlstate` is not recognised; its own message is shown, as before.
- N5. The PostgreSQL test for a link uses a NEW record type, so it runs in `prepare`. A new link between two EXISTING types runs in a go-live
  step; the design calls that the case that matters most. It is the same function, so it was read, not shown. A third case would close it.
- N6. The comment at the companion 'held' says "created in this same transaction"; nothing checks it. The architecture test only counts two.
- N7. The architecture test has no expected-red control. It has planted examples of its own, which is enough.

## Controls

All four are genuine. The two PostgreSQL ones replace the lock list by 'held', which removes exactly the LOCK TABLE; the two unit ones open
the log filter. Each `original` occurs once, on this branch and on the trial merges below. No older control was re-pointed. By text, all controls
aimed at MSM still match exactly once: 59 on the trial merge with BATCH-253, 66 on the one with ROLLBACK-DRIFT-1.

## Join notes

1. **Join ROLLBACK-DRIFT-1 (a1bc7d4e4) in the same batch, or right after.** It gives every go-live step the 5 s limit and up to four
   tries. Together: one step waits at most 5 s for the source and 5 s for the target, then lets go, pauses 1 s and tries again. Without it a
   go-live step that adds a link holds the source table, and the storage lock of all companies, for as long as somebody keeps the
   target busy. Its `retryWhileBusy` repeats on 55P03 only, not on 40P01; a deadlock in a step still ends as RECONCILING, as today.
2. MSM merges by text with both branches, without conflict, and the result reads right: one GRANT of REFERENCES or TRIGGER in the whole
   product (the helper), two 'held' callers, and ROLLBACK-DRIFT-1's new code adds no such GRANT. If a hand merge is needed, keep
   `withMaterializerGrant` in all seven places and do not bring back a bare GRANT; the architecture test catches that.
3. ROLLBACK-DRIFT-1's `onceLiveRefusal(notConvergedRefusal(...))` rewrites only 42703, 42804 and the choice-list refusal. 55P03 and 40P01
   from the new lock pass through unchanged. Keep it so.
4. Conflicts with BATCH-253 (6c350416c): .github/workflows/ci.yml, package.json, test/helpers/reachability-producers.ts. Run
   `node scripts/regen-shared.mjs`; do not merge the lists by hand. customize-screen.ts merges by text.
5. Shard 193 is also taken on BATCH-253 by owner-clicks-second-approver (194 s) and staff-worker-wake (240 s). This file adds 60 s.
   ROLLBACK-DRIFT-1 uses 190 and 191. Repack with the script.
6. ROLLBACK-DRIFT-1 also conflicts with BATCH-253 and with this branch in STORAGE-ON-1.md, staff-signin.md, run-matrix.sh,
   expected-red-live-target.test.ts and staff-upgrade-settles.test.ts. Those come from its older copy of STORAGE-ON-1 and BATCH-252, not from
   this packet: take BATCH-253's side, then re-apply only what ROLLBACK-DRIFT-1 itself changed.
7. After both are in, run again: module-storage-lock-order, module-storage-go-live-lock-wait, module-storage-after-roll-back,
   module-storage-transition, storage-grant-lock-order (architecture), and the two PostgreSQL controls here. The record says
   module-storage-transition is red on the base too (schema.snapshot.json); that red must be explained in the full run, not carried along.
8. PostgreSQL files that BATCH-253 adds load the changed test/helpers/postgres.ts, so they will print the database log on a failure. Expected.

## Not verified

- No test, control, type check or CI run was executed here; the lane's red and green counts are its own claims.
- A real autovacuum; the pinned 16.15 image (the lane ran 16.16); the log print with real Docker.
- PostgreSQL's lock modes and order were taken from knowledge and from the design's source references, not from a server.
- The four architecture reds the record calls "the same on the base" were not checked.
