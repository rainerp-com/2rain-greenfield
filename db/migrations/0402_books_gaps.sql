-- BOOKS-GAPS-1, point 1. A person turns a posted journal back on a day they name.
--
-- 0278 posts the reversal a journal named itself ("Reverse on"). Any other posted journal
-- had no way back but a second one typed by hand, which nothing tied to the first. Here
-- the person names the day, reads the exact opposite and confirms it, once.
--   * No new right: the journal's own Post, the ledger's `journal_post`, the same
--     single-use attested grant that Post and 0278 consume.
--   * No new way to write: the one writer mirrors the stored lines. Nothing the person
--     sends names an account or an amount; the day is theirs and is in the digest.
--   * Once: the row of `ledger_scheduled_reversals` (one for each entry, 0154) is made and
--     posted in this transaction; `ledger_entries_reversal_key` stays the last guard.
--   * A journal that named a day of its own keeps to it: that is 0278's press.
-- Two functions of 0278 are left as they are; the lines are read by the one below.

-- The posted journal behind a draft, and one digest of what turning it back would post.
CREATE FUNCTION north_star_internal.ledger_turn_back_plan(company uuid, entity text, draft_id uuid, on_day date,
  OUT original uuid, OUT entry_number bigint, OUT currency text, OUT posted_on date, OUT digest text) RETURNS record
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  SELECT x.entry_id, x.entry_number, x.currency_code, x.accounting_date INTO original, entry_number, currency, posted_on
    FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.entry_kind, x.source_type_id, x.record_id) =
          (t, e, company, 'manual', entity, draft_id);
  IF original IS NULL OR on_day IS NULL THEN RETURN; END IF;
  SELECT encode(sha256(convert_to(jsonb_build_array('turnBack', company, draft_id, original, to_char(on_day, 'YYYY-MM-DD'),
      currency, jsonb_agg(jsonb_build_array(l.line_number, l.account_id, CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,
        l.amount, l.dimension_set_id) ORDER BY l.line_number))::text, 'UTF8')), 'hex')
    INTO digest FROM platform.ledger_lines l
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, original); END $$;

