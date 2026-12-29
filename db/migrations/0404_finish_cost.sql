-- FINISH-COST-1: costs before there is a record type that brings goods in at one,
-- and after such a type was rolled back. Restates 0342's rule about who sees a
-- cost, in one place, so that average costs, freight, the plan, finished goods, a
-- count and an opening stock follow it together. No role, permission, table grant
-- or EXECUTE grant.
--
-- A rollback takes a type out of the design, never the rights people hold: the
-- grant of its read stays on their role. So who could read it the day before is
-- known, and is asked for in its place. Nobody else is told a cost it is a part of.

-- The reads the release's own item cost query is worked out from, by the names it
-- gives them, the query itself without one. Found as in 0342; a read that is not in
-- the release (`noCostSource`) has no permission, and nobody holds it.
CREATE FUNCTION north_star_internal.stock_cost_query_reads(released uuid) RETURNS TABLE(name text,permission text,resource text)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH catalog AS MATERIALIZED (SELECT q,i FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')->'queries') WITH ORDINALITY x(q,i)),
  cost AS (SELECT q FROM catalog WHERE q->>'queryType'='get' AND q->>'lifecycle'='active' AND q->>'sourceEntityId' LIKE '%:entity.item'
    AND q#>'{readModel,resultFields}' ? 'average_cost' ORDER BY i LIMIT 1),
  reads AS (SELECT '' AS name,q->>'queryId' AS id FROM cost UNION ALL SELECT r.k,r.v->>'targetId' FROM cost,jsonb_each(q#>'{readModel,queries}') r(k,v))
  SELECT r.name,k.q->>'permissionId',k.q->>'sourceEntityId' FROM reads r LEFT JOIN catalog k ON k.q->>'queryId'=r.id
$$;

-- What one posted stock action asked to be read, by the release it was posted under.
CREATE FUNCTION north_star_internal.stock_action_reads(c uuid,tx uuid,operation text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT v->'reads' FROM platform.inventory_document_grants a
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_operations(a.tenant_id,a.environment_id,a.release_id)) v
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.transaction_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),c,tx) AND a.operation_id=operation AND v->>'operationId'=operation LIMIT 1
$$;

-- Of the record types that brought goods into this company at a cost and are not
-- among `known` (a rollback took them out of the live release), the reads that were
-- asked for: header and lines, as the release named them under which the goods came
-- in. One that cannot be found has no permission, and then nobody is told.
CREATE FUNCTION north_star_internal.stock_cost_gone_needs(c uuid,known text[]) RETURNS TABLE(permission text,resource text)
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
  ),
  gone AS MATERIALIZED (SELECT source FROM brought WHERE source IS NOT NULL AND NOT coalesce(source=ANY(known),false))
  SELECT DISTINCT need.v->>'permissionId',types.entity FROM gone CROSS JOIN LATERAL (SELECT * FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
        AND m.effect='receive' AND m.disposition<>'quantityOnly' AND m.reversal_of_movement_id IS NULL
        AND m.source_entity_id COLLATE "C"=gone.source LIMIT 1) m
    CROSS JOIN LATERAL (VALUES (m.source_entity_id),(m.source_line_entity_id)) types(entity)
    LEFT JOIN LATERAL (SELECT v FROM jsonb_array_elements(north_star_internal.stock_action_reads(m.company_id,m.transaction_id,m.operation_id)) v
      WHERE v->>'resourceId'=types.entity) need ON true
$$;

-- The actions that stored a cost in this company and are not among `live`, and
-- whether this person holds what each asked to be read. What says elsewhere what
-- goods cost (`costSource`) is asked by who calls this, for the types of today and
-- for those that are gone.
CREATE FUNCTION north_star_internal.stock_gone_operations(c uuid,live text[]) RETURNS TABLE(operation text,held boolean)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT m.operation_id,reads IS NOT NULL AND NOT EXISTS (SELECT FROM jsonb_array_elements(reads) need WHERE need->'costSource' IS DISTINCT FROM 'true'::jsonb
      AND (need->>'permissionId' IS NULL OR need->>'resourceId' IS NULL OR NOT north_star_internal.ledger_may(c,need->>'permissionId',need->>'resourceId')))
    FROM (SELECT f.operation_id,max(f.transaction_id::text)::uuid AS tx FROM platform.inventory_movement_facts f
      WHERE (f.tenant_id,f.environment_id,f.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
        AND f.effect IN ('receive','issue','return') AND f.disposition<>'quantityOnly' AND f.operation_id<>ALL(live) GROUP BY 1) m
    CROSS JOIN LATERAL (SELECT north_star_internal.stock_action_reads(c,m.tx,m.operation_id) AS reads OFFSET 0) asked
$$;

-- The reads of the types that brought goods in at a cost in a release that was live,
-- verified, and left by a rollback, whether or not anything ever came in by them.
-- Asked only while the live release names no such type: there the design says
-- nothing any more about who could see a cost the day before.
CREATE FUNCTION north_star_internal.stock_cost_rolled_back() RETURNS TABLE(permission text,resource text)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH swaps AS MATERIALIZED (SELECT s.* FROM platform.release_activation_swap_receipts s
      WHERE (s.tenant_id,s.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())),
  undone AS MATERIALIZED (SELECT DISTINCT s.previous_release_id AS id FROM swaps s
    WHERE EXISTS (SELECT FROM swaps b WHERE b.pointer_id=s.pointer_id AND b.fence<s.fence
        AND s.activated_release_id IN (b.activated_release_id,b.previous_release_id))
      AND EXISTS (SELECT FROM swaps b JOIN platform.release_activation_verification_receipts v
          USING (tenant_id,environment_id,activation_attempt_id,pointer_id,activated_release_id,fence)
        WHERE b.pointer_id=s.pointer_id AND b.activated_release_id=s.previous_release_id AND v.status='SWAPPED_VERIFIED'))
  SELECT DISTINCT r.permission,r.resource FROM undone CROSS JOIN LATERAL north_star_internal.stock_cost_query_reads(undone.id) r WHERE r.name LIKE '%:entity.%'
$$;

-- The owner, as BUILT-IN-OUT-1 means it for a cost typed on an item (`isOwner`):
-- who sits in the owner's seat of this company, or holds every right to read that the
-- release has, as whoever installed it does. An AI employee has no seat: it needs
-- every read on both sides.
CREATE FUNCTION north_star_internal.stock_cost_owner(c uuid,released uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
          nullif(current_setting('north_star.principal_id',true),'')::uuid)
        AND r.role_key='staff-owner' AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=c)
        AND NOT platform.is_ai_employee(m.tenant_id,m.environment_id,m.principal_id))
    OR NOT EXISTS (SELECT FROM (SELECT DISTINCT q->>'permissionId' AS permission,q->>'sourceEntityId' AS resource
        FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'queries') q
        WHERE q->>'lifecycle'='active' AND q->>'permissionId' IS NOT NULL) every_read
      WHERE NOT north_star_internal.ledger_may(c,every_read.permission,every_read.resource))
