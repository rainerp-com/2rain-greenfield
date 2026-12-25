# LINKED-STEP — one confirmed move on a form also does a step on the form it links to

Design only (no product code, no migration). Written 2026-12-08 on `origin/main` `4ad2a121a`; **amended 2026-12-08** on
`origin/main` `4588d4711` (migration top **0130** `0130_contract_signatures.sql`) after the Critical design read
`docs/execution/reviews/LINKED-STEP-design-read.md` (BUILD WITH AMENDMENTS). Every citation was re-read on `4588d4711`;
§14 maps each amendment P1-P12 / W1-W9 to the section that now carries it. **Amended round 2** (2026-12-08, main still
`4588d4711`) after the confirm read `docs/execution/reviews/LINKED-STEP-design-confirm.md` (BUILD WITH AMENDMENTS A1-A9):
every anchor re-located by symbol, the door lines verified by search; rulings R1-R5 in §13; map in §14 *round 2*.
Packet record: `docs/execution/packets/LINKED-STEP-DESIGN.md`.
Owner request (2026-12-07): the rental order should show a unit is *out* because a related **delivery work order** was
completed, not because someone pressed Hand over on the rental order. Owner rulings that bind: every piece is a generic
Customize building block (never rental wiring); a person confirms every hand-over and return (`humanRequired`); each
business decides its own rules (when booking happens, what is required). Rulings on the open questions: §13 (2026-12-08).
`I` = `packages/postgres-provider/src/module-runtime-interpreter.ts`, `G` = `packages/runtime/src/semantic-operation-gateway.ts`,
`E` = `packages/postgres-provider/src/booking-capability-executor.ts`, `W` = `packages/postgres-provider/src/workflow-gateway.ts`.

## 0. In plain language

Today the unit goes Out only when someone opens the rental order and presses **Hand over**. The yard's real event is the
driver completing the **delivery work order**. The block **Linked step** lets the owner say, in Customize:

> "When a person moves a **Delivery work order** to **Completed**, the same confirmation also does **Hand over** on the
> booking of the **Rental order** it links to."

The person sees, before confirming, *"This will also mark Excavator #12 Out on Rental Order RO-104 (recorded when you
confirm)."* One confirmation, one all-or-nothing change: either the work order is Completed **and** the unit is Out, or
nothing changed and the person is told why. If the page showed, before the click, that someone already pressed
Hand over on that same booking, the work order completes, nothing is handed over twice, and both records say *"already handed
over by Sam at 09:12"*. If anything on the booking changed between the page and the click, nothing moves and the person
checks again.

Five things the owner should know:
- **A person's confirmation travels with it.** No workflow, import or agent can do this; they cannot get the confirmation (§3).
- **Found by the stored link, never by an ID typed anywhere.** Same company only (§2).
- **All or nothing** (§5). A "completed but not out" half-state is not a state this block can create.
- **Same rules as pressing Hand over yourself:** the booking's own checks apply. **An early delivery blocks Complete:** if
  the driver completes before the booked hours start, the work order cannot complete until they do; after the booked hours
  have ended, it cannot complete until the booking's hours are changed (§4, §5, §6).
- **Generic:** the "then do" can be any operation that is marked linkable. S1 ships exactly one (Hand over), S2 Return (§11).

## 1. What exists today (cited on `4588d4711`)

- **Workflows cannot do it, by construction.** The workflow gateway runs only operations that are tier `o0`, `confirmation:
  'none'` and a *create* effect (`W:303-310`) and passes no grant (`W:365`). The booking executor demands a verified grant
  when the operation is `humanRequired` **or the channel is WORKFLOW** (`E:257-274`); no grant means `booking.approvalRequired`.
  Workflow effects run the same interpreter on the same pool and role as a person's request (`W:230-244`, `I:12212-12226`),
  so any guard of the form "the workflow never holds it" must live in the grant, not in a role (§3).
- **A transition is already a person's confirmation.** Every Customize lifecycle transition compiles
  `confirmation: 'humanRequired'` (`packages/customization/src/apply/lifecycle.ts:185`, `:489`). The grant is an HMAC token
  bound to tenant, environment, principal, release, operation, target record, expected revision and the digest of the input
  (issue `G:658-700`, verify `G:727-764`, envelope capped at **4096** characters `G:769`).
- **A transition grant carries no `grantId`.** `grantId` is minted only for registered capability operations with a stock
  binding, document stock or a single-use capability (`G:690-696`); a move's grant has `grantId: null`.
- **Reviewed grants exist only for capability operations.** `issueConfirmationGrant` refuses an ordinary grant for cost-object,
  stock-transfer and document-stock operations, all under `isRegisteredCapabilityOperation` (`G:677-684`); `requiresIssueReview`
  has the same shape (`G:493-508`); `issueOrdinaryGrant` refuses where review is required (`G:630-639`); and
  `prepareIssueConfirmation` needs a capability executor with `prepareIssueReview` (`G:995-1021`). A move is not a registered
  capability operation, so a move review path is new machinery (§3, §10). No move carries a reviewed grant today.
- **The booking grant is attested by a separate login and matched exactly.** The executor verifies the gateway grant, then
  the separate issuer login (`north_star_approval_issuer`, on `approvalPool`) calls `platform.attest_booking_approval` with the
  grant id, principal, approving human, release, fence, operation, request key, the **whole command** and the channel
  (`E:275-290`). The serving and module roles cannot create a grant (`db/migrations/0053_booking_authority.sql:1-3,21`; attest
  re-issued with attempt binding in `0105_record_writer_attempts.sql:49-69`). `booking_apply` then selects the grant by id and
  the exact tuple `(tenant, env, principal, release, fence, operation, request_key, input, channel)` FOR UPDATE, refuses
  `booking.approvalRequired` when absent, returns a prior receipt for the same key, refuses `booking.approvalSpent`, and marks it
  consumed (`db/migrations/0126_booking_exact_sets.sql:94-108`). `booking_apply_class` consumes grants the same way
  (`0090_booking_resource_blocks.sql:727-740`).
- **A booking refusal is a return value, not an exception.** `booking_apply` turns `booking.*` raises, exclusion and slot
  violations into `{refused: code}` (`0126:242-244`); the platform wrapper turns `booking.endpointChanged` into
  `{refused:'booking.tryAgain'}` (`0062_booking_recovery.sql:426-428`). The executor maps `refused` to a refusal envelope
  (`E:320`). In a standalone call the grant is already spent when the refusal returns (`0126:106-108`).
