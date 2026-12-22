# LINKED-STEP-MOVE — a linked step whose "then do" is a lifecycle move on the linked record

> **Historical; see [LINKED-MOVE-REDO-1](../execution/packets/LINKED-MOVE-REDO-1.md).** That record says what was built and what was not taken (no `linked_move_runs` table or migration).**
>
> Carried by NOTES-CARRY-1 from `packet/LINKED-STEP-MOVE-DESIGN` `83ab3b6e0`. The text below is as written then: its status,
> line numbers and plans are not current. Records and reviews it names may exist only on that branch.

Status: AMENDED (design read `docs/execution/reviews/LINKED-STEP-MOVE-design-read.md`: BUILD WITH AMENDMENTS 1-17, all folded; map in §12)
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
- **Not yet:** a Send out that needs an approval or asks the person for values (dates, notes) cannot be a linked step (§2);
  nor can a move a customer decides on a link, nor a move on a record type customers sign or decide on (amendments 2c, 10).
- **First slice moves the order only** (MOVE-S1a, amendment 17); unit **and** order Out in one confirmation is MOVE-S1b, so
  S1a alone does not yet close gap item 6.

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
| `C` `CompiledLinkedSteps` | **MOVE-S1a: stays `.max(1)`** (a move step alone). MOVE-S1b: `.max(2)`, at most **one hand-over step and one move step**, **on the same link** (rule M5). |
| `C` `ReviewedLinkedSteps` | `.max(2)`, union with `ReviewedLinkedMove {stepId, targetRecordId, targetRevision, expect: 'move' \| 'alreadyMoved'}` — ids, a revision and an outcome only; from/to states come from the release, never the token. Two steps stay far under the 4096 cap (`G:900`): about 450 characters. |
| `C` `linkableMove(operation)` | new, beside `linkableBooking`: active, `transitionStateEffect`, `humanRequired`, on the linked type, no `approval`, no `argumentFields`, no `parentStates`, no `linkedSteps` of its own; **and (amendment 2)** no `progress` (M7), none of the operation keys `booking`, `changeApproval`, `stagedChangeWriter`, `custody`, `stockBinding`, `documentPosting` (M8), not a customer link's Decide move (M9). |
| `C` `LINKED_STEP_REFUSALS` | gains `wrongState` and `rule` (amendment 11); `LinkedStepRefusalError.details` may carry `message` (a guard's own sentence) and keeps the by-hand code in `engineCode`. |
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
- **M7** (amendment 2a) The target move carries no `progress` — "A move that records progress cannot be a linked step yet." The
  by-hand path applies progress after the receipt (`I:1865`, `I:2455-2500`); the step does not, so the move is refused, not run
  without it.
- **M8** (amendment 2b) Against the 0127 `contact_decision_edge` list: `booking`, `changeApproval`, `stagedChangeWriter`,
  `custody`, `stockBinding`, `documentPosting` are refused — "A move that also books, posts, stages or moves stock cannot be a
  linked step." (each writes outside the state move through an executor the step does not run). **Allowed, because they run:**
  guards and formula rules bound to the move (run by `prepareMutationOnClient` with B's read set, amendment 1a), workflow
  triggers on B's to-state (fire after commit as for a manual press), a capability naming the transition (another writer of B's
  edge; harmless to B as a target).
- **M9** (amendment 2c) The target move is not a customer link's `approveOperationId`/`declineOperationId` — "A move a customer
  decides on a link cannot be a linked step." (staff completing A would decide in the customer's place). Until the owner rules.
- **M10** (amendment 6) Both ways, for **every** linked step (hand-over and move): a move carrying a linked step cannot be a
  customer Decide move (compiler, `customerDecisionRefusal`, and the definer `platform.contact_decision_edge` re-declared to
  refuse a transition or operation carrying `linkedSteps`), and cannot share its edge with a capability declaring
  `effect.transitions` on it — "A move that does a linked step is pressed by a person only." Either other writer would move A
  with no review and no step (the half state).
- **M11** (amendment 10, MQ6 default) The target record type is not the subject of a customer link (sign or decide) — "A
  linked step cannot move a record type customers sign or decide on, yet." (Sending B out bumps its revision and ends an open
  signature or decision link silently; by hand the same bump happens on B's page. Default refuse until the owner rules MQ6.)

**Preview sentence for the approver** (same renderer as S1, `packages/customization/src/render.ts`):

> "When a person moves a Delivery work order to Completed, that same confirmation also moves the Rental order it links to from
> Reserved to Out (Send out), with the same checks as pressing Send out. If the rental order was already Out when the person
> reviewed, the work order completes and both records say so. If the rental order cannot be sent out — it is not Reserved,
> its own checks refuse, or the person may not send it out — the work order does not move."

With both steps (MOVE-S1b): "…also marks the Equipment on the Rental order Out (Hand over), then moves the Rental order to Out
(Send out)…". Amendment 8b: when a guard on A's own move reads B's state, the preview adds "Rules on this move see the rental
order before it is sent out." (A's guard runs before B moves; a rule requiring "order is Out" never passes, and says so.)

## 3. Who confirms, under which grant — never broader than pressing the move by hand

Invariant: **B's move runs only if the person reviewed and confirmed exactly that move, on exactly this B at exactly this
revision, once, and would have been allowed to press it by hand at that moment.** No new grant writer and no new grant table:
the authority is the reviewed grant on A (HMAC-bound: signed `G:841`, verified `G:858-920`) plus every check pressing the move by hand
makes, run by the same code.

1. **Review** (`prepareMoveReview`, unchanged entry). `previewLinkedSteps` (`R:254`) handles a move step: through A's stored
   link it reads B's state field, revision and company (the S1 `readLinkedRecord`, `R:163-203`, extended to return B's state
   column), and gives `move` (B in the move's from-state), `alreadyMoved` (B in its to-state), or a refusal (`wrongState`,
   `linkEmpty`, `unavailable`). **Permission up front:** the gateway calls `previewTaskEligibility(view, [A's move, B's move],
   company)` (`G:1283-1325`: boundary permission and the move's own permission, `G:1318-1323`) **as a second call, beside**
   A's at `G:1161` (amendment 3: one combined call throws `SemanticOperationPolicyDeniedError` for the whole review); B's
   company equals A's by rule 3. Ineligible for B's move → line `permission`, no token; A's own refusal is unchanged.
   **Read of B (amendment 5):** B's number, state and outcome are shown only when the viewer may read B through B's move's
   read-back query in B's company (boundary, read-back permission, company read scope — the by-hand read-back authorization,
   `G:1777-1805` pattern); otherwise the line is `unavailable` ("a rental order you cannot see") and no token. Guards bound to B's move are **not** evaluated at review (they read the row FOR UPDATE,
   `I:4411-4413`, and the review is read-only); the line says "Send out's own checks run when you confirm".
