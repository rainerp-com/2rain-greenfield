VERDICT: FIX

Read of origin/packet/INT-1a @ 06cce6132 against its merge-base with origin/packet/TRAIN-3 (5ea65f0fd). Read-only: git archive into a scratch dir, no checkout, no pnpm, no Docker. "Observed" = run against a private scratch PostgreSQL 16 cluster with migrations 0001-0142 applied by psql, as the runtime login with the context settings the suite uses; "by reading" = not run. The suite itself and the 31 controls were not replayed.
Money: the packet's only money arithmetic is a bigint minor-unit equality (0141:171, :515, :531); no float, no rounding, nothing to place. Correct.

1. The same external object at the same revision can be imported into a second record — db/migrations/0141_connection_core.sql:445 before :446
   'unchanged' returns before the target comparison, which only runs for 'newer'.
   Observed: link C-1 -> record R1 (rank 1, digest D); connection_link_apply(C-1, record R2, rank 1, D) returns 'unchanged' with no error. Scenario: two pending items for one object under two idempotency keys (a new mapping revision queued before the first import linked); both workers write a record; the second gets 'unchanged' and commits R2 unlinked. That is "nothing twice" (claim 5, I1) broken silently.
   Fix: for any existing link, raise link.duplicateExternal when (entity_id, record_id) differs from the target, before the 'unchanged' return. Test + control.

2. The closed mapping check accepts on NULL — db/migrations/0142_connection_mappings.sql:47-53, :63
   Missing keys and NULL array elements make the disjuncts NULL, and NULL is treated as "no violation".
   Observed: rules [{"converter":"text"}] (no source, no target) -> accepted; [{"source":"a","converter":"text"}] -> accepted; target "f.secret" with fields ARRAY['f.name',NULL] -> accepted, also through connection_mapping_propose (revision 1 stored); the same target with ARRAY['f.name'] is correctly refused. rules NULL returns NULL so `IF NOT NULL` does not raise (the NOT NULL column then stops it, by accident).
   Claim 10 and control int1a-mapping-listed-targets do not hold for these inputs: a rule can reach a field the revision does not list, which also escapes the later staleness fence.
   Fix: `IF connection_mapping_rules_closed(...) IS NOT TRUE THEN raise`; require `r ? 'source'` and `r ? 'target'`; refuse `array_position(fields, NULL) IS NOT NULL`; wrap each disjunct so NULL counts as a violation. Subtests for each.

3. Link write skips the permission check when no principal is set — db/migrations/0141_connection_core.sql:434-437
   `c.service_principal IS DISTINCT FROM connection_principal()` is false when both are NULL, and NULL is every connection's default service principal. A runtime session with tenant and environment set and an empty principal then skips connection_guard entirely.
   Observed: runtime login, principal '', company A's active connection: connection_link_apply(... invocation X) returned 'unchanged' for an existing link, raised link.staleRevision for a lower rank (a read oracle on A's links), and returned 'new' for a fresh external id (the row is then held only by the deferred same-transaction trigger). connection_list in the same session is refused with connection.denied, so the wall is inconsistent. connection_row also runs (row lock, notFound vs notActive) before any authorization.
   Fix: take the service-principal branch only when `c.service_principal IS NOT NULL AND c.service_principal = connection_principal()`; otherwise guard 'manage' first. Add a subtest (empty principal refused) and a control.
   Context: ADR-0080:70-71 already files "the runtime can assert another principal" under sign-in item 1, so this is a hole in the packet's own wall (claim 2), not a new trust boundary; it is still one line to close.

4. A finished run is not final, and an empty run is "complete" — 0141:545-568, :528-535
   connection_item_put never checks that the run is still running or that it belongs to the same connection (the foreign key binds company only).
   Observed: run_open -> run_finish = 'complete' with zero pairs and zero items; then item_put with that run id stores a 'pending' item; run_finish still answers 'complete'. Claim 7 ("complete only when ... no item of the run is pending") is false after the fact. By reading: an item of connection X can be attached to connection Y's run in the same company.
   Fix: in item_put, when scope_run is given, lock the run and require status 'running' and r.connection_id = c.connection_id. Decide and state whether an import run with no reconciliation pair may complete (design 3.6 says a money run needs its pairs). Control the items half of the gate (:532-534), which has none today.

5. "One provider account, one company" can be bypassed by letter case and squatted across tenants — 0141:30, :42-43, :284-297
   (a) account_ref allows upper case and the unique index is case-sensitive. Observed: 'Realm-X' active in company A, then 'realm-x' added as a second connection. Shop domains are case-insensitive, so one shop can feed two companies (claim 4, ADR-0093:260).
   (b) A draft row reserves the account platform-wide with no proof of ownership, and company_id is not checked against anything. Observed: a tenant T2 manager with a tenant-wide membership added a draft for 'victim-realm' on a made-up company uuid; tenant T1's real add then failed with connection.accountTaken. Any tenant can block another tenant's QuickBooks realm or Shopify shop, and the refusal tells any tenant that an account is connected somewhere.
   Fix: index on (connector_id, lower(account_ref)) or a lower-case CHECK. For squatting: a draft must not reserve; the reservation belongs to the step that proves the account (the OAuth callback, INT-5) and activation today needs no proof (finding 10), so until then say in the record that the block is demo-only, or make activation require the proof. Test the case rule now.

