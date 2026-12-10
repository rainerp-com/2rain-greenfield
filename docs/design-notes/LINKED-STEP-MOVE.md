# LINKED-STEP-MOVE — a linked step whose "then do" is a lifecycle move on the linked record

Design only (no product code, no migration). Written 2026-12-10 on `origin/main` `506750fd6` (BOOKING-START-GUARD #228 merged;
migration top **0137** `0137_booking_start_guard.sql`). Packet record: `docs/execution/packets/LINKED-STEP-MOVE-DESIGN.md`.
Amends `docs/design-notes/LINKED-STEP.md` (AMENDED 2, built as LINKED-STEP-S1, record `packets/LINKED-STEP-S1.md`); every
rule, ruling (§13 Q1-Q10, R1-R5) and refusal there stands unless a line below says it changes. Section numbers `L§n` point
there. Gap: `docs/execution/audits/RENTAL-CUSTOMIZE-GAPS.md` item 6 (branch `packet/WALKTHROUGH-REAUDIT-1`).
`I` = `packages/postgres-provider/src/module-runtime-interpreter.ts`, `G` = `packages/runtime/src/semantic-operation-gateway.ts`,
`R` = `packages/postgres-provider/src/linked-step-runner.ts`, `C` = `packages/canonical-model/src/linked-step.ts`,
`T` = `packages/postgres-provider/src/trust/postgres-trust-service.ts`.

## 0. In plain language

Owner request (2026-12-07): when the delivery work order is completed, the **rental order itself** should move to Out (its
lifecycle), not only the booked unit. Today S1 hands the unit over and the order stays Reserved until someone presses
**Send out** (gap item 6). The same block gains a second kind of "then do":

> "When a person moves a **Delivery work order** to **Completed**, the same confirmation also does **Send out** on the
> **Rental order** it links to" — and, if the owner adds both, "**and** marks its Equipment Out (Hand over)".

Before confirming the person reads *"This will also move Rental Order RO-104 from Reserved to Out (Send out)."* One
confirmation, one all-or-nothing change: the work order is Completed, the unit is Out and the order is Out, or nothing
changed and the person is told why. The order's own **Send out** button stays. Generic: any company-owned record type, any
declared move a person confirms, on the record a single stored link names.

Five things the owner should know:
- **The same rules as pressing Send out yourself** (§3): your permission for Send out, its own condition (the order must be
  Reserved), its checks, its company. If Send out would be refused by hand, Complete is refused with that reason.
- **All or nothing** (§4, same as L§5 and ruling Q4). "Delivery completed, order still Reserved" cannot be left behind.
- **Hand over happens first, then Send out** (§5); both are in the one confirmation.
- **Already Out counts as done** only if the review showed it already Out (as R1 for Hand over).
- **Not yet:** a Send out that needs an approval or asks the person for values (dates, notes) cannot be a linked step (§2).

## 1. What exists today (cited on `506750fd6`)

- **The S1 block.** One authored step per move (`C:46-59` `LinkedStepDefinition`; `CompiledLinkedSteps` `.max(1)`, `C:71`;
  `ReviewedLinkedSteps` `.max(1)`, `C:83`; admission sentence "A move does one linked step." `C:227`). The only linkable
  operation is Hand over on a unit/pool `booking.fulfilment/v1` role (`linkableBooking`, `C:140`). Patch member
  `addLinkedStep {entity, action, link, operation, time?, whenLinkEmpty?, remove?}` (`packages/customization/src/patch.ts:369-385`);
  apply refuses a second step (`packages/customization/src/apply/linked-step.ts:66-70`) and mints one step id per move
  (`:30`, `:84`). Storage admission (company, ownership trees, link-writing arguments):
  `packages/compiler/src/linked-step-admission.ts:25-102`.
- **Review, confirm, run.** `prepareMoveReview` (`G:1137-1188`) allows channel `UI` only (`G:623`, `G:1157`), checks
  eligibility of A's move in A's company (`G:1161`), and issues a **reviewed** grant whose input carries `linkedSteps`
  (`G:1173-1187`). The interpreter verifies the token itself and attests each hand-over before A's transaction
  (`prepareLinkedSteps`, `R:357-450`; called at `I:1869-1880`); after the module-role scope closes, in A's transaction,
  `runLinkedSteps` re-derives B from A's stored link, compares it with the review, and calls `platform.booking_apply`
  (`R:468-629`; called at `I:2400-2422`). Every refusal raises `LinkedStepRefusalError` (`R:43-59`) and A rolls back.
