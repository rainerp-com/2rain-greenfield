-- COST-HOME-1: a release may have none of the built-in receipts, bills and
-- purchase orders. What goods cost is then said by the owner's own documents
-- that bring goods in at a cost, and who may read a cost is who may read them
-- all. The compiler names them among the reads of every costed action, each
-- marked `costSource`. With the built-in records in the release nothing here
-- changes an answer. No role, permission, table grant or EXECUTE grant.

-- 0311 whole, with one more word: the tick "take stock without seeing its cost"
-- stands in for the owner's own sources of a cost as it does for the built-in
-- seven, for a take and its put back and nothing else.
CREATE OR REPLACE FUNCTION north_star_internal.stock_read_held(c uuid,need jsonb,effect text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships member
    JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (member.tenant_id,member.environment_id,member.principal_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND (member.legal_entity_id IS NULL OR member.legal_entity_id=c) AND member.revoked_at IS NULL AND role.revoked_at IS NULL
      AND g.revoked_at IS NULL AND ((g.permission_id,g.resource_id)=(need->>'permissionId',need->>'resourceId')
        OR (need->>'permissionId' IS NOT NULL AND (g.permission_id,g.resource_id)=
          ((SELECT north_star_internal.staff_record_mark(need->>'resourceId')),need->>'resourceId'))
        OR (effect IN ('issue','return') AND need->>'permissionId' IS NOT NULL
          AND (need->'costSource'='true'::jsonb OR split_part(need->>'resourceId',':entity.',2) IN ('inventory_movement','goods_receipt','goods_receipt_line',
            'vendor_bill','vendor_bill_line','purchase_order','purchase_order_line'))
          AND (g.permission_id,g.resource_id)=('northstar.roles:permission.stock_cost_unseen','northstar.roles:scope.stock-cost'))))
$$;

-- The actions that ever brought goods in at a cost in a company, each found by
-- one step in this index, however many movements there are. Goods sent back or
-- taken in again are stored under the same effect and name the movement they undo.
CREATE INDEX inventory_movement_facts_cost_source ON platform.inventory_movement_facts
  (tenant_id,environment_id,company_id,operation_id COLLATE "C") WHERE effect='receive' AND disposition<>'quantityOnly' AND reversal_of_movement_id IS NULL;

-- Whether goods came into this company at a cost by an action the live release
-- no longer has (a rollback took the record type out). Nobody can be asked for
-- the read of a type that is gone, so nobody is told a cost that came by it.
CREATE FUNCTION north_star_internal.stock_cost_source_gone(c uuid,r uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH RECURSIVE brought(op) AS (
    SELECT min(m.operation_id COLLATE "C") FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
        AND m.effect='receive' AND m.disposition<>'quantityOnly' AND m.reversal_of_movement_id IS NULL
    UNION ALL SELECT (SELECT min(m.operation_id COLLATE "C") FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
        AND m.effect='receive' AND m.disposition<>'quantityOnly' AND m.reversal_of_movement_id IS NULL AND m.operation_id COLLATE "C">brought.op)
      FROM brought WHERE brought.op IS NOT NULL
  )
  SELECT EXISTS (SELECT FROM brought WHERE op IS NOT NULL AND op NOT IN (SELECT v->>'operationId'
    FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(),r)#>'{documentStock,operations}') v
    WHERE v#>>'{block,effect}'='receive' AND v#>>'{block,costing}'='actual'))
$$;

-- Who may READ a cost: as before, and with only an owner's own sources in the
-- release, only while every one that brought goods in can still be asked for.
-- The body stays under its own name, whatever text it has. A later migration
-- that restates `inventory_valued_route` must restate `..._reads` instead.
-- Who may PRESS (`inventory_press_route`) is not cut: a take is then worked out
-- to the cent and says that its cost is not shown.
ALTER FUNCTION north_star_internal.inventory_valued_route(text,uuid,uuid) RENAME TO inventory_valued_route_reads;
CREATE FUNCTION north_star_internal.inventory_valued_route(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE route jsonb:=north_star_internal.inventory_valued_route_reads(op,c,r); BEGIN
  IF route IS NULL OR jsonb_path_exists(route,'$.reads[*].resourceId ? (@ like_regex ":entity[.]goods_receipt$")') THEN RETURN route; END IF;
  IF north_star_internal.stock_cost_source_gone(c,r) THEN RETURN NULL; END IF;
  RETURN route; END $$;
REVOKE ALL ON FUNCTION north_star_internal.stock_cost_source_gone(uuid,uuid),north_star_internal.inventory_valued_route(text,uuid,uuid) FROM PUBLIC;