2. **Token.** The reviewed input's `linkedSteps` gains the move entry `{stepId, targetRecordId, targetRevision, expect}`. Nothing
   is attested: a move is a module write, not a booking-engine call, so `prepareLinkedSteps` (`R:409-448`) skips it as it skips
   `alreadyOut` (`R:412-415`). The channel allow-list (`R:368`) and the reviewed-steps match (`R:397-408`) apply unchanged.
3. **Permission at confirm (new, gateway-supplied).** The execution request gains `authorizeLinkedMove(operationId, company)`
   beside `authorizeResolvedOverride` (`G:1744-1762`), built the same way: `authorizeCurrentPolicy` for the boundary permission
   **and** B's move permission, accepted only when ALLOW **and** `policyVersion` equals A's decision epoch (`G:1760` pattern).
   Decision inputs exactly as the by-hand press makes them (amendment 3): boundary — kind `semanticOperationPolicyInput` with
   B's input `{recordId, expectedRevision}` (`G:1486-1497`); permission — kind `registeredSemanticOperationPolicyInput` with
   `{legalEntityId}` (`G:1726-1736`). The step also takes `platform.lock_current_policy_epoch` and compares it with A's epoch
   (amendment 8a; a move-only step has no engine taking the lock) → `tryAgain`. The interpreter calls it inside A's transaction through `withRecordCompanyPolicyClient`
   (`I:1436-1441` pattern) with the company it read from B's row. DENY → `linkedStep.permission`; epoch moved →
   `linkedStep.tryAgain`. It is offered only to the serving interpreter (as the S1 authority, `serving-gateways.ts` wiring).
