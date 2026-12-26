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

-- The record types that ever brought goods in at a cost in a company, each found
-- by one step in this index, however many movements there are. Goods sent back or
-- taken in again are stored under the same effect and name the movement they undo.
CREATE INDEX inventory_movement_facts_cost_source ON platform.inventory_movement_facts
  (tenant_id,environment_id,company_id,source_entity_id COLLATE "C") WHERE effect='receive' AND disposition<>'quantityOnly' AND reversal_of_movement_id IS NULL;

-- Whether goods came into this company at a cost by a record type that is not
-- among `known` (a rollback took it out of the live release). Nobody can be asked
-- for the read of a type that is gone, so nobody is told a cost it is a part of.
CREATE FUNCTION north_star_internal.stock_cost_source_gone(c uuid,known text[]) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH RECURSIVE brought(source) AS (
    SELECT min(m.source_entity_id COLLATE "C") FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
        AND m.effect='receive' AND m.disposition<>'quantityOnly' AND m.reversal_of_movement_id IS NULL
    UNION ALL SELECT (SELECT min(m.source_entity_id COLLATE "C") FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
        AND m.effect='receive' AND m.disposition<>'quantityOnly' AND m.reversal_of_movement_id IS NULL
        AND m.source_entity_id COLLATE "C">brought.source)
      FROM brought WHERE brought.source IS NOT NULL
  )
  SELECT EXISTS (SELECT FROM brought WHERE source IS NOT NULL AND source<>ALL(known))
$$;

