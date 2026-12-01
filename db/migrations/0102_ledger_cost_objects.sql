-- X21. The only non-empty v1 set contains one canonical cost-object member.
CREATE FUNCTION north_star_internal.ledger_cost_member_valid(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(member = jsonb_build_object('dimensionId','costObject',
    'entityId',member->>'entityId','recordId',member->>'recordId')
    AND length(member->>'entityId') <= 180
    AND member->>'entityId' ~ '^[a-z][a-z0-9]*([.][a-z][a-z0-9]*)+:[a-z][a-z0-9]*([._-][a-z0-9]+)*$'
    AND member->>'recordId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',false)
$$;

CREATE TABLE platform.ledger_dimension_sets (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  set_id uuid NOT NULL DEFAULT gen_random_uuid(), members jsonb NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id,set_id),
  UNIQUE (tenant_id,environment_id,company_id,members),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.ledger_companies,
  CHECK (members = jsonb_build_array(members->0) AND north_star_internal.ledger_cost_member_valid(members->0))
);
ALTER TABLE platform.ledger_dimension_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.ledger_dimension_sets FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.ledger_dimension_sets FROM PUBLIC,north_star_runtime;
CREATE TRIGGER ledger_dimension_sets_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.ledger_dimension_sets
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.ledger_append_only();
ALTER TABLE platform.ledger_lines DROP CONSTRAINT ledger_lines_dimension_set_reserved;
ALTER TABLE platform.ledger_lines ADD CONSTRAINT ledger_lines_dimension_company
  FOREIGN KEY (tenant_id,environment_id,company_id,dimension_set_id)
  REFERENCES platform.ledger_dimension_sets (tenant_id,environment_id,company_id,set_id);
CREATE INDEX ledger_lines_by_dimension ON platform.ledger_lines (tenant_id,environment_id,company_id,dimension_set_id,entry_id);

CREATE FUNCTION north_star_internal.ledger_dimension_role_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.ledger_core_roles r JOIN platform.ledger_accounts a
      ON a.kind_role_id = r.role_id
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.account_id) =
        (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.account_id)
        AND r.role_id = NEW.role_id AND r.role_class IN ('income','expense') AND r.control_subledger_id IS NULL)
    THEN RAISE EXCEPTION 'ledger.costObjectRole'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER ledger_dimension_role_guard BEFORE INSERT ON platform.ledger_lines
  FOR EACH ROW WHEN (NEW.dimension_set_id IS NOT NULL) EXECUTE FUNCTION north_star_internal.ledger_dimension_role_guard();

