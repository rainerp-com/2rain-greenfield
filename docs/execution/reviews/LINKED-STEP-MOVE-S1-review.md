VERDICT: FIX (production items 1-4 before merge; 5-8 small, same round; controls C1, C2 and C12 owed before "same rules as by hand" can be called pinned)

Read-only critical code review of packet LINKED-STEP-MOVE-S1, tip 0a592f39b, base origin/main 506750fd6.
Nothing was run (no pnpm, no PostgreSQL, CI not awaited). Nothing edited. Read by archive of both commits and file diff.
R = packages/postgres-provider/src/linked-step-runner.ts, I = .../module-runtime-interpreter.ts,
G = packages/runtime/src/semantic-operation-gateway.ts, T = .../trust/postgres-trust-service.ts,
M = db/migrations/0141_linked_move_runs.sql. Line numbers are on the packet tip.

Read in full: M, the diffs of R, I, G, T, canonical-model/linked-step.ts, compiler (linked-step-admission.ts, documents.ts,
compiler.ts), apply/linked-step.ts, render.ts, both web files, release-verification-service.ts, serving-gateways.ts, the
rung files, the expected-red file, the packet record, the amended note, the design read, the fixture helper, and of the
PostgreSQL tests M-T1, M-T9 and M-T6 to the end, plus the architecture test. On main, the functions the findings rest
on: 0070, 0075, 0050 (booking_endpoint, booking_require_permission), 0127 (contact_decision_edge), current-policy.ts,
request-context.ts, record-writer-transaction.ts.
Not read: schema snapshot, ci.yml / run-matrix.sh / the architecture-test diffs, M-T3 to M-T5, the unit tests other
than the architecture test (by name only).
No recorded PostgreSQL run backs the packet: the record's Gates section points to "the record's final gates line",
and the record has no such line. Every "sound" below is by reading.

====================================================================
A. PRODUCTION DEFECTS
====================================================================

1. Catch-all around B's move turns a deadlock (and any bug) into a business refusal, and loses the retry.  [FIX]
   R:733-747 (the try around hooks.run in runLinkedMove). Every error that is not already a LinkedStepRefusalError is
   re-raised as LinkedStepRefusalError(refusalForMoveCode(code)), default `refused`.
   - Deadlock: a 40P01 raised while B's body waits (B's row, B's parents, a totalled parent) reaches the catch through
     translateModuleProviderError (I:13787 maps 40P01 only when `progress` is true; here it is false) as
     MODULE_PROVIDER_FAILURE with the sqlstate kept in providerMetadata (I:13947-13961). The runner wraps it.
     withIdempotentTransaction retries only when the error carries sqlstate 40P01 in providerMetadata or `code`
     (request-context.ts:76-89); the wrapper has code MODULE_LINKED_STEP_REFUSED and no providerMetadata. So the
     retry the note relies on (§5 last line) never happens for a deadlock inside the step.
     Scenario: Sam completes delivery DW-33 while someone saves an edit on RO-104 that takes locks in the other order.
     PostgreSQL picks Sam's transaction as the victim during B's UPDATE. By hand this is retried once and succeeds.
     Through the step Sam reads "RO-104 can't be moved to Out right now; send it out on the rental order to see why",
     and nothing is wrong with the order.
   - Same catch: a TypeError or any programming error inside #runLinkedMove becomes `refused` with engineCode
     'linkedStep.move'. A bug is reported to the person as a business rule.
   - 40001 has the same shape.
   Fix: rethrow unchanged unless the error is a logical module refusal (a ModuleRuntimeInterpreterError with no
   provider sqlstate); never wrap 40P01 / 40001. Add a unit test on the mapping.

