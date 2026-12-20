FIX LANE PUBLISH-RETRY-1. Continue branch packet/PUBLISH-RETRY-1 from its current tip (git fetch origin; git switch packet/PUBLISH-RETRY-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/PUBLISH-RETRY-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (final). One short round on the newest tip of packet/PUBLISH-RETRY-1. FIRST reproduce H1 and H2 as failing PostgreSQL tests; the review read them, nobody ran them.
 1. H1: salt whenever any leftover was found, this release's or another draft's. Test: a run killed DURING the recovery of another draft's leftovers, then retried and approved.
 2. H2: only this release's own leftovers can refuse it. Other releases' are archived in a second pass whose failures are logged by name and refuse nothing. Test with one that cannot be archived. A control for each of 1 and 2.
 3. M1: archive with the PROVEN revision; an edit between proof and archive is refused as touched. Test.
 4. M2: exclude fresh-install intermediate releases as the review says. M3: a control that removes the SQL release clause.
 5. The lock key comes from ONE function; say in the record that packet/STAFF-APPROVAL-MERGE-1 builds the same string itself and must call it at integration (M4). Do not merge that packet.
 6. Split verification-retry if it stays over 5 minutes alone in the sandbox.
REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: REVISE a3db42d13

# PUBLISH-RETRY-1 — independent Critical read

Read `a844ebafc..a3db42d13` with git show/diff/grep only. Nothing was run; every finding is from
reading. Line numbers are at a3db42d13.
RVS = `packages/postgres-provider/src/release-verification-service.ts`,
VL = `packages/postgres-provider/src/verification-leftovers.ts`,
CAR = `packages/postgres-provider/src/composed-application-runtime.ts`,
PTS = `packages/postgres-provider/src/trust/postgres-trust-service.ts`.

Short version: I found no way a person's or a customer's real record is archived. The proof rule is
sound and the controls are genuine. What blocks is the opposite side: the recovery of *another*
draft's leftovers can itself make a publish (or every publish) refuse for good, which is the defect
this packet was chartered to remove. Both fixes are a few lines.

## High (block)

### H1. A recovery of an abandoned draft's leftovers that is interrupted is refused on every later try
- Where: RVS:565 (`if (own(findings.proven).length) hooks.beginRetryAttempt()`: the salt is taken only
  when *this* release has records of its own); RVS:569 archives every candidate release's leftovers;
  each archive takes its idempotency key from `#token(operationId)` (RVS:4174-4183), which hashes
  content hash, release id, operation id and an ordinal that starts at 1 in every process
  (RVS:4479-4494); the receipt is looked up by action and key only and a different input is
  `SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT` (PTS:233-256, PTS:495-516).
- Scenario: an approval of draft D is killed and leaves 1,500 probe records. The owner changes the
  draft (new release R). Approving R starts by archiving D's leftovers, unsalted, keys for ordinals
  1..n. That pass is cut after some archives (a restart, the 10 s connection wait, a second deadlock).
  R has still created nothing of its own, so the next try is unsalted again: ordinal 1 is now a
  different record of the same record type, same key, different input, conflict. R gets
  `VERIFICATION_LEFTOVER_CLEANUP_FAILED` on every try. In Customize the way out is to change the draft
  again; for a new first-party release at start-up there is none (the upgrade is refused at every
  start, CAR:1113-1140, or a first install never starts).
- Not covered: no test kills or fails a run during the recovery itself
  (`test/postgres/verification-retry.test.ts:72-76` kills the original attempt only; the abandoned
  case at :151-200 is one clean pass).
- Smallest fix: RVS:565 `if (own(findings.proven).length || findings.leftovers.length)
  hooks.beginRetryAttempt();` plus one case: abandoned leftovers, recovery cut after the first
  archives, same release approved again.

### H2. One abandoned-draft leftover that cannot be archived refuses every later publish in the environment
- Where: RVS:568-577: `archiveLeftovers(findings)` archives this release's and every abandoned
  draft's leftovers in one pass (`#archiveRecords`, RVS:2196) and any failure refuses R, although the
  re-read at RVS:579-585 only requires R's *own* to be gone.
- Scenario: a leftover of an old draft D cannot be archived: its probe company was renamed by a person
  (the company is then not in `proven`, RVS:2166-2168, so its records throw
  `VERIFICATION_LEGAL_ENTITY_SCOPE_NOT_ARRANGED`, RVS:4558), or a kill mid-scenario left it in a state
  whose archive is refused (live hold, archive restriction), or it is unreadable. Every approval of
  every later change, and every start with a new first-party release, is then refused with
  "try again in a few minutes". On the base only D itself was stuck.
- Smallest fix: archive R's own leftovers first and refuse only on those; run the other releases'
  leftovers as a second pass whose failure is logged by name (`VERIFICATION_LEFTOVERS_ARCHIVED ... could
  not be cleared`) and does not refuse. One case for it.

## Medium (follow-up, do not block)

### M1. An edit between the proof and the archive is archived over, and the re-read cannot see it
- Where: `#archiveProbeRecord` archives at the revision it has just read (RVS:2426, RVS:2445-2448),
  not at the last revision the proof saw. After the archive the record's last change is a verifier
  archive, so `classifyLeftovers` drops the "touched" reason (VL:147, VL:168-170).
- Scenario: a person edits a leftover probe record in the seconds between `find()` and its archive (or
  a writer that bumps the revision without a change document did so earlier). It is archived without
  the `TOUCHED` refusal. It is still a record verification created, never a person's own record.
- Fix: carry the proven last revision in `LeftoverRecord` and pass it as `expectedRevision`; a mismatch
  is `VERIFICATION_PROBE_RECORDS_TOUCHED`.

### M2. "Neither admission nor evidence" is not "never live": fresh-install intermediate releases
- Where: VL:202-216. Intermediate releases of a fresh install are admitted in
  `platform.fresh_tenant_intermediate_release_admissions` only (CAR:2199-2290; they must have no
  `tenant_release_admissions` row, CAR:2252-2263) and are activated in turn (CAR:1028-1058). They stay
  candidates of every later recovery.
- No harm found: nothing writes an audited record while one is the pointer (only the test hook
  `afterFreshTenantIntermediateActivation`, CAR:2134; the process is not serving, the scope lock is
  held, CAR:413). But the header's premise (VL:12-13) is false for them, and in a local/demo setup the
  signed-in person is the same principal as the verification identity
  (`provisionLocalDemoAuthorization(pool, scope.runtime, ...)`), so the release clause is the only guard.
- Fix: add `AND NOT EXISTS (... fresh_tenant_intermediate_release_admissions ...)` to the candidate query.

### M3. The release clause, the main guard, has no control at the SQL level
- The record says so for the admission clause. Removing both `NOT EXISTS` clauses (VL:207-214) makes
  every record the verification principal created under any release a leftover; the unit test at
  `test/unit/verification-leftovers.test.ts:95` only covers the classifier given the right set.
  `verification-retry.test.ts:110` and :194 ("archived a record that existed before") may kill it, but
  it is not registered. Add one control on the evidence clause.

### M4. Integration with STAFF-APPROVAL-MERGE-1 (b2769605e) needs a hand merge on Critical code
- `git merge-tree` conflicts in RVS and customization-service.ts (plus ci.yml, package.json,
  run-matrix.sh, test-lock-observability, reachability-producers). STAFF adds `beforePersist` as the
  4th parameter of `#executeForPersist` and calls it before an inline persist; this branch has the
  persist thunk (evidence after cleanup) and `leftovers` in that slot (RVS:370-376). Resolution must
  keep both, call `beforePersist` before the thunk is returned, and keep evidence after cleanup. The
  witness is an upsert (STAFF 0204:507-516), so a salted retry with another digest is fine.
- STAFF's `admitReleaseVerifiedHere` call sites (customization-service.ts:4212, :4837 there) run inside
  `#locked` (an `admin` client is in scope), so the worker's verification holds the scope lock and
  recovers. They need `leadWithVerificationSentence`. STAFF's `withReleaseScopeLock` (CAR:1648 there)
  builds the key string itself: keep `releaseScopeLockKey` or the `pg_locks` read silently stops matching
  (the unit test at verification-leftovers.test.ts:228 only compares against a literal).

## Low
- L1. `releaseScopeLockHeld` (VL:288-303) answers "any session holds it", not "my caller holds it". That
  is forced (the lock sits on the admin connection, CAR:1629-1645) and safe at this SHA: every
  `ensureReleaseAdmitted` caller is inside the lock (CAR:413 -> :802/:832/:938/:982;
  customization-service.ts:3268/:3303/:3440 inside `#locked`, :3987). A future unlocked caller running
  while anyone holds the lock would archive another verification's in-flight records. The key
  arithmetic (`classid<<32|objid`, `objsubid = 1`, database filter, `granted`) is right.
- L2. If the admin connection drops mid-verification the lock is gone while the run continues; a second
  process then archives its in-flight records as leftovers. Loud (scenarios or cleanup fail), no real
  record involved.
- L3. Cost: one scan of the environment's change documents by release id per verification
  (VL:244-250; the only secondary index is 0097's record/revision index), as on the base; twice when
  there is something to recover. The candidate list grows with every never-approved draft. Fine
  pre-tenant; a partial index on `(tenant_id, environment_id, release_id) WHERE revision = 1` later.
- L4. A leftover a person, a workflow or a customer decision touched is refused by name for good for
  that release ("ask support"); nothing is built for support to clear it. Fail closed, as the brief asks.
- L5. A real line or a linking record a person added to a leftover probe record is not a leftover and
  stays; its probe parent is archived if the archive operation allows it.
- L6. Abandoned leftovers of a record type the candidate lacks stay live (recorded). The archived count in
  the log includes records the get answered `not-found` for; only this release's are re-read.
- L7. The unlocked branch (`VERIFICATION_PROBE_RECORDS_LEFT_LIVE`, RVS:547-551) has no test left; the
  re-pointed `left-live-refused` control is killed by the unsalted replay failing on that application.
- L8. The tests' "nothing left live" (`liveSince`, test/helpers/verification-retry.ts) reads the same
  change-document proxy as the code, not the module tables.

## Answers to the eight questions
1. Real record archived: no path found. A leftover needs a revision-1 change document by the
   verification principal as plain HUMAN (no subject, approver, delegation; VL:87-96) under a release
   with neither admission nor evidence (VL:202-216), no second revision 1, and every later change by
   that identity under that release (VL:149-167). Admissions and evidence are insert-only and an
   admission needs evidence (0013:111-176), and only `forReleaseVerification` writes outside the live
   fence (RVS:622, PTS:202). Imports, workflows, AI, customer decisions (`contact_decide` writes as the
   contact account) and seeds write under the live, admitted release or as another principal. The
   archive itself only reads companies verification created (RVS:2166-2168, RVS:4558). Caveats: M1, M2.
2. Hidden problem: evidence is still written only after `runThenCleanup` (RVS:681-698); a failed or
   partial recovery throws before any scenario; the re-read catches an own leftover the get called
   `not-found`. A third kill: H1.
3. Concurrency: L1, L2, M1. Two starts are serialised by the lock; the control proves it.
4. Salt: `randomUUID` per attempt, only on a retry; nothing compares tokens or digests across attempts
   that I found (STAFF's witness is overwritten). Probe numbers stay sentinels. Receipts and invocations
   accumulate per attempt. The hole is H1.
5. Scope: every query is bound to tenant and environment (VL:205, :247, :266); the archive
   reads only companies verification itself created. Cost: L3.
6. Permissions: none added; `pg_locks`/`pg_database` need no grant; refusals and the log carry record
   ids, entity ids and counts, plus the inner error text on `CLEANUP_FAILED` (probe values only).
7. Controls: the 5 new ones mutate the line they claim and each kill message is an assertion of the
   named test (read against retry-2, the unit file and document-numbering:1383-1420). The 2 re-pointed
   ones are genuine; `evidence-after-cleanup` now asserts no evidence before the retry;
   `left-live-refused` keeps "never admitted with rows live" but no longer proves the by-name refusal
   (L7). No SPEED-3 claim weakened beyond the brief's mandated change. ci.yml: three matrix entries and
   three steps, nothing else; package.json and the producers list are additions only.
8. Clashes: STAFF: M4. STORAGE-RETIRE-1 (c2254785b) and batch-246b (8e8f0bb07): list files only
   (ci.yml, package.json, run-matrix.sh, test-lock-observability, reachability-producers,
   repository-hygiene); shards 154-155 are taken by all three and must be renumbered.

## Not checked
- Nothing executed. H1 and H2 are traced by reading, not reproduced.
- Whether any application's mid-scenario state makes a leftover's archive refuse (H2's likelihood).
- Whether a module table revision can move without a change document (M1's second form).
- The 15 non-audited per-company rows, docgen and posting side rows: taken from the record.
- STORAGE-RETIRE-1's materializer changes against leftovers of a retired record type.
- Hosted time of shards 154-156; the architecture tests; `scripts/check-records.sh`.
- The Customize page and start-up log end to end.
