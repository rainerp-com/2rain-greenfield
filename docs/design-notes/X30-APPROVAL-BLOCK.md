# X30-APPROVAL-BLOCK · approval as a general block on any record

Gap X30 (HANDCODED audit): a move on any record needs a decision bound to a revision image; a staged
line change is applied on approval. Today only the first-party PO has it, hand-coded by name. Target:
one declaration any record type takes, PO approval expressed with it, the named code deleted.

## (a) Declaration — `approval` on a transition

`transitionDefinition.approval?: { kind: 'moveApproval', decider: permissionReference,
requesterMayDecide?: boolean }` (canonical, optional; absent stays absent, so no existing byte moves).
- **Decider** is a declared `transition` permission whose resource is the machine's own entity
  (`CANON_STATE_MACHINE_LOCALITY` otherwise), so a grant is always checked against this record type.
- Compiled into the effect: `effect.approval = { deciderPermissionId, deciderResourceId,
  requesterMayDecide }`; the runtime parser takes it closed (exact keys) or refuses the catalog.
- Build lane: `threshold` = own field or derived total (X12) vs a literal, as an X3 predicate (absent
  operand = block applies, never 0); `quorum` (N of M distinct deciders) counted on the same rows.

## Revision image (the binding)

sha256 of `[version, entityId, recordId, to_jsonb(row), per owned line table (parentScopedChild, by
relation id): relationId, [to_jsonb(line) by record id]]`. Every column counts (revision, archive mark,
company), so ANY write to the record or a line gives a new digest. Always computed from stored rows in
the transaction, never supplied. Staleness is derived (image ≠ current): no sweeper.

## (b) The move, the decision, authority

`platform.record_move_approvals` (0087): a sibling of `workflow_pending_approvals` (0036 ~L193), whose
key and FK are a run's cursor and fence. Same vocabulary and decision CHECK (+ CONSUMED); RLS forced,
no policy; only three definer functions touch it.
- **Request** (`move_approval_request`): the requester holds the MOVE's own permission in the record's
  company; one live (PENDING/APPROVED) row per (record, move, image).
- **Decide**: the decider's live grant of the decider permission covers the RECORD's stored company
  (shared record = tenant-wide); not the requester unless `requesterMayDecide` (also a table CHECK);
  the image is recomputed, so a record changed since submit is `stale`, never approved.
- **Move** (`prepareMutation`): consumes exactly one APPROVED row for this record, company, move,
  decider fields and CURRENT image whose decider STILL holds the grant (ADR-0073: at decision and
  before effect), marked CONSUMED in the move's transaction: one decision moves a record once.
- Rows keep requested_by/decided_by/decided_at. Build lane: request and decide become pinned platform
  operations with a trust receipt (change document + event), in the Approvals worklist and assistant.

