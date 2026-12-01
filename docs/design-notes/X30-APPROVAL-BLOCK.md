# X30-APPROVAL-BLOCK · approval as a general block on any record

Gap X30 (HANDCODED audit): a move on any record needs a decision bound to a revision image; a staged
change is applied on approval. Today only the first-party PO has it, hand-coded by name. Target: one
declaration any record type takes, PO approval expressed with it, the named code deleted. Binding: the
design read (PROCEED WITH AMENDMENTS), rulings X1-X18, and the owner's X19 below
(`origin/notes/CROSS-BUSINESS-GAPS:docs/design-notes/reads/X30-read.md`). This note states the build.

## (a) Declarations

- **Move:** `transitionDefinition.approval?: { kind: 'moveApproval', decider, requesterMayDecide?, argumentFields? }`.
- **Change (X6):** `operationDefinition.changeApproval?: { kind: 'changeApproval', decider,
  requesterMayDecide?, whileIn: state[] }` on an **update** operation of a record type with a lifecycle
  or of a line table of one. In a header state of `whileIn` the change runs only as the application of
  its decided, staged operation; elsewhere it is direct (approval off keeps immediate change). `whileIn`
  never names the initial state (verification and every create start there).
- **Decider** is a `transition` permission whose resource is the approved (header) record type.
- Binder `compiledApprovalBindings` (canonical-model) derives both compiled forms; the compiler emits
  exactly them (`effect.approval`, `changeApproval`) and **release admission compares catalog and
  declaration both ways** (`MOVE_APPROVAL_PROJECTION_CONTRACT_MISMATCH`, X5).
- **Compile-time coverage (X5, by EDGE per X15):** an approval is admitted on a lifecycle that no
  declared block (documentPosting) moves and whose every transition is performed by an active generic
  move or DECLARED by the capability operation that performs it; and no capability-declared transition,
  and no other transition without the same approval, shares the approved transition's EDGE
  (from-state -> to-state). This is the early error; the single state writer is the binding check.
  v6 only.
- **Self-approval (X8):** general default `requesterMayDecide: false` (function check + table CHECK).
  The PO keeps `true` (owner ruling APPROVALS-design A2), set in Stage 2.

## Coverage by edge (X15-X18, LEAD-C2 amendment)

- **Declaration (X17):** `registeredCapabilityEffect.transitions?: transitionReference[]` (the moves
  this capability operation performs) and `registeredCapabilityEffect.gatedWrites?: [{ kind:
  'gatedWrite', field, bound: 'lowerToFact' }]` (the gated fields it writes and their bound). Declared
  next to the capability, on its operation (the record-state-writers census is a test, not release
  data). The compiled effect carries both resolved (`moves`: transition, record type, state field,
  from, to; `gatedWrites`: record type, field, bound); the catalog parser refuses a malformed one.
  Presence is `declaresCapabilityMoves(definition)`, never a floor equality; operation rung 35 follows move approval at 34. Reviewed move arguments require rung 36.
- **The single state writer (X15):** `assertRecordStateMove` (packages/postgres-provider/src/
  record-state-move.ts) runs under the record's lock in the move's transaction, before (generic: right
  after, same transaction) the UPDATE, for EVERY writer of a machine state column: the generic
  `transitionRecordState`, receiving's close/reopen/cancel, the open-item executor, the PO approval executor's release (until
  Stage 3), fulfillment's close/cancel and settlement's confirm/reopen
  (test/architecture/record-state-writers.test.ts requires the call in every census machine writer).
  It refuses a move on an approved edge unless THIS transaction consumed a matching decision
  (`move_approval_consumed_here`: record, company, transition, `consumed_xact =
  pg_current_xact_id()`), whoever the caller is: a capability never consumes one, so it is refused on
  every approved edge. It refuses a capability move on an edge its operation does not declare when the
  operation declares any move or the record type carries an approval (`MODULE_CAPABILITY_MOVE_UNDECLARED`).
  Open-item machines are tenant-declared with no generic transition, so no approval binds them.
- **PO edges (X16), checked against app.authored.json:** the approved edge is Release order
  (draft -> released). Cancel (draft -> cancelled, a generic move; released -> cancelled, receiving),
  Close (released -> closed, receiving) and Reopen (closed -> released, receiving) are different
  edges. No other path reaches released from draft: payables declares no confirm, receivables'
  confirm moves the sales order. **Behaviour statement: Reopen needs no new approval**, as with
  today's executor, which approves placing only.
- **Gated fields (X18):** `assertGatedWrite` refuses a capability write of a field an active change
  approval gates (an update of that record type under a change approval whose header is in one of its
  states) unless the operation declares the field with its bound; `lowerToFact` sets it to the
  capability's own fact read under the same locks and never raises it
  (`MODULE_CAPABILITY_WRITE_UNBOUND`). Close-remainder (receiving / the PO amend) declares
  `purchase_order_line_ordered_quantity: lowerToFact`: ordered = received and nothing else. A staged
  change it overtakes is stale by the image (the line row changed) and can only be declined.
