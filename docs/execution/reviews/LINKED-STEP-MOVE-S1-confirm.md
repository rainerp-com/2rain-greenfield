VERDICT: MERGE (fix round 1 closes production items 1-8; no new production defect found. One thing is NOT as the record says: the review's controls C1, C2 and C12 are not built -- the manifest's "C1/C2/C12" are three other controls. Not a merge blocker by the first review's own wording; first follow-up below.)

Read-only confirm read of packet LINKED-STEP-MOVE-S1 at 86ce225d3 (green full CI 48634716137), fix round 1 = code 986501780, control manifest 4264211f8.
Nothing was run except three read-only scripts (two counts, one text compare); no pnpm, no PostgreSQL, no checkout. Trees read by git archive (tip 86ce225d3, pre-fix 0a592f39b, origin/main aae9fe1a0).
Everything below is by reading, plus CI green for the happy shapes (M-T1, M-T6, M-T16 and the unit scenes run there).
R = packages/postgres-provider/src/linked-step-runner.ts, I = .../module-runtime-interpreter.ts, G = packages/runtime/src/semantic-operation-gateway.ts,
T = .../trust/postgres-trust-service.ts, M = db/migrations/0141_linked_move_runs.sql, A = packages/compiler/src/linked-step-admission.ts. Line numbers are on 86ce225d3.
Not read: schema snapshot, web files, the other compiler files and canonical-model/linked-step.ts (unchanged by the fix round), the evidence runs themselves (48555204260, 48568980013 taken from the record).

====================================================================
1. FIX ITEMS 1-8
====================================================================

1. CLOSED. R:333-356 refusalForMoveCode is now an allowlist and returns null for anything else; R:752-765 rethrows the error unchanged when it is null.
   - 40P01 / 40001 in B's body leave translateModuleProviderError(..., false) (I:2929-2936) as MODULE_PROVIDER_FAILURE with providerMetadata.sqlstate
     (I:14108-14121); not in the list, so it reaches request-context.ts:76-89 unchanged. That retry is for 40P01 only (:87), once; 40001 propagates
     as a fault, exactly as it does by hand. The linked-step section of the interpreter (I:2444-2515) is outside the by-hand try/catch, so nothing
     re-wraps it on the way.
   - A raw pg error in the runner's own reads, the epoch lock or the join insert is not caught (R:782-786 maps only P0001 'booking.'/'linkedStep.' messages).
   - TypeError / unknown code propagates. Unit test "fix round 1 item 1" (test/unit/linked-step-move.test.ts:523-555) pins deadlock, 40001, a bug, and one declared code.
   - Checked what fell out of the old catch-all: the only LINE_STOCK_ codes that exist are the two listed. Logical by-hand refusals of a move that are
     NOT in the list now surface as their own code instead of `refused`: MODULE_RELATION_VIOLATION (B's parent archived, I:6411-6416),
     MODULE_RELATION_TARGET_NOT_FOUND (I:6345-6349, 6405-6409), MODULE_RELATION_UNSUPPORTED, MODULE_LINE_MAXIMUM_EXCEEDED (not reachable for a move).
     A still rolls back; the person sees B's by-hand message on A's page and A's attempt has no step trace. Follow-up F4, not a defect.

2. CLOSED (first option of the review). I:2852-2869 reads the parent action, refuses if absent or 'sealed', sets north_star.creation_action to B's
   operation before B's body; I:2939-2942 restores A's. T:314-319 sets it to the child's action before the child's evidence, so B's outbox row seals B's
   batch (0070:74-87 batches by xid, request, action).
   Walked: A's body -> occurrence(A); B's body -> occurrence(B); restore A; record_linked_move_run reads A (M:65, refuses 'sealed'); A's outbox ->
   batch(A), 'sealed'; set B; B's outbox -> batch(B), 'sealed'. Already-moved: no B occurrence, no child, as before. A progress afterReceipt runs
   with 'sealed', as by hand. A throw inside B's body leaves the setting at B, but every such path raises and the transaction rolls back
   (set_config is transaction-local, so the deadlock retry starts clean).
   Pinned by M-T1 (test/postgres/linked-step-move.test.ts:291-292: B's occurrence joined to its batch under B's action) and the architecture test (:697-701).
   No other reader of creation_action is on B's path: 0099/0100/0101/0104/0117/0127 are stock-document, capability or definer paths, and a target
   move that books, posts, stages, holds custody or binds stock is refused at compile (A:21-28, 92-102).

3. CLOSED. R:740-745 makes the decision through hooks.onWriteClient; I:2468-2474 is withRecordCompanyPolicyClient(this.pool, client, request.context, decide).
   Both decisions inside G:1543-1592 go through authorizeCurrentPolicy(view, ...); the context is the view's issued context
   (request-runtime-view.ts:916-927, 1142-1152), the same object as request.context (G:2067), so current-policy.ts:208-212 resolves the held client
   for both. Same mechanism as the by-hand decision. The call is outside the module role. The unit scene shows order only (see F5).

4. CLOSED. G:3879-3913 linkedStepFailureDetails (fixed keys, each value pattern-checked); G:2208 passes it; G:2223-2230 and G:737-741 carry it;
   I:1055-1061 writes it as INTERNAL metadata after operationId/requestKind (the four keys cannot override those). Pinned by M-T6 (:424-433) and the unit test (:575-593).
   stableFailureCode stays MODULE_LINKED_STEP_REFUSED; the reason is now in metadata.linkedStepReason.

5. CLOSED, and beyond what was asked. M:58-104: human = north_star.principal_id; A's operation = the governed write's action; step, B's operation,
   type and read derived from A's operation in the release, which must be the active pointer (M:71-72); A's and (iff moved) B's transition
   occurrences of this transaction, each under its own action (M:87-98); B live and in A's company. M:107-123: deferred constraint trigger checks the
   receipt (principal, release, action, key), A's change document and, when moved, B's change document under B's action in A's correlation and request.
   R:770-781 passes seven arguments, all referenced. Pinned by M-T16 (:440).
   Checked that the definer cannot refuse a confirm that pressing B by hand allows (it now gates every stepped confirm):
   - Both occurrences always exist: the writer records a transition whenever the type is company-owned (I:6547-6565), and admission requires both
     A's and B's types to be company-owned (A:194-208).
   - booking_endpoint on B (M:92-93, 0050:214-233) walks B's parent-scoped parents and needs each one live. A B with a parent is admissible (a line
     type whose header has no lifecycle; only header-guarded line moves are refused, A:103-112). But the canonical model requires every
     parent-scoped link to be required and archive-restrict (packages/canonical-model/src/normalize.ts:2287-2305), so the parent is never empty,
     and an archived parent refuses by hand too (I:6411-6416). No reachable shape where the step refuses and the hand press moves.
   - It hard-codes record_id / archived_at / legal_entity_id where the writer uses the type's own column names; same assumption as 0132 and the
     pre-fix linked_move_runs_for. Fine for Customize types; see F7.
   Checked that nothing can trip the deferred trigger early or on a path with no receipt: the only SET CONSTRAINTS ... IMMEDIATE is the held record
   writer (record-writer-transaction.ts:248-271), which a UI-only stepped move never uses; release verification only reviews a fresh record with an
   empty link (release-verification-service.ts:2679-2705) and never confirms, so the active-pointer check and the trigger cannot fail a verification.

6. CLOSED. M:27, 31, 35 store release_id, b_entity, b_read_permission; M:131-151 decides the read from the stored type and permission, no lookup of
   the operation in the current release. Pinned by M-T1 (:325, a retired operation is still shown).

7. CLOSED. I:2804-2812: B's own frozen input and digestOperationInput(input). Architecture test :694-696.

8. CLOSED. R:730-731 compares against reviewed.targetRevision; R:739 and R:751 hand that value to the decision input and the writer; the writer's own
   check is I:4596-4601 (MODULE_REVISION_CONFLICT -> stale). The -reviewed-revision control is re-pointed to drop both fences.

Asked properties, at the tip:
- Guards, guard reads, parent guards: #runLinkedMove (I:2793-2944) is unchanged in order from the reviewed tip except items 2 and 7; the by-hand
  closure (I:2011-2443) is untouched by the fix round and by the main merge (the merge's interpreter hunks are at I:3-8 and I:10179-10690, search key).
  Guard read set I:2842-2849 (B's definition, B's company, write client, A's epoch); parent guards I:2813 -> I:5793-5814.
- Permission on the write connection: item 3. Company: R:719-726 before the writer, editCompany I:2830, and again in the definer M:92-98.
- Booking start guard (0137): unchanged answer -- a trigger on booking_commitments, so it fires for any writer alike; a booking-bound move cannot be
  a target (A:21-28, 92-102), and S1a has one step (first review, amendment 17; not re-read).
- A and B together: every branch of runLinkedMove throws or returns after the join insert; the child evidence and the deferred trigger are in the
  same transaction; with the child evidence dropped the commit is now refused (audit-b control).
- No catch-all: item 1. The only catches left in the runner's move path are R:752-765 (allowlist) and R:782-786 (two message prefixes).
- Replay / retry: same key returns the receipt before mutate (T:226-260); the join key (request key, step) is a primary key (M:40); the deadlock
  retry reruns the whole closure in a new transaction with fresh ids.
- Cross-tenant / cross-company: all three definers key every read on the trusted tenant and environment; the trigger keys on NEW's tenant.
  One old pattern noted in F7.
- Definers: record_linked_move_run and linked_move_runs_for are SECURITY DEFINER, search_path = pg_catalog, pg_temp, REVOKE FROM PUBLIC, EXECUTE to
  north_star_runtime only (M:60, 103-104, 132, 152-153). linked_move_run_landed: definer, same search_path, REVOKE FROM PUBLIC, no grant (M:107-121).
  contact_decision_edge stays SECURITY INVOKER with its 0127 ACL.

====================================================================
2. CONTROLS
====================================================================

Counted by script at 86ce225d3: all 15 entries of LINKED-STEP-MOVE-S1.expected-red.json have `original` exactly once in the named file; none of
the originals or replacements carries a $n (so no 42P18); every kill name exists in its test file. The X14 entries (six re-pointed to 0138) also
count exactly once. On today's origin/main (aae9fe1a0, which has moved past the packet's merge base 1875077fb with LINK-SET-LATER-S1 in the
interpreter and gateway) none of the 14 non-migration originals occurs, so the merge adds no duplicate.

The record's four:
- linked-move-company: present. Mutant drops `b.company !== movedCompany`; the scene with B in c2 (unit :557-561) then runs B -> "Missing expected rejection". Right reason.
- linked-move-epoch-lock: present. Mutant drops the lock-and-compare line; first scene (:510-521) loses 'lockEpoch' from the call list, and the
  moved-epoch scene (:563-567) moves B because the scripted decision returns 'allow', not 'epoch' -> "Missing expected rejection". Right reason.
- linked-move-found-by-link: present. Mutant drops the id check; the scripted other B has the reviewed revision, company and state, so it is moved
  (:569-573) -> "Missing expected rejection". Right reason.
- linked-move-parent-guards: present, unchanged; still killed only by the source-text regex (:707).
- Re-declared: -reviewed-revision (both fences dropped; M-T4b) and -audit-b (now dies at commit; expected "semantic operation execution failed") are well formed.

The review's three -- NOT BUILT:
- Review C1 = a behavioural test of the guard read set (amendment 1a, M-T13). Absent. A mutant that still calls #authorizeValidationReads and
  hands prepareMutationOnClient an empty set (I:2887) passes every test.
- Review C2 = a scene with a parent-guarded B (amendment 1b, M-T14). Absent; the record's "Filed" section still lists both as owed.
- Review C12 = a recordTransitioned workflow on B starting once after a stepped confirm. Absent. Item 2 took the review's first option (B's
  occurrence and batch under B's action) and M-T1 pins the rows the worker joins, so the claim is now true at the data level; no scene runs the worker.
The record says "C1/C2/C12 read as ... company, epoch lock, found-by-link -- orchestrator to confirm". Not confirmed: they are different controls.
The manifest claims and unit test names carry the labels "C1", "C2", "C12" for the wrong things; fix the labels when the real ones are added.

====================================================================
3. MIGRATION
====================================================================

- Applies after 0137: 0137_booking_start_guard.sql is the highest migration on the packet base and on today's origin/main; 0138 uses only objects
  from 0050/0070/0075/0091/0127 and the trust tables.
- The only existing object it replaces is platform.contact_decision_edge. Compared by script, line by line: its body equals 0127:99-133 plus exactly
  the two linkedSteps lines (M:170-171), nothing missing; 0127 is still its only other definition on origin/main.
- Other open migrations, read from their branches: 0138_signature_slot_consent (SIGN-SLOT-CUSTOMIZE-S2 and -S3) creates signature_live_grant,
  consent_revision_floor, live_sign_invitation_count, drops and recreates signature_record_lines, replaces signature_staff_terms.
  0138_linked_step_return (LINKED-STEP-S2; the task called it 0139) creates booking_is_return, replaces booking_linked_state, record_linked_step_run,
  linked_step_runs_for, and alters two constraints on linked_step_runs. No object in common with this migration, in either direction; this one
  calls booking_projection, booking_endpoint and booking_require_permission, which neither of them touches. Any order works.
- At renumber: seven manifest entries name the file by path (linked-move-decide-edge, and X14-CUSTOMER-LINKS-S3 lines 151-241), plus
  db/schema.snapshot.json if it records the file name (not read). Nothing in ci.yml, run-matrix.sh or the architecture tests names the file.

====================================================================
4. FOLLOW-UPS (none blocks)
====================================================================

F1. Build the review's C1 (guard read set behaves as by hand: a rule on Send out reading a linked record; mutant passes an empty set), C2 (B with a
    parent, closed parent refuses) and C12 (workflow on "Visit moved to Out" starts exactly once after a stepped confirm). Relabel the manifest's three.
F2. Align the record: "Filed" still says M-T13/M-T14 owed (true) while the fix-round header reads as if C1/C2/C12 were delivered.
F3. linked-move-parent-guards is still a regex on the source; replace it when F1's parent scene exists.
F4. Declared-refusal list (R:333-356): decide whether MODULE_RELATION_VIOLATION and MODULE_RELATION_TARGET_NOT_FOUND (B's parent archived or gone)
    should be `refused` with the step trace. Today the person sees B's raw by-hand message on A and A's attempt carries no linkedStepId.
F5. No test shows B's decision uses the held client (the unit scene checks order with a scripted hook). A PostgreSQL scene with a pool of one would.
F6. No scene for a deadlock inside B's body being retried end to end (unit mapping only).
F7. booking_endpoint (0050:214-233) hard-codes the column names record_id, archived_at and legal_entity_id; if a record type with other column
    names ever becomes a linkable target, every stepped confirm on it refuses as unavailable (M:92-93) and its lines never show (M:143). It also
    finds B by record id without the company and takes the first row: in record_linked_move_run a second row with the same id in another company
    can only cause a refusal; in linked_move_runs_for it could check the read against the other company's row. Same pattern as 0132; needs a
    record id reused across companies. Pin the company in the lookup when the booking helpers are next touched.
F8. linked_move_runs_for shows a run under the read permission stored when it landed (item 6). If an owner later tightens the read-back query's
    permission, an old line (name of the person, A's id, the operation) stays visible under the old permission. Say so in the note or re-check the current one.
F9. Carried from the first review, still open: C4 (linked-move-own-rules hands B a spread copy of the view; since item 1 an integrity error there
    would propagate instead of becoming `refused`, so confirm its kill message is still "Missing expected rejection" in a run after 986501780 --
    the record does not say which nine controls run 48555204260 covered; a mutant passing an empty rule list is safer), C5 (1.5 s timer in M-T10),
    C6 (M-T7 accepts `tryAgain`), C7 (second arm of the Decide edge, M:171, has no control), C8 (compile controls for M3, M8, M9, M11, line
    moves), the catch-all at M:145 (a failing read shows as no runs), and section F wording (rule sentence without the record prefix; no sentence
    on confirm-time refused/permission/unavailable).
F10. At integration: origin/main has moved (LINK-SET-LATER-S1 in the interpreter and gateway). Re-run the exactly-once count after the merge and
    renumber per section 3.

## Orchestrator ruling (2026-12-10 23:20Z)
- MERGE. Pin for integration: tip `c5ab5d476` = green `86ce225d3` + a two-parent merge of main (#230) + the mechanical reader-rung renumber 106 -> 107 (`linked-step.ts`, the conformance fixture's rationale, a test title). The train renumbers again past DIVISION 107 and LINKED_STEP_RETURN 108, and its full CI is the run that covers the readers together. Migration `0141_linked_move_runs.sql` takes the next free number at its train (one migration per train).
- Correction to the record: its "Fix round 1" says C1/C2/C12 were built as the company / epoch-lock / found-by-link controls. They are not the review's C1, C2 and C12; those three controls are NOT built. Owed as the first follow-up (LINKED-STEP-TESTS-1, with LINKED-STEP-S2's open test gaps) before the hardening week; not a merge blocker per the first review's own wording.
