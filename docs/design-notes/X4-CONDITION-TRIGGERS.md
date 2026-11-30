# X4-CONDITION-TRIGGERS: a workflow fires when a condition on a record turns true (design note)

Revised to the ruled shape (read `reads/X4C-read.md`, LEAD-C rulings A1-A8, 2026-11-29), then simplified by the
X4C-review fix round (`reads/X4C-review.md`, PRINCIPLE and F1-F10): forward-only replay over committed documents, and a
visible gap for everything a document does not explain (§4, §10). Base: `packet/X4-DATE-TRIGGERS`
(cited as **X4-date**; its lessons F1/F2/N1, X4-check 1-6, R1-R5 and X4-check3 are kept). Migration: next number on
the branch, renumbered at merge; reader rung = workflow-trigger family top + 1 (feature test reads the declaration).

## 1. Member and admission (A8)
`{kind:'conditionOnRecord', triggerVersion:'v1', recordTypeId, condition, rearm:'once'|'eachTimeTurnsTrue'}`; event type
`northstar.runtime:event.record-condition-true`. `condition` is a v6 `ValidationPredicate` (`required`, `comparison`,
`not`, `all`, `any`) over the record's OWN stored fields: field vs literal and field vs field (`reading >= nextServiceAt`,
`stock < minimum` are the same member). Typing is the validation compiler's own (one shared predicate binder), plus:
- refused at compile: the contextual business-date ("today") operand; relation `path` operands; a field with no stored
  column; SECRET/SENSITIVE fields (a redacted change document can never be replayed); retired fields; and every other
  operand whose truth can change without a row revision (the binder's context dependencies, by name).
- the definition stores `{condition, rearm, operands}` (operands = each watched field's id, type and column) in one
  `condition jsonb` column, appended to the digest and approval binding only when present (as X4-date's `schedule`).
- With known operands, including a proven SQL NULL, predicate `unknown` counts as not-true. An edge is a committed
  not-true -> true step (§4).

## 2. Committed values only (A1)
- Evaluation is in the READ COMMITTED scoped worker, on stored rows and SUCCEEDED change documents only. A rolled-back
  write has neither, so it yields no edge. No hook, trigger or evaluator inside a record writer.
- Replay counts a state only when it was its transaction's FINAL value: change documents gain `writer_xid` (set by a
  BEFORE INSERT trigger to `pg_current_xact_id()`). A writer holds the row lock to its end, so its revisions are
  contiguous: every revision between two documents of one transaction is intermediate, undocumented bumps inside the
  span included (F1: true, an undocumented bump, then false in one transaction commits false and fires nothing). A
  document followed by an undocumented revision has unproven finality (§4).
- One evaluator: `inspectValidation` in TypeScript. SQL never re-implements the predicate.

## 3. State row, cursor and edge revision (A2, A3)
`platform.workflow_condition_states`, one per (tenant, env, company, workflow, record): `cursor_revision`,
`cursor_operands` (the stored operand values at the cursor), `cursor_truth`, `edge_revision` (the latest edge),
`next_generation`, `condition_digest`, `status` (`watching`, `fired` = frozen for `once`, `closed`), release, fence.
- The page returns rows whose revision OR stored operands differ from the cursor (A3), or that have no state row.
- A3, compared, not proved: the storage backfill (`module-storage-materializer.ts` ~L1004) fills a NULL column without a
  revision bump, so revision equality alone proves nothing. Operands are compared while paging and under the lock. An
  operand change no document records is baselined with no fire and persisted as a visible `gap.unrevisioned` row (§4).
- F9: the state key is (company, workflow, record type, record); the page and the commit look the state up by all four,
  so a workflow retargeted to another type never inherits a record id's fired state.
- F10: the state keeps the activation fence its cursor was committed under. `workflow_condition_source` names the first
  activation of the unbroken run of activations, ending at the active one, that each declared this identical trigger
  (`anchor_fence`, `anchor_at`); a cursor from before it is never reused (the page baselines it, the commit refuses
  it otherwise). A crossing while the trigger was gone never fires later.

## 4. Forward replay (A2, A4; X4C-review principle)
For one row, from cursor `c` (on a baseline: from before the record's creation, §7) to stored revision `n`, with EVERY
company-proven SUCCEEDED document in `(c, n]` (F5: the worker pages forward from the cursor, 512 a page, and reads every
page; the replay never sees a truncated window):
- Observations: the cursor's stored values (operands and archive state), each document's old and new values, the stored
  row. The archive state is replayed beside the operands (F6: documents record an archive or restore as
  `archiveStatus`).
- Replay uses three values (X4C-check R1/R2). Each operand and the archive flag must be established by the cursor
  or a SUCCEEDED document and carried only through an unbroken sequence of documents. An undocumented revision
  ends that evidence for every field. A later edit's old value describes the input to that edit alone. Matching
  endpoints cannot fill intervening holes. Without a creation document the initial archive status is unknown.
- A missing piece of evidence makes the historical condition UNKNOWN. UNKNOWN never fires or counts as false. Every possibly
  committed UNKNOWN after activation leaves a visible gap, including a rise followed by a fall before the first poll.
  The commit re-baselines from the locked stored row. A refused evaluation has NULL cursor truth. With known inputs,
  the cursor stores whether the predicate evaluated to true. A comparison against a proven NULL stores false.
- A field that differs between two observations with no document recording the change is unexplained across the
  revisions between: a backfill under Alice's label edit (F3), a posting executor that sets a currency its document does
  not record (F2). Those revisions are a visible `gap.unrevisioned`; the stored value is baselined; nothing fires at the
  unrelated write.
- An edge is a committed (final), documented, explained write whose truth is true while every possibly-committed state
  since the last committed one is known false. A documented crossing between undocumented writes can fire once all inputs, including archive status, are established (F4). A
  documented rise followed only by known-true states is the first true write's (its transaction's final value is true
  whichever of those states it committed at). `eachTimeTurnsTrue` owes one generation per edge; `once` only generation 0.
- Everything else that could rise is a visible gap row (company, record, revision range), and a gap NEVER fires: every
  run of undocumented revisions (`gap.unobservable`), every unexplained change (`gap.unrevisioned`), an ambiguous rise.
  Later polls never erase a gap. So an undocumented (engine) write never starts a run, and every occurrence has a
  document (§5, §6).

## 5. Locked commit (A2, A5)
`platform.workflow_condition_commit(...)` (definer): locks the state row and requires the cursor the worker replayed
from (under the same unbroken activation run, F10); then locks the record `FOR SHARE` in its stored company and
requires revision `n`, the evaluated operands and archive state (the pinned condition is re-checked through its
operands at `n`: same values, same truth, one evaluator). Then, under that lock and BEFORE any write, it reads each
edge's attribution: the one SUCCEEDED document at the edge revision, which must be the document the replay proved the
edge with, selected in the same statement that proves no other company stores the record id (F7), into typed variables
(F8). Any edge it cannot attribute declines the whole commit, so a decline never leaves a partial write. Then it
inserts the occurrences, advances the cursor and writes the gaps. The worker writes dispositions, skips and instances in
the same transaction. If anything moved, nothing is written and the next poll replays from the unchanged cursor.
- Occurrence: kind `condition` in 0070's table, `UNIQUE(tenant, env, condition_state_id, edge_generation)`. Disposition,
  start key, trigger scope, approval and Retry are 0070's: one run per edge.
- Attribution frozen per occurrence (A5): the company-proven document AT the edge revision, read under the record lock;
  its id, event and principal are stored on the occurrence. Alice crosses at r11, Bob resaves at r12, Carol crosses at
  r13: Retry of generation 0 still names Alice. Every condition occurrence has its document
  (`record_occurrences_condition_shape`); the trigger scope's condition arm requires the full committed chain.
- F8: a company twin (the same record id stored by another company, committed after the rise) makes the id's documents
  no company's: the row's
  revisions are undocumented, so it commits as a visible gap and is never deferred or stuck. (Review F8 asked that
  generation 0 start with a twin; under the PRINCIPLE an undocumented rise never fires, so it is a gap instead. Same-id
  two-company attribution stays owed.)

## 6. Loop bound (A6) and the live-record check (F6)
- Every edge is a documented write and carries its write's causation (the invocation's causing run, its instance and
  depth): the existing `recordStartSkip` applies, `self-caused` and depth > 3 start nothing, recorded as start skips.
- An executor side-write with no document is a gap and never fires, so it cannot loop. (The earlier `untraceable-repeat`
  skip is gone with the undocumented edge.) Provenance through executor side-writes is owed.
- F6: an edge owed to a record that is archived at the commit is named and its start is a visible `record-archived`
  skip (the commit holds the record `FOR SHARE` at the archive state it re-checked). On a capacity retry, admission
  locks the occurrence’s company-scoped record again before inserting the run. A rearchived record closes the
  deferred start with the same visible skip in that transaction (R3).

## 7. Activation baseline (A7, F10)
- A row with no state (or a new condition digest, a closed state, or a cursor from before the trigger's unbroken
  activation run) is baselined at `anchor_at`, the capture of the run's first activation. The baseline replays forward
  from before the record's creation (when its first document is the creation) through every document, and owes only
  the writes after the newest document recorded at or before the anchor (or all of them, when the creation came after).
  So a meter at 501 before activation stays quiet; 499 -> 501 by a clerk after activation, before the first poll, fires
  once; a record created true after activation fires at its creation.
- With no creation document, or with undocumented revisions after the anchor, the state at activation is unproven: no
  fire, and a visible `gap.activation-unproven` row. Activation never bursts.
- A removed trigger closes its rows; a changed condition digest re-baselines; a trigger that was gone (even with no poll
  in between) re-baselines at its return (F10). An unrelated publish keeps the run unbroken, so it never hides an earlier
  crossing (half of review N1).

## 8. Every writer, company, failures
- Every writer arms alike (stored row): form, API, assistant, import, a run's own write, an executor's side-write.
- Every lookup carries `company_id`; tenant and env only from GUCs; tables only from the active release's storage target,
  quoted `%I`. A document is the company's only while no other company stores that record id (X4-date N1).
- Per-row savepoints: SQLSTATE class 22 or an evaluator refusal on a stored value is terminal for that row only (status
  `invalid`); any other failure rolls back to the savepoint, stays retry-eligible and is surfaced after commit.

## 9. Customize, cost, narrow
- `saveWorkflow` member + drafter: the catalog lists each type's condition-eligible fields with their types (fitted to
  DRAFT-BUDGET-1's two-stage catalog where present); fake-model tests; eval cases (meter interval with field compare and
  `eachTimeTurnsTrue`, stock minimum, relation path refused, "today" refused, hostile label).