-- What the person reads. NULL: this record is no posted journal of the company. The right
-- is that of the journal's Post (0154, 0278); who asks has read the journal and its lines
-- before (journal-turn-back.ts), and here once more where the release names those reads.
-- A cost member that this person may not read, or that is archived since, says "Not shown".
CREATE FUNCTION platform.ledger_turn_back_review(released uuid, operation text, company uuid, draft_id uuid, on_day date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  b record; p record; books platform.ledger_companies; named platform.ledger_scheduled_reversals; catalog jsonb; costs jsonb; dimensions jsonb;
  storage jsonb; source jsonb; kinds text[]; kind text; leg record; member jsonb; target_sql text; label text; labels jsonb;
  amount_text text; rows jsonb := '[]'; minor smallint; stored bigint; told jsonb; BEGIN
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
    IF NOT north_star_internal.ledger_may(company, source#>>'{headerRead,permissionId}', source#>>'{headerRead,resourceId}')
      OR NOT north_star_internal.ledger_may(company, source#>>'{lineRead,permissionId}', source#>>'{lineRead,resourceId}')
      THEN RAISE EXCEPTION 'ledger.unavailable'; END IF; END LOOP;
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND legal_entity_id = $3'
      ' AND %I = $4 AND %I IS NULL', b.header#>>'{optimisticRevision,column}', b.header->>'physicalTableName',
      b.header#>>'{recordIdentity,column}', b.header#>>'{archive,archivedAtColumn}')
    INTO stored USING t, e, company, draft_id;
  IF stored IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO p FROM north_star_internal.ledger_turn_back_plan(company, b.header->>'entityId', draft_id, on_day);
  IF p.original IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  told := jsonb_build_object('entryNumber', p.entry_number, 'postedOn', to_char(p.posted_on, 'YYYY-MM-DD'));
  SELECT r.* INTO named FROM platform.ledger_scheduled_reversals r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id) = (t, e, company, p.original);
  IF FOUND THEN
    RETURN told || jsonb_build_object('state', CASE named.state WHEN 'posted' THEN 'posted' ELSE 'named' END,
      'reverseOn', to_char(named.reverse_on, 'YYYY-MM-DD'))
      || CASE WHEN named.state = 'posted' THEN north_star_internal.ledger_reversal_posted_by(company, p.original, draft_id) ELSE '{}' END; END IF;
  SELECT c.minor_unit INTO STRICT minor FROM platform.ledger_currencies c WHERE c.currency_code = p.currency;
  SELECT coalesce(array_agg(DISTINCT m->>'dimensionId' ORDER BY m->>'dimensionId'), '{}') INTO kinds
    FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s
      ON (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
    CROSS JOIN jsonb_array_elements(s.members) m
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, p.original);
  FOR leg IN SELECT l.side, l.amount, a.account_code, a.label AS account_label, r.role_class, coalesce(s.members, '[]') AS members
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
    rows := rows || jsonb_build_array(jsonb_build_array(leg.account_code || ' ' || leg.account_label,
      CASE leg.side WHEN 'C' THEN amount_text ELSE '' END, CASE leg.side WHEN 'D' THEN amount_text ELSE '' END) || labels); END LOOP;
  RETURN told || jsonb_build_object('state', 'open', 'revision', stored, 'currency', p.currency, 'kinds', to_jsonb(kinds),
    'rows', rows, 'digest', p.digest, 'closedThrough', to_char(books.closed_through, 'YYYY-MM-DD'),
    'today', to_char(north_star_internal.ledger_business_day(company, north_star_internal.ledger_reversal_clock()), 'YYYY-MM-DD')); END $$;

-- What the journal's page says once it was turned back; NULL for everything else, also
-- for a person who may not post journals here (the same is asked by 0278's review).
CREATE FUNCTION platform.ledger_turned_back(released uuid, operation text, company uuid, draft_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.ledger_reversal_posted_by(company, x.entry_id, draft_id)
      || jsonb_build_object('state', 'posted', 'entryNumber', x.entry_number, 'reverseOn', to_char(r.reverse_on, 'YYYY-MM-DD'))
    FROM platform.ledger_entries x JOIN platform.ledger_scheduled_reversals r
      ON (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id) = (x.tenant_id, x.environment_id, x.company_id, x.entry_id)
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.entry_kind, x.record_id) = (north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), company, 'manual', draft_id)
      AND x.source_type_id = (SELECT b.header->>'entityId' FROM north_star_internal.ledger_document_binding(released, operation) b)
      AND r.state = 'posted'
      AND north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
$$;

-- The confirmed press. Locks as the journal's Post and 0278 take them: the grant, the
-- pointer, the policy, the journal, the company, then the writer's own.
CREATE FUNCTION platform.ledger_apply_turn_back(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  draft_id uuid; on_day date; invocation uuid; locked text; b record; company uuid; stored bigint; p record;
  held platform.ledger_scheduled_reversals; entry uuid; entry_no bigint; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object' OR (input->'arguments') - 'reversalDigest' - 'reverseOn' <> '{}'
     OR coalesce(input#>>'{arguments,reversalDigest}', '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  on_day := north_star_internal.ledger_civil_date(input#>>'{arguments,reverseOn}');
  IF on_day IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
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
  SELECT * INTO p FROM north_star_internal.ledger_turn_back_plan(company, b.header->>'entityId', draft_id, on_day);
  IF p.original IS NULL THEN RAISE EXCEPTION 'ledger.reversalUnscheduled'; END IF;
  SELECT r.* INTO held FROM platform.ledger_scheduled_reversals r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.original_entry_id) = (tenant, environment, company, p.original) FOR UPDATE;
  IF held.state = 'posted' THEN RAISE EXCEPTION 'ledger.reversalPosted'; END IF;
  IF held.state IS NOT NULL THEN RAISE EXCEPTION 'ledger.reversalNamed: %', to_char(held.reverse_on, 'YYYY-MM-DD'); END IF;
  IF p.digest IS DISTINCT FROM input#>>'{arguments,reversalDigest}' THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
  IF on_day < p.posted_on THEN RAISE EXCEPTION 'ledger.reversalBeforeEntry: %', to_char(p.posted_on, 'YYYY-MM-DD'); END IF;
  IF on_day > north_star_internal.ledger_business_day(company, north_star_internal.ledger_reversal_clock()) THEN
    RAISE EXCEPTION 'ledger.reversalNotDue'; END IF;
  INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id, currency_code, reverse_on, state)
    VALUES (tenant, environment, company, p.original, p.currency, on_day, 'due');
  entry := north_star_internal.ledger_write_entry(released, company, 'reversal',
    jsonb_build_object('civil', to_char(on_day, 'YYYY-MM-DD')), p.currency, NULL,
    jsonb_build_object('reversesEntryId', p.original), p.original);
  UPDATE platform.ledger_scheduled_reversals SET state = 'posted', reversal_entry_id = entry
    WHERE (tenant_id, environment_id, company_id, original_entry_id) = (tenant, environment, company, p.original);
  SELECT x.entry_number INTO entry_no FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.entry_id) = (tenant, environment, entry);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'reversalEntryNumber', 'old', NULL, 'new', entry_no::text))); END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_turn_back_plan(uuid,text,uuid,date),
  platform.ledger_turn_back_review(uuid,text,uuid,uuid,date), platform.ledger_turned_back(uuid,text,uuid,uuid),
  platform.ledger_apply_turn_back(uuid,uuid,bigint,text,uuid,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_turn_back_review(uuid,text,uuid,uuid,date), platform.ledger_turned_back(uuid,text,uuid,uuid),
  platform.ledger_apply_turn_back(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;

-- Point 2. The own cash and bank accounts money can go between, for who may post a
-- journal there (they can name each of them in one already). It tells no balance: only in
-- which currencies an account was used, so that two currencies are refused in words.
CREATE FUNCTION platform.ledger_own_money(released uuid, operation text, company uuid, currency text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  b record; books platform.ledger_companies; BEGIN
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released, operation);
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers ptr
      WHERE (ptr.tenant_id, ptr.environment_id, ptr.release_id) = (t, e, released))
    OR NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId' = operation
        AND north_star_internal.ledger_may(company, op->>'permissionId', b.header->>'entityId'))
    THEN RETURN NULL; END IF;
  SELECT * INTO books FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company);
  IF books.books_start IS NULL THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('booksStart', to_char(books.books_start, 'YYYY-MM-DD'), 'closedThrough', to_char(books.closed_through, 'YYYY-MM-DD'),
    'today', to_char(north_star_internal.ledger_business_day(company, statement_timestamp()), 'YYYY-MM-DD'),
    'places', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = currency),
    'accounts', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', a.account_code, 'label', a.label, 'holds',
          (SELECT coalesce(jsonb_agg(DISTINCT x.currency_code), '[]') FROM platform.ledger_balances x
            WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_id) = (t, e, company, a.account_id)))
        ORDER BY a.account_code), '[]')
      FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id) = (t, e, company, 'northstar.ledger:role.cash') AND a.active
        AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
          AND a.account_id IN (d.due_from_account_id, d.due_to_account_id)))); END $$;
