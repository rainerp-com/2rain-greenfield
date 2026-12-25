-- CLOCK-FIX-1 (docs/execution/packets/CLOCK-FIX-1.md): recorded time put right by a person named for
-- it; at which stages a clock may start; a day clock beside the job clock.
--
-- 1. Corrections. A correction, an added entry and a removal are each a new revision with a reason;
--    no earlier revision is changed or erased. A removed entry keeps its start and no length, so a
--    sum that forgets to look at its state still adds nothing for it. Only the holder of the block's
--    own "Correct ... time" may write one: it is given by name, and the owner's seat is not a name.
-- 2. Stages. Customize writes them into the binding of Clock in alone. A binding without them is
--    answered as before. Clock out never comes here.
-- 3. The day. An entry of a block marked `day` is a day: a person has one open day and one open job
--    at most, and only entries of the same sort meet each other.
--
-- 4. A merge of two customers asks what of clocked time is still due. A credit for corrected time
--    waits inside a set, as the other parts that no form writes.
--
-- No table is added. Two functions the application's own login may call are: the corrections of one
-- record, to whoever may see its time, and whether the time a draft bill billed still stands.

ALTER TABLE platform.time_entry_revisions
  DROP CONSTRAINT time_entry_revisions_state_check, DROP CONSTRAINT time_entry_revisions_cause_check,
  DROP CONSTRAINT time_entry_revisions_start_source_check, DROP CONSTRAINT time_entry_revisions_end_source_check,
  ADD COLUMN is_day boolean NOT NULL DEFAULT false,
  ADD COLUMN reason text;
ALTER TABLE platform.time_entry_revisions
  ADD CONSTRAINT time_entry_revisions_state_check CHECK (state IN ('open','closed','void')),
  ADD CONSTRAINT time_entry_revisions_cause_check CHECK (cause IN ('clockIn','clockOut','correct','add','void')),
  ADD CONSTRAINT time_entry_revisions_start_source_check CHECK (start_source IN ('clock','stated')),
  ADD CONSTRAINT time_entry_revisions_end_source_check CHECK (end_source IS NULL OR end_source IN ('clock','stated')),
  -- Who puts time right says why; a clock says nothing.
  ADD CONSTRAINT time_entry_revisions_reason_check CHECK (
    (cause IN ('correct','add','void')) = (reason IS NOT NULL) AND (reason IS NULL OR char_length(reason) BETWEEN 1 AND 200)),
  ADD CONSTRAINT time_entry_revisions_void_check CHECK (
    (state='void') = (cause='void') AND (state<>'void' OR seconds=0)),
  -- A person's word is marked as one wherever it is an instant.
  ADD CONSTRAINT time_entry_revisions_stated_check CHECK (
    cause IN ('correct','add','void') OR (start_source='clock' AND coalesce(end_source,'clock')='clock'));
ALTER TABLE platform.time_entry_heads ADD COLUMN is_day boolean NOT NULL DEFAULT false;

CREATE FUNCTION north_star_internal.time_stage_allows(
  t uuid,e uuid,storage jsonb,binding jsonb,link jsonb,record_key uuid,owner uuid
) RETURNS boolean LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE rule jsonb; spec jsonb; col text; at_record uuid; stage text; BEGIN
  FOR rule IN SELECT value FROM jsonb_array_elements(coalesce(binding->'stages','[]')) LOOP
    IF rule->>'entityId'=binding->>'entityId' THEN at_record := record_key;
    ELSIF rule->>'entityId'=link->>'targetEntityId' THEN at_record := owner;
    -- A rule this function cannot ask is never passed over.
    ELSE RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
    SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=rule->>'entityId';
    SELECT value->>'physicalName' INTO col FROM jsonb_array_elements(coalesce(spec->'columns','[]'))
      WHERE value->>'canonicalFieldId'=rule->>'stateFieldId';
    IF col IS NULL THEN
      SELECT value->>'physicalName' INTO col FROM jsonb_array_elements(coalesce(spec->'derivedStateFields','[]'))
        WHERE value->>'fieldId'=rule->>'stateFieldId'; END IF;
    IF col IS NULL THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
    EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR SHARE',
      col,spec->>'physicalTableName') INTO stage USING t,e,at_record;
    IF stage IS NULL OR NOT rule->'stateIds' ? stage THEN RETURN false; END IF; END LOOP;
  RETURN true; END $$;
