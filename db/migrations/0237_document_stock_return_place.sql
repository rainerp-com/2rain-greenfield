-- RETURN-PART-2: a line of a return may put its goods in another place than the
-- one they were taken from (goods that are not to be offered again).
--
-- The place is a fact of the confirmed return: it counts only when the release's
-- return declares a place on its lines and the review the person confirmed names
-- it for that line. Item, unit, company, record, line, quantity rule and cost
-- stay the issue's. An item's value is kept per item, not per place, so no cent
-- changes. No table, column, role, permission or grant. The two functions
-- replaced whole below (0231) keep the privileges they have.

CREATE FUNCTION north_star_internal.inventory_return_place(a platform.inventory_document_grants,line uuid) RETURNS uuid
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (l->>'returnPlace')::uuid FROM jsonb_array_elements(a.reviewed->'lines') l
    WHERE l->>'id'=line::text AND l ? 'returnPlace' AND a.reviewed->'partReturn'='true'::jsonb
    AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id)
        #>'{documentStock,operations}') v WHERE v->>'operationId'=a.operation_id AND v#>>'{block,header,entity}'=a.source_entity_id
      AND v#>>'{block,bindingVersion}'='documentStock/v7' AND v#>'{block,lines}' ? 'place')
$$;
REVOKE ALL ON FUNCTION north_star_internal.inventory_return_place(platform.inventory_document_grants,uuid)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;

-- 0231 whole, plus the named place.
CREATE OR REPLACE FUNCTION north_star_internal.stock_return_within_issue() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE src platform.inventory_movement_facts; back numeric; place uuid; BEGIN
  -- An older snapshot would sum without the return it waited for.
  IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'inventory.returnIsolation'; END IF;
  SELECT * INTO src FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=
    (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.reversal_of_movement_id) FOR NO KEY UPDATE;
  -- Another place only when the confirmed return that posts this names it.
  SELECT north_star_internal.inventory_return_place(a,NEW.source_line_id) INTO place FROM platform.inventory_document_grants a
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.transaction_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id)
      AND a.consumed_at IS NOT NULL;
  IF src.effect IS DISTINCT FROM 'issue'
    OR (src.item_id,coalesce(place,src.location_id),src.base_unit_id,src.cost_object_entity_id,src.cost_object_record_id,src.source_line_entity_id,src.source_line_id)
      IS DISTINCT FROM (NEW.item_id,NEW.location_id,NEW.base_unit_id,NEW.cost_object_entity_id,NEW.cost_object_record_id,
        NEW.source_line_entity_id,NEW.source_line_id) THEN RAISE EXCEPTION 'inventory.returnMismatch'; END IF;
  SELECT r.quantity INTO back FROM north_star_internal.stock_returned(NEW.tenant_id,NEW.environment_id,NEW.company_id,
    NEW.reversal_of_movement_id,ARRAY['return']) r;
  IF back+NEW.quantity_delta>-src.quantity_delta THEN RAISE EXCEPTION 'inventory.returnExceedsIssue'; END IF;
  RETURN NEW; END $$;

-- 0231 whole, plus the named place.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_part_return_matches(a platform.inventory_document_grants,tx uuid,basis jsonb,facts jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  -- A named place its design does not offer is refused, never ignored.
  SELECT NOT EXISTS (SELECT FROM jsonb_array_elements(a.reviewed->'lines') l WHERE l ? 'returnPlace'
      AND north_star_internal.inventory_return_place(a,(l->>'id')::uuid) IS NULL)
    AND count(*)>0 AND count(*)=count(DISTINCT x.reversal_of_movement_id) AND count(*)=count(src.movement_id)
    AND bool_and(a.book_plan IS NULL OR a.book_plan::jsonb->x.source_line_id::text=(
      SELECT jsonb_build_object('disposition',m.disposition,'coverageReason',m.coverage_reason,
        'unvaluedQuantityDelta',north_star_internal.stock_rational_part(m.unvalued_quantity_delta,-x.quantity_delta,-m.quantity_delta),
        'components',coalesce((SELECT jsonb_agg(jsonb_build_object('currency',v.currency,'minorScale',v.minor_scale,
            'minorDelta',north_star_internal.stock_part_minor(-v.minor_delta,-m.quantity_delta,back.quantity,x.quantity_delta)::text,
            'coveredQuantityDelta',north_star_internal.stock_rational_part(v.covered_quantity_delta,-x.quantity_delta,-m.quantity_delta),
            'unitCost',v.unit_cost,'valueDelta',north_star_internal.stock_rational_part(v.value_delta,-x.quantity_delta,-m.quantity_delta))
            ORDER BY v.currency COLLATE "C") FROM platform.inventory_cost_components v
          WHERE (v.tenant_id,v.environment_id,v.company_id,v.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.movement_id)),'[]'))
      FROM platform.inventory_movement_facts m CROSS JOIN LATERAL north_star_internal.stock_returned(m.tenant_id,m.environment_id,
        m.company_id,m.movement_id,ARRAY['return'],x.effective_at,x.recorded_at,tx) back
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(a.tenant_id,a.environment_id,a.company_id,src.movement_id)) IS TRUE)
  FROM jsonb_to_recordset(facts) x(movement_id uuid,reversal_of_movement_id uuid,source_line_id uuid,item_id uuid,
      location_id uuid,cost_object_entity_id text,cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,
      effective_at timestamptz,recorded_at timestamptz)
    CROSS JOIN LATERAL (SELECT north_star_internal.inventory_return_place(a,x.source_line_id) AS id) place
    LEFT JOIN jsonb_to_recordset(basis) src(movement_id uuid,transaction_id uuid,source_line_id uuid,item_id uuid,location_id uuid,
      cost_object_entity_id text,cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz)
    ON src.transaction_id=(a.reviewed->>'originalTransaction')::uuid
      AND (x.reversal_of_movement_id,x.source_line_id,x.item_id,x.location_id,x.cost_object_entity_id,x.cost_object_record_id,x.base_unit_id)=
        (src.movement_id,src.source_line_id,src.item_id,coalesce(place.id,src.location_id),src.cost_object_entity_id,src.cost_object_record_id,src.base_unit_id)
      AND x.quantity_delta>0 AND x.quantity_delta<=-src.quantity_delta
      AND (x.effective_at,x.recorded_at,tx,x.source_line_id,'return'::text COLLATE "C",x.movement_id)>
        (src.effective_at,src.recorded_at,src.transaction_id,src.source_line_id,'issue'::text COLLATE "C",src.movement_id)
$$;