- **Replaced unit pin:** test/unit/x30-approval-block.test.ts pinned today's PO refusal; the ruled
  change replaces it in Stage 2 and keeps a refusal case where a capability DOES perform the approved
  edge (test/unit/x30-capability-moves.test.ts).

## Reviewed move arguments (X19, owner ruling)

An approved move may declare argument fields. The requester enters their values when requesting
approval. The decider sees the stored values alongside the record being reviewed. A decision binds
the exact arguments, the record image and the transition. At placement, the writer checks that
the supplied arguments match the decision and writes them with the state change in one transaction.
A mismatch refuses the move and leaves the decision available. The PO design declares its optional supplier
reference as an argument of Release order. The generic writer and the scoped review service
implement this contract. The first-party PO and the review screen still use the legacy executor.

R1 amends ADR-0050 §5. Turning approval off preserves a transition's declared argument fields.
The ordinary move validates those fields under the header's write rules and records the accepted
values with the state change. An undeclared argument refuses the entire write.

R2 requires an explicit upgrade rebind for a saved Place order button. Replay recognizes the
archived Task's complete digest and the known successor that adds its declared edge. It retains
every saved input and source and checks their contracts. The archived “Send to vendor” journey
passes on that successor. The next successor must carry the same input into approval review.

The generic line amendment resolves a declared receiving operation. The update consumes the
staged decision, locks the existing line before the order header, checks the latest receipt sum
and writes the approved value on the same connection. Close remainder keeps its narrower right
to set the quantity to receipts. A declined or below-floor proposal leaves the line untouched.

X12 needs a decision about a purchasing-settings edit between upgrade draft and activation.
The immutable candidate is unique per source and base release (0032). A legacy settings edit
changes neither identity. Freezing this switch from draft until activation preserves the
candidate; allowing edits requires a way to invalidate it and identify the replacement.
Removing the three stored entities in Stage 3 also triggers ADR-0066. The planner refuses each
removal, while the existing archived journey checks same-database activation. See the packet
for the two possible release boundaries.

## Revision image (X7)

