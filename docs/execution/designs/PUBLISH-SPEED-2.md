# PUBLISH-SPEED-2 — Faster publishing without weaker release verification (design)

Base `2ed329b85` (`packet/PUBLISH-SPEED-1`); line references are at that base. Design only. Numbers are
from this lane's sandbox (4 cores, PostgreSQL 16, Node 22.23.5, not the 22.22.2 pin; no digest depends on
it), measured with throwaway probes that are not committed. One run unless a range is given.

## 0. Measurements this design rests on

Probe: `combined-business-publish-13` (publishes change 14 on top of changes 0-13). It verifies twice:
at install (plan 1,193 scenarios) and at approval (plan 1,226). Timers wrapped the scenario loop, the
cleanup and each cleanup step. A second connection polled `pg_stat_activity` every 5 ms (it adds load,
so the cleanup takes 47 s here against PUBLISH-SPEED-1's 31-34 s; read the ratios, not the totals).

| Measure | Install | Approval |
|---|---|---|
| Scenarios executed, wall | 1,110, 50.1 s | 1,143, 42.4 s |
| of which declared evidence / searchable exclusion / archive restrict | 19.4 / 14.4 / 7.1 s | 16.1 / 12.2 / 6.0 s |
| Cleanup records (all distinct), entity types | 3,106, 76 | 3,207, 79 |
| Cleanup wall: total = pre-archive get + archive | 47.0 = 8.5 + 38.1 s | 47.4 = 9.0 + 38.0 s |
| Node CPU during cleanup; mean busy backends | 19.5 s; 0.56 | 19.6 s; 0.52 |
| Records needing a fixture clear | 0 | 0 |

- **M1, read scoping.** A probe asked whether a read snapshot is held for the verifier's pool at the first
  scenario and during the cleanup: **no, both times.** Verification holds no read snapshot. Every read is
  its own trusted transaction (`request-context.ts:313-318`: `withTrustedRequestRead` falls back when
  `currentReadSnapshot` is empty). The only snapshot in the query path is the one a clocked-totals get
  opens and closes for itself (`module-runtime-interpreter.ts:1146-1158`). No memo outlives one read.
  The PUBLISH-SPEED-1 record's "the candidate view carries request-scoped read-snapshot state" is wrong
  for verification.
- **M2, concurrent cleanup (throwaway).** Three workers took records from the reverse-creation list.
  An archive refused because a child was still live was retried alone at the end. Results over 2 runs,
  4 verifications: **25.4-31.3 s against 47 s serial (1.5-1.9x)**. 659-670 archives (21%) were refused
  for order and retried. Node CPU 15.8-19.6 s. Mean busy backends 0.83-0.99 of 3.
- **M3, lock waits under M2.** In about 4,000-5,100 samples per cleanup, a backend was in a lock wait
  in about 5% of the busy samples: `Lock:transactionid` 155-201, `Lock:advisory` 41-52. The waiters were
  the archive dependents check (`SELECT 1 FROM <child table>`), the owner and live read, and the per-field
  dated-source advisory lock (`module-runtime-interpreter.ts:4171`). Each was blocked by another archive
  that was still in flight. **A trust evidence insert was never seen waiting.** The idempotency lock is
  per key (`trust/postgres-trust-service.ts:480-493`), and the triggers on the five trust tables take no
  lock shared across the tenant (0070 `seal_record_creations`, 0089 `seal_line_fill`, 0098 writer xid,
  0156 attribution guards). **The trust evidence inserts do not serialise.**
- **M4, CPU profile of serial cleanup.** In-process sampling, 52.1 s wall with profiler overhead:
  Node idle (waiting on PostgreSQL) 33.1 s (64%), socket writes 4.0 s, garbage collection 1.1 s, pg row
  parsing 0.9 s. The executor's linear catalog scans cost about 0.6 s self (`#invokeEffect`'s
  `#operations.find`, `release-verification-service.ts:3643`; `#findQueryForEntity`).
  Confirmation-grant hashing costs 0.6 s. Cleanup is bound by round trips, not by Node compute.
- **M5, footprint of the plan (change 14: 1,226 scenarios, 86 entities, 126 relations).** Each scenario
  was charged its kind's measured mean time. Its write footprint is the closure of its entity over the
  storage relations. Read-all scenarios on entity E were joined with every scenario that can write E.
  Over **all relations: 10 groups, and the largest holds 41.3 of 45.4 s (91%)**, so no worker count does
  better than 1.10x. Over required relations only: 19 groups, largest 53% (at most 1.9x). That second
  model is unsound: searchable exclusion also arranges optional relation targets (`:2290-2310`).
