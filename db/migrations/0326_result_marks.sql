-- SHOP-RESULT-1A: the mark that says which shop, department or place an income or
-- a cost belongs to, on journals, invoices, bills and credit notes. The company
-- names the kind and what gives it; without that every plan, digest and entry is
-- the same to the byte as before.
--
-- 1. A line's own link gives the mark, else the link of its paper. Only income and
--    cost lines take one: the paper's passes a balance line by, one named on such a
--    line itself is refused in words. A dated line hands it to its months.
-- 2. The DATABASE works out where a mark comes from. CHOSEN (typed in a journal):
--    asked and held as before, with a lock that goes together with an archive and a
--    plain edit. DERIVED (the saved paper names it): the company and the record are
--    checked, never the poster's right nor an archive, and nothing is held. COPIED
--    (a month from its schedule, a credit from the entry of its invoice): not asked.
-- 3. 0319's column of the schedule and its proof of a copy hold every mark now.
-- No role, permission, account kind, grant or table. One column has a new name.

-- The marks of a dated line: a set as ledger_dimension_sets holds it, the record
-- that collects costs among them. Until here it held that record alone.
ALTER TABLE platform.ledger_recognition_schedule DROP CONSTRAINT ledger_recognition_schedule_cost_object_check;
ALTER TABLE platform.ledger_recognition_schedule ALTER COLUMN cost_object TYPE jsonb
  USING CASE WHEN cost_object IS NOT NULL THEN jsonb_build_array(cost_object) END;
ALTER TABLE platform.ledger_recognition_schedule RENAME COLUMN cost_object TO marks;
ALTER TABLE platform.ledger_recognition_schedule ADD CONSTRAINT ledger_recognition_schedule_marks_check
  CHECK (marks IS NULL OR north_star_internal.ledger_dimension_set_valid(marks));
ALTER INDEX platform.ledger_recognition_schedule_cost_object RENAME TO ledger_recognition_schedule_marks;

