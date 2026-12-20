FIX LANE PUBLISH-SPEED-3-CLEANUP. Continue branch packet/PUBLISH-SPEED-3-CLEANUP from its current tip (git fetch origin; git switch packet/PUBLISH-SPEED-3-CLEANUP; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/PUBLISH-SPEED-3-CLEANUP.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (final):
 1. FIRST merge origin/claude/batch-246b (816ec676e or its newer tip) into your branch: your packet lands on top of it, and it adds stock holds, totals refresh on line archives and shards up to 152. Take the next free shard and fix both re-pointed anchors there.
 2. H1 (older than your packet) is in scope: evidence is persisted only after the cleanup succeeded, so a failed cleanup leaves the release unapproved and a second Approve starts from a clean state or refuses by name. Probe rows left by a failed attempt must be found and cleaned or reported, never admitted. Prove it with a test and a control.
 3. H2: couple each quantity entry's subject, unit, conversion and owner, plus stock-hold hosts with their reservations, and the probe company after everything that belongs to it. If any dependency cannot be proven from declared facts, that release uses the serial order. Audit every statement cleanup runs, not only archive guards, and complete the table.
 4. M2: cleanup never needs more connections than the pool has free: size the workers from the pool, and a wait for a connection ends with a named error instead of hanging. M1: correct the claim and keep a deadlock retry visible in the log. M4: the PostgreSQL proof asserts that the serial arm ran serially, and production verifies that the number of archived records equals the number created.
 5. A release that takes the fixture-clear path must be in your PostgreSQL proof.
REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: REVISE 6661a99e4

# PUBLISH-SPEED-3-CLEANUP — independent Critical review

Reviewed `96c50b349..6661a99e4` (origin/packet/PUBLISH-SPEED-3-CLEANUP) by reading code and SQL only.
Nothing was run. Paths are under `packages/postgres-provider/src/` unless named; line numbers are at
6661a99e4 unless marked B246 (origin/claude/batch-246 at 3662ce20d).
RVS = `release-verification-service.ts`, MRI = `module-runtime-interpreter.ts`.

The scheduler itself (`verification-cleanup-order.ts`) is correct as far as I can read it: Tarjan,
children-first, one group never runs twice at once, hand-out stops on first failure, in-flight archives
settle before the throw, no record handed out twice, a record with no group throws before any archive.
The per-record step is the old loop body unchanged. The two findings that force REVISE are about what
surrounds it.

What carries the verdict: H2 alone (an order dependency this packet introduces, on a path no run of the
packet has taken). H1 predates the packet; it is listed High because it turns any first-attempt cleanup
failure, H2 included, into a pass on the second attempt.

## High

### H1. A cleanup failure does not fail the release durably: a retry admits it with probe rows live
- Where: RVS:344-360 (`existing` evidence returned), RVS:404-432 (evidence inserted inside the body),
  RVS:621-628 (`runThenCleanup`: cleanup runs after the body), `composed-application-runtime.ts:2072-2104`
  (`ensureReleaseAdmitted`), `customization-service.ts:3321` (approval calls it with the staged evidence id).
- Scenario: scenarios pass, evidence row is committed, then one archive fails (see H2, M1, M2). Approval
  throws. The owner presses Approve again. Same release id and evidence id; `#executeAndPersist` reads the
  existing evidence and returns it; the new executor has created nothing, so its cleanup archives nothing
  and succeeds; `registerTenantRelease` admits the release. The probe records the first attempt did not
  archive stay live, unarchived and without an archive audit row, and the release can go live.
- Status: this is in the base too (serial cleanup had the same hole), so the packet did not create it.
  But before, a cleanup failure was a deterministic refusal; this packet adds transient ones (lock order,
  pool, an uncoupled read), and the brief's rule "any refusal or timeout fails the release" is only true
  for the first attempt. It is the direct answer to review question 1: yes, on retry.
- Smallest fix: persist the evidence only after the cleanup has succeeded (run scenarios, then cleanup,
  then `insertEvidence`), so a failed cleanup leaves no evidence to replay. Add one expected-red control:
  cleanup throws once, second approval must not return `approved` without archiving.
  If the owner prefers a separate packet for this, it must land before this one reaches main.

### H2. The fixture-clear update reads a record no relation orders: unit archived under a live fixture
- Where: RVS:2057-2071 (the cleanup's `updateRecordEffect` with `fixture.clear`),
  `quantity-mutation.ts:173-226` (`resolve`: base unit row must be live, matched by code text, `FOR SHARE`),
  `canonical-model/src/quantity-entry.ts:221-233` (declared relations: conversion to unit, conversion to
  owner, subject to owner; none from subject to unit), `verification-cleanup-order.ts:256-299`
  (`archiveGuardCouplings` couples only the open-invoice lock).
- Scenario: worker 1 is part-way through the subject entity's group. Worker 2 finishes the conversion
  group, the unit group becomes ready and base unit is archived. Worker 1 reaches the fixture record, the
  clear cannot resolve its unit: `UNIT_CONVERSION_UNAVAILABLE`, cleanup fails. Serial order could not do
  this (units are created first, archived last). Fails closed on the first attempt; with H1 the retry
  then passes with every remaining probe row live.
- Confidence: read in code, not executed. The clear patch (entered null, code null, base '3',
  `compiler/src/coupled-record-witness.ts:124-131`) is the `clear` branch at `quantity-mutation.ts:310-315`,
  does not take the early `continue` at :366-369 (base is not null), and reaches `requireGrants` and
  `resolve(ctx, b, null)` at :370-375. The design measured 0 fixture clears in the combined business, so
  no run in this packet has taken this path, serial or concurrent. Existing PostgreSQL tests built on
  `test/helpers/measured-entry-fixture.ts` do have quantity entries: they were not run by the lane and are
  the first thing to run (they would show this as a red or a flake).
- The lane's guard table lists archive guards only. Cleanup also runs an update; its reads were not audited.
- Smallest fix: couple each quantity entry's subject, unit, conversion and owner entities in
  `archiveGuardCouplings` (or, simpler and safe: if any observed fixture exists, use `serialCleanupPlan`).
  Add a unit case, and a PostgreSQL case on an application that has a quantity-entry fixture.

## Medium

### M1. "Nothing is retried" is not true: a deadlock is retried once, silently
- Where: `trust/postgres-trust-service.ts:224` -> `record-writer-transaction.ts:180-189` ->
  `request-context.ts:72-91` (`withIdempotentTransaction`, SQLSTATE 40P01).
- Serial cleanup could never deadlock with itself; three workers can (see M3). The victim's whole
  transaction reruns with the same idempotency key, so no double archive, but the record and the header
  comment in `verification-cleanup-order.ts:16` state something the code does not do.
- Smallest fix: either state it (record + comment), or run cleanup archives through a path that does not
  retry. A second 40P01 surfaces and fails the cleanup (then H1).

### M2. Pool: one path holds two connections; nothing times out
- Where: MRI:1442-1487 (`#quantityGrant` inside the open write) -> `current-policy.ts:228-232` opens a
  second transaction on the same pool (only on the fixture-clear update, not on the archive itself).
  Pools: `customization-service.ts:4739` and `apps/api/src/staff-publisher.ts:92` max 4;
  `composed-application-runtime.ts:392` max 6, shared with live requests; `rolePool` (:3100-3111) sets no
  `connectionTimeoutMillis`.
- Three workers each holding one connection and wanting a second have exactly one spare at max 4: it works
  only while nobody else holds the fourth. If it does not, the cleanup hangs for good (no lock, statement
  or connection timeout is set on this path; the 1 s at `request-context.ts:192` is writer-attempt only).
- Ordinary archives and gets take one connection at a time; `candidateEntry(...).run` (RVS:1436) pins none;
  no advisory or release lock is held across verification that I found. On a one-connection pool the plain
  archive path just queues (correct, slower); the nested path would hang there, as it would serially too.
- Smallest fix: covered if H2 is fixed by going serial when fixtures exist; otherwise say the headroom
  requirement in the record and add a connection timeout as a follow-up.

### M3. Possible deadlock between two line entities totalled into the same headers (suspected)
- Reported by the helper reader; I did not open these lines myself.
- Where: `lockTotalledParents` MRI:5349 locks headers in per-entity relation order (`line-totals.ts:4545`),
  not one global order. Two line entities under the same two header records in opposite relation order
  could lock H1 then H2 against H2 then H1. Not confirmed on a real catalog. Outcome would be M1's retry.

### M4. The PostgreSQL proof does not prove the serial arm was serial, and covers neither risky path
- `test/postgres/verification-cleanup-order.test.ts:201-203`: `serialVerificationCleanup.run(true, ...)`
  is never asserted to have reached `archiveProbeRecords`. If the store were lost, the test would compare
  scheduled against scheduled and stay green. The lane's logged times (66-72 s against 46-52 s) are
  indirect evidence that it did reach it today; the test itself would not notice a regression. Smallest fix: assert it (for instance the serial arm's archive
  receipts are strictly newest-first by creation, or expose the plan's group count to the test).
- Seed profile is `distributor`: no quantity-entry fixture (H2), no docgen `bill` lock (record admits this).
- Production has no check that every created record was handed out; only this test would notice a dropped
  one. A count check after `archiveInDependencyOrder` is three lines. Follow-up is acceptable.

### M5. The probe company is ordered by no relation I could find (not fully traced)
- Probe companies are module records of the legal-entity master, created lazily (RVS:3686-3737) and
  archived by the cleanup like any other. Records point at their company through the system-input company
  column (a foreign key the materializer adds, `module-storage-materializer.ts:4508-4542`), and I did not
  find that column in `storage.relations`. If it is not there, the company's group can run before or
  beside its records; serial order always archived it after them.
- What I checked: the read-scope master lookup has no live filter (MRI:16047-16052), so the readability get
  still finds a record of an archived company; `lockActiveCompany` (MRI:15722) is called on creates and on
  two routing/working-company paths (:1565, :7461), not on a plain archive. So I found no way for the
  cleanup's `not-found` skip (RVS:2038-2045, the one branch that fails open) to hide a live record.
- Not checked: the membership policy gateway used when fixtures exist, and select policies on module tables.
- Smallest fix (cheap hardening): add an edge from every entity with a company column to the master, so
  the company is archived last as before.

## Low
- L0. Shard added by hand in package.json, against the brief's "never hand-edit package.json test lists";
  the lane says it followed fd2b76192, which I did not compare. Integration renumbers it anyway (below).
- L1. Archive idempotency keys now depend on scheduling (`#token` RVS:4064 increments a shared ordinal).
  Still unique; not bound into any digest. No action, but say it in the record.
- L2. `test/evidence/SALES-PARITY.expected-red.json:173`: unrelated rewrite of a literal character to its
  `\u017f` escape in a claim. Same JSON value; revert to keep the diff to the two re-pointed controls.
- L3. Record says Node 22.23.5, not the 22.22.2 pin; architecture tests were never green in the lane
  (12/13 and 18/20, same on base, sandbox as root).

## Answers to the seven questions
1. Pass where serial refused: not on a first attempt that I can find; every new failure I traced fails
   closed, and the one fail-open branch (`not-found` is skipped) has no trigger I could find (M5).
   Probe record left live: yes, through H1 on retry, most plausibly triggered by H2. A lost connection,
   timeout or cancel in one worker: the others settle, the first error is thrown, the release is refused,
   up to two further records are archived, the rest stay live (same as serial, which also stopped mid-way).
2. Guard table: correct for the archive guards I and a second reader traced (live dependents, parent
   guards, progress floor, nothing-waiting, bookings, selection overlap, funded receipt, open-invoice
   coupling). Omitted: the fixture-clear update (H2); `lock_record_allocations` (MRI:2846, 0088:1352, a
   lock in one key order, wait only); `lockTotalledParents` (M3). Batch 246: see the next section.
3. See M1-M3. No advisory or release lock held across verification. Pool need is 3, or 4 with M2.
   Every caller of `ensureReleaseAdmitted` passes a runtime pool of 4 (customize, staff publisher) or 6
   (composed runtime); approval's held `admin` client is on the separate admin pool.
4. A2 maps: same result as the old `find` for every caller I checked, including missing keys (undefined,
   same refusal), duplicates (first kept), and `registeredCapabilityEffect` (never indexed, old search
   never matched it). One difference of evaluation only: `admits` is now called on plain same-type queries
   only; both predicates in use are pure. The fixture index is built once at cleanup start; nothing adds a
   fixture during cleanup.
5. Evidence and its digest are written before cleanup starts and are untouched. The unreadable-record
   message is re-sorted newest first. Only the archive idempotency keys vary (L1).
6. `serialVerificationCleanup` is a module-level export: any code in the process that imports the file can
   set it (only RVS and the test do today). Setting it can only select the old serial order, never widen;
   a leak would make cleanup slower, not weaker.
7. Controls: the three new ones mutate the right lines, each anchor occurs once, and each kills a real
   assertion. Re-pointed controls: same meaning (`readModel` exclusion; the unreadable throw), anchors
   occur once. ci.yml: one matrix entry and one step, same shape as shard 139; nothing weakened. Budget:
   210 s measured locally, 420 s declared, limit 480 s: thin on a hosted runner, unverified.

## Must be rechecked when merged onto batch 246
- Shard number: batch 246 already has shards 140-151 (140 is `logic-block-move` / `logic-block-rederive`).
  Renumber this test (next free is 152) in package.json, run-matrix.sh, ci.yml, producers and the
  lock-observability pin.
- Stock holds: `applyLineStockHold` (B246 `line-stock-hold.ts:766`, called at B246 MRI:6670) runs on host
  and line archives and reads/locks live reservation rows by `reservation_held_for_record`
  (`liveHolds` :389-420), a plain column, not a relation. Host and reservation entities are unordered and
  can run at once. Couple hold host, line and reservation entities, and check whether any probe leaves a
  live hold.
- Totals refresh: on B246 a line archive updates its header and bumps the header revision
  (`refreshStoredTotals`, B246 MRI:5387-5460). The header is the relation target, so its group starts
  later and re-reads its revision: safe by order. Two line entities under one header serialise on the
  header lock. Not traced: whether the nested header update can refuse on a header rule over an
  intermediate total, which would make line order matter.
- B246 RVS adds `#currentRevision` and one `#arrange` condition (regions 2776-2860, 3289). No new
  `#operations.find` or `#queries.find`, and no edit to the cleanup loop: the text merge should be clean,
  but re-read the cleanup once merged.
- Posting rules (0201, `posting-rule-step.ts`): skipped when verifying (B246 MRI:6560, :2793). Migrations
  0200-0203 add no trigger on module tables. Cancel meaning and booking resource plans: nothing found on
  the archive path, not exhaustively traced.
- Re-run all five controls and the two SALES-PARITY anchors on the merged tree; re-measure shard time.

## Follow-ups
- Connection timeout on role pools so starvation is an error, not a hang.
- Global lock order in `lockTotalledParents` (M3).
- Count check for handed-out records in `archiveProbeRecords`.
- The two items the lane filed (price-list repeat-update count; 15 per-company rows left live).

## Not checked
- Nothing executed: no tests, no controls, no timing. H2, M2 and M3 are from reading code.
- Database triggers on module tables were swept by a helper reader, not re-read by me line by line.
- Whether an asynchronous worker consumes the archive outbox rows during cleanup.
- Workflow-verifier pool use during cleanup (template probe is create-only, so I did not trace it).
- Full CI, hosted runner time for the new shard, Node 22.22.2.
