-- X2: seal the locked header's move to the same trust event as its journal entry.
CREATE OR REPLACE FUNCTION platform.ledger_apply_document_post(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  draft_id uuid; invocation uuid; locked text; b record; company uuid; doc record; minor smallint;
  line jsonb; account uuid; side text; lines jsonb := '[]'; entry uuid; entry_no bigint; changed integer;
  violated text;
  state_col text; revision_col text; archived_col text; identity_col text; parent_col text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR (input ? 'arguments' AND input->'arguments' <> '{}') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  draft_id := (input->>'recordId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.general_ledger',
    released, expected_fence, operation, request_key, input, channel);
  -- Lock 1 and 2: the pointer and the policy epoch.
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (tenant, environment, released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(tenant, environment);
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released, operation);
  identity_col := b.header#>>'{recordIdentity,column}';
  revision_col := b.header#>>'{optimisticRevision,column}';
  archived_col := b.header#>>'{archive,archivedAtColumn}';
  state_col := north_star_internal.ledger_bound_column(b.header, b.binding#>>'{state,field}');
  parent_col := b.relation#>>'{relationColumn,physicalName}';
  -- Lock 3: the posted record's header. A line writer holds it FOR SHARE.
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2'
      ' AND %I = $3 AND %I IS NULL FOR NO KEY UPDATE',
      b.header->>'physicalTableName', identity_col, archived_col)
    INTO company USING tenant, environment, draft_id;
  IF company IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  -- Lock 4: authority for the header's stored company, then its master row.
  IF NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.journal_post', 'northstar.ledger:capability.journal')
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF north_star_internal.ledger_company_live(company, true) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  -- The one read, a statement of its own after the lock: the header and its
  -- live lines in line-number order.
  EXECUTE format(
    'SELECT h.%1$I AS revision, h.%2$I AS state, h.%3$I AS kind, h.%4$I AS currency,'
    ' to_char(h.%5$I, ''YYYY-MM-DD'') AS civil, (SELECT coalesce(jsonb_agg(jsonb_build_object(''number'', l.%6$I,'
    ' ''account'', l.%7$I, ''side'', l.%8$I, ''amount'', l.%9$I) ORDER BY l.%6$I), ''[]'') FROM north_star_module.%10$I l'
    ' WHERE l.tenant_id = $1 AND l.environment_id = $2 AND l.legal_entity_id = $4 AND l.%11$I = $3 AND l.%12$I IS NULL) AS lines'
    ' FROM north_star_module.%13$I h WHERE h.tenant_id = $1 AND h.environment_id = $2 AND h.legal_entity_id = $4'
    ' AND h.%14$I = $3 AND h.%15$I IS NULL',
    revision_col, state_col,
    north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,kind}'),
    north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,currency}'),
    north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,date}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,number}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,account}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,side}'),
    north_star_internal.ledger_bound_column(b.line, b.binding#>>'{roles,amount}'),
    b.line->>'physicalTableName', parent_col, b.line#>>'{archive,archivedAtColumn}',
    b.header->>'physicalTableName', identity_col, archived_col)
    INTO doc USING tenant, environment, draft_id, company;
  IF doc.state IS DISTINCT FROM b.binding#>>'{state,from}' THEN RAISE EXCEPTION 'ledger.notReady'; END IF;
  IF doc.revision IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  IF doc.kind = b.binding#>>'{options,opening}' THEN RAISE EXCEPTION 'ledger.openingNotYet'; END IF;
  IF doc.kind IS DISTINCT FROM b.binding#>>'{options,manual}' THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = doc.currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  IF jsonb_array_length(doc.lines) < 2 OR jsonb_array_length(doc.lines) > 200 THEN
    RAISE EXCEPTION 'ledger.lineCount'; END IF;
  FOR line IN SELECT value FROM jsonb_array_elements(doc.lines) LOOP
    SELECT a.account_id INTO account FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (tenant, environment, company, line->>'account');
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
    side := CASE line->>'side' WHEN b.binding#>>'{options,debit}' THEN 'D'
      WHEN b.binding#>>'{options,credit}' THEN 'C' END;
    IF side IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    lines := lines || jsonb_build_array(jsonb_build_object('accountId', account, 'side', side,
      'amount', north_star_internal.ledger_minor_units((line->>'amount')::numeric, minor))); END LOOP;
  <<journal>> BEGIN
    entry := north_star_internal.ledger_write_entry(company, 'manual', jsonb_build_object('civil', doc.civil),
      doc.currency, lines, jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', 1,
        'sourceTypeId', b.header->>'entityId', 'recordId', draft_id, 'sourceHeaderRevision', doc.revision));
  EXCEPTION WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS violated = CONSTRAINT_NAME;
    IF violated = 'ledger_entries_document_key' THEN RAISE EXCEPTION 'ledger.documentPosted'; END IF;
    RAISE; END;
  -- The state flip: exactly one row, pinned by record, company, revision,
  -- state and liveness.
  EXECUTE format('UPDATE north_star_module.%I SET %I = $5, %I = %I + 1 WHERE tenant_id = $1 AND environment_id = $2'
      ' AND legal_entity_id = $4 AND %I = $3 AND %I = $6 AND %I = $7 AND %I IS NULL',
      b.header->>'physicalTableName', state_col, revision_col, revision_col, identity_col, revision_col, state_col,
      archived_col)
    USING tenant, environment, draft_id, company, b.binding#>>'{state,to}', doc.revision, doc.state;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN RAISE EXCEPTION 'ledger.documentChanged'; END IF;
  PERFORM north_star_internal.record_transitions(b.header->>'physicalTableName', identity_col,
    state_col, b.header->>'entityId', company, draft_id, doc.state, b.binding#>>'{state,to}');
  SELECT x.entry_number INTO entry_no FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.entry_id) = (tenant, environment, entry);
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', doc.revision + 1, 'changes', jsonb_build_array(
      jsonb_build_object('fact', 'state', 'old', doc.state, 'new', b.binding#>>'{state,to}'),
      jsonb_build_object('fact', 'entryNumber', 'old', NULL, 'new', entry_no::text))); END $$;
