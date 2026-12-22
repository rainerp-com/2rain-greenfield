-- CLOSE-1 (GL-CLOSE-FX design section 6, design-read amendments 4-6; ACCOUNTING-
-- STATUS amendments 5, 9 and 10): close and reopen the books of a company.
--
-- The books lock stays the one closed-through date per company (lock position
-- 3, 0071) that every writer reads FOR SHARE; ledger_write_entry is not edited.
-- Two confirmation-class definers move it, each on the books-start pattern
-- (0074 ledger_apply_books_start): Close moves it strictly forward after the
-- checks below, Reopen strictly back with a typed reason. Every move is one
-- row of the boundary audit table, written in the same transaction, and the
-- column itself (a row trigger) refuses any move that is not the second half of
-- such a row: a third caller, the raw setter or an owner statement, cannot move
-- the date unaudited.
--
-- The audit table is the "boundary lock with reason" block: keyed by the
-- engine that owns a boundary and the boundary's name, so the stock lock
-- (Inventory's period lock, kept separate by ruling) can adopt reason and audit
-- later without a second table. A fiscal year has no stored state (amendment
-- 4): it is closed when closed_through reaches its last day, and "Close year"
-- is a close whose date is that day, recorded with span 'year'.
--
-- Coverage (amendment 5): Close calls the ONE generic "no journal entry" count,
-- platform.ledger_posting_coverage (ACCT-DOC-COVERAGE). It is not built here.
-- Until that function exists the call fails as undefined and Close refuses
-- ledger.closeCoverageUnknown, as it does for a refused or over-budget count.
-- Unknown coverage is never acknowledgeable. Known missing documents are the
-- exception set: Close refuses unless the person acknowledged its exact sha256
-- digest (D11), recomputed after the lock.
--
-- Bounded lock time: everything Close checks runs after it holds the company
-- row FOR UPDATE, so every writer that held it FOR SHARE has committed and the
-- next statement's snapshot sees it. The checks are capped scans (the count's
-- own 10,000-candidate budget; 50,000 journal lines for the projection check)
-- that refuse rather than wait.

CREATE TABLE platform.boundary_lock_events (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  event_id uuid NOT NULL DEFAULT gen_random_uuid(),
  owner_engine text NOT NULL CHECK (owner_engine ~ '^northstar\.[a-z][a-z0-9_]*$'),
  boundary text NOT NULL CHECK (boundary ~ '^[a-z][A-Za-z0-9]*$'),
  scope_id uuid NOT NULL,
  event_number bigint NOT NULL CHECK (event_number > 0),
  action text NOT NULL CHECK (action IN ('close','reopen')),
  span text NOT NULL CHECK (span IN ('period','year')),
  prior_through date CHECK (isfinite(prior_through)),
  new_through date NOT NULL CHECK (isfinite(new_through)),
  reason text CHECK (reason IS NULL OR (char_length(reason) BETWEEN 1 AND 500 AND btrim(reason) <> '')),
  snapshot_counter bigint NOT NULL CHECK (snapshot_counter >= 0),
  exception_count integer NOT NULL CHECK (exception_count >= 0),
  exceptions_digest text CHECK (exceptions_digest ~ '^[0-9a-f]{64}$'),
  -- The acknowledged exception set itself, one seek key per missing document.
  exceptions jsonb NOT NULL DEFAULT '[]',
  principal_id uuid NOT NULL,
  invocation_id uuid NOT NULL,
  transaction_id xid8 NOT NULL DEFAULT pg_current_xact_id(),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, event_id),
  UNIQUE (tenant_id, environment_id, owner_engine, boundary, scope_id, event_number),
  -- One move of one boundary per transaction.
  UNIQUE (tenant_id, environment_id, owner_engine, boundary, scope_id, transaction_id),
  CONSTRAINT boundary_lock_events_exceptions CHECK ((exception_count = 0) = (exceptions_digest IS NULL)),
  CONSTRAINT boundary_lock_events_exceptions_kept CHECK (jsonb_typeof(exceptions) = 'array'
    AND jsonb_array_length(exceptions) = exception_count),
  FOREIGN KEY (tenant_id, environment_id) REFERENCES platform.environments (tenant_id, id)
);
CREATE FUNCTION north_star_internal.boundary_lock_events_append_only() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'boundary.appendOnly'; END $$;
CREATE TRIGGER boundary_lock_events_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.boundary_lock_events
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.boundary_lock_events_append_only();
REVOKE ALL ON platform.boundary_lock_events FROM PUBLIC;
ALTER TABLE platform.boundary_lock_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.boundary_lock_events FORCE ROW LEVEL SECURITY;