REVOKE ALL ON FUNCTION north_star_internal.time_stage_allows(uuid,uuid,jsonb,jsonb,jsonb,uuid,uuid) FROM PUBLIC;

-- A wall-clock minute a person typed, as an instant of the company's zone. `was`: the instant recorded
-- until now; the same minute keeps it to the second. An hour that does not exist that night is
-- refused, and one that comes twice: nobody can tell which was meant.
CREATE FUNCTION north_star_internal.time_stated(typed text,zone text,was timestamptz) RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE wall timestamp; found timestamptz; BEGIN
  IF coalesce(typed,'') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2})?$' OR NOT pg_input_is_valid(typed,'timestamp')
    THEN RAISE EXCEPTION 'timeClock.statedTimeInvalid'; END IF;
  wall := date_trunc('minute',typed::timestamp);
  IF was IS NOT NULL AND date_trunc('minute',was AT TIME ZONE zone)=wall THEN RETURN was; END IF;
  found := wall AT TIME ZONE zone;
  IF found AT TIME ZONE zone<>wall THEN RAISE EXCEPTION 'timeClock.statedTimeInvalid'; END IF;
  IF EXISTS (SELECT FROM unnest(ARRAY[interval '30 minutes',interval '1 hour',interval '2 hours']) step
      WHERE (found+step) AT TIME ZONE zone=wall OR (found-step) AT TIME ZONE zone=wall)
    THEN RAISE EXCEPTION 'timeClock.statedTimeTwice'; END IF;
  RETURN found; END $$;
REVOKE ALL ON FUNCTION north_star_internal.time_stated(text,text,timestamptz) FROM PUBLIC;

-- The one writer of corrections, called by time_apply after it pinned the release and the operation.
-- Its order is time_apply's: the closed input, the request key, the record, the policy epoch and the
-- rights in the record's company, the receipt, the person, then the decision.
CREATE FUNCTION north_star_internal.time_correct(
  t uuid,e uuid,r uuid,principal uuid,op jsonb,action text,key uuid,input jsonb,actor jsonb
) RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  binding jsonb := op->'timeClock'; act text := input->>'act'; allowed text[]; storage jsonb; spec jsonb;
  record_key uuid; company uuid; archived timestamptz; present boolean; prior platform.time_receipts;
  head platform.time_entry_heads; was platform.time_entry_revisions; fact platform.time_entry_revisions;
  subject uuid; worker_entity text; worker_record uuid; cal record; zone text; at_now timestamptz; begins timestamptz; ends timestamptz;
  day date; closed_day date; person_name text; receipt uuid := gen_random_uuid(); other platform.time_entry_heads; result jsonb; BEGIN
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
REVOKE ALL ON FUNCTION north_star_internal.time_correct(uuid,uuid,uuid,uuid,jsonb,text,uuid,jsonb,jsonb) FROM PUBLIC;

-- What was put right on one record, every revision of each such entry, to whoever may see its time:
-- the gate of time_entries_for_record and its record and company, nothing else. With it the zone in
-- which added time is read now, so the page can name it.
CREATE FUNCTION platform.time_corrections_for_record(r uuid,permission text,entity text,record uuid,company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; BEGIN
  IF p IS NULL OR r IS NULL OR NOT north_star_internal.time_holds(t,e,p,company,permission,entity) THEN RAISE EXCEPTION 'timeClock.readRefused'; END IF;
  RETURN jsonb_build_object('zone',(SELECT cal.time_zone FROM north_star_internal.business_calendar_at(t,e,company,north_star_internal.time_now()) cal),
    'corrected',coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',h.entry_id,'removed',h.state='void','personName',a.display_name,
      'revisions',(SELECT jsonb_agg(jsonb_build_object('revision',v.revision,'cause',v.cause,'startedAt',v.started_at,'endedAt',v.ended_at,
            'seconds',v.seconds,'reason',v.reason,'by',w.display_name,'at',v.recorded_at,'zone',c.time_zone) ORDER BY v.revision)
          FROM platform.time_entry_revisions v
          JOIN platform.staff_accounts w ON (w.tenant_id,w.environment_id,w.principal_id)=(v.tenant_id,v.environment_id,v.actor_principal_id)
          LEFT JOIN platform.business_calendar_versions c ON (c.calendar_id,c.version)=(v.calendar_id,v.calendar_version)
         WHERE (v.tenant_id,v.environment_id,v.entry_id)=(t,e,h.entry_id))) ORDER BY h.started_at,h.entry_id)
    FROM platform.time_entry_heads h
    JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(h.tenant_id,h.environment_id,h.principal_id)
    WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=(t,e,entity,record) AND h.company_id IS NOT DISTINCT FROM company
      AND EXISTS (SELECT FROM platform.time_entry_revisions x WHERE (x.tenant_id,x.environment_id,x.entry_id)=(t,e,h.entry_id)
        AND x.cause IN ('correct','add','void'))),'[]'::jsonb)); END $$;