-- Resolve only a registered type with the pinned get permission in this company.
-- Return a quoted, scoped read. Callers bind all values; the only interpolated
-- identifiers are from this release's immutable storage plan.
CREATE FUNCTION north_star_internal.ledger_cost_target_sql(catalog jsonb, storage jsonb, company uuid, entity text)
RETURNS text LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND %I=$4 AND %I IS NULL',
    north_star_internal.ledger_bound_column(s,d#>>'{read,labelFieldId}'),s->>'physicalTableName',
    s#>>'{recordIdentity,column}',s#>>'{archive,archivedAtColumn}')
    FROM jsonb_array_elements(catalog->'types') d JOIN jsonb_array_elements(storage->'entities') s
      ON s->>'entityId'=d->>'entityId'
    WHERE d->>'entityId'=entity AND s#>>'{legalEntity,familyClassification}'='entityOwned'
      AND north_star_internal.ledger_may(company,d#>>'{read,permissionId}',d#>>'{read,resourceId}')
$$;

DROP FUNCTION north_star_internal.ledger_write_entry(uuid,text,jsonb,text,jsonb,jsonb);

CREATE FUNCTION north_star_internal.ledger_write_entry(
  released uuid, company uuid, kind text, date_basis jsonb, currency text, lines jsonb, provenance jsonb, original_entry uuid
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  recorded timestamptz := clock_timestamp();
  entry uuid := gen_random_uuid();
  period platform.ledger_companies;
  entry_day date; entry_month date; entry_no bigint; digest text;
  member jsonb; stored_set uuid; set_ids jsonb := '{}'; original_sets jsonb; cost_catalog jsonb;
  storage jsonb; target_sql text; live boolean;
  line jsonb; n bigint; account uuid; line_role text; line_class text; acct record; accepted jsonb := '[]'; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- R4 tripwire, before lock 3: one writer call per transaction (see header).
  IF current_setting('north_star.ledger_entry_written', true) = 'yes' THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM set_config('north_star.ledger_entry_written', 'yes', true);
  IF released IS NULL THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  IF original_entry IS NOT NULL THEN
    IF lines IS NOT NULL OR kind <> 'posting' THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
             'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
             CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('costObject',s.members->0) END
             ORDER BY l.line_number),
           jsonb_agg(l.dimension_set_id ORDER BY l.line_number)
      INTO lines,original_sets FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,company,original_entry,currency);
    IF lines IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  ELSIF provenance->>'reasonCode'='openItem.void' THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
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
    IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR line - ARRAY['accountId','roleId','qualifier','side','amount','costObject','expectedRoleId'] <> '{}'
      THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    account := (line->>'accountId')::uuid;
    SELECT a.kind_role_id, a.active, r.role_class, r.control_subledger_id INTO acct
      FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, account)
      FOR SHARE OF a;
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
    IF line ? 'expectedRoleId' AND line->>'expectedRoleId' IS DISTINCT FROM acct.kind_role_id
      THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
    -- A withdrawal restores the accounts originally used, even if retired since issue.
    IF NOT acct.active AND original_entry IS NULL THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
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
          AND (line_role, acct.control_subledger_id) IN (
            ('northstar.ledger:role.receivable','northstar.ledger:subledger.customer'),
            ('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF line_class IS DISTINCT FROM acct.role_class THEN RAISE EXCEPTION 'ledger.roleMisfit'; END IF; END IF;
    IF line ? 'costObject' AND (acct.role_class NOT IN ('income','expense') OR line_role <> acct.kind_role_id
        OR acct.control_subledger_id IS NOT NULL) THEN RAISE EXCEPTION 'ledger.costObjectRole'; END IF;
    IF line ? 'costObject' AND NOT north_star_internal.ledger_cost_member_valid(line->'costObject')
      THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
    accepted := accepted || jsonb_build_array(jsonb_build_object('n', n, 'accountId', account, 'roleId', line_role,
      'qualifier', line->'qualifier', 'side', line->>'side', 'amount', (line->>'amount')::bigint) ||
      CASE WHEN line ? 'costObject' THEN jsonb_build_object('costObject',line->'costObject') ELSE '{}'::jsonb END); END LOOP;
  IF original_entry IS NULL AND jsonb_path_exists(accepted,'$[*].costObject') THEN
    cost_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
    storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
    FOR member IN SELECT m FROM (SELECT DISTINCT leg->'costObject' AS m FROM jsonb_array_elements(accepted) leg
        WHERE leg ? 'costObject') members ORDER BY (m->>'entityId') COLLATE "C",(m->>'recordId') COLLATE "C" LOOP
      target_sql := north_star_internal.ledger_cost_target_sql(cost_catalog,storage,company,member->>'entityId');
      IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ' FOR SHARE NOWAIT)' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF; END LOOP;
    -- All targets are held. Concurrent interns acquire missing unique keys in the same order.
    FOR member IN SELECT m FROM (SELECT DISTINCT leg->'costObject' AS m FROM jsonb_array_elements(accepted) leg
        WHERE leg ? 'costObject') members ORDER BY (m->>'entityId') COLLATE "C",(m->>'recordId') COLLATE "C" LOOP
      INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,members)
        VALUES(t,e,company,jsonb_build_array(member)) ON CONFLICT (tenant_id,environment_id,company_id,members) DO NOTHING;
      SELECT s.set_id INTO STRICT stored_set FROM platform.ledger_dimension_sets s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.members)=(t,e,company,jsonb_build_array(member));
      set_ids := set_ids || jsonb_build_object(member::text,stored_set); END LOOP; END IF;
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
      qualifier, side, currency_code, amount, dimension_set_id)
    SELECT t, e, entry, (a->>'n')::integer, company, (a->>'accountId')::uuid, a->>'roleId', a->>'qualifier', a->>'side',
      currency, (a->>'amount')::bigint, CASE WHEN original_entry IS NOT NULL THEN (original_sets->>((a->>'n')::integer-1))::uuid
        ELSE (set_ids->>((a->'costObject')::text))::uuid END FROM jsonb_array_elements(accepted) a;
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