- **Every move is already a person's confirmation**, and its condition is its from-state: a Customize move compiles
  `confirmation: 'humanRequired'` and `precondition: statePrecondition(stateField, from)`
  (`packages/customization/src/apply/lifecycle.ts:185-203`).
- **What pressing a move by hand checks, in order.** Gateway: the person's policy decision for the move's permission in the
  record's company, read under the record lock (`authorizeOperation`, `G:1726-1737`; `executeWithRecordCompany`,
  `G:1776-1790`). Interpreter (`prepareMutationOnClient`, `I:4176`): waiting stock slips (`requireNothingWaiting`,
  `I:4198-4216`); `expectedRevision` (`I:4333-4338`); a declared approval consumed in this transaction (`I:4339-4369`); the
  precondition on the prior image (`I:4407`, `MODULE_OPERATION_PRECONDITION_REFUSED` `I:5064-5068`); guards bound to the move,
  on the stored row locked FOR UPDATE (`I:4411-4428`). Then `executeMutationOnClient` (`I:5418`): parent states or parent
  guards (`I:5496-5518`) and `transitionRecordState` (`I:6205-6275`): one UPDATE pinned on id, `expectedRevision`,
  from-state, not archived and the company predicate (`I:6226-6235`), `assertRecordStateMove` (the single state writer's check,
  `I:6244`; `packages/postgres-provider/src/record-state-move.ts:83`), and the `recordTransitioned` occurrence
  (`recordTransitions`, `I:6262`; `packages/postgres-provider/src/record-creation-occurrences.ts:53-81`).
- **The policy epoch can be pinned.** A second decision inside a write is accepted only at the epoch of the first
  (`authorizeResolvedOverride`, `G:1744-1762`, `decision.policyVersion === epoch` at `G:1760`). Policy is evaluated inside the
  write's transaction through `withRecordCompanyPolicyClient` (precedent `I:1436-1441`).
- **The booking engine does not touch the owner row.** `booking_apply` reads the owner's revision and refuses
  `booking.staleOwnerRevision` when it differs from the command's `expectedOwnerRevision`
  (`db/migrations/0126_booking_exact_sets.sql:109-112`); it never UPDATEs `north_star_module.*`. It locks the owner and its
  ownership ancestors FOR UPDATE before anything else (`0126:63-74`, `0056_booking_lock_order.sql:18-37`).
- **One change document per invocation.** `platform.trust_business_change_documents` is unique on
  `(tenant, environment, invocation_id)` (`db/migrations/0006_trust_substrate.sql`, table constraint lines 31-35 of the
  `CREATE TABLE`); invocations are unique per `invocation_id` only (`0006`, `trust_action_invocations` lines 36-56), so one
  request may carry several invocations. The trust writer's pieces: `insertInvocation` (`T:619`),
  `insertBusinessChangeDocument` (`T:712`), `insertDomainEvent` (`T:788`), `insertOutbox` (`T:838`). A receipt for a known key
  is returned before any work (`T:218-253`).
- **The join is booking-shaped.** `platform.linked_step_runs` has `booking_id NOT NULL` with a foreign key to
  `booking_commitments` and `outcome IN ('handedOver','alreadyOut')` (`db/migrations/0132_linked_step_runs.sql:93-112`).

## 2. The member

**Shape: reuse `addLinkedStep`; `operation` may now name a move.** No new patch kind, no new field:

```json
{"kind":"addLinkedStep","entity":"<delivery>","action":"Complete","link":"<delivery_rental_order>",
 "operation":"<rental_order>.operation:_action_send_out"}
```

`operation` names the linked type's move **operation by id** (the `_action_<name>` id the lifecycle member mints,
`lifecycle.ts:198`), exactly as S1 names Hand over by operation id. The apply step looks the id up in the authored catalog
and writes the step with **`operationKind: 'move'`**; a step without `operationKind` is a hand-over, so every S1 step keeps
its bytes. Changes, all add-only:

| Where | Change |
| --- | --- |
| `C` `LinkedStepDefinition`, `CompiledLinkedStep` | optional `operationKind: z.literal('move')`; absent = booking hand-over. |
| `C` `CompiledLinkedSteps` | `.max(2)`: at most **one hand-over step and one move step**, **on the same link** (rule M5). |
| `C` `ReviewedLinkedSteps` | `.max(2)`, union with `ReviewedLinkedMove {stepId, targetRecordId, targetRevision, expect: 'move' \| 'alreadyMoved'}` — ids, a revision and an outcome only; from/to states come from the release, never the token. Two steps stay far under the 4096 cap (`G:900`): about 450 characters. |
| `C` `linkableMove(operation)` | new, beside `linkableBooking`: active, `transitionStateEffect`, `humanRequired`, on the linked type, no `approval`, no `argumentFields`, no `parentStates`, no `linkedSteps` of its own. |
| apply (`apply/linked-step.ts`) | a second `addLinkedStep` on the same action is accepted **only** when the existing step is of the other kind and follows the same link; else today's sentence. The move step's id is the move's step id plus `.move` (`linkedStepId(…)` + `'.move'`, allowed by the id pattern `C:37-43`), so adding or removing the hand-over never renames it. `remove: true` with `operation` takes that one step off; without `operation`, all (today's meaning). |
| Reader rung | one new rung (operation family, renumbered at merge): a runtime that cannot read `operationKind` must refuse the release, not run a move step as a hand-over. `CompiledLinkedStep` is a strict object, so an old reader already fails closed on the key; the rung makes the refusal named. |

**Admission for a move step** (compiler; each a named sentence; S1 rules 1, 3, 4 and the B half of 5 apply unchanged):

- **M1** The named operation is `linkableMove` on the link's target type — "A linked step does a move a person confirms on the
  linked record type."
