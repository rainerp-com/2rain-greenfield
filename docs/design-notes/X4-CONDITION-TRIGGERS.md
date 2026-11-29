# X4-CONDITION-TRIGGERS: a workflow fires when a condition on a record turns true (design note)

Revised to the ruled shape (read `reads/X4C-read.md`, LEAD-C rulings A1-A8, 2026-11-29). Base: `packet/X4-DATE-TRIGGERS`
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
- Truth is three-valued; `unknown` counts as not-true. An edge is a committed not-true -> true step.

## 2. Committed values only (A1)
- Evaluation is in the READ COMMITTED scoped worker, on stored rows and SUCCEEDED change documents only. A rolled-back
  write has neither, so it yields no edge. No hook, trigger or evaluator inside a record writer.
- Replay uses a document's values only when they were its transaction's FINAL values: change documents gain
  `writer_xid xid8 DEFAULT pg_current_xact_id()`; a document whose next revision is written by a document of the same
  transaction is an intermediate state (one transaction writes 501, then commits 499: only 499 is observed). A document
  followed by an undocumented revision of different truth has unproven finality and is treated as hidden (§4).
- One evaluator: `inspectValidation` in TypeScript. SQL never re-implements the predicate.

## 3. State row, cursor and edge revision (A2, A3)
`platform.workflow_condition_states`, one per (tenant, env, company, workflow, record): `cursor_revision`,
`cursor_operands` (the stored operand values at the cursor), `cursor_truth`, `edge_revision` (the latest edge),
`next_generation`, `condition_digest`, `status` (`watching`, `fired` = frozen for `once`, `closed`), release, fence.
- The page returns rows whose revision OR stored operands differ from the cursor (A3), or that have no state row.
- A3, compared, not proved: the storage backfill (`module-storage-materializer.ts` ~L1004) fills a NULL column without a
  revision bump, so revision equality alone proves nothing. Operands are compared while paging and under the lock. An
  operand change at an unchanged revision is baselined with no fire (a backfill belongs to an activation, which never
  bursts) and persisted as a visible `gap.unrevisioned` row.

## 4. Ascending replay (A2, A4)
For one row, from cursor `c` to stored revision `n`, with the company-proven (no twin) SUCCEEDED documents in `(c, n]`:
- forward from `cursor_operands` through each final document's `newState`; backward from the stored row through each
  document's `oldState`; both must agree where they overlap, else the whole span is one gap.
- the known revisions, ascending, give a truth sequence. Every documented not-true -> true step is an edge at its own
  revision: `eachTimeTurnsTrue` owes one generation per edge (r10 false, r11 true, r12 false, r13 true: generations 0
  and 1 at r11 and r13); `once` owes only generation 0, then the row is frozen.
- one undocumented revision between known neighbours is a fully known step (values before and after are known).
- two or more consecutive unknown revisions hide values: a `gap.unobservable` row (company, record, revision range) is
  persisted; later polls never erase it. Known endpoints false -> true still prove one rise: it fires once, at the
  upper endpoint, attributed as an engine write. Exactly-once for edges no document records is a named gap.

## 5. Locked commit (A2, A5)
`platform.workflow_condition_commit(...)` (definer): locks the state row and requires the cursor the worker replayed
from; then locks the record `FOR SHARE` in its stored company and requires revision `n`, the evaluated operands and not
archived (the pinned condition is re-checked through its operands at `n`: same values, same truth, one evaluator).
Then, in separate statements under that lock, for each edge it reads attribution and inserts the occurrence; it writes
gaps and advances the cursor. The worker writes dispositions, skips and instances in the same transaction. If a newer
revision won the lock, nothing is written and the next poll replays from the unchanged cursor.
- Occurrence: kind `condition` in 0070's table, `UNIQUE(tenant, env, condition_state_id, edge_generation)`. Disposition,
  start key, trigger scope, approval and Retry are 0070's: one run per edge.
- Attribution frozen per occurrence (A5): the company-proven document AT the edge revision, read under the record lock;
  its id, event and principal are stored on the occurrence. Alice crosses at r11, Bob resaves at r12, Carol crosses at
  r13: Retry of generation 0 still names Alice. No document, or an ambiguous company twin: the automation principal,
  no source event (`workflow_instances_event_or_occurrence`).

## 6. Loop bound (A6)
- A documented edge carries its write's causation (the invocation's causing run, its instance and depth): the existing
  `recordStartSkip` applies, `self-caused` and depth > 3 start nothing, recorded as start skips.
- A repeat edge (generation >= 1) with no document cannot be traced to its cause (an executor side-write restoring the
  condition): it is a visible start skip `untraceable-repeat`, never a silent re-fire loop. Generation 0 fires as X4-date's
  engine write does. Provenance through executor side-writes is owed.

## 7. Activation baseline (A7)
- A row with no state (or a new condition digest, or a trigger that came back) is baselined at the activation instant
  (`workflow_activation_watermarks.captured_at`): backward replay through documents committed after it. A document at or
  before activation, or a creation after it, anchors the baseline; edges after the anchor are replayed and fire.
  So a meter at 501 before activation stays quiet; 499 -> 501 by a clerk after activation, before the first poll, fires once.
- An undocumented revision before the anchor is found leaves the baseline unproven: no fire, and if the condition is true
  at that point a visible `gap.activation-unproven` row is persisted. Activation never bursts.
- A removed trigger closes its rows; a changed condition digest re-baselines.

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
  exactly-once for undocumented hidden edges; provenance through executor side-writes; same-id two-company attribution.
