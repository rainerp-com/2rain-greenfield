-- UPGRADE-REPAIR-1 (slice 2): somebody is on the clock, a thing is handed over or
-- booked, somebody asked for a yes. Each is ended by an act of the design. A design
-- without that act would leave it open for ever: nobody could clock out, take the
-- thing back, or answer. So no switch of the live release goes to such a design
-- while something of it is under way. The rule is one question and no list of
-- names: could it be ended in the design it leaves, and can it still be ended in
-- the design it goes to? What stays as it is and can still be ended stops nothing.
--
-- Read-only, for the check a person sees and for the trigger inside the pointer
-- write, in the manner of 0224, 0252 and 0260. No table, column, role, permission
-- or grant.

-- What is under way now, by its sort and by the part of the design it belongs to.
-- A request for a yes belongs to the live release and its fence; an older one can
-- be answered by nobody any more (0119), whatever goes live.
CREATE FUNCTION north_star_internal.under_way(t uuid,e uuid,live uuid,at_fence bigint)
RETURNS TABLE (sort text,part text,many bigint) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT 'clock',h.block_id,count(*) FROM platform.time_entry_heads h
    WHERE (h.tenant_id,h.environment_id,h.state)=(t,e,'open') GROUP BY h.block_id
  UNION ALL SELECT CASE WHEN f.state='inUse' THEN 'out' ELSE 'held' END,f.slot_id,count(*) FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(t,e)
      AND (f.state='inUse' OR (f.state IN ('hold','confirmed') AND upper(f.agreed_interval)>clock_timestamp())) GROUP BY 1,2
  UNION ALL SELECT 'approval',coalesce(a.transition_id,a.operation_id),count(*) FROM platform.record_move_approvals a
    WHERE (a.tenant_id,a.environment_id,a.release_id,a.pointer_fence,a.status)=(t,e,live,at_fence,'PENDING') AND a.withdrawn_at IS NULL GROUP BY 2
$$;

-- What release r can end: the clocks that can be stopped, the bookings that can be
-- taken back or called off, the moves and changes that are asked for a yes.
CREATE FUNCTION north_star_internal.release_ends(t uuid,e uuid,r uuid)
RETURNS TABLE (sort text,part text) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT v.sort,v.part FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
    CROSS JOIN LATERAL (VALUES
      (CASE WHEN op#>>'{timeClock,operation}'='clockOut' THEN 'clock' END,op#>>'{timeClock,blockId}'),
      (CASE op#>>'{booking,operation}' WHEN 'return' THEN 'out' WHEN 'cancel' THEN 'held' END,op#>>'{booking,slotId}')) v(sort,part)
    WHERE op->>'lifecycle'='active' AND v.sort IS NOT NULL
  UNION ALL SELECT 'approval',step->>'transitionId' FROM (SELECT platform.document_app(t,e,r) AS app OFFSET 0) d
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(app->'stateMachines','[]')) machine
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(machine->'transitions','[]')) step
    WHERE jsonb_typeof(step->'approval')='object'
  UNION ALL SELECT 'approval',op->>'operationId' FROM (SELECT platform.document_app(t,e,r) AS app OFFSET 0) d
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(app->'operations','[]')) op
    WHERE jsonb_typeof(op->'changeApproval')='object'
$$;

-- What release `next` could not end any more, though the live one can.
CREATE FUNCTION north_star_internal.under_way_stranded(t uuid,e uuid,live uuid,at_fence bigint,next uuid)
RETURNS TABLE (sort text,part text,many bigint) LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  -- Nearly always nothing is under way, or the design is not read for it.
  IF NOT EXISTS (SELECT FROM north_star_internal.under_way(t,e,live,at_fence)) THEN RETURN; END IF;
  RETURN QUERY WITH goes AS MATERIALIZED (
      SELECT * FROM north_star_internal.release_ends(t,e,live) EXCEPT SELECT * FROM north_star_internal.release_ends(t,e,next))
    SELECT u.sort,u.part,u.many FROM north_star_internal.under_way(t,e,live,at_fence) u
      JOIN goes g ON (g.sort,g.part)=(u.sort,u.part) ORDER BY u.sort,u.part; END $$;

-- Inside the pointer write, for every activation and rollback. Who clocks in,
-- hands over, books or asks holds the pointer FOR SHARE, so one that was first
-- has committed and is counted here; one that comes later finds the new design.
CREATE FUNCTION north_star_internal.under_way_kept() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE stranded jsonb; BEGIN
  SELECT jsonb_agg(jsonb_build_object('sort',s.sort,'part',s.part,'many',s.many)) INTO stranded
    FROM north_star_internal.under_way_stranded(NEW.tenant_id,NEW.environment_id,OLD.release_id,OLD.fence,NEW.release_id) s;
  IF stranded IS NOT NULL THEN RAISE EXCEPTION 'release.underWay' USING DETAIL=stranded::text; END IF;
  RETURN NULL; END $$;
CREATE TRIGGER under_way_kept AFTER UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW WHEN (OLD.release_id IS NOT NULL AND NEW.release_id IS DISTINCT FROM OLD.release_id)
  EXECUTE FUNCTION north_star_internal.under_way_kept();
REVOKE ALL ON FUNCTION north_star_internal.under_way(uuid,uuid,uuid,bigint),north_star_internal.release_ends(uuid,uuid,uuid),
  north_star_internal.under_way_stranded(uuid,uuid,uuid,bigint,uuid),north_star_internal.under_way_kept() FROM PUBLIC;