-- No move without a record, on the column itself (review 8): any UPDATE of
-- closed_through, by the raw setter or by any owner statement, is refused
-- unless this transaction recorded a boundary event for this company from the
-- stored date to exactly the new one (I7). Owner fixtures that must reset the
-- date run with session_replication_role = replica, which no runtime role may set.
CREATE FUNCTION north_star_internal.ledger_closed_through_audited() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NEW.closed_through IS DISTINCT FROM OLD.closed_through AND (NEW.closed_through IS NULL
     OR NOT EXISTS (SELECT FROM platform.boundary_lock_events v
      WHERE (v.tenant_id, v.environment_id, v.owner_engine, v.boundary, v.scope_id, v.transaction_id) =
            (NEW.tenant_id, NEW.environment_id, 'northstar.ledger', 'closedThrough', NEW.company_id, pg_current_xact_id())
        AND v.prior_through IS NOT DISTINCT FROM OLD.closed_through AND v.new_through = NEW.closed_through)) THEN
    RAISE EXCEPTION 'ledger.closeUnaudited'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER ledger_companies_closed_through_audited BEFORE UPDATE OF closed_through ON platform.ledger_companies
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.ledger_closed_through_audited();

-- The raw setter keeps its lock and its signature; the trigger above decides.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_set_closed_through(company uuid, day date) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  PERFORM FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  UPDATE platform.ledger_companies SET closed_through = day
    WHERE (tenant_id, environment_id, company_id) = (t, e, company); END $$;

-- The ledger-owned access of a boundary operation: ledger_operation_access
-- (0074) with the operation's own ledger permission, so Close and Reopen are
-- separate grants and neither is books_configure.
CREATE FUNCTION north_star_internal.ledger_boundary_access(company uuid, released uuid, expected_fence bigint,
  permission text, OUT policy_epoch text, OUT revision bigint)
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id(); BEGIN
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (tenant, environment, released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  policy_epoch := platform.lock_current_policy_epoch(tenant, environment);
  IF NOT north_star_internal.ledger_may(company, permission, 'northstar.ledger:capability.books')
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  revision := north_star_internal.ledger_company_live(company, true);
  IF revision IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF; END $$;

-- What a close through `day` would find, from the window after the stored
-- date. Read-only; Close calls it after its FOR UPDATE, the review without.
--   coverage   'known', 'tooMany' (over 50 missing: too many to acknowledge
--              one by one) or 'unknown' (count missing, refused, over budget)
--   exceptions the missing documents of the count, one per row, by its seek key
--   digest     sha256 of the exception set (null when empty)
--   projection 'ok', 'mismatch' or 'tooLarge' (balances = lines per month)
--   reversalsDue scheduled reversals not posted whose day is on or before the
--              close date (review 1). REVERSE-1's obligation table is read by
--              name: absent, there are none; present, a renamed column fails
--              the read and Close with it. Every such row is written under
--              the company row FOR SHARE with a day after closed_through, so
--              the count after Close's FOR UPDATE is complete.
CREATE FUNCTION north_star_internal.ledger_close_findings(company uuid, released uuid, pinned_fence bigint,
  epoch text, prior date, books date, day date) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  from_day date := least(coalesce(prior + 1, books), day); coverage jsonb; known boolean := false;
  exceptions jsonb := '[]'; missing bigint := 0; projection text := 'ok'; scanned bigint;
  first_month date; last_month date; due bigint := 0; BEGIN
  -- The count by its name; absent until ACCT-DOC-COVERAGE lands, then unknown.
  coverage := NULL; BEGIN
    coverage := platform.ledger_posting_coverage(company, released, pinned_fence, epoch, from_day, day, NULL::jsonb, 50);
  EXCEPTION WHEN undefined_function THEN coverage := NULL; END;
  IF jsonb_typeof(coverage) = 'object' AND coverage->>'kind' = 'coverage'
     AND jsonb_typeof(coverage->'missing') = 'array' AND jsonb_typeof(coverage->'rows') = 'array' THEN
    SELECT coalesce(sum((m->>'count')::bigint), 0) INTO missing FROM jsonb_array_elements(coverage->'missing') m;
    SELECT coalesce(jsonb_agg(r->'seek' ORDER BY n), '[]') INTO exceptions
      FROM jsonb_array_elements(coverage->'rows') WITH ORDINALITY AS x(r, n);
    -- Every missing document is listed and bound, or the set is not known.
    known := missing = jsonb_array_length(exceptions) OR missing > 50; END IF;
  IF to_regclass('platform.ledger_scheduled_reversals') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM platform.ledger_scheduled_reversals r
      WHERE (r.tenant_id, r.environment_id, r.company_id) = ($1, $2, $3) AND r.state <> ''posted'' AND r.reverse_on <= $4'
      INTO due USING t, e, company, day; END IF;
  -- The first day of each month by date arithmetic (no cast: ledger date pin).
  first_month := from_day - (extract(day FROM from_day)::integer - 1);
  last_month := day - (extract(day FROM day)::integer - 1);
  SELECT count(*) INTO scanned FROM (SELECT FROM platform.ledger_entries x
      JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
        AND x.accounting_date >= first_month AND x.accounting_date < last_month + interval '1 month'
      LIMIT 50001) capped;
  IF scanned > 50000 THEN projection := 'tooLarge';
  ELSIF EXISTS (SELECT FROM (SELECT l.account_id, l.currency_code, x.accounting_date - (extract(day FROM x.accounting_date)::integer - 1) AS month,
          sum(l.amount) FILTER (WHERE l.side = 'D') AS debits, sum(l.amount) FILTER (WHERE l.side = 'C') AS credits
        FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
        WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)
          AND x.accounting_date >= first_month AND x.accounting_date < last_month + interval '1 month'
        GROUP BY 1, 2, 3) s
      FULL JOIN (SELECT b.account_id, b.currency_code, b.accounting_month AS month, b.debit_total, b.credit_total
        FROM platform.ledger_balances b
        WHERE (b.tenant_id, b.environment_id, b.company_id) = (t, e, company)
          AND b.accounting_month BETWEEN first_month AND last_month) p USING (account_id, currency_code, month)
      WHERE (coalesce(s.debits, 0), coalesce(s.credits, 0)) IS DISTINCT FROM
            (coalesce(p.debit_total, 0), coalesce(p.credit_total, 0))) THEN projection := 'mismatch'; END IF;
  RETURN jsonb_build_object('from', from_day, 'through', day,
    'coverage', CASE WHEN NOT known THEN 'unknown' WHEN missing > 50 THEN 'tooMany' ELSE 'known' END,
    'exceptionCount', CASE WHEN known THEN missing END,
    'exceptions', CASE WHEN known AND missing <= 50 THEN exceptions END,
    'digest', CASE WHEN known AND missing BETWEEN 1 AND 50 THEN
      encode(sha256(convert_to(jsonb_build_object('company', company, 'from', from_day, 'through', day,
        'exceptions', exceptions)::text, 'UTF8')), 'hex') END,
    'projection', projection, 'reversalsDue', due); END $$;