-- Who may READ a cost that an action stored: as before, and with only an owner's
-- own sources in the release, only while every one that brought goods in can still
-- be asked for. The body stays whole under its own name, whatever its last text.
-- A later migration that restates `inventory_valued_route` must restate
-- `inventory_valued_route_reads` instead. Who may PRESS (`inventory_press_route`)
-- is not cut: a take is then worked out to the cent and says that its cost is not
-- shown.
ALTER FUNCTION north_star_internal.inventory_valued_route(text,uuid,uuid) RENAME TO inventory_valued_route_reads;
CREATE FUNCTION north_star_internal.inventory_valued_route(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE route jsonb:=north_star_internal.inventory_valued_route_reads(op,c,r); known text[]; BEGIN
  IF route IS NULL THEN RETURN NULL; END IF;
  known:=ARRAY(SELECT v->>'resourceId' FROM jsonb_array_elements(route->'reads') v WHERE v->>'resourceId' IS NOT NULL);
  IF split_part(known[1],':entity.',1)||':entity.goods_receipt'<>ALL(known)
    AND north_star_internal.stock_cost_source_gone(c,known) THEN RETURN NULL; END IF;
  RETURN route; END $$;

-- 0261 whole, with its last line: who may read what items cost. The released query
-- names an owner's own sources by their record type and the built-in ones by a
-- plain name, so both kinds are asked for here without another list.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_right(c uuid,released uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH catalog AS MATERIALIZED (SELECT q,i FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')->'queries') WITH ORDINALITY x(q,i)),
  cost AS (SELECT q FROM catalog WHERE q->>'queryType'='get' AND q->>'lifecycle'='active' AND q->>'sourceEntityId' LIKE '%:entity.item'
    AND q#>'{readModel,resultFields}' ? 'average_cost' ORDER BY i LIMIT 1),
  reads AS (SELECT q->>'queryId' AS id FROM cost UNION SELECT r.v->>'targetId' FROM cost,jsonb_each(q#>'{readModel,queries}') r(k,v)),
  needs AS MATERIALIZED (SELECT r.id,k.q->>'permissionId' AS permission,k.q->>'sourceEntityId' AS resource
    FROM reads r LEFT JOIN catalog k ON k.q->>'queryId'=r.id),
  companies AS (SELECT c AS id UNION SELECT m.legal_entity_id FROM platform.current_policy_memberships m
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
      nullif(current_setting('north_star.principal_id',true),'')::uuid) AND m.revoked_at IS NULL AND m.legal_entity_id IS NOT NULL)
  SELECT EXISTS (SELECT FROM needs) AND EXISTS (SELECT FROM companies o WHERE NOT EXISTS (
    SELECT FROM needs n WHERE n.permission IS NULL OR NOT north_star_internal.ledger_may(o.id,n.permission,n.resource)))
    AND CASE WHEN EXISTS (SELECT FROM cost WHERE q#>'{readModel,queries}' ? 'goods_receipt') THEN true
      ELSE NOT north_star_internal.stock_cost_source_gone(c,ARRAY(SELECT resource FROM needs)) END
$$;

-- 0299 whole, with its last two lines: a count's and an opening stock's amounts. A
-- release in which nothing brings goods in at a cost names a read nobody can hold.
CREATE OR REPLACE FUNCTION north_star_internal.stock_difference_costs_read(c uuid,released uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH queries AS MATERIALIZED (SELECT q FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')->'queries') q),
    page AS (SELECT q FROM queries WHERE q->>'queryType'='get' AND q#>>'{readModel,binding}' LIKE '%:read\_model.item\_cost')
  SELECT coalesce((SELECT costs->'withheld'='[]'::jsonb FROM (SELECT north_star_internal.inventory_value_costs(c,released) AS costs) x),false)
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(),released)#>'{documentStock,operations}') v WHERE v#>>'{block,costing}'<>'quantityOnly')
      AND EXISTS (SELECT FROM page) AND NOT EXISTS (SELECT FROM page CROSS JOIN queries need
        WHERE (need.q->>'queryId'=page.q->>'queryId' OR need.q->>'queryId' IN (SELECT x.value->>'targetId' FROM jsonb_each(page.q#>'{readModel,queries}') x))
          AND NOT north_star_internal.stock_route_permitted(released,jsonb_build_object('readBackQueryId',need.q->>'queryId','permissionId',need.q->>'permissionId',
            'stockBinding',jsonb_build_object('familyId',need.q->>'sourceEntityId')),c))
      AND NOT EXISTS (SELECT FROM page CROSS JOIN LATERAL jsonb_each(page.q#>'{readModel,queries}') x
        WHERE NOT EXISTS (SELECT FROM queries need WHERE need.q->>'queryId'=x.value->>'targetId'))
$$;
-- 0250 whole (its body has this name since 0288), with one word: booking goods sent
-- back to a supplier, or taken in again, asks who may PRESS, as a take and its put
-- back do since 0301. It shows no cost; the tick for a take opens neither of them.
CREATE OR REPLACE FUNCTION north_star_internal.stock_book_document_v8(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT a.reviewed ?| ARRAY['sendBack','takeBack'] THEN PERFORM north_star_internal.stock_book_document_v7(a); RETURN; END IF;
  IF EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(a.tenant_id,a.environment_id,a.company_id)) THEN
    IF NOT a.reviewed @> '{"stockJournal":true}' OR north_star_internal.inventory_press_route(a.operation_id,a.company_id,a.release_id) IS NULL
      OR NOT EXISTS (SELECT FROM platform.stock_document_routes WHERE
        (tenant_id,environment_id,company_id,release_id,operation_id)=(a.tenant_id,a.environment_id,a.company_id,a.release_id,a.operation_id))
      THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
  ELSIF a.reviewed ? 'stockJournal' THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  -- The order lines this document opened again are those the goods arrived for.
  IF EXISTS (WITH live AS (SELECT x.* FROM platform.progress_allocations x WHERE (x.tenant_id,x.environment_id,x.company_id)=(a.tenant_id,a.environment_id,a.company_id)
        AND x.compensates IS NULL AND NOT EXISTS (SELECT FROM platform.progress_allocations u WHERE u.compensates=x.allocation_id)),
      own AS (SELECT source_line_id AS line,sum(abs(quantity)) AS q FROM live WHERE target_header_id=a.source_record_id GROUP BY 1),
      due AS (SELECT o.source_line_id AS line,sum(abs(m.quantity_delta)) AS q FROM platform.inventory_movement_facts m
        JOIN live o ON o.target_line_id=m.source_line_id AND NOT o.reduces
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(a.tenant_id,a.environment_id,a.company_id,a.transaction_id) GROUP BY 1)
    SELECT FROM own FULL JOIN due USING(line) WHERE own.q IS DISTINCT FROM due.q AND EXISTS (SELECT FROM own)) THEN
    RAISE EXCEPTION 'stockAccounting.returnOrderLine'; END IF;
  PERFORM north_star_internal.stock_books_send_back(a.release_id,a.company_id,a.transaction_id,a.grant_id,
    (a.reviewed->>'effectiveAt')::timestamptz,a.source_revision+1,
    ARRAY(SELECT (l->>'originalMovementId')::uuid FROM jsonb_array_elements(a.reviewed->'lines') l WHERE l->'billed'='true'::jsonb)); END $$;

REVOKE ALL ON FUNCTION north_star_internal.stock_cost_source_gone(uuid,text[]),north_star_internal.inventory_valued_route(text,uuid,uuid) FROM PUBLIC;
