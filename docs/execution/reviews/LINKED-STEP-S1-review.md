**FIX** — no silent-harm path found (no unreviewed hand-over, no half-commit, no wrong booking), but two production defects and three smaller ones should be fixed before merge. Everything below is from reading `703f6faaa` against base `4588d4711`; nothing was run.

## Production defects

1. **An imported in-use booking reviews as "already out" but can never be confirmed.**
   - Scenario: a rental brought in by `recordExisting` with `state: 'inUse'` (allowed for tracked roles, `0059_booking_fulfilment.sql:641-650`). Its only history row has no `before_fact`, so `booking_is_handover` (`0132_linked_step_runs.sql:25`) is false.
   - Review: `booking_linked_state` returns `inUse` with null who/when (`0131:65-69`), and `previewLinkedSteps` still issues a token (`linked-step-runner.ts:302`). The page reads "Already handed over … at ." with a blank time.
   - Confirm: `record_linked_step_run` finds no row and raises `linkedStep.unavailable` (`0131:126-133`), every time. The delivery can never complete.
   - Fix: either refuse at review with its own sentence when `handedOverAt` is null, or accept the import row as the hand-over evidence.

2. **"Recorded and shown on both records" is recorded only, not shown.**
   - `platform.linked_step_runs_for` (`0131:144`) has no caller anywhere in `apps/` or `packages/`.
   - Called with A's id it would raise, because it authorises through the owner-side state read (`0131:150`).
   - `runLinkedSteps`' return value is discarded (`module-runtime-interpreter.ts:2373-2384`), so A's change document carries nothing (note §7 says it should).
   - The review line omits who, the unit and B's number (`apps/web/src/linked-step-review.ts:47-49`): "This will also hand over on the visit it links to".
   - The record discloses part of this under Decisions and Filed. I don't think that satisfies the ruling; the owner should rule if they disagree.

3. **A refusal from the join writer surfaces as a raw database error.**
   - `runner.ts:565` is outside any try, and `engineCode` (`:208-215`) maps only `booking.*`.
   - Scenario: on the already-out branch nothing is locked, so a Return committing between the state read (`:479`) and the insert (`:565`) raises `linkedStep.unavailable`. The move rolls back correctly, but the page shows a generic failure instead of a re-review. Defect 1 fails the same way.

4. **`prepareMoveReview` uses a deny-list of channels (low).**
   - `semantic-operation-gateway.ts:1110-1113` refuses AGENT, WORKFLOW and IMPORT; `SYSTEM` passes.
   - No production code issues a SYSTEM invocation today, so there is no live path. The ruling is "a person", so an allow-list (UI, plus API if intended) is the safer form.
   - The confirm side checks no channel at all; it rests on holding the token and on the human check at `runner.ts:372-376`.

5. **Moves with arguments (low).**
   - The page never passes `moveArguments` (`surface-runtime.ts:2892-2898`), so the reviewed input has no `arguments` and a linked move with argument fields likely cannot be confirmed from the page (not traced to the refusal).
   - Admission does not enforce rule 1's second sentence, "the move's own arguments may not write that column" (`canonical-model/src/linked-step.ts:253-266`).
   - If arguments did write the link, confirm would return `stale` forever (`runner.ts:475`). No harm, but a dead end.

6. **Binding A6 is unmet (disclosed in Filed).** Board, after-save and composed actions drop the move with no link to the move page.

## What I checked and found sound

- **Grant path.**
  - No second grant writer; the attest is the 11-argument form the amended note requires (`runner.ts:406`; the 13-argument form is not used).
  - One `command` object goes to both the attest and `booking_apply` (`:397`, `:417`, `:531`).
  - Reviewed values come from the verified token, and the body is bound to it by `inputDigest` (`:359-371`).
  - An ordinary grant fails twice: at the chokepoint (`gateway.ts:767`) and again because it has no `grantId` or `reviewedInput` (`runner.ts:378`).
  - `prepareIssueConfirmation` still denies a move (`gateway.ts:1158`).
