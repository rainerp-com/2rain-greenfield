-- ACCOUNTING-WIRING-1: two review findings on BANK-RECONCILIATION-1 (0199).
--
-- F1: a deposit voided with a void date after a statement's period end made
-- that period impossible to complete. bank_entry_netted treated the deposit as
-- netted whatever the void's date, so the deposit left the period's open lines
-- while the books' balance at the period end still held it (the void is dated
-- later): the difference could never reach zero. A pair now nets only as of a
-- day on or after both its entries' dates (bank_entry_netted_as_of); for a
-- period that ends before the void, the voided deposit stays one of that
-- period's outstanding items as of its end and is carried like any other.
-- bank_open_lines is the same query with that one predicate changed.
--
-- F2: the month completes with exactly the outstanding items the person
-- confirmed. Completion now requires `expectedOutstandingCount` and
-- `expectedOutstandingTotal` (a decimal in the reconciliation's currency, or
-- minor units as a JSON number); when the items the completion would store
-- differ in count or total it is refused `bank.outstandingChanged` and nothing
-- is stored. platform.bank_completion_review is the read the Complete Task's
-- review step shows (the items, their count and total, the difference and the
-- unmatched statement lines), under the same read check as
-- bank_reconciliation_review (bank_may_read, reconcile permission).
--
-- No posting math changes; ledger_write_entry is not touched. No permission is
-- granted to any role. One GRANT: EXECUTE on platform.bank_completion_review to
-- north_star_runtime (as 0199 grants bank_reconciliation_review).

CREATE FUNCTION north_star_internal.bank_entry_netted_as_of(company uuid, entry uuid, as_of date) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.bank_deposits d
      JOIN platform.ledger_entries v ON (v.tenant_id, v.environment_id, v.entry_id) = (d.tenant_id, d.environment_id, d.void_entry_id)
      WHERE (d.tenant_id, d.environment_id, d.company_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), $1) AND d.state = 'voided' AND $2 IN (d.entry_id, d.void_entry_id)
        AND v.accounting_date <= $3)
    OR EXISTS (SELECT FROM platform.bank_line_posts p
      JOIN platform.ledger_entries v ON (v.tenant_id, v.environment_id, v.entry_id) = (p.tenant_id, p.environment_id, p.reversal_entry_id)
      WHERE (p.tenant_id, p.environment_id, p.company_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), $1) AND NOT p.live AND $2 IN (p.entry_id, p.reversal_entry_id)
        AND v.accounting_date <= $3)
$$;

CREATE OR REPLACE FUNCTION north_star_internal.bank_open_lines(r platform.bank_reconciliations)
RETURNS TABLE (entry_id uuid, line_number integer, amount bigint, entry_number bigint, accounting_date date, listed boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT j.entry_id, j.line_number, CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END, x.entry_number, x.accounting_date,
      CASE WHEN prior.reconciliation_id IS NULL THEN x.accounting_date >= r.period_start
        ELSE x.accounting_date > prior.period_end OR EXISTS (SELECT FROM platform.bank_outstanding_items c
          WHERE (c.tenant_id, c.environment_id, c.reconciliation_id, c.completion, c.entry_id, c.entry_line)
            = (prior.tenant_id, prior.environment_id, prior.reconciliation_id, prior.revision, j.entry_id, j.line_number)) END
    FROM platform.ledger_lines j JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
    LEFT JOIN LATERAL (SELECT p.* FROM platform.bank_reconciliations p
        WHERE (p.tenant_id, p.environment_id, p.company_id, p.bank_account_id, p.currency_code)
          = (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code)
          AND p.state = 'completed' AND p.period_end < r.period_start
        ORDER BY p.period_end DESC LIMIT 1) prior ON true
    WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code)
        = (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id, r.currency_code)
      AND x.accounting_date <= r.period_end
      AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
        WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id, m.entry_line)
          = (j.tenant_id, j.environment_id, j.company_id, j.entry_id, j.line_number) AND m.live)
      AND NOT north_star_internal.bank_entry_netted_as_of(r.company_id, j.entry_id, r.period_end)
$$;

DROP FUNCTION north_star_internal.bank_entry_netted(uuid, uuid);

-- The confirmed count and total (F2), read from the arguments: the count a
-- non-negative whole number (JSON number or digit text), the total minor units
-- (a JSON number) or a decimal text in the reconciliation's currency.
CREATE FUNCTION north_star_internal.bank_confirmed_outstanding(r platform.bank_reconciliations, args jsonb,
  OUT confirmed_count bigint, OUT confirmed_total bigint)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF coalesce(jsonb_typeof(args->'expectedOutstandingCount'), 'null') NOT IN ('number', 'string')
     OR coalesce(btrim(args->>'expectedOutstandingCount'), '') !~ '^[0-9]{1,6}$'
     OR coalesce(jsonb_typeof(args->'expectedOutstandingTotal'), 'null') NOT IN ('number', 'string') THEN
    RAISE EXCEPTION 'bank.outstandingConfirmationRequired'; END IF;
  confirmed_count := btrim(args->>'expectedOutstandingCount')::bigint;
  confirmed_total := north_star_internal.bank_minor(north_star_internal.bank_amount(args->'expectedOutstandingTotal',
    r.currency_code)); END $$;