$$;

-- 0342 whole, but for a type that is gone: who could read it is told as before,
-- nobody else. As there, a later migration restates `inventory_valued_route_reads`.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_valued_route(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE route jsonb:=north_star_internal.inventory_valued_route_reads(op,c,r); known text[]; BEGIN
  IF route IS NULL THEN RETURN NULL; END IF;
  known:=ARRAY(SELECT v->>'resourceId' FROM jsonb_array_elements(route->'reads') v WHERE v->>'resourceId' IS NOT NULL);
  IF split_part(known[1],':entity.',1)||':entity.goods_receipt'<>ALL(known)
    AND EXISTS (SELECT FROM north_star_internal.stock_cost_gone_needs(c,known) need
      WHERE need.permission IS NULL OR NOT north_star_internal.ledger_may(c,need.permission,need.resource)) THEN RETURN NULL; END IF;
  RETURN route; END $$;

-- 0342 whole, with the same: the read of a type that is gone stands among the others.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_right(c uuid,released uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH live AS MATERIALIZED (SELECT * FROM north_star_internal.stock_cost_query_reads(released)),
  needs AS MATERIALIZED (SELECT permission,resource FROM live UNION SELECT gone.permission,gone.resource
    FROM north_star_internal.stock_cost_gone_needs(c,ARRAY(SELECT resource FROM live WHERE resource IS NOT NULL)) gone
    WHERE NOT EXISTS (SELECT FROM live WHERE name='goods_receipt')),
  companies AS (SELECT c AS id UNION SELECT m.legal_entity_id FROM platform.current_policy_memberships m
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
      nullif(current_setting('north_star.principal_id',true),'')::uuid) AND m.revoked_at IS NULL AND m.legal_entity_id IS NOT NULL)
  SELECT EXISTS (SELECT FROM needs) AND EXISTS (SELECT FROM companies o WHERE NOT EXISTS (
    SELECT FROM needs n WHERE n.permission IS NULL OR NOT north_star_internal.ledger_may(o.id,n.permission,n.resource)))
$$;

-- 0299 whole, for the value page: what a type that is gone brought in is told to who
-- could read it, and an average it is a part of to nobody else.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_value_costs_movements(c uuid, r uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  enrolled boolean; every_action boolean; readable text[]; gone text[]; unread boolean; damaged boolean; facts jsonb; withheld jsonb; BEGIN
  SELECT coalesce(array_agg(v->>'operationId'),'{}') INTO readable
    FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
    WHERE north_star_internal.inventory_valued_route(v->>'operationId',c,r) IS NOT NULL;
  -- Nothing readable: say nothing, not even which movements have a cost.
  IF cardinality(readable)=0 THEN RETURN NULL; END IF;
  -- FINISH-COST-1: and the actions of a design that is gone, each by the reads it
  -- had. One that is not readable keeps every average it is a part of.
  SELECT coalesce(array_agg(g.operation) FILTER (WHERE g.held),'{}'),coalesce(bool_or(NOT g.held),false) INTO gone,unread
    FROM north_star_internal.stock_gone_operations(c,ARRAY(SELECT v->>'operationId'
      FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v)) g;
  every_action:=NOT unread AND NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
    WHERE v#>>'{block,costing}'<>'quantityOnly' AND v->>'operationId'<>ALL(readable)
      AND EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.operation_id)=(t,e,c,v->>'operationId')));
  readable:=readable||gone;
  enrolled:=EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c));
  WITH judged AS (
    SELECT m.movement_id,m.disposition<>'quantityOnly' AS costed,
      CASE WHEN m.effect IN ('mergeOut','mergeIn','count','correction','adjustment') THEN every_action
        ELSE m.effect NOT IN ('receive','issue','return') OR m.operation_id=ANY(readable) END AS allowed,
      CASE WHEN m.disposition='quantityOnly' THEN 'null'::jsonb ELSE north_star_internal.inventory_frozen_cost(m) END AS cost,
      CASE WHEN m.effect='receive' THEN
        a.grant_id IS NULL OR a.reviewed->>'effect' IS DISTINCT FROM 'receive' OR a.operation_id<>m.operation_id
        OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
        OR a.source_revision<>m.source_revision OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      WHEN m.effect IN ('mergeOut','mergeIn') THEN
      a.grant_id IS NULL OR NOT a.reviewed ? 'merge' OR a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id
      OR a.source_record_id<>m.source_record_id OR a.source_revision<>m.source_revision
      OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      WHEN m.effect IN ('issue','return') THEN
        a.grant_id IS NULL OR a.operation_id<>m.operation_id OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      WHEN m.effect IN ('transferOut','transferIn') AND a.reviewed ? 'custody' THEN
        a.operation_id<>m.operation_id OR a.source_entity_id<>m.source_entity_id OR a.source_record_id<>m.source_record_id
        OR a.source_revision<>m.source_revision OR m.disposition<>'quantityOnly'
        OR north_star_internal.inventory_cost_matches(a,m) IS DISTINCT FROM true
      ELSE legacy.grant_id IS NULL OR legacy.operation_id<>m.operation_id OR
        (m.disposition<>'quantityOnly' AND NOT (enrolled AND m.disposition='complete'
         AND m.effect IN ('receipt','shipment','count','correction','adjustment') AND EXISTS (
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
    (SELECT jsonb_object_agg(currency_code,minor_unit) FROM platform.ledger_currencies)); END $function$;

-- 0342 whole, with its last part: a count's and an opening stock's amounts. While the
-- release names nothing that brings goods in at a cost, the owner may type and read
-- them, and nobody else. After a rollback that is the owner who could the day before:
-- every type that said what goods cost, and every action that stored a cost, is asked
-- for by the read it had. As soon as such a type is live its readers are told, and
-- being the owner opens nothing.
CREATE OR REPLACE FUNCTION north_star_internal.stock_difference_costs_read(c uuid,released uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH live AS MATERIALIZED (SELECT * FROM north_star_internal.stock_cost_query_reads(released)),
    queries AS MATERIALIZED (SELECT q FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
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
    -- Nothing in the release brings goods in at a cost.
    OR EXISTS (SELECT FROM live WHERE name='noCostSource')
      AND NOT EXISTS (SELECT FROM live WHERE name<>'noCostSource' AND (permission IS NULL OR NOT north_star_internal.ledger_may(c,permission,resource)))
      AND north_star_internal.stock_cost_owner(c,released)
      AND NOT EXISTS (SELECT FROM (SELECT * FROM north_star_internal.stock_cost_gone_needs(c,'{}')
          UNION SELECT * FROM north_star_internal.stock_cost_rolled_back()) before
        WHERE before.permission IS NULL OR NOT north_star_internal.ledger_may(c,before.permission,before.resource))
      AND NOT EXISTS (SELECT FROM north_star_internal.stock_gone_operations(c,'{}') g WHERE NOT g.held)
$$;

DROP FUNCTION north_star_internal.stock_cost_source_gone(uuid,text[]);
REVOKE ALL ON FUNCTION north_star_internal.stock_cost_query_reads(uuid),north_star_internal.stock_cost_gone_needs(uuid,text[]),
  north_star_internal.stock_action_reads(uuid,uuid,text),north_star_internal.stock_gone_operations(uuid,text[]),
  north_star_internal.stock_cost_rolled_back(),north_star_internal.stock_cost_owner(uuid,uuid) FROM PUBLIC;
