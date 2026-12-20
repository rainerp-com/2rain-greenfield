# PUBLISH-RETRY-1 — An interrupted or failed publish can always be tried again

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base: `a844ebafc` (PUBLISH-SPEED-3-CLEANUP). No migration. No permission or grant. Critical: `release-verification-service.ts` (RVS), `verification-leftovers.ts` (VL). CI: shards 154-157 (provisional, wired by hand as 153 was).

## Start: exists, missing, slice

- Exists: the release id is tied to its content; a kill or a failed cleanup left probe rows live under it, and every later approval of that change (and every start of a first-party release) was refused for good (PUBLISH-SPEED-3-CLEANUP review M1).
- Proved on the base (PostgreSQL, SIGKILL in a child): killed during the scenarios (178 rows left), after them (1532), during the cleanup (1526); each retry said "an earlier verification of this release left probe records live, so it cannot be approved again" with no way out. Same at start-up.
- Slice: before the scenarios, under the release-scope lock, leftovers are found by proof (change documents) and archived through the same cleanup; a retry's probe tokens take a fresh salt.

## Claims (first round, unchanged)

1. Leftover = a record whose first change (revision 1) the verification identity wrote under a release that was never live, every later change by that identity under that release, last change not an archive. Archived by the same dependency-ordered cleanup and audited write path, named in the report and the log; scenarios start only once a re-read finds none of this release's left.
2. Never a person's record: created by anyone else, under a live release, created twice, or changed later by anyone else is not a leftover; one this release's check created that someone changed is refused by name (`VERIFICATION_PROBE_RECORDS_TOUCHED`), nothing written.
3. Abandoned drafts: cleaned at the next verification of the application (it has the candidate view, executor and write path, and holds the lock; the worker has none).
4. Two starts at once: the release-scope advisory lock serialises them (two processes: one verified, the other waited and found it admitted).
5. Plain sentences: six codes mapped; Customize leads with the sentence, start-up logs `RELEASE_VERIFICATION_REFUSED <code>: <sentence>`.
6. Combined business: no record verification first wrote is left unarchived (changes 0-13 at start-up, 14 by approval).

## Review round (VERDICT REVISE a3db42d13): item -> what changed