REVOKE ALL ON FUNCTION platform.ledger_own_money(uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_own_money(uuid,text,uuid,text) TO north_star_runtime;

-- Point 3. Why a credit note that writes off what a customer owes is not issued or used;
-- NULL: it may be. 'right': it is a cost nobody billed, so it takes the ledger's journal
-- post beside the credit note's own right. 'taxed': sales tax stands on the invoice, or it
-- was carried in from another system and its type has sales tax: as the design says today
-- (`declares_tax`, from the executor), or since a paper of the type was issued with it. An
-- invoice that was carried in keeps no tax of its own (0155), so nobody can say.
CREATE FUNCTION platform.open_item_write_off_refusal(company uuid, entity text, records uuid[], declares_tax boolean) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal') THEN 'right'
    WHEN EXISTS (SELECT FROM unnest(records) AS one(id)
        WHERE EXISTS (SELECT FROM platform.document_tax_assessments a WHERE (a.tenant_id, a.environment_id, a.assessment_id) =
              (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
               north_star_internal.tax_live_assessment(company, entity, one.id)) AND a.tax_total <> 0)
          OR (north_star_internal.tax_live_assessment(company, entity, one.id) IS NULL
            AND (declares_tax IS NOT FALSE
              OR EXISTS (SELECT FROM platform.document_tax_assessments a WHERE (a.tenant_id, a.environment_id, a.document_entity_id) =
                (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), entity)))
            AND EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id, x.environment_id, x.company_id, x.entry_kind, x.source_type_id, x.record_id) =
              (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, 'opening', entity, one.id)))) THEN 'taxed' END