- **M2** The target move declares no approval — "A move that needs an approval cannot be a linked step yet." (An approval is a
  decision on B's current revision image consumed in B's transaction, `I:4339-4369`; nothing on A's page can supply it.)
- **M3** The target move has no argument fields — "A move that asks for values cannot be a linked step yet." (A's page cannot
  show B's form; L§2 rule 1's argument rule is about A.)
- **M4** The target move carries no linked step (depth 1, L§2 rule 4); mutual steps are refused across kinds (the `pairs` check,
  `C:294`, counts a move step and a hand-over step alike).
- **M5** With two steps: one of each kind, same `relationId` — "A move's two linked steps follow one link." (One B keeps the lock
  analysis of L§5 and §5 below.)
- **M6** Ownership trees: A's tree is disjoint from B's (rule 5's B half). The resource-type half applies only to a hand-over step.

**Preview sentence for the approver** (same renderer as S1, `packages/customization/src/render.ts`):

> "When a person moves a Delivery work order to Completed, that same confirmation also moves the Rental order it links to from
> Reserved to Out (Send out), with the same checks as pressing Send out. If the rental order was already Out when the person
> reviewed, the work order completes and both records say so. If the rental order cannot be sent out — it is not Reserved,
> its own checks refuse, or the person may not send it out — the work order does not move."

With both steps: "…also marks the Equipment on the Rental order Out (Hand over), then moves the Rental order to Out (Send out)…".

## 3. Who confirms, under which grant — never broader than pressing the move by hand

Invariant: **B's move runs only if the person reviewed and confirmed exactly that move, on exactly this B at exactly this
revision, once, and would have been allowed to press it by hand at that moment.** No new grant writer and no new grant table:
the authority is the reviewed grant on A (HMAC-bound: signed `G:841`, verified `G:858-920`) plus every check pressing the move by hand
makes, run by the same code.

1. **Review** (`prepareMoveReview`, unchanged entry). `previewLinkedSteps` (`R:254`) handles a move step: through A's stored
   link it reads B's state field, revision and company (the S1 `readLinkedRecord`, `R:163-203`, extended to return B's state
   column), and gives `move` (B in the move's from-state), `alreadyMoved` (B in its to-state), or a refusal (`wrongState`,
   `linkEmpty`, `unavailable`). **Permission up front:** the gateway calls `previewTaskEligibility(view, [A's move, B's move],
   company)` (`G:1283-1325`: boundary permission and the move's own permission, `G:1318-1323`) instead of A's alone at
   `G:1161`; B's company equals A's by rule 3, so the same company is the right input. Ineligible for B's move → line
   `permission`, no token. Guards bound to B's move are **not** evaluated at review (they read the row FOR UPDATE,
   `I:4411-4413`, and the review is read-only); the line says "Send out's own checks run when you confirm".
2. **Token.** The reviewed input's `linkedSteps` gains the move entry `{stepId, targetRecordId, targetRevision, expect}`. Nothing
   is attested: a move is a module write, not a booking-engine call, so `prepareLinkedSteps` (`R:409-448`) skips it as it skips
   `alreadyOut` (`R:412-415`). The channel allow-list (`R:368`) and the reviewed-steps match (`R:397-408`) apply unchanged.
3. **Permission at confirm (new, gateway-supplied).** The execution request gains `authorizeLinkedMove(operationId, company)`
   beside `authorizeResolvedOverride` (`G:1744-1762`), built the same way: `authorizeCurrentPolicy` for the boundary permission
   **and** B's move permission, input `{legalEntityId: company}`, accepted only when ALLOW **and** `policyVersion` equals A's
   decision epoch (`G:1760` pattern). The interpreter calls it inside A's transaction through `withRecordCompanyPolicyClient`
   (`I:1436-1441` pattern) with the company it read from B's row. DENY → `linkedStep.permission`; epoch moved →
   `linkedStep.tryAgain`. It is offered only to the serving interpreter (as the S1 authority, `serving-gateways.ts` wiring).
4. **B's own rules at run time, by the same code.** The step builds a derived execution request for B — B's move definition from
   the **pinned release**, input `{recordId: B (re-derived from A's link), expectedRevision: reviewed targetRevision}`, no
   arguments, A's channel, context, view and policy version — and runs it through `prepareMutationOnClient` (`I:4176`) and
   `executeMutationOnClient` (`I:5418`) under `withModuleRuntimeRole`, `editCompany` = the company A's UPDATE returned. So B gets:
   waiting slips (`I:4198`), revision (`I:4333`), approval branch (`I:4339`; unreachable by M2, backstopped by
   `assertRecordStateMove`, `I:6244`), precondition = from-state (`I:4407`), guards (`I:4414-4428`), parent guards
   (`I:5496-5518`), the pinned UPDATE with the company predicate (`I:6226-6235`) and B's `recordTransitioned` occurrence
   (`I:6262`). Nothing is re-implemented in the step.
5. **Why it cannot be forged or widened.** B and the operation come from the release and A's stored link (found by the link,
   checked against the token, never a source — L§2, `R:494-496`); the revision and outcome come from the verified token, never
   the body (R3); the policy decision is the one a manual press makes, at the same epoch; the precondition, guards, company and
   state writer are the manual press's own functions. A workflow, import, assistant or system channel cannot review or confirm
   (`G:623`, `R:40`, `R:368`). An ordinary grant for A is refused at the chokepoint (`G:811`), unchanged.

## 4. Ordering and atomicity with A — S1's mode, and why

**Same transaction as S1** (L§3.4, `I:2400-2422`): A's guard → A's UPDATE → A's occurrence → module-role scope closes → steps →
receipt. **All or nothing** (L§5, ruling Q4): any refusal of B's move **raises**; A's UPDATE, A's occurrence, a hand-over in the
same request (its booking history, receipt and consumed grant), B's UPDATE and occurrence, B's change document and every join row
roll back together. Why S1's mode and not "complete A anyway": (a) the owner ruled Q4 for this block and a move step is the same
block; (b) the gap this closes *is* the half state (delivery done, order not Out); a run-later or skip mode would reintroduce it
silently; (c) the person is at the page and is told the one reason, exactly as pressing Send out by hand would tell them. The
attested booking grant of a rolled-back hand-over stays unconsumed, as in S1 (L§3.5).

**Refusals of B's move, mapped** (raised as `MODULE_LINKED_STEP_REFUSED`, `R:43-59`, `details.reason`):

