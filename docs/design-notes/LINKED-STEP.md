# LINKED-STEP — one confirmed move on a form also does a step on the form it links to

Design only (no product code, no migration). Written 2026-12-08 on `origin/main` `4ad2a12ee` (migration top 0129).
Packet record: `docs/execution/packets/LINKED-STEP-DESIGN.md`. Every citation was read on that SHA.
Owner request (2026-12-07): the rental order should show a unit is *out* because a related **delivery work order** was
completed, not because someone pressed Hand over on the rental order. Owner rulings that bind: every piece is a generic
Customize building block (never rental wiring); a person confirms every hand-over and return (`humanRequired`); each
business decides its own rules (when booking happens, what is required).
`I` = `packages/postgres-provider/src/module-runtime-interpreter.ts`, `G` = `packages/runtime/src/semantic-operation-gateway.ts`,
`E` = `packages/postgres-provider/src/booking-capability-executor.ts`.

## 0. In plain language

Today the unit goes Out only when someone opens the rental order and presses **Hand over**. The yard's real event is the
driver completing the **delivery work order**. The block **Linked step** lets the owner say, in Customize:

> "When a person moves a **Delivery work order** to **Completed**, the same confirmation also does **Hand over** on the
> booking of the **Rental order** it links to."

The person sees, before confirming, *"This will also mark Excavator #12 Out on Rental Order RO-104."* One confirmation,
one all-or-nothing change: either the work order is Completed **and** the unit is Out, or nothing changed and the person
is told why. Both records show who did it and why.

Five things the owner should know:
- **A person's confirmation travels with it.** No workflow, import or agent can do this; they cannot mint the confirmation (§3).
- **Found by the stored link, never by an ID typed anywhere.** Same company only (§2).
- **All or nothing** (§5). A "completed but not out" half-state is not a state this block can create.
- **Same rules as pressing Hand over yourself:** the booking's own checks and the role's "up to N days late" bound apply (§6).
- **Generic:** the "then do" can be any operation that is marked linkable. S1 ships exactly one (Hand over), S2 Return (§11).

## 1. What exists today (cited)

- **Workflows cannot do it, by construction.** The workflow gateway runs only operations that are tier `o0`, `confirmation:
  'none'` and a *create* effect (`packages/postgres-provider/src/workflow-gateway.ts:304-308`) and always passes
  `confirmationGrant: null` (`:365`). The booking executor then demands a verified grant when the operation is
  `humanRequired` **or the channel is WORKFLOW** (`E:257-259`); no grant means `booking.approvalRequired` (`E:268-273`).
  So a workflow can neither call Hand over (`start`) nor Return today, and adding a workflow-held grant would let an
  unattended run act on a confirmation a person gave for something else. Rejected (§9, alternative C).
- **A transition is already a person's confirmation.** Every Customize lifecycle transition compiles
  `confirmation: 'humanRequired'` (`packages/customization/src/apply/lifecycle.ts:185`, `:489`). The grant is an HMAC token
  bound to tenant, environment, principal, release, operation, target record, expected revision and the digest of the input
  (`G:727-762`, issue at `G:658-700`). It is verified once at the gateway; the writer then runs the move (consume of an
  approval, `I:4240-4262`).
- **"Review before confirm" machinery exists.** A grant can be *reviewed*: it carries the exact input the person saw
  (`reviewedInput`, `G:663-696`); stock, cost-object and stock-transfer operations refuse an ordinary grant and need a
  reviewed one (`G:676-682`), and a door with no review renderer cannot mint one (`G:630-641`). PARTS-FROM-STOCK uses it for
  "Parts used" (`docs/design-notes/PARTS-FROM-STOCK.md` §4, `take.when = 'move'`, line 289).
