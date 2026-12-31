# Read of SLICE 1b of UPGRADE-REPAIR-1 at ba087e03ac, by a reader who wrote none of it

ACCEPT

SLICE 1b, `git diff 67ad84eb02 ba087e03ac`. All by reading, nothing run. No musts. "cs" = packages/postgres-provider/src/customization-service.ts at ba087e03ac.

ANSWERS
1. Approved or just being approved: its storage is safe.
 - `#upgradeStepsAside` (cs 6024) takes the approval lock exclusively. `createApprovalOnClient` takes it shared and holds it until its commit; it is the only writer of approvals. The UPDATE is a later statement under READ COMMITTED, so it sees an approval that just committed.
 - Signed but not recorded: the storage may be let go, and the approval still goes through. In `staff_release_terms` the clause on the plan's time applies only to a company change (`staff_review_patch_id IS NULL OR ...`), so the signed terms stay the same. The approval service never reads the plan's time.
 - Deadlock: I found no opposite order. Here it is release lock, approval lock, plan row. The verifier takes approval lock, policy, pointer. The settle function takes pointer, then plan row, and never the approval lock.
2. Nothing else is let go. The UPDATE takes only PREPARED plans of this company, environment and live release, that belong to an upgrade and have no approval. Company changes carry `staff_review_patch_id`; running go-lives are no longer PREPARED. The publishing login does it. I did not prove that it passes the table's forced row security, but go-live reads the same table on that login (cs ~7548), so without that no storage change could go live today either.
3. Field first: the fence moves, and `staff_release_terms` joins the live fence, so the old upgrade can be neither shown nor signed. It is prepared again (tested). Version first: the field's request lapses, its storage is retired, and it must be drafted anew (tested). The words its author reads are wrong, see SHOULD 1.
4. Yes, it goes live with its storage let go: `loadGeneration` asks the state, not the time, and the plan stays an accounted root while PREPARED. Preparing and going live both hold the release lock, so they cannot overlap. Both approved at once: the first wins; the second is closed with "Another change went live before it, so the staff worker closed it." The approver sees the same page as before.
5. Two company changes cannot push each other out; the second is refused. An upgrade that stepped aside does not take the place back on the same fence. After every go-live it is prepared anew, and the worker puts upgrades up before it prepares requests, so it is always on Decisions. A busy company can keep replacing what the approver is reading. Nobody is told that.
6. The notice is true for "waits", and for "approved" while the upgrade kept its place; not for one that stepped aside first (SHOULD 2). The tests prove both orders and the refusal after approval. The race with an approval being recorded is reasoned, not tried.
7. It leans on neither the trigger (0447) nor the sole owner's commit (0448): the code uses only functions of 0223 and slice 1, and the test's helper already had `upgrade: true` there. A trial merge onto 488543ba99 conflicts only in `.github/workflows/ci.yml`. Shard 911 already stands there where this commit puts it, so keep slice 1's lines. The test's estimate rises from 150 to 300 s, so check the shard plan.

SHOULDS
1. cs ~845: an overtaken field reads "Lapsed: nobody prepared or decided it in time. Open the change again and choose Send for review to send it again on the same base". Both halves are wrong here, and sending again is refused as stale. The sentence is old, but this slice makes the case ordinary. Say that another change went live first and it has to be made again.
2. cs 2594: `storage` for an approved upgrade is true whenever it has a plan, also after it stepped aside; then a new field IS accepted, though notice and record say it is refused. This is short when upgrades go live automatically, but can last where the owner's setting is not automatic. Read the plan's real state, or say so in the record. The `created_at` half of that query no longer decides anything.
3. cs 6032: the wait for the approval lock has no limit (the worker's limit covers only the release lock and is reset after it). One hung session would stop the worker while it holds the release lock, and new approvals of that company would queue behind it. `SET LOCAL lock_timeout='5s'` after BEGIN, and let the error be tried again.
4. Record: "only between its approval and its go-live does such a change wait" leaves out that it also waits behind another change of the company, and behind an upgrade whose go-live was given up while its storage still stands (at most 23 hours).
5. Record: say that each go-live of the company replaces the version under review, so a busy company can delay it, and that the race with an approval was read, not tested.

ALSO CHECKED AND RIGHT
- Break-it controls: all 98 that name a changed file still find their line exactly once, also the one on the pre-check.
- The old refusal sentence is quoted nowhere else outside docs. `upgrade-not-locked-out` expects `storage: true` only for "approved", which still holds.
- No named kind, type or page in the engine; no migration, no new right.

NOT CHECKED
- Whether the tests pass, and the shard weights.
- Two plans of one company that touch the same choice list or search key; the tests use plain text fields only.
- An upgrade that fails midway in its go-live while a field stands approved beside it.

I changed nothing in the repository. The trial merge wrote its objects to a temporary folder, now removed.
