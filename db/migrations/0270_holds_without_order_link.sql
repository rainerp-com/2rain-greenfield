-- HOLDS-HOME-1: goods are held for a record in a release without sales orders.
-- 0260 whole, but for the hold's link to an order line: a release without that
-- link has no other holds, so nothing is asked of it. Before, its missing name
-- went into the statement and the change of design ended in a raw error.
--
-- Read-only. No table, column, role, permission or grant.
CREATE OR REPLACE FUNCTION north_star_internal.arrival_holds_stranded(t uuid,e uuid,was uuid,next uuid,OUT holds bigint,OUT records bigint)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb; part record; kept record; found record; BEGIN
  holds:=0; records:=0;
  FOR part IN SELECT h->>'entity' AS entity,h->>'lines' AS lines FROM north_star_internal.line_stock_hosts(t,e,was) h WHERE h ? 'orderedOn' LOOP
    SELECT coalesce(bool_or(h ? 'orderedOn' AND h->>'lines'=part.lines),false) AS lets,coalesce(bool_or(h ? 'hold'),false) AS moves INTO kept
      FROM north_star_internal.line_stock_hosts(t,e,next) h WHERE h->>'entity'=part.entity;
    CONTINUE WHEN kept.lets;
    plan:=coalesce(plan,north_star_internal.inventory_stock_plan(t,e,was));
    FOR found IN SELECT r->>'physicalTableName' AS tab,o->>'physicalTableName' AS host,split_part(part.entity,':',1) AS ns,
        jsonb_object_agg(split_part(c->>'canonicalFieldId',':field.reservation_',2),c->>'physicalName') AS col,
        (SELECT l#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(plan->'relations') l
          WHERE l->>'relationId'=split_part(part.entity,':',1)||':relation.reservation_order_line') AS order_line
      FROM jsonb_array_elements(plan->'entities') r CROSS JOIN jsonb_array_elements(plan->'entities') o CROSS JOIN jsonb_array_elements(r->'columns') c
      WHERE r->>'entityId'=split_part(part.entity,':',1)||':entity.reservation' AND o->>'entityId'=part.entity
        AND c->>'canonicalFieldId' LIKE '%:field.reservation\_%' GROUP BY 1,2
    LOOP
      EXECUTE format('SELECT $4+count(*),$5+count(DISTINCT h.%1$I) FROM north_star_module.%2$I h JOIN north_star_module.%3$I o
          ON (o.tenant_id,o.environment_id,o.legal_entity_id,o.record_id::text)=(h.tenant_id,h.environment_id,h.legal_entity_id,h.%1$I)
          WHERE (h.tenant_id,h.environment_id)=($1,$2) %4$s AND h.archived_at IS NULL AND h.%5$I=ANY($3)
            AND ($6 IS NOT TRUE OR h.%6$I=''Held when it arrived'')',
        found.col->>'held_for_record',found.tab,found.host,coalesce('AND h.'||quote_ident(found.order_line)||' IS NULL',''),found.col->>'state',found.col->>'reason')
        INTO holds,records USING t,e,ARRAY[found.ns||':option.reservation_state_active',found.ns||':option.reservation_state_partially_consumed'],
          holds,records,kept.moves; END LOOP; END LOOP; END $$;
