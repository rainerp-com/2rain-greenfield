-- FIRST-STOCK-1: a company chooses its stock accounts before any record type brings
-- goods in at a cost, so that what already lies on its shelves gets one. And after a
-- rollback no average that rests on the type taken out is told to who could not read it. No role,
-- permission, table grant or EXECUTE grant.

-- The record types, header and lines, by which goods came in at a cost in any company
-- of this environment: goods go from one own company to another with their cost.
CREATE FUNCTION north_star_internal.stock_cost_brought() RETURNS TABLE(resource text)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH RECURSIVE at AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e),
  brought(company,source) AS (
    SELECT o.legal_entity_id,(SELECT min(m.source_entity_id COLLATE "C") FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id)=(at.t,at.e,o.legal_entity_id)
          AND m.effect='receive' AND m.disposition<>'quantityOnly' AND m.reversal_of_movement_id IS NULL)
      FROM at JOIN platform.inventory_posting_configurations o ON (o.tenant_id,o.environment_id)=(at.t,at.e)
    UNION ALL SELECT b.company,(SELECT min(m.source_entity_id COLLATE "C") FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id)=(at.t,at.e,b.company)
          AND m.effect='receive' AND m.disposition<>'quantityOnly' AND m.reversal_of_movement_id IS NULL
          AND m.source_entity_id COLLATE "C">b.source)
      FROM brought b,at WHERE b.source IS NOT NULL)
  SELECT DISTINCT types.entity FROM at JOIN brought b ON b.source IS NOT NULL
    CROSS JOIN LATERAL (SELECT * FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(at.t,at.e,b.company)
        AND m.effect='receive' AND m.disposition<>'quantityOnly' AND m.reversal_of_movement_id IS NULL
        AND m.source_entity_id COLLATE "C"=b.source LIMIT 1) m
    CROSS JOIN LATERAL (VALUES (m.source_entity_id),(m.source_line_entity_id)) types(entity)
$$;

-- What was asked for the day before a rollback: the reads of the types by which goods
-- came in. A trial by which nothing ever came in takes nothing away: a figure that
-- rests on nothing of that type gives nothing of it away.
CREATE FUNCTION north_star_internal.stock_cost_before(c uuid,known text[]) RETURNS TABLE(permission text,resource text)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT * FROM north_star_internal.stock_cost_gone_needs(c,known)
  UNION SELECT r.permission,r.resource FROM north_star_internal.stock_cost_rolled_back() r
    WHERE NOT coalesce(r.resource=ANY(known),false) AND r.resource IN (SELECT b.resource FROM north_star_internal.stock_cost_brought() b)
$$;

-- 0413 whole, asking for both.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_valued_route(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE route jsonb:=north_star_internal.inventory_valued_route_reads(op,c,r); known text[]; BEGIN
  IF route IS NULL THEN RETURN NULL; END IF;
  known:=ARRAY(SELECT v->>'resourceId' FROM jsonb_array_elements(route->'reads') v WHERE v->>'resourceId' IS NOT NULL);
  IF split_part(known[1],':entity.',1)||':entity.goods_receipt'<>ALL(known)
    AND EXISTS (SELECT FROM north_star_internal.stock_cost_before(c,known) need
      WHERE need.permission IS NULL OR NOT north_star_internal.ledger_may(c,need.permission,need.resource)) THEN RETURN NULL; END IF;
  RETURN route; END $$;

-- 0413 whole, asking for both.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_right(c uuid,released uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH live AS MATERIALIZED (SELECT * FROM north_star_internal.stock_cost_query_reads(released)),
  needs AS MATERIALIZED (SELECT permission,resource FROM live UNION SELECT gone.permission,gone.resource
    FROM north_star_internal.stock_cost_before(c,ARRAY(SELECT resource FROM live WHERE resource IS NOT NULL)) gone
    WHERE NOT EXISTS (SELECT FROM live WHERE name='goods_receipt')),
  companies AS (SELECT c AS id UNION SELECT m.legal_entity_id FROM platform.current_policy_memberships m
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
      nullif(current_setting('north_star.principal_id',true),'')::uuid) AND m.revoked_at IS NULL AND m.legal_entity_id IS NOT NULL)
  SELECT EXISTS (SELECT FROM needs) AND EXISTS (SELECT FROM companies o WHERE NOT EXISTS (
    SELECT FROM needs n WHERE n.permission IS NULL OR NOT north_star_internal.ledger_may(o.id,n.permission,n.resource)))
$$;

-- Whether anything ever moved in this company's stock, by the movements the release
-- names. `stock_enrol_company` asks it again under its locks, of every table.
CREATE FUNCTION north_star_internal.stock_moved(released uuid,c uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE movements text; found boolean; BEGIN
  SELECT ent->>'physicalTableName' INTO movements FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.storage-target')->'entities') ent WHERE ent ? 'factStorage';
  IF movements IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3))',movements)
    INTO found USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c;
  RETURN found; END $$;

