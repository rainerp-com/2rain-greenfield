-- CLOCKS-1 (docs/execution/packets/CLOCKS-1.md): what a sum says of a clock that still runs, and a day
-- clock that goes with the clock on a job.
--
-- 1. One moment per page. The first read of a transaction that asks for it fixes the instant, every
--    later one answers with the same, so a list and its total never differ by the time between them.
CREATE FUNCTION north_star_internal.time_read_at() RETURNS timestamptz
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE at text := nullif(current_setting('north_star.reading_at',true),''); BEGIN
  IF at IS NULL THEN at := set_config('north_star.reading_at',north_star_internal.time_now()::text,true); END IF;
  RETURN at::timestamptz; END $$;
REVOKE ALL ON FUNCTION north_star_internal.time_read_at() FROM PUBLIC;

-- 2. 0312's body, asked at that moment. A clock that runs longer than the owner's own length
--    (`flagOpenAfterHours`, the mark "Open too long") may have been forgotten: it is counted apart and
--    its time is in no sum. Rights as before: only a record whose time platform.time_seconds_for_records
--    answers to this person is answered here.
DROP FUNCTION platform.time_running_for_records(uuid,text,text,uuid[],uuid[],boolean[]);
CREATE FUNCTION platform.time_running_for_records(
  r uuid, permission text, entity text, records uuid[], companies uuid[], counted boolean[]
) RETURNS TABLE(record uuid, clocks bigint, seconds numeric, forgotten bigint, after_hours integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
  WITH n AS MATERIALIZED (SELECT north_star_internal.time_read_at() AS at,
      (north_star_internal.booking_projection(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(), r, 'storageTargetPayload')
        #>>'{timeClockRules,flagOpenAfterHours}')::integer AS after_hours),
  runs AS (
    SELECT h.record_id, n.after_hours, greatest(0, floor(extract(epoch FROM n.at - v.started_at)))::numeric AS seconds
      FROM platform.time_seconds_for_records(r, permission, entity, records, companies, counted) shown
      JOIN (SELECT DISTINCT a.record_id, a.company_id
              FROM unnest(records, companies, counted) AS a(record_id, company_id, counted)
             WHERE a.counted) asked ON asked.record_id = shown.record
      CROSS JOIN n
      JOIN platform.time_entry_heads h
        ON (h.tenant_id, h.environment_id, h.entity_id, h.record_id, h.company_id) =
           (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
            entity, asked.record_id, asked.company_id)
       AND h.state = 'open'
      JOIN platform.time_entry_revisions v
        ON (v.tenant_id, v.environment_id, v.entry_id, v.revision) =
           (h.tenant_id, h.environment_id, h.entry_id, h.revision))
  SELECT runs.record_id, count(*),
         coalesce(sum(runs.seconds) FILTER (WHERE runs.seconds <= runs.after_hours * 3600), 0)::numeric,
         count(*) FILTER (WHERE runs.seconds > runs.after_hours * 3600), max(runs.after_hours)
    FROM runs GROUP BY runs.record_id $$;
REVOKE ALL ON FUNCTION platform.time_running_for_records(uuid,text,text,uuid[],uuid[],boolean[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.time_running_for_records(uuid,text,text,uuid[],uuid[],boolean[]) TO north_star_runtime;

-- 3. The day that starts with the first clock on a job. The rule stands in the binding of that day's
--    Clock in and Clock out and nowhere else; without it both writers do what they did.
CREATE FUNCTION north_star_internal.time_day_operation(t uuid,e uuid,r uuid,command text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT o.value FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') o
   WHERE o.value->>'lifecycle'='active' AND o.value->'timeClock'->>'operation'=command
     AND o.value->'timeClock'->>'blockId'=(SELECT d.value->'timeClock'->>'blockId'
       FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') d
      WHERE d.value->>'lifecycle'='active' AND d.value->'timeClock' ? 'startsWithJob' LIMIT 1) $$;
REVOKE ALL ON FUNCTION north_star_internal.time_day_operation(uuid,uuid,uuid,text) FROM PUBLIC;

-- Whether the person has a day already that began on this work day; a removed one is none.
CREATE FUNCTION north_star_internal.time_day_known(t uuid,e uuid,person uuid,day date) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.time_entry_heads h
    JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
    WHERE (h.tenant_id,h.environment_id,h.principal_id)=(t,e,person) AND h.is_day AND h.state<>'void' AND v.work_day=day) $$;
REVOKE ALL ON FUNCTION north_star_internal.time_day_known(uuid,uuid,uuid,date) FROM PUBLIC;

-- What the clock on a job just started still needs: the person's day, or NULL. Asked in the clock's own
-- transaction, behind the person's lock. The person comes from the trusted request context.
CREATE FUNCTION platform.time_day_wanted(r uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
  SELECT jsonb_build_object('withJob',h.entry_id,'company',h.company_id,'day',v.work_day,'name',a.display_name)
    FROM (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e,
        nullif(current_setting('north_star.principal_id',true),'')::uuid AS p) me
    JOIN platform.time_entry_heads h ON (h.tenant_id,h.environment_id,h.principal_id,h.state)=(me.t,me.e,me.p,'open') AND NOT h.is_day
    JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
    JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(me.t,me.e,me.p)
   WHERE north_star_internal.time_day_operation(me.t,me.e,r,'clockIn') IS NOT NULL AND h.company_id IS NOT NULL
     AND NOT EXISTS (SELECT FROM platform.time_entry_heads d
       WHERE (d.tenant_id,d.environment_id,d.principal_id,d.state)=(me.t,me.e,me.p,'open') AND d.is_day)
     AND NOT north_star_internal.time_day_known(me.t,me.e,me.p,v.work_day) LIMIT 1 $$;
REVOKE ALL ON FUNCTION platform.time_day_wanted(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.time_day_wanted(uuid) TO north_star_runtime;

-- The clock on a job that ends with the day: a clock out like any other, by its own Clock out, with its
-- own evidence. Called by time_apply behind the person's lock.
CREATE FUNCTION north_star_internal.time_end_job(
  t uuid,e uuid,r uuid,principal uuid,job platform.time_entry_heads,at_now timestamptz,key uuid,action text,actor jsonb,storage jsonb
) RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE fact platform.time_entry_revisions; receipt uuid := gen_random_uuid(); own text; job_key uuid := md5(key::text||':job')::uuid; BEGIN
  SELECT o.value->>'operationId' INTO own FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') o
    WHERE o.value->>'lifecycle'='active' AND o.value->'timeClock'->>'operation'='clockOut' AND o.value->'timeClock'->>'blockId'=job.block_id;
  SELECT * INTO STRICT fact FROM platform.time_entry_revisions WHERE (tenant_id,environment_id,entry_id,revision)=(t,e,job.entry_id,job.revision);
  INSERT INTO platform.time_entry_revisions (tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
      started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,recorded_at,
      note,release_id,request_key,invocation_id,is_day)
    VALUES (t,e,job.entry_id,job.revision+1,fact.block_id,fact.company_id,fact.entity_id,fact.record_id,fact.principal_id,fact.worker_entity_id,fact.worker_record_id,
      fact.started_at,at_now,extract(epoch FROM at_now-fact.started_at)::bigint,fact.work_day,fact.calendar_id,fact.calendar_version,'closed','clockOut',
      fact.start_source,'clock',principal,at_now,NULL,r,job_key,receipt,false) RETURNING * INTO STRICT fact;
  UPDATE platform.time_entry_heads SET revision=fact.revision,state='closed',ended_at=at_now WHERE (tenant_id,environment_id,entry_id)=(t,e,job.entry_id);
  PERFORM north_star_internal.time_emit_clock_fact(fact,storage);
  PERFORM north_star_internal.time_evidence(t,e,r,actor,coalesce(own,action),job_key,jsonb_build_object('entryId',fact.entry_id,'withDay',key),receipt,
    fact.entry_id,fact.revision,at_now,jsonb_build_object('operation','clockOut','entryId',fact.entry_id,'revision',fact.revision,'state','closed'),
    jsonb_build_object('entryId',fact.entry_id,'revision',fact.revision,'state','closed')); END $$;
REVOKE ALL ON FUNCTION north_star_internal.time_end_job(uuid,uuid,uuid,uuid,platform.time_entry_heads,timestamptz,uuid,text,jsonb,jsonb) FROM PUBLIC;

-- The day a corrected or added time on a job belongs to: the one it lay in, else one it meets now; for
-- added time else one that began on the same work day. Without any there is nothing to agree with.
CREATE FUNCTION north_star_internal.time_day_around(
  t uuid,e uuid,person uuid,was_from timestamptz,begins timestamptz,ends timestamptz,on_day date
) RETURNS platform.time_entry_heads LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT h FROM platform.time_entry_heads h
    JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
   CROSS JOIN LATERAL (SELECT CASE WHEN h.started_at<=was_from AND coalesce(h.ended_at,'infinity')>was_from THEN 1
       WHEN h.started_at<ends AND coalesce(h.ended_at,'infinity')>begins THEN 2 WHEN was_from IS NULL AND v.work_day=on_day THEN 3 END AS rank) k
   WHERE (h.tenant_id,h.environment_id,h.principal_id)=(t,e,person) AND h.is_day AND h.state<>'void' AND k.rank IS NOT NULL
   ORDER BY k.rank,h.started_at LIMIT 1 $$;
REVOKE ALL ON FUNCTION north_star_internal.time_day_around(uuid,uuid,uuid,timestamptz,timestamptz,timestamptz,date) FROM PUBLIC;

-- Corrected time on a job and the day around it. An edge at which both clocks began or ended together
-- moves with it, by the day's own Correct time and the right to it; any other time outside the day is
-- refused. No other job is ever left outside.
CREATE FUNCTION north_star_internal.time_move_day(
  t uuid,e uuid,r uuid,principal uuid,at_day platform.time_entry_heads,entry uuid,was_from timestamptz,was_to timestamptz,
  begins timestamptz,ends timestamptz,key uuid,input jsonb,actor jsonb,storage jsonb,at_now timestamptz
) RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE op jsonb; was platform.time_entry_revisions; new_from timestamptz := at_day.started_at; new_to timestamptz := at_day.ended_at;
  first_job timestamptz; last_job timestamptz; cal record; day date; closed_day date; fact platform.time_entry_revisions;
  receipt uuid := gen_random_uuid(); day_key uuid := md5(key::text||':day')::uuid; BEGIN
  SELECT min(j.started_at),max(j.ended_at) INTO first_job,last_job FROM platform.time_entry_heads j
    WHERE (j.tenant_id,j.environment_id,j.principal_id)=(t,e,at_day.principal_id) AND NOT j.is_day AND j.state<>'void'
      AND j.entry_id IS DISTINCT FROM entry AND j.started_at>=at_day.started_at AND j.started_at<coalesce(at_day.ended_at,'infinity');
  IF was_from=at_day.started_at THEN new_from := least(begins,first_job); END IF;
  IF was_to=at_day.ended_at THEN new_to := greatest(ends,last_job); END IF;
  IF begins<new_from OR ends>coalesce(new_to,'infinity') THEN RAISE EXCEPTION 'timeClock.outsideDay'; END IF;
  IF (new_from,new_to) IS NOT DISTINCT FROM (at_day.started_at,at_day.ended_at) THEN RETURN; END IF;
  op := north_star_internal.time_day_operation(t,e,r,'correct');
  IF op IS NULL OR op->'timeClock'->>'blockId'<>at_day.block_id
    OR NOT north_star_internal.time_holds(t,e,principal,at_day.company_id,op->>'permissionId',at_day.entity_id,coalesce(op->'excludedRoleKeys','[]'))
    OR NOT north_star_internal.time_holds(t,e,principal,at_day.company_id,op#>>'{timeClock,timeReadPermission}',at_day.entity_id)
    THEN RAISE EXCEPTION 'timeClock.dayNotYours'; END IF;
  IF EXISTS (SELECT FROM platform.time_entry_heads o WHERE (o.tenant_id,o.environment_id,o.principal_id)=(t,e,at_day.principal_id)
      AND o.is_day AND o.state<>'void' AND o.entry_id<>at_day.entry_id
      AND o.started_at<coalesce(new_to,'infinity') AND coalesce(o.ended_at,'infinity')>new_from)
    THEN RAISE EXCEPTION 'timeClock.outsideDay'; END IF;
  SELECT * INTO STRICT was FROM platform.time_entry_revisions WHERE (tenant_id,environment_id,entry_id,revision)=(t,e,at_day.entry_id,at_day.revision);
  SELECT * INTO cal FROM north_star_internal.business_calendar_at(t,e,at_day.company_id,new_from);
  IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.calendarUndeclared'; END IF;
  day := CASE WHEN new_from=was.started_at THEN was.work_day ELSE north_star_internal.business_day_of(cal.time_zone,cal.business_day_boundary,new_from) END;
  SELECT closed_through INTO closed_day FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,at_day.company_id) FOR SHARE;
  IF least(day,was.work_day)<=closed_day THEN RAISE EXCEPTION 'timeClock.booksClosed'; END IF;
  INSERT INTO platform.time_entry_revisions (tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
      started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,recorded_at,
      note,release_id,request_key,invocation_id,is_day,reason)
    VALUES (t,e,was.entry_id,was.revision+1,was.block_id,was.company_id,was.entity_id,was.record_id,was.principal_id,was.worker_entity_id,was.worker_record_id,
      new_from,new_to,extract(epoch FROM new_to-new_from)::bigint,day,
      CASE WHEN new_from=was.started_at THEN was.calendar_id ELSE cal.calendar_id END,CASE WHEN new_from=was.started_at THEN was.calendar_version ELSE cal.version END,
      was.state,'correct',CASE WHEN new_from=was.started_at THEN was.start_source ELSE 'stated' END,
      CASE WHEN new_to IS NOT DISTINCT FROM was.ended_at THEN was.end_source ELSE 'stated' END,
      principal,at_now,was.note,r,day_key,receipt,true,btrim(input->>'reason')) RETURNING * INTO STRICT fact;
  UPDATE platform.time_entry_heads SET revision=fact.revision,started_at=new_from,ended_at=new_to WHERE (tenant_id,environment_id,entry_id)=(t,e,was.entry_id);
  PERFORM north_star_internal.time_evidence(t,e,r,actor,op->>'operationId',day_key,jsonb_build_object('entryId',fact.entry_id,'withJob',key),receipt,
    fact.entry_id,fact.revision,at_now,jsonb_build_object('operation','correct','entryId',fact.entry_id,'revision',fact.revision,'state',fact.state),
    jsonb_build_object('entryId',fact.entry_id,'revision',fact.revision,'state',fact.state)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.time_move_day(uuid,uuid,uuid,uuid,platform.time_entry_heads,uuid,timestamptz,timestamptz,timestamptz,timestamptz,uuid,jsonb,jsonb,jsonb,timestamptz) FROM PUBLIC;

-- 0303's bodies whole, with the blocks marked CLOCKS-1. CREATE OR REPLACE keeps the grants.
CREATE OR REPLACE FUNCTION north_star_internal.time_correct(
  t uuid,e uuid,r uuid,principal uuid,op jsonb,action text,key uuid,input jsonb,actor jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  binding jsonb := op->'timeClock'; act text := input->>'act'; allowed text[]; storage jsonb; spec jsonb;
  record_key uuid; company uuid; archived timestamptz; present boolean; prior platform.time_receipts;
  head platform.time_entry_heads; was platform.time_entry_revisions; fact platform.time_entry_revisions;
  subject uuid; worker_entity text; worker_record uuid; cal record; zone text; at_now timestamptz; begins timestamptz; ends timestamptz;
  day date; closed_day date; person_name text; receipt uuid := gen_random_uuid(); other platform.time_entry_heads; result jsonb;
  is_day boolean := coalesce((binding->>'day')::boolean,false); at_day platform.time_entry_heads; BEGIN
  -- A person's own yes on the page: an assistant may point out an entry, never write one.
  IF actor->>'channel'='AGENT' THEN RAISE EXCEPTION 'timeClock.humanOnly'; END IF;
  allowed := CASE act WHEN 'correct' THEN ARRAY['recordId','act','reason','entryId','entryRevision','startedAt','endedAt']
    WHEN 'add' THEN ARRAY['recordId','act','reason','workerRecordId','startedAt','endedAt']
    WHEN 'remove' THEN ARRAY['recordId','act','reason','entryId','entryRevision'] END;
  IF allowed IS NULL OR EXISTS (SELECT FROM jsonb_object_keys(input) k WHERE NOT k = ANY(allowed))
    OR jsonb_typeof(input->'recordId') IS DISTINCT FROM 'string'
    OR (act<>'add' AND (jsonb_typeof(input->'entryId') IS DISTINCT FROM 'string'
      OR coalesce(input->>'entryRevision','') !~ '^[1-9][0-9]{0,8}$'))
    OR (act='add' AND jsonb_typeof(input->'workerRecordId') IS DISTINCT FROM 'string')
    THEN RAISE EXCEPTION 'timeClock.inputRefused'; END IF;
  IF jsonb_typeof(input->'reason') IS DISTINCT FROM 'string' OR char_length(btrim(input->>'reason')) NOT BETWEEN 1 AND 200
    THEN RAISE EXCEPTION 'timeClock.reasonRequired'; END IF;
  record_key := (input->>'recordId')::uuid;
  PERFORM pg_advisory_xact_lock(hashtextextended('time:'||t::text||e::text||key::text,0));
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
    WHERE value->>'entityId'=binding->>'entityId' AND value->>'lifecycle'='active';
  IF spec IS NULL OR NOT spec ? 'legalEntity' OR spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$'
    THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
  EXECUTE format('SELECT legal_entity_id,archived_at,true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR SHARE',
    spec->>'physicalTableName') INTO company,archived,present USING t,e,record_key;
  IF present IS DISTINCT FROM true OR company IS NULL THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
  IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)::text
    THEN RAISE EXCEPTION 'timeClock.stalePolicy'; END IF;
  IF NOT north_star_internal.time_holds(t,e,principal,company,op->>'permissionId',binding->>'entityId',coalesce(op->'excludedRoleKeys','[]'))
    OR NOT north_star_internal.time_holds(t,e,principal,company,binding->>'timeReadPermission',binding->>'entityId')
    OR NOT north_star_internal.time_holds(t,e,principal,company,binding->>'recordReadPermission',binding->>'entityId')
    THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
  SELECT * INTO prior FROM platform.time_receipts WHERE (tenant_id,environment_id,request_key)=(t,e,key);
  IF FOUND THEN
    IF (prior.actor_id,prior.operation_id,prior.input,prior.release_id) IS DISTINCT FROM (principal,action,input,r)
      THEN RAISE EXCEPTION 'timeClock.requestKeyConflict'; END IF;
    RETURN prior.result; END IF;
  IF act='add' AND archived IS NOT NULL THEN RAISE EXCEPTION 'timeClock.recordArchived'; END IF;
  at_now := date_trunc('second',north_star_internal.time_now());
  SELECT * INTO cal FROM north_star_internal.business_calendar_at(t,e,company,at_now);
  IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.calendarUndeclared'; END IF;
  zone := cal.time_zone;
  IF act='add' THEN
    begins := north_star_internal.time_stated(input->>'startedAt',zone,NULL);
    -- The person is whose sign-in was linked to that worker when the time began.
    SELECT l.principal_id,l.entity_id,l.record_id INTO subject,worker_entity,worker_record FROM platform.staff_record_links l
      WHERE (l.tenant_id,l.environment_id,l.record_id)=(t,e,(input->>'workerRecordId')::uuid)
        AND l.linked_at<=begins AND (l.unlinked_at IS NULL OR l.unlinked_at>begins) ORDER BY l.link_id DESC LIMIT 1 FOR SHARE;
    IF NOT FOUND OR north_star_internal.staff_record_target(t,e,worker_record,false) IS DISTINCT FROM worker_entity
      THEN RAISE EXCEPTION 'worker.notLinkedAt'; END IF;
  ELSE
    -- Discovery only; read again under the person's lock.
    SELECT principal_id INTO subject FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,(input->>'entryId')::uuid)
      AND (block_id,entity_id,record_id)=(binding->>'blockId',binding->>'entityId',record_key) AND company_id=company;
    IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.notThisRecord'; END IF; END IF;
  INSERT INTO platform.time_clock_people VALUES (t,e,subject) ON CONFLICT DO NOTHING;
  PERFORM 1 FROM platform.time_clock_people WHERE (tenant_id,environment_id,principal_id)=(t,e,subject) FOR UPDATE;
  IF act<>'add' THEN
    SELECT * INTO STRICT head FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,(input->>'entryId')::uuid);
    IF head.state='void' THEN RAISE EXCEPTION 'timeClock.entryRemoved'; END IF;
    IF head.revision<>(input->>'entryRevision')::integer THEN RAISE EXCEPTION 'timeClock.entryChanged'; END IF;
    SELECT * INTO STRICT was FROM platform.time_entry_revisions WHERE (tenant_id,environment_id,entry_id,revision)=(t,e,head.entry_id,head.revision);
    worker_entity := was.worker_entity_id; worker_record := was.worker_record_id;
    -- The page showed the entry's own wall clock, whatever zone the company has moved to since.
    SELECT v.time_zone INTO STRICT zone FROM platform.business_calendar_versions v
      WHERE (v.calendar_id,v.version)=(was.calendar_id,was.calendar_version); END IF;
  IF act='remove' THEN
    IF head.state='open' THEN RAISE EXCEPTION 'timeClock.stillRunning'; END IF;
    begins := was.started_at; ends := was.started_at; day := was.work_day;
    -- CLOCKS-1: a day that jobs were done in is not taken away from under them.
    IF is_day AND north_star_internal.time_day_operation(t,e,r,'clockIn') IS NOT NULL
      AND EXISTS (SELECT FROM platform.time_entry_heads j WHERE (j.tenant_id,j.environment_id,j.principal_id)=(t,e,subject)
        AND NOT j.is_day AND j.state<>'void' AND j.started_at<was.ended_at AND coalesce(j.ended_at,'infinity')>was.started_at)
      THEN RAISE EXCEPTION 'timeClock.dayHasJobs'; END IF;
  ELSE
    begins := coalesce(begins,north_star_internal.time_stated(input->>'startedAt',zone,was.started_at));
    ends := north_star_internal.time_stated(input->>'endedAt',zone,was.ended_at);
    IF ends<=begins THEN RAISE EXCEPTION 'timeClock.statedTimeBackwards'; END IF;
    IF ends>north_star_internal.time_now() THEN RAISE EXCEPTION 'timeClock.statedTimeAhead'; END IF;
    IF act='correct' AND (begins,ends) IS NOT DISTINCT FROM (was.started_at,was.ended_at) THEN RAISE EXCEPTION 'timeClock.nothingChanged'; END IF;
    -- Another entry of the same person, a running clock too; a day meets only a day.
    IF EXISTS (SELECT FROM platform.time_entry_heads o WHERE (o.tenant_id,o.environment_id,o.principal_id)=(t,e,subject)
        AND o.state<>'void' AND o.is_day=coalesce((binding->>'day')::boolean,false) AND o.entry_id IS DISTINCT FROM head.entry_id
        AND o.started_at<ends AND coalesce(o.ended_at,'infinity')>begins)
      THEN RAISE EXCEPTION 'timeClock.overlapsOtherEntry'; END IF;
    -- CLOCKS-1: the time on a job stays inside the day of that person.
    IF north_star_internal.time_day_operation(t,e,r,'clockIn') IS NOT NULL THEN
      IF is_day AND EXISTS (SELECT FROM platform.time_entry_heads j WHERE (j.tenant_id,j.environment_id,j.principal_id)=(t,e,subject)
          AND NOT j.is_day AND j.state<>'void'
          AND (j.started_at<ends AND coalesce(j.ended_at,'infinity')>begins
            OR act='correct' AND j.started_at<coalesce(was.ended_at,'infinity') AND coalesce(j.ended_at,'infinity')>was.started_at)
          AND (j.started_at<begins OR coalesce(j.ended_at,'infinity')>ends))
        THEN RAISE EXCEPTION 'timeClock.dayHasJobs'; END IF;
      IF NOT is_day THEN
        at_day := north_star_internal.time_day_around(t,e,subject,was.started_at,begins,ends,
          (SELECT north_star_internal.business_day_of(c.time_zone,c.business_day_boundary,begins)
             FROM north_star_internal.business_calendar_at(t,e,company,begins) c));
        IF at_day.entry_id IS NOT NULL THEN
          PERFORM north_star_internal.time_move_day(t,e,r,principal,at_day,head.entry_id,was.started_at,was.ended_at,begins,ends,
            key,input,actor,storage,at_now); END IF; END IF; END IF;
    IF begins IS DISTINCT FROM was.started_at THEN
      SELECT * INTO cal FROM north_star_internal.business_calendar_at(t,e,company,begins);
      IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.calendarUndeclared'; END IF;
      day := north_star_internal.business_day_of(cal.time_zone,cal.business_day_boundary,begins);
      -- The worker the person was at the new start, when that was another one.
      IF act='correct' THEN
        SELECT l.entity_id,l.record_id INTO worker_entity,worker_record FROM platform.staff_record_links l
          WHERE (l.tenant_id,l.environment_id,l.principal_id)=(t,e,subject) AND l.linked_at<=begins
            AND (l.unlinked_at IS NULL OR l.unlinked_at>begins) ORDER BY l.link_id DESC LIMIT 1 FOR SHARE;
        IF NOT FOUND THEN worker_entity := was.worker_entity_id; worker_record := was.worker_record_id; END IF; END IF;
    ELSE day := was.work_day; cal.calendar_id := was.calendar_id; cal.version := was.calendar_version; END IF; END IF;
  -- The cost of a closed month stays: neither the day it leaves nor the day it comes to.
  SELECT closed_through INTO closed_day FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,company) FOR SHARE;
  IF day<=closed_day OR was.work_day<=closed_day THEN RAISE EXCEPTION 'timeClock.booksClosed'; END IF;
  INSERT INTO platform.time_entry_revisions (tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,
      worker_entity_id,worker_record_id,started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,
      actor_principal_id,recorded_at,note,release_id,request_key,invocation_id,is_day,reason)
    VALUES (t,e,coalesce(head.entry_id,gen_random_uuid()),coalesce(head.revision,0)+1,binding->>'blockId',company,binding->>'entityId',record_key,subject,
      worker_entity,worker_record,begins,ends,extract(epoch FROM ends-begins)::bigint,day,
      CASE act WHEN 'remove' THEN was.calendar_id ELSE cal.calendar_id END,CASE act WHEN 'remove' THEN was.calendar_version ELSE cal.version END,
      CASE act WHEN 'remove' THEN 'void' ELSE 'closed' END,CASE act WHEN 'remove' THEN 'void' ELSE act END,
      CASE WHEN begins=was.started_at THEN was.start_source ELSE 'stated' END,CASE WHEN ends=was.ended_at THEN was.end_source ELSE 'stated' END,
      principal,at_now,was.note,r,key,receipt,coalesce((binding->>'day')::boolean,false),btrim(input->>'reason'))
    RETURNING * INTO STRICT fact;
  IF act='add' THEN
    INSERT INTO platform.time_entry_heads VALUES (t,e,fact.entry_id,1,'closed',subject,fact.block_id,fact.entity_id,record_key,company,begins,ends,fact.is_day);
  ELSE
    UPDATE platform.time_entry_heads SET revision=fact.revision,state=fact.state,started_at=begins,ended_at=ends
      WHERE (tenant_id,environment_id,entry_id)=(t,e,fact.entry_id); END IF;
  -- HAPPENED-1: a running clock that this ends has been clocked out, once.
  IF head.state='open' THEN PERFORM north_star_internal.time_emit_clock_fact(fact,storage); END IF;
  SELECT display_name INTO person_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,subject);
  result := jsonb_build_object('entryId',fact.entry_id,'revision',fact.revision,'state',fact.state,'startedAt',fact.started_at,
    'endedAt',fact.ended_at,'seconds',fact.seconds,'workDay',fact.work_day,'personName',person_name);
  RETURN north_star_internal.time_evidence(t,e,r,actor,action,key,input,receipt,fact.entry_id,fact.revision,at_now,
    jsonb_build_object('operation',act,'entryId',fact.entry_id,'revision',fact.revision,'state',fact.state),result); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.time_apply(
  r uuid,expected_fence bigint,action text,key uuid,input jsonb,actor jsonb,own boolean
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; binding jsonb; command text; rules jsonb; storage jsonb; spec jsonb; allowed text[];
  record_key uuid; company uuid; archived timestamptz; present boolean;
  prior platform.time_receipts; head platform.time_entry_heads; other platform.time_entry_heads;
  worker_entity text; worker_record uuid; at_now timestamptz; latest_end timestamptz;
  cal record; day date; entry uuid; next_rev integer; person_name text; receipt uuid := gen_random_uuid();
  fact platform.time_entry_revisions; result jsonb; link jsonb; owner uuid; day_clock boolean;
  day_op jsonb; job platform.time_entry_heads; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'timeClock.requiresReadCommitted'; END IF;
  IF principal IS NULL OR (actor->'executionPrincipal'->>'principalId')::uuid IS DISTINCT FROM principal
    OR (actor->>'requestId')::uuid IS DISTINCT FROM nullif(current_setting('north_star.request_id',true),'')::uuid
    OR key IS NULL OR jsonb_typeof(input) IS DISTINCT FROM 'object' OR own IS NULL
    THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF; BEGIN
    -- Only a person clocks in or out; never an automation, and never someone else.
    IF actor->'executionPrincipal'->>'kind' IS DISTINCT FROM 'HUMAN' THEN RAISE EXCEPTION 'timeClock.humanOnly'; END IF;
    PERFORM 1 FROM platform.active_release_pointers WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,expected_fence) FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.staleRelease'; END IF;
    IF own THEN
      -- Discovery only; the person's lock below re-reads the head.
      SELECT * INTO head FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,(input->>'entryId')::uuid);
      IF NOT FOUND OR head.principal_id <> principal THEN RAISE EXCEPTION 'timeClock.notYourEntry'; END IF;
      SELECT value INTO op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
        WHERE value->>'lifecycle'='active' AND value->'effect'->'capability'->>'targetId'='northstar.time:capability.entries'
          AND value->'timeClock'->>'bindingVersion'='time.entry/v1' AND value->'timeClock'->>'operation'='clockOut'
          AND value->'timeClock'->>'blockId'=head.block_id AND value->'timeClock'->>'entityId'=head.entity_id;
      IF op IS NULL THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
      action := op->>'operationId';
    ELSE
      SELECT value INTO op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
        WHERE value->>'operationId'=action AND value->>'lifecycle'='active'
          AND value->'effect'->'capability'->>'targetId'='northstar.time:capability.entries'
          AND value->'timeClock'->>'bindingVersion'='time.entry/v1';
      IF op IS NULL THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF; END IF;
    binding := op->'timeClock'; command := binding->>'operation';
    -- CLOCK-FIX-1: a person named for it puts recorded time right.
    IF command='correct' AND NOT own AND op->>'confirmation'='none' THEN
      RETURN north_star_internal.time_correct(t,e,r,principal,op,action,key,input,actor); END IF;
    IF command IS NULL OR command NOT IN ('clockIn','clockOut') OR op->>'confirmation' IS DISTINCT FROM 'none'
      THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
    storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
    -- Always declared; there is no rule in code (C23).
    rules := storage->'timeClockRules';
    IF rules IS NULL OR jsonb_typeof(rules) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'timeClock.rulesUndeclared'; END IF;
    IF rules->>'overlap' IS DISTINCT FROM 'refuse' THEN RAISE EXCEPTION 'timeClock.rulesUnsupported'; END IF;
    -- The closed input: clock instants are never client input (C1).
    allowed := CASE WHEN command='clockIn' THEN ARRAY['recordId']
      WHEN own THEN ARRAY['entryId','entryRevision','note'] ELSE ARRAY['recordId','entryId','entryRevision','note'] END;
    -- CLOCKS-1: the day that starts with the clock on a job names that clock, never an instant; and
    -- who ends the day says yes to ending the clock on a job too.
    IF binding ? 'startsWithJob' THEN allowed := allowed||'withJob'::text; END IF;
    IF binding ? 'jobAtEnd' THEN allowed := allowed||'jobToo'::text; END IF;
    IF EXISTS (SELECT FROM jsonb_object_keys(input) k WHERE NOT k = ANY(allowed))
      OR (NOT own AND jsonb_typeof(input->'recordId') IS DISTINCT FROM 'string')
      OR (input ? 'withJob' AND jsonb_typeof(input->'withJob') IS DISTINCT FROM 'string')
      OR (input ? 'jobToo' AND jsonb_typeof(input->'jobToo') IS DISTINCT FROM 'boolean')
      OR (command='clockOut' AND (jsonb_typeof(input->'entryId') IS DISTINCT FROM 'string'
        OR jsonb_typeof(input->'entryRevision') IS DISTINCT FROM 'number'
        OR (input->>'entryRevision')::numeric <> trunc((input->>'entryRevision')::numeric)
        OR (input->>'entryRevision')::numeric NOT BETWEEN 1 AND 2147483647
        OR (input ? 'note' AND jsonb_typeof(input->'note') NOT IN ('string','null'))
        OR char_length(input->>'note') NOT BETWEEN 1 AND 200))
      THEN RAISE EXCEPTION 'timeClock.inputRefused'; END IF;
    IF NOT own THEN record_key := (input->>'recordId')::uuid; END IF;
    -- A2: the request key is locked first, and the receipt is looked up only after
    -- the policy and permission steps below (booking_apply's order), so a double
    -- tap waits for the first and then replays its receipt, and a revoked
    -- permission is refused even on a retry.
    PERFORM pg_advisory_xact_lock(hashtextextended('time:'||t::text||e::text||key::text,0));
    IF command='clockIn' THEN
      -- The company is the record's own (legal_entity_id), read under lock and frozen (door 11).
      SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
        WHERE value->>'entityId'=binding->>'entityId' AND value->>'lifecycle'='active';
      IF spec IS NULL OR spec->>'physicalTableName' !~ '^[a-z_][a-z0-9_]{0,62}$' THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
      EXECUTE format('SELECT %s,archived_at,true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR SHARE',
        CASE WHEN spec ? 'legalEntity' THEN 'legal_entity_id' ELSE 'NULL::uuid' END,spec->>'physicalTableName')
        INTO company,archived,present USING t,e,record_key;
      IF present IS DISTINCT FROM true THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
      -- BATCH-263: of a line its record too, in the same mode, and after the line (ADR-0094
      -- point 9). Closing that record then comes before this clock or after it, never beside it.
      SELECT value INTO link FROM jsonb_array_elements(coalesce(storage->'relations','[]'))
        WHERE value->>'sourceEntityId'=binding->>'entityId' AND value->>'ownership'='parentScopedChild';
      IF link IS NOT NULL THEN
        EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
          link#>>'{relationColumn,physicalName}',spec->>'physicalTableName') INTO owner USING t,e,record_key;
        SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=link->>'targetEntityId';
        EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR SHARE',
          spec->>'physicalTableName') USING t,e,owner; END IF; END IF;
    -- A2: the policy epoch and the actor's policy version, then clock in's
    -- operation and record-read permissions in the record's company. Clock out of
    -- one's own entry needs neither (§6.4): the person can always stop their clock.
    IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)::text
      THEN RAISE EXCEPTION 'timeClock.stalePolicy'; END IF;
    IF command='clockIn' AND (
      NOT north_star_internal.time_holds(t,e,principal,company,op->>'permissionId',binding->>'entityId',coalesce(op->'excludedRoleKeys','[]'))
      OR NOT north_star_internal.time_holds(t,e,principal,company,binding->>'recordReadPermission',binding->>'entityId'))
      THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
    SELECT * INTO prior FROM platform.time_receipts WHERE (tenant_id,environment_id,request_key)=(t,e,key);
    IF FOUND THEN
      IF (prior.actor_id,prior.operation_id,prior.input,prior.release_id) IS DISTINCT FROM (principal,action,input,r)
        THEN RAISE EXCEPTION 'timeClock.requestKeyConflict'; END IF;
      RETURN prior.result; END IF;
    -- A replay of a first success is answered above even if the record was archived since.
    IF command='clockIn' AND archived IS NOT NULL THEN RAISE EXCEPTION 'timeClock.recordArchived'; END IF;
    -- CLOCK-FIX-1: a clock starts only at the stages the owner chose. Read here, under the
    -- locks taken above, so a move of the record comes before this clock or after it.
    IF command='clockIn' AND NOT north_star_internal.time_stage_allows(t,e,storage,binding,link,record_key,owner)
      THEN RAISE EXCEPTION 'timeClock.stageNotAllowed'; END IF;
    IF command='clockIn' THEN
      -- The person is the session principal; the worker is the one linked now (C7).
      SELECT l.entity_id,l.record_id INTO worker_entity,worker_record FROM platform.staff_linked_record() l;
      IF worker_record IS NULL THEN RAISE EXCEPTION 'worker.notLinked'; END IF; END IF;
    -- One lock per person, across every record and company (C2).
    INSERT INTO platform.time_clock_people VALUES (t,e,principal) ON CONFLICT DO NOTHING;
    PERFORM 1 FROM platform.time_clock_people WHERE (tenant_id,environment_id,principal_id)=(t,e,principal) FOR UPDATE;
    day_clock := coalesce((binding->>'day')::boolean,false);
    IF command='clockIn' THEN
      SELECT * INTO other FROM platform.time_entry_heads
        WHERE (tenant_id,environment_id,principal_id,state)=(t,e,principal,'open') AND entity_id=binding->>'entityId' AND record_id=record_key LIMIT 1;
      IF FOUND THEN RETURN jsonb_build_object('refused','timeClock.alreadyHere','entryId',other.entry_id,'startedAt',other.started_at); END IF;
      SELECT * INTO other FROM platform.time_entry_heads
        -- CLOCK-FIX-1: a day and a job run side by side; two days or two jobs never.
        WHERE (tenant_id,environment_id,principal_id,state)=(t,e,principal,'open') AND is_day=day_clock ORDER BY started_at LIMIT 1;
      IF FOUND THEN RETURN jsonb_build_object('refused','timeClock.alreadyClockedIn','entryId',other.entry_id,
        'entityId',other.entity_id,'recordId',other.record_id,'startedAt',other.started_at); END IF;
      -- CLOCKS-1: where the day starts with the first job, a day left running past the owner's own
      -- length is asked about first: this job would else belong to the day before.
      day_op := north_star_internal.time_day_operation(t,e,r,'clockIn');
      IF day_op IS NOT NULL AND NOT day_clock THEN
        SELECT * INTO other FROM platform.time_entry_heads
          WHERE (tenant_id,environment_id,principal_id,state)=(t,e,principal,'open') AND is_day
            AND north_star_internal.time_now()-started_at>make_interval(hours=>(rules->>'flagOpenAfterHours')::integer) LIMIT 1;
        IF FOUND THEN RETURN jsonb_build_object('refused','timeClock.dayLeftOpen','entryId',other.entry_id,
          'entityId',other.entity_id,'recordId',other.record_id,'startedAt',other.started_at); END IF; END IF;
      -- The host clock may step back: never start before the person's last end (C11).
      -- The clock is read once, under the person's lock, after the checks.
      SELECT max(ended_at) INTO latest_end FROM platform.time_entry_heads
        WHERE (tenant_id,environment_id,principal_id)=(t,e,principal) AND is_day=day_clock AND state<>'void';
      at_now := greatest(date_trunc('second',north_star_internal.time_now()),latest_end);
      -- CLOCKS-1: the same moment as the person's own clock on a job that runs now.
      IF input ? 'withJob' THEN
        SELECT * INTO job FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,(input->>'withJob')::uuid)
          AND principal_id=principal AND state='open' AND NOT is_day;
        IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.inputRefused'; END IF;
        IF job.started_at<latest_end THEN RETURN jsonb_build_object('refused','timeClock.dayStarted'); END IF;
        at_now := job.started_at; END IF;
      SELECT * INTO cal FROM north_star_internal.business_calendar_at(t,e,company,at_now);
      IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.calendarUndeclared'; END IF;
      day := north_star_internal.business_day_of(cal.time_zone,cal.business_day_boundary,at_now);
      IF input ? 'withJob' AND north_star_internal.time_day_known(t,e,principal,day)
        THEN RETURN jsonb_build_object('refused','timeClock.dayStarted'); END IF;
      entry := gen_random_uuid(); next_rev := 1;
      INSERT INTO platform.time_entry_revisions (tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
        started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,recorded_at,
        note,release_id,request_key,invocation_id,is_day)
        VALUES (t,e,entry,1,binding->>'blockId',company,binding->>'entityId',record_key,
        principal,worker_entity,worker_record,at_now,NULL,NULL,day,cal.calendar_id,cal.version,'open','clockIn','clock',NULL,
        principal,at_now,NULL,r,key,receipt,day_clock) RETURNING * INTO STRICT fact;
      INSERT INTO platform.time_entry_heads VALUES (t,e,entry,1,'open',principal,binding->>'blockId',binding->>'entityId',
        record_key,company,at_now,NULL,day_clock);
    ELSE
      SELECT * INTO head FROM platform.time_entry_heads WHERE (tenant_id,environment_id,entry_id)=(t,e,(input->>'entryId')::uuid);
      -- Only the entry's own person closes it (C3), only on its record and block (C18).
      IF NOT FOUND OR head.principal_id IS DISTINCT FROM principal THEN RAISE EXCEPTION 'timeClock.notYourEntry'; END IF;
      IF head.block_id IS DISTINCT FROM binding->>'blockId' OR head.entity_id IS DISTINCT FROM binding->>'entityId'
        OR (NOT own AND head.record_id IS DISTINCT FROM record_key) THEN RAISE EXCEPTION 'timeClock.notThisRecord'; END IF;
      IF head.state<>'open' THEN RETURN jsonb_build_object('refused','timeClock.alreadyClockedOut','entryId',head.entry_id,'endedAt',head.ended_at); END IF;
      IF head.revision<>(input->>'entryRevision')::integer THEN
        RETURN jsonb_build_object('refused','timeClock.entryChanged','entryId',head.entry_id); END IF;
      SELECT * INTO STRICT fact FROM platform.time_entry_revisions WHERE (tenant_id,environment_id,entry_id,revision)=(t,e,head.entry_id,head.revision);
      -- A duration is never negative, whatever the host clock did (C11).
      at_now := greatest(date_trunc('second',north_star_internal.time_now()),fact.started_at);
      -- CLOCKS-1: the day takes the clock on a job with it, as the owner chose, at one moment and
      -- under this person's lock; or it asks, and nothing ends until they say so.
      IF binding ? 'jobAtEnd' THEN
        SELECT * INTO job FROM platform.time_entry_heads
          WHERE (tenant_id,environment_id,principal_id,state)=(t,e,principal,'open') AND NOT is_day;
        IF FOUND THEN
          IF binding->>'jobAtEnd'<>'ends' AND NOT coalesce((input->>'jobToo')::boolean,false) THEN
            RETURN jsonb_build_object('refused','timeClock.jobRunning','entryId',job.entry_id,
              'entityId',job.entity_id,'recordId',job.record_id,'startedAt',job.started_at); END IF;
          at_now := greatest(at_now,job.started_at);
          PERFORM north_star_internal.time_end_job(t,e,r,principal,job,at_now,key,action,actor,storage); END IF; END IF;
      entry := head.entry_id; next_rev := head.revision+1;
      INSERT INTO platform.time_entry_revisions (tenant_id,environment_id,entry_id,revision,block_id,company_id,entity_id,record_id,principal_id,worker_entity_id,worker_record_id,
        started_at,ended_at,seconds,work_day,calendar_id,calendar_version,state,cause,start_source,end_source,actor_principal_id,recorded_at,
        note,release_id,request_key,invocation_id,is_day)
        VALUES (t,e,entry,next_rev,fact.block_id,fact.company_id,fact.entity_id,fact.record_id,
        fact.principal_id,fact.worker_entity_id,fact.worker_record_id,fact.started_at,at_now,extract(epoch FROM at_now-fact.started_at)::bigint,
        fact.work_day,fact.calendar_id,fact.calendar_version,'closed','clockOut','clock','clock',principal,at_now,
        nullif(input->>'note',''),r,key,receipt,fact.is_day) RETURNING * INTO STRICT fact;
      UPDATE platform.time_entry_heads SET revision=next_rev,state='closed',ended_at=at_now
        WHERE (tenant_id,environment_id,entry_id)=(t,e,entry); END IF;
    -- HAPPENED-1: said here, once per written revision, under this write's own receipt.
    PERFORM north_star_internal.time_emit_clock_fact(fact,storage);
    SELECT display_name INTO person_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,principal);
    -- The reply names the person the server resolved and nothing read from the record.
    result := jsonb_build_object('entryId',fact.entry_id,'revision',fact.revision,'state',fact.state,'startedAt',fact.started_at,
      'endedAt',fact.ended_at,'seconds',fact.seconds,'workDay',fact.work_day,'personName',person_name);
    RETURN north_star_internal.time_evidence(t,e,r,actor,action,key,input,receipt,fact.entry_id,fact.revision,at_now,
      jsonb_build_object('operation',command,'entryId',fact.entry_id,'revision',fact.revision,'state',fact.state),result);
  EXCEPTION
    WHEN unique_violation THEN IF SQLERRM LIKE '%time_entry_open_here%' THEN RETURN jsonb_build_object('refused','timeClock.alreadyHere'); END IF; RAISE;
    WHEN raise_exception THEN IF SQLERRM LIKE 'timeClock.%' OR SQLERRM IN ('worker.notLinked','worker.notLinkedAt') THEN
      IF SQLERRM IN ('timeClock.evidenceMismatch','timeClock.historyImmutable') THEN RAISE; END IF;
      RETURN jsonb_build_object('refused',SQLERRM); END IF; RAISE; END;
EXCEPTION WHEN no_data_found OR too_many_rows OR invalid_text_representation THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END $$;