4. **B's own rules at run time — the whole by-hand press, listed (amendment 1).** Two functions are not the press; the
   by-hand body is `#executeOperation` (`I:1780-2681`). The derived execution request for B is **exactly**: B's move definition
   from the **pinned release**; input `{recordId: B (re-derived from A's link), expectedRevision: reviewed targetRevision}`, no
   arguments; A's channel, context, view and policy version; **`parentGuards` = the catalog's (`parentGuardsFromCatalog`, the
   same list the by-hand press gets at `G:1783`) (1b)**; **`readBackDefinition` = B's move's read-back query, admitted by the
   gateway as by hand (1c)**; `editCompany` = B's company, checked equal to the company A's UPDATE returned (amendment 4). The
   gateway admits B's move as the by-hand press does before A's confirm: lifecycle active (`G:1535`), precondition admission
   (`G:1557-1583`), read-back admission (`G:1584-1629`); a failure refuses A (`refused`). The interpreter runs it in **one
   private method, `#runLinkedMove`**, composed of the by-hand functions in the by-hand order: `parseMutationInput` →
   `assertOperationSystemInputStorageContract` (storage contract, `I:1926-1941`) → **guard read set** `#authorizeValidationReads`
   for B's definition and **B's locked company** at A's epoch (1a; `I:2598-2610` and the line-fill precedent `I:1585-1599`, never
   `new Set()`) → in `withModuleRuntimeRole`, wrapped in `translateModuleProviderError` (1c): `lockTotalledParents` →
   `prepareMutationOnClient` (`I:4176`, with `#quantityGrant`, the read set, `#boundWriteInvariants`, the aggregate authorizer)
   → `executeMutationOnClient` (`I:5418`) → `validateSelectionSources` (`I:2144-2150`). Parts of the by-hand body that are
   no-ops for an argument-free move (M3) and are therefore not called: document numbers, dateTime resolution, addresses,
   derived decimals, resolved values, selection header, template/Raise lines (all act on a non-empty patch or a create); the
   method asserts the patch is empty. Progress is excluded by M7. An architecture test asserts `#runLinkedMove` calls each listed
   function. So B gets:
   waiting slips (`I:4198`), revision (`I:4333`), approval branch (`I:4339`; unreachable by M2, backstopped by
   `assertRecordStateMove`, `I:6244`), precondition = from-state (`I:4407`), guards (`I:4414-4428`), parent guards
   (`I:5496-5518`), the pinned UPDATE with the company predicate (`I:6226-6235`) and B's `recordTransitioned` occurrence
   (`I:6262`). Nothing is re-implemented in the step. **Company (amendment 4):** `approvalCompanyPredicate` emits nothing when the
   company is undefined (`move-approval.ts:56`, pinned), so the step compares `B.company === company A's UPDATE returned`
   explicitly before the writer and raises `unavailable`, as R does for the booking.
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
| B in neither from- nor to-state at review | `wrongState` (no token) | "RO-104 is Returned, so it can't be sent out. Move it back to Reserved first, or ask whoever manages Customize to change this step." (amendment 13: a way forward) |
| A guard bound to B's move refuses | `rule` | the rule's own message (carried in `details.message`, amendment 11), prefixed "RO-104 can't be sent out: " |
| A stock slip waits on B (`requireNothingWaiting`) | `rule` | its own message, same prefix |
| `authorizeLinkedMove` DENY (review or confirm) | `permission` | "You can't send out Rental orders." |
| Policy epoch moved between A's decision and B's | `tryAgain` | "Something changed while you confirmed; try again." |
| B archived, unknown, other company | `unavailable` | "The linked rental order can't be found." |
| Link empty | `linkEmpty` | "This work order isn't linked to a rental order." |
| `MOVE_APPROVAL_REQUIRED` (backstop only; M2) | `refused` | "Send out on RO-104 needs an approval; send it out on the rental order." |
| **Anything else** (amendment 12): `MODULE_OPERATION_PRECONDITION_UNSUPPORTED`, `MODULE_RECORD_NOT_FOUND`, `CAPABILITY_MOVE_UNDECLARED`, parent-guard and write-invariant refusals, translated provider errors | `refused`, by-hand code in `details.engineCode` | "RO-104 can't be sent out right now; send it out on the rental order to see why." Never returns. |