$$;
REVOKE ALL ON FUNCTION platform.open_item_write_off_refusal(uuid,text,uuid[],boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_write_off_refusal(uuid,text,uuid[],boolean) TO north_star_runtime;

-- Point 4. What stands open before a month is closed, as relations for the block that
-- lists any source (as 0378, 0387). Each asks its own gate once more; neither writes.

-- Lines of a bank account that stand on one side only: on a statement that is being
-- reconciled without a match, or in the books since the last completed statement (with
-- what that one carried over). An account no statement was ever completed for has every
-- line of the books here. The right is that of matching them.
CREATE FUNCTION north_star_internal.bank_source_not_matched(company uuid, released uuid, pinned_fence bigint, only_asks boolean)
RETURNS TABLE (row_id text, account text, stands text, day date, words text, amount numeric, currency text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  today date; BEGIN
  -- As the review of a match asks it (0378): the engine's right, or the tick of who prepares the month there.
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence, 'northstar.ledger:permission.bank_reconcile')
     AND NOT (north_star_internal.role_press_held('prepareMonth', company) AND EXISTS (SELECT FROM platform.active_release_pointers p
       WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence))) THEN
    IF only_asks THEN RETURN; END IF;
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  IF only_asks THEN RETURN QUERY SELECT 'may', NULL::text, NULL::text, NULL::date, NULL::text, NULL::numeric, NULL::text; RETURN; END IF;
  IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)
      AND c.books_start IS NOT NULL) THEN RETURN; END IF;
  today := north_star_internal.ledger_business_day(company, statement_timestamp());
  RETURN QUERY
    SELECT r.reconciliation_id || '/' || s.line_number, a.account_code || ' ' || a.label, 'statement', s.statement_date, s.description,
        round(s.amount / 10::numeric ^ u.minor_unit, u.minor_unit), r.currency_code
      FROM platform.bank_reconciliations r
      JOIN platform.bank_statement_lines s ON (s.tenant_id, s.environment_id, s.reconciliation_id) = (r.tenant_id, r.environment_id, r.reconciliation_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (r.tenant_id, r.environment_id, r.company_id, r.bank_account_id)
      JOIN platform.ledger_currencies u ON u.currency_code = r.currency_code
      WHERE (r.tenant_id, r.environment_id, r.company_id, r.state) = (t, e, company, 'open')
        AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line)
          = (t, e, r.reconciliation_id, s.line_number) AND m.live)
    UNION ALL
    SELECT x.entry_number || '/' || l.line_number, a.account_code || ' ' || a.label, 'books', x.accounting_date, 'Journal entry ' || x.entry_number,
        round(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END / 10::numeric ^ u.minor_unit, u.minor_unit), l.currency_code
      FROM platform.ledger_accounts a
      JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.account_id) = (a.tenant_id, a.environment_id, a.company_id, a.account_id)
      JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (l.tenant_id, l.environment_id, l.entry_id)
      JOIN platform.ledger_currencies u ON u.currency_code = l.currency_code
      LEFT JOIN LATERAL (SELECT p.* FROM platform.bank_reconciliations p
        WHERE (p.tenant_id, p.environment_id, p.company_id, p.bank_account_id, p.currency_code, p.state)
          = (t, e, company, a.account_id, l.currency_code, 'completed') ORDER BY p.period_end DESC LIMIT 1) prior ON true
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id) = (t, e, company, 'northstar.ledger:role.cash')
        AND x.accounting_date <= today
        AND (prior.reconciliation_id IS NULL OR x.accounting_date > prior.period_end
          OR EXISTS (SELECT FROM platform.bank_outstanding_items c
            WHERE (c.tenant_id, c.environment_id, c.reconciliation_id, c.completion, c.entry_id, c.entry_line)
              = (t, e, prior.reconciliation_id, prior.revision, l.entry_id, l.line_number)))
        AND NOT EXISTS (SELECT FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, company)
          AND a.account_id IN (d.due_from_account_id, d.due_to_account_id))
        AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m WHERE (m.tenant_id, m.environment_id, m.company_id, m.entry_id, m.entry_line)
          = (t, e, company, l.entry_id, l.line_number) AND m.live)
        -- Asked only of the few that can net each other: a voided deposit, a line that was taken back.
        AND NOT (l.entry_id IN (SELECT n.entry_id FROM platform.bank_deposits d CROSS JOIN LATERAL (VALUES (d.entry_id), (d.void_entry_id)) n(entry_id)
              WHERE (d.tenant_id, d.environment_id, d.company_id, d.state) = (t, e, company, 'voided') AND n.entry_id IS NOT NULL
            UNION ALL SELECT n.entry_id FROM platform.bank_line_posts p CROSS JOIN LATERAL (VALUES (p.entry_id), (p.reversal_entry_id)) n(entry_id)
              WHERE (p.tenant_id, p.environment_id, p.company_id) = (t, e, company) AND NOT p.live AND n.entry_id IS NOT NULL)
          AND north_star_internal.bank_entry_netted_as_of(company, l.entry_id, today)); END $$;