-- The direction of a move, the second guard of Close's and Reopen's own named
-- checks; it sits next to Close so one control can remove both (review 9).
ALTER TABLE platform.boundary_lock_events ADD CONSTRAINT boundary_lock_events_direction CHECK (
    (action = 'close' AND (prior_through IS NULL OR new_through > prior_through) AND reason IS NULL)
    OR (action = 'reopen' AND prior_through IS NOT NULL AND new_through < prior_through AND reason IS NOT NULL
      AND span = 'period'));

-- Close the books through a day, on the company's legal-entity record. The
-- arguments: `date`, `expectedPrior` (the books closed-through the person
-- expects to replace; empty when never closed), `span` ('period' or 'year';
-- empty is period) and `acknowledged` (the exception digest the person
-- reviewed; empty when there was none). Every refusal is by name.
CREATE FUNCTION platform.ledger_apply_books_close(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; day date; prior date; books date; span text; invocation uuid;
  locked text; stored bigint; today date; cal record; findings jsonb; counter bigint; number bigint; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object' OR args - 'date' - 'expectedPrior' - 'span' - 'acknowledged' <> '{}'
     OR jsonb_typeof(args->'date') IS DISTINCT FROM 'string'
     OR coalesce(jsonb_typeof(args->'expectedPrior'), 'null') NOT IN ('null', 'string')
     OR coalesce(jsonb_typeof(args->'span'), 'null') NOT IN ('null', 'string')
     OR coalesce(nullif(args->>'span', ''), 'period') NOT IN ('period', 'year')
     OR coalesce(jsonb_typeof(args->'acknowledged'), 'null') NOT IN ('null', 'string')
     OR coalesce(nullif(args->>'acknowledged', ''), repeat('0', 64)) !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  day := north_star_internal.ledger_civil_date(args->>'date');
  span := coalesce(nullif(args->>'span', ''), 'period');
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_books_close',
    released, expected_fence, operation, request_key, input, channel);
  SELECT a.policy_epoch, a.revision INTO locked, stored
    FROM north_star_internal.ledger_boundary_access(company, released, expected_fence,
      'northstar.ledger:permission.books_close') a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  -- Lock 3, FOR UPDATE: every writer holding it FOR SHARE has committed once
  -- this returns, and each statement below reads a snapshot taken after it.
  SELECT c.closed_through, c.books_start INTO prior, books FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company) FOR UPDATE;
  IF NOT FOUND OR books IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  IF to_char(prior, 'YYYY-MM-DD') IS DISTINCT FROM nullif(args->>'expectedPrior', '') THEN
    RAISE EXCEPTION 'ledger.closePriorChanged'; END IF;
  IF prior IS NOT NULL AND day <= prior THEN RAISE EXCEPTION 'ledger.closeNotForward'; END IF;
  IF day < books - 1 THEN RAISE EXCEPTION 'ledger.closeBeforeBooksStart'; END IF;
  today := north_star_internal.ledger_business_day(company, clock_timestamp());
  IF day >= today THEN RAISE EXCEPTION 'ledger.closeFuture'; END IF;
  IF span = 'year' THEN
    SELECT * INTO cal FROM north_star_internal.calendar_for_civil_day(tenant, environment, company, day);
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.calendarUnavailable'; END IF;
    IF north_star_internal.ledger_fiscal_start(day + 1, cal.fiscal_month) <> day + 1 THEN
      RAISE EXCEPTION 'ledger.closeNotYearEnd'; END IF; END IF;
  findings := north_star_internal.ledger_close_findings(company, released, expected_fence, policy_version, prior, books, day);
  IF findings->>'coverage' = 'tooMany' THEN RAISE EXCEPTION
    'ledger.closeExceptionsTooMany: % missing; a close acknowledges at most 50 (paging arrives with CLOSE-2)',
    findings->>'exceptionCount'; END IF;
  IF findings->>'coverage' <> 'known' THEN RAISE EXCEPTION 'ledger.closeCoverageUnknown'; END IF;
  IF findings->>'projection' = 'tooLarge' THEN RAISE EXCEPTION 'ledger.closeCheckTooLarge: over 50000 journal lines %',
    'in the months closed; a close checks at most 50000 (paging arrives with CLOSE-2)'; END IF;
  IF findings->>'projection' <> 'ok' THEN RAISE EXCEPTION 'ledger.closeProjectionMismatch'; END IF;
  IF (findings->>'reversalsDue')::bigint > 0 THEN RAISE EXCEPTION 'ledger.closeReversalDue: %',
    findings->>'reversalsDue'; END IF;
  IF (findings->>'digest') IS DISTINCT FROM nullif(args->>'acknowledged', '') THEN
    RAISE EXCEPTION 'ledger.closeExceptionsChanged: % missing, digest %', findings->>'exceptionCount',
      coalesce(findings->>'digest', 'none'); END IF;
  SELECT n.last_number INTO counter FROM platform.ledger_entry_counters n
    WHERE (n.tenant_id, n.environment_id, n.company_id) = (tenant, environment, company);
  SELECT coalesce(max(v.event_number), 0) + 1 INTO number FROM platform.boundary_lock_events v
    WHERE (v.tenant_id, v.environment_id, v.owner_engine, v.boundary, v.scope_id) =
          (tenant, environment, 'northstar.ledger', 'closedThrough', company);
  INSERT INTO platform.boundary_lock_events (tenant_id, environment_id, owner_engine, boundary, scope_id, event_number,
      action, span, prior_through, new_through, reason, snapshot_counter, exception_count, exceptions_digest,
      exceptions, principal_id, invocation_id)
    VALUES (tenant, environment, 'northstar.ledger', 'closedThrough', company, number, 'close', span, prior, day, NULL,
      coalesce(counter, 0), (findings->>'exceptionCount')::integer, findings->>'digest', findings->'exceptions',
      nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation);
  PERFORM north_star_internal.ledger_set_closed_through(company, day);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'closedThrough',
      'old', to_char(prior, 'YYYY-MM-DD'), 'new', to_char(day, 'YYYY-MM-DD')))); END $$;