**Evidence of a refusal (amendment 14).** The non-accepted attempt on A records `stepId`, the step reason and B's operation in
its failure details, so a refused Send out is findable from A.

The review shows the same sentence **instead of the button** whenever state, link or permission already gives it (L§4).

## 5. Hand over and Send out in one completion — order of effects

*(MOVE-S1b. Amendment 8 found the order sound on the files read; M-T2 pins it.)*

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
  same id, the same revision and is still there. **B is held (amendment 7):** the step takes B's row `FOR SHARE` in A's
  transaction (A locked first by its UPDATE, then B — the lock order stays A then B) and re-checks state and revision under
  that lock; a difference is `stale`. A by-hand move of B then waits for A's commit, so "was already Out" cannot describe an
  order that is Returned. (The amendment asks the definer to lock; the definer cannot name a module table safely, so the
  runner locks under the module role in the same transaction — the same hold until commit.) Nothing is written to B except the join row; B's change document is not
  written (B did not change). **Who and when (amendment 16):** change documents are written by several writers with different
  field ids and actors (`contact_decide` writes a sanitized field id and the customer contact's account, 0127), so reading them
  back by field id could name a customer contact as staff or find nothing. **MOVE-S1a records no who/when for an already-moved
  B**: the line reads "RO-104 was already Out." and the join's `moved_by`/`moved_at` stay NULL (MQ3: complete A, do not refuse).
  A later slice may take "when" from B's transition occurrence and "who" only when it is a staff account.
- **Replay.** A retry with the same key returns A's receipt before any work (`T:218-253`); B's move is never reached twice.
  After a commit the token is dead twice over: A's and B's revisions moved. After a refusal (all rolled back) the same token may
  succeed later with the same or a fresh key, exactly as L§3.8, provided nothing reviewed changed — §3.4 compares B's id,
  revision and outcome again.
- **Keys.** B's child invocation id, change document id, event id and outbox id (so its outbox deduplication key, unique in
  0006) are minted inside A's `mutate` closure per attempt and differ from A's (amendment 9); its correlation to A is the parent request
  key plus `stepId` in the join's primary key `(tenant, environment, parent_request_key, step_id)` — an audit guarantee, not the
  authority (as L§3.8).

## 7. Audit on both records

