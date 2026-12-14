-- An internal read of the original posted amount. The caller supplies the
-- released path and the two document identities. No price, quantity or
-- movement ID is supplied by the charge. Never use this as a reservation:
-- issue must lock the source and subtract live settlements before posting.
CREATE FUNCTION north_star_internal.match_posted_source(
  p_company uuid, p_delivery_entity text, p_line_entity text,
  p_delivery uuid, p_line uuid, p_measure text, p_link text,
  p_order_entity text, p_order uuid, p_order_line uuid, p_item uuid)
RETURNS TABLE(movement_id uuid, order_line_id uuid, delivery_line_id uuid,
  unit_id text, currency text, quantity text, amount_minor text,
  unit_cost text, minor_scale integer)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
  -- Reopening and confirming again leaves both the old allocation and
  -- its compensation. Only a single live allocation can establish origin.
  WITH live AS (
    SELECT a.*,count(*) OVER () AS origins
    FROM platform.progress_allocations a
    WHERE a.tenant_id=north_star_internal.trusted_tenant_id()
      AND a.environment_id=north_star_internal.trusted_environment_id()
      AND a.company_id=p_company
      AND a.measure_id=p_measure
      AND a.link_id=p_link
      AND a.target_header_id=p_delivery
      AND a.target_line_id=p_line
      AND a.compensates IS NULL AND NOT a.reduces
      AND NOT EXISTS (SELECT FROM platform.progress_allocations undo
        WHERE undo.compensates=a.allocation_id)
  ), booked AS (
    SELECT m.movement_id,a.source_line_id,m.source_line_id AS delivered,
      m.base_unit_id,k.currency,trim_scale(r.quantity)::text AS units,
      r.amount_minor::text AS minor,line->>'unitCost' AS price,k.minor_scale::integer,
      count(*) OVER () AS candidates
    FROM live a
    JOIN platform.inventory_movement_facts m
      ON (m.tenant_id,m.environment_id,m.company_id,m.source_record_id,m.source_line_id)=
         (a.tenant_id,a.environment_id,a.company_id,a.target_header_id,a.target_line_id)
    JOIN platform.inventory_document_grants g
      ON (g.tenant_id,g.environment_id,g.company_id,g.transaction_id)=
         (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)
    JOIN LATERAL jsonb_array_elements(g.reviewed->'lines') line ON line->>'id'=m.source_line_id::text
    JOIN platform.stock_clearing_entitlements r
      ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id,r.transaction_id)=
         (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.transaction_id)
    JOIN platform.inventory_cost_components k
      ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=
         (m.tenant_id,m.environment_id,m.company_id,m.movement_id)
    JOIN platform.stock_accounting_outcomes o
      ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=
         (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)
    LEFT JOIN platform.stock_accounting_releases x
      ON (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=
         (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)
    JOIN platform.ledger_lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=
         (r.tenant_id,r.environment_id,r.company_id,r.original_entry_id,r.original_line_number)
    WHERE a.origins=1
      AND a.source_parent_id=p_order
      AND a.source_line_id=p_order_line
      AND m.source_entity_id=p_delivery_entity
      AND m.source_line_entity_id=p_line_entity
      AND m.cost_object_entity_id=p_order_entity
      AND m.cost_object_record_id=a.source_parent_id
      AND m.item_id=p_item
      AND m.base_unit_id=a.unit_id AND m.quantity_delta=a.quantity
      AND north_star_internal.stock_receipt_line_matches(g,m)
      AND north_star_internal.inventory_cost_matches(g,m)
      AND line->>'currency'=k.currency
      -- The percentage check uses the reviewed decimal. Compare it to
      -- the frozen rational without division or rounding.
      AND CASE WHEN line->>'unitCost' ~ '^[0-9]{1,24}([.][0-9]{1,18})?$'
        THEN (k.unit_cost->>'n')::numeric=(line->>'unitCost')::numeric*(k.unit_cost->>'d')::numeric
        ELSE false END
      AND (r.source_entity_id,r.source_record_id,r.source_line_id,r.item_id,r.base_unit_id,r.quantity)=
          (m.source_entity_id,m.source_record_id,m.source_line_id,m.item_id,m.base_unit_id,m.quantity_delta)
      AND r.amount_minor=k.minor_delta AND r.currency_code=k.currency
      AND o.mirror_of IS NULL AND m.movement_id=ANY(o.movement_ids)
      AND o.currency_code=k.currency AND coalesce(o.entry_id,x.entry_id)=r.original_entry_id
      AND l.side='C' AND l.account_id=r.clearing_account_id
      AND l.amount=r.amount_minor AND l.currency_code=r.currency_code
      AND NOT EXISTS (SELECT FROM platform.stock_clearing_retirements retired
        WHERE (retired.tenant_id,retired.environment_id,retired.company_id,retired.movement_id)=
              (r.tenant_id,r.environment_id,r.company_id,r.movement_id))
  )
  SELECT b.movement_id,b.source_line_id,b.delivered,b.base_unit_id,b.currency,
         b.units,b.minor,b.price,b.minor_scale FROM booked b WHERE b.candidates=1
$$;
REVOKE ALL ON FUNCTION north_star_internal.match_posted_source(
  uuid,text,text,uuid,uuid,text,text,text,uuid,uuid,uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
