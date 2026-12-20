# PUBLISH-RETRY-1 — An interrupted or failed publish can always be tried again

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Base: `a844ebafc` (PUBLISH-SPEED-3-CLEANUP). No migration. No permission or grant. Critical: `release-verification-service.ts`. CI: shards 154-156 (provisional, wired by hand as 153 was).

## Start: exists, missing, slice

- Exists: the release id is tied to its content; a kill or a failed cleanup leaves probe rows live under it; `#refuseLiveProbeRecords` (RVS) then refuses every later approval of that change, and every later start of a first-party release, for good (review M1).
- Proved on the base (PostgreSQL, SIGKILL in a child process): killed during the scenarios (178 rows left), after the scenarios (1532), during the cleanup (1526), then approved again in Customize: each time "an earlier verification of this release left probe records live, so it cannot be approved again: <20 record ids>". Killed at start-up (measured app): every later start fails with the same sentence. A person sees that text and has no way out.
- Slice: before the scenarios, under the release-scope lock, leftovers are found by proof and archived through the same cleanup; a retry's probe tokens take a fresh salt. Follow-ups listed under Not verified.

## Claims

1. Leftovers are archived first (`#recoverLeftovers`, RVS): `verification-leftovers.ts` reads the change documents; a leftover is a record whose first change (revision 1) was written by the verification identity under a release with neither admission nor evidence, with every later change by that identity under that release, last change not an archive. Archived by `archiveLeftoverProbeRecords` through `#archiveRecords` (the same dependency order, workers, readability get, fixture clear, audited archive), named in the cleanup report (`leftovers`, `leftoverNames`) and the log (`VERIFICATION_LEFTOVERS_ARCHIVED`). A second read must find none of this release's left, or the approval is refused (`VERIFICATION_LEFTOVER_CLEANUP_FAILED`). Scenarios start after that.
2. Never a person's record: a record created by anyone else, written under an admitted release, created twice, or changed later by anyone else (another principal, a subject, approver or delegation, another release) is not a leftover. One this release's verification created that someone changed is refused by name (`VERIFICATION_PROBE_RECORDS_TOUCHED`) before anything is written.
3. Abandoned drafts: found by the same rule at the next verification of the application (not the worker: the worker has no candidate view, no executor and no write path for the record types; the next verification has all three and already holds the lock). Their records of a type the candidate lacks are left and named in the log.
4. Two at once: every admission path (Customize approve, start-up `selectBootRelease`) already holds the release-scope advisory lock; the second process waits, then finds the release admitted. Verification reads `pg_locks`: without the lock held (direct calls in tests) it cleans nothing and refuses its own leftovers by name, as before.
5. Retry tokens: when the release had any earlier attempt, `#token` adds a fresh salt, so record ids, probe values and idempotency keys do not replay the earlier attempt's (the base also failed scenarios on that). A first attempt hashes exactly what it did.
6. Plain sentences: `VERIFICATION_REFUSAL_SENTENCES` maps the six codes of the family; Customize puts the sentence first (`leadWithVerificationSentence` on all three admission calls; the page shows the message); start-up logs `RELEASE_VERIFICATION_REFUSED <code>: <sentence>` (`apps/api/src/main.ts`).
7. Item 6, by reading: writes reach the database only through the operation gateway; capability effects (postings, receipts) are refused in verification by contract (`declaredCapabilityVerificationRefusals`); transitions write on the record moved. Proved on the combined business (changes 0-13 at start-up, change 14 by approval): 2946 and 3047 records first written, none unarchived. No cleanup fix needed.
8. Review M2: a record readable during the scenarios and unreadable only at cleanup refuses the release (new case in `document-numbering.test.ts`).

## Gates (in lane)

- `tsc --noEmit` (5120 MB): 0 errors. ESLint and Prettier on touched TypeScript and JSON: clean. `regen-shared --check`: current. `expected-red validate`: 4354 entries OK.
- Unit: `verification-leftovers` 13/13; `verification-cleanup-order` 15/15. Architecture: `ci-tiers` 16/16; `repository-hygiene` 12/13 and `test-lock-observability` 18/20 fail the same tests as on the base (sandbox runs as root, no docker; recorded by PUBLISH-SPEED-3-CLEANUP).
- PostgreSQL (every file added or touched, sandbox PostgreSQL 16): `verification-retry` 1/1 (364 s, three files in parallel); `verification-retry-2` 3/3 (184 s alone); `verification-retry-3` 1/1 (155 s); `verification-cleanup-order` 2/2 (289 s); `document-numbering` 15/15. Two starts at once: one process verified 1 release, the other 0.

