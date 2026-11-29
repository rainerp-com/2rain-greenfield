# X3-GUARDED-MOVES — a rule, evidence or a linked record's state gates a lifecycle move

Status: BUILT (finish lane; design read `reads/X3-design-read.md`, A1-A11 adopted, A10 owed).
Gap X3, lane V, base `packet/G16-LINKED-READS` code tip 090f7c133 (G16 READY tip 9892e8855).
Critical: isolation, locking. Rulings Q6 (one guard kind), Q8 (photo POD via X3).

## Member shape — one guard kind

A guard is **a validation rule bound to lifecycle moves**: the existing `formulaRules`
entry (canonical v6, no new authored key) whose `boundOperationIds` name `transitionStateEffect`
operations of the rule's record type. Read as `requires`: **TRUE-only** (A1): the move runs
only when the predicate is TRUE; unknown (an empty link, a null operand) refuses. The compiled
binding carries `resultPolicy: 'trueOnly'` and the runtime forces it on every move; create and
update rules keep three-valued acceptance. Operands (A8, guards only; write rules unchanged):
(a) own fields; (b) one-hop linked fields, `{kind:'path'}`, through G16's
`resolveValidationPath` (same compile refusals), on EITHER side of a comparison; (c) a
lifecycle state (own or linked) equal / not equal to one of its own machine's declared state
IDs ("linked QC is Passed", "the job has Shipped"); (d) **evidence present** (A9) =
`required` on a governed `files` field (`documentFields`) of the record type: TRUE only for a
PUBLISHED version in this record's slot, entity and company scope, uploaded (not generated),
still admitted by the field's compiled file policy (`north_star_internal.transition_guard_evidence`,
migration 0084). A staged upload or another record's photo refuses. The guard reads presence
only, never content or signer; authority stays with the move's permission (X14 is the
signed-link path). A guard may anchor its message on a link it reads or the evidence slot,
so a path-only guard needs no dummy field.
Binder (`bindLiteralValidation`): a rule binding any move binds moves only, each an active o0
move of a machine on the rule's own record type, and (A3) EVERY active move into a guarded
target state of that machine (aliases and other edges), or it is refused.
Compiler (`compileLiteralFormulaRules`, A2): admitted only when every machine whose move it
binds is guardable by itself (`guardableMachineIds`): all edges generic, no declared block,
and not a kernel-moved machine (`KERNEL_MOVED_MACHINES` = the state-writer census, asserted
equal in `record-state-writers.test.ts`). Decided per exact machine, never per record type.
Narrow: to-many ("all checklist lines done") is G13's aggregate operand.

## Where it is evaluated

`module-runtime-interpreter.ts` `prepareMutation`, the branch for `transitionStateEffect`:
inside the move's own idempotent write transaction (`executeIdempotentAcceptedMutation`),
after `authorize(owner)` locked the row's company (`readRecordCompany`, FOR NO KEY UPDATE),
after the prior row is re-read FOR UPDATE (`loadRawRecord(..., lock)` when bindings exist),
before `transitionRecordState`'s guarded UPDATE (from-state, revision). Values are the
STORED row (`requireFormulaValidation(..., prior, transitionGuard=true)`), never a
candidate: a move carries no patch. A guard is decided every time (no "watched field
unchanged" skip). Linked targets are read FOR SHARE in the row's company (G16
`loadFormulaPaths`), so a concurrent edit of the evidence or of the linked value serializes
with the move. A refusal throws and rolls back: no state, revision, change document, outbox or transition row.

## Every path that moves a state

- **Generic writer** (`transitionRecordState`): the only writer of tenant-declared machines;
  `record-state-writers.test.ts` reds on any new managed-table UPDATE until classified.
- **Capability executors** (PO/SO lifecycle, approval, settlement, open item) and the
  posting definer (`0079_ledger_document_post.sql`): they move first-party or block-bound
  machines; a guard there is refused at compile (not every move generic), so none skips one.
  A later slice calls the same evaluation from each executor.
- **Generic UI and the operations agent** invoke the move through the semantic gateway into
  the same `#executeOperation`, so the same guard runs.
- **Workflow dispatch** (corrected, A7): it admits only unattended creates
  (`workflow-gateway.ts`), so no workflow moves a guarded state today; a later move action
  reaches the same gateway.
