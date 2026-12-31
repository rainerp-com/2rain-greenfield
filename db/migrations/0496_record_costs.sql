-- RECORD-TREE-5: what the books hold as the cost of many records at once, for a sum "with everything under it". It answers
-- what 0231's ledger_record_pl says as `cost` of each, by the same three questions: may this person read the journals and
-- these types in this company; is every line that names one of the records income or expense; do the lines of the accounts
-- they touch agree with the balances. A no to one of them is one row that says `whole` false and nothing else.
-- `waiting`: takes and put backs of stock on a record whose cost is not among its lines (0231: partsNotIncluded and
-- putBacksWaiting), so that a sum without them can say so. `records`: these alone; NULL is every record of these types.
-- An archived record counts: what was spent on it was spent.
-- Where the books have a home currency each line is told in it, as 0449 has ledger_record_pl tell them.
CREATE FUNCTION north_star_internal.ledger_costs_of(released uuid, company uuid, entities text[], records uuid[])
RETURNS TABLE (whole boolean, entity text, record_id uuid, currency text, amount numeric, waiting bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp
-- For a table that was filled a moment ago, one PostgreSQL has no right numbers of: joined all at once and not line by line,
-- and in the order written here. In an order of its own it put entries beside accounts before lines: 14,000 took 59 s.
SET enable_nestloop = off SET join_collapse_limit = 1 SET from_collapse_limit = 1 SET jit = off AS $$
#variable_conflict use_column
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  catalog jsonb; storage jsonb; one text; home text; complete boolean; tied boolean; BEGIN
  whole := false;
  IF coalesce(cardinality(entities),0) = 0 OR NOT coalesce(north_star_internal.ledger_may_read(company),false)
    OR NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released))
    THEN RETURN NEXT; RETURN; END IF;
  catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
  storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  FOREACH one IN ARRAY entities LOOP
    -- Text only for a type of this release that costs are kept of, of one company, whose record this person may read.
    IF one IS NULL OR north_star_internal.ledger_cost_target_sql(catalog,storage,company,one) IS NULL
      THEN RETURN NEXT; RETURN; END IF; END LOOP;
  -- Asked of no record: whether this person may be told at all. No row is a yes.
  IF cardinality(records) = 0 THEN RETURN; END IF;
  SELECT c.home_currency INTO home FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,company);
  SELECT NOT EXISTS (SELECT FROM platform.ledger_lines l
      JOIN (SELECT s.set_id FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
        WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company) AND m->>'dimensionId'='costObject'
          AND m->>'entityId'=ANY(entities) AND (records IS NULL OR (m->>'recordId')::uuid=ANY(records))) n ON n.set_id=l.dimension_set_id
      LEFT JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id)
      LEFT JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company)
        AND r.role_class IS DISTINCT FROM 'income' AND r.role_class IS DISTINCT FROM 'expense') INTO complete;
  IF NOT complete THEN RETURN NEXT; RETURN; END IF;
  WITH touched AS MATERIALIZED (
    SELECT DISTINCT l.account_id,l.currency_code FROM platform.ledger_lines l
      JOIN (SELECT s.set_id FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
        WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company) AND m->>'dimensionId'='costObject'
          AND m->>'entityId'=ANY(entities) AND (records IS NULL OR (m->>'recordId')::uuid=ANY(records))) n ON n.set_id=l.dimension_set_id
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company)
  ), summed AS (
    SELECT l.account_id,l.currency_code,x.accounting_date-(extract(day FROM x.accounting_date)::int-1) AS month,
      sum(CASE WHEN l.side='D' THEN l.amount ELSE 0 END) AS debits,sum(CASE WHEN l.side='C' THEN l.amount ELSE 0 END) AS credits,
      sum(CASE WHEN l.side='D' THEN l.home_amount ELSE 0 END) AS home_debits,sum(CASE WHEN l.side='C' THEN l.home_amount ELSE 0 END) AS home_credits
      FROM platform.ledger_lines l JOIN touched USING (account_id,currency_code)
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company) GROUP BY 1,2,3
  ), balances AS (
    SELECT b.account_id,b.currency_code,b.accounting_month AS month,b.debit_total AS debits,b.credit_total AS credits,
      b.home_debit_total AS home_debits,b.home_credit_total AS home_credits
      FROM platform.ledger_balances b JOIN touched USING (account_id,currency_code)
      WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,company)
  )
  SELECT NOT EXISTS (SELECT FROM summed FULL JOIN balances USING (account_id,currency_code,month)
    WHERE (summed.debits,summed.credits,summed.home_debits,summed.home_credits) IS DISTINCT FROM
      (balances.debits,balances.credits,balances.home_debits,balances.home_credits)) INTO tied;
  IF NOT tied THEN RETURN NEXT; RETURN; END IF;
  RETURN QUERY WITH named AS MATERIALIZED (
    SELECT s.set_id,m->>'entityId' AS of_type,(m->>'recordId')::uuid AS of_record
      FROM platform.ledger_dimension_sets s CROSS JOIN LATERAL jsonb_array_elements(s.members) m
      WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,company) AND m->>'dimensionId'='costObject'
        AND m->>'entityId'=ANY(entities) AND (records IS NULL OR (m->>'recordId')::uuid=ANY(records))
  ), rl AS MATERIALIZED (
    SELECT n.of_type,n.of_record,coalesce(home,l.currency_code) AS currency_code,c.minor_unit,r.role_class,
      CASE WHEN x.reason_code LIKE 'stock.%' THEN x.record_id END AS stock_record,
      CASE WHEN l.side='D' THEN 1 ELSE -1 END*CASE WHEN home IS NULL THEN l.amount ELSE l.home_amount END AS signed
      FROM platform.ledger_lines l JOIN named n ON n.set_id=l.dimension_set_id
      JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.currency_code)=
        (l.tenant_id,l.environment_id,l.entry_id,l.company_id,l.currency_code)
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
      JOIN platform.ledger_currencies c ON c.currency_code=coalesce(home,l.currency_code)
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,company)
  ), moved AS MATERIALIZED (
    SELECT m.* FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company) AND m.effect IN ('issue','return')
        AND m.cost_object_entity_id=ANY(entities) AND (records IS NULL OR m.cost_object_record_id=ANY(records))
  ), put_back AS MATERIALIZED (
    SELECT r.reversal_of_movement_id AS movement_id,sum(r.quantity_delta) AS quantity FROM platform.inventory_movement_facts r
      WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,company) AND r.reversal_of_movement_id IS NOT NULL GROUP BY 1
  ), stocked AS MATERIALIZED (
    SELECT DISTINCT rl.of_type,rl.of_record,rl.stock_record FROM rl WHERE rl.stock_record IS NOT NULL
  ), open AS (
    SELECT m.cost_object_entity_id AS of_type,m.cost_object_record_id AS of_record FROM moved m
      LEFT JOIN put_back b ON b.movement_id=m.movement_id
      LEFT JOIN stocked own ON (own.of_type,own.of_record,own.stock_record)=(m.cost_object_entity_id,m.cost_object_record_id,m.transaction_id)
      LEFT JOIN platform.inventory_movement_facts i ON (i.tenant_id,i.environment_id,i.company_id,i.movement_id)=
        (m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      LEFT JOIN stocked taken ON (taken.of_type,taken.of_record,taken.stock_record)=
        (m.cost_object_entity_id,m.cost_object_record_id,i.transaction_id)
      WHERE own.stock_record IS NULL
        AND NOT EXISTS (SELECT FROM platform.stock_accounting_outcomes o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id,o.disposition)=(t,e,company,m.transaction_id,'zeroValue'))
        -- A put back waits only where the cost of its take stands among the lines.
        AND CASE m.effect WHEN 'issue' THEN coalesce(b.quantity,0) < -m.quantity_delta ELSE taken.stock_record IS NOT NULL END)
  SELECT true,rl.of_type,rl.of_record,rl.currency_code::text,
      round(sum(rl.signed)/power(10::numeric,rl.minor_unit),rl.minor_unit),0::bigint
    FROM rl WHERE rl.role_class='expense' GROUP BY rl.of_type,rl.of_record,rl.currency_code,rl.minor_unit
  UNION ALL SELECT true,o.of_type,o.of_record,NULL,NULL,count(*) FROM open o GROUP BY 2,3; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_costs_of(uuid,uuid,text[],uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.ledger_costs_of(uuid,uuid,text[],uuid[]) TO north_star_module_runtime;
