-- COST-OBJECT-SOURCES-1. A part taken from stock counts on the job it was
-- taken for. A valued document issue whose binding declares `costObjectLink`
-- (canonical; always the issue's own `costObject` role, a declared
-- cost-object type) stores that record on its cost-of-sales line. The amount
-- is the cost the inventory engine already froze (inventory_cost_components);
-- no new costing and no second entry. The record is the one the movement
-- facts already carry (cost_object_entity_id/record_id).
--
-- The one body changed is stock_books_write (last defined in 0165):
--   fresh entry: the cost-of-sales leg of each issue movement whose operation
--     declares the link in the release the issue was reviewed under (its
--     inventory_document_grants row) gains `costObject`. The asset leg never
--     does (the writer refuses a record on a balance-sheet line). Receipts,
--     order shipments and undeclared issues post exactly as before.
--   mirror (a return, or the release of a held return): the claimed legs now
--     carry the original lines' records, exactly as ledger_write_entry builds
--     its own mirror, so the claim digest equals the writer's digest and the
--     return credits the same record. Before this, every mirror's lines had
--     no record, so the old and new legs are identical for them.
-- The writer validates each member as for a journal (declared type, live
-- record the poster may read, in the entry company, income/expense line).
-- No table, grant or permission changes.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_write(r uuid,c uuid,tx uuid,cur text,instant timestamptz,
  original uuid,reason text,revision bigint) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  b platform.stock_accounting_companies; legs jsonb; prov jsonb; entry uuid; expense uuid; named jsonb := '[]'; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  -- The general ledger allows inactive accounts on mirrors. A held
  -- document return must still wait for both stock accounts to be active.
  IF reason='stock.release' AND original IS NOT NULL AND EXISTS (
      SELECT FROM platform.stock_accounting_obligations WHERE
        (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx) AND document_grant IS NOT NULL) THEN
    PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
    SELECT cost_account INTO STRICT expense FROM platform.stock_cost_of_sales_accounts
      WHERE (tenant_id,environment_id,company_id)=(t,e,c);
    PERFORM FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
      AND account_id IN (b.asset_account,expense) ORDER BY account_id FOR SHARE;
    IF (SELECT count(*) FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c)
      AND active AND account_id IN (b.asset_account,expense))<>2 THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF; END IF;
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',revision,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',reason);
  IF original IS NULL THEN
    IF EXISTS (SELECT FROM platform.inventory_movement_facts
        WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx) AND effect IN ('shipment','issue')) THEN
      SELECT cost_account INTO STRICT expense FROM platform.stock_cost_of_sales_accounts
        WHERE (tenant_id,environment_id,company_id)=(t,e,c); END IF;
    -- COST-OBJECT-SOURCES-1: the issue operations whose reviewed release
    -- declares costObjectLink (always the issue's own costObject role).
    IF expense IS NOT NULL THEN
      SELECT coalesce(jsonb_agg(DISTINCT g.operation_id),'[]') INTO named FROM platform.inventory_document_grants g
        CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,g.release_id)#>'{documentStock,operations}') v
        WHERE (g.tenant_id,g.environment_id,g.company_id,g.transaction_id)=(t,e,c,tx) AND NOT g.reviewed ? 'originalTransaction'
          AND v->>'operationId'=g.operation_id AND v#>>'{block,effect}'='issue' AND v#>'{block,costObjectLink}' IS NOT NULL; END IF;
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,leg->>'side' DESC) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      CROSS JOIN LATERAL (VALUES
        (jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset',
          'side',CASE WHEN expense IS NULL THEN 'D' ELSE 'C' END,'amount',abs(k.minor_delta)::bigint)),
        (jsonb_build_object('accountId',coalesce(expense,b.clearing_account),
          'roleId',CASE WHEN expense IS NULL THEN 'northstar.ledger:role.accrued_liability' ELSE 'northstar.ledger:role.cost_of_sales' END,
          'side',CASE WHEN expense IS NULL THEN 'C' ELSE 'D' END,'amount',abs(k.minor_delta)::bigint) ||
          CASE WHEN expense IS NOT NULL AND m.effect='issue' AND named ? m.operation_id AND m.cost_object_record_id IS NOT NULL
            THEN jsonb_build_object('costObject',jsonb_build_object('dimensionId','costObject',
              'entityId',m.cost_object_entity_id,'recordId',m.cost_object_record_id::text))
            ELSE '{}'::jsonb END)) v(leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0;
  ELSE
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
      'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
      CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
      ORDER BY l.line_number) INTO legs
      FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,original,cur); END IF;
  IF legs IS NULL THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
    VALUES(t,e,c,tx,r,original,north_star_internal.ledger_entry_digest(c,'posting',cur,
      north_star_internal.ledger_business_day(c,instant),legs,prov));
  entry:=north_star_internal.ledger_write_entry(r,c,'posting',jsonb_build_object('instant',to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
    cur,CASE WHEN original IS NULL THEN legs END,prov,original);
  -- GRNI entitlements: a fresh receipt opens one per booked movement, at its clearing line (asset line + 1).
  IF original IS NULL AND expense IS NULL THEN
    INSERT INTO platform.stock_clearing_entitlements(tenant_id,environment_id,company_id,movement_id,transaction_id,
      original_entry_id,original_line_number,clearing_account_id,currency_code,amount_minor,quantity,item_id,base_unit_id,
      source_entity_id,source_record_id,source_line_id)
      SELECT t,e,c,m.movement_id,tx,entry,2*row_number() OVER (ORDER BY m.source_line_id),b.clearing_account,cur,
        k.minor_delta::bigint,m.quantity_delta,m.item_id,m.base_unit_id,m.source_entity_id,m.source_record_id,m.source_line_id
        FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0
        ORDER BY m.source_line_id; END IF;
  RETURN entry; END $$;
