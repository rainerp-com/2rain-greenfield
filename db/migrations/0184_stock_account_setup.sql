-- STOCK-ACCOUNT-SETUP-1. The signed-in owner, or a bookkeeper whose role
-- includes it, chooses the company's inventory, received-not-billed clearing
-- and cost-of-sales accounts and enables one released stock action. This is
-- its own ledger permission, `stock_setup`, never books_configure: the choice
-- is write-once (the immutable triggers of 0104, 0164 and 0165) and changes
-- how the company posts. Modelled on Close (0152): grant consumption, the
-- release fence, the policy epoch and ledger_may with the operation's own
-- permission, then the three existing internal setup functions, which stay
-- revoked from every runtime role. Nothing here defaults an account: each is
-- named by its code. A route stays keyed to the release it was enabled under
-- (0165), so a new published design needs this operation again.
CREATE FUNCTION platform.ledger_apply_stock_setup(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE tenant uuid := north_star_internal.trusted_tenant_id(); environment uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; invocation uuid; locked text; stored bigint; stock_action text;
  asset uuid; clearing uuid; cost uuid; prior_asset uuid; prior_clearing uuid; prior_cost uuid;
  facts jsonb := '[]'; picked record; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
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
     OR char_length(args->>'operationId') NOT BETWEEN 1 AND 300 THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  stock_action := btrim(args->>'operationId');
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
  IF lower(btrim(coalesce(args->>'permanent', ''))) <> 'yes' THEN
    RAISE EXCEPTION 'stockSetup.permanenceNotConfirmed'; END IF;
  -- Lock 3 first, as the setup functions take it: the company row.
  PERFORM FROM platform.ledger_companies c
    WHERE (c.tenant_id, c.environment_id, c.company_id) = (tenant, environment, company) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  -- Each account by its code in this company, of exactly the slot's kind.
  FOR picked IN SELECT s.slot, s.code, s.kind, a.account_id, a.active, a.kind_role_id
      FROM (VALUES ('inventory', btrim(args->>'inventoryAccount'), 'northstar.ledger:role.inventory_asset'),
                   ('clearing', btrim(args->>'clearingAccount'), 'northstar.ledger:role.accrued_liability'),
                   ('costOfSales', nullif(btrim(coalesce(args->>'costOfSalesAccount', '')), ''),
                    'northstar.ledger:role.cost_of_sales')) s(slot, code, kind)
      LEFT JOIN platform.ledger_accounts a
        ON (a.tenant_id, a.environment_id, a.company_id, a.account_code) = (tenant, environment, company, s.code)
     WHERE s.code IS NOT NULL ORDER BY a.account_id LOOP
    IF picked.account_id IS NULL OR NOT picked.active OR picked.kind_role_id IS DISTINCT FROM picked.kind THEN
      RAISE EXCEPTION 'stockSetup.accountKind: % account % is not an active % account', picked.slot, picked.code,
        split_part(picked.kind, '.', 3); END IF;
    CASE picked.slot WHEN 'inventory' THEN asset := picked.account_id;
      WHEN 'clearing' THEN clearing := picked.account_id; ELSE cost := picked.account_id; END CASE; END LOOP;
  IF asset IS NULL OR clearing IS NULL THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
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

-- The facts the stock-account review reads, for a holder of the same
-- permission on the verified release only: the company's stored setup rows,
-- the release's operation catalog and the active candidate accounts of the
-- asked roles, each exactly as published-stock-books-facts.ts and
-- published-stock-books-choices.ts read them with an owner connection.
-- Read-only; "not yours" and "not there" are one refusal.
CREATE FUNCTION platform.ledger_stock_setup_read(released uuid, expected_fence bigint, company uuid, roles text[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  result jsonb; BEGIN
  IF t IS NULL OR e IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, expected_fence))
     OR NOT north_star_internal.ledger_may(company, 'northstar.ledger:permission.stock_setup',
       'northstar.ledger:capability.books') THEN
    RAISE EXCEPTION 'ledger.unavailable'; END IF;
  WITH enrol AS MATERIALIZED (
    SELECT s.asset_account, s.clearing_account FROM platform.stock_accounting_companies s
     WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company)
  ), cost AS MATERIALIZED (
    SELECT c.cost_account FROM platform.stock_cost_of_sales_accounts c
     WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)
  )
  SELECT jsonb_build_object('scoped', true,
    'enrolment', (SELECT jsonb_build_object('assetAccountId', asset_account, 'clearingAccountId', clearing_account)
       FROM enrol),
    'cost_account', (SELECT cost_account FROM cost),
    'routes', coalesce((SELECT jsonb_agg(r.operation_id ORDER BY r.operation_id) FROM platform.stock_document_routes r
       WHERE (r.tenant_id, r.environment_id, r.company_id, r.release_id) = (t, e, company, released)), '[]'::jsonb),
    'accounts', coalesce((SELECT jsonb_agg(jsonb_build_object('companyId', a.company_id, 'accountId', a.account_id,
         'kindRoleId', a.kind_role_id, 'active', a.active) ORDER BY a.account_id) FROM platform.ledger_accounts a
       WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
         AND a.account_id IN (SELECT asset_account FROM enrol UNION SELECT clearing_account FROM enrol
                              UNION SELECT cost_account FROM cost)), '[]'::jsonb),
    'currencies', coalesce((SELECT jsonb_agg(l.currency_code ORDER BY l.currency_code)
       FROM platform.ledger_currencies l), '[]'::jsonb),
    'operations', north_star_internal.ledger_release_projection(released,
       'northstar.compiler:projection-family.operation-catalog')->'operations',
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
         AND a.active AND a.kind_role_id = ANY (coalesce(roles, '{}'))), '[]'::jsonb))
    INTO result;
  RETURN result; END $$;

REVOKE ALL ON FUNCTION platform.ledger_apply_stock_setup(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_stock_setup_read(uuid,bigint,uuid,text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_apply_stock_setup(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_stock_setup_read(uuid,bigint,uuid,text[]) TO north_star_runtime;