-- 0170 whole, with one more way in. A company in the books counts, moves and scraps
-- nothing whose cost nobody can state. That is why something had to bring goods in at
-- a cost. A count of opening stock states one too (0309), where it is open.
CREATE OR REPLACE FUNCTION north_star_internal.stock_enrol_company(c uuid,asset uuid,clearing uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  r uuid; storage jsonb; period_table text; movement_table text; movement_rel regclass; locked uuid; used boolean; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT release_id INTO r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(r,
    'northstar.compiler:projection-family.operation-catalog')->'operations') op
    WHERE op->>'lifecycle'='active' AND (op#>>'{stockBinding,bindingVersion}'='stockAccounting/v1'
      OR (op#>>'{documentPosting,bindingVersion}'='documentStock/v5'
        AND op#>>'{documentPosting,costing}'='actual' AND op#>>'{documentPosting,effect}'='receive'
        AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
          WHERE v->>'operationId'=op->>'operationId' AND v->'block'=op->'documentPosting'))))
    AND NOT north_star_internal.stock_opening_open(t,e)
    THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  storage:=north_star_internal.ledger_release_projection(r,'northstar.compiler:projection-family.storage-target');
  SELECT ent->>'physicalTableName' INTO STRICT period_table FROM jsonb_array_elements(storage->'entities') ent WHERE ent ? 'periodLock';
  SELECT ent->>'physicalTableName' INTO STRICT movement_table FROM jsonb_array_elements(storage->'entities') ent WHERE ent ? 'factStorage';
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
    AND archived_at IS NULL FOR UPDATE',period_table) INTO locked USING t,e,c;
  IF locked IS NULL THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND books_start IS NOT NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  PERFORM pg_advisory_xact_lock(north_star_internal.stock_cutover_key(t,e,c));
  IF EXISTS (SELECT FROM platform.stock_accounting_companies b WHERE
    (b.tenant_id,b.environment_id,b.company_id,b.asset_account,b.clearing_account)=(t,e,c,asset,clearing)) THEN RETURN; END IF;
  -- The current release and the reservation triggers identify writable families independently
  -- of the completeness constraint. Check both parents and their writable partitions.
  FOR movement_rel IN SELECT format('north_star_module.%I',movement_table)::regclass
    UNION SELECT tr.tgrelid FROM pg_trigger tr JOIN pg_class cl ON cl.oid=tr.tgrelid
      WHERE tr.tgfoid IN ('north_star_internal.reserve_inventory_movement_effect()'::regprocedure,
                           'north_star_internal.stock_movement_complete()'::regprocedure)
        AND NOT cl.relispartition AND cl.relnamespace='north_star_module'::regnamespace LOOP
    IF EXISTS (SELECT FROM (SELECT movement_rel AS relid UNION SELECT relid FROM pg_partition_tree(movement_rel)) family
      WHERE NOT EXISTS (SELECT FROM pg_trigger tr WHERE tr.tgrelid=family.relid
        AND tr.tgfoid='north_star_internal.stock_movement_complete()'::regprocedure AND tr.tgtype=5 AND tr.tgqual IS NULL
        AND tr.tgdeferrable AND tr.tginitdeferred AND tr.tgenabled IN ('O','A')))
      THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
    EXECUTE format('SELECT EXISTS (SELECT FROM %s WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3))',
      movement_rel) INTO used USING t,e,c;
    IF used THEN RAISE EXCEPTION 'stockAccounting.nonEmpty'; END IF; END LOOP;
  PERFORM FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
    AND account_id IN (asset,clearing) ORDER BY account_id FOR SHARE;
  IF (SELECT count(*) FROM platform.ledger_accounts a WHERE (a.tenant_id,a.environment_id,a.company_id)=(t,e,c)
    AND a.active AND (a.account_id,a.kind_role_id) IN ((asset,'northstar.ledger:role.inventory_asset'),(clearing,'northstar.ledger:role.accrued_liability')))<>2
    THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  IF EXISTS (SELECT FROM platform.ledger_balances b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
    AND b.account_id IN (asset,clearing) GROUP BY b.account_id,b.currency_code HAVING sum(b.debit_total)<>sum(b.credit_total))
    THEN RAISE EXCEPTION 'stockAccounting.nonEmpty'; END IF;
  -- Only the durable issue/void pair proves an entry has been mirrored. Opposite manual entries do not.
  IF EXISTS (SELECT FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,c)
    AND l.account_id IN (asset,clearing) AND NOT EXISTS (
      SELECT FROM platform.open_item_post_dispositions i JOIN platform.open_item_post_dispositions v
      USING(tenant_id,environment_id,company_id,entity_id,record_id,currency_code)
      WHERE (i.tenant_id,i.environment_id,i.company_id)=(t,e,c) AND i.reason_code='openItem.issue' AND v.reason_code='openItem.void'
      AND i.entry_id IS NOT NULL AND v.entry_id IS NOT NULL AND l.entry_id IN (i.entry_id,v.entry_id)))
    THEN RAISE EXCEPTION 'stockAccounting.liveEntry'; END IF;
  INSERT INTO platform.ledger_origin_accounts VALUES(t,e,c,asset),(t,e,c,clearing);
  INSERT INTO platform.stock_accounting_companies VALUES(t,e,c,asset,clearing,r);
  -- A lock alone is invisible to a writer on an older repeatable snapshot.
  UPDATE platform.ledger_companies SET books_start=books_start WHERE (tenant_id,environment_id,company_id)=(t,e,c); END $$;

