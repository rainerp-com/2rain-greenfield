-- BILLING-RULES slice 1 (docs/design-notes/BILLING-RULES.md §4.2): the
-- evidence of what a billing rule did to a supplied line. Evidence only:
-- issue and posting read the line amount, never this column.
--
-- adjustments: {grossCents, steps:[{ruleId, kind, rate, cents}], netCents,
-- companionOf} with netCents >= 0, grossCents >= 0, netCents <= grossCents
-- and at most 12 steps. It joins the 0139 immutability comparison, so a
-- supplied row's evidence never changes after it is written. The keys are
-- required (?&): a missing key would make every test below NULL, and a CHECK
-- passes NULL, so {} would be stored.
ALTER TABLE platform.open_item_supplied_lines
  ADD COLUMN adjustments jsonb CHECK (adjustments IS NULL OR (
    jsonb_typeof(adjustments) = 'object'
    AND adjustments ?& array['grossCents','netCents','steps']
    AND jsonb_typeof(adjustments->'grossCents') = 'string' AND (adjustments->>'grossCents') ~ '^[0-9]{1,18}$'
    AND jsonb_typeof(adjustments->'netCents') = 'string' AND (adjustments->>'netCents') ~ '^[0-9]{1,18}$'
    AND (adjustments->>'netCents')::numeric <= (adjustments->>'grossCents')::numeric
    AND jsonb_typeof(adjustments->'steps') = 'array' AND jsonb_array_length(adjustments->'steps') <= 12));

CREATE OR REPLACE FUNCTION north_star_internal.open_item_supplied_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND NEW.earned_through IS NOT DISTINCT FROM OLD.earned_through
     AND NEW.consume_once = OLD.consume_once AND NEW.header_fence = OLD.header_fence
     AND NEW.hold IS NOT DISTINCT FROM OLD.hold AND NEW.declaration_digest IS NOT DISTINCT FROM OLD.declaration_digest
     AND NEW.adjustments IS NOT DISTINCT FROM OLD.adjustments
     AND (NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, NEW.item_id, NEW.line_id, NEW.line_revision,
          NEW.counterparty_id, NEW.currency, NEW.supplier, NEW.supply_key, NEW.sources, NEW.use_fences, NEW.invocation_id,
          NEW.supplied_at)
       = (OLD.tenant_id, OLD.environment_id, OLD.legal_entity_id, OLD.item_id, OLD.line_id, OLD.line_revision,
          OLD.counterparty_id, OLD.currency, OLD.supplier, OLD.supply_key, OLD.sources, OLD.use_fences, OLD.invocation_id,
          OLD.supplied_at)
     AND (OLD.issued_at IS NULL OR NEW.issued_at = OLD.issued_at)
     AND (OLD.released_at IS NULL OR NEW.released_at = OLD.released_at) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'openItem.suppliedImmutable'; END $$;

