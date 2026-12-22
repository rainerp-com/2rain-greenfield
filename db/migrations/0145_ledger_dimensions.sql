-- ME-3a LEDGER-DIMENSIONS. A ledger dimension set holds one to four members,
-- one per kind, strictly sorted by dimension ID. X21's cost object is the
-- costObject kind; a release declares up to three further kinds in its
-- ledgerDimensions catalog member. A one-member cost-object set keeps the
-- exact bytes, the set ID and the legs X21 wrote.
CREATE FUNCTION north_star_internal.ledger_dimension_member_valid(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(member = jsonb_build_object('dimensionId',member->>'dimensionId',
    'entityId',member->>'entityId','recordId',member->>'recordId')
    AND member->>'dimensionId' ~ '^[a-z][A-Za-z0-9]{0,63}$'
    AND length(member->>'entityId') <= 180
    AND member->>'entityId' ~ '^[a-z][a-z0-9]*([.][a-z][a-z0-9]*)+:[a-z][a-z0-9]*([._-][a-z0-9]+)*$'
    AND member->>'recordId' ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$',false)
$$;

-- Shape, one member per kind and order; never kind names (tenant-declared).
CREATE FUNCTION north_star_internal.ledger_dimension_set_valid(members jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN jsonb_typeof(members) = 'array' THEN coalesce(jsonb_array_length(members) BETWEEN 1 AND 4
    AND NOT EXISTS (SELECT FROM jsonb_array_elements(members) WITH ORDINALITY x(m,i)
      WHERE NOT north_star_internal.ledger_dimension_member_valid(m)
        OR (i > 1 AND NOT (members->((i-2)::integer)->>'dimensionId') COLLATE "C" < (m->>'dimensionId') COLLATE "C")),false)
    ELSE false END
$$;

-- A line's non-cost-object kinds: one to three, sorted, never costObject.
CREATE FUNCTION north_star_internal.ledger_dimension_list_valid(dimensions jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN jsonb_typeof(dimensions) = 'array' THEN north_star_internal.ledger_dimension_set_valid(dimensions)
    AND jsonb_array_length(dimensions) <= 3 AND NOT dimensions @> '[{"dimensionId":"costObject"}]' ELSE false END
$$;

-- The stored member list of a line: its cost object and its other kinds, sorted.
CREATE FUNCTION north_star_internal.ledger_dimension_join(cost_object jsonb, dimensions jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_agg(m ORDER BY m->>'dimensionId' COLLATE "C") FROM (
    SELECT cost_object WHERE cost_object IS NOT NULL
    UNION ALL SELECT value FROM jsonb_array_elements(CASE WHEN jsonb_typeof(dimensions) = 'array' THEN dimensions ELSE '[]' END)) x(m)
$$;

-- The inverse, for a mirror: the line shape the writer accepted.
CREATE FUNCTION north_star_internal.ledger_dimension_split(members jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((SELECT jsonb_build_object('costObject',m) FROM jsonb_array_elements(members) m
      WHERE m->>'dimensionId' = 'costObject'),'{}'::jsonb)
    || coalesce((SELECT jsonb_build_object('dimensions',jsonb_agg(m ORDER BY i)) FROM jsonb_array_elements(members) WITH ORDINALITY x(m,i)
      WHERE m->>'dimensionId' <> 'costObject' HAVING count(*) > 0),'{}'::jsonb)
$$;

ALTER TABLE platform.ledger_dimension_sets DROP CONSTRAINT ledger_dimension_sets_members_check;
ALTER TABLE platform.ledger_dimension_sets ADD CONSTRAINT ledger_dimension_sets_members
  CHECK (north_star_internal.ledger_dimension_set_valid(members));

-- A declared kind's target read, with the pinned get permission in this
-- company. A company-owned type is read in the entry company. A tenant-shared
-- type (amendment 10, a ruling change from X21's "refuse tenant-shared
-- targets") is a separate branch: shared storage, a shared declaration, a
-- live, unarchived row. The cost-object kind never reaches this function.
-- A kind is keyed on (dimension ID, entity): the check never depends on the
-- compiler having refused two kinds that share one dimension ID.
CREATE FUNCTION north_star_internal.ledger_dimension_target_sql(catalog jsonb, storage jsonb, company uuid, dimension text, entity text)
RETURNS text LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN s#>>'{legalEntity,familyClassification}' = 'entityOwned' AND d->>'shared' = 'false' THEN
      format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id=$3 AND %I=$4 AND %I IS NULL',
        north_star_internal.ledger_bound_column(s,d#>>'{read,labelFieldId}'),s->>'physicalTableName',
        s#>>'{recordIdentity,column}',s#>>'{archive,archivedAtColumn}')
    WHEN NOT s ? 'legalEntity' AND d->>'shared' = 'true' THEN
      format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND $3::uuid IS NOT NULL AND %I=$4 AND %I IS NULL',
        north_star_internal.ledger_bound_column(s,d#>>'{read,labelFieldId}'),s->>'physicalTableName',
        s#>>'{recordIdentity,column}',s#>>'{archive,archivedAtColumn}') END
    FROM jsonb_array_elements(catalog->'kinds') d JOIN jsonb_array_elements(storage->'entities') s
      ON s->>'entityId'=d->>'entityId'
    WHERE d->>'dimensionId'=dimension AND d->>'entityId'=entity AND dimension <> 'costObject'
      AND north_star_internal.ledger_may(company,d#>>'{read,permissionId}',d#>>'{read,resourceId}')
$$;

CREATE OR REPLACE FUNCTION north_star_internal.ledger_write_entry(
  released uuid, company uuid, kind text, date_basis jsonb, currency text, lines jsonb, provenance jsonb, original_entry uuid
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  recorded timestamptz := clock_timestamp();
  entry uuid := gen_random_uuid();
  period platform.ledger_companies;
  entry_day date; entry_month date; entry_no bigint; digest text;
  member jsonb; stored_set uuid; set_ids jsonb := '{}'; original_sets jsonb; cost_catalog jsonb; dimension_catalog jsonb;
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
             CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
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
    IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR line - ARRAY['accountId','roleId','qualifier','side','amount','costObject','dimensions','expectedRoleId'] <> '{}'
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
    IF line ? 'dimensions' AND NOT north_star_internal.ledger_dimension_list_valid(line->'dimensions')
      THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
    IF line ? 'dimensions' AND (acct.role_class NOT IN ('income','expense') OR line_role <> acct.kind_role_id
        OR acct.control_subledger_id IS NOT NULL) THEN RAISE EXCEPTION 'ledger.dimensionRole'; END IF;
    accepted := accepted || jsonb_build_array(jsonb_build_object('n', n, 'accountId', account, 'roleId', line_role,
      'qualifier', line->'qualifier', 'side', line->>'side', 'amount', (line->>'amount')::bigint) ||
      CASE WHEN line ? 'costObject' THEN jsonb_build_object('costObject',line->'costObject') ELSE '{}'::jsonb END ||
      CASE WHEN line ? 'dimensions' THEN jsonb_build_object('dimensions',line->'dimensions') ELSE '{}'::jsonb END); END LOOP;
  -- IDs and amounts only: labels never enter the digest.
  digest := encode(sha256(convert_to(jsonb_build_object('company', company, 'kind', kind, 'currency', currency,
    'accountingDate', to_char(entry_day, 'YYYY-MM-DD'), 'lines', accepted,
    'provenance', coalesce(provenance, '{}'))::text, 'UTF8')), 'hex');
  IF EXISTS (SELECT FROM jsonb_array_elements(accepted) l JOIN platform.ledger_origin_accounts d
      ON (d.tenant_id,d.environment_id,d.company_id,d.account_id)=(t,e,company,(l->>'accountId')::uuid))
    AND NOT EXISTS (SELECT FROM north_star_internal.ledger_claimed_origins c
      WHERE (c.tenant_id,c.environment_id,c.company_id,c.release_id,c.claimed_xact,c.inputs_digest)=
        (t,e,company,released,pg_current_xact_id(),digest)
        AND c.original_entry_id IS NOT DISTINCT FROM original_entry) THEN
    RAISE EXCEPTION 'ledger.originClaimRequired'; END IF;
  IF original_entry IS NULL AND (jsonb_path_exists(accepted,'$[*].costObject') OR jsonb_path_exists(accepted,'$[*].dimensions')) THEN
    cost_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
    dimension_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerDimensions';
    storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
    -- ME-3a: every distinct member of every line, in (dimensionId, entityId, recordId) order.
    FOR member IN SELECT m FROM (SELECT DISTINCT x.m FROM jsonb_array_elements(accepted) leg,
        jsonb_array_elements(north_star_internal.ledger_dimension_join(leg->'costObject',leg->'dimensions')) x(m)) members
        ORDER BY (m->>'dimensionId') COLLATE "C",(m->>'entityId') COLLATE "C",(m->>'recordId') COLLATE "C" LOOP
      IF member->>'dimensionId' = 'costObject' THEN
        target_sql := north_star_internal.ledger_cost_target_sql(cost_catalog,storage,company,member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
      ELSE
        IF NOT EXISTS (SELECT FROM jsonb_array_elements(dimension_catalog->'kinds') d
            WHERE d->>'dimensionId'=member->>'dimensionId' AND d->>'entityId'=member->>'entityId')
          THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
        target_sql := north_star_internal.ledger_dimension_target_sql(dimension_catalog,storage,company,member->>'dimensionId',member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ' FOR SHARE NOWAIT)' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF; END LOOP;
    -- All targets are held. Concurrent interns acquire missing unique keys in the same order.
    FOR member IN SELECT m FROM (SELECT DISTINCT north_star_internal.ledger_dimension_join(leg->'costObject',leg->'dimensions') AS m
        FROM jsonb_array_elements(accepted) leg WHERE leg ? 'costObject' OR leg ? 'dimensions') members ORDER BY m::text COLLATE "C" LOOP
      INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,members)
        VALUES(t,e,company,member) ON CONFLICT (tenant_id,environment_id,company_id,members) DO NOTHING;
      SELECT s.set_id INTO STRICT stored_set FROM platform.ledger_dimension_sets s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.members)=(t,e,company,member);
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
        ELSE (set_ids->>(north_star_internal.ledger_dimension_join(a->'costObject',a->'dimensions')::text))::uuid END FROM jsonb_array_elements(accepted) a;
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
        AND o#>>'{documentPosting,bindingVersion}' IN ('documentPosting/v1','documentPosting/v2','documentPosting/v3');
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

-- One economic plan for confirmation and guarded posting, now over every bound
-- kind. A v2 binding yields the same lines, rows and digest as before.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_manual_plan(released uuid,operation text,company uuid,draft_id uuid,
  expected_revision bigint,reviewing boolean,OUT revision bigint,OUT state text,OUT currency text,OUT civil text,OUT lines jsonb,
  OUT rows jsonb,OUT posting_digest text) RETURNS record
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  b record; doc record; minor smallint; line jsonb; account uuid; side text; account_role text;
  bound jsonb := '[]'; dim jsonb; cost_link jsonb; source_read jsonb; target_expr text := 'NULL::uuid'; role_class text; member jsonb;
  catalog jsonb; dimension_catalog jsonb; storage jsonb; target_sql text; label text; labels jsonb; amount_text text;
  refusal text; target text; i integer;
  identity_col text; revision_col text; archived_col text; state_col text; parent_col text; BEGIN
  SELECT * INTO b FROM north_star_internal.ledger_document_binding(released,operation);
  identity_col := b.header#>>'{recordIdentity,column}';
  revision_col := b.header#>>'{optimisticRevision,column}';
  archived_col := b.header#>>'{archive,archivedAtColumn}';
  state_col := north_star_internal.ledger_bound_column(b.header,b.binding#>>'{state,field}');
  parent_col := b.relation#>>'{relationColumn,physicalName}';
  lines := '[]'; rows := '[]';
  -- ME-3a: X21's one cost-object binding is the costObject kind of the same
  -- list; a v3 binding carries one to four kinds sorted by dimension ID.
  IF b.binding ? 'costObject' THEN
    bound := jsonb_build_array(jsonb_build_object('dimensionId','costObject') || (b.binding->'costObject'));
  ELSIF b.binding ? 'dimensions' THEN bound := b.binding->'dimensions'; END IF;
  IF reviewing THEN
    IF jsonb_array_length(bound) = 0 OR NOT EXISTS (SELECT FROM platform.active_release_pointers ptr
      WHERE (ptr.tenant_id,ptr.environment_id,ptr.release_id)=(tenant,environment,released))
      OR NOT north_star_internal.ledger_may(company,'northstar.ledger:permission.journal_post','northstar.ledger:capability.journal')
      OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=operation
        AND north_star_internal.ledger_may(company,op->>'permissionId',b.header->>'entityId'))
      THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
    catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
    dimension_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerDimensions';
    storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'); END IF;
  IF jsonb_array_length(bound) > 0 THEN
    target_expr := 'jsonb_build_array(';
    FOR dim, i IN SELECT value, ordinality FROM jsonb_array_elements(bound) WITH ORDINALITY LOOP
      refusal := CASE WHEN dim->>'dimensionId' = 'costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END;
      SELECT r INTO STRICT cost_link FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.storage-target')->'relations') r WHERE r->>'relationId'=dim->>'relationId';
      SELECT v INTO source_read FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.query-catalog')#>CASE WHEN b.binding ? 'costObject' THEN '{ledgerCostObjects,sources}'::text[]
          ELSE '{ledgerDimensions,sources}'::text[] END) v WHERE v->>'operationId'=operation
          AND (b.binding ? 'costObject' OR v->>'dimensionId'=dim->>'dimensionId');
      IF NOT north_star_internal.ledger_may(company,source_read#>>'{read,permissionId}',source_read#>>'{read,resourceId}')
        THEN RAISE EXCEPTION '%', refusal; END IF;
      IF reviewing AND (NOT north_star_internal.ledger_may(company,source_read#>>'{headerRead,permissionId}',source_read#>>'{headerRead,resourceId}')
          OR NOT north_star_internal.ledger_may(company,source_read#>>'{lineRead,permissionId}',source_read#>>'{lineRead,resourceId}'))
        THEN RAISE EXCEPTION '%', refusal; END IF;
      bound := jsonb_set(bound, ARRAY[(i-1)::text], dim || jsonb_build_object('link', cost_link));
      target_expr := target_expr || CASE WHEN i > 1 THEN ',' ELSE '' END || format('%s.%I',
        CASE dim->>'scope' WHEN 'header' THEN 'h' ELSE 'l' END, cost_link#>>'{relationColumn,physicalName}'); END LOOP;
    target_expr := target_expr || ')'; END IF;
  -- The one read, a statement of its own after the lock: the header and its
  -- live lines in line-number order.
  EXECUTE format(
    'SELECT h.%1$I AS revision, h.%2$I AS state, h.%3$I AS kind, h.%4$I AS currency,'
    ' to_char(h.%5$I, ''YYYY-MM-DD'') AS civil, (SELECT coalesce(jsonb_agg(jsonb_build_object(''number'', l.%6$I,'
    ' ''account'', l.%7$I, ''side'', l.%8$I, ''amount'', l.%9$I, ''targets'', %16$s) ORDER BY l.%6$I), ''[]'') FROM north_star_module.%10$I l'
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
    member := '{}'; labels := '[]';
    FOR dim, i IN SELECT value, ordinality FROM jsonb_array_elements(bound) WITH ORDINALITY LOOP
      cost_link := dim->'link'; target := line->'targets'->>(i-1);
      refusal := CASE WHEN dim->>'dimensionId' = 'costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END;
      IF target IS NULL AND NOT (cost_link#>>'{relationColumn,nullable}')::boolean
        THEN RAISE EXCEPTION '%', refusal; END IF;
      label := CASE WHEN role_class IN ('income','expense') THEN 'Unassigned' ELSE '' END;
      IF target IS NOT NULL AND (dim->>'scope'='line' OR role_class IN ('income','expense')) THEN
        IF dim->>'dimensionId' = 'costObject' THEN
          member := member || jsonb_build_object('costObject',jsonb_build_object('dimensionId','costObject','entityId',cost_link->>'targetEntityId',
            'recordId',target));
        ELSE
          member := member || jsonb_build_object('dimensions',coalesce(member->'dimensions','[]') || jsonb_build_array(jsonb_build_object(
            'dimensionId',dim->>'dimensionId','entityId',cost_link->>'targetEntityId','recordId',target))); END IF;
        IF reviewing THEN
          IF role_class NOT IN ('income','expense') THEN
            RAISE EXCEPTION '%', CASE WHEN dim->>'dimensionId' = 'costObject' THEN 'ledger.costObjectRole' ELSE 'ledger.dimensionRole' END; END IF;
          target_sql := CASE WHEN dim->>'dimensionId' = 'costObject'
            THEN north_star_internal.ledger_cost_target_sql(catalog,storage,company,cost_link->>'targetEntityId')
            ELSE north_star_internal.ledger_dimension_target_sql(dimension_catalog,storage,company,dim->>'dimensionId',
              cost_link->>'targetEntityId') END;
          IF target_sql IS NULL THEN RAISE EXCEPTION '%', refusal; END IF;
          EXECUTE target_sql INTO label USING tenant,environment,company,target::uuid;
          IF label IS NULL THEN RAISE EXCEPTION '%', refusal; END IF; END IF; END IF;
      labels := labels || to_jsonb(label); END LOOP;
    IF reviewing THEN
      amount_text := round((line->>'amount')::numeric,minor)::text;
      rows := rows || jsonb_build_array(jsonb_build_array(line->>'account',
        CASE side WHEN 'D' THEN amount_text ELSE '' END,CASE side WHEN 'C' THEN amount_text ELSE '' END) || labels); END IF;
    IF jsonb_array_length(bound) > 0 THEN member := member || jsonb_build_object('expectedRoleId',account_role); END IF;
    lines := lines || jsonb_build_array(jsonb_build_object('accountId', account, 'side', side,
      'amount', north_star_internal.ledger_minor_units((line->>'amount')::numeric, minor)) || member); END LOOP;
  revision := doc.revision; state := doc.state; currency := doc.currency; civil := doc.civil;
  IF jsonb_array_length(bound) > 0 THEN
    posting_digest := encode(sha256(convert_to(jsonb_build_array(company,draft_id,revision,civil,currency,lines)::text,'UTF8')),'hex'); END IF;
  RETURN; END $$;

-- X21's cost-object P&L reads the costObject member of a set, wherever it sorts.
CREATE OR REPLACE FUNCTION platform.ledger_read_cost_object_pl(company uuid, from_month date, through_month date) RETURNS jsonb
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
      a.role_class,jsonb_path_query_first(s.members,'$[*] ? (@.dimensionId == "costObject")') AS member,
      sum(CASE WHEN l.side='D' THEN l.amount ELSE 0 END) AS debits,sum(CASE WHEN l.side='C' THEN l.amount ELSE 0 END) AS credits
      FROM platform.ledger_lines l JOIN accounts a USING(account_id)
      JOIN platform.ledger_entries x USING(tenant_id,environment_id,entry_id,company_id,currency_code)
      LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND x.accounting_date>=from_month
        AND x.accounting_date<through_month + interval '1 month'
      GROUP BY l.account_id,l.currency_code,month,a.role_class,member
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

REVOKE ALL ON FUNCTION north_star_internal.ledger_dimension_member_valid(jsonb),
  north_star_internal.ledger_dimension_set_valid(jsonb),
  north_star_internal.ledger_dimension_list_valid(jsonb),
  north_star_internal.ledger_dimension_join(jsonb,jsonb),
  north_star_internal.ledger_dimension_split(jsonb),
  north_star_internal.ledger_dimension_target_sql(jsonb,jsonb,uuid,text,text) FROM PUBLIC;