**Refusal codes (stable).** Move: `MODULE_MOVE_APPROVAL_REQUIRED` (no valid decision, for any reason:
none, pending, declined, stale, consumed, decider revoked). Decide outcomes: `notDecidable` (unknown id,
or no grant in the record's company: one answer, no existence oracle), `selfRefused`, `alreadyDecided`,
`stale`. Request: `MODULE_RECORD_NOT_FOUND` (unknown, archived, or no move permission in the record's
company: same bytes), `MODULE_REVISION_CONFLICT`, `MODULE_MOVE_APPROVAL_ALREADY_REQUESTED`,
`MODULE_MOVE_APPROVAL_NOT_DECLARED`.

**Lock order** (request, decide, move, apply): record row (FOR UPDATE; decide FOR SHARE) → line rows
by relation id, record id (FOR SHARE) → approval row (FOR UPDATE); a decision never locks its request
first (as the PO executor). ADR-0094 line writers lock line → header: against a move that is a loud
deadlock (40P01), never a stale image.

## (c) Staged line change (amendment)

`lineChangeApproval { decider, fields[], whileHeaderIn: states[] }` on a line table. In those header
states a direct update of a listed field refuses (`MODULE_LINE_CHANGE_NEEDS_APPROVAL`); a proposal is
stored as a `lineChange` request (listed fields only, typed) bound to the line's AND header's image. Approve = apply the patch through the generic update writer (same preconditions,
validations, write invariants, period lock, derived totals) in the decide transaction, only if both
images are still current (else `stale`, nothing applied). Reject = DECLINED, the patch kept as
history, never applied. A proposed value is a literal or `currentValueOf(field)` read at apply time
(this is how PO's "close the remainder = received quantity" is expressed). One pending proposal per line.

## (d) Every writer path

`transitionRecordState` is reached only from `executeMutationOnClient`, and UI, agent and workflow
effects all enter through the gateway, so the check sits in `prepareMutation`. Executor-moved machines
(posting kernels, today's PO executor) are a bypass: the compiler refuses `approval` on them (census as
X3 A2) until the executor calls `consumeMoveApproval`. Release verification (`verifying`) skips the
consume, as X3 skips guard moves; owed: a witness that refuses without a decision. Workflow
`requestApproval` (a run's plan) and a record decision stay two facts; a run's move needs both.

## (e) Customize `requireApproval`

`{ kind: 'requireApproval', entity, action, requesterMayDecide? }` (`apply/approval.ts`) mints
`permission.<local>_approve_<action>` (transition, resource = the entity) and sets `approval`; no
storage change. Owed (rule 12): fake-model drafter tests ("expenses need a manager's OK", "quotes need
sign-off before Send"), eval cases in `test/agent/build-eval-cases.ts`, the lineChange member.

## Reader rung, migration

Operation rung 17 = top (16) + 1, renumbered at merge; tops all four ladders (compiler projections and
self-check, release repository, request runtime view). Presence is `declaresMoveApprovals(definition)`,
never a floor equality; it joins `otherFeature` so no rule demand is inferred from the floor.
Migration 0087; pre-tenant (ADR-0066), no backfill.

## (f) Migration plan for the first-party purchase order

1. `app.authored.json`: `approval` on "Place order" (draft → released) with decider
   `permission.purchase_order_approve_place` granted to the role that approves today; amendment =
   `lineChangeApproval` on order lines `{ fields: [ordered_quantity], whileHeaderIn: [released] }`.
   `purchasing_settings` and its seed (`composition-root.ts` L190-L204, `purchaseOrdersRequireApproval`)
   are replaced by Customize `requireApproval` on the first-party PO (the toggle is a release change,
   as for any record type). Without it the PO places with no approval, as today's default.
2. Delete `purchase-order-approval-executor.ts`, `purchase-order-approval.ts`, the
   `purchase_order_approval` / `_amendment` / `purchasing_settings` record types and capability
   `order_approvals`, `domain/src/purchasing/approval*.ts`, the by-name routes and web section rows;
   lower `first-party-names.baseline.json` with `guard:lower-baseline` (counts only fall).
3. Tests that move: `test/postgres/purchase-approvals.test.ts` (APPROVAL-PO) is rewritten on the
   general block, keeping each pinned behaviour: submit only in draft, exact header+line revision
   gating, replay idempotency, staged amendment applied atomically / discarded on reject, close-remainder,
   continued receiving after amendment. Codes change from `INVENTORY_TRANSACTION_STATE_CONFLICT` to
   the codes above; that is a declared behaviour change listed in the build record, not an assertion
   edit to pass a gate. Also (each run on CI in files mode): `customization-validation-record-button`,
   `customization-live-*`, `order-entry-fixture.ts`, `test/agent/{business-map,dev-tasks}.ts`,
   `surface-runtime-contract`, goldens (`app.compiled.json`, inventory-contract, full-replay snapshot).
4. **Fork for the design read:** today's executor never refuses self-approval. Byte-for-byte keeps
   `requesterMayDecide: true` for the PO; the general default (false) tightens it. Recommendation: false.

## Silent-harm risks and where each is closed

- **Approval reused after an edit:** digest over every column of the record and its lines; consume
  matches the CURRENT image; decide recomputes (stale). Test: case 3.
- **Self-approval:** definer check + table CHECK. Test: case 2.
- **Cross-company decider:** grant must cover the record's STORED company, at decide and at consume;
  foreign = unknown (`notDecidable`). Test: case 4.
- **Stale staged change over a newer line:** applied only while both bound images are current, under
  the lock order; otherwise nothing (build lane).
- **Executor bypass:** compiler census refusal (build lane); generic paths share `prepareMutation`.
- **Another move or decider; a revoked decider:** consume matches transition id and decider fields
  (a release that changes the decider voids approvals) and rechecks the decider's live grant.