2. B's transition occurrence is recorded under A's action, and B's own event carries no occurrence.  [FIX or pin]
   The trust service sets north_star.creation_action to A's operation for the whole transaction (T:278-281). The
   step never changes it. B's move calls recordTransitions (I:6513), and north_star_internal.record_transitions
   writes the occurrence with action_id = that setting (0075:51, 0075:62-75). So the row for "RO-104 moved Reserved
   -> Out" says action = Complete (the delivery's move), not Send out.
   Then: A's outbox insert fires seal_record_creations (0070:74-87), which batches every occurrence of this
   transaction, request and action, so A's and B's occurrences are both batched under A's outbox row and event,
   and the setting becomes 'sealed'. B's child outbox insert (T:314-323) has action Send out, which is not the
   setting, so the trigger returns without a batch.
   By hand: the occurrence names Send out and is batched under Send out's own outbox row and event.
   Note §7 claims B's audit is "as a manual press would leave it" and that a workflow on "Rental order moved to
   Out" "runs as today". The first is false for the occurrence. The second I did not trace (the worker that
   resolves occurrences); no test in the packet starts a recordTransitioned workflow on B.
   Scenario if a consumer keys on the action: the owner has a workflow "when a Rental order is sent out, email the
   customer". Sam completes the delivery. The occurrence the worker sees is a Rental order transition whose
   action is the delivery's Complete, attached to the delivery's event.
   Fix: either write B's occurrence and batch under B's action (set the action around B's body and seal per
   command), or state the deviation in §7 and add a PostgreSQL scene that a recordTransitioned workflow on B
   starts exactly once after a stepped confirm (C12).

3. B's permission decision at confirm is not made on the write's connection (note §3.3 says it must be).  [FIX]
   R:719-727 calls request.authorizeLinkedMove directly; the hook wiring at I:2453-2467 passes it through unwrapped.
   Note §3.3: "The interpreter calls it inside A's transaction through withRecordCompanyPolicyClient (I:1436-1441
   pattern)". By hand the move's own decision is wrapped (I:2665-2670, comment "G16 N2: decided on this write's
   locked client, so an update never holds one connection while waiting for a second"). Unwrapped,
   PostgresCurrentPolicyGateway.authorize finds no held client (current-policy.ts:208-212) and opens its own
   transaction on the pool (current-policy.ts:255-259) while A's transaction holds A's row, the epoch lock and, on
   the already-moved branch, B's row.
   Traced: the fallback recordWriterPolicyClient (record-writer-transaction.ts:159-167) returns a client only
   inside a held writer (a job or import); a person's page write goes through withIdempotentTransaction (:180-190)
   and has none. So the second connection is real for a confirm.
   Scenario: pool of N connections, N people confirm stepped moves at once. Each holds one connection and waits for
   a second for B's two decisions (boundary and permission). None can proceed until a timeout.
   This is liveness, not authority: the epoch lock is taken first (R:717) and the decision must equal that epoch, so
   I see no way to move B under a stale decision. Main already has one unwrapped decision inside a write
   (authorizeResolvedOverride, I:1994-2010); this is a second instance, and the note forbade it.
   Fix: wrap the call in withRecordCompanyPolicyClient(this.pool, client, request.context, ...) in the hook.

4. Amendment 14 is not implemented: a refused Send out leaves nothing findable on A.  [FIX]
   The refusal now carries operationId and message in details (R:56-66), but the non-accepted attempt is written by
   G:2190-2203 -> G:2209-2231 -> I:1042-1073 with failureCode = stableFailureCode(error) only, which is
   'MODULE_LINKED_STEP_REFUSED' for every reason. Neither function is touched by the packet. stepId, the step reason
   and B's operation are not in the attempt's metadata. Note §4 "Evidence of a refusal" and the §12 map both say this
   is folded; the packet record does not list it as not built.
   Scenario: an owner asks why deliveries could not be completed on Tuesday. A's attempts all read
   MODULE_LINKED_STEP_REFUSED; nothing says which were rule refusals on RO-104 and which were stale reviews.