-- Complete (0199) with the F2 confirmation; otherwise the same body.
CREATE OR REPLACE FUNCTION platform.bank_apply_complete(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb; head record; r platform.bank_reconciliations; figures jsonb; extra jsonb; items jsonb;
  confirmed record; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_complete',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','reconciliationRevision','bankAccountId','currency','outstanding',
      'expectedOutstandingCount','expectedOutstandingTotal']);
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'complete');
  extra := coalesce(args->'outstanding', '[]');
  IF jsonb_typeof(extra) <> 'array' OR jsonb_array_length(extra) > 500
     OR EXISTS (SELECT FROM jsonb_array_elements(extra) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'object'
       OR x - 'entryId' - 'lineNumber' <> '{}' OR jsonb_typeof(x->'lineNumber') IS DISTINCT FROM 'number'
       OR (x->>'lineNumber') !~ '^[1-9][0-9]{0,8}$'
       OR coalesce(x->>'entryId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR (SELECT count(DISTINCT (x->>'entryId', x->>'lineNumber')) FROM jsonb_array_elements(extra) x)
        <> jsonb_array_length(extra) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  r := north_star_internal.bank_open_reconciliation(head.company, args);
  IF r.state <> 'open' THEN RAISE EXCEPTION 'bank.reconciliationLocked'; END IF;
  PERFORM north_star_internal.bank_account(head.company, r.bank_account_id);
  items := north_star_internal.bank_outstanding(r, extra);
  figures := north_star_internal.bank_figures(r, items);
  IF (figures->>'unmatchedLines')::bigint > 0 THEN
    RAISE EXCEPTION 'bank.statementLinesUnmatched: %', figures->>'unmatchedLines'; END IF;
  IF (figures->>'difference')::bigint <> 0 THEN
    RAISE EXCEPTION 'bank.differenceNotZero: %', figures->>'difference'; END IF;
  SELECT * INTO confirmed FROM north_star_internal.bank_confirmed_outstanding(r, args);
  IF (figures->>'outstandingItems')::bigint <> confirmed.confirmed_count
     OR (figures->>'outstanding')::bigint <> confirmed.confirmed_total THEN
    RAISE EXCEPTION 'bank.outstandingChanged: %', (figures->>'outstandingItems') || ':' || (figures->>'outstanding'); END IF;
  UPDATE platform.bank_reconciliations x SET state = 'completed', completed_at = clock_timestamp(), revision = x.revision + 1
    WHERE (x.tenant_id, x.environment_id, x.reconciliation_id) = (t, e, r.reconciliation_id);
  INSERT INTO platform.bank_outstanding_items (tenant_id, environment_id, company_id, reconciliation_id, completion,
      entry_id, entry_line, amount)
    SELECT t, e, r.company_id, r.reconciliation_id, r.revision + 1, (i->>'entryId')::uuid, (i->>'lineNumber')::integer,
      (i->>'amount')::bigint FROM jsonb_array_elements(items) i;
  PERFORM north_star_internal.bank_event(r.company_id, r.reconciliation_id, 'complete', NULL, figures, head.invocation);
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact',
      'reconciliation', 'old', jsonb_build_object('state', 'open', 'revision', r.revision),
      'new', jsonb_build_object('state', 'completed', 'revision', r.revision + 1,
        'outstandingItems', jsonb_array_length(items)))))); END $$;

-- The Complete Task's review read (F2): the open reconciliation the step's
-- arguments name (bank account code, optional currency, optional older items
-- by entry number), resolved as the apply resolves them, and the outstanding
-- items a completion would store now, with their count, total, the difference
-- and the unmatched statement lines. NULL without the read check; a refusal by
-- name ({"refused": code}) when the arguments name nothing completable.
CREATE FUNCTION platform.bank_completion_review(company uuid, released uuid, pinned_fence bigint, arguments jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE args jsonb; r platform.bank_reconciliations; items jsonb; figures jsonb; BEGIN
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_reconcile') THEN
    RETURN NULL; END IF;
  IF jsonb_typeof(arguments) IS DISTINCT FROM 'object'
     OR arguments - 'bankAccountId' - 'currency' - 'outstanding' <> '{}' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  <<resolved>> BEGIN
    args := north_star_internal.bank_resolve(company, arguments, 'complete');
    -- Read, not locked: the apply locks and re-checks everything shown here.
    SELECT * INTO r FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.reconciliation_id::text, x.state)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company,
           args->>'reconciliationId', 'open');
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.reconciliationUnavailable'; END IF;
    items := north_star_internal.bank_outstanding(r, coalesce(args->'outstanding', '[]'));
  EXCEPTION WHEN raise_exception THEN
    RETURN jsonb_build_object('refused', split_part(SQLERRM, ':', 1)); END resolved;
  figures := north_star_internal.bank_figures(r, items);
  RETURN jsonb_build_object('reconciliationId', r.reconciliation_id, 'revision', r.revision, 'currency', r.currency_code,
    'minorUnit', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = r.currency_code),
    'periodStart', to_char(r.period_start, 'YYYY-MM-DD'), 'periodEnd', to_char(r.period_end, 'YYYY-MM-DD'),
    'items', items, 'outstandingItems', figures->'outstandingItems', 'outstanding', figures->'outstanding',
    'difference', figures->'difference', 'unmatchedLines', figures->'unmatchedLines'); END $$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY[
      'north_star_internal.bank_entry_netted_as_of(uuid,uuid,date)',
      'north_star_internal.bank_open_lines(platform.bank_reconciliations)',
      'north_star_internal.bank_confirmed_outstanding(platform.bank_reconciliations,jsonb)',
      'platform.bank_apply_complete(uuid,uuid,bigint,text,uuid,text,text,jsonb)',
      'platform.bank_completion_review(uuid,uuid,bigint,jsonb)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.bank_completion_review(uuid,uuid,bigint,jsonb) TO north_star_runtime;
