-- HAPPENED-1: the clock says that a person clocked in or out, as the engine
-- fact northstar.time:fact.clock-state. Number provisional.
--
-- time_apply is the only writer of time entries. It names the fact inside its
-- own transaction, under the invocation time_evidence writes next, so a
-- rolled back write leaves no fact and a fact without its receipt refuses the
-- commit (0077's deferred key). A replayed request returns the stored receipt
-- before it reaches the writes, so it names nothing twice; one fact per
-- (entry, revision) is also the key of the occurrences.
--
-- The fact carries the entry, the record the person clocked on, that record's
-- company (frozen on the entry) and the change. It names no person and no
-- time: an automation learns those only through the reads its owner gave it.
-- An entry on a record type without a company of its own names nothing;
-- admission refuses a trigger on such a type.

CREATE FUNCTION north_star_internal.time_emit_clock_fact(
  fact platform.time_entry_revisions, storage jsonb
) RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE spec jsonb; BEGIN
  IF fact.company_id IS NULL THEN RETURN; END IF;
  SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = fact.entity_id;
  IF spec IS NULL OR NOT spec ? 'legalEntity' THEN RETURN; END IF;
  PERFORM north_star_internal.engine_facts(
    fact.tenant_id, fact.environment_id, 'northstar.time:fact.clock-state', fact.invocation_id,
    spec->>'physicalTableName', coalesce(spec->'recordIdentity'->>'column', 'record_id'),
    fact.entity_id, fact.company_id, fact.record_id, fact.entry_id, fact.revision,
    CASE fact.cause WHEN 'clockIn' THEN 'northstar.time:value.not-started' ELSE 'northstar.time:value.clocked-in' END,
    CASE fact.cause WHEN 'clockIn' THEN 'northstar.time:value.clocked-in' ELSE 'northstar.time:value.clocked-out' END); END $$;
REVOKE ALL ON FUNCTION north_star_internal.time_emit_clock_fact(platform.time_entry_revisions,jsonb) FROM PUBLIC;

-- 0133's body, its only earlier definition, with the one line marked
-- HAPPENED-1. CREATE OR REPLACE keeps the grants: nobody may call it directly.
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
  fact platform.time_entry_revisions; result jsonb; BEGIN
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
      IF present IS DISTINCT FROM true THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END IF; END IF;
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
    IF command='clockIn' THEN
      -- The person is the session principal; the worker is the one linked now (C7).
      SELECT l.entity_id,l.record_id INTO worker_entity,worker_record FROM platform.staff_linked_record() l;
      IF worker_record IS NULL THEN RAISE EXCEPTION 'worker.notLinked'; END IF; END IF;
    -- One lock per person, across every record and company (C2).
    INSERT INTO platform.time_clock_people VALUES (t,e,principal) ON CONFLICT DO NOTHING;
    PERFORM 1 FROM platform.time_clock_people WHERE (tenant_id,environment_id,principal_id)=(t,e,principal) FOR UPDATE;
    IF command='clockIn' THEN
      SELECT * INTO other FROM platform.time_entry_heads
        WHERE (tenant_id,environment_id,principal_id,state)=(t,e,principal,'open') AND entity_id=binding->>'entityId' AND record_id=record_key LIMIT 1;
      IF FOUND THEN RETURN jsonb_build_object('refused','timeClock.alreadyHere','entryId',other.entry_id,'startedAt',other.started_at); END IF;
      SELECT * INTO other FROM platform.time_entry_heads
        WHERE (tenant_id,environment_id,principal_id,state)=(t,e,principal,'open') ORDER BY started_at LIMIT 1;
      IF FOUND THEN RETURN jsonb_build_object('refused','timeClock.alreadyClockedIn','entryId',other.entry_id,
        'entityId',other.entity_id,'recordId',other.record_id,'startedAt',other.started_at); END IF;
      -- The host clock may step back: never start before the person's last end (C11).
      -- The clock is read once, under the person's lock, after the checks.
      SELECT max(ended_at) INTO latest_end FROM platform.time_entry_heads
        WHERE (tenant_id,environment_id,principal_id)=(t,e,principal);
      at_now := greatest(date_trunc('second',north_star_internal.time_now()),latest_end);
      SELECT * INTO cal FROM north_star_internal.business_calendar_at(t,e,company,at_now);
      IF NOT FOUND THEN RAISE EXCEPTION 'timeClock.calendarUndeclared'; END IF;
      day := north_star_internal.business_day_of(cal.time_zone,cal.business_day_boundary,at_now);
      entry := gen_random_uuid(); next_rev := 1;
      INSERT INTO platform.time_entry_revisions VALUES (t,e,entry,1,binding->>'blockId',company,binding->>'entityId',record_key,
        principal,worker_entity,worker_record,at_now,NULL,NULL,day,cal.calendar_id,cal.version,'open','clockIn','clock',NULL,
        principal,at_now,NULL,r,key,receipt) RETURNING * INTO STRICT fact;
      INSERT INTO platform.time_entry_heads VALUES (t,e,entry,1,'open',principal,binding->>'blockId',binding->>'entityId',
        record_key,company,at_now,NULL);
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
      INSERT INTO platform.time_entry_revisions VALUES (t,e,entry,next_rev,fact.block_id,fact.company_id,fact.entity_id,fact.record_id,
        fact.principal_id,fact.worker_entity_id,fact.worker_record_id,fact.started_at,at_now,extract(epoch FROM at_now-fact.started_at)::bigint,
        fact.work_day,fact.calendar_id,fact.calendar_version,'closed','clockOut','clock','clock',principal,at_now,
        nullif(input->>'note',''),r,key,receipt) RETURNING * INTO STRICT fact;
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
    WHEN raise_exception THEN IF SQLERRM LIKE 'timeClock.%' OR SQLERRM='worker.notLinked' THEN
      IF SQLERRM IN ('timeClock.evidenceMismatch','timeClock.historyImmutable') THEN RAISE; END IF;
      RETURN jsonb_build_object('refused',SQLERRM); END IF; RAISE; END;
EXCEPTION WHEN no_data_found OR too_many_rows OR invalid_text_representation THEN RAISE EXCEPTION 'timeClock.endpointUnavailable'; END $$;
