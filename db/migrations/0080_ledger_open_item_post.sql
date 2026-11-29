-- G12: an untaxed receivable and its withdrawal use the journal writer in the
-- confirmed transition transaction. Keep 0074’s lock order and projection check.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_write_entry(
  company uuid, kind text, date_basis jsonb, currency text, lines jsonb, provenance jsonb
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  recorded timestamptz := clock_timestamp();
  entry uuid := gen_random_uuid();
  period platform.ledger_companies;
  entry_day date; entry_month date; entry_no bigint; digest text;
  line jsonb; n bigint; account uuid; line_role text; line_class text; acct record; accepted jsonb := '[]'; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- R4 tripwire, before lock 3: one writer call per transaction (see header).
  IF current_setting('north_star.ledger_entry_written', true) = 'yes' THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM set_config('north_star.ledger_entry_written', 'yes', true);
  IF kind IS NULL OR kind NOT IN ('posting','recognition','repost','reclass','opening','manual')
     OR jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_typeof(date_basis) IS DISTINCT FROM 'object'
     OR jsonb_typeof(coalesce(provenance, '{}')) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(date_basis)) <> 1 THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF date_basis ? 'instant' AND (jsonb_typeof(date_basis->'instant') IS DISTINCT FROM 'string'
     OR date_basis->>'instant' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$') THEN
    RAISE EXCEPTION 'ledger.instantWithoutOffset'; END IF;
  -- Lock 3: the company closed-through row.
  SELECT * INTO period FROM platform.ledger_companies
    WHERE (tenant_id, environment_id, company_id) = (t, e, company) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF date_basis ? 'instant' THEN
    entry_day := north_star_internal.ledger_business_day(company, (date_basis->>'instant')::timestamptz);
  ELSIF date_basis ? 'civil' AND (kind IN ('manual','opening')
      OR (kind = 'posting' AND provenance->>'reasonCode' IN ('openItem.issue','openItem.void'))) THEN
    entry_day := north_star_internal.ledger_civil_date(date_basis->>'civil');
  ELSE
    RAISE EXCEPTION 'ledger.dateBasisRefused'; END IF;
  IF entry_day IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF period.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  IF period.closed_through IS NOT NULL AND entry_day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %', period.closed_through; END IF;
  IF entry_day < period.books_start AND kind <> 'opening' THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  entry_month := entry_day - (extract(day FROM entry_day)::integer - 1);
  -- Lock 5: the entry's accounts, ascending. Lock 4 (the map row) joins in 1a-iii.
  PERFORM FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
      AND a.account_id IN (SELECT (l->>'accountId')::uuid FROM jsonb_array_elements(lines) l)
    ORDER BY a.account_id FOR SHARE;
  FOR line, n IN SELECT value, ordinality FROM jsonb_array_elements(lines) WITH ORDINALITY LOOP
    account := (line->>'accountId')::uuid;
    SELECT a.kind_role_id, a.active, r.role_class, r.control_subledger_id INTO acct
      FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, account)
      FOR SHARE OF a;
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
    -- A withdrawal restores the accounts originally used, even if retired since issue.
    IF NOT acct.active AND NOT (kind = 'posting' AND coalesce(provenance->>'reasonCode', '') = 'openItem.void') THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
    IF kind IN ('manual','opening') THEN
      IF acct.control_subledger_id IS NOT NULL THEN RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      line_role := acct.kind_role_id;
    ELSE
      line_role := line->>'roleId';
      SELECT r.role_class INTO line_class FROM platform.ledger_core_roles r WHERE r.role_id = line_role;
      IF kind = 'posting' AND line_class = acct.role_class AND acct.kind_role_id IS DISTINCT FROM line_role THEN
        RAISE EXCEPTION 'ledger.roleMisfit'; END IF;
      IF kind = 'posting' AND acct.control_subledger_id IS NOT NULL AND NOT (
          coalesce(provenance->>'reasonCode', '') IN ('openItem.issue','openItem.void')
          AND line_role = 'northstar.ledger:role.receivable') THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF line_class IS DISTINCT FROM acct.role_class THEN RAISE EXCEPTION 'ledger.roleMisfit'; END IF; END IF;
    accepted := accepted || jsonb_build_array(jsonb_build_object('n', n, 'accountId', account, 'roleId', line_role,
      'qualifier', line->'qualifier', 'side', line->>'side', 'amount', (line->>'amount')::bigint)); END LOOP;
  -- Lock 6: balance rows, ascending, missing rows included.
  INSERT INTO platform.ledger_balances AS b (tenant_id, environment_id, company_id, account_id, currency_code,
      accounting_month, debit_total, credit_total, recorded_horizon)
    SELECT t, e, company, (a->>'accountId')::uuid, currency, entry_month,
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'D'), 0),
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'C'), 0), recorded
      FROM jsonb_array_elements(accepted) a GROUP BY (a->>'accountId')::uuid
      ORDER BY (a->>'accountId')::uuid
    ON CONFLICT (tenant_id, environment_id, company_id, account_id, currency_code, accounting_month) DO UPDATE
      SET debit_total = b.debit_total + EXCLUDED.debit_total, credit_total = b.credit_total + EXCLUDED.credit_total,
          recorded_horizon = greatest(b.recorded_horizon, EXCLUDED.recorded_horizon);
  -- Lock 7: the per-company entry-number counter, last.
  UPDATE platform.ledger_entry_counters SET last_number = last_number + 1
    WHERE (tenant_id, environment_id, company_id) = (t, e, company) RETURNING last_number INTO entry_no;
  IF entry_no IS NULL THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  -- IDs and amounts only: labels never enter the digest.
  digest := encode(sha256(convert_to(jsonb_build_object('company', company, 'kind', kind, 'currency', currency,
    'accountingDate', to_char(entry_day, 'YYYY-MM-DD'), 'lines', accepted,
    'provenance', coalesce(provenance, '{}'))::text, 'UTF8')), 'hex');
  INSERT INTO platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code, accounting_date,
      recorded_at, entry_kind, source_type_id, record_id, source_header_revision, source_line_set_version, rule_id,
      rule_version, map_version, recognized_through, operation_receipt_id, entry_ordinal, reason_code, entry_number, inputs_digest)
    VALUES (t, e, entry, company, currency, entry_day, recorded, kind, provenance->>'sourceTypeId',
      (provenance->>'recordId')::uuid, (provenance->>'sourceHeaderRevision')::bigint,
      (provenance->>'sourceLineSetVersion')::bigint, provenance->>'ruleId', (provenance->>'ruleVersion')::integer,
      (provenance->>'mapVersion')::bigint, north_star_internal.ledger_civil_date(provenance->>'recognizedThrough'),
      (provenance->>'operationReceiptId')::uuid, (provenance->>'entryOrdinal')::integer, provenance->>'reasonCode',
      entry_no, digest);
  INSERT INTO platform.ledger_lines (tenant_id, environment_id, entry_id, line_number, company_id, account_id, role_id,
      qualifier, side, currency_code, amount)
    SELECT t, e, entry, (a->>'n')::integer, company, (a->>'accountId')::uuid, a->>'roleId', a->>'qualifier', a->>'side',
      currency, (a->>'amount')::bigint FROM jsonb_array_elements(accepted) a;
  -- The projection equals the sum of lines and their greatest recorded_at,
  -- recomputed in this transaction for every row this entry touched.
  IF EXISTS (SELECT FROM platform.ledger_balances b
      WHERE (b.tenant_id, b.environment_id, b.company_id, b.currency_code, b.accounting_month) =
            (t, e, company, currency, entry_month)
        AND b.account_id IN (SELECT (a->>'accountId')::uuid FROM jsonb_array_elements(accepted) a)
        AND NOT EXISTS (SELECT FROM (
          SELECT coalesce(sum(l.amount) FILTER (WHERE l.side = 'D'), 0) AS debits,
                 coalesce(sum(l.amount) FILTER (WHERE l.side = 'C'), 0) AS credits, max(x.recorded_at) AS horizon
            FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
            WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code) =
                  (b.tenant_id, b.environment_id, b.company_id, b.account_id, b.currency_code)
              AND x.accounting_date >= b.accounting_month
              AND x.accounting_date < b.accounting_month + interval '1 month') summed
          WHERE (summed.debits, summed.credits, summed.horizon) IS NOT DISTINCT FROM
                (b.debit_total, b.credit_total, b.recorded_horizon))) THEN
    RAISE EXCEPTION 'ledger.projectionMismatch'; END IF;
  RETURN entry; END $$;