| B's refusal (by-hand code) | Step reason | Sentence (A does not move) |
| --- | --- | --- |
| `MODULE_REVISION_CONFLICT`; the pinned UPDATE matched no row (`MODULE_MUTATION_PRECONDITION_FAILED`); B's revision, state or id ≠ review | `stale` | "The rental order changed; check and confirm again." |
| B not in the move's from-state at confirm, review showed `move` (`MODULE_OPERATION_PRECONDITION_REFUSED`) | `stale` | same |
| B in neither from- nor to-state at review | `wrongState` (no token) | "RO-104 is Returned; it can't be moved to Out." |
| A guard bound to B's move refuses | `rule` | the rule's own message, prefixed "RO-104 can't be sent out: " |
| A stock slip waits on B (`requireNothingWaiting`) | `rule` | its own message, same prefix |
| `authorizeLinkedMove` DENY (review or confirm) | `permission` | "You can't send out Rental orders." |
| Policy epoch moved between A's decision and B's | `tryAgain` | "Something changed while you confirmed; try again." |
| B archived, unknown, other company | `unavailable` | "The linked rental order can't be found." |
| Link empty | `linkEmpty` | "This work order isn't linked to a rental order." |
| `MOVE_APPROVAL_REQUIRED` (backstop only; M2) | `refused` | "Send out on RO-104 needs an approval; send it out on the rental order." |

The review shows the same sentence **instead of the button** whenever state, link or permission already gives it (L§4).

## 5. Hand over and Send out in one completion — order of effects

Fixed order, **not** authored: **A's move → Hand over on B's booking → B's move.** Reasons, each sufficient:

1. **Revision.** The hand-over command carries `expectedOwnerRevision` = the reviewed B revision and the engine refuses on any
   difference (`0126:109-112`). B's move bumps B's revision (`I:6229`). Move first → every combined confirm refuses
   `booking.staleOwnerRevision`. Hand-over first leaves B's row untouched (the engine never UPDATEs the owner row), so B's move
   then runs at the reviewed revision.
2. **Locks.** The engine locks B and its ancestors FOR UPDATE first (`0126:63-74`, `0056:18-37`); B's move then re-takes B's row
   lock the transaction already holds and its parents FOR SHARE under held FOR UPDATE locks — no upgrade, no new edge. The
   reverse order would take parents FOR SHARE and then FOR UPDATE (the upgrade L§2 rule 5 exists to avoid).
3. **Meaning.** By hand the yard hands the unit over and then sends the order out; a guard on Send out that one day reads
   possession sees the unit out.

Both reviewed entries carry the same `targetRevision`; each branch is compared independently (R1 for the booking, §3.4 for the
move). Mixed outcomes are fine: `alreadyOut` + `move`, `handOver` + `alreadyMoved`, both "already". A refusal of either rolls back
both. A's change document lists both steps in that order (`withLinkedStepChanges`, `I:5151`).

**Lock order overall** (L§5 *Ordering*, extended): A's UPDATE (A, A's parents FOR SHARE) → engine (B's tree and the resource's
tree FOR UPDATE, diaries) → B's UPDATE (held) → B's parents FOR SHARE (held or disjoint from A by M6). No path locks B's tree and
then A: a manual Send out or Hand over on B never touches A, and M4 forbids B's move stepping back. A detected deadlock aborts
whole and `withIdempotentTransaction` retries once (`packages/postgres-provider/src/request-context.ts:76-89`).

## 6. Already moved, replay, idempotency

- **Already moved** (as R1): counts as done only when the review showed B already in the to-state and, at confirm, B has the
  same id, the same revision and is still there. Nothing is written to B except the join row; B's change document is not
  written (B did not change). Who and when come from B's latest change document whose `changes` move the state field into the
  to-state (`trust_business_change_documents`, readable by the runtime role, `0006:668`). **When none exists** (B imported or
  created in that state) the line reads "RO-104 was already Out." and the join records no who/when — unlike S1's `notRecorded`
  refusal (L fix round 1), because a state has no possession fact to misreport and refusing would leave the delivery
  uncompletable with no way forward (owner question MQ3).
- **Replay.** A retry with the same key returns A's receipt before any work (`T:218-253`); B's move is never reached twice.
  After a commit the token is dead twice over: A's and B's revisions moved. After a refusal (all rolled back) the same token may
  succeed later with the same or a fresh key, exactly as L§3.8, provided nothing reviewed changed — §3.4 compares B's id,
  revision and outcome again.