-- 0193 whole, and `accountsOnly` for the action: the two accounts, no action enabled.
CREATE OR REPLACE FUNCTION platform.ledger_apply_stock_setup(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; invocation uuid; locked text; stored bigint; stock_action text;
  asset uuid; clearing uuid; cost uuid; prior_asset uuid; prior_clearing uuid; prior_cost uuid;
  period_table text; period_row uuid; facts jsonb := '[]'; picked record; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- A permanent choice is a person's: an AI employee is refused outright,
  -- before its grant is consumed (0157 pins issuances for Close only).
  IF platform.is_ai_employee(tenant, environment, nullif(current_setting('north_star.principal_id', true), '')::uuid) THEN
    RAISE EXCEPTION 'stockSetup.personOnly'; END IF;
  -- Values arrive normalised by the task's review step; this function
  -- refuses, never repairs, a value that is not.
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object'
     OR args - 'operationId' - 'inventoryAccount' - 'clearingAccount' - 'costOfSalesAccount' - 'permanent' <> '{}'
     OR jsonb_typeof(args->'operationId') IS DISTINCT FROM 'string'
     OR jsonb_typeof(args->'inventoryAccount') IS DISTINCT FROM 'string'
     OR jsonb_typeof(args->'clearingAccount') IS DISTINCT FROM 'string'
     OR coalesce(jsonb_typeof(args->'costOfSalesAccount'), 'null') NOT IN ('null', 'string')
     OR coalesce(jsonb_typeof(args->'permanent'), 'null') NOT IN ('null', 'string')
     OR (args->>'operationId') !~ '^[[:graph:]]+$' OR char_length(args->>'operationId') > 300 THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  stock_action := args->>'operationId';
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_stock_setup',
    released, expected_fence, operation, request_key, input, channel);
  SELECT a.policy_epoch, a.revision INTO locked, stored
    FROM north_star_internal.ledger_boundary_access(company, released, expected_fence,
      'northstar.ledger:permission.stock_setup') a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  -- The person confirmed that the choice is permanent, in words.
  IF lower(coalesce(args->>'permanent', '')) <> 'yes' THEN
    RAISE EXCEPTION 'stockSetup.permanenceNotConfirmed'; END IF;
  -- FIRST-STOCK-1: the two accounts and no action yet. What gives stock its first cost
  -- is then the count of opening stock, so it has to be open here.
  IF stock_action = 'accountsOnly' AND NOT north_star_internal.stock_opening_open(tenant, environment) THEN
    RAISE EXCEPTION 'stockSetup.openingNotOpen'; END IF;
  -- The same lock order as stock_enrol_company (0170): the release pointer
  -- (held FOR SHARE by the boundary check above), the company's period-lock
  -- row, then its ledger company row.
  SELECT ent->>'physicalTableName' INTO period_table
    FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.storage-target')->'entities') ent WHERE ent ? 'periodLock';
  IF period_table IS NULL THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  EXECUTE format('SELECT legal_entity_id FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
    AND archived_at IS NULL FOR UPDATE', period_table) INTO period_row USING tenant, environment, company;
  IF period_row IS NULL THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  PERFORM FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  -- Hold the confirmed accounts against a concurrent re-code (ledger_put_account
  -- takes them FOR UPDATE), in account order, before reading them below.
  PERFORM FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id) = (tenant, environment, company)
      AND a.account_id IN (SELECT (north_star_internal.stock_setup_confirmed(token)->>'accountId')::uuid
        FROM unnest(ARRAY[args->>'inventoryAccount', args->>'clearingAccount', nullif(args->>'costOfSalesAccount', '')]) token
        WHERE token IS NOT NULL)
    ORDER BY a.account_id FOR SHARE;
  -- Each account by the id the person confirmed, in this company, still with
  -- the code and name the review showed, and of exactly the slot's kind.
  FOR picked IN SELECT s.slot, s.kind, c.confirmed, a.account_id, a.account_code, a.label, a.active, a.kind_role_id
      FROM (VALUES ('inventory', args->>'inventoryAccount', 'northstar.ledger:role.inventory_asset'),
                   ('clearing', args->>'clearingAccount', 'northstar.ledger:role.accrued_liability'),
                   ('costOfSales', nullif(args->>'costOfSalesAccount', ''), 'northstar.ledger:role.cost_of_sales')) s(slot, token, kind)
      CROSS JOIN LATERAL (SELECT north_star_internal.stock_setup_confirmed(s.token) AS confirmed) c
      LEFT JOIN platform.ledger_accounts a
        ON (a.tenant_id, a.environment_id, a.company_id, a.account_id)
         = (tenant, environment, company, (c.confirmed->>'accountId')::uuid)
     WHERE s.token IS NOT NULL ORDER BY a.account_id LOOP
    IF picked.account_id IS NULL THEN RAISE EXCEPTION 'stockSetup.notConfirmed'; END IF;
    IF picked.account_code IS DISTINCT FROM picked.confirmed->>'code' OR picked.label IS DISTINCT FROM picked.confirmed->>'name' THEN
      RAISE EXCEPTION 'stockSetup.accountChanged: the % account changed after it was reviewed; review it again', picked.slot; END IF;
    IF NOT picked.active OR picked.kind_role_id IS DISTINCT FROM picked.kind THEN
      RAISE EXCEPTION 'stockSetup.accountKind: % account % is not an active % account', picked.slot, picked.account_code,
        split_part(picked.kind, '.', 3); END IF;
    CASE picked.slot WHEN 'inventory' THEN asset := picked.account_id;
      WHEN 'clearing' THEN clearing := picked.account_id; ELSE cost := picked.account_id; END CASE; END LOOP;
  IF asset IS NULL OR clearing IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  -- A cost of sales account only for an action that issues or returns stock
  -- (the test stock_enable_document_books makes, 0169); never designated for
  -- a receipt, even by a caller that skips the review in front of this.
  IF cost IS NOT NULL AND NOT EXISTS (SELECT FROM jsonb_array_elements(
      north_star_internal.inventory_stock_plan(tenant, environment, released)#>'{documentStock,operations}') v
      WHERE v->>'operationId' = stock_action AND v#>>'{block,effect}' IN ('issue', 'return')) THEN
    RAISE EXCEPTION 'stockSetup.costNotUsed: this action does not use a cost of sales account'; END IF;
  SELECT b.asset_account, b.clearing_account INTO prior_asset, prior_clearing FROM platform.stock_accounting_companies b
    WHERE (b.tenant_id, b.environment_id, b.company_id) = (tenant, environment, company);
  SELECT c.cost_account INTO prior_cost FROM platform.stock_cost_of_sales_accounts c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company);
  -- Permanent: a different pair or cost account than the stored one is refused.
  IF prior_asset IS NOT NULL AND (prior_asset, prior_clearing) IS DISTINCT FROM (asset, clearing) THEN
    RAISE EXCEPTION 'stockSetup.alreadyChosen: the inventory and clearing accounts are already set'; END IF;
  IF cost IS NOT NULL AND prior_cost IS NOT NULL AND prior_cost IS DISTINCT FROM cost THEN
    RAISE EXCEPTION 'stockSetup.alreadyChosen: the cost of sales account is already set'; END IF;
  IF prior_asset IS NULL THEN
    PERFORM north_star_internal.stock_enrol_company(company, asset, clearing);
    facts := facts || jsonb_build_array(
      jsonb_build_object('fact', 'stockInventoryAccount', 'old', NULL, 'new', asset::text),
      jsonb_build_object('fact', 'stockClearingAccount', 'old', NULL, 'new', clearing::text)); END IF;
  IF cost IS NOT NULL AND prior_cost IS NULL THEN
    PERFORM north_star_internal.stock_designate_cost_of_sales(company, cost);
    facts := facts || jsonb_build_array(
      jsonb_build_object('fact', 'stockCostOfSalesAccount', 'old', NULL, 'new', cost::text)); END IF;
  -- The route of this release only; the fence above holds the pointer on it.
  IF stock_action <> 'accountsOnly' AND NOT EXISTS (SELECT FROM platform.stock_document_routes r
      WHERE (r.tenant_id, r.environment_id, r.company_id, r.release_id, r.operation_id)
          = (tenant, environment, company, released, stock_action)) THEN
    PERFORM north_star_internal.stock_enable_document_books(company, stock_action);
    IF NOT EXISTS (SELECT FROM platform.stock_document_routes r
        WHERE (r.tenant_id, r.environment_id, r.company_id, r.release_id, r.operation_id)
            = (tenant, environment, company, released, stock_action)) THEN
      RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
    facts := facts || jsonb_build_array(
      jsonb_build_object('fact', 'stockAction', 'old', NULL, 'new', stock_action || '@' || released::text)); END IF;
  IF facts = '[]' THEN RAISE EXCEPTION 'stockSetup.alreadySetUp'; END IF;
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', facts); END $$;

-- 0193 whole, and what decides whether the accounts can be chosen before the first
-- action: whether stock has moved, and which postings by hand are open here.
CREATE OR REPLACE FUNCTION platform.ledger_stock_setup_read(released uuid, expected_fence bigint, company uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  stock_roles constant text[] := ARRAY['northstar.ledger:role.inventory_asset',
    'northstar.ledger:role.accrued_liability', 'northstar.ledger:role.cost_of_sales'];
  operations jsonb; result jsonb; BEGIN
  IF t IS NULL OR e IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, expected_fence))
     OR platform.is_ai_employee(t, e, nullif(current_setting('north_star.principal_id', true), '')::uuid)
     OR NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.stock_setup',
       'northstar.ledger:capability.books') THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  operations := north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.operation-catalog')->'operations';
  WITH enrol AS MATERIALIZED (
    SELECT s.asset_account, s.clearing_account FROM platform.stock_accounting_companies s
     WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company)
  ), cost AS MATERIALIZED (
    SELECT c.cost_account FROM platform.stock_cost_of_sales_accounts c
     WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)
  ), chosen AS MATERIALIZED (
    SELECT a.* FROM platform.ledger_accounts a
     WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
       AND a.account_id IN (SELECT asset_account FROM enrol UNION SELECT clearing_account FROM enrol
                            UNION SELECT cost_account FROM cost)
  )
  SELECT jsonb_build_object('scoped', true,
    'enrolment', (SELECT jsonb_build_object('assetAccountId', asset_account, 'clearingAccountId', clearing_account)
       FROM enrol),
    'cost_account', (SELECT cost_account FROM cost),
    'first_stock', jsonb_build_object('moved', north_star_internal.stock_moved(released, company),
      -- The day opening stock is booked on, and whether that day is closed.
      'day', (SELECT (l.books_start - 1)::text FROM platform.ledger_companies l
         WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company)),
      'closed', coalesce((SELECT l.books_start - 1 <= l.closed_through FROM platform.ledger_companies l
         WHERE (l.tenant_id, l.environment_id, l.company_id) = (t, e, company)), false),
      'open', (SELECT coalesce(jsonb_agg(k ORDER BY k), '[]'::jsonb) FROM unnest(north_star_internal.staff_open_change_kinds(t, e)) k
         WHERE k IN ('openingStock', 'stockDifferences', 'stockTransfers'))),
    'routes', coalesce((SELECT jsonb_agg(r.operation_id ORDER BY r.operation_id) FROM platform.stock_document_routes r
       WHERE (r.tenant_id, r.environment_id, r.company_id, r.release_id) = (t, e, company, released)), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('companyId', a.company_id, 'accountId', a.account_id,
         'kindRoleId', a.kind_role_id, 'active', a.active) ORDER BY a.account_id) FROM chosen a), '[]'::jsonb),
    'chosen', coalesce((SELECT jsonb_agg(jsonb_build_object('accountId', a.account_id, 'roleId', a.kind_role_id,
         'accountCode', a.account_code, 'label', a.label) ORDER BY a.account_id) FROM chosen a), '[]'::jsonb),
    'currencies', coalesce((SELECT jsonb_agg(l.currency_code ORDER BY l.currency_code)
       FROM platform.ledger_currencies l), '[]'::jsonb),
    'operations', operations,
    'documents', coalesce((SELECT jsonb_object_agg(ent->>'entityId', ent->>'label')
       FROM jsonb_array_elements(platform.document_app(t, e, released)->'entities') ent
       WHERE ent->>'entityId' IN (SELECT op#>>'{documentPosting,header,entity}'
         FROM jsonb_array_elements(coalesce(operations, '[]'::jsonb)) op)), '{}'::jsonb),
    'candidates', coalesce((SELECT jsonb_agg(jsonb_build_object('accountId', a.account_id, 'companyId', a.company_id,
         'roleId', a.kind_role_id, 'accountCode', a.account_code, 'label', a.label,
         'origin', EXISTS (SELECT FROM platform.ledger_origin_accounts o
           WHERE (o.tenant_id, o.environment_id, o.company_id, o.account_id) = (a.tenant_id, a.environment_id, a.company_id, a.account_id)),
         'unbalanced', EXISTS (SELECT FROM platform.ledger_balances b
           WHERE (b.tenant_id, b.environment_id, b.company_id, b.account_id) = (a.tenant_id, a.environment_id, a.company_id, a.account_id)
           GROUP BY b.currency_code HAVING sum(b.debit_total) <> sum(b.credit_total)),
         'live', EXISTS (SELECT FROM platform.ledger_lines l
           WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id) = (a.tenant_id, a.environment_id, a.company_id, a.account_id)
             AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions i JOIN platform.open_item_post_dispositions v
               USING (tenant_id, environment_id, company_id, entity_id, record_id, currency_code)
               WHERE (i.tenant_id, i.environment_id, i.company_id) = (a.tenant_id, a.environment_id, a.company_id)
                 AND i.reason_code = 'openItem.issue' AND v.reason_code = 'openItem.void'
                 AND i.entry_id IS NOT NULL AND v.entry_id IS NOT NULL AND l.entry_id IN (i.entry_id, v.entry_id))))
         ORDER BY a.kind_role_id, a.account_id)
       FROM platform.ledger_accounts a
       WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
         AND a.active AND a.kind_role_id = ANY (stock_roles)), '[]'::jsonb))
    INTO result;
  RETURN result; END $$;

REVOKE ALL ON FUNCTION north_star_internal.stock_cost_brought(),north_star_internal.stock_cost_before(uuid,text[]),north_star_internal.stock_moved(uuid,uuid) FROM PUBLIC;