- **M6, how much a change alters the plan.** From change 13 to change 14, all 1,193 earlier scenario
  fingerprints are unchanged and 33 are new, across 3 entities.

## A. Cleanup first (31-47 s of each verification)

**What makes it slow.** `archiveProbeRecords` (`release-verification-service.ts:1898-1976`) runs one
record at a time, newest first. Each record costs a get through the gateway (about 2.8 ms) and then a full
archive operation (about 12 ms): the trust envelope, five evidence inserts, the role switches and the
batched dependents check. That is about 40 round trips in series (M4: Node is idle 64% of the time).
Nothing in it is wasted work. The get is the check that every probe record can be read
(`VERIFICATION_PROBE_RECORD_UNREADABLE`). The archive is the audited write that leaves no live probe
row behind.

**The safe change: A1, cleanup in dependency order with bounded workers.**
1. Order comes from the compiled storage relations, not from timing. Build the entity graph with an
   edge from source to target for every relation. Collapse strongly connected sets (self-references,
   cycles) into one group. A group becomes ready only when every group that references it is finished.
   Inside a group, records keep today's rule: one at a time, in reverse creation order. Groups that are
   ready run at the same time on at most K workers.
2. Each record goes through exactly today's steps: the same get, the same fixture clear, the same archive
   operation and the same refusals. The scheduler is the only new code. `#archiveProbeRecordsReal`
   stays byte-identical in substance.
3. Any refusal, statement timeout or lock timeout fails the cleanup. Nothing is retried. M2's retry
   existed only in the probe. When one record fails, no new record is handed out, the in-flight ones
   settle, then the error is thrown. `runThenCleanup` (`run-then-cleanup.ts:8-52`) still puts a
   scenario error first. Unreadable records are still gathered and refused by name after all workers
   have settled.
4. K = 3: the runtime pool's maximum is 4 (`customization-service.ts:4739`), so one connection stays
   free; M2 ran at K = 3 without starving it. The workflow verifier keeps its own pool.
5. Why this changes no outcome. A parent is always created before its children, because a child needs
   its id. So today's reverse-creation order and a topological order by entity are both orders in which
   children come before parents, for every declared relation. An archive guard that the order could
   change would have to read a probe record of another entity with no declared relation. The build
   packet lists every archive-time guard (`assertNoActiveDependents`, the line-stock
   `requireNothingWaiting`, and the guards for allocations and bookings) and shows that each one follows
   a declared relation. It puts any entity that fails this into one serial group.

**A2, Node only.** Index the executor's catalog and fixture lookups (by entity and kind, by record id):
about 0.6-1 s per verification, no change in meaning.

**Expected gain.** M2 measured 1.5-1.9x even while paying for 21% order refusals. Topological order
removes those refusals, so expect about 2x on the cleanup: roughly 15-22 s saved per verification, about
-15 to -22% per publish at change 14, and the same saving once in setup. The ceiling is Node: 19.5 s of
CPU against 47 s of wall time, so about 2.5x however many workers there are.

**Risk.** Low to medium: a Critical file, but the scenarios are untouched, the archives are the same
audited operations, order comes from the schema, and a wrong order refuses the release (fails closed).