CREATE OR REPLACE FUNCTION north_star_internal.ledger_document_binding(released uuid, operation text,
  OUT binding jsonb, OUT header jsonb, OUT relation jsonb, OUT line jsonb)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE catalog jsonb; storage jsonb; BEGIN
  catalog := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.operation-catalog');
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  <<lookup>> BEGIN
    SELECT o->'documentPosting' INTO STRICT binding FROM jsonb_array_elements(catalog->'operations') o
      WHERE o->>'operationId' = operation AND o->>'lifecycle' = 'active'
        AND o#>>'{effect,kind}' = 'registeredCapabilityEffect'
        AND o#>>'{effect,capability,targetId}' = 'northstar.ledger:capability.general_ledger'
        AND o#>>'{documentPosting,engine}' = 'northstar.ledger:capability.general_ledger'
        AND o#>>'{documentPosting,bindingVersion}' IN ('documentPosting/v1','documentPosting/v2');
    SELECT v INTO STRICT header FROM jsonb_array_elements(storage->'entities') v
      WHERE v->>'entityId' = binding#>>'{header,entity}' AND v ? 'legalEntity';
    SELECT r INTO STRICT relation FROM jsonb_array_elements(storage->'relations') r
      WHERE r->>'relationId' = binding#>>'{lines,relation}' AND r->>'targetEntityId' = header->>'entityId'
        AND r->>'ownership' = 'parentScopedChild' AND r->>'sourceEntityId' <> header->>'entityId';
    SELECT v INTO STRICT line FROM jsonb_array_elements(storage->'entities') v
      WHERE v->>'entityId' = relation->>'sourceEntityId' AND v ? 'legalEntity';
  EXCEPTION WHEN no_data_found OR too_many_rows OR null_value_not_allowed THEN
    RAISE EXCEPTION 'ledger.bindingUnavailable'; END;
  IF binding IS NULL OR header IS NULL OR relation IS NULL OR line IS NULL THEN
    RAISE EXCEPTION 'ledger.bindingUnavailable'; END IF; END $$;