-- What stock is worth by its movements and by the books: the ledger's own reconciliation.
CREATE FUNCTION north_star_internal.stock_source_beside_books(company uuid, released uuid, pinned_fence bigint, epoch text)
RETURNS TABLE (row_id text, currency text, own numeric, books numeric, held numeric, difference numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); BEGIN
  IF t IS NULL OR NOT EXISTS (SELECT FROM north_star_internal.ledger_source_days(company, released, pinned_fence, epoch)) THEN
    RAISE EXCEPTION 'ledger.unavailable' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT s.currency_code, s.currency_code, round(s.fact_minor / 10::numeric ^ u.minor_unit, u.minor_unit),
      round(s.asset_minor / 10::numeric ^ u.minor_unit, u.minor_unit), round(s.held_minor / 10::numeric ^ u.minor_unit, u.minor_unit),
      round(s.difference / 10::numeric ^ u.minor_unit, u.minor_unit)
    FROM north_star_internal.stock_books_reconcile(company) s JOIN platform.ledger_currencies u ON u.currency_code = s.currency_code; END $$;
REVOKE ALL ON FUNCTION north_star_internal.bank_source_not_matched(uuid,uuid,bigint,boolean),
  north_star_internal.stock_source_beside_books(uuid,uuid,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.bank_source_not_matched(uuid,uuid,bigint,boolean),
  north_star_internal.stock_source_beside_books(uuid,uuid,bigint,text) TO north_star_module_runtime;