- **On B — as a manual press would leave it.** B's move is a business change, so it gets its own **child accepted invocation**
  (`action_id` = B's move, same `request_id` and `correlation_id` as A, actor columns = A's actor: initiating and approving human
  = the person) and its own **change document** (B, new revision, the state change) and domain event, written in A's transaction
  **with no new public `T` method (amendment 16: "Successful evidence has no public standalone writer")**: the `mutate`
  callback of `executeIdempotentAcceptedMutation` returns, beside A's command, `linkedCommands` — B's accepted command(s) —
  which the private `persistAcceptedEvidence` path writes after A's evidence through the same `insertInvocation` (`T:619`),
  `insertBusinessChangeDocument` (`T:712`), `insertDomainEvent` (`T:788`) and `insertOutbox` (`T:838`), each validated as A's,
  bound to A's request: same release and content hash as the binding, same correlation id as A, an action id other than A's. No second receipt (the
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
| `I` | **not** "export two functions" (amendment 1: both are module-private and depend on `#quantityGrant`, `#boundWriteInvariants`, `#authorizeValidationReads`): a private `#runLinkedMove` composing the listed by-hand functions (§3.4), handed to `R` as a callback; pass `authorizeLinkedMove` through; architecture test that it calls each listed function. |
| `T` | `linkedCommands` on the `mutate` result, written by the private evidence path (§7, amendment 16); no public writer. If a check requires a receipt per accepted invocation, the BUILD writes none and says why in one line, or stops on it (STOP c). |
| DB (migration: next free number at integration) | `platform.linked_move_runs`, `record_linked_move_run`, `linked_move_runs_for`, RLS, grants to the runtime role; `platform.contact_decision_edge` re-declared with the M10 refusal. **No change** to `booking_apply`, the grant table, the attest or `linked_step_runs`. |
| `apps/web` | review line, B's block lines (`apps/web/src/linked-step-review.ts`), messages for `wrongState`/`rule` (amendment 11). **Doors — corrected (amendment 6):** the earlier "none new" was wrong. Every staff door routes a stepped move to review (`requiresIssueReview`, `G:537`), but the customer Decide door (`platform.contact_decide`, 0127) and a capability declaring the move's edge never meet it; M10 closes both at compile, and the re-declared `contact_decision_edge` refuses at the definer. |
| Compiler (`documents.ts` `customerDecisionRefusal`) | M10: a transition or operation carrying `linkedSteps` is not a Decide move. |
| Witness | `#linkedStepWitness` (`packages/postgres-provider/src/release-verification-service.ts:2626`) covers a move step: an ordinary grant throws; a review on a fresh A with an empty link returns no token; it never moves a B. |

Critical (RLS/grant SQL, `db/migrations/**`, `release-verification-service.ts`). Pre-tenant (ADR-0066). PostgreSQL shard: the
next free one at charter (S1 holds `postgres-68`).

## 9. Slices

- **MOVE-S1a (amendment 17; the authority risk).** A move step alone (`CompiledLinkedSteps` stays `.max(1)`); amendments 1-16;
  no approval, no arguments on B's move; Stop on empty link; already moved honoured only when reviewed; JSON patch. Does **not**
  alone close gap item 6 (the owner needs unit and order Out together).
- **MOVE-S1b.** One hand-over step and one move step on the same link (`.max(2)`, M5, fixed order §5, M-T2, M-T8). Small once
  S1a is in; closes gap item 6.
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

PostgreSQL additions (amendments): M-T10 also races a by-hand Out → Returned against an `alreadyMoved` confirm (7); M-T13 a
guard on B's move reading a linked record passes as by hand (1a); M-T14 a parent-guarded B under a closed parent is refused (1b);
M-T15 the Decide-door combination is refused at compile and at the definer (6).

**Expected-red controls — revised by amendment 15** (`test/evidence/LINKED-STEP-MOVE-S1.expected-red.json`; silent-harm
claims only; the list below supersedes the original eight):
- `linked-move-atomic` — the step returns on a **logical** refusal of B (a guard), not a database error (an aborted
  transaction cannot commit a half state); A completes while the order is not Out.
- `linked-move-permission` — `authorizeLinkedMove` skipped at confirm; with Send out revoked after review, B moves.
- `linked-move-epoch-lock` — replaces `-epoch` (not buildable as silent harm): the step's `lock_current_policy_epoch` compare is
  dropped; a policy change between review-time epoch and confirm moves B under a stale decision.
- `linked-move-read-set` — B's guard read set passed empty (1a): by-hand passes, step refuses — announces itself, so this is a
  **test**, not a control; `linked-move-own-rules` — B's guards skipped: a guard that refuses Send out by hand is passed (needs a
  guard in the fixture).
