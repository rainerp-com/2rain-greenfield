-- JOB-PROFITABILITY-2. An owner-built invoice or bill whose posting rule
-- declares `counterRole.costObjectLink` (the lines' own to-one link to a
-- declared cost-object record type) carries each line's record onto the
-- journal lines at posting. Nothing changes for a rule that does not declare
-- it: both wrappers below return the existing functions' answers unchanged.
--
--   facts: each line gains `costObject` (the canonical cost-object member)
--          when its link is set; absent otherwise.
--   plan:  a counter leg is split by record: one leg per (role, record), each
--          carrying its member; the unlinked rest stays one leg. Each part is
--          that group's own lines (base plus its non-recoverable tax), so the
--          parts sum to the leg exactly or the minor-unit conversion refuses.
--          A line naming a record on a role outside income and expense is
--          refused (openItemPost.costObjectRole), never posted without it.
--          The posting digest is recomputed over the split legs, so the
--          person confirms the records with the amounts; the post re-derives
--          the plan from its own locked facts and must match that digest.
--
-- The writer (ledger_write_entry) then validates every member exactly as for a
-- journal (a live record the poster may read, in the entry company, income or
-- expense lines only), stores the immutable dimension set, and a void mirrors
-- the original's sets. No table, grant or permission changes.
ALTER FUNCTION north_star_internal.open_item_post_saved_facts(jsonb,jsonb,uuid,uuid) RENAME TO open_item_post_line_facts;
CREATE FUNCTION north_star_internal.open_item_post_saved_facts(binding jsonb, storage jsonb, item_id uuid, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  facts jsonb := north_star_internal.open_item_post_line_facts(binding,storage,item_id,company);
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
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_saved_facts(jsonb,jsonb,uuid,uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

ALTER FUNCTION north_star_internal.open_item_post_counter_plan(jsonb,uuid,uuid,jsonb,jsonb) RENAME TO open_item_post_role_plan;
CREATE FUNCTION north_star_internal.open_item_post_counter_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE plan jsonb; minor smallint; legs jsonb := '[]'; leg jsonb; part record; parts bigint; BEGIN
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l WHERE l ? 'costObject') THEN
    RETURN north_star_internal.open_item_post_role_plan(binding,company,item_id,facts,components); END IF;
  -- The role plan prices, dates and checks the document exactly as before,
  -- on the same lines without their records.
  plan := north_star_internal.open_item_post_role_plan(binding,company,item_id,
    facts || jsonb_build_object('lines',(SELECT jsonb_agg(l - 'costObject' ORDER BY n)
      FROM jsonb_array_elements(facts->'lines') WITH ORDINALITY AS x(l,n))),components);
  IF EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l LEFT JOIN platform.ledger_core_roles r ON r.role_id=l->>'role'
      WHERE l ? 'costObject' AND r.role_class IS DISTINCT FROM 'income' AND r.role_class IS DISTINCT FROM 'expense') THEN
    RAISE EXCEPTION 'openItemPost.costObjectRole'; END IF;
  IF plan->>'disposition' IS DISTINCT FROM 'posted' THEN RETURN plan; END IF;
  SELECT c.minor_unit INTO STRICT minor FROM platform.ledger_currencies c WHERE c.currency_code=plan->>'currency';
  FOR leg IN SELECT value FROM jsonb_array_elements(plan->'legs') LOOP
    IF leg->'qualifier' <> 'null'::jsonb OR NOT EXISTS (SELECT FROM jsonb_array_elements(facts->'lines') l
        WHERE l->>'role'=leg->>'roleId' AND l ? 'costObject') THEN
      legs := legs || jsonb_build_array(leg); CONTINUE; END IF;
    parts := 0;
    FOR part IN SELECT l->'costObject' AS member,sum((l->>'base')::numeric + coalesce(cost.amount,0)) AS amount
        FROM jsonb_array_elements(facts->'lines') l LEFT JOIN
          (SELECT p->>'lineId' AS line_id,sum((p->>'nonRecoverable')::numeric) AS amount
           FROM jsonb_array_elements(coalesce(facts->'allocations','[]')) p GROUP BY 1) cost ON cost.line_id=l->>'lineId'
        WHERE l->>'role'=leg->>'roleId' GROUP BY 1 HAVING sum((l->>'base')::numeric + coalesce(cost.amount,0)) > 0
        ORDER BY (l->'costObject') IS NOT NULL,l->'costObject'->>'entityId' COLLATE "C",l->'costObject'->>'recordId' COLLATE "C" LOOP
      parts := parts + north_star_internal.ledger_minor_units(part.amount,minor);
      legs := legs || jsonb_build_array(jsonb_set(leg,'{amount}',to_jsonb(north_star_internal.ledger_minor_units(part.amount,minor)::text))
        || CASE WHEN part.member IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('costObject',part.member) END); END LOOP;
    IF parts IS DISTINCT FROM (leg->>'amount')::bigint THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END LOOP;
  plan := (plan - 'postingDigest') || jsonb_build_object('legs',legs);
  RETURN plan || jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_counter_plan(jsonb,uuid,uuid,jsonb,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