- **Hand over and Return exist** (BOOKING-SLOT-2, merged #212, `docs/execution/packets/BOOKING-SLOT-2.md` claims 2-5): `start`
  and `return` on `booking.fulfilment/v1`, `humanRequired`, role-bounded back-dating (`maxBackdateDays` 0-31; engine
  refuses `booking.effectiveTimeOutsideBound` and `booking.backdateReasonRequired`). Allowed argument keys:
  `bookingId, bookingRevision, effectiveAt, reason` (+ `returnedQuantity` for return) (`E:34-38`).
- **A person's grant is one-shot, bound to the request key and the exact input, in SQL.** `platform.booking_approval_grants`
  holds `(principal, release, fence, operation_id, request_key, input, channel, consumed)`
  (`db/migrations/0053_booking_authority.sql:8-18`); `booking_apply` looks it up by all of those, refuses when not found
  (`booking.approvalRequired`) or spent (`booking.approvalSpent`) and marks it consumed
  (`db/migrations/0059_booking_fulfilment.sql:921-935`). A replay of the same request key returns the stored receipt first
  (`:929-933`). The only writer of grants is the definer `platform.attest_booking_approval`, executable only by
  `north_star_approval_issuer` (`0053:23-32`; re-issued with attempt binding in `0105_record_writer_attempts.sql:49-70`).
- **Links.** A relation is a stored column on the record; create resolves it with `requireRelationTarget` (`I:5928`), which
  looks the id up in the target table under RLS and scopes it to the writer's company when the foreign key carries the company
  (`companyScopedTargetColumn`, `I:3999`; callers `I:5749`, `I:5836`, `I:6237`). Another company's id and an unknown id answer
  with one failure. A link can be added later as optional (`packages/customization/src/apply/link.ts:59-67`); LINK-SET-LATER
  (design branch `packet/LINK-SET-LATER-DESIGN`, not merged) makes a later link settable, always `humanRequired`.
- **A transition's occurrences.** The generic transition writer emits the `recordTransitioned` occurrence inside the same
  transaction (`db/migrations/0075_record_transition_occurrences.sql:45`, called from
  `packages/postgres-provider/src/record-creation-occurrences.ts:69`), so a rolled-back move starts no workflow.
- **Customize preview and approval** render a sentence per patch member from `packages/customization/src/apply/*.ts` and
  `render.ts`; a booking role's preview already says "a person confirms each hand-over and return" (BOOKING-SLOT-2 claim 3).

## 2. The block, as the owner declares it

One new Customize member, **`addLinkedStep`** (reversible by `removeLinkedStep`; add-only on the contract). Form fields,
in the order the owner sees them:

| Field | Choices | Notes |
| --- | --- | --- |
| When a person moves | a record type, then one of its **moves** (e.g. Delivery work order → Complete) | Must be a generic transition operation (`transitionStateEffect`) of the type. |
| Then, on the | one **link** of that record type (e.g. "Rental order") | Only links that qualify (below). |
| do | one **linkable operation** of the linked type (S1: Hand over; S2: Return) | The list is generated from operations flagged linkable; the owner cannot type an operation ID. |
| Time recorded | *When they confirm* (default) · *the work order's* **{date field}** | A date/time argument of the move, required if chosen. Passed through unchanged (§6). |
| Note on the other record | optional text, default "From {type} {name}" | Becomes the operation's `reason`. |
| If the link is empty | **Stop the move** (default) · *Move it anyway* | S1 ships *Stop* only (§11, Q2). |

**Preview sentence the approver reads** (Customize approval, same renderer as booking roles):

> "When a person moves a Delivery work order to Completed, that same confirmation also marks the Equipment on the Rental
> order it links to as Out (Hand over). The time recorded is when they confirm; a reason is needed for anything more than now.
> If the unit cannot be handed over, the work order does not move. Each is recorded on both records."

Plus the standing line "A person confirms; no workflow or assistant can do this step on its own."

**Which links qualify** (compiler admission, each with a named refusal sentence; none can be loosened by a patch):
1. A **single** stored relation column on A's type (cardinality one; not a line-table link, not a calculated/derived field).
2. The target type has the chosen operation, and that operation is compiled `humanRequired` and flagged linkable.
3. **Company match.** If A is company-scoped, B must be company-scoped and the relation's foreign key must carry the company
   (the existing `companyScopedTargetColumn` condition, `I:3999`); a shared type on either side is refused in S1. B is
   resolved in A's company only (§4). This is the same rule create already enforces; nothing weaker is invented.
4. **No chain:** the linkable operation itself carries no linked step (depth 1) and A's own move does not appear as the
   target of another step in the same release (no cycle).
5. The link may be required or optional on A. If optional, the owner's "link empty" choice applies (§5).
6. One step per (move, link, operation); at most 3 steps per move in S1 (reserved: 1 shipped).

**Never found by a free ID.** The request carries only A's `recordId` and `expectedRevision` (as every move today). B's id
is read from A's stored link column inside the transaction (§4); no field, argument or API input can name B, and the
compiled input contract of the move refuses any key not declared (a control, §8).

## 3. How the person's confirmation on A becomes the grant for Y on B

The invariant we need: **Y on B runs only if a person confirmed exactly this step, for exactly this B and input, once, and
nothing but the writer of A's move can cause it.** The design adds no new way for a person to confirm; it reuses the
reviewed-grant door and the booking grant table.

1. **Review (before the click).** The move's page asks the gateway for a *preview* of the move
   (like `previewLineFill`, `apps/web/src/surface-runtime.ts:2507-2511`). The preview resolves each declared step
   server-side and returns `linkedSteps: [{stepId, operationId, targetRecordId, targetRevision, bookingId,
   bookingRevision, effectiveAt, reason, sentence}]`. The gateway issues a **reviewed grant** whose `reviewedInput` is
   A's input plus that array. A move that declares a linked step is added to the set that *requires* a reviewed grant
   (`G:676-682` gets `declaresLinkedStep(definition)` beside `declaresDocumentStock`), so an ordinary grant, an agent door
   or an API door with no review renderer **cannot confirm it** (`G:630-641`); it is told to open the page.
2. **Bind (the existing check).** `assertConfirmationGrant` (`G:727-762`) already compares the grant's `inputDigest` with the
   digest of the executed input. Because the executed input is the reviewed input including `linkedSteps`, the grant is bound
   to the exact B, the exact booking and revision, the exact operation and the exact time and reason, and by the existing
   claims to this person, this release, this A record and A's revision.
3. **Re-derive (in the transaction).** In the generic transition branch (`I:4240-4262`, after the state UPDATE and
   `consumeMoveApproval`) a new `runLinkedSteps` takes the compiled step list **from the pinned release**, not from the
   request, locks and re-reads B through A's stored link in A's company, and compares id, record revision and booking
   revision with the reviewed array. Any difference is `linkedStep.stale` and the whole move rolls back (§5): the person
   re-reviews. The reviewed array is a *check*, not a source.
4. **Derived grant.** `runLinkedSteps` calls one new definer, `north_star_internal.linked_step_apply(...)`, whose arguments
   are only `(operation_id of A's move, step_id, A record id, parent request key, approving human, effective time, reason)`.
   The definer reads the compiled step from the active release, derives B from A's stored link, recomputes the booking id
   and revisions, builds the Y command exactly as the executor does (`E:246-255`, extracted into one shared
   `buildBookingCommand`), and inserts a `booking_approval_grants` row with:
   `request_key = uuid_v5(parent_request_key, step_id)`, `input = command`, `operation_id = Y`, `human_id = the person`,
   `source = 'linkedStep'`, `parent_request_key`, `consumed=false`. It then calls `platform.booking_apply` **on the same
   connection and transaction**, which consumes it. Nothing is returned to TypeScript that could be replayed elsewhere.
5. **Why it cannot be forged.** (a) The definer is executable only by the role the module writer runs as; an agent or
   workflow never holds it and reaches A's move only through the gateway, which demands the reviewed grant (workflows are
   refused at `workflow-gateway.ts:305`). (b) It derives B, the operation and the input from stored rows and the release,
   so a caller cannot pass a different B. (c) It requires, in SQL, that A's row is *now* in the move's target state at
   revision `expected+1` in this transaction and that `parent_request_key` equals the transaction's own idempotency key
   (the same key `withIdempotentTransaction` holds). (d) `booking_apply` accepts a grant with `source='linkedStep'` **only**
   when called by the definer (it checks the run row below), and rejects such a row from a direct caller; a person's ordinary
   grant is rejected inside a linked run. Migration: §10.