sha256 over `[version, entityId, recordId, to_jsonb(header), per owned line table (parentScopedChild,
by relation id): relationId, [to_jsonb(line) by record id], 'attachments', [link, version, digest,
field, category] of the record's document versions]`. Every column counts. **Owed before first
tenant:** linked-record dependencies (a supplier's terms) are not in the image (PRE-EXISTING for PO).

## The binding (X1, X2)

`platform.record_move_approvals` (0110) stores `legal_entity_id` (the record's STORED company), the
`operation_id` (and transition), the reviewed `arguments_digest` (a move's input without record id
and revision; a change's whole typed input), the `release_id` and `pointer_fence` it was requested
under (verified active), the decider, and the image. Every lookup, decide UPDATE and consume UPDATE
predicates on `legal_entity_id` (null-safe). A different operation, other arguments, a release change
or a new image needs a fresh decision. Requested columns are immutable (trigger); the decision only
moves forward (PENDING -> APPROVED | DECLINED | CONSUMED, APPROVED -> CONSUMED | replacement).

## Authority (X3)

The effective policy rule, in one definer (`move_approval_holds`, because the runtime's RLS shows a
request only its own principal's grants and the move must check the DECIDER's): a live membership of a
live role holding a live grant of the permission on its resource, company NULL or the record's stored
company, role key not excluded by an operation role narrowing (the gateway's rule, shared through
`operationRoleNarrowing`; a permission an operation narrows is denied outside that operation). Every
function holds the policy epoch FOR SHARE first, so a policy change serializes after it. Request,
decide and consume all evaluate it; the requester's authority is decided BEFORE any revision or
state answer (`MODULE_RECORD_NOT_FOUND` for unknown, foreign and unauthorized alike). A decider who
lost the grant or the company consumes nothing; another decider may replace the decision without
editing the record.

## Lock protocol (X4)

ADR-0094's global order stands: existing line -> company -> header -> new lines; no writer takes a
header and then an existing line. Request, decide and move hold the **header FOR UPDATE** and never
lock an existing line row; the image (lines, attachments) is read under that lock. Every line writer
takes the header FOR SHARE or stronger before writing and holds it to commit (generic update, archive,
restore and line move through `requireExistingParentGuards`/`requireParentStates`; create through
`requireRelationTarget`; the attachment publish's `lock_row => true`), which conflicts with FOR UPDATE:
the line set is fixed while the image is read, and there is no cycle. The image digest under the header
lock plays the role of ADR-0093's line-set version, which is not built on main (§5's trigger exists
only in the ADR). Proof: `test/architecture/x30-line-writer-header-lock.test.ts`; race tests in the
PostgreSQL file. A staged change takes its target row (prior read), then the header FOR UPDATE.
Owed in Stage 2: the provider files that write PO lines (receiving, amendment) join the census.
X4 is accepted only with proof (LEAD-C2): the digest is computed under the header FOR UPDATE lock, and
the race test on a SHARED (tenantShared) header inserts a line after the prior read and before the
consume; the consume waits on the header, sees the line, and refuses.

## Every writer path (X5)

Generic UI, agent, workflow and gateway `IMPORT` moves reach `prepareMutation`; the consume runs
there, before the move's precondition, with **no verification skip**. Release verification
witnesses it: a `moveApprovalRefusal` scenario per approved move invokes it on a fresh record without a
decision and requires `MODULE_MOVE_APPROVAL_REQUIRED`. A workflow's own plan approval remains a
separate fact; a run's move needs both.

## Staged change (X6)

`proposeChange` stores ONE immutable typed operation (the update's input: record id, expected
revision, patch of declared fields) bound to the target row's image and the header's image; one pending
proposal per record (header). `applyChange` reads it back as stored and invokes it through the
operation gateway as the decider (who therefore also holds the update's own permission): the generic
update writer locks the target, then the header, checks the decision, both images, the input digest
and the release, consumes the request and writes the change and its trust receipt on ONE transaction,
so a newer line or a failed validation leaves the line untouched and the request pending. The
idempotency key is the request id: a replay answers with the same receipt. A stale proposal is
declined to clear it. Quorum stays out.

## Refusal codes (stable, new)

Move: `MODULE_MOVE_APPROVAL_REQUIRED`. Request: `MODULE_RECORD_NOT_FOUND`, `MODULE_REVISION_CONFLICT`,
`MODULE_OPERATION_PRECONDITION_REFUSED` (not in the move's from-state), `MODULE_MOVE_APPROVAL_ALREADY_REQUESTED`,
`MODULE_MOVE_APPROVAL_NOT_DECLARED`, `MODULE_MOVE_APPROVAL_RELEASE_CHANGED`. Decide outcomes:
`decided`, `notDecidable`, `selfRefused`, `alreadyDecided`, `stale`. Change: `MODULE_CHANGE_APPROVAL_REQUIRED`,
`_STALE`, `_NOT_DECIDABLE`, `_SELF_REFUSED`, `_ALREADY_DECIDED`, `_ALREADY_PENDING`, `_NOT_NEEDED`,
`_INPUT_INVALID`, `_APPLY_REQUIRED`.

## (e) Customize `requireApproval` (X11)

`{ kind: 'requireApproval', entity, action | changes: true + whileIn, requesterMayDecide?, required? }`
puts the block on or, with `required: false`, takes it off; first-party record types included (no
storage change; the compiler refuses an uncovered lifecycle). It mints `permission.<header>_approve_<action>`
(or `_approve_changes` / `_approve_line_changes`), retired (not deleted) when taken off and reused when
put back. Drafter guidance, fake-model tests (`test/unit/x30-approval-block.test.ts`) and eval cases
F09-F11 (`test/agent/build-eval-cases.ts`).

## Reader rung, migration

At main `b3b23c0cc`, migration 0110 follows 0109. The operation readers for move approvals,
capability moves, reviewed arguments, ordinary declared arguments and staged writers are
34, 35, 36, 37 and 38 respectively. The emitted floor also accounts for other declared features.

## (f) The first-party purchase order (Stages 2 and 3)

Stage 2 (after PR #150, X3-GUARDED-MOVES, is on main; X13 guard re-evaluated at consume): express PO
approval and amendment in `app.authored.json` with `requesterMayDecide: true` (X8); the staged
amendment reaches the governed amendment writer (receipt floor, released-state authority) through a
declared operation (X9); preserve X10's behaviours; X12: a stored `purchasing_settings` approval ON
becomes the carried declaration. Stage 3: delete the named code; the migration refuses loudly while
pending PO approval or amendment rows exist; lower `first-party-names.baseline.json`.

Stage 2 state (2026-11-30): main merged (PR #150 in; 0089, rung 20, re-merged after PR #162: rungs 21 and 22). X13 holds (accepted as owed for
the request-time half: a guard at request time is UX only; the consume-time guard is binding): the move's X3 guard
runs in the same `prepareMutation` as the consume, after it, so a guard that fails at consumption
rolls the consumption back (the decision stays APPROVED and moves the record once the guard holds;
PG case 13). Request-time guard evaluation is NOT built. The design fork on X5 (the PO's Close, Reopen
and Cancel are `receiving` capability moves) is RULED option (a), transition-level coverage by edge:
see "Coverage by edge (X15-X18)" above.

## Silent-harm claims and their controls (`test/evidence/X30-APPROVAL-BLOCK.expected-red.json`)

Cross-company consume (X1, `x30-consume-company`); reuse after an edit or a new line
(`x30-consume-image`); reuse on another move (X2, `x30-consume-operation`); a revoked decider (X3,
`x30-consume-decider-authority`); a stale staged change applied (X6, `x30-apply-stale-change`);
self-approval where not declared (X8, `x30-self-approval`); a capability on an approved edge (X15,
`x30-state-writer-approved-edge`); a capability move it did not declare (X15,
`x30-state-writer-undeclared`); a gated field written outside its bound (X18, `x30-gated-write-bound`); a move consuming substituted arguments (X19, `x30-consume-reviewed-arguments`); an approved PO line quantity below receipts (X9, `x30-staged-receipt-floor`).
