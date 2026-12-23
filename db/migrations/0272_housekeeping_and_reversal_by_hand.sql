-- SIGNIN-CARE-1. Two things, neither of which acts by itself.
--
-- 1. The way by hand for a journal that is to be reversed on a date. 0154 let one
--    caller post a due reversal: the workflow worker, which a signed-in deployment
--    does not run for this. The obligation then stayed due for ever and 0152 refused
--    to close the month (`ledger.closeReversalDue`). A person who may post the journal
--    may now confirm its exact mirror, once, from the day on.
--      * No new right. The same operation (the journal's own Post), the same capability
--        and ledger permission (`journal_post`), the same single-use attested grant.
--      * No new way to write. The one writer posts it from the stored obligation, dated
--        the stored day; nothing the person sends names an account, an amount or a date.
--      * Once. The obligation row is locked, so a person and the worker, or two people,
--        cannot both post it; `ledger_entries_reversal_key` stays the last guard.
--    ledger_reversals_due names the journals a close is refused for.
--
-- 2. Booking timers of ONE environment. 0088's sweep reaches every tenant; a staff
--    worker serves one company's realm. booking_due_count only counts. Both are for the
--    workflow worker, which may already sweep every environment: nothing is widened.
--    No caller runs them unless the deployment names them (STAFF_WORKER_HOUSEKEEPING).
--
-- No table, column, permission, role or grant row is added, and no function replaced.

-- The mirror of one posted journal still to be reversed: what the writer will post.
-- NULL when the journal has no reversal left to post. The digest binds the entry, the
-- day and every line the person read. Lines never change (append-only), so it moves
-- only if the obligation belongs to something else.
CREATE FUNCTION north_star_internal.ledger_reversal_plan(company uuid, entity text, draft_id uuid,
  OUT original uuid, OUT entry_number bigint, OUT currency text, OUT reverse_on date, OUT state text, OUT held_reason text,
  OUT digest text) RETURNS record
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  SELECT x.entry_id, x.entry_number, x.currency_code, r.reverse_on, r.state, r.held_reason
    INTO original, entry_number, currency, reverse_on, state, held_reason
    FROM platform.ledger_entries x JOIN platform.ledger_scheduled_reversals r
      ON (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id) = (x.tenant_id, x.environment_id, x.company_id, x.entry_id)
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.entry_kind, x.source_type_id, x.record_id) =
          (t, e, company, 'manual', entity, draft_id);
  IF original IS NULL THEN RETURN; END IF;
  SELECT encode(sha256(convert_to(jsonb_build_array('reversal', company, draft_id, original, to_char(reverse_on, 'YYYY-MM-DD'),
      currency, jsonb_agg(jsonb_build_array(l.line_number, l.account_id, CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,
        l.amount, l.dimension_set_id) ORDER BY l.line_number))::text, 'UTF8')), 'hex')
    INTO digest FROM platform.ledger_lines l
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, original); END $$;