- **Already-out branch.** Nothing is attested or consumed; id, revision, outcome and permission are all compared (`runner.ts:512-520`).
- **Atomicity.** The step runs after the module-role scope closes, in A's transaction, before the receipt (`interpreter.ts:2370-2384`). Every refusal raises.
- **Interpreters.** Only the serving interpreter gets the authority (`serving-gateways.ts:204-215`). The workflow (`workflow-gateway.ts:224`) and verifier (`interpreter.ts:626`) constructions do not.
- **Connections.** The attest runs on the issuer pool before any client is taken (`interpreter.ts:1843`); nothing holds one pooled connection while awaiting another.
- **Locks.** B is not pre-locked. Admission keeps A's ownership tree disjoint from B's and the resource's (`linked-step-admission.ts:72-81`) and refuses mutual steps. A three-type cycle is not refused; PostgreSQL would detect it and abort whole.
- **Company.** No new lookup has a company predicate in SQL (`runner.ts:174-181`, `0131:52`, `0131:59-64`, `0131:126-131`, the last also without `o.entity_id`). B's company is derived from B's row and compared with the company A's UPDATE returned (`runner.ts:495-500`). A is the row just updated.
- **Retry after refusal.** Same token with the same key (T6) and with a fresh key (T13) are tested. What the page actually does on a non-stale refusal, a new token with the same key (`surface-runtime.ts:2917-2919`), is untested. By reading it works: a new grant id gives a new grant row, and the old row stays unconsumed and unreachable.
- **Hygiene.** `test:unit` order equals `reachability-producers.ts` (107 = 107). Shard 68 is wired in `ci.yml`, `package.json`, `run-matrix.sh`, the producers and the hygiene test. No record has a `CI tier: pending` line.

## Controls

| Control | Kills? | For the stated reason? |
| --- | --- | --- |
| `linked-step-atomic` | yes | No. The expected `linkedStep.unavailable` comes from the join writer, so the mutant still rolls A back; it never shows a half-state. |
| `linked-step-no-time` | yes | No. It dies on the engine refusing the sent time, before the "recorded at confirmation" assertion. |
| `linked-step-permission-on-b` | yes | Half. It dies on the already-out assertion (control 12); the hand-over half (control 11) is never exercised. |
| `-reviewed-booking`, `-reviewed-binding`, `-grant-door`, `-audit-both`, three admission controls | yes | Yes. |

None certifies a refusal it removed.

## Test and record gaps (nits)

- No test drives the web door (`showMoveReview` then confirm) or the `session.ts` redirect; T12 only calls `prepareMoveReview` with AGENT.
- T11 makes no real workflow attempt; T15 (cross-company link) is absent.
- T17 does not observe the witness. The witness probes `issueOrdinaryGrant`, which stops before the chokepoint, and on an empty link never reaches the state read.
- The record's `CI tier: full` line points at a run whose gate was red on the repo-wide secret scan (stated in Gates as not from this diff).
- `test/unit/linked-step.test.ts:495-496` holds two RFC test-vector UUIDs, the only non-fixture-style literals; the rest are `76000000-0000-4000-8000-…`.
- `record_linked_step_run` is callable by any runtime-login code with a caller-supplied `human_id`. It grants nothing, but the audit row is only as honest as its one caller.

## Renumber at integration

0131 is contiguous on the base (top is 0130). The renumber must touch:
- the migration filename and the `(0131)` comment at `linked-step-runner.ts:194`;
- `db/schema.snapshot.json` (regenerate);
- `expectedTableCount` 234 and the new entry in `tenant-completeness.manifest.json`, which will collide with other packets;
- the packet record text;
- rung 103 in `canonical-model/src/linked-step.ts:15`, `reader-rungs.ts` and the unit test title.