- **Keys.** B's child invocation id and change document id are fresh per attempt; its correlation to A is the parent request
  key plus `stepId` in the join's primary key `(tenant, environment, parent_request_key, step_id)` — an audit guarantee, not the
  authority (as L§3.8).

## 7. Audit on both records

- **On B — as a manual press would leave it.** B's move is a business change, so it gets its own **child accepted invocation**
  (`action_id` = B's move, same `request_id` and `correlation_id` as A, actor columns = A's actor: initiating and approving human
  = the person) and its own **change document** (B, new revision, the state change) and domain event, written in A's transaction
  by a new `T` method `appendLinkedAcceptedChange(client, …)` built from `insertInvocation` (`T:619`),
  `insertBusinessChangeDocument` (`T:712`), `insertDomainEvent` (`T:788`) and `insertOutbox` (`T:838`). No second receipt (the
  request key is A's). One change document per invocation (`0006` unique) is why it is a child invocation and not a second
  document on A's. B's history therefore reads "Sent out by Sam" plus, from the join, "from Delivery DW-33 (Complete)". B's
  `recordTransitioned` occurrence fires after commit like any manual move, so a workflow subscribed to "Rental order moved to
  Out" runs as today; it cannot start a step (channel allow-list).
- **On A.** A's change document gains the move step (`{stepId, targetRecordId, outcome: 'moved'|'alreadyMoved', bChangeDocumentId}`)
  beside the hand-over step (`withLinkedStepChanges`, `I:5151`). A's history: "Completed by Sam; also marked Excavator #12 Out
  and moved RO-104 to Out".
- **Join.** A sibling table **`platform.linked_move_runs`** `(tenant, environment, parent_request_key, step_id, a_record,
  a_operation, b_record, b_operation, outcome 'moved'|'alreadyMoved', b_change_document_id NULL iff alreadyMoved, moved_by NULL,
  moved_at NULL, human_id, created_at)`, PK `(tenant, environment, parent_request_key, step_id)`, insert-only through a definer
  `platform.record_linked_move_run`, read through `platform.linked_move_runs_for` under B's own read (as
  `linked_step_runs_for`, `0132:152`), RLS like `linked_step_runs`. Sibling, not a widened `linked_step_runs`: its
  `booking_id NOT NULL` foreign key and outcome check (`0132:93-112`) are booking invariants this packet should not loosen. B's
  page block (`linkedStepRunsSection`, `apps/web/src/surface-runtime.ts:6215`) reads both.
- A refused attempt writes a non-accepted attempt on A (L§7) and nothing on B.

## 8. What changes (for the BUILD)

| Where | Change |
| --- | --- |
| `C`, `packages/canonical-model/src/schemas.ts` | §2 table; reader rung. |
| `packages/compiler/src/linked-step-admission.ts` | M1-M6 with sentences; M6 = rule 5's B half for a move step. |
| `packages/customization` | apply (§2), preview sentence (`render.ts`), upgrade diagnostics; drafter exception stays dated (`ai-draft-kinds.ts`). |
| `G` | `prepareMoveReview` eligibility over both moves (`G:1161`); `authorizeLinkedMove` on the execution request (§3.3). |
| `R` | move branch in `previewLinkedSteps`, `prepareLinkedSteps` (no attest), `runLinkedSteps` (fixed order, §5; derived B request through `prepareMutationOnClient` + `executeMutationOnClient`, §3.4; refusal map, §4). |
| `I` | export the two generic writer functions to `R` (no behaviour change); pass `authorizeLinkedMove` through. |
| `T` | `appendLinkedAcceptedChange` (§7). If a check requires a receipt per accepted invocation, the BUILD writes none and says why in one line, or stops on it (STOP c). |
| DB (migration: next free number at integration) | `platform.linked_move_runs`, `record_linked_move_run`, `linked_move_runs_for`, RLS, grants to the runtime role. **No change** to `booking_apply`, the grant table, the attest or `linked_step_runs`. |
| `apps/web` | review line, B's block lines (`apps/web/src/linked-step-review.ts`). Doors: none new — a move with any step is already `requiresIssueReview` (`G:537`) and every door already routes it (L§10 *Doors*). |
| Witness | `#linkedStepWitness` (`packages/postgres-provider/src/release-verification-service.ts:2626`) covers a move step: an ordinary grant throws; a review on a fresh A with an empty link returns no token; it never moves a B. |