- **Hand over and Return exist** (BOOKING-SLOT-2, #212): `start`/`return` on `booking.fulfilment/v1`, argument keys
  `bookingId, bookingRevision, effectiveAt, reason` (+ `returnedQuantity`) (`E:34-38`). Time: a future instant is always
  refused (`0059_booking_fulfilment.sql:218-220`, `booking.effectiveTimeOutsideBound`); an earlier one needs a non-blank
  reason (`0059:221`); a class hand-over refuses any `effectiveAt` (`0126:207`). Start requires state `confirmed`/`noShow` and
  the instant inside the agreed hours, else **one code** `booking.invalidStart` for "already out", "not confirmed" and
  "outside agreed hours" alike (`0059:435`).
- **Lock order.** `booking_apply` locks diaries, then the owner and resource rows **and their owning ancestors** FOR UPDATE,
  highest entity first (`0126:63-74`, `0056_booking_lock_order.sql:1-7,18-37`); the generic module writer locks a child and
  then its parent FOR SHARE (`0056:1-3`). Owner and booking revisions are checked by the engine (`0126:112`, `0126:218`).
- **Permission and company inside the engine.** `booking_apply` requires the operation's permission on the owner and the read
  permissions (`0126:82-84`, through `north_star_internal.booking_require_permission`, `0050:235-245`, which raises
  `booking.endpointUnavailable`) and that resource and owner share a company (`0126:75-79`). It knows nothing of A.
- **Raises outside the refusal block.** `booking.stalePolicy` (`0126:81`), `booking.approvalRequired` (`:99`),
  `booking.approvalSpent` (`:106`) and `booking.staleOwnerRevision` (`:112`) are raised before the inner block whose handler
  turns `booking.*` into `{refused}` (`0126:242-244`); they abort the caller's transaction.
- **One live booking per role.** `booking_live_owner_slot` is unique on `(owner_key, slot_id)` over `hold`/`confirmed`/`inUse`
  (`0059:140-141`); `noShow`, `cancelled`, `returned`, `completed` are outside it. Every fulfilment command bumps the booking
  revision (`0059:430`), a swap included (`0059:457-461`). A hand-over writes a `booking_history` row with `operation='start'`,
  `effective_at` and a `receipt_id` whose receipt carries `actor_id` (`0050:95-113`). No serving login reads
  `booking_history` or `booking_approval_grants` directly (`0050:550-558`, `0053:21`); history is read through definers such as
  `platform.booking_owner_usage` (`0059:1085`).
- **The module executor holds no token today.** The gateway's execution request carries no `confirmationGrant`
  (`G:1526-1555`, `G:1637-1643`) and discards the grant id `assertConfirmationGrant` returns (`G:1312`). A module write runs
  under `withModuleRuntimeRole` (opened `I:1901`, closed `I:2320`); `platform.booking_apply` is granted only to the runtime
  login (`0050:560`).
- **A's move reads its company.** `transitionRecordState` (`I:6065-6131`, returns `void`) runs one UPDATE that `RETURNING`s the
  company (`I:6094`) and records the transition occurrence in the same transaction (`I:6122-6130`). Approval consumption for moves that
  declare approval runs before it (`I:4245-4268`).
- **Idempotency.** A's receipt for a known key is returned before any work (`packages/postgres-provider/src/trust/postgres-trust-service.ts:218-253`);
  the request key is only an advisory-lock hash (`trust/postgres-trust-service.ts:418-431`); `withIdempotentTransaction` holds
  no key, it only retries once on deadlock (`packages/postgres-provider/src/request-context.ts:71-90`).
- **Links.** A relation is a stored column; create resolves it with `requireRelationTarget` (`I:5928`), scoped to the writer's
  company when the foreign key carries the company (`companyScopedTargetColumn`, `I:3999`).
- **Release verification invokes moves with ordinary grants** (`packages/postgres-provider/src/release-verification-service.ts:3565-3576`)
  and already has one move witness that must refuse by its one code (`#moveApprovalRefusal`, `:2607-2648`).

## 2. The block, as the owner declares it

One new Customize member, **`addLinkedStep`** (reversible by `removeLinkedStep`; add-only on the contract). **S1 form**, in
the order the owner sees it:

| Field | Choices | Notes |
| --- | --- | --- |
| When a person moves | a record type, then one of its **moves** (e.g. Delivery work order → Complete) | A generic transition (`transitionStateEffect`) of the type that does **not** declare approval (P12). |
| Then, on the | one **link** of that record type (e.g. "Rental order") | Only links that qualify (below). |
| do | one **linkable operation** of the linked type (S1: Hand over) | Generated from operations flagged linkable; never a typed ID. |
| Time recorded | *When they confirm* (the only S1 choice) | No `effectiveAt` is sent; the engine records the confirmation instant (§6). |
| If the link is empty | **Stop the move** (the only S1 choice) | |

Not in S1 (§11): a work-order date field as the time, any note, *Move it anyway*, Return. A note, when it comes, is display
text on the audit join only and **never** Y's `reason` (P4).

**Preview sentence the approver reads** (Customize approval, same renderer as booking roles):

> "When a person moves a Delivery work order to Completed, that same confirmation also marks the Equipment on the Rental
> order it links to as Out (Hand over), recorded when they confirm. If the person's review showed the unit already handed
> over on that rental order's booking, and nothing changed before they confirm, the work order completes and both records say who handed it over and when. If the unit cannot be handed over — the booking
> is not confirmed, there is no open booking, or its hours have not started or have already ended — the work order does not
> move. A delivery completed before the booked hours start cannot be completed until they do."

Plus the standing line "A person confirms; no workflow or assistant can do this step on its own."

**Which links qualify** (compiler admission, each with a named refusal sentence; none can be loosened by a patch):
1. A **single** stored relation column on A's type (cardinality one; not a line-table link, not calculated). The move's own
   arguments may not write that column.
2. The target type has the chosen operation, compiled `humanRequired` and flagged linkable. **S1: the operation is `start` on a
   `booking.fulfilment/v1` binding whose kind is `unit` or `pool`; `class` is refused** (it consumes grants through
   `booking_apply_class`, `0090:727-740`, and refuses any time, `0126:207`).
3. **Company match.** A and B both company-scoped and the relation's foreign key carries the company (`I:3999`); a shared type
   on either side is refused in S1. At run time B's company must equal the company A's UPDATE returned (`I:6094`, §3 step 4).
4. **No chain, no cycle:** the linkable operation carries no linked step (depth 1); and two record types may not step into each
   other (a move on A steps to B while a move on B steps to A) — refused because it locks A-then-B and B-then-A.
5. **No shared ownership tree** — with B's type **or Y's resource type**. The engine locks the union of the owner's and the
   resource's ownership trees (`booking_lock_endpoints`, `0056:28-29`). Refused when B's or the resource's type is an owning
   ancestor of A's (`0056:1-7`: A's writer holds it FOR SHARE and the engine then wants it FOR UPDATE), and when A's type is an
   ancestor of B's or of the resource's, or shares an ancestor with either (the engine locks those ancestors, `0056:18-37`,
   against a manual Hand over that does the same).