REVOKE ALL ON FUNCTION platform.time_corrections_for_record(uuid,text,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.time_corrections_for_record(uuid,text,text,uuid,uuid) TO north_star_runtime;

-- Which of these billed entries are no longer what was billed: {entry: revision} in, entry IDs out.
-- The rows stay locked to the end of the transaction, so an Issue that asked comes before a
-- correction or after it. It tells no time and no person.
CREATE FUNCTION platform.time_entries_moved(billed jsonb) RETURNS text[]
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF t IS NULL OR e IS NULL OR jsonb_typeof(billed) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF;
  PERFORM 1 FROM platform.time_entry_heads h WHERE (h.tenant_id,h.environment_id)=(t,e)
    AND h.entry_id IN (SELECT k::uuid FROM jsonb_object_keys(billed) k) ORDER BY h.entry_id FOR SHARE;
  RETURN coalesce((SELECT array_agg(b.key ORDER BY b.key) FROM jsonb_each_text(billed) b
    WHERE NOT EXISTS (SELECT FROM platform.time_entry_heads h WHERE (h.tenant_id,h.environment_id,h.entry_id)=(t,e,b.key::uuid)
      AND h.revision::text=b.value)),'{}'); END $$;
REVOKE ALL ON FUNCTION platform.time_entries_moved(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.time_entries_moved(jsonb) TO north_star_runtime;

-- 0228's body whole: a removed entry is in no list; a corrected or added one says so, and since when.
CREATE OR REPLACE FUNCTION platform.time_entries_for_record(r uuid,permission text,entity text,record uuid,company uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; rules jsonb; at_now timestamptz; limit_s bigint; BEGIN
  IF p IS NULL OR NOT north_star_internal.time_holds(t,e,p,company,permission,entity) THEN RAISE EXCEPTION 'timeClock.readRefused'; END IF;
  rules := north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'timeClockRules';
  IF rules IS NULL THEN RAISE EXCEPTION 'timeClock.rulesUndeclared'; END IF;
  limit_s := (rules->>'flagOpenAfterHours')::bigint*3600; at_now := north_star_internal.time_now();
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',v.entry_id,'revision',v.revision,'state',v.state,
      'principalId',v.principal_id,'personName',a.display_name,'workerEntityId',v.worker_entity_id,'workerRecordId',v.worker_record_id,
      'workDay',v.work_day,'zone',c.time_zone,'startedAt',v.started_at,'endedAt',v.ended_at,'seconds',v.seconds,
      'startSource',v.start_source,'endSource',v.end_source,'note',v.note,
      'marks',CASE WHEN v.state='open' AND extract(epoch FROM at_now-v.started_at)>limit_s THEN jsonb_build_array('Open too long')
        WHEN v.state='closed' AND v.end_source='clock' AND v.seconds>limit_s THEN
          jsonb_build_array(format('Closed after %s h %s min',v.seconds/3600,(v.seconds%3600)/60))
        ELSE '[]'::jsonb END || CASE v.cause WHEN 'correct' THEN '["Corrected"]'::jsonb WHEN 'add' THEN '["Added"]'::jsonb ELSE '[]'::jsonb END)
        || CASE WHEN v.cause IN ('correct','add') THEN jsonb_build_object('statedAt',v.recorded_at) ELSE '{}'::jsonb END
      ORDER BY v.started_at,v.entry_id)
    FROM platform.time_entry_heads h
    JOIN platform.time_entry_revisions v USING (tenant_id,environment_id,entry_id,revision)
    JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(v.tenant_id,v.environment_id,v.principal_id)
    LEFT JOIN platform.business_calendar_versions c ON (c.calendar_id,c.version)=(v.calendar_id,v.calendar_version)
    WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=(t,e,entity,record)
      AND h.company_id IS NOT DISTINCT FROM company AND h.state<>'void'),'[]'::jsonb); END $$;