Critical (RLS/grant SQL, `db/migrations/**`, `release-verification-service.ts`). Pre-tenant (ADR-0066). PostgreSQL shard: the
next free one at charter (S1 holds `postgres-68`).

## 9. Slices

- **MOVE-S1 (smallest useful; closes gap item 6).** A move step alone, or beside a hand-over step on the same link; no
  approval, no arguments on B's move; Stop on empty link; already moved honoured only when reviewed; JSON patch.
- **MOVE-S2.** Customize screen form and drafter entry for `addLinkedStep` with both kinds (with LINKED-STEP slice 2; gap item 4).
- **Later (owner-chosen).** Steps on two different links; target moves with arguments (the page shows B's fields); target moves
  that need an approval (consume a decision on B's image in the same transaction); shared record types; run-later mode (Q4).

## 10. Test plan and expected-red controls

Unit: admission M1-M6 (each sentence); apply (second step only of the other kind and same link; `remove` with `operation`); S1
step bytes unchanged; token under 4096 with two steps; fixed order regardless of authored order; refusal map.

PostgreSQL: M-T1 move alone, audit on both (B's child invocation and change document, A's change document, join row); M-T2
hand-over + move, one confirm, unit and order Out; M-T3 already moved, reviewed so → A completes, B unchanged, join row; M-T4 B
moved by hand after a review showing `move` → `stale`, nothing changed; M-T5 B in another state → no token; M-T6 a guard on B's
move refuses → its message, A unchanged, hand-over rolled back; M-T7 person without Send out permission → refused at review and,
with the permission revoked after review, at confirm; M-T8 booking hand-over refused with the move declared → nothing moves; M-T9
replay same key → one move; M-T10 concurrent manual Send out and Complete → no half state, no hang; M-T11 workflow and agent
channels refused; M-T12 witness.

**Expected-red controls** (`test/evidence/LINKED-MOVE-S1.expected-red.json`; silent-harm claims only):
1. `linked-move-atomic` — the step returns on B's refusal instead of raising; A completes and the unit is out while the order is
   not Out.
2. `linked-move-permission` — `authorizeLinkedMove` skipped at confirm; a person without Send out permission moves B.
3. `linked-move-epoch` — the epoch compare dropped; a decision at another policy epoch moves B.
4. `linked-move-own-rules` — B's run skips `prepareMutationOnClient`; a guard that refuses Send out by hand is passed.
5. `linked-move-reviewed` — the id/revision/outcome compare removed; `alreadyMoved` is accepted when the review showed `move`, or
   B changed after review moves.
6. `linked-move-found-by-link` — B taken from the token instead of A's link; a review naming another B moves that B.
7. `linked-move-audit-b` — the child invocation and change document not written; B moves with no change document.
8. `linked-move-approval-refused` — M2 removed; an approval-declaring target move is admitted (compile control).

Not controls (they announce themselves): the fixed order (move first → `booking.staleOwnerRevision`, a refusal), company (the
UPDATE's company predicate refuses, `I:6233`, as S1 control 3 found).

## 11. One-way doors and owner questions (STOP d)

Doors: (D1) **all or nothing** for move steps — this extends Q4; a later run-later mode is add-only, but "completed, not Out"
rows written by such a mode could not be unwritten. (D2) **B's audit shape**: a child accepted invocation sharing A's request and
correlation is a new form of trust evidence (two invocations, one request); it survives as history once a tenant exists.
(D3) `operationKind` on the compiled language (add-only, behind a rung). None is a ruling on money, time or identity.

Owner questions, with the orchestrator's recommendation:
- **MQ1** Refused Send out stops Complete (all or nothing)? *Recommend yes* (Q4).
- **MQ2** Already Out (shown at review) counts as done? *Recommend yes*, narrowed as R1.
- **MQ3** Already Out with no recorded who/when: complete A and say "was already Out", rather than refuse? *Recommend yes* (§6).
- **MQ4** Hand over always before Send out, not owner-ordered? *Recommend yes* (§5: the other order cannot succeed).
- **MQ5** Approval-needing and value-asking target moves later only? *Recommend yes* (M2, M3).