6. **The move does not declare approval** (`I:4245-4268`) in S1.
7. One step per move in S1.

**Found by the link, checked, never used as a source.** The reviewed input carries B's id (`linkedSteps`, §3), so the move's
compiled contract admits the one generated key `linkedSteps` (`G:1752`); no owner field or argument can carry it. In the
transaction B is re-derived from A's stored link, and the reviewed value is only compared with it (§3 step 4).

## 3. How the person's confirmation on A becomes the grant for Y on B

Invariant: **Y on B runs only if a person reviewed and confirmed exactly Y's command, for exactly this B, once.** No second
grant writer exists: the booking grant is attested by the existing issuer login and matched by the existing `booking_apply`
lookup. The person's reviewed grant on A carries Y's whole command; the issuer attests that command; `booking_apply` matches it
exactly (`0126:94-108`). `linked_step_runs` is an audit join only.

**The reviewed booking (ruling R1, 2026-12-08).** "Same unit" means the booking the person saw at review: the **live booking in
Y's role on B** (Y's binding `slotId`; at most one, `booking_live_owner_slot` over `hold`/`confirmed`/`inUse`, `0059:140-141`),
with the **same booking id and the same booking revision** as reviewed. Every fulfilment command bumps the revision
(`0059:430`), a unit swap included (`0059:457-461`), so a swap is a revision change. A `noShow` booking is outside the live
index and counts as **no booking** (R2).

1. **Review (before the click).** The move's page calls a new gateway method `prepareMoveReview(view, invocation, operationId,
   recordId, company)` — new machinery beside `prepareIssueConfirmation`, not a disjunct in it (`G:995-1021` denies any
   non-capability operation, `G:1005-1012`). It takes the trusted invocation (`issueInvocation`, `G:611-627`) and **refuses
   channel `AGENT`** itself (A6, Q10). It asks the module executor for a read-only `previewLinkedSteps`: read A (revision, stored
   link) and, through the booking state read (§10 DB), the live booking in Y's role on B, its revision, state, agreed hours,
   the `start` history row if in use, and `mayHandOver` (the person's Hand over permission on B, computed by the engine's own
   predicate, R4). It returns the reviewed input
   `{recordId, expectedRevision, arguments?, linkedSteps: [{stepId, targetRecordId, targetRevision, bookingId, bookingRevision,
   expect}]}` where `expect` is `handOver` (state `confirmed`, inside agreed hours) or `alreadyOut` (state `inUse`), plus — outside
   the grant — the display lines (§4). Any other state, no live booking, or `mayHandOver = false` returns the §5 sentence and
   **no token**. **Sentences, labels and names never enter `reviewedInput`** (token cap 4096, `G:769`); one S1 step is about 250
   characters.
2. **Grant ids (A4).** `issueConfirmationGrant`, when `declaresLinkedStep(definition)` and the grant is reviewed, mints
   `grantId = randomUUID()` (today null for moves, `G:690-696`). Each step's booking grant id is
   `uuid_v5(grantId, A's idempotency key ‖ stepId)` and its booking request key is `uuid_v5(A's idempotency key, stepId)`;
   neither is in the token. Deriving the grant id from the request key too means a fresh key (the page mints one on a changed
   review, `surface-runtime.ts:2839-2841`) gets its own grant row instead of hitting the old one's key (`booking.approvalRequired`).
3. **Token carrier and attest (A2; before A's transaction, existing issuer).** Today the module executor receives no token
   (`commonExecution`, `G:1526-1555`; `executeWithRecordCompany`, `G:1560-1574`; `execute`, `G:1637-1643`) and the gateway
   discards the grant id `assertConfirmationGrant` returns (`G:1312`). Changes, serving path only:
   - the gateway passes `confirmationGrant` in the execution request for a move that declares a step;
   - the grant verifier (`verifyConfirmation`) and the issuer `approvalPool` are injected into the **serving** interpreter only
     (not the workflow, import or verifier interpreters);
   - the interpreter runs its **own** verify of the token and attests only after that verify returns a grant id, exactly as
     `E:261-273` does; the approving human is derived as `E:267-271` (`approvingHumanId`, else a HUMAN execution principal; none
     → `booking.approvalRequired`, A does not run);
   - the reviewed `linkedSteps` are read from the verified token (`operationMediation.reviewedInput`, `G:641-656`), **never from
     the request body** (R3);
   - for each step whose reviewed `expect` is `handOver`, Y's command is built **once** with the shared `buildBookingCommand`
     (extracted from `E:246-255`: `{bookingId, bookingRevision, recordId: B, expectedOwnerRevision: targetRevision,
     expectedRevision: bookingRevision}` — **no `effectiveAt`, no `reason`**) and the **same bytes** go to the attest and, later,
     to `booking_apply`;
   - attest uses the **11-argument** `platform.attest_booking_approval` (`0053:23-29`), the form the executor calls
     (`E:275-290`); the 13-argument form (`0105:57-69`) sets `attempt_bound`, which makes the consume raise outside an import
     attempt (`require_grant_attempt`, `0105:38-45`). Arguments: grant id and request key from step 2, operation = Y, approving
     human as above, channel = A's channel. This is the one grant writer that exists today.
   - For an `alreadyOut` step **nothing is attested** (R3, below).
4. **In A's transaction (A3).** A's write runs inside the module-role scope (`withModuleRuntimeRole`, opened at `I:1901` in
   `#executeOperation`, closed at `I:2320`); `transitionRecordState` is called inside it (`I:5383`), and `platform.booking_apply`
   is granted only to the runtime login (`0050:560`). So the step runs **after the scope closes, in the same transaction**, beside
   the other runtime-login work that already runs there (`finish_record_template_create`, `I:2321-2325`). `transitionRecordState`
   returns `void` today (`I:6065-6071`); it is changed to return the company its UPDATE `RETURNING`s (`I:6094`). The occurrence
   (`recordTransitions`, `I:6122-6130`) is written inside it, so the order is **A's UPDATE, occurrence, steps**.
   `runLinkedSteps` takes the compiled step list **from the pinned release**, reads B's id from A's stored link (A is locked by its
   UPDATE), checks B's company equals the surfaced company, and compares B's id and revision with the reviewed `targetRecordId`
   and `targetRevision`. It then calls the booking state read and **re-derives** the live booking in Y's role on B (never taken
   from the request or the review). Then, **in both branches** (A1):
   - no live booking in that role (none, or `noShow`) → `linkedStep.refused('noBooking')` (§5);
   - live booking id ≠ reviewed `bookingId`, or its revision ≠ reviewed `bookingRevision`, or the outcome its state gives
     (`inUse` → `alreadyOut`, `confirmed` → `handOver`) ≠ reviewed `expect` → **`linkedStep.stale`**; the person reviews again;
   - `mayHandOver = false` → `linkedStep.refused('permission')` (R4: required on both branches);
   - **`alreadyOut`** (reviewed and still so, same id and revision) → the step **counts as done**: no `booking_apply` call;
     the join row records the booking's `start` history row (who and when, §7);
   - **`handOver`** → `platform.booking_apply(release, fence, Y, step request key, command, actor ∪ {approvalGrantId: step grant
     id, channel})` with the bytes attested in step 3. `booking_apply` re-checks owner and booking revision (`0126:112`,
     `0126:218`), permission (`0126:82-84`) and company (`0126:75-79`) and consumes the grant (`0126:107-108`).
   - **B is not pre-locked**: the engine takes its own locks in its own order (`0126:63-74`).
   The guard is measured from `booking_apply`'s own entry (`0062:422-424`), so A's earlier UPDATE does not trip it.