## Controls (all red, then restored)

- `test/evidence/PUBLISH-RETRY-1.expected-red.json`, 5 entries: `leftovers-archived-first` (skip the archive: a salted retry starts with the leftovers live), `later-change-touched` (3 unit kills), `person-record-never-leftover`, `two-starts-wait` (the start-up's scope lock taken away), `unreadable-at-cleanup-refuses` (review M2).
- Re-pointed in `PUBLISH-SPEED-3-CLEANUP.expected-red.json`: `evidence-after-cleanup` (kill: no evidence for a failed cleanup) and `left-live-refused` (original: the recovery call; kill: the retry is not approved).
- All 7 red and restored on the committed tree.

## Not verified

- Full CI and hosted time of shards 154-156 (none dispatched). `scripts/check-records.sh` could not run here: the clone is shallow and the history it reads is missing (an unshallow fetch failed). Runs were on Node 22.23.5 (the sandbox's); none of the touched tests is a byte-for-byte digest test.
- The Customize page and the start-up log line were not driven end to end: the service messages and the sentence map are tested; `main.ts` only adds the log line.
- An abandoned draft's records of a type no later candidate has stay live (named in the log). Leftovers are not looked for on the existing-evidence branch (evidence implies a successful cleanup under the lock).
- The admission clause of the candidate-release query has no control of its own: every admitted release also has evidence, so removing it alone changes nothing.
- Non-audited rows (the 15 per-company rows filed by PUBLISH-SPEED-3-CLEANUP) are outside the proof rule. The leftover query scans change documents by release (no index; pre-tenant).

## Test it yourself

1. Install PostgreSQL as in the lane brief. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/verification-retry.test.ts`: a change is approved in Customize after its check was killed three different ways, each log line shows how many leftovers were archived first; then an abandoned draft's leftovers are cleared by the next approval.
2. Same for `verification-retry-2.test.ts`: the app starts again after its first-party check was killed; a leftover someone changed is refused by name with nothing changed; two starts at once both come up.
3. `node --import tsx --test test/unit/verification-leftovers.test.ts`: 13 pass, one per way a real record could look like a leftover.

## Decisions

- Behaviour change mandated by the brief: the PUBLISH-SPEED-3 H1 retry now recovers and is approved; its test and two controls (`evidence-after-cleanup`, `left-live-refused`) are re-pointed in place, claims kept.
- Minimal edits outside the topic: `composed-application-runtime.ts` (lock key from one function, 2 lines), `customization-service.ts` (sentence on 3 admission calls), `apps/api/src/main.ts` (one log line), `document-numbering.test.ts` (one new case).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PUBLISH-RETRY-1","base":"a844ebafcfe61956fb218e4ba7c219c2d517dd71","head":"579f50c3632d53704a8b5906d86a36593be27658","changedPaths":[".github/workflows/ci.yml","apps/api/src/main.ts","docs/execution/packets/PUBLISH-RETRY-1.md","package.json","packages/postgres-provider/package.json","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/customization-service.ts","packages/postgres-provider/src/release-verification-service.ts","packages/postgres-provider/src/verification-cleanup-order.ts","packages/postgres-provider/src/verification-leftovers.ts","scripts/run-matrix.sh","test/architecture/repository-hygiene.test.ts","test/architecture/test-lock-observability.test.ts","test/evidence/PUBLISH-RETRY-1.expected-red.json","test/evidence/PUBLISH-SPEED-3-CLEANUP.expected-red.json","test/helpers/reachability-producers.ts","test/helpers/verification-kill-child.ts","test/helpers/verification-retry.ts","test/postgres/document-numbering.test.ts","test/postgres/verification-cleanup-order.test.ts","test/postgres/verification-retry-2.test.ts","test/postgres/verification-retry-3.test.ts","test/postgres/verification-retry.test.ts","test/unit/verification-leftovers.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"classifyLeftovers"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"leftoverCandidateReleases"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"leftoverChangeDocuments"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"releaseScopeLockHeld"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"releaseScopeLockKey"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"verificationRefusalSentence"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"explainVerificationRefusal"},{"path":"packages/postgres-provider/src/verification-leftovers.ts","name":"leadWithVerificationSentence"}]}
```
