FIX
X4-DATE-TRIGGERS silent-harm read (rule 24.2). Tip 9198dede3, code 844457d65, base origin/main f3519b3eb. Read-only; by reading, nothing executed (no engine up).

BLOCKING (two, both small)

F1. Records last written by a non-generic writer never fire, silently. The record claims "every writer is covered".
  Mechanism: the anchor page arms only if a SUCCEEDED change document exists at exactly (record_type, record_id, r.revision)
  (0080 L295-301); otherwise the consumer stores status 'unarmed', reason 'no-source-write' (workflow-consumer.ts ~L650).
  Change documents are one per invocation (0006 UNIQUE tenant,env,invocation_id) and name ONE record. The generic writer
  names the record it wrote (module-runtime-interpreter.ts L2200-2204), but the capability executors insert or bump other
  company-owned rows under the same single document: open-item application lines (open-item-capability-executor.ts
  L1045-1064), settlement lines, stock-count lines, PO-approval records, posting-kernel rows.
  Scenario A: a customer adds a "follow-up date" to a type an executor creates and a rule "3 days before". Every such record
  is 'unarmed' for ever; no run, no skip row, nothing on a worklist.
  Scenario B: an invoice-like record has its due date set by a clerk; a settlement then bumps its revision as a side row of
  another document. If the registration is first derived (or re-derived: offset changed, trigger removed and restored,
  calendar declared) after that bump, there is no document at the current revision, so the overdue reminder never arms.
  ADR-0073 O2/B11 says admission refuses date fields written outside the generic writers; assertScheduleField
  (compiler/workflows.ts) does not. Fix either way: refuse at admission (B11), or take the latest SUCCEEDED document of the
  record at revision <= current; and correct the record's "every writer" sentence.

F2. One stored value can stop every workflow in the tenant. claimDateRegistrations runs inside the single claim
  transaction with no guard around derive + upsert; WorkflowWorker.poll skips execution.tick(scope) when claim throws.
  Scenario: a dateTime field holds 0001-01-01T00:00Z (the usual import "empty" sentinel) with any "before" offset: due is
  0000-12-31T..Z, PostgreSQL refuses year 0000 on the INSERT (instants are stored for 'past' rows too). Likewise a date
  9999-12-31 ("never") with "after N days": toISOString gives "+010000-..", not a valid timestamptz. The claim rolls back on
  every poll: no created/transitioned/receipt starts, no running run advances, no reminders, until someone edits that
  record. Operators see an AggregateError; users see nothing. Same shape if Intl rejects a calendar zone PostgreSQL accepts
  (zoneOffsetSeconds throws). Fix: resolve to 'unarmed'/'anchor.out-of-range' (bound the year, catch per row).

NOTES (no change asked before merge)
N1. Record IDs are unique per company, not per tenant (0070 comment), but the source-write lookup (0080 L298, L365, L447)
  has no company predicate: with one record ID in two companies, company A's run can carry company B's write as its
  event and trigger principal. Attribution only (execution never authorises with it); the run stays in A.
N2. "Pre-activation" is judged against the ACTIVE release's capture at derivation time. A value written while the worker
  lags or is down, whose instant passes before an unrelated publish, is derived past/pre-activation: missed, not late.
N3. The due queue (ORDER BY due_at LIMIT 64) never drops a registration the definer declines; unreachable while no hard delete exists.

CLEAN on the asked points
(1) Company: the definer re-reads the row with tenant, environment AND g.company_id under lock; the scope arm joins
  occurrence, registration and instance on company; search_path pinned on every definer; tenant/env only from GUCs.
(2) Exactly once: UNIQUE(tenant,env,registration_id) on occurrences, fired-is-frozen and fires-only-through-occurrence
  guards, one run per instance, disposition in the same transaction so the creation page never re-reads it. Edit races
  resolve to no fire then re-derive (registration lock, then FOR SHARE on the record). DST helper matches ADR-0083 A1.
(3) Table name and columns come only from the active release's storage target (lifecycle active, has legalEntity),
  quoted with %I; booking_projection reads only that release; the page returns id, company, anchor, archived, revision.
(5) Grants: nothing to north_star_runtime. Worker gets SELECT/INSERT/UPDATE on registrations plus EXECUTE on the two
  pages and the re-created scope function (same grantee as 0077). workflow_date_source is internal, not granted.