5. **Refusal raises (P2, A8).** If `booking_apply` answers `{refused: code}` (`0126:242-244`, `0062:426-428`) the step **raises**
   `linkedStep.refused(code)`. Four engine checks **raise** instead of returning `{refused}` because they sit outside the
   refusal block: `booking.stalePolicy` (`0126:81`), `booking.approvalRequired` (`:99`), `booking.approvalSpent` (`:106`),
   `booking.staleOwnerRevision` (`:112`); the permission predicate raises `booking.endpointUnavailable` (`0126:82-84`,
   `0050:235-245`). Either way the transaction aborts; after rollback the executor maps each code to the §5 sentence. A's
   UPDATE, its audit, its occurrence, the grant's `consumed=true` and the run row all roll back together; the attested grant row
   stays unconsumed (committed by the issuer login, as for every refused booking call today).
6. **Why it cannot be forged.** The step's booking grant exists only if the interpreter verified a **reviewed** grant on A for
   this person (attest runs after verification, on the issuer login no serving or module role holds, `0053:1-3,21`).
   `booking_apply` finds it only for the exact command the person reviewed, under the derived key of this A request
   (`0126:94-100`). An ordinary grant cannot be issued for the move (step 7). A workflow has no reviewed grant (`W:365`) and is
   refused by the executor's grant demand for WORKFLOW (`E:257-274`). B and the operation come from the release and A's stored
   link; the booking is re-derived in the transaction.
7. **The one chokepoint (P3).** `issueConfirmationGrant` throws `SemanticOperationConfirmationRequiredError` when
   `declaresLinkedStep(definition) && reviewed !== reviewedGrant` — placed outside the `isRegisteredCapabilityOperation` guard
   (`G:677-684`), because a move is not one; `requiresIssueReview` returns true for such a move so `issueOrdinaryGrant` refuses
   early too (`G:636`). Every door then meets it; §10 *Doors* says where each one branches.
8. **One-shot, replay, retry.** A retry with the same key returns A's stored receipt before any work
   (`trust/postgres-trust-service.ts:218-253`). A replay that reaches `booking_apply` with the same derived key returns the
   booking receipt (`0126:101-105`); a second consume is `booking.approvalSpent`. **After a commit** the token is dead: A's
   `expectedRevision` has moved. **After a refusal** (A rolled back) the same token can succeed later, with the same key (the
   attested row is still unconsumed; attest is `ON CONFLICT DO NOTHING`, `0053:29`) or a fresh key (its own derived grant id) —
   provided nothing reviewed has changed, since step 4 compares id, revision and expect again. That is acceptable: the person
   confirmed exactly that command, and it has not changed. T13 pins it. `linked_step_runs` has a unique `(tenant, environment,
   parent_request_key, step_id)` — an audit guarantee, not the authority.

**Where the already-out branch gets its reviewed values, and why it consumes nothing (R3).** That branch never calls the
engine. Its reviewed `expect`, `bookingId` and `bookingRevision` come from the verified token's `reviewedInput.linkedSteps`
(step 3; the HMAC binds them, `G:658-700`, `G:727-764`); on the hand-over branch the same values are also inside the attested
command bytes that `booking_apply` matches. Neither branch reads them from the request body. **No booking grant is attested or
consumed** on the already-out branch: there is no `booking_apply` call to consume one, and a grant row that nothing will ever
present would be a dead authority. One-shot there rests on A itself — A's UPDATE moves A's revision, A's receipt answers a
replay of the key, and the join row's unique key forbids a second run row.

## 4. What the person sees on A before confirming

On the work order's **Complete** page, above the confirm button, one line per step (read-only, from `previewLinkedSteps`):

> **This will also mark Excavator #12 Out on Rental Order RO-104** (Hand over, recorded when you confirm).

> **Excavator #12 was already handed over on RO-104 by Sam at 09:12.** Completing records that; nothing is handed over again.