-- The mark of a paper's line, in the writer's words. What the paper gives
-- (`paperDimensions`) counts only on income and cost, and only for a kind the line
-- does not name itself.
CREATE FUNCTION north_star_internal.open_item_line_mark(line jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN line ? 'costObject' THEN jsonb_build_object('costObject', line->'costObject') ELSE '{}'::jsonb END
    || coalesce((SELECT jsonb_build_object('dimensions', jsonb_agg(x.m ORDER BY x.m->>'dimensionId' COLLATE "C")) FROM (
        SELECT o AS m FROM jsonb_array_elements(coalesce(line->'dimensions', '[]')) o
        UNION ALL SELECT p FROM jsonb_array_elements(coalesce(line->'paperDimensions', '[]')) p
          WHERE EXISTS (SELECT FROM platform.ledger_core_roles r WHERE r.role_id = line->>'role'
              AND r.role_class IN ('income','expense') AND r.control_subledger_id IS NULL)
            AND NOT EXISTS (SELECT FROM jsonb_array_elements(coalesce(line->'dimensions', '[]')) o
              WHERE o->>'dimensionId' = p->>'dimensionId')) x HAVING count(*) > 0), '{}'::jsonb) $$;

-- What a saved paper names by the links its type declares: `paper`, the members of
-- the paper itself, and `lines`, those of each live line by its ID.
CREATE FUNCTION north_star_internal.open_item_saved_marks(links jsonb, storage jsonb, entity text, item_lines jsonb, company uuid, record uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  link jsonb; rel jsonb; parent jsonb; source jsonb; target text; found jsonb; paper jsonb := '[]'; by_line jsonb := '{}'; BEGIN
  FOR link IN SELECT l FROM jsonb_array_elements(links) l ORDER BY l->>'dimensionId' COLLATE "C" LOOP
    IF link ? 'headerRelationId' THEN
      SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = link->>'headerRelationId'
        AND r->>'sourceEntityId' = entity AND r->>'ownership' = 'reference';
      SELECT s INTO STRICT source FROM jsonb_array_elements(storage->'entities') s WHERE s->>'entityId' = entity AND s ? 'legalEntity';
      EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
        rel#>>'{relationColumn,physicalName}', source->>'physicalTableName') INTO target USING t, e, record, company;
      IF target IS NOT NULL THEN
        paper := paper || jsonb_build_array(jsonb_build_object('dimensionId', link->>'dimensionId', 'entityId', rel->>'targetEntityId',
          'recordId', target)); END IF; END IF;
    IF link ? 'lineRelationId' THEN
      SELECT r INTO STRICT parent FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = item_lines->>'relationId'
        AND r->>'ownership' = 'parentScopedChild' AND r->>'targetEntityId' = entity;
      SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId' = link->>'lineRelationId'
        AND r->>'sourceEntityId' = parent->>'sourceEntityId' AND r->>'ownership' = 'reference';
      SELECT s INTO STRICT source FROM jsonb_array_elements(storage->'entities') s WHERE s->>'entityId' = parent->>'sourceEntityId' AND s ? 'legalEntity';
      EXECUTE format('SELECT coalesce(jsonb_object_agg(record_id::text, %1$I::text), ''{}'') FROM north_star_module.%2$I
          WHERE (tenant_id,environment_id,%3$I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL AND %1$I IS NOT NULL',
        rel#>>'{relationColumn,physicalName}', source->>'physicalTableName', parent#>>'{relationColumn,physicalName}')
        INTO found USING t, e, record, company;
      SELECT coalesce(jsonb_object_agg(k, coalesce(by_line->k, '[]') || CASE WHEN found ? k THEN jsonb_build_array(jsonb_build_object(
            'dimensionId', link->>'dimensionId', 'entityId', rel->>'targetEntityId', 'recordId', found->>k)) ELSE '[]'::jsonb END), '{}')
        INTO by_line FROM (SELECT jsonb_object_keys(by_line || found) AS k) keys; END IF; END LOOP;
  RETURN jsonb_build_object('paper', paper, 'lines', by_line); END $$;

-- The entry an issued paper was booked with.
CREATE FUNCTION north_star_internal.open_item_issue_entry(company uuid, entity text, record uuid) RETURNS uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT x.entry_id FROM platform.ledger_entries x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.source_type_id, x.record_id, x.reason_code, x.entry_kind)
      = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, entity, record,
        'openItem.issue', 'posting') $$;

-- Each line with the marks its paper gives. A credit that takes back invoice lines
-- has none of its own: each of its lines takes the set that its invoice line was
-- booked with. The invoice says which one; its entry has the last word, because an
-- invoice booked before the kind existed holds none.
CREATE FUNCTION north_star_internal.open_item_marked_facts(binding jsonb, storage jsonb, item_id uuid, company uuid, facts jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb := binding->'item'; links jsonb := item#>'{posting,counterRole,dimensionLinks}'; credits jsonb := item->'credits';
  invoice jsonb := credits->'invoice'; saved jsonb; names jsonb; own jsonb; billed uuid; taken jsonb; entry uuid; line jsonb; mark jsonb;
  booked jsonb; lines jsonb := '[]'; BEGIN
  IF links IS NOT NULL THEN
    saved := north_star_internal.open_item_saved_marks(links, storage, item->>'entityId', item->'lines', company, item_id);
    IF saved = '{"paper": [], "lines": {}}' THEN RETURN facts; END IF;
    RETURN facts || jsonb_build_object('lines', (SELECT coalesce(jsonb_agg(l
        || CASE WHEN saved->'lines' ? (l->>'lineId') THEN jsonb_build_object('dimensions', saved#>ARRAY['lines', l->>'lineId']) ELSE '{}'::jsonb END
        || CASE WHEN saved->'paper' <> '[]' THEN jsonb_build_object('paperDimensions', saved->'paper') ELSE '{}'::jsonb END ORDER BY n), '[]')
      FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l, n))); END IF;
  IF invoice->'dimensionLinks' IS NULL THEN RETURN facts; END IF;
  own := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
    own#>>ARRAY['at', credits->>'invoiceRelationId'], own->>'table') INTO billed USING t, e, item_id, company;
  entry := north_star_internal.open_item_issue_entry(company, invoice->>'entityId', billed);
  -- Without an invoice in the books the credit is refused in words by its plan.
  IF entry IS NULL THEN RETURN facts; END IF;
  saved := north_star_internal.open_item_saved_marks(invoice->'dimensionLinks', storage, invoice->>'entityId', invoice->'lines', company, billed);
  names := north_star_internal.open_item_credit_names(storage, item#>>'{lines,entityId}');
  EXECUTE format('SELECT coalesce(jsonb_object_agg(record_id::text, %I::text), ''{}'') FROM north_star_module.%I
      WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    names#>>ARRAY['at', credits->>'lineRelationId'], names->>'table', names#>>ARRAY['at', item#>>'{lines,relationId}'])
    INTO taken USING t, e, item_id, company;
  FOR line IN SELECT l FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l, n) ORDER BY n LOOP
    mark := coalesce(north_star_internal.open_item_line_mark(line || jsonb_build_object('paperDimensions', saved->'paper',
      'dimensions', coalesce(saved#>ARRAY['lines', taken->>(line->>'lineId')], '[]')))->'dimensions', '[]');
    SELECT jsonb_agg(DISTINCT coalesce(s.members, '[]')) INTO booked FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
      WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id, l.role_id) = (t, e, company, entry, line->>'role');
    IF booked IS NOT NULL AND NOT EXISTS (SELECT FROM jsonb_array_elements(booked) b WHERE b = mark) THEN
      IF jsonb_array_length(booked) > 1 THEN RAISE EXCEPTION 'openItemPost.creditMarkUnknown'; END IF;
      mark := booked->0; END IF;
    lines := lines || jsonb_build_array(line || north_star_internal.ledger_dimension_split(mark)); END LOOP;
  RETURN facts || jsonb_build_object('lines', lines); END $$;

-- 0188's facts of a line, with its marks.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_saved_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  facts jsonb := north_star_internal.open_item_marked_facts(binding,storage,item_id,company,
    north_star_internal.open_item_post_line_facts(binding,storage,item_id,company));
  link_id text := binding#>>'{item,posting,counterRole,costObjectLink}'; rel jsonb; link jsonb; child jsonb; linked jsonb; BEGIN
  IF link_id IS NULL OR NOT (binding->'item' ? 'lines') THEN RETURN facts; END IF;
  SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=binding#>>'{item,lines,relationId}'
    AND r->>'ownership'='parentScopedChild' AND r->>'targetEntityId'=binding#>>'{item,entityId}';
  SELECT r INTO STRICT link FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=link_id
    AND r->>'sourceEntityId'=rel->>'sourceEntityId' AND r->>'ownership'='reference';
  SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId'=rel->>'sourceEntityId' AND c ? 'legalEntity';
  EXECUTE format('SELECT coalesce(jsonb_object_agg(record_id::text,%I),''{}'') FROM north_star_module.%I
      WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4) AND archived_at IS NULL AND %I IS NOT NULL',
    link#>>'{relationColumn,physicalName}',child->>'physicalTableName',rel#>>'{relationColumn,physicalName}',
    link#>>'{relationColumn,physicalName}') INTO linked USING t,e,item_id,company;
  RETURN facts || jsonb_build_object('lines',(SELECT coalesce(jsonb_agg(CASE WHEN linked ? (l->>'lineId') THEN
      l || jsonb_build_object('costObject',jsonb_build_object('dimensionId','costObject','entityId',link->>'targetEntityId',
        'recordId',linked->>(l->>'lineId'))) ELSE l END ORDER BY n),'[]')
    FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l,n))); END $$;

-- 0188's plan: a counter leg is one leg for each mark, not for each record alone.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_counter_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE plan jsonb; minor smallint; legs jsonb := '[]'; leg jsonb; part record; parts bigint; BEGIN
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l WHERE l ?| ARRAY['costObject','dimensions','paperDimensions']) THEN
    RETURN north_star_internal.open_item_post_role_plan(binding,company,item_id,facts,components); END IF;
  -- The role plan prices, dates and checks the document exactly as before,
  -- on the same lines without their marks.
  plan := north_star_internal.open_item_post_role_plan(binding,company,item_id,
    facts || jsonb_build_object('lines',(SELECT jsonb_agg(l - 'costObject' - 'dimensions' - 'paperDimensions' ORDER BY n)
      FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l,n))),components);
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l LEFT JOIN platform.ledger_core_roles r ON r.role_id=l->>'role'
      WHERE l ? 'costObject' AND r.role_class IS DISTINCT FROM 'income' AND r.role_class IS DISTINCT FROM 'expense') THEN
    RAISE EXCEPTION 'openItemPost.costObjectRole'; END IF;
  -- What the paper gives passes a balance line by; what the line names itself does not.
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l LEFT JOIN platform.ledger_core_roles r ON r.role_id=l->>'role'
      WHERE l ? 'dimensions' AND (r.role_class IN ('income','expense') AND r.control_subledger_id IS NULL) IS NOT TRUE) THEN
    RAISE EXCEPTION 'openItemPost.dimensionRole'; END IF;
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  SELECT c.minor_unit INTO STRICT minor FROM platform.ledger_currencies c WHERE c.currency_code=plan->>'currency';
  FOR leg IN SELECT value FROM jsonb_array_elements(plan->'legs') LOOP
    IF leg->'qualifier' <> 'null'::jsonb OR NOT EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l
        WHERE l->>'role'=leg->>'roleId' AND north_star_internal.open_item_line_mark(l) <> '{}') THEN
      legs := legs || jsonb_build_array(leg); CONTINUE; END IF;
    parts := 0;
    FOR part IN SELECT mark,sum((l->>'base')::numeric + coalesce(cost.amount,0)) AS amount
        FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL north_star_internal.open_item_line_mark(l) mark LEFT JOIN
          (SELECT p->>'lineId' AS line_id,sum((p->>'nonRecoverable')::numeric) AS amount
           FROM jsonb_array_elements(coalesce(facts->'allocations','[]')) p GROUP BY 1) cost ON cost.line_id=l->>'lineId'
        WHERE l->>'role'=leg->>'roleId' GROUP BY 1 HAVING sum((l->>'base')::numeric + coalesce(cost.amount,0)) > 0
        ORDER BY mark ? 'costObject',mark#>>'{costObject,entityId}' COLLATE "C",mark#>>'{costObject,recordId}' COLLATE "C",mark::text COLLATE "C" LOOP
      parts := parts + north_star_internal.ledger_minor_units(part.amount,minor);
      legs := legs || jsonb_build_array(jsonb_set(leg,'{amount}',to_jsonb(north_star_internal.ledger_minor_units(part.amount,minor)::text))
        || part.mark); END LOOP;
    IF parts IS DISTINCT FROM (leg->>'amount')::bigint THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END LOOP;
  plan := (plan - 'postingDigest') || jsonb_build_object('legs',legs);
  RETURN plan || jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- 0319's schedules, each with every mark of its line.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_recognition_lines(binding jsonb, facts jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE schedule jsonb := north_star_internal.ledger_recognition_dated_lines(binding, facts); BEGIN
  IF schedule IS NULL OR NOT EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l
      WHERE l ?| ARRAY['costObject','dimensions','paperDimensions']) THEN RETURN schedule; END IF;
  RETURN (SELECT coalesce(jsonb_agg(s || north_star_internal.open_item_line_mark(l) ORDER BY n), '[]')
    FROM jsonb_array_elements(schedule) WITH ORDINALITY x(s, n)
    JOIN jsonb_array_elements(facts->'lines') l ON l->>'lineId' = s->>'lineId'); END $$;