6. **One-shot, replay.** A new table `platform.linked_step_runs (tenant, environment, parent_request_key, step_id, a_record,
   b_record, operation_id, grant_id, receipt_ref, human_id, created_at)` has a unique key on
   `(tenant, environment, parent_request_key, step_id)`. A second run of the same key finds the row and returns the prior
   receipt; `booking_apply` itself returns the stored receipt for the derived `request_key` (`0059:929-933`) and refuses a
   second consume (`booking.approvalSpent`, `:934`). Two independent guards, both inside A's transaction.

## 4. What the person sees on A before confirming

On the work order's **Complete** page, above the confirm button, one line per step (read-only, never editable):

> **This will also mark Excavator #12 Out on Rental Order RO-104** (Hand over, recorded at 14:05 today).

- Labels are read under the viewer's grants for B's type and company. If the viewer may not read B, the line says
  "a rental order you cannot see" and the confirm is still allowed only if the move is allowed to run it; the writer, not the
  page, decides (a viewer without B's operation permission gets refusal §5 before any change).
- If the step cannot run now (B already out, cancelled, link empty with *Stop*, outside the time bound) the page shows the
  refusal sentence **instead of the confirm button** ("Can't complete: Excavator #12 is already out on RO-104"), computed by
  the same preview. The engine remains the authority; the page is a courtesy and the writer re-checks.
- If *Time recorded* is a work-order date field, the page shows the bound the role allows ("up to 1 day earlier").
- The same line is in the Customize approval preview (§2) and in the audit sentence (§7).

## 5. Failure cases, and whether A rolls back

**Rule: A's move and every linked step commit together or not at all** (one transaction; nothing is "queued"). A refusal of
Y raises inside the transaction; the gateway rolls back A's UPDATE, its audit, its `recordTransitioned` occurrence and the
`linked_step_runs` row, records a non-accepted attempt on A (as the workflow gateway does, `workflow-gateway.ts:340-350`) and
returns one refusal sentence naming the step. No grant remains spent (the grant row was inserted in the rolled-back txn).

| Case | Result | Sentence (plain) |
| --- | --- | --- |
| B already out | A does not move | "Excavator #12 is already out on RO-104." |
| B cancelled / not confirmed / hours not running | A does not move | engine reason, in the booking refusal wording BOOKING-SLOT-2 already ships |
| Link empty, *Stop* | A does not move | "This work order isn't linked to a rental order." |
| Link empty, *Move it anyway* (S3) | A moves; no step; audit says "no linked rental order" | — |
| B in another company | impossible by the composite key and the company predicate; if a corrupt row is found the step is `linkedStep.targetUnavailable` (same wording as unknown) | "The linked rental order can't be found." |
| B archived | same as unknown | same |
| Person lacks Hand over permission on B | refusal before any write | "You can't hand over on Rental orders." |
| Y refused (time bound, reason missing, role bound) | A does not move | the engine's sentence |
| B changed since the review (revision) | A does not move; page offers re-review | "The rental order changed; check and confirm again." |
| A's own precondition fails | as today, before any step runs | unchanged |
| Two people confirm at once | the second loses on A's `expectedRevision` (as today) | unchanged |

**Ordering.** Inside A's transaction: A's guard/precondition → A's state UPDATE and audit → (A's other effects, e.g. stock
guards) → steps in declared order → occurrence rows. Lock order is A then B then booking owner cursors; no existing path
locks B and then A (Hand over/Return lock only B's owner and cursors, `0056_booking_lock_order.sql`), so no cycle; a test pins
it (§8 T9). **Retries:** the client retries A's move with the same idempotency key; `withIdempotentTransaction` returns A's
stored receipt, which carries the step receipts; the `linked_step_runs` unique key and the booking receipt are the second and
third guard against a double hand-over. A *new* key for the same unit after success meets "already out" (refusal).

## 6. effectiveAt, back-dating, and what Y sees

- Default: the confirmation moment (`booking_now`). The booking engine's rules decide everything else: earlier than the
  role's `maxBackdateDays` is refused (`booking.effectiveTimeOutsideBound`), later than now without a reason is refused
  (`booking.backdateReasonRequired`). **The linked step passes the time and reason through unchanged**; it never widens,
  clamps or re-derives the bound (a control, §8).
- If the owner chose *the work order's {date field}*, the move's own argument (a required date-time) is passed as
  `effectiveAt`, and the move's `reason` argument (made required by compile when the date can be earlier than now) is
  passed as Y's `reason`. A's own back-dating, if any, is A's concern; the compiled block refuses a time later than "now"
  unless the engine accepts it.
- The reviewed array shows the resolved time, so the person confirms the time too; the digest covers it.

## 7. Audit trail on both records

- **On B (the booking):** the normal booking history event for Hand over (`changeDocumentId`, `domainEventId`,
  `invocationId`, `outboxId`, `E:344-349`), whose actor is the confirming person, with `cause = {kind: 'linkedStep',
  stepId, parentRecordId, parentOperationId, parentRequestKey}` and the owner's note as reason. The rental order's history
  reads "Hand over by Sam, from Delivery Work Order DW-33".
- **On A:** A's change document gains `linkedSteps: [{stepId, targetRecordId, operationId, receiptRef}]`, and the record page's
  history line reads "Completed by Sam; also marked Excavator #12 Out on RO-104".
- **Join:** `linked_step_runs` is queryable from either record id; no free-text matching.
- A refused attempt writes a non-accepted attempt on A (who, what, why) and nothing on B.

## 8. Composition

- **Booking.** The step is a second door to the same operation; every engine rule applies. B's own **Hand over** button
  stays (BOOKING-SLOT-2 claim 6), and after a linked hand-over it correctly shows only **Return**. Owners who want only the
  work-order path hide the button with a per-type page rule; no new mechanism. Booking's commitment-state "engine fact"
  workflow trigger (WORKFLOW-3 s1b) fires after commit as it does for a manual hand-over.
- **Workflows.** A's `recordTransitioned` occurrence still fires after commit; a workflow may react to the move. No workflow
  receives or can forge the grant (§3.5). A workflow cannot start a linked step; it cannot do Hand over at all (§1).
- **Stock slips (PARTS-FROM-STOCK).** Independent. A move may carry both a stock take (reviewed, `documentStock`) and a linked
  step; the review shows both lists; the stock guards are A's precondition and run before steps; stock posts remain their own
  humanRequired document posts. LINKED-STEP never touches the posting kernel (`posting-kernel-guarantees.md`) or a slip.
  If Complete needs parts posted first, that is the existing guard, not new logic.
- **Billing from possession.** A linked Hand over produces the same `actual` engagement leg as a manual one (BOOKING-SLOT-2
  claim 5); billing reads the actuals and changes nothing. Consequence the owner should know: the customer's billing clock
  can now start at a *delivery work-order's* time, so the confirm sentence and the audit name the time explicitly.
- **LINK-SET-LATER.** Setting the link later (when merged) makes the step apply to later-linked work orders; the review always
  re-resolves, so a link changed between review and confirm is a stale refusal (§5). The block is refused for a required
  link that is unset (can't exist) and handled by *If the link is empty* for an optional one.

## 9. Alternatives considered

- **A. Do nothing; two clicks (today).** Honest, but half-states and the owner's ask is explicitly one form updating another.
- **B. Workflow on `recordTransitioned` calls Hand over.** Refused by construction (§1) and by principle: the person confirmed
  A, not an unattended later run of Y; the confirmation is not bound to Y's input. Rejected.
- **C. Let a workflow carry the person's grant.** The grant binds principal and input digest (`G:727-762`); a workflow acts
  as a different principal, after commit, and the person never saw Y's input. Rejected.
- **D. Run-later queue (outbox) after A commits.** Gives "Completed but not Out" on any Y failure and needs a repair
  surface. Reserved only as an owner-chosen mode (Q4) after S2, never the default.
- **E (chosen). In-transaction step with a derived one-shot grant bound to a reviewed input.**

## 10. What changes, migration, rung

| Where | Change |
| --- | --- |
| `packages/canonical-model/src/schemas.ts` | Add-only: `linkedSteps?: LinkedStepV1[]` on `transitionStateEffect`; `linkable` flag on a registered capability operation definition. Own rung. |
| `packages/compiler` | New admission module `linked-step.ts`: the six qualify rules, depth 1, named refusal sentences; the move's input contract still refuses unknown keys. |
| `packages/customization` | Patch members `addLinkedStep` / `removeLinkedStep` (`patch.ts`, new `apply/linked-step.ts`, preview sentences in `render.ts`, drafter lines generated from the member table as WORKFLOW-3 rule 12 does). |
| `G` (`semantic-operation-gateway.ts`) | `declaresLinkedStep` joins the reviewed-grant-required set (`:676-682`); preview of a move returns `linkedSteps`. |
| `I` generic move branch (`:4240-4262`) | `runLinkedSteps` after the UPDATE and `consumeMoveApproval`; reviewed-vs-actual compare; rollback on any refusal. |
| `E` | Export `buildBookingCommand`; no behaviour change for direct calls. |
| `apps/web/src/surface-runtime.ts` | Move page shows the "This will also…" lines and the refusal in place of the button. |
| DB (**migration yes**, provisional **0130**, renumbered at merge) | `platform.linked_step_runs`; `booking_approval_grants` gains `source text CHECK in ('person','linkedStep')` (default `'person'`) and `parent_request_key`; `north_star_internal.linked_step_apply` definer (revoked from PUBLIC); `booking_apply`/`booking_apply_kit` require `source='linkedStep'` iff a linked run row is in this transaction. RLS as the other platform tables. |

Critical (RLS/grant SQL, `db/migrations/**`, kernel-adjacent definer). Pre-tenant (ADR-0066): a refused storage transition
is a re-baseline, not a transition. The `0105` attempt/rehearsal binding on grants is kept: a rehearsal run never consumes a
linked grant for real (the definer inherits `grant_mode` and `attempt_id` from the parent attempt).

## 11. Slices

- **S1 (smallest useful).** Delivery work order **Complete** → **Hand over** on the linked rental order's booking. Contains:
  the contract member, admission, patch + preview sentence, reviewed preview, `runLinkedSteps`, the definer and table,
  page lines, audit on both records, *Stop* on empty link, time = confirmation moment or a date field. One operation (start).
- **S2 Return.** Pickup work order **Complete** → **Return**; adds `returnedQuantity` from a numeric argument of the move
  (must be declared; default the booked quantity); short returns follow the booking's rules.
- **S3 (owner-chosen, later).** *Move it anyway* on empty link; several steps per move; run-later mode; other capabilities'
  linkable operations (e.g. a custody receive); shared-type pairs.

## 12. Test plan, shards, expected-red controls

Unit (runs locally): admission refusals (each qualify rule), patch refusal sentences, preview sentence golden, gateway
requires a reviewed grant for a move with a step (ordinary grant refused), digest covers `linkedSteps`, executed input with an
extra B id key refused, `buildBookingCommand` equals the executor's command (byte test).

PostgreSQL (new shard `linked-step`, estimate 220 s; the shard-budget check in `evidence-on-demand.md` must pass before
queueing, otherwise append to the least-loaded booking shard): T1 happy path S1 with audit on both; T2 empty link; T3 B
already out; T4 B cancelled; T5 Y refused by bound, then accepted with reason; T6 replay of the same key (one hand-over,
same receipts); T7 two concurrent confirms; T8 B revision changed after review → stale; T9 lock-order (A locked, then B and
cursors; concurrent manual Hand over on B and Complete on A never deadlock); T10 other-company link not constructible and a
corrupted row is refused; T11 workflow channel attempt of Y refused; T12 agent door cannot confirm a move with a step;
T13 rollback leaves no grant row, no run row, no occurrence, A unchanged; T14 after S2: Return and billing leg.

**Expected-red controls** (silent-harm claims only; `test/evidence/LINKED-STEP-S1.expected-red.json`):
1. `linked-step-grant-bound-to-input` — definer skips the comparison; a Y with another booking is accepted.
2. `linked-step-one-shot` — consume flag removed; a replay with a new key re-uses the grant.
3. `linked-step-company-match` — company predicate dropped from B's resolution.
4. `linked-step-atomic` — Y refusal caught and A allowed to commit.
5. `linked-step-no-double-run` — unique key and receipt lookup removed; retry hands over twice.
6. `linked-step-no-forged-channel` — workflow/agent channel allowed to reach `linked_step_apply`.
7. `linked-step-time-passthrough` — step replaces `effectiveAt` with now (bound bypass).
8. `linked-step-reviewed-binding` — reviewed array not compared; a stale B revision runs.
9. `linked-step-found-by-link` — B id accepted from the request input.
10. `linked-step-audit-both` — either audit row dropped.

## 13. Open questions for the owner (with my recommendation)

1. **Should Complete on the work order be the only trigger, or may any move carry a step?** Recommend: any move of any
   record type (the block is generic); the owner picks Complete for deliveries.
2. **Empty link: stop or move anyway?** Recommend: *Stop* default and the only S1 choice; offer *Move anyway* in S3 for
   mixed work-order types (a repair order needs no rental).
3. **B already out when A completes: stop, or treat as done?** Recommend: stop with the plain sentence; a "treat as done"
   option invites silent mismatches.
4. **If hand-over fails, should the work order still complete and the failure be fixed later?** Recommend: no (all or
   nothing). Offer run-later only as an explicit mode after S2.
5. **Time recorded: confirmation moment, or the driver's delivered-at field?** Recommend: default the confirmation moment;
   the field is offered because drivers confirm late; reason required by the booking rule when earlier than now.
6. **Should the rental order's own Hand over button stay?** Recommend: yes (manual fallback, same engine rules).
7. **Which person's permission is needed?** Recommend: both — the work order's move permission *and* Hand over permission on
   the rental order; either missing refuses before any write. (Alternative, rejected: the move permission alone.)
8. **Return (S2): from a pickup work order's Complete, with returned quantity typed on the move?** Recommend: yes, same
   block; quantity optional (default booked quantity).
9. **Billing starting at the delivery's time:** acceptable that billing follows the work order's confirmed time? Recommend:
   yes; the confirm sentence states the time.
10. **Assistant/API doors:** may they complete a work order that carries a step? Recommend: no; they hand the person the
    page link (same as stock moves), since a person must see and confirm the step.