- The page is a keyset-paged (64) scan of subscribed types per poll, as X4-date's (the O2 change hint replaces it, owed).
  Replay reads documents by X4-date's `(tenant, env, record_type, record_id, revision)` index, only for changed rows.
- Narrow: own-row fields only (kernel stock balances, relation paths, aggregates and time operands are named gaps);
  a condition nests at most 3 deep (`not`/`all`/`any` around `required`/`comparison`); no date-time or address operand;
  undocumented edges never fire (visible gaps, by the principle); provenance through executor side-writes; same-id
  two-company attribution (a twin is a gap); an archive and restore both hidden in undocumented writes.

## 10. X4C-review fix round (F1-F10)
- Closed by construction (forward replay, gaps never fire): F1 (§2), F2/F3 (§4 unexplained changes), F4 (§4 edge rule),
  F5 (§4 paging), F8 (§5: no undocumented edge reaches the commit; typed attribution variables).
- Fixed in place: F6 (§4 archive replay, §6 live check), F7 (§5 twin check in the attribution statement), F9 (§3 key),
  F10 (§3/§7 activation run).
- Owed as before (date base): N1 second half (a write recorded before the capture that commits after it), N2 (head-of-line
  paging). N3 reported to the orchestrator for X4-DATE-TRIGGERS.
