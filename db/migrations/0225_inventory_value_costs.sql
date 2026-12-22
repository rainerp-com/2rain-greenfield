-- OWNER-DISTRIBUTION-1 (review defect 1). The stored costs the Inventory value
-- page may show this person, read only. `inventory_book_history` (0166) answers
-- for ONE action and then returns every movement of the company: right for the
-- posting kernel, which needs the whole pool, wrong for a page. Here each
-- movement is judged by the action that posted it:
--   * a stock document's cost is a fact only when `inventory_valued_route`
--     finds this person's own grants for every input of THAT action;
--     otherwise its id is listed in `withheld`, without a figure;
--   * a built-in receipt's or shipment's cost needs the built-in cost inputs.
--     The compiler puts those reads on every valued action (`costReads`), so
--     any action this person may read proves them;
--   * an action not enabled for stock accounting in the company hides nothing:
--     enabling is about posting, not about reading.
-- Damaged evidence withholds the whole answer, by the same comparison as 0221
-- (0166 plus a booked unit's own transfer, which carries its document grant,
-- no legacy row and no cost: BATCH-252).
-- No table, index, permission or role grant changes; only EXECUTE, to the same
-- role that already runs `inventory_book_history`.
CREATE FUNCTION north_star_internal.inventory_value_costs(c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  enrolled boolean; readable text[]; damaged boolean; facts jsonb; withheld jsonb; BEGIN
  SELECT coalesce(array_agg(v->>'operationId'),'{}') INTO readable
    FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
    WHERE north_star_internal.inventory_valued_route(v->>'operationId',c,r) IS NOT NULL;
  -- Nothing readable: say nothing, not even which movements have a cost.
  IF cardinality(readable)=0 THEN RETURN NULL; END IF;
  enrolled:=EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c));
  WITH judged AS (
    SELECT m.movement_id,m.disposition<>'quantityOnly' AS costed,
      m.effect NOT IN ('receive','issue','return') OR m.operation_id=ANY(readable) AS allowed,
      CASE WHEN m.disposition='quantityOnly' THEN 'null'::jsonb ELSE north_star_internal.inventory_frozen_cost(m) END AS cost,
      CASE WHEN m.effect='receive' THEN
        a.grant_id IS NULL OR a.reviewed->>'effect' IS DISTINCT FROM 'receive' OR a.operation_id<>m.operation_id
        OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
        OR a.source_revision<>m.source_revision OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      WHEN m.effect IN ('issue','return') THEN
        a.grant_id IS NULL OR a.operation_id<>m.operation_id OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      WHEN m.effect IN ('transferOut','transferIn') AND a.reviewed ? 'custody' THEN
        a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
        OR a.source_revision<>m.source_revision OR m.disposition<>'quantityOnly'
        OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      ELSE legacy.grant_id IS NULL OR legacy.operation_id<>m.operation_id OR
        (m.disposition<>'quantityOnly' AND NOT (enrolled AND m.disposition='complete'
         AND m.effect IN ('receipt','shipment') AND EXISTS (
           SELECT FROM platform.stock_accounting_outcomes o JOIN platform.inventory_cost_components k
             ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code)
           WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,m.transaction_id)
             AND m.movement_id=ANY(o.movement_ids)))) END AS broken
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_document_grants a
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_posts p
    USING (tenant_id,environment_id,company_id,transaction_id) LEFT JOIN platform.inventory_legacy_grants legacy
    ON (legacy.tenant_id,legacy.environment_id,legacy.company_id,legacy.grant_id)=(p.tenant_id,p.environment_id,p.company_id,p.grant_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)
  )
  SELECT coalesce(bool_or(j.broken),false),
      coalesce(jsonb_object_agg(j.movement_id,j.cost) FILTER (WHERE j.allowed OR NOT j.costed),'{}'),
      coalesce(jsonb_agg(j.movement_id ORDER BY j.movement_id) FILTER (WHERE j.costed AND NOT j.allowed),'[]')
    INTO damaged,facts,withheld FROM judged j;
  IF damaged THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('facts',facts,'withheld',withheld,'minorUnits',
    (SELECT jsonb_object_agg(currency_code,minor_unit) FROM platform.ledger_currencies)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.inventory_value_costs(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.inventory_value_costs(uuid,uuid) TO north_star_module_runtime;