5. platform.record_linked_move_run trusts every argument.  [small]
   M:46-56. It checks only that a principal is set and human_id is not null. The S1 sibling derives who and when
   from the booking's own history (0132:123-144). Any caller with the runtime role can write a row saying person X
   moved record B from record A through operation O, for any ids, with a b_change_document_id that does not exist.
   It grants nothing, and linked_move_runs_for prints these rows on B's page with the staff display name.
   Fix: require human_id = north_star.principal_id. (The change document cannot be checked here: it is written after
   the mutate callback, T:300-324.)

6. platform.linked_move_runs_for drops history when the release changes.  [small]
   M:79-84. A run is skipped when its b_operation is not a transitionStateEffect in the release passed in, or its
   read-back query is not active. After the owner renames or removes Send out, or changes its read-back, every
   earlier "Send out by Sam, from Delivery DW-33" line disappears from RO-104's page, silently. The rows stay.
   Fix: decide B's read from B's record type rather than from the stored operation id, or say in the note that the
   block shows runs of current moves only.

7. B's child invocation records A's input digest.  [small]
   I:2785-2796 builds B's derived request with inputDigest: parent.inputDigest; acceptedCommand (I:2874-2885) puts it
   in B's evidence. B's input is {recordId: B, expectedRevision}. The trust check for a child (T:300-312) compares
   action, release, content hash, correlation, channel and invocation id, not the digest. B's invocation therefore
   claims an input it did not have. Compute the digest of B's own input.

8. The writer gets B's live revision, not the reviewed one.  [small]
   R:718 builds `input = {recordId, expectedRevision: b.revision}` and R:732 passes b.revision to hooks.run. Note
   §3.4 says expectedRevision is the reviewed targetRevision. Today the two are equal because of the compare at
   R:712, so nothing is wrong; but the compare is then the only fence. Passing reviewed.targetRevision makes B's
   own writer refuse a changed B as well (MODULE_REVISION_CONFLICT -> `stale`).

====================================================================
B. CHECKED AGAINST THE BY-HAND PRESS
====================================================================