CREATE OR REPLACE FUNCTION platform.open_item_supply_lines(supplier text, operation text, request_key uuid,
  rows jsonb, withdrawn uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  invocation uuid := north_star_internal.open_item_supplier_invocation(operation, request_key); changed integer; BEGIN
  IF invocation IS NULL OR supplier !~ '^northstar\.[a-z][a-z0-9]*:capability\.[a-z][a-z0-9_]*$'
     OR supplier LIKE 'northstar.openitem:%' THEN
    RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  IF coalesce(array_length(withdrawn, 1), 0) > 0 THEN
    UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
      WHERE (s.tenant_id, s.environment_id) = (tenant, environment) AND s.line_id = ANY(withdrawn)
        AND s.supplier = open_item_supply_lines.supplier AND s.released_at IS NULL AND s.issued_at IS NULL;
    GET DIAGNOSTICS changed = ROW_COUNT;
    IF changed <> array_length(withdrawn, 1) THEN RAISE EXCEPTION 'openItem.supplyWithdrawRefused'; END IF; END IF;
  <<supply>> BEGIN
    INSERT INTO platform.open_item_supplied_lines (tenant_id, environment_id, legal_entity_id, item_id, line_id,
        line_revision, counterparty_id, currency, supplier, supply_key, sources, use_fences, invocation_id, earned_through,
        consume_once, header_fence, hold, declaration_digest, adjustments)
      SELECT tenant, environment, (r->>'legalEntityId')::uuid, (r->>'itemId')::uuid, (r->>'lineId')::uuid,
        (r->>'lineRevision')::bigint, (r->>'counterpartyId')::uuid, r->>'currency', supplier, r->>'supplyKey',
        r->'sources', coalesce(r->'useFences', '[]'::jsonb), invocation,
        CASE WHEN r ? 'earnedPeriodEnd' THEN north_star_internal.business_day(tenant, environment,
          (r->>'legalEntityId')::uuid, (r->>'earnedPeriodEnd')::timestamptz - interval '1 microsecond')
          ELSE north_star_internal.ledger_civil_date(r->>'earnedThrough') END,
        coalesce((r->>'consumeOnce')::boolean, false), coalesce(r->'headerFence', '[]'::jsonb),
        CASE WHEN jsonb_typeof(r->'hold') = 'object' THEN r->'hold' END, r->>'declarationDigest',
        -- Absent is NULL; present is stored as sent, so a non-object (or a
        -- JSON null) is refused by the column CHECK, never stored as NULL.
        CASE WHEN r ? 'adjustments' THEN r->'adjustments' END
      FROM jsonb_array_elements(rows) r;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'openItem.supplyDuplicate'; END; END $$;

-- BILLING-RULES A1: a voided 0.00 invoice issued before books start. 0102's
-- void refuses voidBeforeBooks unless the issue recorded zeroTotal, but an
-- issue while books were not started records booksNotStarted even at 0.00,
-- so the warranty invoice could never be voided after books start. Ruling
-- (orchestrator, fix round 1): a void of an item whose total is 0 with
-- nothing applied posts nothing, so it is not refused whatever the issue
-- disposition. The function below is 0102's body with exactly that one
-- widening; every other voidBeforeBooks case is unchanged.
CREATE FUNCTION north_star_internal.open_item_nothing_applied(header jsonb, item jsonb, t uuid, e uuid, item_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE applied numeric; BEGIN
  IF NOT item ? 'appliedFieldId' THEN RETURN false; END IF;
  EXECUTE format('SELECT h.%I::numeric FROM north_star_module.%I h WHERE h.tenant_id=$1 AND h.environment_id=$2'
    ' AND h.record_id=$3', north_star_internal.ledger_bound_column(header, item->>'appliedFieldId'),
    header->>'physicalTableName') INTO applied USING t, e, item_id;
  RETURN applied IS NOT DISTINCT FROM 0; END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_nothing_applied(jsonb,jsonb,uuid,uuid,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION north_star_internal.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; posting jsonb; storage jsonb;
  header jsonb; child jsonb; rel jsonb; company uuid; doc record; line_query text; role_column text;
  reason text; disposition text; original platform.ledger_entries; prior platform.open_item_post_dispositions;
  period platform.ledger_companies; day date; today date; minor smallint; side text; counter text;
  line jsonb; amount numeric; subtotal numeric := 0; amounts jsonb := '{}'; legs jsonb := '[]'; role record;
  entry uuid; rule text; version integer; currency text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants
    WHERE (tenant_id, environment_id, grant_id) = (t, e, grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.release_id IS DISTINCT FROM released OR g.operation_id IS DISTINCT FROM operation
     OR g.input->>'recordId' IS DISTINCT FROM item_id::text
     OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id', true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  binding := north_star_internal.open_item_post_binding(released, operation, g.capability_id);
  reason := CASE WHEN g.capability_id = 'northstar.openitem:capability.open_item_issue'
        AND binding->>'bindingVersion' = 'openItem.issue/v1' THEN 'openItem.issue'
    WHEN g.capability_id = 'northstar.openitem:capability.open_item_void'
        AND binding->>'bindingVersion' = 'openItem.void/v1' THEN 'openItem.void' END;
  IF reason IS NULL THEN RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  item := binding->'item'; posting := item->'posting';
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h
    WHERE h->>'entityId' = item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2'
    ' AND record_id=$3 AND archived_at IS NULL FOR NO KEY UPDATE', header->>'physicalTableName')
    INTO company USING t, e, item_id;
  IF company IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  -- One statement after the lock sees precisely the live lines that issue froze.
  line_query := '''[]''::jsonb';
  IF reason = 'openItem.issue' AND posting IS NOT NULL AND item ? 'lines' THEN
    SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = item#>>'{lines,relationId}' AND r->>'ownership' = 'parentScopedChild'
        AND r->>'targetEntityId' = item->>'entityId' AND r->>'sourceEntityId' = item#>>'{lines,entityId}';
    SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c
      WHERE c->>'entityId' = rel->>'sourceEntityId' AND c ? 'legalEntity';
    role_column := CASE WHEN posting->'counterRole' ? 'lineRoleFieldId' THEN
      format('l.%I', north_star_internal.ledger_bound_column(child, posting#>>'{counterRole,lineRoleFieldId}'))
      ELSE '$5' END;
    line_query := format('(SELECT coalesce(jsonb_agg(jsonb_build_object(''amount'', l.%I, ''role'', %s)), ''[]'')'
      ' FROM north_star_module.%I l WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.%I=$3'
      ' AND l.legal_entity_id=$4 AND l.archived_at IS NULL)',
      north_star_internal.ledger_bound_column(child, item#>>'{lines,amountFieldId}'), role_column,
      child->>'physicalTableName', rel#>>'{relationColumn,physicalName}'); END IF;
  -- Keep the record descriptor stable across item types on a pooled connection.
  EXECUTE format('SELECT revision, h.%I::text AS state, h.%I::text AS currency, h.%I::numeric AS total, h.%I::numeric AS subtotal,'
    ' %s AS civil, %s::numeric AS entered, %s AS lines FROM north_star_module.%I h'
    ' WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND legal_entity_id=$4 AND archived_at IS NULL'
    ' AND xmin = pg_current_xact_id()::xid',
    north_star_internal.ledger_bound_column(header, item->>'stateFieldId'),
    north_star_internal.ledger_bound_column(header, item->>'currencyFieldId'),
    north_star_internal.ledger_bound_column(header, item->>'totalFieldId'),
    north_star_internal.ledger_bound_column(header, item->>'subtotalFieldId'),
    CASE WHEN posting IS NOT NULL THEN format('h.%I',north_star_internal.ledger_bound_column(header,posting->>'documentDateFieldId'))
      ELSE 'north_star_internal.ledger_civil_date(NULL)' END,
    CASE WHEN item ? 'amountFieldId' THEN format('h.%I',north_star_internal.ledger_bound_column(header,item->>'amountFieldId')) ELSE 'NULL' END,
    line_query, header->>'physicalTableName') INTO doc USING t,e,item_id,company,posting#>>'{counterRole,defaultRoleId}';
  IF doc.revision IS DISTINCT FROM (g.input->>'expectedRevision')::bigint + 1 OR doc.state IS DISTINCT FROM (
     CASE WHEN reason = 'openItem.void' THEN item#>>'{states,void}' WHEN doc.total = 0 THEN item#>>'{states,settled}'
          ELSE item#>>'{states,open}' END) THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  IF reason = 'openItem.issue' AND NOT EXISTS (SELECT FROM platform.open_item_issued_numbers n
      WHERE (n.tenant_id,n.environment_id,n.legal_entity_id,n.record_id,n.invocation_id,n.sequence_id) =
            (t,e,company,item_id,g.invocation_id,item#>>'{number,sequenceId}')) THEN
    RAISE EXCEPTION 'openItemPost.unboundNumber'; END IF;
  currency := doc.currency;
  IF reason = 'openItem.void' THEN
    SELECT * INTO prior FROM platform.open_item_post_dispositions d WHERE
      (d.tenant_id,d.environment_id,d.entity_id,d.record_id,d.reason_code) = (t,e,item->>'entityId',item_id,'openItem.issue');
    IF prior.entry_id IS NOT NULL THEN
      SELECT * INTO STRICT original FROM platform.ledger_entries x WHERE
        (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code) = (t,e,prior.entry_id,company,currency); END IF; END IF;
  IF posting IS NULL AND original.entry_id IS NULL AND coalesce(prior.not_posted,'undeclared') = 'undeclared' THEN
    disposition := 'undeclared';
  ELSE
    -- Provisioning is idempotent and serializes the absent-company case with books start.
    PERFORM north_star_internal.ledger_provision_company(company);
    SELECT * INTO STRICT period FROM platform.ledger_companies p WHERE
      (p.tenant_id,p.environment_id,p.company_id) = (t,e,company) FOR SHARE;
    today := north_star_internal.ledger_business_day(company, clock_timestamp());
    IF reason = 'openItem.issue' THEN
      day := doc.civil;
      IF day IS NULL THEN RAISE EXCEPTION 'openItemPost.documentDateMissing'; END IF;
      IF day > today THEN RAISE EXCEPTION 'openItemPost.forwardDate'; END IF;
      SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = currency;
      IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
      IF (item->>'scale')::int > minor THEN RAISE EXCEPTION 'openItemPost.scaleExceedsCurrency'; END IF;
      side := CASE item->>'side' WHEN 'debit' THEN 'D' WHEN 'credit' THEN 'C' END;
      IF side IS NULL OR item->>'direction' IS DISTINCT FROM 'receivable' THEN
        RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
      IF item ? 'lines' AND jsonb_array_length(doc.lines) = 0 THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
      FOR line IN SELECT value FROM jsonb_array_elements(CASE WHEN item ? 'lines' THEN doc.lines
          ELSE jsonb_build_array(jsonb_build_object('amount', doc.entered, 'role',posting#>>'{counterRole,defaultRoleId}')) END) LOOP
        counter := line->>'role'; amount := (line->>'amount')::numeric;
        IF counter IS NULL OR NOT ((posting#>'{counterRole,allowedRoleIds}') ? counter)
           OR NOT EXISTS (SELECT FROM platform.ledger_core_roles r WHERE r.role_id=counter AND r.control_subledger_id IS NULL
             AND r.role_id NOT IN ('northstar.ledger:role.tax_payable','northstar.ledger:role.tax_recoverable')) THEN
          RAISE EXCEPTION 'openItemPost.lineRoleInvalid'; END IF;
        IF amount IS NULL OR amount < 0 THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
        subtotal := subtotal + amount;
        IF amount > 0 THEN
          amounts := jsonb_set(amounts, ARRAY[counter], to_jsonb(coalesce((amounts->>counter)::numeric,0) + amount)); END IF; END LOOP;
      IF subtotal IS DISTINCT FROM doc.subtotal OR doc.subtotal IS DISTINCT FROM doc.total THEN
        RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
      rule := posting->>'id'; version := (posting->>'version')::int;
    ELSE
      day := greatest(today,original.accounting_date); END IF;
    IF day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %', period.closed_through; END IF;
    IF day < period.books_start THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
    IF period.books_start IS NULL THEN disposition := 'booksNotStarted';
    ELSIF reason = 'openItem.issue' AND doc.total = 0 THEN disposition := 'zeroTotal';
    ELSIF reason = 'openItem.void' AND original.entry_id IS NULL THEN
      -- BILLING-RULES A1 (0139): an item whose total is 0 with nothing applied
      -- posts nothing on void, whatever its issue disposition (an issue before
      -- books start records booksNotStarted). The only widening of 0102.
      IF prior.not_posted IS DISTINCT FROM 'zeroTotal' AND NOT (doc.total = 0 AND
          north_star_internal.open_item_nothing_applied(header, item, t, e, item_id)) THEN
        RAISE EXCEPTION 'openItemPost.voidBeforeBooks'; END IF;
      disposition := 'zeroTotal';
    ELSIF reason = 'openItem.void' THEN
      rule := original.rule_id; version := original.rule_version;
      legs := NULL; -- The writer derives the complete mirror from the scoped original.
    ELSE
      amounts := amounts || jsonb_build_object('northstar.ledger:role.receivable', doc.total);
      -- Resolve every role in one chart snapshot; the writer locks and rechecks
      -- all selected accounts in ID order before accepting their use.
      FOR role IN SELECT r.key, r.value, array_agg(a.account_id ORDER BY a.account_id)
          FILTER (WHERE a.account_id IS NOT NULL) AS accounts
        FROM jsonb_each_text(amounts) r LEFT JOIN platform.ledger_accounts a ON
          (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,r.key) AND a.active
        GROUP BY r.key,r.value ORDER BY r.key LOOP
        IF role.accounts IS NULL THEN RAISE EXCEPTION 'ledger.unmappedRole: %',role.key; END IF;
        IF cardinality(role.accounts) <> 1 THEN RAISE EXCEPTION 'ledger.ambiguousRole: %',role.key; END IF;
        legs := legs || jsonb_build_array(jsonb_build_object('accountId',role.accounts[1],'roleId',role.key,
          'side',CASE WHEN role.key = 'northstar.ledger:role.receivable' THEN side WHEN side='D' THEN 'C' ELSE 'D' END,
          'amount',north_star_internal.ledger_minor_units(role.value::numeric, minor))); END LOOP; END IF;
    IF disposition IS NULL THEN
      entry := north_star_internal.ledger_write_entry(released,company,'posting',jsonb_build_object('civil',to_char(day,'YYYY-MM-DD')),
        currency,legs,jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',doc.revision,
          'sourceLineSetVersion',0,'ruleId',rule,'ruleVersion',version,'reasonCode',reason,
          'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','grantId',grant_key),original.entry_id); END IF; END IF;
  INSERT INTO platform.open_item_post_dispositions
    (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code,not_posted)
    VALUES (t,e,company,item->>'entityId',item_id,reason,grant_key,entry,currency,disposition); END $$;