Reproduced first on PostgreSQL against a3db42d13 (`verification-retry-3`, second test): H1 refused the retry (`VERIFICATION_LEFTOVER_CLEANUP_FAILED`); H2 refused the next change. H1 needs the killed recovery's first key to come back with another record: with three workers (kills after 5, 10, 50, 300 archives) it never did; with the serial cleanup killed after 9 archives (one scenario's record set repeats every 9 records, newest first) it does, and the test asserts that precondition.
- H1 -> RVS `#recoverLeftovers` salts when `findings.attempted || findings.leftovers.length`; `classifyLeftovers` returns `attempted` (some change document by the verification identity under this release: its own records, or another draft's it archived). Test: draft D killed, the next change's recovery of D's leftovers killed after 9 archives, retried and approved, nothing live, nothing older archived. Controls `h1-salt-after-any-leftover` (the old condition back), `h1-attempted` (unit).
- H2 -> this release's own leftovers first (only they refuse); other releases' in a second pass, one release at a time; a failure is logged by name in `VERIFICATION_LEFTOVERS_ARCHIVED ... could not be cleared (left live; this change is not refused for them): release <id>: <records> (<reason>)` and refuses nothing. Test: D2's probe company changed by someone else, so its records cannot be archived; the next change is approved and the log names what was left. Control `h2-other-drafts-refuse-nothing`.
- M1 -> `LeftoverRecord.revision` (last change document's revision); `#archiveProbeRecord` archives at that revision; a record whose revision differs, or moves during the clear or archive, is `VERIFICATION_PROBE_RECORDS_TOUCHED` (passed through, not wrapped). Test: a leftover whose row revision moved with no change document is refused as touched, by name. Control `m1-proven-revision`.
- M2 -> candidate query adds `NOT EXISTS fresh_tenant_intermediate_release_admissions`. Test: on the combined business (installed with intermediates) none is a candidate. Control `m2-intermediates-never-candidates`.
- M3 -> control `m3-release-clause` removes the admission and evidence clauses: the seeded business (same local person as the check) is archived as leftovers; killed by `verification-retry` ("the retry archived a record that existed before the killed attempt"). A second guard was added after the killed recovery in `verification-retry-3`.
- M4 -> the lock key is built only by `releaseScopeLockKey` (VL); `withReleaseScopeLock` (CAR) and the `pg_locks` read call it. packet/STAFF-APPROVAL-MERGE-1 builds the same string itself in its `withReleaseScopeLock`: at integration it must call `releaseScopeLockKey`, or the `pg_locks` read silently stops matching. Not merged here. Its `admitReleaseVerifiedHere` calls need `leadWithVerificationSentence`; its `beforePersist` must run before the persist thunk is returned, evidence still after cleanup.
- Ruling 6 -> `verification-retry` ran 336 s alone; split: the abandoned-draft case moved to `verification-retry-4` (shard 157). Now 246 s and 190 s.
- Also: the root `test` aggregate in package.json now lists shards 154-157 (first round missed 154-156; `test-reachability` failed on it). L3: the stale "Nothing is retried" comment corrected.
- Lows L1, L2, L4-L8 unchanged (recorded by the review; none silent for a person's record).

## Gates (in lane, on the committed tree)

- `tsc --noEmit` (5120 MB): 0 errors. ESLint and Prettier on every touched file: clean. `regen-shared --check`: current. `expected-red validate`: 4360 entries OK.
- Unit: `verification-leftovers` 15/15, `verification-cleanup-order` 15/15. Architecture: `ci-tiers` 16/16, `test-reachability` 23/23; `repository-hygiene` 12/13 and `test-lock-observability` 18/20 fail the same tests as on the base (sandbox runs as root, no docker).
- PostgreSQL 16 in the sandbox: `verification-retry` 1/1 (246 s alone; 336 s before the split); `verification-retry-4` 1/1 (190 s); `verification-retry-3` 2/2 (423 s, beside retry-4); `verification-retry-2` 3/3 (235 s); `verification-cleanup-order` 2/2 (284 s); `document-numbering` 15/15 (133 s). The guard added after the killed recovery in retry-3 ran green in the controls' restored runs.
- Controls, all red then restored on the committed tree: the 6 new (`h1-salt-after-any-leftover`, `h1-attempted`, `h2-other-drafts-refuse-nothing`, `m1-proven-revision`, `m2-intermediates-never-candidates`, `m3-release-clause`), the 5 of round one, and PUBLISH-SPEED-3's re-pointed `evidence-after-cleanup` and `left-live-refused`: 13 of 13.

## Not verified

- Full CI and hosted time of shards 154-157 (none dispatched). `scripts/check-records.sh` (shallow clone). Runs on Node 22.23.5; no touched test is a byte-for-byte digest test.
- The Customize page and start-up log not driven end to end (sentences and messages tested).
- H1 on hosted order: the reproduction needs the serial cleanup; with workers the collision is timing-dependent (the fix covers both).
- H2: a draft whose leftovers cannot be archived is retried (and logged) at every later verification; one failure stops that draft's pass, so most of its records stay live until support clears them.
- M1: a probe whose own writes bump a revision with no change document (line fill on a header) would now be refused as touched at recovery; not seen on distributor, measured or combined.
- Lock held by any session, not the caller (L1); dropped admin connection mid-run (L2). Non-audited rows outside the proof rule; leftover query unindexed (L3).

## Test it yourself

1. Install PostgreSQL as in the lane brief. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/verification-retry.test.ts`: a change is approved after its check was killed three ways; the log shows the leftovers archived first. `verification-retry-4`: an abandoned draft's leftovers are cleared by the next approval.
2. `verification-retry-3.test.ts`: a recovery killed part way is approved on the next try; another draft's stuck record is logged and refuses nothing; a record changed after its proof is refused by name.
3. `verification-retry-2.test.ts`: the app starts again after its first-party check was killed; two starts at once both come up.

## Decisions

- H2 second pass per release (a stuck draft does not stop another draft's cleanup). M1 refusal passes through the recovery unwrapped (it names the record and says nothing was changed by the proof).
- Minimal edits outside the topic: CAR (lock key, 2 lines), customization-service.ts (sentence on 3 calls), `apps/api/src/main.ts` (one log line), `document-numbering.test.ts` (one case), CI wiring (ci.yml, package.json, run-matrix.sh, reachability-producers, test-lock-observability).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PUBLISH-RETRY-1","base":"a844ebafcfe61956fb218e4ba7c219c2d517dd71","head":"26d1685c0aa37ad3033f196f2276d207f5c8d527","changedPaths":[".github/workflows/ci.yml","apps/api/src/main.ts","docs/execution/packets/PUBLISH-RETRY-1.md","package.json","packages/postgres-provider/package.json","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/release-verification-service.ts","packages/postgres-provider/src/verification-cleanup-order.ts","packages/postgres-provider/src/verification-leftovers.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/evidence/PUBLISH-RETRY-1.expected-red.json","test/evidence/PUBLISH-SPEED-3-CLEANUP.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/verification-kill-child.ts","test/helpers/verification-retry.ts","test/postgres/document-numbering.test.ts","test/postgres/verification-cleanup-order.test.ts","test/postgres/verification-retry-2.test.ts","test/postgres/verification-retry-3.test.ts","test/postgres/verification-retry-4.test.ts","test/postgres/verification-retry.test.ts","test/unit/verification-leftovers.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"classifyLeftovers"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"leftoverCandidateReleases"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"leftoverChangeDocuments"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"releaseScopeLockHeld"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"releaseScopeLockKey"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"verificationRefusalSentence"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"explainVerificationRefusal"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"leadWithVerificationSentence"},{"path":"test/helpers/verification-retry.ts","name":"touchAsSomeoneElse"},{"path":"test/helpers/verification-retry.ts","name":"probeCompanyBetween"},{"path":"test/helpers/verification-retry.ts","name":"bumpRevisionWithoutChangeDocument"}]}
```