-- Reopen the books to a day: `date` strictly before the stored closed-through,
-- `expectedPrior` the stored one, and a typed `reason`. Entries are untouched;
-- days after `date` accept postings again.
CREATE FUNCTION platform.ledger_apply_books_reopen(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; day date; prior date; reason text; invocation uuid; locked text;
  stored bigint; counter bigint; number bigint; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object' OR args - 'date' - 'expectedPrior' - 'reason' <> '{}'
     OR jsonb_typeof(args->'date') IS DISTINCT FROM 'string'
     OR coalesce(jsonb_typeof(args->'expectedPrior'), 'null') NOT IN ('null', 'string')
     OR coalesce(jsonb_typeof(args->'reason'), 'null') NOT IN ('null', 'string')
     OR char_length(coalesce(args->>'reason', '')) > 500 THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  day := north_star_internal.ledger_civil_date(args->>'date');
  reason := nullif(btrim(coalesce(args->>'reason', '')), '');
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_books_reopen',
    released, expected_fence, operation, request_key, input, channel);
  SELECT a.policy_epoch, a.revision INTO locked, stored
    FROM north_star_internal.ledger_boundary_access(company, released, expected_fence,
      'northstar.ledger:permission.books_reopen') a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  SELECT c.closed_through INTO prior FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  IF to_char(prior, 'YYYY-MM-DD') IS DISTINCT FROM nullif(args->>'expectedPrior', '') THEN
    RAISE EXCEPTION 'ledger.closePriorChanged'; END IF;
  IF reason IS NULL THEN RAISE EXCEPTION 'ledger.reopenReasonRequired'; END IF;
  IF prior IS NULL OR day >= prior THEN RAISE EXCEPTION 'ledger.reopenNotBack'; END IF;
  SELECT n.last_number INTO counter FROM platform.ledger_entry_counters n
    WHERE (n.tenant_id, n.environment_id, n.company_id) = (tenant, environment, company);
  SELECT coalesce(max(v.event_number), 0) + 1 INTO number FROM platform.boundary_lock_events v
    WHERE (v.tenant_id, v.environment_id, v.owner_engine, v.boundary, v.scope_id) =
          (tenant, environment, 'northstar.ledger', 'closedThrough', company);
  INSERT INTO platform.boundary_lock_events (tenant_id, environment_id, owner_engine, boundary, scope_id, event_number,
      action, span, prior_through, new_through, reason, snapshot_counter, exception_count, exceptions_digest,
      principal_id, invocation_id)
    VALUES (tenant, environment, 'northstar.ledger', 'closedThrough', company, number, 'reopen', 'period', prior, day,
      reason, coalesce(counter, 0), 0, NULL, nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation);
  PERFORM north_star_internal.ledger_set_closed_through(company, day);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'closedThrough',
      'old', to_char(prior, 'YYYY-MM-DD'), 'new', to_char(day, 'YYYY-MM-DD')))); END $$;

