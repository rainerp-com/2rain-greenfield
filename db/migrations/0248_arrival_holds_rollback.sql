-- PART-FOR-JOB-1, review round 1: what arrived for a record's line is held for it.
-- Only a design in which the lines can be ordered for ("orderedOn") lets such a
-- hold go again: by the move that ends the record, a lowered line, a take or
-- "Let go". Under a design without it the goods would stay held with no way out.
-- So no switch of the live release goes to one while such a hold is live.
--
-- Read-only, for the check a person sees and for the trigger inside the pointer
-- write. No table, column, role, permission or grant.

-- The "Lines take stock" hosts of one release, by its operation catalog.
CREATE FUNCTION north_star_internal.line_stock_hosts(t uuid,e uuid,r uuid) RETURNS SETOF jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT op#>'{lineStock,host}' FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
    WHERE op ? 'lineStock' AND op->>'lifecycle'='active' $$;

-- How many holds of what arrived release `next` could not let go, for how many
-- records. Under a design whose own moves hold, only the holds a receipt made
-- count (line-stock-hold.ts writes why it holds); without one, every hold does.
CREATE FUNCTION north_star_internal.arrival_holds_stranded(t uuid,e uuid,was uuid,next uuid,OUT holds bigint,OUT records bigint)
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
          WHERE (h.tenant_id,h.environment_id)=($1,$2) AND h.%4$I IS NULL AND h.archived_at IS NULL AND h.%5$I=ANY($3)
            AND ($6 IS NOT TRUE OR h.%6$I=''Held when it arrived'')',
        found.col->>'held_for_record',found.tab,found.host,found.order_line,found.col->>'state',found.col->>'reason')
        INTO holds,records USING t,e,ARRAY[found.ns||':option.reservation_state_active',found.ns||':option.reservation_state_partially_consumed'],
          holds,records,kept.moves;
    END LOOP; END LOOP; END $$;

-- Inside the pointer write, for every activation and rollback. A receipt holds
-- the pointer FOR SHARE, so one that was first is counted here.
CREATE FUNCTION north_star_internal.arrival_holds_kept() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE found record; BEGIN
  SELECT * INTO found FROM north_star_internal.arrival_holds_stranded(NEW.tenant_id,NEW.environment_id,OLD.release_id,NEW.release_id);
  IF found.holds>0 THEN RAISE EXCEPTION 'stock.arrivalsHeld' USING DETAIL=found.holds::text||' '||found.records::text; END IF;
  RETURN NULL; END $$;
CREATE TRIGGER arrival_holds_kept AFTER UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW WHEN (OLD.release_id IS NOT NULL AND NEW.release_id IS DISTINCT FROM OLD.release_id)
  EXECUTE FUNCTION north_star_internal.arrival_holds_kept();
REVOKE ALL ON FUNCTION north_star_internal.line_stock_hosts(uuid,uuid,uuid),north_star_internal.arrival_holds_stranded(uuid,uuid,uuid,uuid),
  north_star_internal.arrival_holds_kept() FROM PUBLIC;
