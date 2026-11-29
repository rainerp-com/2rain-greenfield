# X4-CONDITION-TRIGGERS: a workflow fires when a condition on a record turns true (design note)

Design only. Base: `packet/X4-DATE-TRIGGERS` at a996fb1c3 (unmerged; cited as **X4-date**). Gap X4, condition half
(owner ruling Q14: date first, then condition). Lessons kept: X4-review F1/F2/N1, X4-check 1-6, X4-check2 R1-R5,
X4-check3 (declared SavedDateTime values). Migration `0085` (provisional, renumbered at merge); reader rung = top + 1.

## 1. Member
`{kind:'conditionOnRecord', triggerVersion:'v1', recordTypeId, condition, rearm:'once'|'eachTimeTurnsTrue'}`;
event type `northstar.runtime:event.record-condition-true`. `condition` is a `ValidationPredicate`
(`canonical-model/src/formula-validation.ts`, node version v6: `required`, `comparison`, `not`, `all`, `any`).
- v1 operands: `literal` and `field` (`select: value | textLength`) on the record's OWN stored fields. `path`
  (relations) is refused at admission (named gap). The language has no "now", so truth is a pure function of
  (condition, stored row, pinned release contracts): re-evaluating the same revision always gives the same answer.
- Admission (pinned release): the type passes the company test of `workflowTriggerRecordTypes`; every field exists,
  is not retired and is not SECRET/SENSITIVE (a redacted value could never be replayed, §3); the comparison typing is
  the validation compiler's own (the same refusals a validation rule gets). The definition row stores `condition`
  and `rearm` in a `condition jsonb` column, appended to the digest and approval binding only when present (as 0084
  did for `schedule`), so earlier members keep their bytes.
- Truth is three-valued (`Truth`); `unknown` (a missing value) counts as NOT true. An edge is not-true -> true.
- Event: `{type, eventId, recordTypeId, recordId, legalEntityId, occurrenceKey, edgeGeneration, revision}`. No field
  values ride in it; the body reads them through a granted query.

## 2. Evaluation versus commit (the light read's question)
- The condition is evaluated by the scoped worker on the STORED row, read under READ COMMITTED after the writer's
  commit, never inside a writer. A value that rolled back was never visible, so it never fires. Nothing is added to
  a record writer (no hook, no trigger on a managed table: refused in 4b).
