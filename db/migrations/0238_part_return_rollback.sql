-- RETURN-PART-2, review round 1: a return with lines of its own put back what
-- they state. Under a release whose same return has no such lines it would read
-- as the whole slip: the order would owe everything again, and the rest could
-- never come back. So no switch of the live release goes to one while a
-- confirmed return, or one that waits to be confirmed, has them.
--
-- Read-only, for the check a person sees and for the trigger inside the pointer
-- write. No table, column, role, permission or grant.

-- For every return `was` posts line by line and `next` still posts but not by
-- these lines: how many such returns are confirmed and how many wait.
CREATE FUNCTION north_star_internal.part_returns_unread(t uuid,e uuid,was uuid,next uuid,OUT confirmed bigint,OUT waiting bigint)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE live jsonb:=north_star_internal.inventory_stock_plan(t,e,was); part record; n bigint; BEGIN
  confirmed:=0; waiting:=0;
  FOR part IN SELECT v->>'operationId' AS operation,v->'block' AS block,h->>'physicalTableName' AS headers,l->>'physicalTableName' AS lines,
      r#>>'{relationColumn,physicalName}' AS parent,
      (SELECT c->>'physicalName' FROM jsonb_array_elements(h->'columns') c WHERE c->>'canonicalFieldId'=v#>>'{block,state,field}') AS state
    FROM jsonb_array_elements(live#>'{documentStock,operations}') v
      JOIN jsonb_array_elements(live->'entities') h ON h->>'entityId'=v#>>'{block,header,entity}'
      JOIN jsonb_array_elements(live->'entities') l ON l->>'entityId'=v#>>'{block,lines,entity}'
      JOIN jsonb_array_elements(live->'relations') r ON r->>'relationId'=v#>>'{block,lines,relation}'
    WHERE v#>>'{block,effect}'='return' AND EXISTS (
      SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,next)#>'{documentStock,operations}') x
      WHERE x->>'operationId'=v->>'operationId' AND x#>'{block,lines}' IS DISTINCT FROM v#>'{block,lines}')
  LOOP
    SELECT confirmed+count(*) INTO confirmed FROM platform.inventory_document_grants a
      WHERE (a.tenant_id,a.environment_id,a.operation_id)=(t,e,part.operation)
        AND a.consumed_at IS NOT NULL AND a.reviewed->'partReturn'='true'::jsonb;
    EXECUTE format('SELECT count(*) FROM north_star_module.%I h WHERE (h.tenant_id,h.environment_id,h.%I)=($1,$2,$3) AND h.archived_at IS NULL
        AND EXISTS (SELECT FROM north_star_module.%I l WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=
          (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id) AND l.archived_at IS NULL)',
      part.headers,part.state,part.lines,part.parent) INTO n USING t,e,part.block#>>'{state,from}';
    waiting:=waiting+n; END LOOP; END $$;

-- Inside the pointer write, for every activation and rollback. A posting or a
-- draft holds the pointer FOR SHARE, so one that was first is counted here.
CREATE FUNCTION north_star_internal.part_returns_kept() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE found record; BEGIN
  SELECT * INTO found FROM north_star_internal.part_returns_unread(NEW.tenant_id,NEW.environment_id,OLD.release_id,NEW.release_id);
  IF found.confirmed+found.waiting>0 THEN
    RAISE EXCEPTION 'stock.partReturnsUsed' USING DETAIL=found.confirmed::text||' '||found.waiting::text; END IF;
  RETURN NULL; END $$;
CREATE TRIGGER part_returns_kept AFTER UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW WHEN (OLD.release_id IS NOT NULL AND NEW.release_id IS DISTINCT FROM OLD.release_id)
  EXECUTE FUNCTION north_star_internal.part_returns_kept();
REVOKE ALL ON FUNCTION north_star_internal.part_returns_unread(uuid,uuid,uuid,uuid),
  north_star_internal.part_returns_kept() FROM PUBLIC;
