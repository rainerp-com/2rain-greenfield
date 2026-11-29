# X3-GUARDED-MOVES — a rule, evidence or a linked record's state gates a lifecycle move

Status: SKELETON (design read, then a finish lane). Gap X3, lane V, base `packet/G16-LINKED-READS`
@090f7c13. Critical: isolation, locking. Rulings Q6 (one guard kind), Q8 (photo POD via X3).

## Member shape — one guard kind

A guard is **a validation rule bound to lifecycle moves**: the existing `formulaRules`
entry (canonical v6, no new key) whose `boundOperationIds` name `transitionStateEffect`
operations of the rule's record type. Read as `requires`: the move runs only when the
predicate is TRUE. The predicate is the existing language, unchanged:
(a) the record's own fields; (b) one-hop linked fields, `{kind:'path'}`, through G16's
`resolveValidationPath` (same compile refusals: `sameEntity` FK + company-scoped get);
(c) "evidence present" = `required` on a declared field (non-empty). `all`/`any`/`not`
compose them. The declared `message` is the refusal message.
Binder (`bindLiteralValidation`): a rule binding any move binds moves only (never a create
or update as well), each an active o0 move of a machine on the rule's own record type.
Compiler (`compileLiteralFormulaRules`): a guard is admitted only on a machine every move of
which is a generic transition (`workflowTransitionTargets`, the recordTransitioned
admission rule); it joins no write witness.
Narrow: a comparison's left is an own field, so "linked QC result = Passed" (path vs literal)
waits for the finish lane (path on either side, same resolver). To-many ("all checklist lines
done") is G13's aggregate operand: one more operand kind, the guard shape unchanged.
**A photo becomes evidence later without this guard changing**: there is no file/attachment
field kind on the base. When one lands (a field whose stored value is an attachment
reference), `required(photo field)` is the evidence condition. The guard checks presence of
the stored reference only, never content or signer; authority stays with the move's
permission (X14 is the signed-link path).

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
- **Workflow actions** and the **operations agent** invoke the move through the semantic
  gateway into the same `#executeOperation`, so the same guard runs.
- **Line transitions** (LINE-ROWS-1): a line's own move is a `transitionStateEffect` on the
  line type, so a guard bound to it runs in the same branch; `parentStates` is checked after
  it, in `executeMutationOnClient`. A line guard can read its header through the link (the
  header is in the line's company).

## Isolation conditions (G16, kept)

1. Company predicate = the **source record's** stored company (`readRecordCompany`), added to
   the target read (`legal_entity_id = $2`), over an FK that carries the company.
2. Archived target unreadable (archive predicate).
3. No existence oracle: crossed company, archived and dangling links all refuse with the
   same code and the same (rule) message; none is ever a pass.
4. The target get's grant is checked **in that company** (deferred `#authorizeValidationReads`
   with the locked `owner`), under the current policy epoch. Fail closed throughout.

**Refusal code:** `MODULE_TRANSITION_GUARD_REFUSED`, one code for false, unknown, unreadable
and malformed, with the guard's declared message; write rules keep their codes.

## Reader rung

`TRANSITION_GUARD_OPERATION_READER = 16` (operation family top on this branch is
`OPEN_ITEM_POSTING_READER = 15`; renumbered at merge). An older runtime would parse the
binding and never evaluate it on a move (silent pass), so the floor must say so. NOT wired
in the skeleton: it is one exact-floor rung at the top of four ladders (compiler
`projections.ts` and `compiler.ts`, `release-repository.ts`, `request-runtime-view-service.ts`
incl. `operationConsumesRules`) plus the runtime maximum; wiring half of it refuses every
guarded release. Finish lane, before leaving SKELETON.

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
7. Release verification passes a guard that never fires → guard witnesses owed (a
   satisfying and a violating stored row, moved); today verification ignores guard moves.
8. A rule bound to both a write and a move would mean two things → binder refuses.

**Slices.** s1 (skeleton): binder, compiler admission, runtime, verification exclusion, PG
test. Finish: rung, guard witnesses, path-left, expected-red controls (drop the company
predicate; skip on moves; unreadable-as-pass). Later: `guardMove` after APPLY-SPLIT;
executor-moved machines; G13 to-many operand; attachment field kind.