-- 0228's body whole: a removed entry is none of the latest; an open one says whether it is a day.
CREATE OR REPLACE FUNCTION platform.time_my_open_entries(r uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid; rules jsonb; at_now timestamptz; BEGIN
  IF p IS NULL THEN RETURN NULL; END IF;
  rules := north_star_internal.booking_projection(t,e,r,'storageTargetPayload')->'timeClockRules';
  at_now := north_star_internal.time_now();
  RETURN jsonb_build_object(
    'name',(SELECT display_name FROM platform.staff_accounts WHERE (tenant_id,environment_id,principal_id)=(t,e,p)),
    'flagOpenAfterHours',(rules->>'flagOpenAfterHours')::integer,'now',at_now,
    'entries',coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',h.entry_id,'revision',h.revision,'entityId',h.entity_id,
        'recordId',h.record_id,'blockId',h.block_id,'companyId',h.company_id,'day',h.is_day,'startedAt',h.started_at,'zone',c.time_zone,
        'stale',rules IS NOT NULL AND at_now-h.started_at > make_interval(hours=>(rules->>'flagOpenAfterHours')::integer))
        ORDER BY h.started_at,h.entry_id)
      FROM platform.time_entry_heads h
      JOIN platform.time_entry_revisions v ON (v.tenant_id,v.environment_id,v.entry_id,v.revision)=(h.tenant_id,h.environment_id,h.entry_id,h.revision)
      LEFT JOIN platform.business_calendar_versions c ON (c.calendar_id,c.version)=(v.calendar_id,v.calendar_version)
      WHERE (h.tenant_id,h.environment_id,h.principal_id,h.state)=(t,e,p,'open')),'[]'::jsonb),
    'recent',coalesce((SELECT jsonb_agg(jsonb_build_object('entryId',m.entry_id,'entityId',m.entity_id,
        'recordId',m.record_id,'companyId',m.company_id,'day',m.is_day,'startedAt',m.started_at,'endedAt',m.ended_at)
        ORDER BY m.started_at DESC,m.entry_id)
      FROM (SELECT o.entry_id,o.entity_id,o.record_id,o.company_id,o.started_at,o.ended_at,o.is_day FROM platform.time_entry_heads o
        WHERE (o.tenant_id,o.environment_id,o.principal_id)=(t,e,p) AND o.state<>'void'
        ORDER BY o.started_at DESC,o.entry_id LIMIT 41) m),'[]'::jsonb)); END $$;

-- 0271's body whole, with the blocks marked CLOCK-FIX-1. CREATE OR REPLACE keeps the grants:
-- nobody may call it directly.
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
  fact platform.time_entry_revisions; result jsonb; link jsonb; owner uuid; day_clock boolean; BEGIN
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
    IF EXISTS (SELECT FROM jsonb_object_keys(input) k WHERE NOT k = ANY(allowed))
      OR (NOT own AND jsonb_typeof(input->'recordId') IS DISTINCT FROM 'string')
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
      -- The host clock may step back: never start before the person's last end (C11).
      -- The clock is read once, under the person's lock, after the checks.
      SELECT max(ended_at) INTO latest_end FROM platform.time_entry_heads
        WHERE (tenant_id,environment_id,principal_id)=(t,e,principal) AND is_day=day_clock AND state<>'void';
      at_now := greatest(date_trunc('second',north_star_internal.time_now()),latest_end);
      SELECT * INTO cal FROM north_star_internal.business_calendar_at(t,e,company,at_now);
      IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.calendarUndeclared'; END IF;
      day := north_star_internal.business_day_of(cal.time_zone,cal.business_day_boundary,at_now);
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

