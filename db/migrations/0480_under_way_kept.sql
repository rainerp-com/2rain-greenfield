-- UPGRADE-REPAIR-1 (slice 2, cured after its read): what is under way when a design
-- goes live. Three sorts are asked, no other: somebody is on the clock, a booking is
-- out or still to come, somebody asked for a yes. Custody, record holds and open
-- signature requests have no such question yet.
--
-- 1. A clock or a booking is ended by an act of the design. A design that this
--    company never had live does not go live while the act that ends one of them goes
--    away with it: nobody could clock out, take the thing back or call it off. One
--    question and no list of names: could it be ended in the design it leaves, and
--    can it be ended in the design it goes to? What can still be ended stops nothing.
-- 2. A step back, to a release that was live here before the live one ever was, is
--    never refused for it. It is the way out when something is
--    broken, it can be undone, and the page says before the press what stays open.
-- 3. A request for a yes stops nothing. Every go-live ends the chance of a yes; where
--    the approval itself is not in the next design, its open requests, of any
--    generation, are taken back in the same transaction, on a step back too: by the
--    change of the design, never as decided and never as done by a person. That
--    grants nothing and does nothing on the record.
--
-- No table, role or permission. One column, one grant to read what the first and the
-- second question say, and one to tell whoever asked that their request was taken back.

ALTER TABLE platform.record_move_approvals ADD COLUMN withdrawn_by_release uuid,
  ADD CONSTRAINT record_move_approvals_taken_back CHECK (withdrawn_by_release IS NULL OR withdrawn_at IS NOT NULL),
  ADD CONSTRAINT record_move_approvals_taken_back_by FOREIGN KEY (tenant_id,environment_id,withdrawn_by_release)
    REFERENCES platform.tenant_releases (tenant_id,environment_id,release_id);
-- 0119, 0419: a request that was taken back keeps no new one from being made.
DROP INDEX platform.record_move_approvals_pending_change;
CREATE UNIQUE INDEX record_move_approvals_pending_change
  ON platform.record_move_approvals (tenant_id,environment_id,record_type,legal_entity_id,record_id) NULLS NOT DISTINCT
  WHERE approval_kind='change' AND status='PENDING' AND withdrawn_at IS NULL;
-- 0419: a withdrawal changes nothing else but by which design it was made.
DO $$ DECLARE said text := pg_catalog.pg_get_functiondef('north_star_internal.record_move_approvals_immutable()'::regprocedure);
  was constant text := $a$(to_jsonb(NEW) - 'withdrawn_at') IS DISTINCT FROM (to_jsonb(OLD) - 'withdrawn_at')$a$; BEGIN
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'UPGRADE-REPAIR-1: record_move_approvals_immutable is not the text this change was written for'; END IF;
  EXECUTE replace(said,was,$b$(to_jsonb(NEW) - ARRAY['withdrawn_at','withdrawn_by_release'])
      IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['withdrawn_at','withdrawn_by_release'])$b$); END $$;