-- Does this record exist for this company, in the list of a declared kind? Neither
-- who asks nor an archive matters: a saved paper names it, and records stay.
CREATE FUNCTION north_star_internal.ledger_mark_known(released uuid, company uuid, member jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE kind jsonb; source jsonb; known boolean; BEGIN
  SELECT d INTO kind FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')#>'{ledgerDimensions,kinds}') d
    WHERE d->>'dimensionId' = member->>'dimensionId' AND d->>'entityId' = member->>'entityId';
  SELECT s INTO source FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.storage-target')->'entities') s
    WHERE s->>'entityId' = member->>'entityId' AND (s ? 'legalEntity') = (kind->>'shared' = 'false');
  IF kind IS NULL OR source IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %s)',
    source->>'physicalTableName', source#>>'{recordIdentity,column}',
    CASE WHEN source ? 'legalEntity' THEN 'legal_entity_id=$4' ELSE '$4::uuid IS NOT NULL' END)
    INTO known USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), (member->>'recordId')::uuid, company;
  RETURN known; END $$;

-- 0319's question at an issue with months; a mark the paper names is only looked up.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_recognition_hold_records(released uuid, company uuid, schedule jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE catalog jsonb; storage jsonb; member jsonb; target_sql text; live boolean; BEGIN
  IF EXISTS (SELECT FROM (SELECT DISTINCT m FROM jsonb_array_elements(schedule) s
      CROSS JOIN LATERAL jsonb_array_elements(coalesce(s->'dimensions', '[]')) m) x
      WHERE NOT north_star_internal.ledger_mark_known(released, company, m)) THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF;
  IF NOT jsonb_path_exists(schedule, '$[*].costObject') THEN RETURN; END IF;
  catalog := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  FOR member IN SELECT m FROM (SELECT DISTINCT s->'costObject' AS m FROM jsonb_array_elements(schedule) s WHERE s ? 'costObject') x
      ORDER BY (m->>'entityId') COLLATE "C", (m->>'recordId') COLLATE "C" LOOP
    target_sql := north_star_internal.ledger_cost_target_sql(catalog, storage, company, member->>'entityId');
    IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
    EXECUTE format('SELECT EXISTS (%s FOR SHARE NOWAIT)', target_sql) INTO live
      USING north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company, (member->>'recordId')::uuid;
    IF NOT live THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF; END LOOP; END $$;

-- 0319's rule for a credit note on an invoice with months: every mark is the same one.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_recognition_credit_record(company uuid, facts jsonb) RETURNS void
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ DECLARE names jsonb; BEGIN
  SELECT jsonb_agg(DISTINCT coalesce(s.marks, 'null')) INTO names FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.entity_id, s.record_id) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), company, facts#>>'{credits,entityId}', (facts#>>'{credits,recordId}')::uuid);
  IF names IS NULL OR names = '[null]' THEN RETURN; END IF;
  IF names IS DISTINCT FROM (SELECT jsonb_agg(DISTINCT coalesce(north_star_internal.ledger_dimension_join(mark->'costObject', mark->'dimensions'), 'null'))
      FROM jsonb_array_elements(facts->'lines') l CROSS JOIN LATERAL north_star_internal.open_item_line_mark(l) mark)
     OR jsonb_array_length(names) <> 1 THEN
    RAISE EXCEPTION 'recognition.creditRecord'; END IF; END $$;

