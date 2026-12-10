# LINKED-STEP-MOVE-S1 — completing a delivery, confirmed by a person, also moves the linked order's lifecycle

Status: BUILT
CI tier: pending full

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
`linked-move-atomic` (claim 4), `-retry-propagates` (C1), `-own-occurrence` (C2), `-join-derived` (C12), `-permission` (3/4), `-own-rules` (4), `-reviewed-revision`, `-reviewed-outcome` (4/5), `-already-lock` (5), `-audit-b` (6), `-parent-guards` (4; architecture test), `-progress`, `-approval-refused`, `-decide-door` (2), `-decide-edge` (2, definer). Not built, with reason: company compare (the link's foreign key carries the company, admission rule 3, so B's company equals A's by the schema — as S1 control 3); epoch lock (the decision's own epoch compare refuses the same case); found-by-link (needs a token only the in-process HMAC key mints — as S1 control 9).

## Gates
- Local PostgreSQL (apt PostgreSQL 16 via the docker shim): `test/postgres/linked-step-move.test.ts` — see the record's final gates line.
- Schema snapshot regenerated locally (C collation): +412/-1, the new table and three functions only.

## Test it yourself
1. `node --import tsx --test test/unit/linked-step-move.test.ts` (10 tests, about 1 min).
2. Customize: a Visit (company-owned) with a lifecycle Reserved → Out ("Send out"); a Delivery linked to its Visit with Open → Completed ("Complete"); then `{"kind":"addLinkedStep","entity":"<delivery>","action":"Complete","link":"<delivery_visit>","operation":"<visit>.operation:…_action_send_out"}`. The preview says completing a Delivery also moves the Visit from Reserved to Out (Send out).
3. Open a linked Delivery and choose Complete: the page says "This will also move Visit … from Reserved to Out (Send out)…"; confirm. The Delivery is Completed and the Visit is Out; the Visit's page shows "Send out by …, from Delivery … (Complete)".
4. Send the Visit out by hand first: Complete says it was already Out and completes without moving it again. Return the Visit: Complete shows "… is Returned, so it can't be moved to Out…" instead of the button.
5. With PostgreSQL: `node --import tsx --test test/postgres/linked-step-move.test.ts`.

## Filed
- M-T13 (a rule on B's move reading a linked record passes as by hand, amendment 1a) is pinned by the architecture test only; a PostgreSQL scene is owed.
- M-T14 (parent-guarded B under a closed parent) needs a fixture where B has a parent; pinned by the architecture test and control.

## Fix round 1 (critical review FIX; orchestrator ruling: items 1-8, controls C1, C2, C12)
Commit FIXSHA. Review file absent on the branch at fix time; worked from the ruling summary.
| Item | Done | Proof |
|---|---|---|
| 1 catch-all | `refusalForMoveCode` maps only declared by-hand codes, else `null`; the runner rethrows (translated 40P01/40001 keep `providerMetadata.sqlstate` for `withIdempotentTransaction`) | unit: deadlock, 40001, bug propagate; C1 `-retry-propagates` |
| 2 B's occurrence | `#runLinkedMove` sets `creation_action` to B's operation around B's UPDATE, restores A's; the trust service sets the child's action before its outbox row seals it | M-T1: B's occurrence under Send out, batch = B's event; C2 `-own-occurrence` |
| 3 decision connection | `LinkedMoveHooks.onWriteConnection` = `withRecordCompanyPolicyClient` on A's write client | unit source check (items 3, 8) |
| 4 amendment 14 | gateway passes `linkedStepRefusalTrace` to `recordNonAccepted`; A's FAILED invocation metadata `linkedStep` {recordId, stepId, reason, operationId, engineCode} | M-T6 trace query |
| 5 definer trusts args | `record_linked_move_run(r,key,step,a,a_op,b_doc)`: person = principal; B, B's move, read permission from release + A's link; A must have moved in this xact; outcome from B's occurrence; deferred trigger checks A's receipt and B's change document | M-T17 forged call refused; C12 `-join-derived` (no bound parameter dropped) |
| 6 history across releases | run stores `release_id`, `b_entity`, `b_read_permission`; `linked_move_runs_for` reads those, only B's row via current storage | M-T16 retired-move run still shown |
| 7 input digest | B's request digests `{recordId, expectedRevision}` | unit source check |
| 8 live revision | decision input and writer take `reviewed.targetRevision` | unit source check; `-reviewed-revision` retargeted to M-T4c (already Out; no writer there) |
- Also: M-T15 cast `as unknown as` (typecheck). Migration stays 0138 (orchestrator renumbers). Local: unit 11/11, PG 16/16, controls 15 (C1, C2, C12 new; `-reviewed-revision` to M-T4c, `-reviewed-outcome` observes the runner compare, `-audit-b` fails at commit).