-- One economic plan for confirmation and guarded posting. Labels stay outside
-- the digest. A Ready revision freezes the stored link and the line set.
CREATE FUNCTION north_star_internal.ledger_manual_plan(released uuid,operation text,company uuid,draft_id uuid,
  expected_revision bigint,reviewing boolean,OUT revision bigint,OUT state text,OUT currency text,OUT civil text,OUT lines jsonb,
  OUT rows jsonb,OUT posting_digest text) RETURNS record
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  b record; doc record; minor smallint; line jsonb; account uuid; side text; account_role text;
  cost_link jsonb; source_read jsonb; target_expr text := 'NULL::uuid'; role_class text; member jsonb;
  catalog jsonb; storage jsonb; target_sql text; label text; amount_text text;
  identity_col text; revision_col text; archived_col text; state_col text; parent_col text; BEGIN
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released,operation);
  identity_col := b.header#>>'{recordIdentity,column}';
  revision_col := b.header#>>'{optimisticRevision,column}';
  archived_col := b.header#>>'{archive,archivedAtColumn}';
  state_col := north_star_internal.ledger_bound_column(b.header,b.binding#>>'{state,field}');
  parent_col := b.relation#>>'{relationColumn,physicalName}';
  lines := '[]'; rows := '[]';
  IF reviewing THEN
    IF NOT (b.binding ? 'costObject') OR NOT EXISTS (SELECT FROM platform.active_release_pointers ptr
      WHERE (ptr.tenant_id,ptr.environment_id,ptr.release_id)=(tenant,environment,released))
      OR NOT north_star_internal.ledger_may(company,'northstar.ledger:permission.journal_post','northstar.ledger:capability.journal')
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=operation
        AND north_star_internal.ledger_may(company,op->>'permissionId',b.header->>'entityId'))
      THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
    catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
    storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'); END IF;
  IF b.binding ? 'costObject' THEN
    SELECT r INTO STRICT cost_link FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.storage-target')->'relations') r WHERE r->>'relationId'=b.binding#>>'{costObject,relationId}';
    SELECT v INTO source_read FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')#>'{ledgerCostObjects,sources}') v WHERE v->>'operationId'=operation;
    IF NOT north_star_internal.ledger_may(company,source_read#>>'{read,permissionId}',source_read#>>'{read,resourceId}')
      THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
    IF reviewing AND (NOT north_star_internal.ledger_may(company,source_read#>>'{headerRead,permissionId}',source_read#>>'{headerRead,resourceId}')
        OR NOT north_star_internal.ledger_may(company,source_read#>>'{lineRead,permissionId}',source_read#>>'{lineRead,resourceId}'))
      THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
    target_expr := format('%s.%I',CASE b.binding#>>'{costObject,scope}' WHEN 'header' THEN 'h' ELSE 'l' END,
      cost_link#>>'{relationColumn,physicalName}'); END IF;
  -- The one read, a statement of its own after the lock: the header and its
  -- live lines in line-number order.
  EXECUTE format(
    'SELECT h.%1$I AS revision, h.%2$I AS state, h.%3$I AS kind, h.%4$I AS currency,'
    ' to_char(h.%5$I, ''YYYY-MM-DD'') AS civil, (SELECT coalesce(jsonb_agg(jsonb_build_object(''number'', l.%6$I,'
    ' ''account'', l.%7$I, ''side'', l.%8$I, ''amount'', l.%9$I, ''target'', %16$s) ORDER BY l.%6$I), ''[]'') FROM north_star_module.%10$I l'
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
    b.header->>'physicalTableName', identity_col, archived_col, target_expr)
    INTO doc USING tenant, environment, draft_id, company;
  IF doc.state IS DISTINCT FROM b.binding#>>'{state,from}' THEN RAISE EXCEPTION 'ledger.notReady'; END IF;
  IF expected_revision IS NOT NULL AND doc.revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  IF doc.kind = b.binding#>>'{options,opening}' THEN RAISE EXCEPTION 'ledger.openingNotYet'; END IF;
  IF doc.kind IS DISTINCT FROM b.binding#>>'{options,manual}' THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  SELECT c.minor_unit INTO minor FROM platform.ledger_currencies c WHERE c.currency_code = doc.currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.unknownCurrency'; END IF;
  IF jsonb_array_length(doc.lines) < 2 OR jsonb_array_length(doc.lines) > 200 THEN
    RAISE EXCEPTION 'ledger.lineCount'; END IF;
  FOR line IN SELECT value FROM jsonb_array_elements(doc.lines) LOOP
    SELECT a.account_id,r.role_class,r.role_id INTO account,role_class,account_role FROM platform.ledger_accounts a
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (tenant, environment, company, line->>'account');
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
    side := CASE line->>'side' WHEN b.binding#>>'{options,debit}' THEN 'D'
      WHEN b.binding#>>'{options,credit}' THEN 'C' END;
    IF side IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    member := '{}';
    IF cost_link IS NOT NULL THEN
      IF line->>'target' IS NULL AND NOT (cost_link#>>'{relationColumn,nullable}')::boolean
        THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
      IF line->>'target' IS NOT NULL AND (b.binding#>>'{costObject,scope}'='line' OR role_class IN ('income','expense')) THEN
        member := jsonb_build_object('costObject',jsonb_build_object('dimensionId','costObject','entityId',cost_link->>'targetEntityId',
          'recordId',line->>'target')); END IF; END IF;
    IF reviewing THEN
      label := CASE WHEN role_class IN ('income','expense') THEN 'Unassigned' ELSE '' END;
      IF member ? 'costObject' THEN
        IF role_class NOT IN ('income','expense') THEN RAISE EXCEPTION 'ledger.costObjectRole'; END IF;
        target_sql := north_star_internal.ledger_cost_target_sql(catalog,storage,company,cost_link->>'targetEntityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
        EXECUTE target_sql INTO label USING tenant,environment,company,(line->>'target')::uuid;
        IF label IS NULL THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF; END IF;
      amount_text := round((line->>'amount')::numeric,minor)::text;
      rows := rows || jsonb_build_array(jsonb_build_array(line->>'account',
        CASE side WHEN 'D' THEN amount_text ELSE '' END,CASE side WHEN 'C' THEN amount_text ELSE '' END,label)); END IF;
    IF cost_link IS NOT NULL THEN member := member || jsonb_build_object('expectedRoleId',account_role); END IF;
    lines := lines || jsonb_build_array(jsonb_build_object('accountId', account, 'side', side,
      'amount', north_star_internal.ledger_minor_units((line->>'amount')::numeric, minor)) || member); END LOOP;
  revision := doc.revision; state := doc.state; currency := doc.currency; civil := doc.civil;
  IF cost_link IS NOT NULL THEN
    posting_digest := encode(sha256(convert_to(jsonb_build_array(company,draft_id,revision,civil,currency,lines)::text,'UTF8')),'hex'); END IF;
  RETURN; END $$;

CREATE FUNCTION platform.ledger_manual_review(released uuid,operation text,company uuid,draft_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('revision',p.revision,'currency',p.currency,'date',p.civil,'rows',p.rows,'postingDigest',p.posting_digest)
    FROM north_star_internal.ledger_manual_plan(released,operation,company,draft_id,NULL,true) p
$$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_manual_plan(uuid,text,uuid,uuid,bigint,boolean),
  platform.ledger_manual_review(uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_manual_review(uuid,text,uuid,uuid) TO north_star_runtime;

CREATE OR REPLACE FUNCTION platform.ledger_apply_document_post(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  draft_id uuid; invocation uuid; locked text; b record; company uuid; doc record; entry uuid; entry_no bigint; changed integer;
  violated text; state_col text; revision_col text; archived_col text; identity_col text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR (input ? 'arguments' AND jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object') THEN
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
  SELECT * INTO doc FROM north_star_internal.ledger_manual_plan(released,operation,company,draft_id,(input->>'expectedRevision')::bigint,false);
  IF doc.posting_digest IS NOT NULL THEN
    IF input->'arguments' IS DISTINCT FROM jsonb_build_object('postingDigest',doc.posting_digest)
      THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
  ELSIF input ? 'arguments' AND input->'arguments' <> '{}' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  <<journal>> BEGIN
    entry := north_star_internal.ledger_write_entry(released, company, 'manual', jsonb_build_object('civil', doc.civil),
      doc.currency, doc.lines, jsonb_build_object('operationReceiptId', invocation, 'entryOrdinal', 1,
        'sourceTypeId', b.header->>'entityId', 'recordId', draft_id, 'sourceHeaderRevision', doc.revision), NULL);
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
      IF prior.not_posted IS DISTINCT FROM 'zeroTotal' THEN RAISE EXCEPTION 'openItemPost.voidBeforeBooks'; END IF;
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

CREATE OR REPLACE FUNCTION platform.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; tax jsonb; storage jsonb; header jsonb; company uuid;
  facts jsonb; assessment platform.document_tax_assessments; components jsonb := '[]'; subtotal numeric; tax_sum numeric := 0;
  plan jsonb; entry uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() OR g.release_id IS DISTINCT FROM released
      OR g.operation_id IS DISTINCT FROM operation OR g.input->>'recordId' IS DISTINCT FROM item_id::text
      OR g.principal_id IS DISTINCT FROM nullif(current_setting('north_star.principal_id',true),'')::uuid THEN
    RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  binding := north_star_internal.open_item_post_binding(released,operation,g.capability_id);
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2' THEN
    PERFORM north_star_internal.open_item_post(grant_key,released,operation,item_id);
    RETURN; END IF;
  IF g.capability_id <> 'northstar.openitem:capability.open_item_issue' THEN RAISE EXCEPTION 'openItemPost.unboundGrant'; END IF;
  item := binding->'item'; tax := binding->'tax';
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE',header->>'physicalTableName') INTO company USING t,e,item_id;
  IF company IS NULL THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  facts := north_star_internal.open_item_post_facts(binding,storage,item_id,company);
  IF (facts->>'currentWrite')::boolean IS DISTINCT FROM true
      OR (facts->>'revision')::bigint IS DISTINCT FROM (g.input->>'expectedRevision')::bigint+1
      OR facts->>'state' IS DISTINCT FROM (CASE WHEN (facts->>'total')::numeric=0 THEN item#>>'{states,settled}' ELSE item#>>'{states,open}' END)
      THEN RAISE EXCEPTION 'openItemPost.recordChanged'; END IF;
  IF NOT EXISTS (SELECT FROM platform.open_item_issued_numbers n WHERE
      (n.tenant_id,n.environment_id,n.legal_entity_id,n.record_id,n.invocation_id,n.sequence_id)=(t,e,company,item_id,g.invocation_id,item#>>'{number,sequenceId}')) THEN
    RAISE EXCEPTION 'openItemPost.unboundNumber'; END IF;
  PERFORM north_star_internal.ledger_provision_company(company);
  PERFORM FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company) FOR SHARE;
  PERFORM FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines s WHERE (s.tenant_id,s.environment_id,s.item_id)=(t,e,open_item_post.item_id)
      AND s.released_at IS NULL AND (s.earned_through IS NULL OR s.earned_through > north_star_internal.ledger_civil_date(facts->>'day'))) THEN
    RAISE EXCEPTION 'openItemPost.unearnedSuppliedLine'; END IF;
  SELECT sum((l->>'base')::numeric) INTO subtotal FROM jsonb_array_elements(facts->'lines') l;
  IF tax IS NOT NULL THEN
    SELECT a.* INTO assessment FROM platform.document_tax_assessments a WHERE
      (a.tenant_id,a.environment_id,a.document_entity_id,a.record_id,a.invocation_id,a.company_id)=(t,e,item->>'entityId',item_id,g.invocation_id,company)
      AND NOT EXISTS (SELECT FROM platform.document_tax_withdrawals w WHERE (w.tenant_id,w.environment_id,w.assessment_id)=(t,e,a.assessment_id));
    IF NOT FOUND OR (assessment.currency_code,assessment.scale,assessment.direction,assessment.effect,assessment.subtotal,assessment.tax_point)
        IS DISTINCT FROM (facts->>'currency',(item->>'scale')::int,CASE item->>'direction' WHEN 'payable' THEN 'input' ELSE 'output' END,tax->>'effect',subtotal,
          north_star_internal.ledger_civil_date(coalesce(facts->>'taxPoint',facts->>'day')))
        OR assessment.tax_point_source IS DISTINCT FROM (CASE WHEN facts->>'taxPoint' IS NULL THEN 'documentDate' ELSE 'declared' END)
        THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l FULL JOIN
        (SELECT d.line_id,d.base,c.code FROM platform.document_tax_lines d JOIN platform.tax_catalog_codes c USING (tenant_id,environment_id,code_id)
          WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id)) assessed
        ON assessed.line_id=(l->>'lineId')::uuid
        WHERE assessed.line_id IS NULL OR l IS NULL OR assessed.base IS DISTINCT FROM (l->>'base')::numeric
          OR assessed.code IS DISTINCT FROM l->>'code') THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF EXISTS (SELECT FROM
        (SELECT (l->>'lineId')::uuid AS line_id, component AS component_id, l->>'reason' AS reason
          FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL
            regexp_split_to_table(l->>'exemptComponents','[[:space:],]+') component WHERE component <> '') stored
        FULL JOIN (SELECT c.line_id,c.component_id,c.exemption_scope,c.exemption_reason FROM platform.document_tax_line_components c
          WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id) AND c.exemption_scope IS NOT NULL) assessed
          USING (line_id,component_id)
        WHERE (stored.line_id,'line'::text,stored.reason) IS DISTINCT FROM (assessed.line_id,assessed.exemption_scope,assessed.exemption_reason)) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
    IF assessment.direction='input' THEN
      -- Enumerate the frozen code version's components so even a missing zero-cost row refuses.
      SELECT facts || jsonb_build_object('allocations',coalesce(jsonb_agg(jsonb_build_object('lineId',d.line_id,
          'componentId',k.component_id,'nonRecoverable',p.non_recoverable::text)), '[]'))
        INTO facts FROM platform.document_tax_lines d JOIN platform.tax_catalog_version_components k
          ON (k.tenant_id,k.environment_id,k.code_id,k.version)=(d.tenant_id,d.environment_id,d.code_id,d.code_version)
        LEFT JOIN platform.document_tax_line_components p
          ON (p.tenant_id,p.environment_id,p.assessment_id,p.line_id,p.component_id)=(d.tenant_id,d.environment_id,d.assessment_id,d.line_id,k.component_id)
        WHERE (d.tenant_id,d.environment_id,d.assessment_id)=(t,e,assessment.assessment_id); END IF;
    SELECT coalesce(jsonb_agg(jsonb_build_object('componentId',c.component_id,'tax',c.tax::text,'recoverable',c.recoverable::text) ORDER BY c.component_id),'[]'),
      coalesce(sum(c.tax),0) INTO components,tax_sum FROM platform.document_tax_component_totals c
      WHERE (c.tenant_id,c.environment_id,c.assessment_id)=(t,e,assessment.assessment_id);
    IF (tax_sum,tax_sum,subtotal+tax_sum) IS DISTINCT FROM (assessment.tax_total,(facts->>'taxTotal')::numeric,assessment.grand_total) THEN
      RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END IF;
  IF subtotal IS NULL OR (subtotal,subtotal+tax_sum) IS DISTINCT FROM ((facts->>'subtotal')::numeric,(facts->>'total')::numeric) THEN
    RAISE EXCEPTION 'openItemPost.unbalanced'; END IF;
  plan := north_star_internal.open_item_post_plan(binding,company,item_id,facts,components);
  IF g.input#>>'{arguments,postingDigest}' IS DISTINCT FROM plan->>'postingDigest' THEN RAISE EXCEPTION 'openItemPost.previewChanged'; END IF;
  IF plan->>'disposition'='posted' THEN
    entry := north_star_internal.ledger_write_entry(released,company,'posting',jsonb_build_object('civil',facts->>'day'),facts->>'currency',plan->'legs',
      jsonb_build_object('sourceTypeId',item->>'entityId','recordId',item_id,'sourceHeaderRevision',facts->'revision','sourceLineSetVersion',0,
        'ruleId',item#>>'{posting,id}','ruleVersion',item#>>'{posting,version}','reasonCode','openItem.issue','mapVersion',plan->'mapVersion',
        'lineSetDigest',g.input#>>'{arguments,lineSetDigest}','postingDigest',plan->>'postingDigest','grantId',grant_key),NULL); END IF;
  INSERT INTO platform.open_item_post_dispositions(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,entry_id,currency_code,not_posted)
    VALUES (t,e,company,item->>'entityId',item_id,'openItem.issue',grant_key,entry,facts->>'currency',nullif(plan->>'disposition','posted')); END $$;

REVOKE ALL ON FUNCTION north_star_internal.ledger_cost_member_valid(jsonb),
  north_star_internal.ledger_cost_target_sql(jsonb,jsonb,uuid,text),
  north_star_internal.ledger_dimension_role_guard() FROM PUBLIC;
REVOKE ALL ON FUNCTION north_star_internal.ledger_write_entry(uuid,uuid,text,jsonb,text,jsonb,jsonb,uuid) FROM PUBLIC;

-- Same journal-read authority, inclusive whole accounting months and currency
-- boundaries as ledger_read_balances. STABLE keeps all reads on one snapshot.
CREATE FUNCTION platform.ledger_read_cost_object_pl(company uuid, from_month date, through_month date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  released uuid; catalog jsonb; storage jsonb; grouped jsonb; row_data jsonb; result jsonb := '[]';
  object_member jsonb; label text; target_sql text; reconciled boolean; cutover timestamptz; BEGIN
  IF NOT north_star_internal.ledger_may_read(company) THEN RAISE EXCEPTION 'ledger.readUnavailable'; END IF;
  IF from_month IS NULL OR through_month IS NULL OR through_month<from_month
    OR extract(day FROM from_month)<>1 OR extract(day FROM through_month)<>1 THEN RAISE EXCEPTION 'ledger.invalidPeriod'; END IF;
  SELECT p.release_id INTO released FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
  IF catalog IS NULL THEN RAISE EXCEPTION 'ledger.readUnavailable'; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  WITH accounts AS (
    SELECT a.account_id,r.role_class FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,company) AND r.role_class IN ('income','expense')
  ), attributed AS (
    SELECT l.account_id,l.currency_code,x.accounting_date-(extract(day FROM x.accounting_date)::int-1) AS month,
      a.role_class,s.members->0 AS member,
      sum(CASE WHEN l.side='D' THEN l.amount ELSE 0 END) AS debits,sum(CASE WHEN l.side='C' THEN l.amount ELSE 0 END) AS credits
      FROM platform.ledger_lines l JOIN accounts a USING(account_id)
      JOIN platform.ledger_entries x USING(tenant_id,environment_id,entry_id,company_id,currency_code)
      LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND x.accounting_date>=from_month
        AND x.accounting_date<through_month + interval '1 month'
      GROUP BY l.account_id,l.currency_code,month,a.role_class,s.members->0
  ), summed AS (
    SELECT account_id,currency_code,month,sum(debits) AS debits,sum(credits) AS credits FROM attributed GROUP BY 1,2,3
  ), balances AS (
    SELECT b.account_id,b.currency_code,b.accounting_month AS month,b.debit_total,b.credit_total
      FROM platform.ledger_balances b JOIN accounts a USING(account_id)
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company) AND b.accounting_month BETWEEN from_month AND through_month
  ), breakdown AS (
    SELECT month,currency_code,member,
      sum(CASE WHEN role_class='income' THEN credits-debits ELSE 0 END) AS income,
      sum(CASE WHEN role_class='expense' THEN debits-credits ELSE 0 END) AS expense
      FROM attributed GROUP BY month,currency_code,member
  )
  SELECT NOT EXISTS (SELECT FROM summed FULL JOIN balances USING(account_id,currency_code,month)
      WHERE (summed.debits,summed.credits) IS DISTINCT FROM (balances.debit_total,balances.credit_total)),
    (SELECT coalesce(jsonb_agg(jsonb_build_object('month',month,'currency',currency_code,'costObject',member,
      'incomeMinor',income::text,'expenseMinor',expense::text) ORDER BY month,currency_code,member NULLS LAST),'[]') FROM breakdown)
    INTO reconciled,grouped;
  IF NOT reconciled THEN RETURN jsonb_build_object('status','withheld'); END IF;
  FOR row_data IN SELECT value FROM jsonb_array_elements(grouped) LOOP
    object_member := row_data->'costObject';
    IF object_member <> 'null'::jsonb THEN
      target_sql := north_star_internal.ledger_cost_target_sql(catalog,storage,company,object_member->>'entityId');
      IF target_sql IS NULL THEN RETURN jsonb_build_object('status','withheld'); END IF;
      EXECUTE target_sql INTO label USING t,e,company,(object_member->>'recordId')::uuid;
      IF label IS NULL THEN RETURN jsonb_build_object('status','withheld'); END IF;
    ELSE label := 'Unassigned'; END IF;
    result := result || jsonb_build_array(row_data || jsonb_build_object('label',label)); END LOOP;
  SELECT applied_at INTO STRICT cutover FROM north_star_internal.schema_migrations WHERE name ~ '^[0-9]+_ledger_cost_objects[.]sql$';
  RETURN jsonb_build_object('status','available','cutover',cutover,'rows',result); END $$;
REVOKE ALL ON FUNCTION platform.ledger_read_cost_object_pl(uuid,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_read_cost_object_pl(uuid,date,date) TO north_star_runtime;

-- The released exact get can show this record's monthly figures. The company
-- read remains the sole aggregator; none of its other rows cross this boundary.
CREATE FUNCTION north_star_internal.ledger_record_pl(released uuid, company uuid, entity text, record_id uuid, query_id text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; storage jsonb; target_sql text; visible boolean; report jsonb; months jsonb; BEGIN
  IF NOT north_star_internal.ledger_may_read(company) OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN RETURN NULL; END IF;
  catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(catalog->'types') d WHERE d->>'entityId'=entity AND d#>>'{read,queryId}'=query_id)
    THEN RETURN NULL; END IF;
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  target_sql := north_star_internal.ledger_cost_target_sql(catalog,storage,company,entity);
  IF target_sql IS NULL THEN RETURN NULL; END IF;
  EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO visible USING t,e,company,record_id;
  IF NOT visible THEN RETURN NULL; END IF;
  report := platform.ledger_read_cost_object_pl(company,'0001-01-01','9999-12-01');
  IF report->>'status' <> 'available' THEN RETURN jsonb_build_object('status','withheld'); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('month',v->>'month','currency',v->>'currency',
      'income',round((v->>'incomeMinor')::numeric / power(10::numeric,c.minor_unit),c.minor_unit)::text,
      'expense',round((v->>'expenseMinor')::numeric / power(10::numeric,c.minor_unit),c.minor_unit)::text)
      ORDER BY v->>'month',v->>'currency'),'[]') INTO months
    FROM jsonb_array_elements(report->'rows') v JOIN platform.ledger_currencies c ON c.currency_code=v->>'currency'
    WHERE v#>>'{costObject,entityId}'=entity AND v#>>'{costObject,recordId}'=record_id::text;
  RETURN jsonb_build_object('status','available','cutover',report->>'cutover','months',months); END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_record_pl(uuid,uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.ledger_record_pl(uuid,uuid,text,uuid,text) TO north_star_module_runtime;