-- The close review (read-only): what Close would check through `through`,
-- under the journal read grant, for the person or the assistant before they
-- confirm: the stored dates, today, the fiscal year closed through, the
-- coverage findings and the exception digest to acknowledge. Null when the
-- reader may not read this company's books or they have not started.
CREATE FUNCTION platform.ledger_close_review(company uuid, released uuid, pinned_fence bigint, epoch text, through date)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  prior date; books date; cal record; year_closed date; BEGIN
  IF through IS NULL OR NOT isfinite(through)
     OR platform.ledger_report_access(company, released, pinned_fence, epoch) IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT c.closed_through, c.books_start INTO prior, books FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  IF books IS NULL THEN RETURN NULL; END IF;
  IF prior IS NOT NULL THEN
    SELECT * INTO cal FROM north_star_internal.calendar_for_civil_day(t, e, company, prior);
    IF FOUND THEN year_closed := north_star_internal.ledger_fiscal_start(prior + 1, cal.fiscal_month) - 1; END IF; END IF;
  RETURN jsonb_build_object('company', company, 'booksStart', books, 'closedThrough', prior,
    'fiscalYearClosedThrough', year_closed,
    'today', north_star_internal.ledger_business_day(company, clock_timestamp()),
    'findings', CASE WHEN prior IS NULL OR through > prior THEN
      north_star_internal.ledger_close_findings(company, released, pinned_fence, epoch, prior, books, through) END); END $$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.boundary_lock_events_append_only()',
      'north_star_internal.ledger_closed_through_audited()',
      'north_star_internal.ledger_boundary_access(uuid,uuid,bigint,text)',
      'north_star_internal.ledger_close_findings(uuid,uuid,bigint,text,date,date,date)',
      'platform.ledger_apply_books_close(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.ledger_apply_books_reopen(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.ledger_close_review(uuid,uuid,bigint,text,date)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.ledger_apply_books_close(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_books_reopen(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_close_review(uuid,uuid,bigint,text,date) TO north_star_runtime;