Sound by reading, with the limits stated:
- Guard read set (amendment 1a). Not new Set(): I:2819-2828 calls #authorizeValidationReads with B's derived request
  (so validationBindingsFor uses B's definition, I:2912), B's company, under withRecordCompanyPolicyClient; each
  decision must equal request.policyVersion (I:2949-2951, 2968-2971), which is A's decision epoch. Passed to
  prepareMutationOnClient at I:2848. Same shape as the by-hand deferred path I:2673-2685.
- Parent guards (1b). I:2792 passes the parent's list, which is parentGuardsFromCatalog(operationCatalog) (G:2079),
  catalog-wide, the list a by-hand press of B gets. executeMutationOnClient applies it for a move (I:5762-5770).
- Gateway admission (1c). #linkedMoveTargets (G:1490-1531) repeats lifecycle active, precondition admission and the
  read-back admission of G:1831-1925. A failed target is left out and the runner refuses (`refused`, the first
  throw in runLinkedMove, about R:679-680).
- Body order. #runLinkedMove (I:2774-2900) against the by-hand closure (I:2011-2430): parse, storage contract, read
  set, module role, lockTotalledParents, prepare (with #quantityGrant, #boundWriteInvariants, aggregate authorizer),
  executeMutationOnClient, validateSelectionSources, translateModuleProviderError. The by-hand steps left out act on
  a patch or a create; the patch is asserted empty (I:2803-2808). dateTimeStorageDisagreement (I:1962-1972) is left
  out; it is a property of the release and storage, and A's own body ran it in this transaction.
- Permission. G:1538-1587: boundary over B's input, B's permission over {legalEntityId}, both ALLOW, both at A's
  epoch; only for an operation a step of this move names. Same inputs as G:1782-1793 and G:2022-2032 / 2109-2114.
  The by-hand press of a record move makes no separate read-back decision, so none is missing.
- Company (amendment 4). R:703-710: null on either side or a difference is `unavailable`, before the writer; then
  editCompany = B's company in the pinned UPDATE. See C3: the stored link cannot name a B in another company.
- Epoch (8a). R:717, lock then compare, before the decision.
- Keys (amendment 9). B's ids are minted in the closure (I:2876-2882). B's outbox deduplication key is
  principal:hash:release:operation:idempotency key (I:5470-5476); the operation differs from A's, so it does not
  collide although B's request carries A's key. Invocations are unique by invocation id (0006:63-73 as far as read).
- One transaction, raise on refusal. Every branch of runLinkedMove throws; the join insert failing throws
  (R:749-770); the child evidence failing throws (T:300-312). I found no path that returns after a refusal.
- Double move. Same key: receipt returned before mutate (T:226-260). Two deliveries on one order at once: the second
  waits on B's row in prepare, then sees the new revision -> `stale`. Same token, new key: A's revision moved.
  Deadlock retry reruns the whole closure with fresh ids (but see item 1).
- Booking start guard (0137). A trigger on booking_commitments. S1a runs no hand-over with a move (max(1), amendment
  17), so the step never reaches it; nothing to compare in this slice. It becomes a real question in MOVE-S1b.
- Decide door (6). Compiler both ways (linked-step-admission.ts M10; documents.ts:366-368) and the definer
  (M:112-113). The rest of contact_decision_edge is byte-identical to 0127:99-133.

Differences from the by-hand press that remain:
- Items 1, 2 and 3 above.
- Amendment 1 asked for one extracted body used by both paths; the amended note chose a composed private method.
  That is the note's decision, but the two bodies can now drift: a check added later to the by-hand closure does
  not reach #runLinkedMove, and the architecture test (test/unit/linked-step-move.test.ts:424-455) only checks that
  eleven names appear in order in the source text.
- Runtime does not re-check the compile exclusions on B's definition (progress, the 0127 keys). #runLinkedMove
  ignores request.definition.progress. Compile-only defence; a one-line refusal in #linkedMoveTargets would make it
  two fences. Not a defect today.

====================================================================
C. AMENDMENTS 1-17: STATUS
====================================================================

 1  Implemented in production (see B). Behavioural pin missing for 1a and 1b (C1, C2).
 2  Implemented: M7, M8, M9, line moves (linked-step-admission.ts), M2-M4 (linkableMove). Controls only for M2, M7, M10.
 3  Implemented (G:1260-1313 second eligibility call; G:1538-1587 inputs).
 4  Compare implemented. No control; the record's reason holds on the compiler I read (C3). The note still lists it.
 5  Implemented (G:1316-1364). The read-back query's own row filter is not evaluated; permission level only.
 6  Implemented, compiler and definer, plus the capability edge.
 7  Implemented by the runner's FOR SHARE (R:694-702), not in the definer; the note says why. Control present.
 8  8a implemented, no control (declared). 8b: the sentence is added to every move step, not only when a rule on A
    reads B (render.ts).
 9  Implemented (see B, Keys).
10  Implemented as M11 (compile refusal).
11  Reasons and details.message implemented. The prefix "RO-104 can't be sent out: " is NOT (see F).
12  Default row implemented, but too wide (item 1).
13  Implemented (linked-step-review.ts wrongState line).
14  NOT implemented (item 4).
15  Partly: 12 controls. Not built against the note's list: -epoch-lock, -company (C3: not buildable), the read-set
    test M-T13, M-T14 as a PostgreSQL scene. Found-by-link declared not built, as decided.
16  Implemented: linkedCommands, no public writer; no who/when on already-moved. B's occurrence is not as by hand
    (item 2).
17  Implemented: CompiledLinkedSteps and ReviewedLinkedSteps stay max(1).

====================================================================
D. MIGRATION
====================================================================

- Number 0138 collides with SIGN-SLOT-CUSTOMIZE-S2's 0138 (and the record says LINKED-STEP-S2 too). Orchestrator
  renumbers. When renumbering, seven control entries name the file by path and will fail "original not found"
  otherwise: linked-move-decide-edge in LINKED-STEP-MOVE-S1.expected-red.json and the six x14-edge-* entries in
  X14-CUSTOMER-LINKS-S3.expected-red.json (re-pointed from 0127 to 0138 by this packet).
- If the other 0138, or any migration that lands between, also re-declares platform.contact_decision_edge, the later
  CREATE OR REPLACE silently drops the other's clause. Check before ordering.
- Rung 106 collides as the record says.
- Table: RLS enabled and forced, no policy, no grant, REVOKE from PUBLIC; reached only through the two definers.
  Same pattern as linked_step_runs (0132:115-117). Not verified here: that the migration owner bypasses forced RLS
  (it must, or 0132 would already fail).
- Definers: SECURITY DEFINER, search_path = pg_catalog, pg_temp, EXECUTE to north_star_runtime only. Parameter names
  equal column names in record_linked_move_run; in INSERT ... VALUES they resolve to the parameters (0132 does the
  same). contact_decision_edge keeps SECURITY INVOKER and its 0127 grants (CREATE OR REPLACE keeps the ACL).
- CHECK (outcome='moved') = (b_change_document_id IS NOT NULL): correct. No foreign key to the change document; it
  cannot have one (written later in the transaction).
- step_id pattern admits the `.move` suffix.
- linked_move_runs_for: `EXCEPTION WHEN raise_exception OR no_data_found OR too_many_rows THEN CONTINUE` (M:87) is a
  catch-all over every RAISE inside booking_endpoint and booking_require_permission; an unexpected failure there
  shows as "no runs". `staff text` is declared and unused.
- linked_move_runs_for works for a record type that is not a booking endpoint, by reading: booking_endpoint
  (0050:214-233) needs only an active storage entity and a live row; booking_require_permission (0050:235-245)
  matches (permission, resource) grants. It is exercised once (M-T1, test lines 272-280), on a B that is also a
  booking owner in the fixture. Whether a read-back query's permission is granted on resource = the entity id for
  every Customize type I did not check; if not, M:87 hides it as an empty block.
- Items 5 and 6 above.

====================================================================
E. CONTROLS AND TESTS
====================================================================

Dropped bound parameters (42P18): none found. No mutant in the packet's file, and none of the six re-pointed x14
entries, removes SQL that carries a $n; the SQL mutants replace a clause with `false` or add `AND false`.

One line per control:
- linked-move-atomic: right reason. M-T6's rule is a Customize validation refused in the interpreter
  (MODULE_TRANSITION_GUARD_REFUSED, I:4961), not a database RAISE, so the transaction is alive when the mutant
  returns and the half state commits.
- linked-move-permission: turns red; see C6.
- linked-move-own-rules: uncertain; see C4.
- linked-move-reviewed-revision: turns red. The runner passes B's live revision to the writer (item 8), so with the
  compare dropped the edited visit moves and M-T4b misses its rejection.
- linked-move-reviewed-outcome: turns red; the already-moved branch runs no writer, so nothing else catches it.
- linked-move-already-lock: turns red; see C5 for the message.
- linked-move-audit-b: turns red. M-T1 looks the change document up by the join row's b_change_document_id (test
  lines 234-238).
- linked-move-parent-guards: source-text only; see C2.
- linked-move-progress, -approval-refused, -decide-door: compile mutants, well formed; killed by sentences in unit
  tests I read by name only.
- linked-move-decide-edge: turns red; see C7.

C1. Amendment 1a, the first thing this review was asked to check, has no behavioural test.  [owed]
    The record files M-T13 as owed. The only pin is the source-text test: `this.#authorizeValidationReads(` appears.
    A mutant that still calls it and passes `new Set()` to prepareMutationOnClient (I:2848) passes every test in the
    packet. linked-move-own-rules does not cover it: it removes the whole rule projection.
C2. Amendment 1b: linked-move-parent-guards is killed by a regular expression on the source
    (/parentGuards: parent\.parentGuards/). No scene has a B with a parent. A mutant that keeps the line and filters
    the list elsewhere survives. M-T14 is filed as owed.
C3. Amendment 4: no control is owed. The compiler admits a step only when the link's foreign key includes the
    source's and the target's company columns (linked-step-admission.ts:194-208), so a stored link cannot name a B
    in another company and the compare at R:703-710 cannot fire on a company difference. A control would not be
    killable. Note §3.4 and §10 still present it as a control and a live check; align the note. (The design read
    did not have this fact.)
C4. linked-move-own-rules: the mutant hands B's run a spread copy of the view with projections.formulaRule
    undefined. The readers I found tolerate undefined (I:2908-2910, I:4758-4759). But views are checked by identity
    (request-runtime-view.ts:441, :902-905), and a spread copy is not an issued view. If anything on B's path calls
    an asserting accessor (trustedContextForRequestRuntimeView and others), the mutant dies on an integrity error,
    item 1's catch-all turns it into `refused`, and M-T6 fails on the reason, not with "Missing expected
    rejection". Not run; check the kill message. A mutant that passes an empty rule list is safer.
C5. linked-move-already-lock (M-T10): `waited` is a 1.5 s timer. On a slow runner the mutant may not have settled in
    1.5 s; the test is then still red, but with "Missing expected rejection", not the recorded message.
C6. linked-move-permission (M-T7): the test accepts `permission` or `tryAgain`. The mutant is still killed (after the
    revoke A's own decision is at the new epoch, so the step reaches the DENY). The `tryAgain` allowance is never
    needed and hides a regression where a plain DENY surfaces as "try again".
C7. linked-move-decide-edge mutates only `move ? 'linkedSteps'`. The second arm (operation effect, M:113) has no
    control and no test; M-T15 feeds the authored definition, where only the first arm can fire.
C8. No compile control for M3, M8, M9, M11 or the line-move refusal (amendment 2: "a compile control per exclusion").
C9. Epoch lock: no control, declared. The stated reason holds for a policy change before B's decision. The lock is
    what holds the epoch from the decision to commit; nothing tests that.
C10. No test that a deadlock or a non-refusal error inside the step is not reported as `refused` (item 1).
C11. M-T2 and M-T8 are absent because S1a has no hand-over with a move; correct for this slice.
C12. No scene starts a recordTransitioned workflow on B after a stepped confirm (item 2). Note §7 claims it runs.

====================================================================
F. WORDING AND SMALL THINGS
====================================================================

- Rule refusal at confirm (apps/web/src/surface-runtime.ts:3163-3164) shows the rule's sentence alone. Amendment 11
  and note §4 want it prefixed with the record ("RO-104 can't be sent out: ..."). On the delivery's page a sentence
  such as "A driver note is needed to send out." does not say it is about the order.
- Confirm-time `refused`, `permission`, `unavailable`: the page passes no sentence (surface-runtime.ts:3157-3165) and
  reviews again. For `refused` (for example a closed parent) the fresh review can show "This will also move ..." and
  the button again, with no reason. The §4 sentence exists only for a review line. I did not open showMoveReview;
  check what the person sees.
- R:558-563 raises the kind mismatch as `stale` with engineCode 'booking.approvalRequired'; nothing about a booking.
- linkedStepLine maps `wrongState` and `rule` to "could not be handed over" (linked-step-review.ts:82-84).
  Unreachable for a hand-over; harmless.
- State names are derived from the state id (stateLabelFromId), not the label; the record says so. A renamed state
  shows its old slug.
- surface-runtime.ts readLinkedMoveRuns is wrapped in `catch { moves = [] }`: a failing read shows as no history.
- Note §10 still lists -epoch-lock and -company as controls; align the note with what was built.
- Packet record: the Gates section has no result line; add the run or say it was not run.
- M:43-45 comment says "nothing here grants"; true, but see item 5.
