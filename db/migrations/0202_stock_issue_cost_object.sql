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

-- COST-OBJECT-SOURCES-1. The record's own panel (0186 body; checks,
-- visibility and grants unchanged) splits cost into parts (stock postings)
-- and other cost, names each posting's source, and counts the stock taken
-- for the record whose cost is not in the figures, so the page can say so.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_record_pl(released uuid, company uuid, entity text, record_id uuid, query_id text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; storage jsonb; target_sql text; visible boolean; complete boolean; tied boolean; cutover timestamptz;
  member jsonb := jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',entity,'recordId',record_id::text));
  posting_cap constant integer := 200; answer jsonb; not_included bigint; BEGIN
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
  SELECT NOT EXISTS (SELECT FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      LEFT JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id)
      LEFT JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
        AND r.role_class IS DISTINCT FROM 'income' AND r.role_class IS DISTINCT FROM 'expense') INTO complete;
  IF NOT complete THEN RETURN jsonb_build_object('status','withheld'); END IF;
  WITH touched AS (
    SELECT DISTINCT l.account_id,l.currency_code FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
  ), summed AS (
    SELECT l.account_id,l.currency_code,x.accounting_date-(extract(day FROM x.accounting_date)::int-1) AS month,
      sum(CASE WHEN l.side='D' THEN l.amount ELSE 0 END) AS debits,sum(CASE WHEN l.side='C' THEN l.amount ELSE 0 END) AS credits
      FROM platform.ledger_lines l JOIN touched USING (account_id,currency_code)
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) GROUP BY 1,2,3
  ), balances AS (
    SELECT b.account_id,b.currency_code,b.accounting_month AS month,b.debit_total AS debits,b.credit_total AS credits
      FROM platform.ledger_balances b JOIN touched USING (account_id,currency_code)
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company)
  )
  SELECT NOT EXISTS (SELECT FROM summed FULL JOIN balances USING (account_id,currency_code,month)
    WHERE (summed.debits,summed.credits) IS DISTINCT FROM (balances.debits,balances.credits)) INTO tied;
  IF NOT tied THEN RETURN jsonb_build_object('status','withheld'); END IF;
  SELECT applied_at INTO STRICT cutover FROM north_star_internal.schema_migrations WHERE name ~ '^[0-9]+_ledger_cost_objects[.]sql$';
  -- One pass over this record's lines (amount keeps ledger_lines' bigint).
  WITH rl AS MATERIALIZED (
    SELECT l.entry_id,l.line_number,x.entry_number,x.accounting_date,x.entry_kind,x.reason_code,x.record_id AS source_record,
      CASE WHEN x.reason_code LIKE 'openItem.%' THEN 'document' WHEN x.reason_code LIKE 'stock.%' THEN 'stock' ELSE 'journal' END AS source,
      l.currency_code,c.minor_unit,
      a.account_code,a.label AS account_label,a.kind_role_id AS role_id,r.role_class,l.side,l.amount,
      CASE WHEN (r.role_class='income') = (l.side='C') THEN l.amount ELSE -l.amount END AS signed
      FROM platform.ledger_lines l
      JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      JOIN platform.ledger_currencies c ON c.currency_code=l.currency_code
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) AND s.members @> member
        AND r.role_class IN ('income','expense')
  )
  SELECT jsonb_build_object('status','available','cutover',cutover,
    -- COST-OBJECT-SOURCES-1: stock taken for this record (movement facts
    -- naming it, issue or return) whose cost is not among these lines: stock
    -- accounting off, the take not recording its record, or a held journal.
    -- A zero-value take is included (it has no cost to post).
    'partsNotIncluded',(SELECT count(*) FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,company,entity,record_id)
        AND m.effect IN ('issue','return')
        AND NOT EXISTS (SELECT FROM rl WHERE rl.source='stock' AND rl.source_record=m.transaction_id)
        AND NOT EXISTS (SELECT FROM platform.stock_accounting_outcomes o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id,o.disposition)=(t,e,company,m.transaction_id,'zeroValue'))),
    'months',(SELECT coalesce(jsonb_agg(jsonb_build_object('month',month,'currency',currency_code,
        'income',round(income / power(10::numeric,minor_unit),minor_unit)::text,
        'expense',round(expense / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY month,currency_code),'[]')
      FROM (SELECT accounting_date-(extract(day FROM accounting_date)::int-1) AS month,currency_code,minor_unit,
          sum(CASE WHEN role_class='income' THEN signed ELSE 0 END) AS income,
          sum(CASE WHEN role_class='expense' THEN signed ELSE 0 END) AS expense FROM rl GROUP BY 1,2,3) m),
    'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,'class',role_class,'group',role_id,
        'accountCode',account_code,'accountLabel',account_label,
        'amount',round(minor / power(10::numeric,minor_unit),minor_unit)::text)
        ORDER BY currency_code,role_class DESC,role_id,account_code),'[]')
      FROM (SELECT currency_code,minor_unit,role_class,role_id,account_code,account_label,sum(signed) AS minor
        FROM rl GROUP BY 1,2,3,4,5,6) g),
    -- Parts are the cost lines of stock postings; other cost is every other
    -- cost line. Each line is in exactly one, so parts + other = cost.
    'totals',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency_code,
        'revenue',round(revenue / power(10::numeric,minor_unit),minor_unit)::text,
        'parts',round(parts / power(10::numeric,minor_unit),minor_unit)::text,
        'otherCost',round((cost - parts) / power(10::numeric,minor_unit),minor_unit)::text,
        'cost',round(cost / power(10::numeric,minor_unit),minor_unit)::text,
        'margin',round((revenue - cost) / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY currency_code),'[]')
      FROM (SELECT currency_code,minor_unit,sum(CASE WHEN role_class='income' THEN signed ELSE 0 END) AS revenue,
        sum(CASE WHEN role_class='expense' AND source='stock' THEN signed ELSE 0 END) AS parts,
        sum(CASE WHEN role_class='expense' THEN signed ELSE 0 END) AS cost FROM rl GROUP BY 1,2) g),
    'postings',(SELECT coalesce(jsonb_agg(jsonb_build_object('entryId',entry_id,'entryNumber',entry_number::text,'line',line_number,
        'day',accounting_date,'kind',entry_kind,'source',source,'accountCode',account_code,'currency',currency_code,
        'side',CASE side WHEN 'D' THEN 'debit' ELSE 'credit' END,
        'amount',round(amount / power(10::numeric,minor_unit),minor_unit)::text) ORDER BY entry_number,line_number),'[]')
      FROM (SELECT * FROM rl ORDER BY entry_number,line_number LIMIT posting_cap) p),
    'postingsTruncated',(SELECT count(*) FROM rl) > posting_cap,
    -- What the figures are made of: 'document' for invoice and bill postings
    -- (open-item issue and void), 'stock' for stock taken (issue, return,
    -- held release), 'journal' for everything else.
    'sources',(SELECT coalesce(jsonb_agg(DISTINCT source),'[]') FROM rl))
    INTO answer;
  RETURN answer; END $$;
-- CREATE OR REPLACE keeps 0186's privileges; no grant is restated.