-- 0319's plan of a paper with months. The holding line goes without any mark.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_post_scheduled_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE holding text := binding#>>'{item,posting,counterRole,recognition,holdingRoleId}';
  deferred text := coalesce(holding, 'northstar.ledger:role.deferred_revenue'); saved jsonb := facts - 'recognition' - 'credits' - 'party';
  schedule jsonb; plan jsonb; leg jsonb; BEGIN
  schedule := north_star_internal.ledger_recognition_lines(binding, facts);
  IF schedule IS NULL THEN
    IF facts ? 'credits' THEN PERFORM north_star_internal.ledger_recognition_credit_record(company, facts); END IF;
    RETURN north_star_internal.open_item_post_claim_plan(binding, company, item_id, saved, components); END IF;
  IF binding#>>'{item,direction}' IS DISTINCT FROM (CASE WHEN holding IS NULL THEN 'receivable' ELSE 'payable' END) OR binding#>>'{item,side}' IS DISTINCT FROM 'debit' THEN
    RAISE EXCEPTION 'recognition.unsupported'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(saved->'lines') l WHERE l->>'role' = deferred) THEN
    RAISE EXCEPTION 'recognition.lineRoleDeferred'; END IF;
  plan := north_star_internal.open_item_post_claim_plan(
    jsonb_set(binding, '{item,posting,counterRole,allowedRoleIds}',
      (binding#>'{item,posting,counterRole,allowedRoleIds}') || to_jsonb(deferred)),
    company, item_id,
    saved || jsonb_build_object('lines', (SELECT jsonb_agg(CASE WHEN d->>'start' IS NULL THEN l
        ELSE (l - 'costObject' - 'dimensions' - 'paperDimensions') || jsonb_build_object('role', deferred) END ORDER BY l->>'lineId')
      FROM jsonb_array_elements(saved->'lines') l
      LEFT JOIN jsonb_array_elements(facts->'recognition') d ON d->>'lineId' = l->>'lineId')),
    components);
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  IF holding IS NOT NULL THEN
    -- Tax nobody claims back is part of the cost, and the months know the net only.
    IF EXISTS (SELECT FROM jsonb_array_elements(coalesce(facts->'allocations', '[]')) x
        JOIN jsonb_array_elements(schedule) s ON s->>'lineId' = x->>'lineId' WHERE (x->>'nonRecoverable')::numeric <> 0) THEN
      RAISE EXCEPTION 'recognition.costLineTaxed'; END IF;
    -- Each month needs one account to go to. Asked now, or the company's one run and
    -- Close would stop for this bill at the end of the month.
    PERFORM north_star_internal.ledger_recognition_account(company, x.role, facts->>'currency')
      FROM (SELECT DISTINCT s->>'roleId' AS role FROM jsonb_array_elements(schedule) s) x; END IF;
  SELECT l INTO leg FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId' = deferred;
  -- The deferred credit is exactly the scheduled lines, to the minor unit.
  IF coalesce((leg->>'amount')::bigint, 0) IS DISTINCT FROM
       (SELECT coalesce(sum((s->>'amount')::bigint), 0) FROM jsonb_array_elements(schedule) s)
     OR EXISTS (SELECT FROM jsonb_array_elements(schedule) s
       WHERE (s->>'amount')::bigint IS DISTINCT FROM
         (SELECT sum((p->>'amount')::bigint) FROM jsonb_array_elements(s->'periods') p)) THEN
    RAISE EXCEPTION 'recognition.totalMismatch'; END IF;
  plan := (plan - 'postingDigest') || jsonb_build_object('recognition',
    jsonb_build_object('deferredAccountId', leg->'accountId', 'lines', schedule));
  RETURN plan || jsonb_build_object('postingDigest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex')); END $$;

-- 0319's post: the rows keep the marks of their line.
CREATE OR REPLACE FUNCTION platform.open_item_post(grant_key uuid, released uuid, operation text, item_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; binding jsonb; item jsonb; storage jsonb; header jsonb; rel jsonb; child jsonb;
  company uuid; facts jsonb; schedule jsonb; d platform.open_item_post_dispositions; account uuid;
  holding text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF FOUND THEN binding := north_star_internal.open_item_post_binding(released, operation, g.capability_id); END IF;
  IF binding->>'bindingVersion' = 'openItem.void/v1' THEN
    PERFORM FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id) = (t, e, binding#>>'{item,entityId}', item_id)
      ORDER BY s.schedule_id FOR UPDATE; END IF;
  IF binding->>'bindingVersion' IS DISTINCT FROM 'openItem.issue/v2'
     OR binding#>'{item,posting,counterRole,recognition}' IS NULL
     OR NOT (binding->'item') ? 'lines'
     OR g.capability_id IS DISTINCT FROM 'northstar.openitem:capability.open_item_issue'
     OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id() THEN
    PERFORM north_star_internal.open_item_post_scheduled(grant_key, released, operation, item_id); RETURN; END IF;
  item := binding->'item';
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  SELECT h INTO STRICT header FROM jsonb_array_elements(storage->'entities') h WHERE h->>'entityId'=item->>'entityId' AND h ? 'legalEntity';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)
    AND archived_at IS NULL FOR NO KEY UPDATE', header->>'physicalTableName') INTO company USING t, e, item_id;
  IF company IS NOT NULL THEN
    -- The lines cannot move between this read and the moved body's.
    SELECT r INTO STRICT rel FROM jsonb_array_elements(storage->'relations') r WHERE r->>'relationId'=item#>>'{lines,relationId}'
      AND r->>'ownership'='parentScopedChild';
    SELECT c INTO STRICT child FROM jsonb_array_elements(storage->'entities') c WHERE c->>'entityId'=rel->>'sourceEntityId' AND c ? 'legalEntity';
    EXECUTE format('SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,%I,legal_entity_id)=($1,$2,$3,$4)
      AND archived_at IS NULL ORDER BY record_id FOR SHARE', child->>'physicalTableName', rel#>>'{relationColumn,physicalName}')
      USING t, e, item_id, company;
    facts := north_star_internal.open_item_post_facts(binding, storage, item_id, company);
    schedule := north_star_internal.ledger_recognition_lines(binding, facts); END IF;
  IF facts ? 'credits' THEN
    PERFORM FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.entity_id, s.record_id)
        = (t, e, facts#>>'{credits,entityId}', (facts#>>'{credits,recordId}')::uuid)
      ORDER BY s.schedule_id FOR UPDATE; END IF;
  PERFORM north_star_internal.open_item_post_scheduled(grant_key, released, operation, item_id);
  SELECT * INTO d FROM platform.open_item_post_dispositions x
    WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id,x.reason_code,x.grant_id)=(t,e,item->>'entityId',item_id,'openItem.issue',grant_key);
  IF facts ? 'credits' THEN
    PERFORM north_star_internal.ledger_recognition_record_credit(item, item_id, facts, d); RETURN; END IF;
  IF schedule IS NULL OR jsonb_array_length(schedule) = 0 OR d.entry_id IS NULL THEN RETURN; END IF;
  holding := item#>>'{posting,counterRole,recognition,holdingRoleId}';
  SELECT l.account_id INTO STRICT account FROM platform.ledger_lines l
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,d.company_id,d.entry_id)
      AND l.role_id = coalesce(holding, 'northstar.ledger:role.deferred_revenue')
      AND l.side = CASE WHEN holding IS NULL THEN 'C' ELSE 'D' END;
  PERFORM north_star_internal.ledger_recognition_hold_records(released, d.company_id, schedule);
  INSERT INTO platform.ledger_recognition_schedule (tenant_id, environment_id, company_id, entity_id, record_id, line_id,
      role_id, currency_code, issue_entry_id, deferred_account_id, period_index, period_count, period_month,
      accounting_date, amount_minor, line_total_minor, invoice_net_minor, counterparty_id, marks)
    SELECT t, e, d.company_id, item->>'entityId', item_id, (s->>'lineId')::uuid, s->>'roleId', d.currency_code, d.entry_id,
      account, (p->>'index')::integer, jsonb_array_length(s->'periods'), north_star_internal.ledger_civil_date(p->>'month'),
      north_star_internal.ledger_civil_date(p->>'date'), (p->>'amount')::bigint, (s->>'amount')::bigint,
      north_star_internal.ledger_recognition_net(facts), (facts->>'party')::uuid,
      north_star_internal.ledger_dimension_join(s->'costObject', s->'dimensions')
    FROM jsonb_array_elements(schedule) s CROSS JOIN LATERAL jsonb_array_elements(s->'periods') p
    ORDER BY s->>'lineId', (p->>'index')::integer; END $$;

