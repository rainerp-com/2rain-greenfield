# LINKED-STEP-MOVE-S1 — completing a delivery, confirmed by a person, also moves the linked order's lifecycle

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48568974568

Tier Critical (lifecycle writes on two records, trust evidence, migration, RLS/grant SQL). Base `origin/main` `506750fd6`; branch `packet/LINKED-STEP-MOVE-S1` (design branch merged for the note). Design `docs/design-notes/LINKED-STEP-MOVE.md` (Status AMENDED: design read amendments 1-17 folded; this is slice **MOVE-S1a**, a move step alone, per amendment 17). Migration `0138_linked_move_runs.sql` (next on `origin/main`; LINKED-STEP-S2 also takes 0138 — orchestrator renumbers). Reader rung 106 (`LINKED_STEP_MOVE_OPERATION_READER`, operation family; S2 also takes 106 — `renumber-rungs.mjs` at merge). Shard `postgres-83` (76-82 reserved for parallel lanes). Stops: none.

## Claims
1. `addLinkedStep` naming a lifecycle move of the linked type writes a step with `operationKind: 'move'` and id `<step>.move`; every S1 hand-over step keeps its bytes. Release asks for rung 106; an older reader fails closed.
2. Admission, each by its own sentence: M1 a humanRequired move of the linked type; M2 no approval; M3 no argument fields; M4 no step of its own; M7 no progress; M8 none of 0127's keys (booking, changeApproval, stagedChangeWriter, custody, stockBinding, documentPosting); no line (parent-state) move; M9 not a customer Decide move; M10 a stepped move (any kind) is never a Decide move nor on a capability's declared edge (compiler and the re-declared `contact_decision_edge`); M11 (MQ6 default) not a record type customers sign or decide on.
3. Review: A's eligibility unchanged; B's move eligibility is a second call and B's state/number show only under the viewer's read of B (read-back query permission in B's company); otherwise `permission` / `unavailable`, no token. Token holds `{stepId, targetRecordId, targetRevision, expect}` only.
4. Confirm, in A's transaction after A's UPDATE and occurrence: B re-derived from A's link and compared (id, revision, outcome) with the token; B's company must equal the company A's UPDATE returned; the epoch is locked and must equal A's; the gateway's `authorizeLinkedMove` makes the by-hand boundary and permission decisions at A's epoch; B runs through `#runLinkedMove` — the by-hand functions in order (input parse, storage contract, guard read set for B in B's company, totalled parents, prepare, UPDATE with the catalog's parent guards, selection sources, provider-error translation). Any refusal raises; A rolls back.
5. Already moved counts only when reviewed so; B is held FOR SHARE and re-checked, so a concurrent by-hand change makes it `stale`.
6. Audit: B's move is a child accepted invocation + change document + event + outbox, written by the trust service's private path (`linkedCommands` on the mutate result; bound to A's release, correlation and channel; no public writer); A's change document lists the step; `platform.linked_move_runs` joins them; B's page block reads it under B's read.
7. Release verification witnesses a move step (no ordinary grant; a fresh A reviews to `linkEmpty`; it never moves a B).

## Decisions
- Slice is MOVE-S1a (amendment 17): `CompiledLinkedSteps` stays `.max(1)`; hand-over + move together is MOVE-S1b. Gap item 6 is not closed by S1a alone.
- Move review lines travel in a sibling `moveLines` array (not the hand-over `lines`), so S1/S2 callers and LINKED-STEP-S2's edits stay untouched (additive).
- The already-moved hold is taken by the runner under the module role in A's transaction, not inside the join definer (the definer cannot name a module table safely); same hold until commit (note §6).
- No who/when for an already-moved B in S1a (amendment 16; MQ3): "was already Out".
- MQ6 default: refuse at compile (M11). MQ7 default: dead end with a way-forward sentence.
- State names on the page come from the Customize state id (`…:state.<type>_<slug>`), not a label lookup (the surface payload carries no state labels).
- `contact_decision_edge` re-declared in 0138; the six X14 edge controls now point at 0138 (same originals). CLASSIFIED 680 → 681; `expectedTableCount` 241 → 242.

## Controls (`test/evidence/LINKED-STEP-MOVE-S1.expected-red.json`, 15)
`linked-move-atomic` (claim 4), `-permission` (3/4), `-own-rules` (4), `-reviewed-revision`, `-reviewed-outcome` (4/5), `-already-lock` (5), `-audit-b` (6), `-parent-guards` (4; architecture test), `-progress`, `-approval-refused`, `-decide-door` (2), `-decide-edge` (2, definer). Fix round 1 adds `-company` (C1), `-epoch-lock` (C2), `-found-by-link` (C12), each observed by a scripted-client scene of `runLinkedMove` (the schema and the HMAC token keep them out of a PostgreSQL scene); no SQL mutant, so no 42P18.

## Gates
- (Before fix round 1) Full CI on `d4b45fa8c` (every job green, shard 83 included): line 4. Earlier heads failed on a test-only tsc cast and a missing language-coverage decision (both fixed in this branch).
- Controls (evidence.yml): https://github.com/rainerp-com/2rain-greenfield/actions/runs/48466296999 (11 killed as declared; its `atomic` was the rule-path mutant, which died by an execution failure and was replaced) and https://github.com/rainerp-com/2rain-greenfield/actions/runs/48476373906 (`atomic`, `permission`, `decide-edge` on the final manifest). The six X14 edge controls, repointed at 0138, were killed in 48466296999.
- Local: typecheck, build typecheck, eslint, prettier clean; `test:unit` 1397/1397; `test/postgres/linked-step-move.test.ts` 13/13 (apt PostgreSQL 16 via the docker shim). Local `test:architecture` lock/lease failures reproduce on `origin/main` (sandbox).
- Schema snapshot regenerated locally (C collation): +412/-1, the new table and three functions only; `check:schema` green in CI.

## Fix round 1 (critical review verdict FIX; code `986501780`, control manifest `4264211f8`)
Review file was not on the branch after the wait; worked from the ruling. C1/C2/C12 read as the three controls this record listed "not built" (company, epoch lock, found-by-link) — orchestrator to confirm.
1. Only B's declared refusal codes map (`refusalForMoveCode` → `null` otherwise); 40P01/40001/unknown propagate to the retry path — unit "fix round 1 item 1".
2. B's occurrence named by B's action (`#runLinkedMove` sets `creation_action`; trust service sets it per child so B's outbox seals B's batch) — M-T1 occurrence/batch asserts; architecture test.
3. B's decision via `hooks.onWriteClient` (`withRecordCompanyPolicyClient` on A's client) — unit order `decide:writeClient`; architecture test.
4. Amendment 14: A's non-accepted attempt carries `linkedStepId/Reason/OperationId/Code` (`linkedStepFailureDetails`) — M-T6; unit.
5. `record_linked_move_run(r,key,step,a,b,outcome,doc)` derives human, A's/B's operations and B's read; checks both occurrences this xact and B's company; deferred `linked_move_run_landed` checks receipt + change documents at commit — M-T16.
6. Runs store `b_entity`, `b_read_permission`; `linked_move_runs_for` no longer drops on a release change — M-T1 (retired operation still shown).
7. B's request digests B's own input — architecture test.
8. Writer gets `reviewed.targetRevision` — unit first scene; `-reviewed-revision` re-pointed (compare + live revision) and M-T4b.
Local: typecheck, build typecheck, eslint, prettier; `test:unit` 1403/1403; `linked-step-move.test.ts` 14/14; local controls `-company`, `-epoch-lock`, `-found-by-link`, `-parent-guards` killed. Snapshot regenerated (C collation). Evidence: https://github.com/rainerp-com/2rain-greenfield/actions/runs/48555204260 (9 controls on `986501780`: 8 killed as declared; `audit-b` now dies at commit — item 5 refuses the missing child evidence — re-declared in `4264211f8`, killed locally and on CI, https://github.com/rainerp-com/2rain-greenfield/actions/runs/48568980013). Full CI on `986501780` (48555198370) was red only on the composed-advancement 300s timeout flake; superseded by line 4 on `4264211f8`: every job green.

## Test it yourself
1. `node --import tsx --test test/unit/linked-step-move.test.ts` (10 tests, about 1 min).
2. Customize: a Visit (company-owned) with a lifecycle Reserved → Out ("Send out"); a Delivery linked to its Visit with Open → Completed ("Complete"); then `{"kind":"addLinkedStep","entity":"<delivery>","action":"Complete","link":"<delivery_visit>","operation":"<visit>.operation:…_action_send_out"}`. The preview says completing a Delivery also moves the Visit from Reserved to Out (Send out).
3. Open a linked Delivery and choose Complete: the page says "This will also move Visit … from Reserved to Out (Send out)…"; confirm. The Delivery is Completed and the Visit is Out; the Visit's page shows "Send out by …, from Delivery … (Complete)".
4. Send the Visit out by hand first: Complete says it was already Out and completes without moving it again. Return the Visit: Complete shows "… is Returned, so it can't be moved to Out…" instead of the button.
5. With PostgreSQL: `node --import tsx --test test/postgres/linked-step-move.test.ts`.

## Filed
- M-T13 (a rule on B's move reading a linked record passes as by hand, amendment 1a) is pinned by the architecture test only; a PostgreSQL scene is owed.
- M-T14 (parent-guarded B under a closed parent) needs a fixture where B has a parent; pinned by the architecture test and control.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"LINKED-STEP-MOVE-S1","base":"506750fd6cedcc70ecb109ed580564d5a7d63ce3","head":"4264211f83420f373ae4771c5d1ed9339de6a7f0","changedPaths":[".github/workflows/ci.yml","apps/web/src/linked-step-review.ts","apps/web/src/surface-runtime.ts","db/migrations/0138_linked_move_runs.sql","db/schema.snapshot.json","docs/design-notes/LINKED-STEP-MOVE.md","docs/design-notes/LINKED-STEP.md","docs/execution/packets/LINKED-STEP-MOVE-DESIGN.md","docs/execution/packets/LINKED-STEP-MOVE-S1.md","docs/execution/reviews/LINKED-STEP-MOVE-design-read.md","package.json","packages/canonical-model/src/document-posting-engines.ts","packages/canonical-model/src/linked-step.ts","packages/canonical-model/src/reader-rungs.ts","packages/compiler/src/compiler.ts","packages/compiler/src/documents.ts","packages/compiler/src/linked-step-admission.ts","packages/customization/src/apply/linked-step.ts","packages/customization/src/render.ts","packages/postgres-provider/src/linked-step-runner.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/release-verification-service.ts","packages/postgres-provider/src/serving-gateways.ts","packages/postgres-provider/src/trust/postgres-trust-service.ts","packages/runtime/src/semantic-operation-gateway.ts","scripts/run-matrix.sh","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/architecture/test-lock-observability.test.ts","test/architecture/test-reachability.test.ts","test/evidence/LINKED-STEP-MOVE-S1.expected-red.json","test/evidence/X14-CUSTOMER-LINKS-S3.expected-red.json","test/fixtures/g2/language-conformance/decisions/LINKED-STEP-MOVE-S1.json","test/helpers/linked-move-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/linked-step-move.test.ts","test/unit/linked-step-move.test.ts"],"symbols":[{"path":"packages/canonical-model/src/linked-step.ts","name":"linkableMove"},{"path":"packages/canonical-model/src/linked-step.ts","name":"compiledLinkedSteps"},{"path":"packages/compiler/src/linked-step-admission.ts","name":"linkedStepProblem"},{"path":"packages/postgres-provider/src/linked-step-runner.ts","name":"runLinkedMove"},{"path":"packages/postgres-provider/src/linked-step-runner.ts","name":"previewLinkedSteps"},{"path":"packages/postgres-provider/src/linked-step-runner.ts","name":"readMoveTarget"},{"path":"packages/customization/src/apply/linked-step.ts","name":"addLinkedStep"}]}
```