CREATE UNIQUE INDEX ledger_entries_open_item_key ON platform.ledger_entries
  (tenant_id, environment_id, company_id, source_type_id, record_id, reason_code)
  WHERE entry_kind = 'posting' AND reason_code IN ('openItem.issue','openItem.void');

CREATE TABLE platform.open_item_post_dispositions (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  entity_id text NOT NULL,
  record_id uuid NOT NULL,
  reason_code text NOT NULL CHECK (reason_code IN ('openItem.issue','openItem.void')),
  grant_id uuid NOT NULL,
  entry_id uuid,
  currency_code text NOT NULL,
  not_posted text CHECK (not_posted IN ('undeclared','booksNotStarted','zeroTotal')),
  CHECK ((entry_id IS NULL) = (not_posted IS NOT NULL)),
  PRIMARY KEY (tenant_id, environment_id, entity_id, record_id, reason_code),
  UNIQUE (grant_id),
  FOREIGN KEY (tenant_id, environment_id, grant_id) REFERENCES platform.open_item_approval_grants,
  FOREIGN KEY (tenant_id, environment_id, entry_id, company_id, currency_code)
    REFERENCES platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code)
);
ALTER TABLE platform.open_item_post_dispositions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_post_dispositions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.open_item_post_dispositions FROM PUBLIC, north_star_runtime;
CREATE TRIGGER open_item_post_dispositions_immutable BEFORE UPDATE OR DELETE ON platform.open_item_post_dispositions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.open_item_number_immutable();
CREATE TRIGGER open_item_post_dispositions_no_truncate BEFORE TRUNCATE ON platform.open_item_post_dispositions
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.open_item_number_immutable();