- `linked-move-parent-guards` — `parentGuards` empty for B (1b): B moves under a closed parent.
- `linked-move-reviewed-revision` and `linked-move-reviewed-outcome` — split (5): revision compare dropped (B changed after
  review moves); outcome compare dropped (`alreadyMoved` accepted when the review showed `move`).
- `linked-move-company` — the explicit company compare dropped (amendment 4).
- `linked-move-already-lock` — the `FOR SHARE` re-check dropped (amendment 7): a by-hand Out → Returned between check and commit
  leaves "already Out" on a Returned order.
- `linked-move-audit-b` — B's child invocation and change document not written.
- `linked-move-progress` — M7 removed: a progress-bound move is admitted (compile control).
- `linked-move-approval-refused` — M2 removed (compile control).
- `linked-move-decide-door` — M10 removed: a stepped move admitted as a Decide move (compile control).
- `linked-move-found-by-link` — **not built** (as S1): it needs a token only the in-process HMAC key can mint; no test signer is
  added. Decided now (amendment 15), not listed as planned.

*Original list (kept for history):*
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

Not controls (they announce themselves): the fixed order (move first → `booking.staleOwnerRevision`, a refusal). *Company was
listed here; amendment 4 showed it is not established (no predicate when the company is undefined) — it is a control above.*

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
- **MQ6** (amendment 10) B has an open customer signature or decision link, or a pending approval, when the step would bump its
  revision: refuse, or warn and go on? *Default built: refuse at compile for record types customers sign or decide on (M11)*;
  a pending staff approval on another of B's moves dies with the bump exactly as by hand and announces itself to the approver.
  Owner may relax M11 to a review-time warning line in a later slice.
- **MQ7** (amendment 13) B already past the to-state (Returned): dead end, or an owner-listed set of later states counts as done?
  *Default built: dead end with a way-forward sentence (§4)*; the owner list is a later slice.
- Read's answers: MQ1, MQ2, MQ4, MQ5 agreed; MQ3 agreed with amendment 16 (no who/when in S1a).

## 12. Amendments folded (design read 2026-12-10, orchestrator ruling: all 17, 1/2/6 before code)

| # | Where folded |
| --- | --- |
| 1 | §3.4 (whole by-hand press listed; `#runLinkedMove`; read set, parent guards, read-back, translation, storage contract, gateway admission; architecture test); §8 `I`. |
| 2 | §2 `linkableMove`, M7, M8, M9; compile controls §10. |
| 3 | §3.1 (two eligibility calls), §3.3 (decision inputs). |
| 4 | §3.4 explicit company compare; §10 control; "company announces itself" withdrawn. |
| 5 | §3.1 read of B under the viewer's read-back authorization. |
| 6 | §2 M10 (both ways, plus capability edge); §8 Doors corrected; `contact_decision_edge` re-declared. |
| 7 | §6 `FOR SHARE` hold and re-check; M-T10; control. |
| 8 | §3.3 epoch lock (8a); §2 preview line (8b); §5 note. |
| 9 | §6 Keys. |
| 10 | §2 M11; MQ6. |
| 11 | §2 `LINKED_STEP_REFUSALS`, §4 `details.message`. |
| 12 | §4 default row. |
| 13 | §4 `wrongState` sentence; MQ7. |
| 14 | §4 evidence of a refusal. |
| 15 | §10 controls revised. |
| 16 | §7 `linkedCommands` (no public writer); §6 who/when not recorded in S1a. |
| 17 | §9 MOVE-S1a / MOVE-S1b; §0. |