-- What the billing button of a record would still bill of time that was invoiced: what the time
-- costs now, at the rate and the rounding it was billed at, less what stands on live issued lines,
-- plus what the button's issued credits gave back (settleTime in time-corrected.ts, the same sums;
-- half a cent goes to the even one, as billableCents). The lines of the same time are the one that
-- billed it first and those that billed a difference to it (`corrects`). Lines that keep no rate
-- are only named by the button. A difference is billed to the customer and in the currency it was
-- invoiced in, so one the record no longer names is not the button's to bill. `since`: only time
-- that ended before then is billed.
CREATE FUNCTION north_star_internal.time_still_due(entity text,record uuid,party uuid,money text,since timestamptz) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH lines AS MATERIALIZED (SELECT s.line_id,s.supply_key,s.counterparty_id,s.currency,s.sources->0 AS source
      FROM platform.open_item_supplied_lines s
      WHERE (s.tenant_id,s.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
        AND s.issued_at IS NOT NULL AND s.released_at IS NULL AND s.supplier='northstar.docgen:capability.generate'
        AND s.sources @> jsonb_build_array(jsonb_build_object('entityId',entity,'recordId',record::text))
    ), billed AS (SELECT coalesce(l.source->>'corrects',l.line_id::text) AS base,l.*,
        (l.source->>'cents')::numeric-coalesce((SELECT sum((b.source->>'cents')::numeric) FROM lines b
          WHERE starts_with(b.supply_key,'["$timeback",') AND b.source->>'corrects'=l.line_id::text),0) AS stands
      FROM lines l WHERE starts_with(l.supply_key,'["$time",') AND l.source ? 'rate' AND l.source ? 'rounding' AND l.source ? 'cents'
    ), chains AS (SELECT base,sum(stands) AS stands,min(source->>'rate')::numeric AS rate,min(source->>'rounding') AS rounding
      FROM billed GROUP BY base HAVING bool_and(counterparty_id=party AND currency=money)
    ), entries AS (SELECT b.base,k.key::uuid AS entry,max((k.value->>'revision')::integer) AS revision
      FROM billed b CROSS JOIN LATERAL jsonb_each(b.source->'entries') k GROUP BY 1,2
    ), now AS (SELECT c.base,c.stands,c.rate,sum(CASE c.rounding WHEN 'exact' THEN t.seconds ELSE ceil(t.seconds/900)*900 END)*c.rate*100 AS owed,
        coalesce(bool_or(h.revision<>x.revision AND h.state<>'void' AND floor(extract(epoch FROM h.ended_at))>=floor(extract(epoch FROM since))),false) AS late
      FROM chains c JOIN entries x USING (base)
      LEFT JOIN platform.time_entry_heads h ON (h.tenant_id,h.environment_id,h.entry_id,h.entity_id,h.record_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),x.entry,entity,record)
      CROSS JOIN LATERAL (SELECT coalesce(extract(epoch FROM h.ended_at-h.started_at),0) AS seconds) t
      GROUP BY c.base,c.stands,c.rate
    ) SELECT EXISTS (SELECT FROM now CROSS JOIN LATERAL (SELECT div(owed,3600) AS whole,owed-div(owed,3600)*3600 AS rest) d
      WHERE NOT now.late AND d.whole+CASE WHEN d.rest*2>3600 OR (d.rest*2=3600 AND d.whole%2=1) THEN 1 ELSE 0 END>now.stands)
$$;
REVOKE ALL ON FUNCTION north_star_internal.time_still_due(text,uuid,uuid,text,timestamptz) FROM PUBLIC;