-- What the person reads before confirming, and whether the day has come. Authority as
-- the journal's own posting review (0154 ledger_manual_plan): the live release, the
-- ledger's journal_post, the operation's permission, and the reads of the journal and
-- its lines. A cost member this person may not read, or that is archived since, reads
-- "Not shown": it is on the mirror all the same, so it is never left out silently.
CREATE FUNCTION platform.ledger_reversal_review(released uuid, operation text, company uuid, draft_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  b record; p record; catalog jsonb; costs jsonb; dimensions jsonb; storage jsonb; source jsonb; sources integer := 0;
  kinds text[]; kind text; leg record; member jsonb; target_sql text; label text; labels jsonb; amount_text text;
  rows jsonb := '[]'; minor smallint; stored bigint; BEGIN
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released, operation);
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers ptr
      WHERE (ptr.tenant_id, ptr.environment_id, ptr.release_id) = (t, e, released))
    OR NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId' = operation
        AND north_star_internal.ledger_may(company, op->>'permissionId', b.header->>'entityId'))
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  catalog := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog');
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  costs := catalog->'ledgerCostObjects'; dimensions := catalog->'ledgerDimensions';
  FOR source IN SELECT v FROM (SELECT jsonb_array_elements(coalesce(costs->'sources', '[]')) AS v
      UNION ALL SELECT jsonb_array_elements(coalesce(dimensions->'sources', '[]'))) s WHERE v->>'operationId' = operation LOOP
    sources := sources + 1;
    IF NOT north_star_internal.ledger_may(company, source#>>'{headerRead,permissionId}', source#>>'{headerRead,resourceId}')
      OR NOT north_star_internal.ledger_may(company, source#>>'{lineRead,permissionId}', source#>>'{lineRead,resourceId}')
      THEN RAISE EXCEPTION 'ledger.unavailable'; END IF; END LOOP;
  IF sources = 0 THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND legal_entity_id = $3'
      ' AND %I = $4 AND %I IS NULL', b.header#>>'{optimisticRevision,column}', b.header->>'physicalTableName',
      b.header#>>'{recordIdentity,column}', b.header#>>'{archive,archivedAtColumn}')
    INTO stored USING t, e, company, draft_id;
  IF stored IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO p FROM north_star_internal.ledger_reversal_plan(company, b.header->>'entityId', draft_id);
  IF p.original IS NULL OR p.state = 'posted' THEN RETURN NULL; END IF;
  SELECT c.minor_unit INTO STRICT minor FROM platform.ledger_currencies c WHERE c.currency_code = p.currency;
  SELECT coalesce(array_agg(DISTINCT m->>'dimensionId' ORDER BY m->>'dimensionId'), '{}') INTO kinds
    FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s
      ON (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
    CROSS JOIN jsonb_array_elements(s.members) m
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, p.original);
  FOR leg IN SELECT l.side, l.amount, a.account_code, r.role_class, coalesce(s.members, '[]') AS members
      FROM platform.ledger_lines l
      JOIN platform.ledger_accounts a USING (tenant_id, environment_id, company_id, account_id)
      JOIN platform.ledger_core_roles r ON r.role_id = l.role_id
      LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
      WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, p.original)
      ORDER BY l.line_number LOOP
    labels := '[]';
    FOREACH kind IN ARRAY kinds LOOP
      SELECT m INTO member FROM jsonb_array_elements(leg.members) m WHERE m->>'dimensionId' = kind;
      IF member IS NULL THEN label := CASE WHEN leg.role_class IN ('income','expense') THEN 'Unassigned' ELSE '' END;
      ELSE
        label := NULL;
        target_sql := CASE WHEN kind = 'costObject'
          THEN north_star_internal.ledger_cost_target_sql(costs, storage, company, member->>'entityId')
          ELSE north_star_internal.ledger_dimension_target_sql(dimensions, storage, company, kind, member->>'entityId') END;
        IF target_sql IS NOT NULL THEN EXECUTE target_sql INTO label USING t, e, company, (member->>'recordId')::uuid; END IF;
        label := coalesce(label, 'Not shown'); END IF;
      labels := labels || to_jsonb(label); END LOOP;
    amount_text := round(leg.amount::numeric / power(10::numeric, minor), minor)::text;
    -- The mirror: what was a debit is a credit.
    rows := rows || jsonb_build_array(jsonb_build_array(leg.account_code,
      CASE leg.side WHEN 'C' THEN amount_text ELSE '' END, CASE leg.side WHEN 'D' THEN amount_text ELSE '' END) || labels); END LOOP;
  RETURN jsonb_build_object('revision', stored, 'entryNumber', p.entry_number, 'currency', p.currency,
    'reverseOn', to_char(p.reverse_on, 'YYYY-MM-DD'), 'heldReason', p.held_reason, 'kinds', to_jsonb(kinds), 'rows', rows,
    'reversalDigest', p.digest,
    'due', p.reverse_on <= north_star_internal.ledger_business_day(company, north_star_internal.ledger_reversal_clock())); END $$;

-- The confirmed press. Locks in the order of the journal's own Post (0154), then the
-- obligation, as the worker takes it, then the writer's. The clock is the worker's.
CREATE FUNCTION platform.ledger_apply_reversal_post(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  draft_id uuid; invocation uuid; locked text; b record; company uuid; stored bigint; p record; due platform.ledger_scheduled_reversals;
  entry uuid; entry_no bigint; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object' OR (input->'arguments') - 'reversalDigest' <> '{}'
     OR coalesce(input#>>'{arguments,reversalDigest}', '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  draft_id := (input->>'recordId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.general_ledger',
    released, expected_fence, operation, request_key, input, channel);
  PERFORM FROM platform.active_release_pointers x
    WHERE (x.tenant_id, x.environment_id, x.release_id, x.fence) = (tenant, environment, released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(tenant, environment);
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released, operation);
  EXECUTE format('SELECT legal_entity_id, %I FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2'
      ' AND %I = $3 AND %I IS NULL FOR NO KEY UPDATE', b.header#>>'{optimisticRevision,column}', b.header->>'physicalTableName',
      b.header#>>'{recordIdentity,column}', b.header#>>'{archive,archivedAtColumn}')
    INTO company, stored USING tenant, environment, draft_id;
  IF company IS NULL
     OR NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
     OR north_star_internal.ledger_company_live(company, true) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  SELECT * INTO p FROM north_star_internal.ledger_reversal_plan(company, b.header->>'entityId', draft_id);
  IF p.original IS NULL THEN RAISE EXCEPTION 'ledger.reversalUnscheduled'; END IF;
  SELECT r.* INTO due FROM platform.ledger_scheduled_reversals r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id) = (tenant, environment, company, p.original) FOR UPDATE;
  IF due.state = 'posted' THEN RAISE EXCEPTION 'ledger.reversalPosted'; END IF;
  IF p.digest IS DISTINCT FROM input#>>'{arguments,reversalDigest}' THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
  IF due.reverse_on > north_star_internal.ledger_business_day(company, north_star_internal.ledger_reversal_clock()) THEN
    RAISE EXCEPTION 'ledger.reversalNotDue'; END IF;
  entry := north_star_internal.ledger_write_entry(released, company, 'reversal',
    jsonb_build_object('civil', to_char(due.reverse_on, 'YYYY-MM-DD')), due.currency_code, NULL,
    jsonb_build_object('reversesEntryId', due.original_entry_id), due.original_entry_id);
  UPDATE platform.ledger_scheduled_reversals SET state = 'posted', held_reason = NULL, retry_after = NULL,
      last_error = NULL, last_error_at = NULL, reversal_entry_id = entry
    WHERE (tenant_id, environment_id, company_id, original_entry_id) = (tenant, environment, company, due.original_entry_id);
  SELECT x.entry_number INTO entry_no FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.entry_id) = (tenant, environment, entry);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'reversalEntryNumber', 'old', NULL, 'new', entry_no::text))); END $$;