-- What is under way now, by its sort and by the part of the design that ends it. A
-- booking made as a set is called off as a set, and counts once; each of its things
-- comes back by its own Return. Not counted: the places of a booking of a kind (their
-- booking is), a thing that is out of order, and a hold whose time is over.
CREATE FUNCTION north_star_internal.under_way(t uuid,e uuid)
RETURNS TABLE (sort text,part text,many bigint) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT 'clock',h.block_id,count(*) FROM platform.time_entry_heads h
    WHERE (h.tenant_id,h.environment_id,h.state)=(t,e,'open') GROUP BY h.block_id
  UNION ALL SELECT CASE WHEN f.state='inUse' THEN 'out' ELSE 'held' END,
      CASE WHEN f.state='inUse' OR f.group_id IS NULL THEN f.slot_id ELSE coalesce(f.binding#>>'{exactSet,id}','kit') END,
      count(DISTINCT CASE WHEN f.state='inUse' THEN f.booking_id ELSE coalesce(f.group_id,f.booking_id) END)
    FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(t,e) AND f.parent_id IS NULL
      AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage'
      AND (f.state='inUse' OR (f.state='confirmed' AND upper(f.agreed_interval)>north_star_internal.booking_now())
        OR (f.state='hold' AND f.deadline>north_star_internal.booking_now() AND upper(f.agreed_interval)>north_star_internal.booking_now())) GROUP BY 1,2
$$;

-- What release r can do: end a clock, take a booking back, call one off (a single
-- one by its role, a set by the set), and ask for a yes (by the action).
CREATE FUNCTION north_star_internal.release_ends(t uuid,e uuid,r uuid)
RETURNS TABLE (sort text,part text) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT DISTINCT v.sort,v.part FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
    CROSS JOIN LATERAL (VALUES
      (CASE WHEN op#>>'{timeClock,operation}'='clockOut' THEN 'clock' END,op#>>'{timeClock,blockId}'),
      (CASE op#>>'{booking,operation}' WHEN 'return' THEN 'out' WHEN 'cancel' THEN 'held' END,
        CASE op#>>'{booking,bindingVersion}' WHEN 'booking.exactSet/v1' THEN op#>>'{booking,setId}'
          WHEN 'booking.kit/v1' THEN 'kit' ELSE op#>>'{booking,slotId}' END),
      (CASE WHEN jsonb_typeof(op#>'{effect,approval}')='object' OR jsonb_typeof(op->'changeApproval')='object'
        THEN 'approval' END,op->>'operationId')) v(sort,part)
    WHERE op->>'lifecycle'='active' AND v.sort IS NOT NULL
$$;

-- What each release of `nexts` could not end any more, though the live one can, and with
-- `requests` the open requests for a yes that go with it. The designs are read once, and only where
-- something is under way.
CREATE FUNCTION north_star_internal.under_way_stranded(t uuid,e uuid,live uuid,nexts uuid[],requests boolean)
RETURNS TABLE (next uuid,sort text,part text,many bigint) LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE running jsonb; BEGIN
  SELECT jsonb_agg(to_jsonb(u)) INTO running FROM (SELECT * FROM north_star_internal.under_way(t,e)
    UNION ALL SELECT 'approval',a.operation_id,count(*) FROM platform.record_move_approvals a
      WHERE requests AND (a.tenant_id,a.environment_id,a.status)=(t,e,'PENDING') AND a.withdrawn_at IS NULL GROUP BY a.operation_id) u;
  IF running IS NULL THEN RETURN; END IF;
  RETURN QUERY WITH could AS MATERIALIZED (SELECT * FROM north_star_internal.release_ends(t,e,live)),
      can AS MATERIALIZED (SELECT DISTINCT n.id,c.sort,c.part FROM unnest(nexts) n(id) CROSS JOIN LATERAL north_star_internal.release_ends(t,e,n.id) c)
    SELECT n.id,u.sort,u.part,u.many FROM (SELECT DISTINCT id FROM unnest(nexts) id) n
      CROSS JOIN jsonb_to_recordset(running) u(sort text,part text,many bigint)
     WHERE NOT EXISTS (SELECT FROM can WHERE (can.id,can.sort,can.part)=(n.id,u.sort,u.part))
       AND (u.sort='approval' OR EXISTS (SELECT FROM could WHERE (could.sort,could.part)=(u.sort,u.part)))
     ORDER BY n.id,u.sort,u.part; END $$;

-- Whether going from the live release to `next` is a step back: `next` was live here
-- before the live one ever was. A release that was stepped back from and goes live
-- again is none, and one whose first go-live failed is none either.
CREATE FUNCTION north_star_internal.release_goes_back(t uuid,e uuid,live uuid,next uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(min(seen.fence) FILTER (WHERE seen.release=next)<min(seen.fence) FILTER (WHERE seen.release=live),false)
    FROM platform.release_activation_swap_receipts s
    CROSS JOIN LATERAL (VALUES (s.activated_release_id,s.fence),(s.previous_release_id,s.fence-1)) seen(release,fence)
   WHERE (s.tenant_id,s.environment_id)=(t,e) AND seen.release IN (live,next)
$$;

-- The same for a page, before a press: only for the company of the request.
CREATE FUNCTION platform.under_way_before(next uuid[])
RETURNS TABLE (release uuid,sort text,part text,many bigint,back boolean) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p platform.active_release_pointers; BEGIN
  SELECT * INTO p FROM platform.active_release_pointers a
   WHERE (a.tenant_id,a.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id());
  IF NOT FOUND THEN RETURN; END IF;
  RETURN QUERY SELECT s.next,s.sort,s.part,s.many,north_star_internal.release_goes_back(p.tenant_id,p.environment_id,p.release_id,s.next)
    FROM north_star_internal.under_way_stranded(p.tenant_id,p.environment_id,p.release_id,next,true) s; END $$;

-- Inside the pointer write, for every activation and rollback. Who clocks in,
-- hands over, books or asks holds the pointer FOR SHARE, so one that was first
-- has committed and is counted here; one that comes later finds the new design.
CREATE FUNCTION north_star_internal.under_way_kept() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE stranded jsonb; asks text[]; at timestamptz := clock_timestamp(); BEGIN
  IF EXISTS (SELECT FROM platform.record_move_approvals a WHERE (a.tenant_id,a.environment_id)=(NEW.tenant_id,NEW.environment_id)
    AND a.status IN ('PENDING','APPROVED') AND a.withdrawn_at IS NULL) THEN
    asks := ARRAY(SELECT can.part FROM north_star_internal.release_ends(NEW.tenant_id,NEW.environment_id,NEW.release_id) can WHERE can.sort='approval');
    UPDATE platform.record_move_approvals a SET withdrawn_at=at,withdrawn_by_release=NEW.release_id
     WHERE (a.tenant_id,a.environment_id)=(NEW.tenant_id,NEW.environment_id) AND a.status IN ('PENDING','APPROVED') AND a.withdrawn_at IS NULL
       AND a.operation_id<>ALL(asks); END IF;
  IF north_star_internal.release_goes_back(NEW.tenant_id,NEW.environment_id,OLD.release_id,NEW.release_id) THEN RETURN NULL; END IF;
  SELECT jsonb_agg(jsonb_build_object('sort',s.sort,'part',s.part,'many',s.many)) INTO stranded
    FROM north_star_internal.under_way_stranded(NEW.tenant_id,NEW.environment_id,OLD.release_id,ARRAY[NEW.release_id],false) s;
  IF stranded IS NOT NULL THEN RAISE EXCEPTION 'release.underWay' USING DETAIL=stranded::text; END IF;
  RETURN NULL; END $$;
CREATE TRIGGER under_way_kept AFTER UPDATE OF release_id ON platform.active_release_pointers
  FOR EACH ROW WHEN (OLD.release_id IS NOT NULL AND NEW.release_id IS DISTINCT FROM OLD.release_id)
  EXECUTE FUNCTION north_star_internal.under_way_kept();

-- To whoever asked, on the record and for a month: which of their requests a change
-- of the design took back, as long as nobody asked again for the same action, and
-- whether somebody had said yes, to it or to another step of it.
CREATE FUNCTION north_star_internal.move_approvals_taken_back(p_record_type text,p_record uuid,p_company uuid)
RETURNS TABLE (operation_id text,taken_back_at timestamptz,had_a_yes boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH of_record AS MATERIALIZED (SELECT a.* FROM platform.record_move_approvals a
     WHERE (a.tenant_id,a.environment_id,a.record_type,a.record_id)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),p_record_type,p_record) AND a.legal_entity_id IS NOT DISTINCT FROM p_company)
  SELECT DISTINCT ON (a.operation_id) a.operation_id,a.withdrawn_at,EXISTS (SELECT FROM of_record y
      WHERE (y.operation_id,y.withdrawn_by_release,y.withdrawn_at,y.status)=(a.operation_id,a.withdrawn_by_release,a.withdrawn_at,'APPROVED'))
    FROM of_record a
   WHERE a.withdrawn_by_release IS NOT NULL AND a.withdrawn_at>statement_timestamp()-interval '30 days'
     AND a.requested_by=nullif(current_setting('north_star.principal_id',true),'')::uuid
     AND NOT EXISTS (SELECT FROM of_record later WHERE later.operation_id=a.operation_id AND later.requested_at>a.requested_at
         AND later.withdrawn_by_release IS NULL)
   ORDER BY a.operation_id,a.withdrawn_at DESC
$$;
REVOKE ALL ON FUNCTION north_star_internal.under_way(uuid,uuid),north_star_internal.release_ends(uuid,uuid,uuid),
  north_star_internal.under_way_stranded(uuid,uuid,uuid,uuid[],boolean),north_star_internal.release_goes_back(uuid,uuid,uuid,uuid),
  north_star_internal.under_way_kept(),platform.under_way_before(uuid[]),
  north_star_internal.move_approvals_taken_back(text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.under_way_before(uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.move_approvals_taken_back(text,uuid,uuid) TO north_star_module_runtime;