6. Confirming an older revision silently rolls the mapping head back — 0142:77-91, :104
   Head is the latest confirmation by sequence, and confirm accepts any revision.
   Observed: propose rev 1 and rev 2, confirm 2, then confirm 1 -> connection_mapping_head returns revision 1 (the old rules). Runs then use rules a person already replaced. Neither propose nor confirm refuses a revoked connection (by reading).
   Fix: refuse a confirmation whose revision is below the current head's for that (connection, kind, target) unless an explicit roll-back function is added; or order the head by revision. Test + control (silent wrong-mapping import).

7. An inbound item with no revision rank re-queues an already imported object — 0141:402-406, :553-560
   With incoming_rank NULL the verdict falls through to 'newer'.
   Observed: item_put for linked object C-1 with rank NULL -> state 'pending' (not skipped). Link-first (claim 5) does not hold for a connector object that carries no revision.
   Fix: for inbound items with an external id require rank and digest NOT NULL (refuse 22023), or treat NULL rank on an existing link as held.

8. Silent-harm rules with no expected-red control — test/evidence/INT-1a.expected-red.json
   Mechanics are sound (31 unique names, each original occurs exactly once, every kill name exists). Missing: link uniqueness in both directions (design section 8, first row; test at connection-core.test.ts:473); the equal-rank/different-digest conflict (no test either: link.revisionConflict never appears in the suite); the pending/held items half of run_finish (0141:532-534; tested at connection-core.test.ts:843-854, uncontrolled); the worker-only secret read (the 'worker' branch of connection_guard at 0141:252-254 is in-function, so it is classifiable, unlike the GRANT the record cites). Findings 1-7 each need one too (finding numbers as renumbered here).

9. The record is unfinished and two of its counts are wrong — docs/execution/packets/INT-1a.md
   - Gates lines read literally "Schema snapshots: SNAPSHOT_LINE" and "UNIT_LINE" (:40-41).
   - db/schema.snapshot.json is not in the diff and names no connection table, so check:schema (.github/workflows/ci.yml:713-715, PostgreSQL shard 1) will not match as committed (by reading; not run). The lane still owes the snapshot fetch from CI (evidence-on-demand CI-9). The fresh-tenant replay snapshot is also unchanged; preflight treats that one as a warning.
   - The record names the OWNER-DECISIONS-2026-12-11 amendment as 0142's merge gate; that branch is not yet an ancestor of origin/packet/TRAIN-3.
   - Claim 2 says "31 granted, 9 internal"; the migrations create 36 functions: 28 granted (25 in 0141, 3 in 0142) and 8 internal. Claim 1's "0141 adds fifteen ... and 0142 two" lists 13 + 2 = 15 in total.
   - CI tier is still "full (pending)"; AGENTS.md section 5 makes that ineligible to queue.
   Shard postgres-77 (300 + 40 = 340 s of 480), 44 subtests, release lineage +1 entry with no removed lines, and the empty module mount all check out. The TRAIN-3.md hunk is base drift, not this packet.

10. Lower, by reading
   - connections.enabled_by (0141:33) is never written and draft -> active needs only 'manage' (0141:300-314). ADR-0080 "Who can connect a company" says connecting an account consumes a proof outside the demo. Either wire the proof into connection_set_status or record in the packet that activation is demo-only until SIGNIN-1 2b.
   - company_id has no foreign key or existence check on any connection table (see 5b).
   - The same-transaction trigger (0141:464-473) matches the change document on tenant, environment, invocation and record only; change documents carry no company, so company binding of an import link rests on the caller.

For the owner
The storage for connections is the right shape, but the building blocks that stop double imports and unapproved mappings have gaps: the same customer or order can be brought in twice, a mapping rule can reach a field it was never approved for, and one business can block another's QuickBooks or Shopify account from being connected.
Nothing here reaches a real business yet (no one can add a connection), so this is a fix-before-merge, not an incident; the paperwork also still has blank lines and the stored database picture has not been refreshed yet.

NOT VERIFIED: the suite (44/44) and the 31 controls were not replayed; typecheck/eslint/arch tests not run; OWNER-DECISIONS-2026-12-11 amendment text not read (it must be on the train before 0142 merges); ADR-0093:260 read only through the design read's citation.

## Orchestrator ruling (2026-12-11)
FIX: all ten findings; 1-6 are observed production defects. (3) Blocking, permissions: link_apply runs the permission guard on every call and refuses when no principal is bound; it never skips. (1) Check the target before returning 'unchanged': one external object links to one record. (2) The closed mapping check refuses NULLs: every CHECK and IN list is written to be NULL-safe. (4) A finished run is final: item_put refuses on a complete run or another connection's run; an empty run completes only through the declared path. (5) Account-once compares case-folded; a draft blocks a realm only within its own tenant and real company. (6) Confirming an older revision never moves the head backwards. (7) A NULL revision rank on an already-linked object is skipped, per the design. (8) The listed controls. (9) Finish the record: no placeholders, regenerate the schema snapshot, real counts. (10) Write enabled_by; activation needs the ADR-0080 proof; check company_id; the import-link trigger binds company. Reviewer: Fable 5.2 (Critical; Mythos unavailable until Dec 15).