CREATE FUNCTION north_star_internal.open_item_post_binding(released uuid, operation text, capability text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE binding jsonb; BEGIN
  SELECT op->'openItem' INTO STRICT binding FROM jsonb_array_elements(
    north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog')->'operations') op
    WHERE op->>'operationId' = operation AND op->>'lifecycle' = 'active'
      AND op#>>'{effect,capability,targetId}' = capability AND op->>'confirmation' = 'humanRequired';
  IF binding IS NULL THEN RAISE EXCEPTION 'openItemPost.bindingUnavailable'; END IF;
  RETURN binding; END $$;

-- This is the sole runtime posting entry point. All identifiers, amounts,
-- accounting choices and scope are loaded from the consumed grant and release.
CREATE FUNCTION platform.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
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
      IF prior.not_posted IS DISTINCT FROM 'zeroTotal' THEN RAISE EXCEPTION 'openItemPost.voidBeforeBooks'; END IF;
      disposition := 'zeroTotal';
    ELSIF reason = 'openItem.void' THEN
      rule := original.rule_id; version := original.rule_version;
      SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
        'amount',l.amount,'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END) ORDER BY l.line_number) INTO legs
        FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.entry_id)=(t,e,original.entry_id);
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
      entry := north_star_internal.ledger_write_entry(company,'posting',jsonb_build_object('civil',to_char(day,'YYYY-MM-DD')),
        currency,legs,jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',doc.revision,
          'sourceLineSetVersion',0,'ruleId',rule,'ruleVersion',version,'reasonCode',reason,
          'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','grantId',grant_key)); END IF; END IF;
  INSERT INTO platform.open_item_post_dispositions
    (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code,not_posted)
    VALUES (t,e,company,item->>'entityId',item_id,reason,grant_key,entry,currency,disposition); END $$;

-- A grant can commit only with its own disposition. Apply reads both ends
-- while the application transaction still holds their header locks.
CREATE FUNCTION north_star_internal.open_item_verify_post() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE binding jsonb; source_posted boolean; BEGIN
  IF NEW.capability_id IN ('northstar.openitem:capability.open_item_issue','northstar.openitem:capability.open_item_void') THEN
    IF NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE d.grant_id=NEW.grant_id) THEN
      RAISE EXCEPTION 'openItemPost.missingDisposition'; END IF;
  ELSIF NEW.capability_id='northstar.openitem:capability.open_item_apply' THEN
    binding := north_star_internal.open_item_post_binding(NEW.release_id,NEW.operation_id,NEW.capability_id);
    SELECT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE
      (d.tenant_id,d.environment_id,d.entity_id,d.record_id,d.reason_code) =
      (NEW.tenant_id,NEW.environment_id,binding#>>'{source,entityId}',(NEW.input->>'recordId')::uuid,'openItem.issue')
      AND d.entry_id IS NOT NULL) INTO source_posted;
    IF EXISTS (SELECT FROM jsonb_array_elements(NEW.input#>'{arguments,lines}') line WHERE source_posted <>
      EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE
        (d.tenant_id,d.environment_id,d.entity_id,d.record_id,d.reason_code) =
        (NEW.tenant_id,NEW.environment_id,binding#>>'{target,entityId}',(line->>'target')::uuid,'openItem.issue')
        AND d.entry_id IS NOT NULL)) THEN RAISE EXCEPTION 'openItemPost.unpostedEnd'; END IF; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER open_item_verify_post AFTER UPDATE ON platform.open_item_approval_grants
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.open_item_verify_post();
REVOKE ALL ON FUNCTION north_star_internal.open_item_verify_post() FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_binding(uuid,text,text) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.open_item_post(uuid,uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_post(uuid,uuid,text,uuid) TO north_star_runtime;