-- 0319's plan of a run: the cost or income side is one leg for each mark.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_recognition_plan(company uuid, currency text, day date, ends uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  period platform.ledger_companies; due_rows jsonb; legs jsonb; earlier date; plan jsonb; BEGIN
  IF day IS NULL OR currency IS NULL OR NOT EXISTS (SELECT FROM platform.ledger_currencies c WHERE c.currency_code = currency) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  SELECT * INTO period FROM platform.ledger_companies p WHERE (p.tenant_id,p.environment_id,p.company_id)=(t,e,company);
  IF NOT FOUND OR period.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('kind', d.kind, 'scheduleId', d.schedule_id, 'recordId', d.record_id, 'lineId', d.line_id,
      'period', d.period_index, 'date', d.accounting_date, 'amount', d.amount_minor::text,
      'deferredAccountId', d.deferred_account_id, 'revenueAccountId', d.revenue_account_id, 'sequence', d.sequence,
      'creditId', d.credit_record_id) ORDER BY d.ordinality), '[]')
    INTO due_rows FROM (
      SELECT x.* FROM north_star_internal.ledger_recognition_due(company, currency, day) WITH ORDINALITY x WHERE ends IS NULL
      UNION ALL SELECT x.* FROM north_star_internal.ledger_recognition_rest(company, currency, ends) WITH ORDINALITY x WHERE ends IS NOT NULL) d;
  SELECT min(north_star_internal.ledger_civil_date(r->>'date')) INTO earlier FROM jsonb_array_elements(due_rows) r
    WHERE r->>'kind' = 'recognize'
      AND north_star_internal.ledger_civil_date(r->>'date') < make_date(extract(year FROM day)::integer, extract(month FROM day)::integer, 1)
      AND (period.closed_through IS NULL OR north_star_internal.ledger_civil_date(r->>'date') > period.closed_through);
  SELECT coalesce(jsonb_agg(jsonb_build_object('accountId', x.account_id, 'roleId', a.kind_role_id,
      'side', x.side, 'amount', x.amount::text) || x.mark
      ORDER BY x.side DESC, x.account_id, x.mark ? 'costObject', x.mark#>>'{costObject,entityId}' COLLATE "C",
      x.mark#>>'{costObject,recordId}' COLLATE "C", x.mark::text COLLATE "C"), '[]')
    INTO legs FROM (
      SELECT y.account_id, y.side, y.mark, sum(y.amount) AS amount FROM jsonb_array_elements(due_rows) r
      JOIN platform.ledger_recognition_schedule s ON (s.tenant_id,s.environment_id,s.schedule_id)=(t,e,(r->>'scheduleId')::uuid)
      CROSS JOIN LATERAL (SELECT (r->>'kind' IN ('recognize','reduce')) <> north_star_internal.ledger_recognition_is_cost(s.role_id) AS forward) f
      CROSS JOIN LATERAL (VALUES
        ((r->>'deferredAccountId')::uuid, CASE WHEN f.forward THEN 'D' ELSE 'C' END, (r->>'amount')::bigint, '{}'::jsonb),
        ((r->>'revenueAccountId')::uuid, CASE WHEN f.forward THEN 'C' ELSE 'D' END, (r->>'amount')::bigint, north_star_internal.ledger_dimension_split(s.marks)))
        y(account_id, side, amount, mark)
      WHERE y.amount > 0 GROUP BY 1, 2, 3) x
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,x.account_id);
  plan := jsonb_build_object('company', company, 'currency', currency, 'date', to_char(day, 'YYYY-MM-DD'), 'rows', due_rows, 'legs', legs)
    || CASE WHEN ends IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('ends', ends) END;
  -- IDs and amounts only: labels never enter the digest; the review adds them.
  RETURN plan || jsonb_build_object('digest', encode(sha256(convert_to(plan::text, 'UTF8')), 'hex'),
    'earlierOpen', to_char(earlier, 'YYYY-MM-DD'), 'closedThrough', to_char(period.closed_through, 'YYYY-MM-DD')); END $$;

-- 0319's run: each leg goes to the writer with its marks.
CREATE OR REPLACE FUNCTION platform.ledger_apply_recognition_run(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; day date; currency text; invocation uuid; locked text; stored bigint;
  plan jsonb; run uuid := gen_random_uuid(); entry uuid; map_version bigint; ends uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object' OR args - 'date' - 'currency' - 'digest' - 'ends' <> '{}'
     OR (args ? 'ends' AND coalesce(args->>'ends', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR jsonb_typeof(args->'date') IS DISTINCT FROM 'string' OR jsonb_typeof(args->'currency') IS DISTINCT FROM 'string'
     OR coalesce(args->>'currency', '') !~ '^[A-Z]{3}$'
     OR jsonb_typeof(args->'digest') IS DISTINCT FROM 'string' OR coalesce(args->>'digest', '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  day := north_star_internal.ledger_civil_date(args->>'date');
  currency := args->>'currency';
  ends := (args->>'ends')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_recognition_run',
    released, expected_fence, operation, request_key, input, channel);
  SELECT a.policy_epoch, a.revision INTO locked, stored
    FROM north_star_internal.ledger_boundary_access(company, released, expected_fence,
      'northstar.ledger:permission.recognition_run') a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  IF day > north_star_internal.ledger_business_day(company, clock_timestamp()) THEN
    RAISE EXCEPTION 'recognition.futureDate'; END IF;
  -- The rest is booked on the day it is confirmed, never on a day of choice.
  IF ends IS NOT NULL AND day <> north_star_internal.ledger_business_day(company, clock_timestamp()) THEN
    RAISE EXCEPTION 'recognition.previewChanged'; END IF;
  -- Serialize runs, credit records and reversals of this company and
  -- currency: every row, in key order, before the due set is read again.
  PERFORM FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (t, e, company, currency)
    ORDER BY s.schedule_id FOR UPDATE;
  plan := north_star_internal.ledger_recognition_plan(company, currency, day, ends);
  IF plan->>'digest' IS DISTINCT FROM args->>'digest' THEN RAISE EXCEPTION 'recognition.previewChanged'; END IF;
  IF jsonb_array_length(plan->'rows') = 0 THEN RAISE EXCEPTION 'recognition.nothingDue'; END IF;
  IF plan->>'earlierOpen' IS NOT NULL THEN RAISE EXCEPTION 'recognition.earlierPeriodOpen: %', plan->>'earlierOpen'; END IF;
  SELECT m.version INTO map_version FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company);
  entry := north_star_internal.ledger_write_entry(released, company, 'recognition',
    jsonb_build_object('instant', north_star_internal.ledger_recognition_instant(company, day)), currency,
    (SELECT jsonb_agg(jsonb_build_object('accountId', l->>'accountId', 'roleId', l->>'roleId', 'qualifier', NULL,
       'side', l->>'side', 'amount', l->>'amount') || CASE WHEN l ? 'costObject' THEN jsonb_build_object('costObject', l->'costObject')
       ELSE '{}'::jsonb END || CASE WHEN l ? 'dimensions' THEN jsonb_build_object('dimensions', l->'dimensions') ELSE '{}'::jsonb END ORDER BY n) FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l, n)),
    jsonb_build_object('sourceTypeId', 'northstar.ledger:source.recognition_run', 'recordId', run,
      'sourceHeaderRevision', 1, 'sourceLineSetVersion', 0, 'ruleId', CASE WHEN EXISTS (SELECT FROM jsonb_array_elements(plan->'legs') l
          WHERE north_star_internal.ledger_recognition_is_cost(l->>'roleId'))
        THEN 'northstar.ledger:rule.recognition_by_months' ELSE 'northstar.ledger:rule.recognition_by_days' END,
      'ruleVersion', 1, 'mapVersion', map_version, 'recognizedThrough', to_char(day, 'YYYY-MM-DD'),
      'reasonCode', CASE WHEN ends IS NULL THEN 'recognition.run' ELSE 'recognition.end' END), NULL);
  INSERT INTO platform.ledger_recognition_runs (tenant_id, environment_id, company_id, run_id, currency_code, action,
      run_date, entry_id, confirmed_digest, principal_id, invocation_id, ends_record_id)
    VALUES (t, e, company, run, currency, 'run', day, entry, plan->>'digest',
      nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation, ends);
  -- Reductions first (restores, then new ones), so a recognition reads them.
  INSERT INTO platform.ledger_recognition_reductions (tenant_id, environment_id, company_id, schedule_id, credit_record_id,
      sequence, run_id, amount_minor, revenue_account_id)
    SELECT t, e, company, (r->>'scheduleId')::uuid, (r->>'creditId')::uuid, (r->>'sequence')::integer, run,
      CASE r->>'kind' WHEN 'reduce' THEN (r->>'amount')::bigint ELSE -(r->>'amount')::bigint END, (r->>'revenueAccountId')::uuid
    FROM jsonb_array_elements(plan->'rows') WITH ORDINALITY x(r, n) WHERE r->>'kind' IN ('restore','reduce') ORDER BY n;
  INSERT INTO platform.ledger_recognition_postings (tenant_id, environment_id, company_id, schedule_id, sequence, run_id,
      effect, revenue_account_id, amount_minor)
    SELECT t, e, company, (r->>'scheduleId')::uuid, (r->>'sequence')::integer, run,
      CASE r->>'kind' WHEN 'recognize' THEN 1 ELSE -1 END, (r->>'revenueAccountId')::uuid, (r->>'amount')::bigint
    FROM jsonb_array_elements(plan->'rows') WITH ORDINALITY x(r, n) WHERE r->>'kind' IN ('undo','recognize') ORDER BY n;
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'recognitionRun',
      'old', NULL, 'new', run::text))); END $$;