-- The journals whose reversal is not in the books though its day is on or before
-- `through`: what `ledger.closeReversalDue` counted, by name, under the journal read
-- that Close itself needs. At most twenty are listed; `total` counts them all.
CREATE FUNCTION platform.ledger_reversals_due(company uuid, through date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF through IS NULL OR NOT north_star_internal.ledger_may_read(company) THEN RAISE EXCEPTION 'ledger.readUnavailable'; END IF;
  RETURN (SELECT jsonb_build_object('total', count(*), 'journals', coalesce(jsonb_agg(jsonb_build_object(
      'entryNumber', d.entry_number, 'reverseOn', to_char(d.reverse_on, 'YYYY-MM-DD'), 'entityId', d.source_type_id,
      'recordId', d.record_id) ORDER BY d.n) FILTER (WHERE d.n <= 20), '[]'))
    FROM (SELECT x.entry_number, r.reverse_on, x.source_type_id, x.record_id,
        row_number() OVER (ORDER BY r.reverse_on, x.entry_number) AS n
      FROM platform.ledger_scheduled_reversals r JOIN platform.ledger_entries x
        ON (x.tenant_id, x.environment_id, x.company_id, x.entry_id) = (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id)
      WHERE (r.tenant_id, r.environment_id, r.company_id) = (t, e, company) AND r.state <> 'posted' AND r.reverse_on <= through) d); END $$;

-- ---- Booking timers of the caller's own environment ----

-- How many bookings the first pass would end. Reads only; nothing is locked.
CREATE FUNCTION platform.booking_due_count() RETURNS bigint
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'booking.scopeRequired'; END IF;
  RETURN (SELECT count(*) FROM platform.booking_commitments b JOIN platform.booking_resources d USING (resource_key)
    WHERE (b.tenant_id, b.environment_id) = (t, e) AND (d.tenant_id, d.environment_id) = (t, e) AND b.parent_id IS NULL AND
      ((b.state='hold' AND b.deadline<=greatest(d.decision_floor,north_star_internal.booking_now())) OR
       (b.state='confirmed' AND upper(b.agreed_interval)<=greatest(d.decision_floor,north_star_internal.booking_now())))); END $$;

-- 0088's booking_sweep_due with one difference: only diaries of this environment.
CREATE FUNCTION north_star_internal.booking_sweep_environment(max_resources integer) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  diary platform.booking_resources; decision timestamptz; due platform.booking_commitments;
  processed integer := 0; BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'booking.scopeRequired'; END IF;
  IF max_resources IS NULL OR max_resources NOT BETWEEN 1 AND 128 THEN RAISE EXCEPTION 'booking.invalidLimit'; END IF;
  FOR diary IN SELECT d.* FROM platform.booking_resources d WHERE (d.tenant_id,d.environment_id)=(t,e) AND EXISTS
    (SELECT FROM platform.booking_commitments b WHERE b.resource_key=d.resource_key AND b.parent_id IS NULL AND
      ((b.state='hold' AND b.deadline<=greatest(d.decision_floor,north_star_internal.booking_now())) OR
       (b.state='confirmed' AND upper(b.agreed_interval)<=greatest(d.decision_floor,north_star_internal.booking_now()))))
    ORDER BY d.resource_key LIMIT max_resources FOR UPDATE SKIP LOCKED LOOP
    decision := greatest(diary.decision_floor,north_star_internal.booking_now());
    FOR due IN SELECT * FROM platform.booking_commitments WHERE resource_key=diary.resource_key AND parent_id IS NULL AND
      ((state='hold' AND deadline<=decision) OR (state='confirmed' AND upper(agreed_interval)<=decision))
      ORDER BY owner_key,booking_id LOOP BEGIN
        PERFORM FROM platform.booking_owner_cursors WHERE owner_key=due.owner_key FOR UPDATE NOWAIT;
        PERFORM north_star_internal.booking_finalize_due(due,decision);
      EXCEPTION WHEN lock_not_available THEN CONTINUE;
        WHEN unique_violation THEN RAISE WARNING 'booking.timerConflict for booking %',due.booking_id; END; END LOOP;
    UPDATE platform.booking_resources SET decision_floor=greatest(decision_floor,decision) WHERE resource_key=diary.resource_key;
    processed := processed+1; END LOOP;
  RETURN processed; END $$;
CREATE FUNCTION platform.booking_sweep_environment(max_resources integer) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE prior numeric := north_star_internal.booking_module_writes(); answer integer; BEGIN
  answer := north_star_internal.booking_sweep_environment(max_resources);
  IF north_star_internal.booking_module_writes() <> prior THEN RAISE EXCEPTION 'booking.unexpectedModuleWrite'; END IF;
  RETURN answer; END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_reversal_plan(uuid,text,uuid),
  platform.ledger_reversal_review(uuid,text,uuid,uuid),
  platform.ledger_apply_reversal_post(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_reversals_due(uuid,date),
  platform.booking_due_count(), north_star_internal.booking_sweep_environment(integer),
  platform.booking_sweep_environment(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_reversal_review(uuid,text,uuid,uuid),
  platform.ledger_apply_reversal_post(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_reversals_due(uuid,date) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.booking_due_count(), platform.booking_sweep_environment(integer) TO north_star_workflow_worker;