**Rejected for A.** (a) Dropping the pre-archive get: it is the readability check. (b) Archiving in bulk
with SQL: it would skip the trust evidence for each archive (missing audit rows). (c) Running verification
inside one transaction that is rolled back: 48 deferred constraint triggers in `db/migrations` (and the
materializer's) would never fire, so commit-time checks would go unverified. (d) Cleaning up after
activation: probe rows would be live to users in the meantime, and the readability check could no longer
refuse the release.

**Build packets.** `PUBLISH-SPEED-3-CLEANUP` (A1 + A2, one Critical file plus a test). Controls
(expected-red): (1) the scheduler archives a parent before its child, and verification must refuse the
release; (2) the scheduler drops one record, and the PostgreSQL assertion "no live probe row after
verification" (new, counts live rows written by the verifier's actor) must go red; (3) a worker throws
in mid-cleanup, and the first error must surface only after the in-flight archives have settled.

## B. Concurrent scenarios

**First, how reads are scoped (settled by M1).** Verification holds no read snapshot, and no memo
outlives one read. A worker therefore needs only its own AsyncLocalStorage scope that holds no snapshot.
The build asserts at each worker's start that `currentReadSnapshot(pool)` is empty, and fails closed if
it is not. It must never open `withReadSnapshot` across a write, because writes go through `runOutside`
(`request-context.ts:44-67`), which would end a sibling's snapshot.

**What concurrency would have to keep:**
- *Snapshot isolation.* Every operation and every read is its own transaction. Dated-source writes demand
  READ COMMITTED (`module-runtime-interpreter.ts:4163-4169`). Isolation is per call and unchanged.
- *Committed rows of the same or related entities.* Probe rows are committed and stay until cleanup.
  A searchable-exclusion probe passes only if a search for the excluded text returns **no** record at all
  (`release-verification-service.ts:2345-2355`). Its positive witness passes over answers that other
  records fill (`:2368-2383`). Uniqueness probes and list evidence also read every live row. Under
  concurrency, which foreign rows exist at the time of the read depends on scheduling, so the outcome
  would depend on scheduling. **Rule:** a scenario that reads every live row of E runs in the same serial
  group as every scenario that can write E (the closure over all relations, optional ones included).
  M5: that rule leaves 91% of the time in one group, so the gain is at most 1.10x on the combined
  business. A finer grouping would need a proof, for each probe kind, that its answer does not depend on
  foreign rows. Searchable exclusion has none (enum values are shared), so none is proposed.
- *The three executor caches* (`:1659-1682`). `#sharedArrangements` checks, awaits the create, then sets
  (`:2834-2843`). Two workers would each create a "shared" parent. It becomes a map of promises, the
  pattern `#systemInputValues` already uses (`:3586-3604`). `#observedFixtures` (`:2848`, `:2993`) gets
  the same fix. `#createdRecords` appends after each create, so parents still come before children in
  each chain. Its slot replacement (`:3023-3086`) is safe because nothing is ever removed.
- *Token counter.* `#ordinal` (`:3974-3988`) feeds the probe values and the idempotency keys
  (`:3663-3667`). Shared across workers, both would depend on scheduling. Tokens become
  (plan index, counter within the scenario). The silent harm to guard against: one idempotency key in
  two scenarios replays the other scenario's receipt as this one's evidence. Expected-red control: force
  a duplicated ordinal, and the scenario must be refused (`SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT` or a
  probe mismatch).
- *Document-number sentinel.* It is hashed from (record id, field) (`module-runtime-interpreter.ts:7253-7264`)
  and takes no sequence lock (`:7311-7324`). It does not depend on scheduling. No change.
- *Evidence order.* Results and derivations are already sorted by scenario id (`compiler/src/verification.ts:207-208`);
  a probe's digest is stable once its tokens are per scenario.
- *Cleanup order.* As in A1. *Trust evidence inserts* do not serialise (M3).
- *Lock order and timeouts.* The locks are: the per-key idempotency lock; the per-field dated-source lock,
  which is tenant-wide and exclusive, so two groups writing one dated field queue on it; the parent row
  lock in the dependents check; and the aggregate generation shared lock plus the cache-key exclusive
  lock (`module-runtime-interpreter.ts:8943-8962`). An operation that takes two field locks must take
  them sorted by field id. `lock_timeout` and `statement_timeout` fail the release, never retry. The
  live write path already retries a deadlock (40P01) once (`request-context.ts:69-91`). That is
  idempotent by key and stays as it is. It is not a timeout retry.
- *Connection limits.* K ≤ runtime pool − 1 (3); the workflow verifier keeps its own pool. The first
  failure fails the release, and cleanup runs once the in-flight scenarios settle.

**Expected gain:** at most 1.10x on scenarios for the combined business under the only sound grouping
(M5). Node work caps any gain near 2.5x in any case. **Risk:** high: a Critical check whose outcome
could start to depend on scheduling. **Recommendation:** do not build B. Revisit only with a proof per
probe kind, or a business whose relation graph splits (re-run M5).
**Build packets, only if revisited:** `PUBLISH-SPEED-4-EXECUTOR` (promise caches, per-scenario tokens; safe
alone), then `PUBLISH-SPEED-5-GROUPS` (grouped workers behind M5's rule).

## C. Publish a reviewed set of changes as one release

**What exists today.** A `changeSet` of 2-16 members already publishes as one release
(`customization/src/patch.ts:750-757`). Both the visual builder and the AI drafter can produce one
(`ai-draft-kinds.ts:566-568`, `:917`). Approval binds `releaseDiffBinding(parent, candidate)` over the
whole compiled diff (`release-diff-binding.ts:31-46`, `customization-service.ts:3345`), and the rendering
is never truncated (`customization/src/candidate.ts:227`). A draft is stale unless its parent is live
(`:3285-3293`). One verification plan covers the whole candidate. A refused member refuses the whole
draft, but the refusal names the change (`patchIndex`), not the member (`apply.ts:228`). The combined
business needs 15 releases only because its 88 changes are packed into sets of at most 16
(`test/helpers/combined-business.ts:200-223`).

**Proposal C1: a larger reviewed set.** Raise the member cap (the number is the owner's call, Q1).
Optionally let an owner stack drafts, each one's parent being the previous draft rather than the live
release, and publish the stack as one release. A stack is the same thing as a longer `changeSet`.
- *Preview.* One rendered diff from live to the final candidate (as today), plus one section per member
  showing that member's own diff against the state before it, so the reviewer sees who added what.
- *Independent approval.* It binds the final diff's digest and the digest of the ordered member list.
  Adding, removing or reordering a member makes a new candidate and voids the approval. The approver
  must be independent of the author of **every** member. Today only the one patch's author is compared
  (`customization-service.ts:3456-3481`).
- *Verification.* One plan of the final candidate. That is the same evidence as today's last release of
  the chain. Intermediate states are never activated or seen by anyone, so nothing goes live unverified.
  Approval-time checks that compare parent with candidate (logic examples, stored computations,
  `:3310-3344`) already cover every member.
- *Kinds kept out of sets* (calculated display, validation, move rules, action permission changes,
  `patch.ts:864-890`; workflow review digest `:3346-3370`) stay own drafts in v1; a follow-up per kind.
- *One member refused.* The whole set is refused. A partial publish would be a candidate nobody previewed
  or verified. The refusal names the member: add `memberIndex` to apply refusals. A failing scenario is
  reported with its entity and operation, and with the members whose diffs touch that entity. The owner
  edits or removes that member and drafts again. The chain applier makes the re-draft cheap.
- *AI parity.* The cap is one shared constant that the AI schema reads, so the drafter gets the same
  limit. No new AI exception.

**Expected gain** (estimated, not measured end to end, because the cap forbids an 88-member draft):
the combined chain goes from 15 verifications to 1. The approval-time verification of the final
candidate measured 78-99 s of approval and activation, so the whole chain takes about 2 minutes instead
of about 15 x 90 s ≈ 22 minutes, plus a larger diff to render. **Risk:** in review, not in verification.
An 88-member diff (40 → 86 record types, 123 → 265 screens) is a great deal to approve in one sitting.
The member sections and the cap are the mitigation.
**Build packets.** `PUBLISH-SET-1` (the cap, member sections in the preview, `memberIndex` in refusals).
`PUBLISH-SET-2` (approval binds the member-list digest; the approver is independent of every author;
a failure names its members). Controls: an approval of a set whose member list changed afterwards
refuses activation; a set with one member authored by the approver refuses; a set with one failing member
activates nothing (no member's record type goes live).

## Considered and rejected: verify only what a change can affect

It is tempting. M6 shows that 1,193 of 1,226 scenarios keep their fingerprint, so scenario time would
fall about 30x. It is unsafe:
1. A fingerprint hashes only the scenario's own declaration (`compiler/src/projections.ts:3372-3376`). It
   does not cover the catalog, the storage, the triggers, the policies or the runtime code that the
   scenario runs against.
2. Under the conservative footprint (M5), 91% of scenario time is one connected group. A change that
   touches a common entity (party, item, location) can change almost any outcome, so the set provably
   unable to change is close to empty.
3. Evidence carried over from the parent release was produced against the parent's catalog and code.
   Reusing it amounts to caching verification. The existing derivations (`release-verification-service.ts:1125-1180`)
   leave a scenario out only when it cannot be built. They give no "unchanged" reason.

A sound version needs a fingerprint over the scenario's whole closure (catalog slice, storage slice,
triggers, platform code digest): a research item, not a slice.

## Recommended order

1. **C (PUBLISH-SET-1, -2)** once the owner settles Q1-Q3: a 15x cut in reviewed releases for G02, with
   no change to how verification runs.
2. **A (PUBLISH-SPEED-3-CLEANUP)**: about 2x on cleanup, about -15 to -22% per verification, the
   scenarios untouched.
3. **B: not now.** At most 1.10x under the only sound grouping. `PUBLISH-SPEED-4-EXECUTOR` may land on
   its own as hygiene.
4. Verify only what changed: rejected.

## Questions only the owner can decide

- Q1. How many members may one reviewed set hold (16 today: 32, 64, no cap)? The trade is the size of
  one review against the number of publishes.
- Q2. May one set hold changes by several authors? If so, must the approver be independent of all of
  them? (Recommended: yes and yes.)
- Q3. Is it acceptable that one refused member refuses the whole set, with no partial publish?
  (Recommended: yes.)
- Q4. Should calculated displays, validations, move rules and permission changes stay out of sets in v1?
- Q5. Build A (a scheduling change in a Critical file, about 2x on cleanup) now, or after C, re-measured?
