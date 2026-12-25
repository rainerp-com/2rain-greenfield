-- RETURN-PART-2, review round 1: a return with lines of its own put back what
-- they state. Under a release whose same return has no such lines it would read
-- as the whole slip: the order would owe everything again, and the rest could
-- never come back. So no switch of the live release goes to one while a
-- confirmed return, or one that waits to be confirmed, has them.
--
-- BATCH-257: asked of the release being ENTERED, not only of the one that is
-- left. "Lines take stock" with part returns, rolled back whole, and later live
-- again without them leaves a release that has no such return at all.
--
-- Read-only, for the check a person sees and for the trigger inside the pointer
-- write. No table, column, role, permission or grant.

-- What a return reads of its own lines; null for one that puts back the whole
-- slip. Only these four: a later addition to the lines loses no return.
CREATE FUNCTION north_star_internal.part_return_lines(block jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN block#>>'{lines,originalLine}' IS NOT NULL THEN jsonb_build_object('entity',block#>'{lines,entity}',
    'relation',block#>'{lines,relation}','originalLine',block#>'{lines,originalLine}','quantity',block#>'{lines,quantity}') END $$;
CREATE FUNCTION north_star_internal.part_return_block(plan jsonb,operation text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT v->'block' FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE v->>'operationId'=operation LIMIT 1 $$;

-- For every return `next` posts and `was` does not post by the same lines: how
-- many confirmed returns of a part, and how many that wait with lines, `next`
-- would read otherwise. `entering`: `was` does not post that return at all. A
-- switch that changes no return reads two plans and counts nothing.
CREATE FUNCTION north_star_internal.part_returns_unread(t uuid,e uuid,was uuid,next uuid,OUT confirmed bigint,OUT waiting bigint,OUT entering boolean)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE live jsonb:=north_star_internal.inventory_stock_plan(t,e,was); coming jsonb:=north_star_internal.inventory_stock_plan(t,e,next);
  part record; shape record; n bigint; found bigint; BEGIN
  confirmed:=0; waiting:=0; entering:=false;
  FOR part IN SELECT v->>'operationId' AS operation,v->'block' AS block,h->>'physicalTableName' AS headers,
      (SELECT c->>'physicalName' FROM jsonb_array_elements(h->'columns') c WHERE c->>'canonicalFieldId'=v#>>'{block,state,field}') AS state,
      north_star_internal.part_return_block(live,v->>'operationId') AS before
    FROM jsonb_array_elements(coming#>'{documentStock,operations}') v
      JOIN jsonb_array_elements(coming->'entities') h ON h->>'entityId'=v#>>'{block,header,entity}'
    WHERE v#>>'{block,effect}'='return'
  LOOP
    CONTINUE WHEN part.before IS NOT NULL
      AND north_star_internal.part_return_lines(part.before) IS NOT DISTINCT FROM north_star_internal.part_return_lines(part.block);
    -- Each confirmed return is read by the lines of the release it was posted under.
    SELECT coalesce(sum(g.n),0) INTO found FROM (SELECT a.release_id,count(*) AS n FROM platform.inventory_document_grants a
        WHERE (a.tenant_id,a.environment_id,a.operation_id)=(t,e,part.operation)
          AND a.consumed_at IS NOT NULL AND a.reviewed->'partReturn'='true'::jsonb GROUP BY a.release_id) g
      WHERE north_star_internal.part_return_lines(north_star_internal.part_return_block(
          north_star_internal.inventory_stock_plan(t,e,g.release_id),part.operation))
        IS DISTINCT FROM north_star_internal.part_return_lines(part.block);
    confirmed:=confirmed+found;
    EXECUTE format('SELECT count(*) FROM north_star_module.%I h WHERE (h.tenant_id,h.environment_id,h.%I)=($1,$2,$3) AND h.archived_at IS NULL',
      part.headers,part.state) INTO n USING t,e,part.block#>>'{state,from}';
    IF n>0 THEN
      -- Where the lines of a waiting return stand, by every release that was live.
      found:=0;
      FOR shape IN SELECT DISTINCT l->>'physicalTableName' AS lines,r#>>'{relationColumn,physicalName}' AS parent
        FROM (SELECT was AS id UNION SELECT h.to_release_id FROM platform.release_activation_history h WHERE (h.tenant_id,h.environment_id)=(t,e)) x
          CROSS JOIN LATERAL (SELECT north_star_internal.inventory_stock_plan(t,e,x.id) AS plan) p
          CROSS JOIN LATERAL (SELECT north_star_internal.part_return_lines(north_star_internal.part_return_block(p.plan,part.operation)) AS lines) b
          JOIN LATERAL jsonb_array_elements(p.plan->'entities') l ON l->>'entityId'=b.lines->>'entity'
          JOIN LATERAL jsonb_array_elements(p.plan->'relations') r ON r->>'relationId'=b.lines->>'relation'
        WHERE b.lines IS DISTINCT FROM north_star_internal.part_return_lines(part.block)
          AND to_regclass(format('north_star_module.%I',l->>'physicalTableName')) IS NOT NULL
      LOOP
        EXECUTE format('SELECT count(*) FROM north_star_module.%I h WHERE (h.tenant_id,h.environment_id,h.%I)=($1,$2,$3) AND h.archived_at IS NULL
            AND EXISTS (SELECT FROM north_star_module.%I l WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=
              (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id) AND l.archived_at IS NULL)',
          part.headers,part.state,shape.lines,shape.parent) INTO n USING t,e,part.block#>>'{state,from}';
        found:=found+n; END LOOP;
      waiting:=waiting+found; END IF;
    entering:=entering OR part.before IS NULL; END LOOP; END $$;

-- Inside the pointer write, for every activation and rollback. A posting or a
-- draft holds the pointer FOR SHARE, so one that was first is counted here.
CREATE FUNCTION north_star_internal.part_returns_kept() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE found record; BEGIN
  SELECT * INTO found FROM north_star_internal.part_returns_unread(NEW.tenant_id,NEW.environment_id,OLD.release_id,NEW.release_id);
  IF found.confirmed+found.waiting>0 THEN
    RAISE EXCEPTION 'stock.partReturnsUsed' USING DETAIL=found.confirmed::text||' '||found.waiting::text||CASE WHEN found.entering THEN ' entering' ELSE '' END; END IF;
  RETURN NULL; END $$;
CREATE TRIGGER part_returns_kept AFTER UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW WHEN (OLD.release_id IS NOT NULL AND NEW.release_id IS DISTINCT FROM OLD.release_id)
  EXECUTE FUNCTION north_star_internal.part_returns_kept();
REVOKE ALL ON FUNCTION north_star_internal.part_return_lines(jsonb),north_star_internal.part_return_block(jsonb,text),
  north_star_internal.part_returns_unread(uuid,uuid,uuid,uuid),north_star_internal.part_returns_kept() FROM PUBLIC;