-- 0319's proof of a copy, for every mark of a schedule.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_mark_copied(company uuid, kind text, provenance jsonb, member jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN kind = 'recognition' AND provenance->>'sourceTypeId' = 'northstar.ledger:source.recognition_run' THEN
      EXISTS (SELECT FROM platform.ledger_recognition_schedule s
        WHERE (s.tenant_id, s.environment_id, s.company_id) = (north_star_internal.trusted_tenant_id(),
            north_star_internal.trusted_environment_id(), company) AND s.marks @> jsonb_build_array(member))
    WHEN kind = 'posting' AND provenance->>'sourceTypeId' = 'northstar.stock:transaction' THEN
      EXISTS (SELECT FROM platform.inventory_movement_facts back
        JOIN platform.inventory_movement_facts issued ON (issued.tenant_id, issued.environment_id, issued.company_id, issued.movement_id)
          = (back.tenant_id, back.environment_id, back.company_id, back.reversal_of_movement_id)
        JOIN platform.stock_accounting_outcomes o ON (o.tenant_id, o.environment_id, o.company_id, o.transaction_id)
          = (issued.tenant_id, issued.environment_id, issued.company_id, issued.transaction_id)
        LEFT JOIN platform.stock_accounting_releases r ON (r.tenant_id, r.environment_id, r.company_id, r.transaction_id)
          = (o.tenant_id, o.environment_id, o.company_id, o.transaction_id)
        JOIN platform.ledger_lines l ON (l.tenant_id, l.environment_id, l.company_id, l.entry_id)
          = (o.tenant_id, o.environment_id, o.company_id, coalesce(o.entry_id, r.entry_id))
        JOIN platform.ledger_dimension_sets d ON (d.tenant_id, d.environment_id, d.company_id, d.set_id)
          = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
        WHERE (back.tenant_id, back.environment_id, back.company_id, back.transaction_id, back.effect)
            = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), company,
              (provenance->>'recordId')::uuid, 'return')
          AND d.members @> jsonb_build_array(member))
    ELSE false END $$;