-- 0290's body whole: a finished record that names the duplicate is asked what of its time is still
-- due, not only whether an issued line names it. CREATE OR REPLACE keeps the grants.
CREATE OR REPLACE FUNCTION north_star_internal.require_record_archivable(entity text,record uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE names jsonb:=nullif(current_setting('north_star.merging_names',true),'')::jsonb; busy jsonb; BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  -- Which of the finished records that name the duplicate, or of their lines, still has a unit out,
  -- a booking, a running clock, a live customer link, clocked time not billed yet or goods the
  -- supplier still has to credit: a stage never says that. All in one answer.
  IF names IS NOT NULL THEN
    WITH n AS MATERIALIZED (SELECT DISTINCT x.e,x.r,x.t FROM jsonb_to_recordset(names) x(e text,r uuid,t jsonb)), live AS (
      SELECT f.state,o.entity_id AS e,o.record_id AS r FROM platform.booking_commitments f
        JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
          AND f.state IN ('hold','confirmed','inUse')
      UNION ALL SELECT f.state,d.entity_id,d.record_id FROM platform.booking_commitments f
        JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id)=(f.tenant_id,f.environment_id)
          AND d.resource_key IN (f.resource_key,f.assigned_unit_key)
        WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
          AND f.state IN ('hold','confirmed','inUse')
    ), hits AS (
      SELECT n.e,n.r,CASE WHEN live.state='inUse' THEN 1 ELSE 2 END AS rank FROM n JOIN live USING (e,r)
      UNION ALL SELECT n.e,n.r,3 FROM n JOIN platform.time_entry_heads h ON (h.entity_id,h.record_id)=(n.e,n.r)
        WHERE (h.tenant_id,h.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND h.ended_at IS NULL
      -- As contact_open_link_count (0140): a link of an older release no longer opens.
      UNION ALL SELECT n.e,n.r,4 FROM n JOIN platform.contact_grants g ON (g.entity_id,g.record_id)=(n.e,n.r)
        JOIN platform.active_release_pointers p USING (tenant_id,environment_id,release_id,fence)
        JOIN platform.contact_realms m USING (tenant_id,environment_id,restore_generation)
        JOIN platform.contact_accounts a USING (tenant_id,environment_id,company_id,account_id,generation)
        WHERE (g.tenant_id,g.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
      -- `t`: a button of this release bills the time of the record at its present stage. An ended entry
      -- stays open until an issued line holds it. Where only approved time is billed, one that ended
      -- after the record's present approval never is; an approval its history does not show is unknown.
      UNION ALL SELECT n.e,n.r,5 FROM n
        LEFT JOIN LATERAL (SELECT min(a.at) FILTER (WHERE a.rev>coalesce(a.before,0)) AS since
          FROM (SELECT d.recorded_at AS at,d.revision AS rev,
              max(d.revision) FILTER (WHERE NOT n.t->'approved' ? (c#>>'{newState,value}')) OVER () AS before
            FROM platform.trust_business_change_documents d CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
            WHERE (d.tenant_id,d.environment_id,d.record_type,d.record_id)=
                (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),n.e,n.r::text)
              AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=n.t->>'field' AND c#>>'{newState,value}' IS NOT NULL) a) entered ON true
        WHERE n.t IS NOT NULL AND EXISTS (SELECT FROM platform.time_entry_heads h
          WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
              (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),n.e,n.r)
            AND extract(epoch FROM h.ended_at-h.started_at)::bigint>0
            AND (NOT n.t ? 'approved' OR entered.since IS NULL
              OR floor(extract(epoch FROM h.ended_at))<floor(extract(epoch FROM entered.since)))
            AND NOT EXISTS (SELECT FROM platform.open_item_supplied_lines s
              WHERE (s.tenant_id,s.environment_id)=(h.tenant_id,h.environment_id) AND s.issued_at IS NOT NULL AND s.released_at IS NULL
                AND s.sources @> jsonb_build_array(jsonb_build_object('entityId',n.e,'recordId',n.r::text))
                AND s.sources#>'{0,entries}' ? h.entry_id::text))
          -- CLOCK-FIX-1: or something of invoiced time is due again, corrected or its invoice voided.
          OR n.t IS NOT NULL AND north_star_internal.time_still_due(n.e,n.r,(n.t->>'party')::uuid,n.t->>'currency',entered.since)
      -- Billed goods that went back: on the return, on the bill, on the arrival, on the part itself.
      UNION ALL SELECT n.e,n.r,6 FROM platform.stock_return_credits_due d
        JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id)
        JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=
          (d.tenant_id,d.environment_id,d.company_id,d.receipt_movement_id)
        JOIN platform.bill_clearing_claims b ON (b.tenant_id,b.environment_id,b.company_id,b.claim_id)=
          (d.tenant_id,d.environment_id,d.company_id,d.bill_claim_id)
        JOIN n ON n.r=m.item_id OR (n.e,n.r) IN ((m.source_entity_id,m.source_record_id),(o.source_entity_id,o.source_record_id),(b.entity_id,b.record_id))
        WHERE (d.tenant_id,d.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND d.quantity>coalesce((SELECT sum(u.quantity) FROM platform.stock_return_credit_uses u
            WHERE (u.tenant_id,u.environment_id,u.company_id,u.movement_id)=(d.tenant_id,d.environment_id,d.company_id,d.movement_id)),0)
      -- BOOKING-EDGES-1: a record that has another one, or that another one has.
      UNION ALL SELECT n.e,n.r,7 FROM n JOIN north_star_internal.record_holds_among((SELECT array_agg(n.r) FROM n)) h ON (h.entity_id,h.record_id)=(n.e,n.r)
    ) SELECT jsonb_agg(jsonb_build_object('r',h.r,'why',(ARRAY['out','booked','clock','link','time','credit','held'])[h.rank]))
      INTO busy FROM (SELECT DISTINCT hits.r,hits.rank FROM hits) h;
    IF busy IS NOT NULL THEN RAISE EXCEPTION 'merge.namedLive' USING DETAIL=busy::text; END IF; END IF;
  IF EXISTS (SELECT FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
      AND ((d.entity_id,d.record_id)=(entity,record) OR (o.entity_id,o.record_id)=(entity,record))
      AND f.state IN ('hold','confirmed','inUse')) THEN RAISE EXCEPTION 'booking.activeAllocation'; END IF;
  IF EXISTS (SELECT FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
    WHERE (u.tenant_id,u.environment_id,u.entity_id,u.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'booking.classMemberActive'; END IF;
  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;
  IF EXISTS (SELECT FROM platform.staff_record_links l WHERE (l.tenant_id,l.environment_id,l.entity_id,l.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND l.unlinked_at IS NULL)
    THEN RAISE EXCEPTION 'merge.staffLink'; END IF;
  IF EXISTS (SELECT FROM platform.time_entry_heads h WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND h.ended_at IS NULL)
    THEN RAISE EXCEPTION 'merge.runningClock'; END IF;
  IF EXISTS (SELECT FROM platform.contact_accounts a WHERE (a.tenant_id,a.environment_id,a.contact_type,a.contact_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'merge.contactAccount'; END IF;
  IF EXISTS (SELECT FROM platform.connection_links c WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'merge.connection'; END IF;
  IF EXISTS (SELECT FROM platform.billing_list_assignments b WHERE (b.tenant_id,b.environment_id,b.customer_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),record::text))
    THEN RAISE EXCEPTION 'merge.agreedPrices'; END IF;
  -- PRICE-KIND-1: prices for this item or group, or for this customer on one of them.
  IF EXISTS (SELECT FROM platform.billing_rate_tables b WHERE (b.tenant_id,b.environment_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND b.selector->>'kind' IN ('record','item','group','customerItem','customerGroup','listGroup')
      AND record::text IN (b.selector->>'recordId',b.selector->>'itemId',b.selector->>'groupId',b.selector->>'customerId'))
    THEN RAISE EXCEPTION 'merge.agreedPrices'; END IF;
  IF EXISTS (SELECT FROM platform.fixed_assets f WHERE (f.tenant_id,f.environment_id,f.entity_id,f.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND f.disposed_on IS NULL)
    THEN RAISE EXCEPTION 'merge.fixedAsset'; END IF;
  IF EXISTS (SELECT FROM north_star_internal.record_holds_among(ARRAY[record]) h WHERE (h.entity_id,h.record_id)=(entity,record))
    THEN RAISE EXCEPTION 'merge.held'; END IF; END $$;

-- 0301's body whole, with the credit for corrected time among the parts that no form writes; the
-- worker's list is `onNoForm` in staff-review-kinds.ts. CREATE OR REPLACE keeps the grants.
CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps')),
      ('approvalAmount',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").steps')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set. CLOCK-FIX-1: nor a credit for
    -- corrected time, which only "Correct time" writes.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || @.kind == "unusedTime" || @.kind == "correctedTime")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
