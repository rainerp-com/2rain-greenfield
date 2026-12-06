-- X17 slice 2 ("My jobs"). A list statement keeps only the jobs the signed-in
-- person is booked on. Both functions run inside the page's READ ONLY snapshot:
-- no row lock is taken, so the viewer, the link and the bookings are judged at
-- one read instant. Neither accepts a person, a principal or a worker record.

-- The viewer's company calendar and live link assignment, without locks. The
-- link id binds a continuation: after an unlink or a relink it differs.
CREATE FUNCTION north_star_internal.booking_worker_day(working_company uuid)
RETURNS TABLE(calendar_id uuid, version integer, time_zone text, boundary text, clock timestamptz,
  linked_entity text, link_key bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  link platform.staff_record_links; cal record; BEGIN
  SELECT c.calendar_id,c.version,c.time_zone,c.business_day_boundary::text AS boundary INTO STRICT cal
    FROM platform.business_calendar_read(working_company) c;
  PERFORM FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,p) AND status='active';
  IF FOUND THEN
    SELECT l.* INTO link FROM platform.staff_record_links l
      WHERE (l.tenant_id,l.environment_id,l.principal_id)=(t,e,p) AND l.unlinked_at IS NULL;
    IF link.link_id IS NOT NULL
      AND north_star_internal.staff_record_target_read(t,e,link.record_id) IS DISTINCT FROM link.entity_id THEN
      link := NULL; END IF; END IF;
  RETURN QUERY SELECT cal.calendar_id,cal.version,cal.time_zone,cal.boundary,transaction_timestamp(),
    link.entity_id,link.link_id; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_worker_day(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_worker_day(uuid) TO north_star_module_runtime;

-- One row per job: a confirmed, in-use, completed or returned member in one of
-- the named person slots, whose typed diary is the viewer's live linked record
-- and whose agreed interval overlaps the day. Matched and grouped here, before
-- the caller orders or pages. The job read itself is the List's own query,
-- authorized by the gateway; hours (and the order by them) are returned only
-- under the gateway's booking-detail decision for this company.
-- Trust boundary: this function does not check the caller's membership of
-- working_company, the job read or the booking-detail grant. The gateway
-- supplies working_company (the List's one authorized company) and
-- permit_detail (its current-policy detail decision); EXECUTE is granted to
-- north_star_module_runtime only, whose one call site is membershipPlan. A
-- direct call could read the caller's own diary in any company, with hours.
CREATE FUNCTION north_star_internal.booking_worker_jobs(
  r uuid, fence_number bigint, qid text, working_company uuid, slots text[],
  from_time timestamptz, until_time timestamptz, expected_link bigint, permit_detail boolean)
RETURNS TABLE(owner_id uuid, first_start timestamptz, hours jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  actor uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb; q jsonb; owner_get jsonb; worker text; job_type text;
  link platform.staff_record_links;
  horizon tstzrange; uses jsonb; BEGIN
  IF actor IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers
      WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,fence_number)) THEN
    RAISE EXCEPTION 'booking.staleRelease'; END IF;
  IF working_company IS NULL OR slots IS NULL OR cardinality(slots) NOT BETWEEN 1 AND 20
    OR array_position(slots,NULL) IS NOT NULL OR from_time IS NULL OR until_time IS NULL
    OR NOT isfinite(from_time) OR NOT isfinite(until_time) OR until_time <= from_time
    OR until_time-from_time > interval '26 hours' OR permit_detail IS NULL
    THEN RAISE EXCEPTION 'booking.invalidWorkerJobs'; END IF;
  catalog := north_star_internal.booking_projection(t,e,r,'queryCatalogPayload')->'queries';
  SELECT j INTO STRICT q FROM jsonb_array_elements(catalog) j WHERE j->>'queryId'=qid
    AND j->>'lifecycle'='active' AND j->>'tier'='q2' AND j->>'queryType'='list'
    AND j#>>'{readModel,binding}'='northstar.booking:protocol.resource_window_v1'
    AND j#>>'{readModel,capability,targetId}'='northstar.booking:capability.resource_window';
  SELECT j INTO STRICT owner_get FROM jsonb_array_elements(catalog) j WHERE j->>'queryId'=q#>>'{readModel,queries,owner,targetId}';
  worker := q->>'sourceEntityId';
  job_type := owner_get->>'sourceEntityId';
  -- The live link, resolved again in this snapshot. It must be the assignment
  -- the caller bound its continuation to, and its typed target the worker type.
  PERFORM FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,actor) AND status='active';
  IF NOT FOUND THEN RETURN; END IF;
  SELECT l.* INTO link FROM platform.staff_record_links l
    WHERE (l.tenant_id,l.environment_id,l.principal_id)=(t,e,actor) AND l.unlinked_at IS NULL;
  IF link.link_id IS NULL OR link.link_id IS DISTINCT FROM expected_link OR link.entity_id <> worker
    OR north_star_internal.staff_record_target_read(t,e,link.record_id) IS DISTINCT FROM worker THEN RETURN; END IF;
  horizon := tstzrange(from_time,until_time,'[)');
  -- The viewer's own diary only: match under a hard ceiling of candidate
  -- work, then group one row per job before the caller orders or pages.
  SELECT coalesce(jsonb_agg(to_jsonb(u)),'[]'::jsonb) INTO uses FROM (
    SELECT o.record_id AS owner_id,c.slot_id,c.booking_id,c.state,
      lower(c.agreed_interval) AS starts,upper(c.agreed_interval) AS ends
    FROM platform.booking_resources d
      JOIN platform.booking_commitments c USING (tenant_id,environment_id,resource_key)
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    WHERE (d.tenant_id,d.environment_id,d.entity_id)=(t,e,worker)
      AND d.record_id = link.record_id
      AND d.company_id IS NULL
      AND c.state IN ('confirmed','inUse','completed','returned')
      AND c.agreed_interval && horizon AND c.slot_id = ANY(slots)
      AND o.entity_id = job_type AND o.company_id = working_company
      AND c.binding->>'ownerReadPermission' = owner_get->>'permissionId'
    LIMIT 1025) u;
  IF jsonb_array_length(uses) > 1024 THEN RAISE EXCEPTION 'booking.invalidWorkerJobs'; END IF;
  RETURN QUERY SELECT u.owner_id,
    CASE WHEN permit_detail THEN min(u.starts) END,
    CASE WHEN permit_detail THEN jsonb_agg(jsonb_build_object(
      'slotId',u.slot_id,'state',u.state,'start',u.starts,'end',u.ends)
      ORDER BY u.starts,u.slot_id,u.booking_id) END
  FROM jsonb_to_recordset(uses) AS u(owner_id uuid,slot_id text,booking_id uuid,state text,starts timestamptz,ends timestamptz)
  GROUP BY u.owner_id; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_worker_jobs(uuid,bigint,text,uuid,text[],timestamptz,timestamptz,bigint,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_worker_jobs(uuid,bigint,text,uuid,text[],timestamptz,timestamptz,bigint,boolean) TO north_star_module_runtime;