-- Is this mark derived: does the saved paper that is being issued name it, by a link
-- its type declares, or was the invoice it credits booked with it? Read from the
-- records and the ledger, never told by the caller.
CREATE FUNCTION north_star_internal.ledger_mark_derived(released uuid, company uuid, kind text, provenance jsonb, member jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  item jsonb; storage jsonb; saved jsonb; own jsonb; billed uuid; paper uuid := (provenance->>'recordId')::uuid; BEGIN
  IF kind IS DISTINCT FROM 'posting' OR provenance->>'reasonCode' IS DISTINCT FROM 'openItem.issue' THEN RETURN false; END IF;
  SELECT i INTO item FROM (SELECT coalesce(o#>'{openItem,issue,item}', o#>'{openItem,item}') AS i
      FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'lifecycle' = 'active') x
    WHERE i->>'entityId' = provenance->>'sourceTypeId' AND i#>>'{posting,id}' = provenance->>'ruleId'
      AND coalesce(i#>'{posting,counterRole,dimensionLinks}', i#>'{credits,invoice,dimensionLinks}') IS NOT NULL LIMIT 1;
  IF item IS NULL THEN RETURN false; END IF;
  storage := north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.storage-target');
  IF item#>'{posting,counterRole,dimensionLinks}' IS NOT NULL THEN
    saved := north_star_internal.open_item_saved_marks(item#>'{posting,counterRole,dimensionLinks}', storage, item->>'entityId',
      item->'lines', company, paper);
    RETURN saved->'paper' @> jsonb_build_array(member)
      OR EXISTS (SELECT FROM jsonb_each(saved->'lines') l WHERE l.value @> jsonb_build_array(member)); END IF;
  own := north_star_internal.open_item_credit_names(storage, item->>'entityId');
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id,legal_entity_id)=($1,$2,$3,$4)',
    own#>>ARRAY['at', item#>>'{credits,invoiceRelationId}'], own->>'table') INTO billed USING t, e, paper, company;
  RETURN EXISTS (SELECT FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s
      ON (s.tenant_id, s.environment_id, s.company_id, s.set_id) = (l.tenant_id, l.environment_id, l.company_id, l.dimension_set_id)
    WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company,
        north_star_internal.open_item_issue_entry(company, item#>>'{credits,invoice,entityId}', billed))
      AND s.members @> jsonb_build_array(member)); END $$;

-- 0319's writer: a mark the paper names is looked up and not held; one a person
-- chose is held by the weakest lock, so an archive or a plain edit goes on beside it.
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
  line jsonb; n bigint; account uuid; line_role text; line_class text; acct record; accepted jsonb := '[]';
  reverses uuid; planned boolean; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- R4 tripwire, before lock 3. In a transaction with a plan every entry must be in it.
  -- Without one, one entry stands alone, as before.
  planned := north_star_internal.ledger_entry_planned(company, kind, lines, provenance, original_entry);
  IF NOT planned OR (planned IS NULL AND current_setting('north_star.ledger_entry_written', true) = 'yes') THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM set_config('north_star.ledger_entry_written', 'yes', true);
  IF released IS NULL THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  IF original_entry IS NOT NULL THEN
    -- OO-1: an opening mirror is only the pre-seal void of one record's carry-in.
    IF lines IS NOT NULL OR NOT (kind IN ('posting','reversal') OR (kind = 'opening'
        AND provenance->>'reasonCode' = 'openItem.carryInVoid' AND EXISTS (SELECT FROM platform.ledger_entries x
          WHERE (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.entry_kind,x.reason_code,x.source_type_id,x.record_id)
            = (t,e,original_entry,company,'opening','openItem.carryIn',provenance->>'sourceTypeId',(provenance->>'recordId')::uuid))))
      THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    -- REVERSE-1: a scheduled reversal mirrors one manual entry of this company.
    IF kind = 'reversal' THEN
      IF NOT EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id,
          x.currency_code,x.entry_kind)=(t,e,company,original_entry,currency,'manual')) THEN
        RAISE EXCEPTION 'ledger.reversalOriginalRefused'; END IF;
      reverses := original_entry; END IF;
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
             'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
             CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
             ORDER BY l.line_number),
           jsonb_agg(l.dimension_set_id ORDER BY l.line_number)
      INTO lines,original_sets FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,company,original_entry,currency);
    IF lines IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  ELSIF provenance->>'reasonCode' IN ('openItem.void','openItem.carryInVoid','postingRule.reverse') OR kind = 'reversal'
      OR (provenance->>'reasonCode' = 'openItem.carryIn' AND kind IS DISTINCT FROM 'opening') THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  -- POSTING-RULES-1: a rule's post is never a mirror, its reverse only one, both kind posting.
  IF provenance->>'reasonCode' LIKE 'postingRule.%' AND (kind IS DISTINCT FROM 'posting'
      OR provenance->>'reasonCode' NOT IN ('postingRule.post','postingRule.reverse')
      OR (provenance->>'reasonCode' = 'postingRule.post') = (original_entry IS NOT NULL)) THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF kind IS NULL OR kind NOT IN ('posting','recognition','repost','reclass','opening','manual','reversal')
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
  ELSIF date_basis ? 'civil' AND (kind IN ('manual','opening','reversal')
      OR (kind = 'posting' AND provenance->>'reasonCode' IN ('openItem.issue','openItem.void',
        'postingRule.post','postingRule.reverse'))) THEN
    entry_day := north_star_internal.ledger_civil_date(date_basis->>'civil');
  ELSE
    RAISE EXCEPTION 'ledger.dateBasisRefused'; END IF;
  IF entry_day IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF period.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  -- OO-1 (OPENING-OPEN-ITEMS rules 2b, 2c): every opening entry is dated the
  -- cut-over day C = books start - 1, and none posts once the cut-over is sealed.
  IF kind = 'opening' AND period.cutover_sealed_at IS NOT NULL THEN RAISE EXCEPTION 'ledger.cutoverSealed'; END IF;
  IF kind = 'opening' AND entry_day IS DISTINCT FROM period.books_start - 1 THEN
    RAISE EXCEPTION 'ledger.openingDateRefused: %', period.books_start - 1; END IF;
  IF period.closed_through IS NOT NULL AND entry_day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %', period.closed_through; END IF;
  IF entry_day < period.books_start AND kind <> 'opening' THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  -- REVERSE-1: only a scheduled obligation for this exact day authorizes a reversal.
  IF kind = 'reversal' AND NOT EXISTS (SELECT FROM platform.ledger_scheduled_reversals r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.original_entry_id,r.reverse_on)=(t,e,company,original_entry,entry_day)
        AND r.state <> 'posted') THEN RAISE EXCEPTION 'ledger.reversalUnscheduled'; END IF;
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
    IF kind IN ('manual','opening','reversal') THEN
      -- OO-1 (rule 2a): only a carry-in (or its pre-seal void) touches a control
      -- account, only receivable<->customer or payable<->supplier, and its
      -- other side is opening balance equity, nothing else.
      IF acct.control_subledger_id IS NOT NULL AND NOT (kind = 'opening'
          AND coalesce(provenance->>'reasonCode','') IN ('openItem.carryIn','openItem.carryInVoid')
          AND coalesce(line->>'roleId', acct.kind_role_id) = acct.kind_role_id
          AND (acct.kind_role_id, acct.control_subledger_id) IN (
            ('northstar.ledger:role.receivable','northstar.ledger:subledger.customer'),
            ('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF kind = 'opening' AND acct.control_subledger_id IS NULL
          AND coalesce(provenance->>'reasonCode','') IN ('openItem.carryIn','openItem.carryInVoid')
          AND acct.kind_role_id <> 'northstar.ledger:role.opening_balance' THEN
        RAISE EXCEPTION 'ledger.carryInCounterRefused'; END IF;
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
  -- IDs and amounts only: labels never enter the digest. One derivation, shared with every claim issuer.
  digest := north_star_internal.ledger_entry_digest(company, kind, currency, entry_day, lines, provenance);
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
        WHERE NOT north_star_internal.ledger_mark_copied(company, kind, provenance, m)
        ORDER BY (m->>'dimensionId') COLLATE "C",(m->>'entityId') COLLATE "C",(m->>'recordId') COLLATE "C" LOOP
      IF member->>'dimensionId' = 'costObject' THEN
        target_sql := north_star_internal.ledger_cost_target_sql(cost_catalog,storage,company,member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
      ELSE
        IF NOT EXISTS (SELECT FROM jsonb_array_elements(dimension_catalog->'kinds') d
            WHERE d->>'dimensionId'=member->>'dimensionId' AND d->>'entityId'=member->>'entityId')
          THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
        IF north_star_internal.ledger_mark_derived(released, company, kind, provenance, member) THEN
          IF NOT north_star_internal.ledger_mark_known(released, company, member) THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF;
          CONTINUE; END IF;
        target_sql := north_star_internal.ledger_dimension_target_sql(dimension_catalog,storage,company,member->>'dimensionId',member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || CASE WHEN member->>'dimensionId' = 'costObject' THEN ' FOR SHARE NOWAIT)' ELSE ' FOR KEY SHARE NOWAIT)' END INTO live USING t,e,company,(member->>'recordId')::uuid;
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
      rule_version, map_version, recognized_through, operation_receipt_id, entry_ordinal, reason_code, entry_number, inputs_digest,
      reverses_entry_id)
    VALUES (t, e, entry, company, currency, entry_day, recorded, kind, provenance->>'sourceTypeId',
      (provenance->>'recordId')::uuid, (provenance->>'sourceHeaderRevision')::bigint,
      (provenance->>'sourceLineSetVersion')::bigint, provenance->>'ruleId', (provenance->>'ruleVersion')::integer,
      (provenance->>'mapVersion')::bigint, north_star_internal.ledger_civil_date(provenance->>'recognizedThrough'),
      (provenance->>'operationReceiptId')::uuid, (provenance->>'entryOrdinal')::integer, provenance->>'reasonCode',
      entry_no, digest, reverses);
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


-- 0317's reading of a journal draft: a line that names none takes the journal's own.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_manual_plan(released uuid,operation text,company uuid,draft_id uuid,
  expected_revision bigint,reviewing boolean,OUT revision bigint,OUT state text,OUT currency text,OUT civil text,OUT lines jsonb,
  OUT rows jsonb,OUT posting_digest text,OUT reverse_on text) RETURNS record
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  b record; doc record; minor smallint; line jsonb; account uuid; side text; account_role text;
  bound jsonb := '[]'; dim jsonb; cost_link jsonb; source_read jsonb; target_expr text := 'NULL::uuid'; role_class text; member jsonb;
  catalog jsonb; dimension_catalog jsonb; storage jsonb; target_sql text; label text; labels jsonb; amount_text text;
  refusal text; target text; i integer;
  identity_col text; revision_col text; archived_col text; state_col text; parent_col text;
  reverse_expr text := 'NULL::text'; tax_expr text := ''; tax jsonb;
  other jsonb; others text := ''; other_count integer := 0; BEGIN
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
  -- REVERSE-1: an optional reverse-on date, read only when the binding declares it.
  IF b.binding#>>'{roles,reverseOn}' IS NOT NULL THEN
    reverse_expr := format('to_char(h.%I, ''YYYY-MM-DD'')',
      north_star_internal.ledger_bound_column(b.header, b.binding#>>'{roles,reverseOn}')); END IF;
  -- SALES-TAX-T7A: which tax a line is about and what it does, where the journal has the two fields.
  IF b.binding ? 'handTax' THEN
    tax_expr := format(', ''taxName'', l.%I, ''taxUse'', l.%I',
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{handTax,taxFieldId}'),
      north_star_internal.ledger_bound_column(b.line, b.binding#>>'{handTax,useFieldId}')); END IF;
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
        CASE dim->>'scope' WHEN 'header' THEN 'h' ELSE 'l' END, cost_link#>>'{relationColumn,physicalName}');
      -- SHOP-RESULT-1A: the journal's own choice stands behind those of the lines.
      IF dim ? 'otherwise' THEN
        SELECT r INTO STRICT other FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
          'northstar.compiler:projection-family.storage-target')->'relations') r WHERE r->>'relationId'=dim->>'otherwise';
        others := others || format(',h.%I', other#>>'{relationColumn,physicalName}');
        bound := jsonb_set(bound, ARRAY[(i-1)::text,'otherwiseAt'], to_jsonb(jsonb_array_length(bound) + other_count));
        other_count := other_count + 1; END IF; END LOOP;
    target_expr := target_expr || others || ')'; END IF;
  -- The one read, a statement of its own after the lock: the header and its
  -- live lines in line-number order.
  EXECUTE format(
    'SELECT h.%1$I AS revision, h.%2$I AS state, h.%3$I AS kind, h.%4$I AS currency,'
    ' to_char(h.%5$I, ''YYYY-MM-DD'') AS civil, %17$s AS reverse_on, (SELECT coalesce(jsonb_agg(jsonb_build_object(''number'', l.%6$I,'
    ' ''account'', l.%7$I, ''side'', l.%8$I, ''amount'', l.%9$I, ''targets'', %16$s%18$s) ORDER BY l.%6$I), ''[]'') FROM north_star_module.%10$I l'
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
    b.header->>'physicalTableName', identity_col, archived_col, target_expr, reverse_expr, tax_expr)
    INTO doc USING tenant, environment, draft_id, company;
  IF doc.state IS DISTINCT FROM b.binding#>>'{state,from}' THEN RAISE EXCEPTION 'ledger.notReady'; END IF;
  IF expected_revision IS NOT NULL AND doc.revision IS DISTINCT FROM expected_revision THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  IF doc.kind = b.binding#>>'{options,opening}' THEN RAISE EXCEPTION 'ledger.openingNotYet'; END IF;
  IF doc.kind IS DISTINCT FROM b.binding#>>'{options,manual}' THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF doc.reverse_on IS NOT NULL AND north_star_internal.ledger_civil_date(doc.reverse_on) <= north_star_internal.ledger_civil_date(doc.civil) THEN RAISE EXCEPTION 'ledger.reverseOnNotAfter'; END IF;
  -- Never silently: a reverse-on date posts only through a review card that names it
  -- (a cost-object or dimension binding has one; its digest covers the date).
  IF doc.reverse_on IS NOT NULL AND cost_link IS NULL THEN RAISE EXCEPTION 'ledger.reverseOnNeedsReview'; END IF;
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
    tax := north_star_internal.ledger_hand_tax(company, account, b.binding->'handTax', line);
    member := '{}'; labels := '[]';
    FOR dim, i IN SELECT value, ordinality FROM jsonb_array_elements(bound) WITH ORDINALITY LOOP
      cost_link := dim->'link'; target := line->'targets'->>(i-1);
      IF target IS NULL AND dim ? 'otherwiseAt' AND role_class IN ('income','expense') THEN
        target := line->'targets'->>((dim->>'otherwiseAt')::integer); END IF;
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
      rows := rows || jsonb_build_array(jsonb_build_array((line->>'account') || coalesce(' (' || (tax->>'name') || ', '
        || CASE tax->>'taxUse' WHEN 'claimedBack' THEN 'claimed back' ELSE 'payment' END || ')', ''),
        CASE side WHEN 'D' THEN amount_text ELSE '' END,CASE side WHEN 'C' THEN amount_text ELSE '' END) || labels); END IF;
    IF jsonb_array_length(bound) > 0 THEN member := member || jsonb_build_object('expectedRoleId',account_role); END IF;
    lines := lines || jsonb_build_array(jsonb_build_object('accountId', account, 'side', side,
      'amount', north_star_internal.ledger_minor_units((line->>'amount')::numeric, minor)) || member || coalesce(tax - 'name', '{}')); END LOOP;
  revision := doc.revision; state := doc.state; currency := doc.currency; civil := doc.civil; reverse_on := doc.reverse_on;
  -- Byte-identical for a draft without a reverse-on date.
  IF jsonb_array_length(bound) > 0 THEN
    posting_digest := encode(sha256(convert_to((jsonb_build_array(company,draft_id,revision,civil,currency,lines) ||
      CASE WHEN reverse_on IS NULL THEN '[]'::jsonb ELSE jsonb_build_array(reverse_on) END)::text,'UTF8')),'hex'); END IF;
  RETURN; END $$;


-- 0317's list of kinds the real sign-in never opens, with "Result by...".
CREATE OR REPLACE FUNCTION north_star_internal.staff_kind_never_opened(kind text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (kind=ANY(ARRAY['changeSet','saveStaffRole','saveWorkflow','saveLogicBlock','removeCompanyRule',
    'addPostingRule','endPostingRule','declareOpenItemPosting','declareDocumentTax','declareJournalTax','declareResultMark',
    'declareCustomerLink','amendSignatureConsent','retireSignatureSlot',
    'narrowPermission','unNarrowPermission','declarePermissionByName'])) IS NOT FALSE $$;


REVOKE ALL ON FUNCTION north_star_internal.open_item_line_mark(jsonb),
  north_star_internal.open_item_saved_marks(jsonb,jsonb,text,jsonb,uuid,uuid),
  north_star_internal.open_item_issue_entry(uuid,text,uuid),
  north_star_internal.open_item_marked_facts(jsonb,jsonb,uuid,uuid,jsonb),
  north_star_internal.ledger_mark_known(uuid,uuid,jsonb),
  north_star_internal.ledger_mark_derived(uuid,uuid,text,jsonb,jsonb)
  FROM PUBLIC, north_star_runtime, north_star_module_runtime;
