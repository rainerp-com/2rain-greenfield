# LINK-SET-LATER-S2 — Critical code review (Mythos 5.2)

```text
VERDICT: FIX  (1 production item, P1 below: the N4 closure now refuses sets it must allow. Fail-closed and not
live until S3 emits, so it is small, but it is a wrong refusal on a common shape and S3 builds on it. Everything
else you ranked first holds: N1 is fixed on every path, the count function does not leak or lock, grants are
minimal, the migration is in order. No design-level problem.)

Read-only critical read of origin/packet/LINK-SET-LATER-S2 tip feec64245, from git archive in
/tmp/claude-1000/mythos-work/lsl-s2 (base in lsl-s2-base).
SCOPE: I read 1f06352b8 .. feec64245 (21 files), not the three-dot diff you named. 1f06352b8 is the commit on the
S2 branch that merges main (#228) into S1's d386e745f; the three-dot form was refused by my sandbox. So the hand
edits inside that merge commit (S1's suite moving to shard 76, per its subject) were NOT reviewed.
S1 drift: the S1 tip 104c86596 is ahead of the merge base by its own main merge (f4568f8d3, same #228) and two
record-only commits (96c7de6b4, 104c86596). S2 has the #228 content through its own merge; it lacks S1's two
record updates, which will meet as a docs conflict or a clean merge when #230 lands first.
NOTHING WAS EXECUTED: no pnpm, no tests, no database, no checkout. Every finding is by reading; CI was not looked
at. Small read-only scripts were run over apps/web/release/app.authored.json and the canonical-model schema
sources (results quoted in P1, R1 and G4). A second reviewer read my draft and asked for P1 to be confirmed
against the compiled catalog and the link rules, and for four statements to be corrected; both are done below.
I = packages/postgres-provider/src/module-runtime-interpreter.ts
D = packages/postgres-provider/src/document-attachments.ts
M = db/migrations/0138_link_set_open_customer_links.sql
R = packages/canonical-model/src/link-set-dependents.ts
Line numbers are the branch tip.

------------------------------------------------------------------------
PRODUCTION
------------------------------------------------------------------------
P1 (FIX). N4 "every active get of the target type must allow" counts report queries as gets. I:2750-2764, 2772-2788.
    The filter is queryType 'get' + active + sourceEntityId. Built-in types carry read-model gets beside the
    record get, with other permissions and other company scoping. In the shipped app (app.authored.json):
      - legal_entity: legal_entity_get (legal_entity_read, no company scope), plus bookkeeping_gl_detail and
        bookkeeping_trial_balance (bookkeeping_report_read, company-scoped).
      - item: item_get (no company scope), plus inventory_value_get (same permission, company-scoped).
      - party, sales_order, purchase_order, shipment, customer_invoice, vendor_bill: a second read-model get
        with the same permission (harmless today).
    Failing scenario A: a tenant type has an optional link to Company. A person who may read companies and may
    change the link, but has no bookkeeping report permission, picks a company and confirms. I:2795-2807 asks
    bookkeeping_report_read for the two report gets, gets DENY, returns false, and the person reads "That record
    isn't available for this link." (I:6561-6562). Nobody without the bookkeeping permission can ever set it.
    Failing scenario B: a record type that is not company-owned (company === null, I:2599) has an optional link
    to Item. inventory_value_get has a company scope, so I:2775-2776 returns false for EVERY actor. The link can
    never be set; it can only be cleared.
    Before S2 the first get in catalog order decided, which was wrong by luck; now it is wrong for certain.
    This does not reopen the choice: the S1 review's N4 offered "the relation's own picker query, or all of
    them", S2 took "all of them", and "all" as written includes queries that are not a read of the record.
    Confirmed against what the code reads:
      - The compiler copies every declared query into the catalog with its authored queryType, lifecycle,
        permission and source type (packages/compiler/src/projections.ts:1366-1388); nothing drops a read-model
        get. registeredSemanticQueryFromPinnedView returns a definition for every catalog query
        (packages/runtime/src/semantic-query-gateway.ts:2821-2830), so I:2763 does not short-circuit.
      - Reachable shape for B: a tenant type is tenant-shared unless company ownership is chosen
        (packages/compiler/src/conformance.ts:1027), and a tenant-shared source may link to a tenant-shared
        target (conformance.ts:1083-1086, rule text :2959). Item's record get has no company scope.
      - Not confirmed: that Item and Company are "classified" targets a tenant link may name (the pinned family
        table was not read), and I did not read app.compiled.json itself (its encoding did not match my probe).
        If neither target is linkable from a tenant type, P1 has no failing scenario today and drops to a note.
    Fix: decide over the record get(s) only, i.e. exclude gets with a readModel (the same rule withRecord uses
    for the primary get, D:1149-1155: get, active, q0, !readModel). Add a fixture target with a second,
    differently-permissioned read-model get and a control (see G2).

No other production defect found. What I checked, in your order:

1. N1 (same-value set). Holds on every path.
   - One writer: prepareMutationOnClient routes every setRelationEffect to prepareLinkSet (I:4319-4329); the
     UPDATE that bumps the revision (setRecordLink, I:6657-6666) runs only after it returns.
   - The comparison (I:6598) is on values read under the record's row lock (I:6479-6487 locks; I:6542-6549 reads
     the stored link in the pinned company). It throws, so no UPDATE, no revision bump, no audit row, no receipt.
   - Case: target is accepted only as a hyphenated UUID, case-insensitive (I:360-361, I:13008-13010), and the
     stored value is uuid::text, so lower-casing both sides is complete. No other spelling of a UUID gets in.
   - Clear of an empty link: null === null, refused. Tested (test/postgres/link-set-later.test.ts:605-617).
   - Still refuses what it must, and first: archived record, stale revision, required link, no edit, approval,
     state, self, unreadable/unknown/other-company/archived target all run before I:6598. So "same target, but
     it is now archived or no longer readable" answers "unavailable", not "unchanged". No oracle: "unchanged"
     is only reachable after the read grant and the company-scoped lookup passed.
   - Not a lie in the audit: the test asserts 2 audit rows after set, same-set, clear, same-clear.
2. Count function (M:34-49).
   - Tenant/environment come only from the session settings (document_identity); unset means zero rows. Company:
     g.company_id = co, and the caller must hold a live membership that is tenant-wide or exactly co (M:46-48).
     Only an integer leaves. No cross-tenant or cross-company path found.
   - Locks: plain SELECTs only; no FOR SHARE/UPDATE, no advisory lock. document_app (0060:63-73) and
     document_identity (0048:37-42) are plain SQL reads too. clock_timestamp() instead of staff_observed_time()
     is what keeps the advisory lock out.
   - SECURITY DEFINER with search_path=pg_catalog,pg_temp; every object schema-qualified. Parameter names
     (co, entity, record_key, relation) do not collide with a column of the joined tables that I can see, and
     the test's 1-vs-0 by relation confirms `relation` binds to the parameter.
   - Grants: REVOKE ALL FROM PUBLIC on both; EXECUTE on the count to north_star_runtime only; the helper has no
     grant at all (called as owner inside the definer). The snapshot shows exactly that.
   - Liveness terms match contact_outstanding_grants (0128:420-438): active release and fence, realm restore
     generation, account generation, not revoked, not expired. Terms it leaves out (contact differs, version no
     longer allowed, sign pointer) only over-count, as the record says.
   - Under-count check: decide verifies the revision of the header row AND of its line rows
     (0060 document_generated_allowed, verify_revision). A set on a LINE record would kill the parent's decide
     link while the count, keyed on the line, says 0. This is closed by A9 (S3 refuses line tables). It is the
     one place the count depends on A9; say so in S3's record.
3. Registry / collector (R).
   - Deny by default holds: an unregistered path is 'unclassified' (R:404-406), ranks above confirm and emit
     (R:382-387), and linkSetMayBeEmitted admits only emit/confirm (R:430-436).
   - R1. Can a dependent name a link in a way the collector cannot see? In the shipped app all 40 relations are
     referenced only as whole string values equal to the relationId: no substring, no object key, no derived
     field id (a relation has no second id). The collector's blind spots are therefore theoretical today:
     (a) an object KEY equal to a relation id, (b) a relation id inside a longer string. Neither is walked
     (R:362-377). Not a defect now; see G4.
   - Coverage is partial by decision (queries/joins, workflows, linked steps, billing bindings, most booking
     keys are not registered and land unclassified = no set operation). Safe direction.
   - A1b upgrade (R:412-421) is right for header types. Nothing calls classifyLinkDependents in production yet.
4. N2.
   - I:2765-2768: catch-all removed; a policy fault propagates and aborts the write. Decisions that say no still
     return false. Correct.
   - I:6530-6539: only MODULE_OPERATION_PRECONDITION_REFUSED becomes "state"; _UNSUPPORTED keeps its name
     (requirePrecondition throws only those two, I:5207-5219). Correct.
   - I:6580-6590: only TARGET_NOT_FOUND and RELATION_VIOLATION become "unavailable"; both are thrown by
     requireRelationTarget for exactly unknown/other-company and archived-restrict (I:6269-6282). Correct.
   - Nothing newly swallowed. MODULE_LINK_SET_POLICY_UNAVAILABLE is gone with no stale reference.
5. N3 (I:6475-6476). Nothing is written, and the refusal comes before the record lock in prepareLinkSet. It is
   NOT before every read: the authorization stage has already read the owner by id with no pin and authorized
   the actor for that owner (I:2586-2607). So the "whichever row has the id" read still happens; only its
   result is thrown away. Harmless, but the comment at I:6474 says more than that. The same stage can take the
   pin from a staged change (I:2591-2595) while I:6475 tests only request.recordCompanyId; a set is refused
   whenever approval is in force (I:6523-6524), so I do not see how a set arrives staged, but I did not trace
   stagedChangeApplication to prove it. The release verifier never executes a set
   (release-verification-service.ts has no setRelationEffect), so it cannot trip on it. Watch for S4: the
   generic confirmation page issues its invocation without a company (apps/web/src/surface-runtime.ts:3120);
   only :6463 passes one. A set bound there will now answer "Open this record from its company...".
6. Migration. 0138 follows 0137 with nothing between (checked on this branch; origin/main was not re-fetched,
   so a 0138 landing on main meanwhile is not excluded). CREATE (not OR REPLACE) for two new functions, REVOKE
   then GRANT. Snapshot diff is the two functions and their grants only. Loader rules read
   (packages/postgres-provider/src/migrations.ts:220-262): name matches NNNN_[a-z0-9_]+.sql, stream contiguous,
   file not empty, no line starting with BEGIN/COMMIT/END/ROLLBACK/ABORT/START TRANSACTION. 0138 passes all
   four by reading. Not run; CI is claimed green in the record and I did not check it.

Two smaller production notes (no fix required for merge):

P2. The disclosure is not lock-free, only the SQL function is. linkSetDisclosure runs inside withRecord, which
    takes the write fence, the policy epoch lock and the record row FOR SHARE (D:1196-1220) before the count
    runs (D:272). A decide in flight holds that record FOR UPDATE (0127), so the picker's count waits for it
    (bounded by the document deadline), and the disclosure briefly blocks writers of the record. No deadlock:
    it takes epoch then record, the same order as decide, and never touches account or grant rows. This is the
    same shape as the existing access() read, so I would leave the code and correct the claim (W1).
P3. M:34 is declared STABLE but calls clock_timestamp() (volatile). PostgreSQL allows it and one call per
    disclosure makes it harmless; label it VOLATILE (as contact_outstanding_grants is) next time the function
    is touched, so a planner never folds two calls in one statement.

------------------------------------------------------------------------
CONTROL AND TEST GAPS
------------------------------------------------------------------------
Would the 10 controls turn red? Yes, by reading each mutation against its test. None drops a bound parameter:
n1/n3/g5 replace `throw` with `void` (no SQL touched); c13 adds a predicate with literals only; c19 extends an
IN list. g5 goes red through the name assertion (the UPDATE's archived predicate still stops the write, with
another code). c13/c19 select the parent test and kill a named subtest; the names match.

G1. N2 has no test and no control (record claim 9). Restoring either catch-all (I:2768 or I:6533-6537) leaves
    everything green. One scene each: a precondition that is not executable keeps _UNSUPPORTED; a thrown policy
    read surfaces under its own name and writes nothing.
G2. N4 has no test and no control (record claim 11). The fixture's target type has one get. This is why P1 was
    not seen. Add a target with two gets and assert both the allow and the refuse.
G3. Company isolation of the count is not mutated. The "stranger" (link-set-open-links.test.ts:107) is a random
    principal with no membership at all. Deleting `AND (m.legal_entity_id IS NULL OR m.legal_entity_id=co)`
    (M:48) stays green. Use a member of another company. Nothing tests another tenant, or an expired grant
    (deleting `g.expires_at>clock_timestamp()` stays green).
G4. The architecture ratchet (test/architecture/link-set-dependents.test.ts) is weaker than record claim 5.
    - It matches by path SEGMENT, so any new key named relationId, relation, relationIds, fieldId, field, from,
      to (all already segments) passes wherever it is added. It goes red only for a new key NAME.
    - It scans schemas.ts and *-schema.ts only (17 of 116 files in canonical-model/src). Fourteen other files
      there declare relation-named keys (custody.ts, linked-step.ts, line-rows.ts, line-totals.ts, line-stock.ts,
      open-item.ts, record-template.ts, declared-report-v2.ts, surface-list.ts and others); today every one of
      those names is already a segment, so a new name added there would not be seen.
    - Within the 17 files the regex is sound: I ran it as written and it captures all 21 relation-named keys
      (none is missed by value form), and each is a segment or acknowledged.
    The real guard is the run-time deny-by-default, which is sound. Either say that in the record, or make the
    ratchet structural: build one definition per declaration kind and assert no reference is unclassified.
    Add two collector cases while there: a relation id used as an object key, and inside a longer string (R1).
G5. Only the rank of `never` is mutated (lsl2-c23-never). Flipping a single `never` entry to `emit` stays
    green for booking eligibility, open items, settlements and document posting lines (no fixture reaches
    them), and the W5 back-link test is not in the expected-red list.
G6. The "takes no lock" subtest (link-set-open-links.test.ts:115-146) holds the account and grant rows, not the
    record ("Hold all three" in the comment). It cannot see an advisory lock: swapping clock_timestamp() for
    platform.staff_observed_time() stays green. Hold that advisory lock in the holder, or drop the claim.
G7. C19 is proven on the helper with synthetic JSON (:76-102), not on a real open decide grant; the end-to-end
    count only ever sees one view grant. The disclosure's query branch (D:270-283) never runs in any test: the
    only gateway test is the no-customer-link world, which returns 0 without calling the function. The record
    says the two meet in S4; then S4 must carry that test.
G8. Decision "every compiled reference derives from a declared one" (walking the normalized package, where the
    note says the compiled release) is asserted, not tested.

Still owed from S1, as the record lists: G1-G4, G5-required, G6, G7 single-company actor, G8.

------------------------------------------------------------------------
WORDING AND RECORD
------------------------------------------------------------------------
W1. Record claim 6/7 and the D:237-241 comment: say "the count function takes no lock; the disclosure reads the
    record under a share lock like any record read" (P2).
W2. Record claim 5: "a new relation-bearing key fails the architecture test" is true only for a new key name (G4).
W3. Record claim 11 and I:2747-2749 will need rewording with P1 ("every active record get", not "every get").
W4. M:20-22 says the function "cannot join decide's lock order"; true of the function, see W1.
W5. linkSetOpenLinksSentence says "open customer link"; note §3.5 still shows "open signing link for this
    Site". Align the note when S4 adds the type name.
W6. R:179-193: the reason for the three progress entries is "line tables are refused at emission (A9)". That is
    S3's rule, not a property of the dependent; the entry is only safe while A9 holds. Say so in S3.
W7. I:6474 "pinned by the entry, never inferred": the unpinned owner read still runs first (item 5).

------------------------------------------------------------------------
NOT VERIFIED
------------------------------------------------------------------------
- Nothing was run. "Would turn red" is by reading. CI run links in the record were not opened.
- The merge commit 1f06352b8 itself (see SCOPE).
- origin/main was not re-fetched; migration number 0138 is contiguous on the branch only.
- P1: whether Item and Company are classified targets a tenant link may name (see P1, "Not confirmed").
- Whether a set can arrive through stagedChangeApplication (item 5).
- Column lists of contact_realms, contact_accounts and active_release_pointers were not read in full for a
  name collision with the function's parameters; the test result (1 for the contact link, 0 for another)
  is the evidence.
- ci.yml, run-matrix.sh, repository-hygiene, test-reachability, reachability-producers and
  expected-red-live-target were read as diffs (shard 77 and the two new test files are registered in each).
  The long package.json script lines and the test-lock-observability string were cut off in my diff view, so
  their shard lists were not compared character by character.
```

## Orchestrator ruling (2026-12-10)
FIX round 1 (FULL mode; fix lane self-verifies, no re-review: P1 is a fail-closed narrowing, test-proven). P1: decide over the record get(s) only (get, active, no readModel - the withRecord rule, D:1149-1155); fixture target with a second differently-permissioned read-model get + expected-red control. Close G1, G2, G3, G5, G6 in this round; G4, G7, G8 before S3 emits. W1-W7 wording in this round.