- Labels are read under the viewer's grants. If the viewer may not read B, the line says "a rental order you cannot see".
  Hand over permission on B is read up front (`mayHandOver`, the engine's own predicate, R4): without it, on either branch,
  the page shows "You can't hand over on Rental orders." instead of the button; the engine still decides at confirm.
- The "already handed over" line appears only when the review itself saw the booking in use; that is what the confirm
  re-checks (R1). The who and when come from the booking's `start` history row.
- If the step cannot run now, the page shows the plain sentence **instead of the confirm button** (§5 table). The engine
  remains the authority; the page is a courtesy and the writer re-checks.
- The same lines appear in the Customize approval preview (§2) and the audit (§7).

## 5. Failure cases, and whether A rolls back

**Rule: A's move and every linked step commit together or not at all** (one transaction; nothing queued). A refusal of Y
raises inside the transaction; A's UPDATE runs first and **rolls back** with its audit, its `recordTransitioned` occurrence,
the consumed flag and the run row; a non-accepted attempt is recorded on A (as the workflow gateway does for refusals) and one
sentence naming the step is returned. The cause is told apart by the booking state read, not by the engine code (one code,
`booking.invalidStart`, covers several causes, `0059:435`). The review shows the same sentence **instead of the confirm button**
whenever the state already gives it (§4).

| Case (state read; live booking in Y's role on B) | Result | Sentence (plain) |
| --- | --- | --- |
| In use, **and the review showed already out**, same booking id and revision | **A completes; no hand-over; recorded on both** | "Already handed over by Sam at 09:12." (from the `start` row, §7) |
| Anything changed since the review: other booking id, other revision (a swap, a return, a pause), or the state now gives an outcome other than the reviewed `expect` (e.g. handed over after the review showed "will mark Out") | A does not move; page offers re-review (`linkedStep.stale`) | "The rental order changed; check and confirm again." |
| **No live booking in that role** (none, cancelled, returned, completed, or marked no-show) | A does not move (`noBooking`) | "RO-104 has no open booking for Equipment." / "RO-104's booking was cancelled." / "RO-104's booking is closed." / "RO-104's booking was marked no-show." |
| Hold, not confirmed | A does not move | "RO-104's booking isn't confirmed yet." |
| Confirmed, booked hours **not started** (early delivery) | A does not move | "RO-104's booking starts at 08:00 on 9 Dec; it can't be handed over before then." |
| Confirmed, booked hours **already ended** | A does not move | "RO-104's booked hours ended at 17:00 on 9 Dec; change the booking's hours on RO-104 before handing over." |
| Link empty | A does not move | "This work order isn't linked to a rental order." |
| B in another company / unknown / archived; or the engine's `booking.endpointUnavailable` with `mayHandOver` true | A does not move | "The linked rental order can't be found." |
| Person lacks Hand over permission on B — **on both branches**, already-out included (R4) | A does not move (`mayHandOver`, engine predicate `0126:82`) | "You can't hand over on Rental orders." |
| Engine raises `booking.stalePolicy` (`0126:81`) or answers `booking.tryAgain` (`0062:426-428`) | A does not move | "Something changed while you confirmed; try again." |
| Engine raises `booking.approvalRequired` (`0126:99`), `booking.approvalSpent` (`:106`) or `booking.staleOwnerRevision` (`:112`) | A does not move; re-review | "The rental order changed; check and confirm again." |
| Y refused (`{refused}`) for any other engine reason | A does not move | the engine's BOOKING-SLOT-2 wording |
| A's own precondition fails | as today, before any step | unchanged |
| Two people confirm at once | the second loses on A's `expectedRevision` | unchanged |

**Ordering and locks.** A's guard → A's UPDATE (locks A, and A's parents FOR SHARE) → occurrence → steps. The engine locks the
**union of the owner's and the resource's ownership trees** (`booking_lock_endpoints`, `0056:28-29`), then diaries and cursors.
Admission rules 4 and 5 make A's ownership tree disjoint from both B's and the resource's, and forbid mutual steps, so nothing
locked after A is in A's tree, and no path locks anything in those trees and then A: a manual Hand over on B never touches A.
A deadlock PostgreSQL detects anyway (an unforeseen path) aborts the whole transaction, half-states impossible, and
`withIdempotentTransaction` retries once on `40P01` (`request-context.ts:76-89`). T9 pins it.

## 6. effectiveAt, back-dating, and what Y sees

- **S1 sends no `effectiveAt`.** The engine uses its own decision instant (`0059:214`), so the line truthfully says "recorded
  when you confirm". A preview time like "14:05" is never sent (it would be a back-date at confirm time and need a reason).
- A future time is always refused (`0059:218`); an earlier one needs a reason (`0059:221`); a class hand-over refuses any time
  (`0126:207`, and class is not admitted). None of this is reachable from S1.
- **An early delivery blocks Complete:** the hand-over instant must lie inside the agreed hours (`0059:435`). The owner is told in
  the preview (§2); the person gets the sentence with the start time (§5).
- Later (not S1): a work-order date field as the time, with a reason the person types on the move. A default note is never `reason`.

## 7. Audit trail on both records

- **On B:** a hand-over writes the normal booking history row (actor = the confirming person; `changeDocumentId`, `domainEventId`,
  `invocationId`, `outboxId`, `E:344-349`). `booking_record_change` takes no cause (`0126:240`) and none is added: B's link to A
  is the join row, keyed by the step's booking request key, so B's history renders "Hand over by Sam, from Delivery Work Order
  DW-33" from the join, not from free text. For `alreadyOut`, the join row records the existing hand-over's person and time, taken from the booking's
  **`start` history row** (`booking_history.operation='start'`: `effective_at` = when; `booking_receipts.actor_id` on its
  `receipt_id` = who, `0050:95-113`), and
  B's history shows "DW-33 completed; already handed over by Sam at 09:12".
- **On A:** A's change document gains `linkedSteps: [{stepId, targetRecordId, outcome, bookingRequestKey}]`; A's history reads
  "Completed by Sam; also marked Excavator #12 Out on RO-104" or "Completed by Sam; Excavator #12 already handed over by Sam at 09:12".
- **Join:** `platform.linked_step_runs (tenant, environment, parent_request_key, step_id, a_record, a_operation, b_record,
  booking_id, outcome 'handedOver'|'alreadyOut', booking_request_key, handed_over_by, handed_over_at, human_id, created_at)`,
  written in A's transaction, insert-only, RLS like the other platform tables. It grants nothing.
- A refused attempt writes a non-accepted attempt on A (who, what, why) and nothing on B.

## 8. Composition

- **Booking.** The step is a second door to the same operation; every engine rule applies. The rental order's own **Hand
  over** button stays (Q6); a manual hand-over the person's review already showed is honoured as done, shown and recorded
  (Q3, narrowed by R1); one made after the review is a stale refusal and a new review.
- **Workflows.** A's `recordTransitioned` occurrence fires after commit; a workflow cannot start a linked step nor do Hand over (§1).
- **Stock slips (PARTS-FROM-STOCK).** Independent: PARTS-FROM-STOCK reviews the slip post and then performs the move; it does not
  give the move a reviewed grant. A move that also takes stock keeps that order; the linked step runs inside the move. LINKED-STEP
  never touches the posting kernel or a slip.
- **Billing from possession.** A linked Hand over produces the same `actual` leg as a manual one; billing-from-possession is
  still being bound (BILLING-BINDINGS-1B2), so the billing question is deferred (Q9).
- **LINK-SET-LATER.** When merged, a later link applies; a link changed between review and confirm is a stale refusal.
- **Release verification.** §10 *Witness*.

## 9. Alternatives considered

- **A. Two clicks (today).** Half-states; the owner explicitly asked for one form to update another.
- **B. Workflow on `recordTransitioned` calls Hand over.** Refused by construction (§1) and principle. Rejected.
- **C. A workflow carries the person's grant.** Different principal, after commit, never saw Y. Rejected.
- **D. Run-later queue.** "Completed but not Out" on any failure. Reserved as an owner-chosen mode after S2 (Q4).
- **E. A definer that mints a derived grant inside A's transaction** (the first draft). Rejected by the read: a second grant
  writer on the serving role, guarded only in TypeScript, with an unimplementable key check (P1).
- **F (chosen). The reviewed grant carries Y's command; the existing issuer attests it; `booking_apply` matches it.**

## 10. What changes, migration, rung

| Where | Change |
| --- | --- |
| `packages/canonical-model/src/schemas.ts` | Add-only: `linkedSteps?: LinkedStepV1[]` on `transitionStateEffect`; `linkable` flag on a registered capability operation. Rung numbered at merge. |
| `packages/compiler` | `linked-step.ts` admission: rules 1-7 of §2 with named sentences (rule 5 against both B's and the resource type's ownership trees); the move's contract admits only the generated `linkedSteps` key. |
| `packages/customization` | `addLinkedStep` / `removeLinkedStep` (`patch.ts`, `apply/linked-step.ts`, preview in `render.ts`). |
| `G` | `declaresLinkedStep`; the refusal in `issueConfirmationGrant` and `requiresIssueReview` (§3.7); `grantId` for reviewed grants of such moves (§3.2); new `prepareMoveReview(view, invocation, …)` refusing channel `AGENT`, returning reviewed input plus display lines; **token carrier** (A2): pass `confirmationGrant` in the execution request for such a move (today absent, `G:1526-1555`, `G:1637-1643`; the grant id `G:1312` returns is discarded). |
| Serving wiring (A2) | Inject the grant verifier and the issuer `approvalPool` into the **serving** interpreter only; workflow, import and verifier interpreters get neither. |
| `I` / module executor | `previewLinkedSteps` (read-only); own verify, then attest via the issuer pool with the 11-argument form before the transaction (§3.3); `transitionRecordState` returns its company; `runLinkedSteps` after the module-role scope closes (`I:2320`), same transaction, after the occurrence (§3.4); raise on `refused` and map the raising codes (§3.5, §5). |
| `E` | Export `buildBookingCommand`; no behaviour change for direct calls. |
| Doors (A6) | Located by search on `4588d4711`. **Web move page:** once `requiresIssueReview` is true the page takes `surface-runtime.ts:2819-2863` (`showIssue` → `prepareIssueConfirmation`, which denies a move, `G:1005-1012`), not `:2915`; it branches on `declaresLinkedStep` **before** `prepareIssueConfirmation` to `prepareMoveReview` and renders §4; confirm posts the reviewed token. **Agent:** intercepted at `packages/operations-agent/src/session.ts:1760-1770` (plan runner, review-then-grant path; `:1535` returns no child snapshots), not `:2401`; it branches on `declaresLinkedStep` before `prepareIssueConfirmation` and hands back the page link (Q10), and `prepareMoveReview` refuses channel `AGENT` itself. **Callers that flip** when `requiresIssueReview` turns true: `apps/web/src/board.ts:225` (`authorizedMoves` drops the move from the board, so the `:499` mint is no longer reached), `apps/web/src/document-editor.ts:3582` (the after-save follow-up is no longer offered), `apps/web/src/surface-composition.ts:426` (the composed action is no longer offered, so `:3324` is not reached); each renders, where the move was, a link to the move page ("Open DW-33 to complete; this also hands over"). `document-editor.ts:3094` (step chain) and `:3250` (after-save action) keep the chokepoint as backstop (`issueOrdinaryGrant` refuses, `G:636`); the BUILD pins in the door unit test whether `:3582` also gates `:3250`. `packages/postgres-provider/src/serving-gateways.ts:445` (applying a decided change) is unreachable for S1 (approval-declaring moves refused); `apps/api/src/measure-page.ts:67` (SPEED-1 harness) throws cleanly. |
| Witness (P7, A9) | `release-verification-service.ts`: a move with a step is excluded from the ordinary invoke (`:3565-3576`) and gets `#linkedStepWitness`, modelled on `#moveApprovalRefusal` (`:2614`): (1) an ordinary grant for the move must throw `SemanticOperationConfirmationRequiredError`, in process; (2) on a fresh verifier-created A whose link is empty (or points at a verifier-created B, which never holds a booking), `prepareMoveReview` must refuse `linkedStep.linkEmpty` / `linkedStep.noBooking` and return **no token**, so the attest code is never reached. It never creates a booking, never attests, never calls `booking_apply`. No login reads `booking_approval_grants` (`0053:21`), so the witness asserts on **booking history** instead: the owner-usage read (`platform.booking_owner_usage`, `0059:1085`, runtime grant `0059:1167`) and the new state read both show B with no booking and no history row afterwards. |
| DB (**migration: next free number at integration**) | `platform.linked_step_runs` (§7) with RLS, insert-only for the runtime role; `north_star_internal.booking_linked_state(t,e,r,owner_entity,owner_id,operation_id)` — read-only definer, revoked from PUBLIC, granted to the runtime role, requiring the owner read permission as `0126:83` does. Returns the **live** booking in the operation's role on the owner (`booking_live_owner_slot` states, `0059:140-141`; `noShow` is not live) — id, state, kind, resource record, agreed interval, revision, owner company; if in use, its `start` history row (`effective_at`, and the actor via `booking_receipts.actor_id` on `receipt_id`, `0050:95-113`); if none is live, the latest booking in that role's state, for the sentence only; and **`mayHandOver`**, computed by calling `north_star_internal.booking_require_permission` (`0050:235-245`) with exactly the arguments `booking_apply` passes at `0126:82` (the operation's `permissionId`, owner entity, owner company, `excludedRoleKeys`), caught in the definer and returned as a boolean. **No change to `booking_approval_grants`, `attest_booking_approval` or `booking_apply`.** |

Critical (RLS/grant SQL, `db/migrations/**`, `release-verification-service.ts`). Pre-tenant (ADR-0066): a refused storage
transition is a re-baseline. PostgreSQL shard **`postgres-68`** (estimate 220 s; shard-budget check before queueing).

## 11. Slices

- **S1 (smallest useful).** Delivery work order **Complete** → **Hand over** on the linked rental order's booking: confirmation
  moment only (no date-field time, no note), **unit/pool `booking.fulfilment/v1` only**, **no approval-declaring moves**, Stop on
  empty link, already-out counts as done only when reviewed so (R1). Contains: contract member, admission, patch + preview, move review, grant id,
  issuer attest, `runLinkedSteps`, state read, join table, door redirects, witness, page lines, audit on both.
- **S2 Return.** Pickup work order Complete → Return; `returnedQuantity` omitted by default (engine returns what is out,
  `0059:445-446`); a declared numeric argument may supply it.
- **S3 (owner-chosen, later).** Work-order date field as the time (with a typed reason), note text, *Move it anyway*, several
  steps, run-later mode, other capabilities, shared types, class bookings, approval-declaring moves.

## 12. Test plan, shards, expected-red controls

Unit: admission refusals (each rule of §2, including class, approval-declaring, ancestor/common-ancestor of B **and of the
resource type**, mutual steps), preview golden, `issueConfirmationGrant` refuses an ordinary grant for a move with a step,
`grantId` present for its reviewed grant, token under 4096 with no sentence or label in `reviewedInput`, `buildBookingCommand`
byte-equals the executor's command and the attested bytes equal the applied bytes, `prepareMoveReview` refuses channel `AGENT`,
door redirects (the web move page branches before `prepareIssueConfirmation`; board, after-save and composed-action links; the
agent's page link).

PostgreSQL (shard `postgres-68`): T1 happy path with audit on both; T2 empty link; T3 already out **and reviewed as already out**,
same booking id and revision → A completes, no second hand-over, both records show who/when from the `start` row; T3b handed
over **after** a review that showed "will mark Out" → `linkedStep.stale`, A unchanged; T4 cancelled; T5 not confirmed; T6 booked
hours not started (early delivery); T6b booked hours already ended — T4-T6b give distinct sentences; T7 replay same key (one
hand-over, same receipts); T8 two concurrent confirms; T9 lock order: concurrent manual Hand over on B and Complete on A never
leave a half state and never hang — a detected deadlock retried once (`40P01`, `request-context.ts:76-89`) is allowed; T10 stale
B/booking revision, including a unit swap between review and confirm; T11 workflow attempt refused; T12 agent door
(`session.ts:1760-1770`, and `prepareMoveReview` with channel `AGENT`) cannot confirm; T13 `booking_apply` returns `refused` →
A unchanged, no consumed grant, no run row, no occurrence; **then, once the cause clears, the same token with the same key
succeeds, and the same token with a fresh key succeeds** (§3.8); T14 person lacking Hand over permission on B is refused **on
the hand-over branch and on the already-out branch**, and the review shows the refusal up front; T15 corrupted cross-company link
refused; T16 already out on another unit, or another booking id → stale; T17 release-verification witness (no token, B shows no
booking and no history row); T18 no live booking in the role, and a `noShow` booking → A stops (`noBooking`); T19 (S2) Return.

**Expected-red controls** (`test/evidence/LINKED-STEP-S1.expected-red.json`):
1. `linked-step-grant-bound-to-input` — the grant-input match (`0126:97-98`) loses `g.input`; a step whose applied command
   differs from the attested one (other `bookingId`) is accepted.
2. `linked-step-one-shot` — the consumed check removed; a second A request reuses the step grant.
3. `linked-step-company-match` — the B-company = A-UPDATE-company check (`I:6094`) dropped; a corrupted cross-company link hands over.
4. `linked-step-atomic` — the step ignores `{refused}` (`0126:242-244`); A commits with the unit not out.
5. `linked-step-reviewed-booking` — the §3.4 compare of the re-derived live booking's id, revision and outcome against the reviewed
   `bookingId`, `bookingRevision` and `expect` removed; A completes as "already out" over a hand-over made after a review that
   showed "will mark Out", or over a swapped unit.
6. `linked-step-grant-door` — the `declaresLinkedStep` refusal removed from `issueConfirmationGrant`; an ordinary grant from a
   door completes A and hands over without a review.
7. `linked-step-no-time` — the step sends the preview time as `effectiveAt`; the recorded instant is not the confirmation moment.
8. `linked-step-reviewed-binding` — the reviewed B revision not compared; a stale B runs.
9. `linked-step-found-by-link` — B taken from the reviewed `targetRecordId` instead of A's stored link; a review naming another
   B (test signer) hands over that B. (Checked, never a source.)
10. `linked-step-audit-both` — the join row or A's `linkedSteps` dropped.
11. `linked-step-permission-on-B` — the step applies with an actor whose permission is not the person's; a person without Hand
    over permission on B hands over.
12. `linked-step-permission-already-out` — the `mayHandOver` check skipped on the already-out branch; a person without Hand over
    permission on B completes A and writes the already-out line into B's history.

## 13. Owner rulings (2026-12-08; owner accepts the orchestrator's recommendations)

1. **Q1 Trigger:** any move of any record type may carry a step (generic); the owner picks Complete for deliveries.
2. **Q2 Empty link:** *Stop* is the default and the only S1 choice; *Move anyway* in S3.
3. **Q3 + Q6 (ruled together):** the rental order's own Hand over button **stays**. If B is **already out on that same booking
   for the same unit** when A completes, the step counts as done: A completes, nothing is moved again, and both records show
   and record "already handed over by <who> at <when>" (recorded and shown, so no silent mismatch). Any other state of B (not
   confirmed, cancelled, outside agreed hours, other unit) stops A with the plain sentence; the three causes are told apart by a
   state read (§5). The preview tells the owner that an early delivery before booked hours blocks Complete.
   *Narrowed by R1 (round 2, below): "already out" counts as done only if the review itself showed it.*
4. **Q4 Hand-over fails:** all or nothing; run-later only as an explicit mode after S2.
5. **Q5 Time:** confirmation moment only in S1.
6. **Q7 Permission:** both — the move's permission and Hand over permission on the rental order (the engine checks the latter).
7. **Q8 (S2) Return quantity:** omitted by default; the engine returns what is out.
8. **Q9 Billing at the delivery's time:** deferred until billing is bound to possession (BILLING-BINDINGS-1B2, being built).
9. **Q10 Assistant/API doors:** cannot confirm a move with a step; they hand the person the page link.

**Rulings round 2 (2026-12-08; owner accepts the orchestrator's recommendations on the confirm read's A1-A9):**

- **R1 Same unit (A1).** "Same unit" means the booking the person saw at review: the live booking in Y's role on B,
  re-derived inside the transaction (never taken from the request or the review), with the **same booking id and the same
  revision** as reviewed. A unit swap bumps the revision, so it is covered. Any change between review and confirm →
  `linkedStep.stale`, and the person reviews again. In both branches the outcome must equal the reviewed `expect`.
  **Already out counts as done only if the review itself showed already out.** This **narrows Q3 + Q6** above: a hand-over made
  between the review and the confirm no longer completes A as "already out"; it is a stale refusal (§3.4, §5).
- **R2 No booking (A1).** No live booking in that role on B stops A with a plain sentence (§5). A `noShow` booking is outside the
  live index (`0059:140-141`) and counts as no booking.
- **R3 Who, when and where from (A1).** "Already handed over by <who> at <when>" comes from the booking's `start` history row
  (`effective_at`; actor via its receipt). Control 5 is the id/revision/expect compare. The already-out branch takes its reviewed
  `expect`, booking id and revision from the verified token's `reviewedInput` (on the hand-over branch, also the attested command
  bytes), never the request body. No booking grant is attested or consumed on that branch: there is no engine call to consume
  it; one-shot rests on A's revision, A's receipt and the join's unique key (§3).
- **R4 Permission on already out (A5).** Hand over permission on B is **required on the already-out branch too**: same step, same
  permission, whatever B's state, because it writes B's history. It reuses the predicate `booking_apply` uses
  (`north_star_internal.booking_require_permission`, `0126:82`), called inside the state read, never re-implemented in
  TypeScript; the review shows the refusal up front. T14 extended; control 12.
- **R5 Migration number (W1).** No fixed migration number is reserved: "migration: next free number at integration"
  (reserving with gaps stopped another packet). Shard `postgres-68` stays.

## 14. Amendments (design read 2026-12-08 → section)

| Item | Where now |
| --- | --- |
| P1 no second grant writer; issuer attest; exact match; grantId for moves; join only | §3 (whole), §1, §7, §9 E/F, §10 DB |
| P2 raise on `{refused}` | §3.5, §5, §12 T13 + control 4 |
| P3 refusal in `issueConfirmationGrant`; door redirects | §3.7, §10 *Doors* (+3 doors found), §12 control 6, T12 |
| P4 note never `reason` | §2, §6, §11 S3 |
| P5 no `effectiveAt`; "recorded when you confirm" | §0, §2, §4, §6, control 7 |
| P6 no pre-lock of B; ancestor and mutual-step refusals | §2 rules 4-5 (+A-ancestor / common ancestor), §3.4, §5 *Ordering*, T9 |
| P7 release-verification witness, never a real hand-over | §10 *Witness*, §8, T17 |
| P8 state read; three sentences; early delivery told | §5, §2 preview, §4, §6, §10 DB, T4-T6 |
| P9 `cause` has no home | §7 (claim dropped; B's line rendered from the join) |
| P10 unit/pool only; permission test/control; company equality | §2 rules 2-3, §3.4, §12 T14-T15, controls 3, 11 |
| P11 token cap | §3.1, §12 unit |
| P12 approval-declaring moves refused | §2 rule 6, §11 |
| W1 base SHA, migration number | header; superseded by round 2 W1 / R5 (no fixed number) |
| W2 grant lookup `0126:94-108`, before receipt replay | §1, §3.8 |
| W3 insertion point after `transitionRecordState` | §3.4 |
| W4 `previewLineFill` not a precedent | §3.1 (cited no longer) |
| W5 PARTS-FROM-STOCK has no reviewed move | §1, §8 |
| W6 "checked, never used as a source" | §2, control 9 |
| W7 "rolls back", not "before any write" | §5 |
| W8 preview sentence | §2 |
| W9 control 1 at the grant-input match | §12 control 1 |

**Amendments round 2** (confirm read `docs/execution/reviews/LINKED-STEP-design-confirm.md`, BUILD WITH AMENDMENTS A1-A9; every
anchor re-located by symbol on `origin/main` `4588d4711`, still main's tip on 2026-12-08):

| Item | Where now |
| --- | --- |
| A1 already-out pinned to the review (R1-R3) | §3 *reviewed booking*, §3.1, §3.4, §3 *where the values come from*, §5 rows 1-3, §7, §13 R1-R3, T3/T3b/T10/T16/T18, control 5 |
| A2 token carrier; own verify then attest; human as `E:267-271`; 11-argument attest; one command, same bytes | §3.3, §10 `G` + *Serving wiring* + `I` |
| A3 after the module-role scope closes, same transaction; company surfaced; UPDATE, occurrence, steps | §3.4, §5 *Ordering*, §10 `I` |
| A4 step grant id also from the request key; retry after refusal | §3.2, §3.8, T13 |
| A5 Hand over permission on already-out (R4) | §3.1, §3.4, §5, §10 DB (`mayHandOver`), §13 R4, T14, control 12 |
| A6 doors wording | §3.1 (`AGENT` refused in `prepareMoveReview`), §10 *Doors*, unit doors, T12 |
| A7 resource ownership tree; detected-and-retried deadlock | §2 rule 5, §5 *Ordering*, T9 |
| A8 raising codes mapped; booked hours already ended | §3.5, §5, §2 preview, §0, T6b |
| A9 witness asserts on booking history | §10 *Witness*, T17 |
| W1 no fixed migration number (R5) | header, §10 DB, §13 R5 |

## 15. Amendment: a linked step that does a lifecycle move (2026-12-10)

> **Historical; see [LINKED-MOVE-REDO-1](../execution/packets/LINKED-MOVE-REDO-1.md)** (no `linked_move_runs` table was built).

Owner request (2026-12-07; gap `RENTAL-CUSTOMIZE-GAPS.md` item 6): completing the delivery also moves the **rental order
itself** to Out, not only its booked unit. Designed in the sibling note **`docs/design-notes/LINKED-STEP-MOVE.md`**
(packet `docs/execution/packets/LINKED-STEP-MOVE-DESIGN.md`), on `origin/main` `506750fd6`. What it changes here:

- §2 rule 7 ("one step per move") becomes: at most one Hand over step **and** one move step, on the same link. The
  `operation` of `addLinkedStep` may name a move of the linked type (`operationKind: 'move'`, add-only; absent = Hand over,
  so S1 bytes are unchanged). A target move that needs an approval or asks for values is refused in this slice.
- §3: a move step attests nothing. Its authority is the same reviewed grant on A plus the checks a manual press makes, run
  by the same code: the person's policy decision for B's move in B's company at A's epoch, B's precondition, guards,
  revision, company predicate, state-writer check and occurrence.
- §5: all or nothing still holds (Q4). Fixed effect order: A's move → Hand over → B's move (the engine refuses a changed
  owner revision, `0126:109-112`, so the move cannot come first).
- §7: B's move gets its own child accepted invocation and change document; the join is a sibling table
  `platform.linked_move_runs` (the booking join stays as it is).