- **Line transitions** (LINE-ROWS-1): a line's own move is a `transitionStateEffect` on the
  line type, so a guard bound to it runs in the same branch; `parentStates` is checked after
  it. A line guard reads its header's state through the parent link (PG test: a task
  finishes only once its job has Shipped).
- **Not moves** (A7): record restore changes archive status and revision only; release
  rollback swaps the serving release; there is no direct business-record import writer.
  Future imports must use the semantic operation path.

## Isolation conditions (G16, kept)

1. Company predicate = the **source record's** stored company (`readRecordCompany`), added to
   the target read (`legal_entity_id = $2`), over an FK that carries the company.
2. Archived target unreadable (archive predicate).
3. No existence oracle: crossed company, archived and dangling links all refuse with the
   same code and the same (rule) message; none is ever a pass.
4. The target get's grant is checked **in that company** (deferred `#authorizeValidationReads`
   with the locked `owner`), under the current policy epoch, together with the company read
   scope (`LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID`, A4) a direct get needs, before any target
   SQL (an unauthorized read is never issued, so it never waits on a locked target). This
   closes the same gap for G16's validation rules (shared resolver).
5. Authority before absence (A5): an empty link reads as absent only when every operand
   through it is readable; otherwise it is unreadable exactly like a populated one.
6. Locks (A6): the stored source row FOR UPDATE, the target FOR SHARE in the locked owner's
   company; a pending limit change commits then the move refuses, or rolls back and the move
   uses the retained limit (two-session PG test).

**Refusal code:** `MODULE_TRANSITION_GUARD_REFUSED`, one code for false, unknown, unreadable
and malformed, with the guard's declared message; write rules keep their codes.

## Reader rung

`TRANSITION_GUARD_OPERATION_READER = 16` (A11; on this branch, renumbered at merge to trunk
top + 1, 17 if X12 lands first). An older runtime would parse the binding and never evaluate
it on a move (silent pass). Wired at the top of the four exact-floor ladders (compiler
`projections.ts` and `compiler.ts`, `release-repository.ts`, `request-runtime-view-service.ts`),
in `operationConsumesRules` (a guarded release consumes its rules) and as the runtime maximum.

## Customize member and drafter plan

Member `guardMove` {entity, action (a declared move label), requires (the drafting helpers of
`validation-draft.ts`, plus path-left and evidence), message}; it applies as one
`formulaRules` entry bound to that move. It touches `packages/customization/src/apply.ts`,
which APPLY-SPLIT is splitting, so **the member lands in a later slice, after APPLY-SPLIT**,
in the split module. Same slice: `patch.ts` schema, `ai-draft-kinds.ts` kind, authoring rule
line, target catalog listing moves per type, fake-model drafter tests and eval cases (proof
before Delivered, linked QC Passed before Ship, crossed-company refusal) — rule 12.
Interim exposure: the existing `addValidation` member already carries a raw rule, so the
declarative editor accepts a guard today (the PG test uses it); no drafter offers it.

## Silent-harm risks

1. Another writer skips the guard → compile admission (every move generic) + census.
2. Crossed company admits (A's job on B's 1000 limit) → company predicate; PG test plants the
   link under the FK and expects a refusal.
3. Unreadable passes (archived / dangling / no grant) → one refusal code; PG test.
4. Candidate vs stored: the guard reads stored values; if a later "move with fields" lands,
   it must evaluate the candidate (G16 A4's rule).
5. Stale evidence or linked value → row FOR UPDATE, target FOR SHARE, one transaction.
6. Older reader skips the guard → rung (owed, above).
7. Release verification passes a guard that never fires → guard witnesses OWED (A10: a
   reachable stored from-state, one joint passing move and one isolated refusal per guard,
   asserting state, revision, change document, outbox and transition occurrence). Today
   verification excludes guard moves from the write witness; the rung and the PG test are
   what stand behind a guard firing.
8. A rule bound to both a write and a move would mean two things → binder refuses.

**Slices.** s1 (skeleton): binder, compiler admission, runtime, verification exclusion, PG
test. Finish (this lane): A1-A9, A11, controls. Owed: A10 guard witnesses; `guardMove`
Customize member after APPLY-SPLIT; executor-moved machines; G13 to-many operand.