- One platform-owned state row per (tenant, env, company, workflow, record): `observed_revision`, `truth`,
  `edge_generation`, `status`, `source_document_id`, `observed_at`. The page returns (id, company, revision,
  archived, the condition's fields) for rows whose revision differs from `observed_revision`; the worker evaluates
  in TypeScript with `inspectValidation`, the one evaluator (no SQL copy that could drift).
- **Firing re-check (R4).** The firing definer locks the state row, then the record `FOR SHARE` (global order:
  registration before record), and proceeds only if the record's revision still equals the evaluated revision and it
  is not archived. Truth depends only on that revision's values, so revision equality proves the truth is current
  without re-evaluating in SQL. A mismatch declines; the next page re-derives.

## 3. Edges, exactly once, re-arm
- **Exactly once per edge.** Occurrence key (tenant, env, company, workflow, record, `edge_generation`). The occurrence
  reuses 0070/0084 (kind `condition`, `UNIQUE(tenant, env, condition_state_id, edge_generation)`), so disposition, start
  key, trigger scope, approval and Retry are unchanged: one run per edge.
- `once`: generation 0 only; after it fires, the state row is frozen (fired-is-frozen guard, as 0084).
- `eachTimeTurnsTrue`: an observed true -> not-true transition after a fire re-arms (generation + 1); the next
  not-true -> true fires that generation. Staying true across many writes fires nothing.
- **Meter, 500 then 1000.** The general form is a field compare, not a vocabulary: `reading >= nextServiceAt`, rearm
  `eachTimeTurnsTrue`. The run's body (or a clerk) moves `nextServiceAt` to 1000: false, re-armed; the reading reaches
  1000: generation 1 fires. A body that makes the condition true again is `self-caused` (the edge's source write has
  this workflow's run as causation) and skips, as X4-date; generation is a counter, not a loop bound, so the self-cause
  rule is the bound. A fixed literal (`reading >= 500`) fires once even with `eachTimeTurnsTrue` unless the reading
  falls back below 500: documented in the drafter line.
- **Gaps between observations (R1: never skip silently).** Between two observed revisions R0 < R1 other committed
  revisions may have existed (worker down, fast writes). Recommendation: replay them backwards from the stored row
  using SUCCEEDED, company-attributed change documents (old/new state of the condition's fields; a declared date-time
  compares its `instant`, X4-check3), evaluating each intermediate revision; an edge inside the gap fires (marked
  `.late`). When a revision in the gap has no document (an engine or executor write), values before it cannot be
  known: truth at R1 decides (not-true -> true fires; otherwise no fire), and the state row records
  `gap.unobservable` with the revision range, shown on the worklist. Never a silent drop. Open for the read: whether
  replay is worth its cost in v1, or `gap.unobservable` alone (sampled semantics, visible) is enough.

## 4. Every writer, company, failures
- **Every writer (F1).** Derived from the stored row, so a form, API, assistant, import, a workflow run's own write
  and a capability executor (open-item lines, settlement bumps, posting-kernel rows) all arm alike. Attribution is
  the SUCCEEDED, company-attributed change document at exactly the edge revision whose changes moved a condition
  field (R2: a same-value resave is no change); otherwise `engine write`: the workflow's automation principal, no
  source event (`workflow_instances_event_or_occurrence` already allows this). X4-check item 3 (same record id in
  two companies before the first poll) stays owed, with the same fallback.
- **Company.** Every lookup (page, state row, document, definer re-read, trigger scope) carries `company_id`; the
  definer reads the company from the stored row; tenant and env only from GUCs; tables only from the active
  release's storage target, quoted `%I`.
- **Per-row isolation (F2, X4-check 5, R5).** Each row is evaluated, stored and fired under its own savepoint. A value
  error (SQLSTATE class 22, an evaluator refusal on a stored value) is terminal for that row only: status
  `invalid/condition.value-refused`, revisited when its revision changes. Any other error rolls back to the savepoint,
  stays retry-eligible, is logged with its SQLSTATE and surfaced after commit (`WorkflowConditionRowDeferred`); a
  failure recording a refusal is rolled back again and both errors surface. The claim commits healthy rows and
  `execution.tick` always runs.
- **Activation.** The activation backfill stores current truth with no fire (activation never bursts). A record created
  after activation has prior truth not-true: true at creation fires. A changed condition (new digest) re-baselines
  state without firing; a removed trigger closes armed rows.

## 5. Cost
- The page reads only types a condition workflow subscribes, only the condition's fields, keyset-paged (limit 64,
  resumable cursor by record id), and stores `observed_revision` so an unchanged row is never re-evaluated. It is
  still an anti-join over the subscribed type's table on each poll, as X4-date's page is (owed there too). The
  replacement is the O2 change hint extended to every writer; until it exists this is the one scan, bounded per poll.
- Replay (§3) reads change documents by the 0084 index `(tenant, env, record_type, record_id, revision)`, only for
  rows with a gap, never a full document scan.
- Retry head-of-line (X4-check2 N3) applies here too: a `next_attempt_at` on the state row is proposed in this build.

## 6. Stays narrow / named gaps
- Own-row fields only: stock on hand kept by the inventory kernel is not a row field, so "stock below minimum" fires in
  v1 only where the item record stores the level. Kernel balances as operands are a later member version (an
  engine-fact-style declaration, s1b).
- No relation paths, no aggregates, no time operand ("unchanged for 3 days" is a date trigger on a stored date).
- Rule 12: the drafter lists each type's condition-eligible fields; eval cases: meter interval (field compare +
  `eachTimeTurnsTrue`), stock minimum, a relation path refused, a SECRET field refused, a hostile label.
- Expected-red candidates: rolled-back write fires nothing; executor write arms; one bad row never stalls; two
  companies, same id, run only in its own; second write while true fires nothing; re-arm fires generation 1 once;
  revision moved after evaluation declines; undocumented gap is recorded, not dropped.
