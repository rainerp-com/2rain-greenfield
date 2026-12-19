-- STOCK-ACCOUNT-SETUP-1. The signed-in owner, or a person whose published
-- role explicitly includes it, chooses the company's inventory,
-- received-not-billed clearing and cost-of-sales accounts and enables one
-- released stock action. This is its own ledger permission, `stock_setup`,
-- never books_configure: the choice is write-once (the immutable triggers of
-- 0104, 0164 and 0165) and changes how the company posts. Modelled on Close
-- (0152): grant consumption, the release fence, the policy epoch and
-- ledger_may with the operation's own permission, then the three existing
-- internal setup functions, which stay revoked from every runtime role.
-- Nothing here defaults an account. Each account arrives as the one the
-- person reviewed and confirmed: its id together with the code and name the
-- review showed. The apply resolves it by id only and refuses it when its
-- code or name changed since the review, so re-coding accounts between the
-- review and the confirmation cannot steer the permanent choice. Only a
-- person confirms it: an AI employee is refused outright. A route stays
-- keyed to the release it was enabled under (0165), so a new published
-- design needs this operation again.

-- The confirmed account token the review step binds: a JSON object of
-- exactly accountId, code and name, as text. Anything else is refused.
CREATE FUNCTION north_star_internal.stock_setup_confirmed(token text) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE parsed jsonb; BEGIN BEGIN
    parsed := token::jsonb;
  EXCEPTION WHEN others THEN RAISE EXCEPTION 'stockSetup.notConfirmed'; END;
  IF jsonb_typeof(parsed) IS DISTINCT FROM 'object' OR parsed - 'accountId' - 'code' - 'name' <> '{}'
     OR jsonb_typeof(parsed->'accountId') IS DISTINCT FROM 'string'
     OR jsonb_typeof(parsed->'code') IS DISTINCT FROM 'string'
     OR jsonb_typeof(parsed->'name') IS DISTINCT FROM 'string'
     OR (parsed->>'accountId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'stockSetup.notConfirmed'; END IF;
  RETURN parsed; END $$;

CREATE FUNCTION platform.ledger_apply_stock_setup(grant_key uuid, released uuid, expected_fence bigint,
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
  IF NOT EXISTS (SELECT FROM platform.stock_document_routes r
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

-- The facts the stock-account review reads, for a person holding the same
-- permission on the active release (pointer and fence) only: the company's stored setup rows
-- (with the code and name of each chosen account, so the review can show
-- them), the release's operation catalog, and the active accounts of the
-- three stock kinds only (inventory asset, accrued liability, cost of
-- sales) with the facts the review needs to block a candidate, and the
-- label of each document a released operation posts (so the task can name
-- each stock action plainly). It lists no other account and no amount.
-- Read-only; "not yours" and "not there" are one refusal.
CREATE FUNCTION platform.ledger_stock_setup_read(released uuid, expected_fence bigint, company uuid)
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

REVOKE ALL ON FUNCTION north_star_internal.stock_setup_confirmed(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.ledger_apply_stock_setup(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_stock_setup_read(uuid,bigint,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_apply_stock_setup(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_stock_setup_read(uuid,bigint,uuid) TO north_star_runtime;

-- Owner ruling (2026-12-18): stock setup is granted to no role implicitly.
-- The capability's engine grant is explicit-only (0192), so a published role
-- with "all" (Admin) or one listing the other bookkeeping permissions holds
-- neither the app permission nor `stock_setup`; a role that names the app
-- permission and the owner seat (which names every permission) do.
INSERT INTO platform.capability_engine_grants(capability_id,binding,permission_id,resource_id,explicit_only) VALUES
  ('northstar.ledger:capability.ledger_stock_setup','','northstar.ledger:permission.stock_setup','northstar.ledger:capability.books',true);
