VERDICT: MERGE

Second confirming read of origin/packet/INT-1a @ a82f11207 against 8f16b1ef2 (fix round 2 only: 4 commits, 7 files). Read-only: git archive into a scratch dir, no checkout, no pnpm, no Docker. "Observed" = run on a private socket-only PostgreSQL 16 cluster with migrations 0001-0142 applied by psql, calling the two changed/controlled functions directly as superuser. "By reading" = not run. No required item.

1. Ruling item 1 is fixed as ruled, not wider — db/migrations/0150_connection_core.sql:497-500
   The skip clause is now "rank is NULL" only. Observed on a link at rank 1: rank 2 with no digest -> newer (queued); rank 1 with no digest -> conflict (held); rank 0 -> stale; no rank (with or without digest) -> unchanged; unlinked -> new. item_put (0141:685-688) maps these to pending / held link.revisionConflict / skipped, by reading. link_decide (:517) reports the same verdicts; link_apply (:551-563) refuses stale and conflict, and for a newer rank with no digest moves the link to that rank with an empty digest (as before round 1), after which the same rank again is held, never skipped. Nothing else in 0141 or 0142 changed; no grant, policy or signature moved.

2. Item 1 has a test and a control for both sides — test/postgres/connection-core.test.ts:1630-1661; test/evidence/INT-1a.expected-red.json:935-950, :786-790, :837-841
   Newer-with-no-digest: int1a-link-rank-without-digest restores the round-1 line and kills exactly the "skipped as already imported" assertion. Equal-with-no-digest: int1a-link-revision-conflict now also declares the "not held as a conflict" assertion. int1a-link-null-rank is re-pointed at the narrowed line and still kills only the fix-7 subtest (the new subtest always sends a rank).

3. Ruling item 6 is fixed: four controls on the authority predicate, each kills exactly one assertion — 0141:368-378; connection-core.test.ts:1663-1717; INT-1a.expected-red.json:952-1023
   Observed unmutated: company A's manager and the tenant-wide manager true; a member whose role grants only connector_view, company B's manager, tenant T2's manager (same company uuid, same environment uuid), a plain reader, and configure on another resource all false; no company false for everyone. Observed under each mutation: -permission flips only the viewer, -company only company B's manager, -tenant only T2's manager, -company-required only the no-company call; the earlier assertions in the subtest stay green, so the declared message is the one that fires. The tenant mutation keeps parameter t referenced. The predicate has no execute grant for runtime, worker, identity or PUBLIC (observed).

4. Ruling item 7 is fixed — docs/execution/packets/INT-1a.md:34-38, :42-45, :49; db/schema.snapshot.json:98362
   The "44 subtests" and "exactly CI's +20719 -13866" lines are gone; the record says the regeneration has no CI evidence. Static counts match the record: 53 entries, 53 unique names, every "original" occurs exactly once at the tip, 56 subtests (30 named + 26 walls), CLASSIFIED 741 -> 746 = the 5 new entries (expected-red-live-target.test.ts:811). The snapshot diff is one line, the verdict function's body, and equals the migration text.

5. Items 4 and 5 are filed, one line each — docs/execution/current-plan-archive.md:82-83; packets/INT-1a.md:53

6. Round-1 findings stayed fixed (by diff) — the fix round touches one line of SQL (item 1). Findings 1-6, 8-10 have no changed code under them; finding 7's intended half (linked object, no rank -> skipped) is the line that remains and its control still points at it.

7. Low, not blocking, for INT-2 — 0141:502-503
   A linked object whose link has no digest, re-sent at the same rank with no digest, is a conflict every time (observed): a connector that never sends digests would fill Needs attention on re-sends. It is loud, not silent, and matches the ruling ("queued or held as before"); INT-2 should require a digest from connectors or decide this case.

8. Low, not blocking — INT-1a.expected-red.json:956-957
   -authority-permission replaces the permission and the resource in one go, so nothing separately proves "configure on another resource" is refused (observed false today). The four controls call the predicate directly as admin. In the suite only company A's manager ever activates (connection-core.test.ts:403-417), so no test drives an unauthorized decider through the proof flow; for the same reason the four mutations (which only widen) cannot red any other subtest.

NOT VERIFIED
- The suite and the 53 controls were not replayed through expected-red.mjs; the 5 new kills were checked by calling the mutated functions on my cluster, the rest by the round-1 hand trace. "57/57", "53/53", "1542/1542", typecheck, eslint, prettier are the record's claims; plausible (counts add up), not re-run.
- item_put end to end with a live connection (the new link subtest in place, and that its extra pending C-1 item disturbs no later subtest) by reading only; likewise the authority subtest's mid-suite role, membership and grant inserts (the 0118 seal trigger only blocks staff-assigned roles, by reading). The five new control names are unique across test/evidence at the tip (git grep); the other 48 were checked inside this manifest only.
- db/schema.snapshot.json was not regenerated; the fresh-tenant replay snapshot not compared. The train's schema step must match both.
- Activation through a signed-in decider, concurrency, architecture tests and CI: as in the first confirm. OWNER-DECISIONS-2026-12-11 must be on the train before 0142 merges.

## Orchestrator ruling (2026-12-11)
MERGE on the Fable round-2 confirm. Round-2 items are fixed; round-1 findings stay fixed.
The integrator adds two tests: configure on another resource is refused, and an unauthorized decider is refused through the proof flow.
(7) Filed for INT-2: re-sending the same rank with no digest on either side currently holds as a conflict every time.
