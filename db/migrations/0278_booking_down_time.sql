-- PAUSE-RENT-1: time in which the booked one did not work, recorded on its booking.
--
-- The booking engine has had pauses since 0059, and a charge by actual use already
-- leaves them out. Added here: one can be entered together with its end, also after
-- the return; an operation that corrects pauses only can take one back, on a role
-- whose units are stock too, because no unit moves; and the owner's live read tells
-- them, for roles that record them and for no other.
--
-- booking_fulfil is 0088's last text, booking_apply and booking_owner_live 0254's, each
-- whole with the lines marked PAUSE-RENT-1. No table, permission, role, table grant or
-- EXECUTE grant. The brief gives this packet number 0278; the stream has no gaps, so the
-- file is the next one here and is renumbered at the join.
-- Second slice: the charge stops before the unit is back, now or on a planned day. It is
-- the engine's other reason for a pause ('operatorRequested'), so it ends at the return,
-- and the unit stays out until then. Only such a stop may start later than it is recorded.
ALTER TABLE platform.booking_use_revisions DROP CONSTRAINT booking_use_revisions_check1,
  ADD CONSTRAINT booking_use_recorded_time CHECK (isfinite(recorded_at) AND
    ((effective_start<=recorded_at AND (effective_end IS NULL OR effective_end<=recorded_at)) OR
     (evidence_kind='pause' AND reason IS NOT DISTINCT FROM 'operatorRequested' AND effective_end IS NULL)));

-- A stated time that may be still to come, for at most a year.
CREATE FUNCTION north_star_internal.booking_planned_instant(raw text,decision timestamptz,zone_name text,days integer,reason text)
RETURNS timestamptz LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF raw ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]{1,6})?)?(Z|[+-][0-9]{2}:[0-9]{2})$'
    AND raw::timestamptz>decision AND raw::timestamptz<=decision+interval '366 days' THEN RETURN raw::timestamptz; END IF;
  RETURN north_star_internal.booking_effective_instant(raw,decision,zone_name,days,reason); END $$;

-- Ends what is open for one reason, never before it began.
CREATE FUNCTION north_star_internal.booking_close_pause(f platform.booking_commitments,why text,effective timestamptz,decision timestamptz)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE ev platform.booking_use_revisions; BEGIN
  FOR ev IN SELECT * FROM north_star_internal.booking_current_evidence(f) p
    WHERE p.evidence_kind='pause' AND p.reason=why AND p.effective_end IS NULL AND NOT p.voided LOOP
    ev.effective_end:=greatest(effective,ev.effective_start);
    PERFORM north_star_internal.booking_write_evidence(f,ev,decision); END LOOP; END $$;

-- Whether an issued invoice of this record settled time after `at_time`: time of its
-- period that had passed when it was issued. One issued early, once its price was
-- reached, runs to a day still to come and settles nothing of the time after its issue.
CREATE FUNCTION north_star_internal.booking_time_invoiced(f platform.booking_commitments,at_time timestamptz)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.booking_owner_cursors o
    JOIN platform.billing_charge_sets s ON (s.tenant_id,s.environment_id,s.service_entity,s.service_record)=(o.tenant_id,o.environment_id,o.entity_id,o.record_id)
    JOIN platform.billing_charge_lines l ON (l.tenant_id,l.environment_id,l.charge_set_id)=(s.tenant_id,s.environment_id,s.charge_set_id)
    JOIN platform.open_item_supplied_lines d ON (d.tenant_id,d.environment_id,d.line_id)=(l.tenant_id,l.environment_id,l.line_id)
    WHERE o.owner_key=f.owner_key AND d.issued_at IS NOT NULL AND d.released_at IS NULL AND least(l.period_end,d.issued_at)>at_time)
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_planned_instant(text,timestamptz,text,integer,text),
  north_star_internal.booking_close_pause(platform.booking_commitments,text,timestamptz,timestamptz),
  north_star_internal.booking_time_invoiced(platform.booking_commitments,timestamptz) FROM PUBLIC;

CREATE OR REPLACE FUNCTION north_star_internal.booking_fulfil(previous platform.booking_commitments,d platform.booking_resources,
  dest platform.booking_resources,command text,input jsonb,binding jsonb,decision timestamptz,effective timestamptz)
RETURNS platform.booking_commitments LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  f platform.booking_commitments:=previous;
  ev platform.booking_use_revisions; prev_ev platform.booking_use_revisions; matched platform.booking_use_revisions;
  amount numeric; end_at timestamptz; reason text:=input->>'reason';
  actual_day_limit integer:=(binding->>'maxCorrectionAgeDays')::integer;
  zone_name text:=f.calendar->>'zone';
  -- PAUSE-RENT-1: what this operation records, and nothing else.
  why text:=CASE binding->>'records' WHEN 'pauses' THEN 'serviceInterrupted' WHEN 'chargeStops' THEN 'operatorRequested' END; BEGIN
  f.revision:=f.revision+1;
  IF command IN ('start','return','pause','resume') AND f.fulfilment_mode<>'tracked' THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
  -- PAUSE-RENT-1: a pause that is over may be entered after the return too.
  IF command IN ('return','pause','resume') AND f.state<>'inUse'
    AND NOT (command='pause' AND f.state='returned' AND input->>'until' IS NOT NULL) THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
  CASE command
  WHEN 'start' THEN
    IF f.state NOT IN ('confirmed','noShow') OR NOT (f.agreed_interval @> effective) THEN RAISE EXCEPTION 'booking.invalidStart'; END IF;
    f.state:='inUse'; f.out_quantity:=f.quantity;
    PERFORM north_star_internal.booking_check_handover(d,f,decision,false);
    IF previous.state='noShow' AND NOT EXISTS (SELECT FROM platform.booking_history h WHERE h.booking_id=f.booking_id AND
      h.revision=previous.revision AND h.operation='markNoShow') THEN RAISE EXCEPTION 'booking.closed'; END IF;
    PERFORM north_star_internal.booking_check_use(previous,d,NULL,effective,decision,f.out_quantity);
    IF previous.state='noShow' THEN
      SELECT * INTO STRICT ev FROM north_star_internal.booking_current_evidence(previous) attendance
        WHERE attendance.evidence_kind='attendance' AND attendance.reason='noShow' AND NOT attendance.voided;
      ev.voided:=true;
      PERFORM north_star_internal.booking_write_evidence(f,ev,decision); END IF;
    PERFORM north_star_internal.booking_open_use(f,effective,decision);
  WHEN 'return' THEN
    amount:=CASE WHEN input ? 'returnedQuantity' THEN (input->>'returnedQuantity')::numeric ELSE f.out_quantity END;
    IF amount IS NULL OR amount<=0 OR amount>f.out_quantity OR trunc(amount,d.quantity_scale)<>amount THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
    PERFORM north_star_internal.booking_close_evidence(f,ARRAY['use','assignment'],effective,decision);
    IF amount=f.out_quantity THEN
      -- PAUSE-RENT-1: back before a planned stop began, there is nothing to stop.
      FOR ev IN SELECT * FROM north_star_internal.booking_current_evidence(f) p WHERE p.evidence_kind='pause'
        AND p.reason='operatorRequested' AND p.effective_end IS NULL AND NOT p.voided AND p.effective_start>effective LOOP
        ev.voided:=true; PERFORM north_star_internal.booking_write_evidence(f,ev,decision); END LOOP;
      PERFORM north_star_internal.booking_close_evidence(f,ARRAY['pause'],effective,decision);
      f.state:='returned'; f.out_quantity:=NULL;
      IF decision>lower(f.occupied_interval) AND decision<upper(f.occupied_interval) THEN
        f.occupied_interval:=tstzrange(lower(f.occupied_interval),decision,'[)'); END IF;
    ELSE
      f.out_quantity:=f.out_quantity-amount;
      PERFORM north_star_internal.booking_check_use(f,d,NULL,effective,decision,f.out_quantity);
      PERFORM north_star_internal.booking_open_use(f,effective,decision); END IF;
  WHEN 'swap' THEN
    IF f.kind<>'unit' OR f.state NOT IN ('hold','confirmed','inUse') OR dest.resource_key IS NULL OR dest.resource_key=d.resource_key
      THEN RAISE EXCEPTION 'booking.invalidSwap'; END IF;
    f.requested_resource_key:=coalesce(f.requested_resource_key,d.resource_key);
    f.resource_key:=dest.resource_key; f.assigned_unit_key:=dest.resource_key;
    IF decision>lower(f.occupied_interval) AND decision<upper(f.occupied_interval) THEN
      f.occupied_interval:=tstzrange(decision,upper(f.occupied_interval),'[)'); END IF;
    IF f.state='inUse' THEN
      PERFORM north_star_internal.booking_close_evidence(f,ARRAY['use','assignment'],effective,decision);
      -- PAUSE-RENT-1: the one that did not work leaves, so its pause may end here.
      IF input->'endPause' IS NOT DISTINCT FROM 'true'::jsonb THEN
        PERFORM north_star_internal.booking_close_pause(f,'serviceInterrupted',effective,decision); END IF;
      PERFORM north_star_internal.booking_check_handover(dest,f,decision,false);
      PERFORM north_star_internal.booking_check_use(f,dest,NULL,effective,decision,f.out_quantity);
      PERFORM north_star_internal.booking_open_use(f,effective,decision); END IF;
  WHEN 'pause','resume' THEN
    SELECT * INTO ev FROM north_star_internal.booking_current_evidence(f) WHERE evidence_kind='pause' AND effective_end IS NULL AND NOT voided
      AND (why IS NULL OR booking_current_evidence.reason=why);
    IF command='pause' AND why IS NOT NULL AND input->>'pauseReason' IS DISTINCT FROM why THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
    IF command='pause' AND why='operatorRequested' THEN
      IF input->>'until' IS NOT NULL OR (ev.evidence_id IS NOT NULL AND ev.effective_start<=decision) THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      -- One still to come is moved: the old day is taken back with the new one.
      IF ev.evidence_id IS NOT NULL THEN
        ev.voided:=true; PERFORM north_star_internal.booking_write_evidence(f,ev,decision); ev:=NULL; END IF;
      ev.evidence_kind:='pause'; ev.reason:=why; ev.effective_start:=effective;
      IF effective<=decision THEN PERFORM north_star_internal.booking_close_pause(f,'serviceInterrupted',effective,decision); END IF;
    ELSIF command='resume' AND why='operatorRequested' THEN
      IF ev.evidence_id IS NULL THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      IF ev.effective_start>decision THEN ev.voided:=true;
      ELSE
        IF effective<ev.effective_start THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
        IF north_star_internal.booking_time_invoiced(f,effective) THEN RAISE EXCEPTION 'booking.stopInvoiced'; END IF;
        -- One that was down when the charge stopped is in use again.
        PERFORM north_star_internal.booking_close_pause(f,'serviceInterrupted',ev.effective_start,decision);
        ev.effective_end:=effective; END IF;
    ELSIF command='pause' AND input->>'until' IS NOT NULL THEN
      -- PAUSE-RENT-1: with its end, beside whatever is recorded; the timeline
      -- check below refuses one that meets another or leaves the time out.
      IF input->>'pauseReason' IS NULL OR input->>'pauseReason' NOT IN ('operatorRequested','serviceInterrupted')
        THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      ev:=NULL; ev.evidence_kind:='pause'; ev.reason:=input->>'pauseReason'; ev.effective_start:=effective;
      ev.effective_end:=north_star_internal.booking_effective_instant(input->>'until',decision,zone_name,CASE WHEN binding->>'records' IS NOT DISTINCT FROM 'pauses'
        THEN actual_day_limit ELSE (f.binding->>'maxBackdateDays')::integer END,reason);
      IF ev.effective_end<=ev.effective_start THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
    ELSIF command='pause' THEN
      IF FOUND OR input->>'pauseReason' IS NULL OR input->>'pauseReason' NOT IN ('operatorRequested','serviceInterrupted')
        THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      ev.evidence_kind:='pause'; ev.reason:=input->>'pauseReason'; ev.effective_start:=effective;
    ELSE
      IF NOT FOUND OR effective<ev.effective_start THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      ev.effective_end:=effective; END IF;
    PERFORM north_star_internal.booking_write_evidence(f,ev,decision);
  WHEN 'noShow' THEN
    IF f.state<>'confirmed' OR decision<lower(f.agreed_interval) THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
    f.state:='noShow'; ev.evidence_kind:='attendance'; ev.reason:='noShow'; ev.effective_start:=decision; ev.effective_end:=decision;
    PERFORM north_star_internal.booking_write_evidence(f,ev,decision);
  WHEN 'changeQuantity' THEN
    amount:=(input->>'quantity')::numeric;
    IF f.state NOT IN ('hold','confirmed') OR f.kind NOT IN ('pool','class') THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
    IF amount IS NULL OR amount<=0 OR amount>='Infinity' OR trunc(amount,d.quantity_scale)<>amount THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
    IF f.kind='class' THEN
      SELECT least(f.short_places,amount-count(*)) INTO f.short_places FROM platform.booking_commitments p
        WHERE p.parent_id=f.booking_id AND p.state<>'cancelled'; END IF;
    f.quantity:=amount;
  WHEN 'correctActuals' THEN
    IF nullif(trim(reason),'') IS NULL OR actual_day_limit IS NULL THEN RAISE EXCEPTION 'booking.correctionReasonRequired'; END IF;
    SELECT * INTO ev FROM north_star_internal.booking_current_evidence(f) WHERE evidence_id=(input->>'evidenceId')::uuid;
    IF NOT FOUND OR ev.voided OR ev.revision IS DISTINCT FROM (input->>'evidenceRevision')::integer THEN RAISE EXCEPTION 'booking.staleEvidence'; END IF;
    prev_ev:=ev;
    IF (decision AT TIME ZONE zone_name)::date-(ev.effective_start AT TIME ZONE zone_name)::date>actual_day_limit THEN RAISE EXCEPTION 'booking.effectiveTimeOutsideBound'; END IF;
    IF input ? 'start' THEN
      IF input->>'start' IS NULL THEN RAISE EXCEPTION 'booking.invalidEffectiveTime'; END IF;
      ev.effective_start:=north_star_internal.booking_effective_instant(input->>'start',decision,zone_name,actual_day_limit,reason); END IF;
    IF input ? 'end' THEN
      ev.effective_end:=CASE WHEN input->>'end' IS NOT NULL THEN
        north_star_internal.booking_effective_instant(input->>'end',decision,zone_name,actual_day_limit,reason) END; END IF;
    IF ev.effective_end<ev.effective_start OR ((prev_ev.effective_end IS NULL)<>(ev.effective_end IS NULL))
      THEN RAISE EXCEPTION 'booking.inconsistentTimeline'; END IF;
    -- PAUSE-RENT-1: an operation that corrects pauses only takes one back, also
    -- one that still goes on, and touches nothing else.
    IF binding->>'records' IS NOT DISTINCT FROM 'pauses' AND (ev.evidence_kind<>'pause' OR NOT input ? 'void'
      OR ev.reason<>'serviceInterrupted'
      OR input ?| ARRAY['start','end','outcome']) THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
    IF input ? 'void' THEN
      IF ev.evidence_kind<>'pause' OR (ev.effective_end IS NULL AND binding->>'records' IS DISTINCT FROM 'pauses') OR input->'void'<>'true'::jsonb THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
      ev.voided:=true; END IF;
    IF input ? 'outcome' THEN
      IF ev.evidence_kind<>'attendance' OR input->>'outcome' NOT IN ('completed','noShow') THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
      ev.reason:=input->>'outcome';
      IF f.state IN ('completed','noShow') THEN f.state:=ev.reason; END IF; END IF;
    IF ev IS NOT DISTINCT FROM prev_ev THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
    IF ev.evidence_kind IN ('assignment','use') THEN
      IF dest.resource_key IS DISTINCT FROM ev.resource_key THEN RAISE EXCEPTION 'booking.staleEvidence'; END IF;
      IF f.kind='unit' THEN
        SELECT * INTO STRICT matched FROM north_star_internal.booking_current_evidence(f) WHERE
          evidence_kind=CASE WHEN ev.evidence_kind='use' THEN 'assignment' ELSE 'use' END AND resource_key=ev.resource_key
          AND effective_start=prev_ev.effective_start AND effective_end IS NOT DISTINCT FROM prev_ev.effective_end AND NOT voided;
        matched.effective_start:=ev.effective_start; matched.effective_end:=ev.effective_end;
        PERFORM north_star_internal.booking_write_evidence(f,matched,decision); END IF;
      PERFORM north_star_internal.booking_check_use(f,dest,CASE WHEN ev.evidence_kind='use' THEN ev.evidence_id ELSE matched.evidence_id END,
        ev.effective_start,coalesce(ev.effective_end,decision),coalesce(ev.quantity,matched.quantity)); END IF;
    PERFORM north_star_internal.booking_write_evidence(f,ev,decision);
  ELSE RAISE EXCEPTION 'booking.unsupportedBinding'; END CASE;
  IF EXISTS (WITH evidence AS (SELECT * FROM north_star_internal.booking_current_evidence(f) WHERE NOT voided)
    SELECT FROM evidence a JOIN evidence b ON a.evidence_id<b.evidence_id AND a.evidence_kind=b.evidence_kind
      AND a.evidence_kind IN ('pause','use','assignment')
      -- PAUSE-RENT-1: one that is down when the charge stops: a charge takes their time off once.
      AND (a.evidence_kind<>'pause' OR a.reason=b.reason) AND tstzrange(a.effective_start,a.effective_end,'[)') && tstzrange(b.effective_start,b.effective_end,'[)')
    UNION ALL SELECT FROM evidence p WHERE p.evidence_kind='pause' AND NOT coalesce(
      (SELECT range_agg(tstzrange(u.effective_start,u.effective_end,'[)')) @> tstzrange(p.effective_start,p.effective_end,'[)')
       FROM evidence u WHERE u.evidence_kind='use'),false))
    THEN RAISE EXCEPTION 'booking.inconsistentTimeline'; END IF;
  UPDATE platform.booking_commitments SET
    (state,revision,quantity,out_quantity,resource_key,requested_resource_key,assigned_unit_key,occupied_interval,short_places)=
    (f.state,f.revision,f.quantity,f.out_quantity,f.resource_key,f.requested_resource_key,f.assigned_unit_key,f.occupied_interval,f.short_places)
    WHERE (tenant_id,environment_id,booking_id)=(f.tenant_id,f.environment_id,f.booking_id);
  IF NOT EXISTS (SELECT FROM platform.booking_commitments saved WHERE saved IS NOT DISTINCT FROM f)
    THEN RAISE EXCEPTION 'booking.evidenceMismatch'; END IF;
  RETURN f; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.booking_apply(r uuid, expected_fence bigint, action text, key uuid, input jsonb, actor jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
 SET "TimeZone" TO 'UTC'
AS $function$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; released_binding jsonb; storage jsonb; command text; calendar jsonb;
  target uuid := (input->>'resourceId')::uuid; owner_id uuid := (input->>'recordId')::uuid;
  target_company uuid; owner_company uuid; diary platform.booking_resources; owner_row platform.booking_owner_cursors;
  prior_receipt platform.booking_receipts; prior_fact platform.booking_commitments; fact platform.booking_commitments;
  decision timestamptz; amount numeric; term record; capacity platform.booking_pool_capacity;
  receipt uuid := gen_random_uuid(); result jsonb; expected_rev integer := (input->>'expectedRevision')::integer;
  latest integer; policy_version text; owner_table text; owner_revision bigint; approval platform.booking_approval_grants;
  dest platform.booking_resources; keys uuid[]; endpoint_keys uuid[]; imported_target uuid; locked_diary platform.booking_resources; effective timestamptz;
  classes uuid[]; blocked_units uuid[]; named_keys uuid[]; class_focus tstzrange; class_before jsonb; places integer; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'booking.requiresReadCommitted'; END IF;
  IF principal IS NULL OR (actor->'executionPrincipal'->>'principalId')::uuid IS DISTINCT FROM principal
    OR (actor->>'requestId')::uuid IS DISTINCT FROM nullif(current_setting('north_star.request_id',true),'')::uuid
    OR key IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  PERFORM 1 FROM platform.active_release_pointers WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'booking.staleRelease'; END IF;
  SELECT value INTO STRICT op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=action AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  released_binding := op->'booking'; command := released_binding->>'operation';
  IF released_binding->>'bindingVersion' IN ('booking.kit/v1','booking.exactSet/v1') THEN
    IF (command<>'hold' OR released_binding->>'bindingVersion'='booking.exactSet/v1') AND op->>'confirmation' IS DISTINCT FROM 'humanRequired' THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    RETURN north_star_internal.booking_apply_kit(t,e,r,expected_fence,op,key,input,actor); END IF;
  -- G19: assignment, release, membership and outage commands on a class.
  IF released_binding->>'bindingVersion'='booking.class/v1' THEN
    IF op->>'confirmation' IS DISTINCT FROM 'humanRequired' THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    RETURN north_star_internal.booking_apply_class(t,e,r,expected_fence,op,key,input,actor); END IF;
  IF released_binding->>'kind' IS NULL OR released_binding->>'kind' NOT IN ('pool','unit','class') OR command IS NULL OR
    (CASE released_binding->>'bindingVersion'
      WHEN 'booking.commitment/v1' THEN command NOT IN ('hold','confirm','cancel','changeInterval','setCapacity')
      WHEN 'booking.fulfilment/v1' THEN command NOT IN ('start','return','pause','resume','changeQuantity','noShow','swap','correctActuals','recordExisting')
      ELSE true END) OR (command<>'hold' AND op->>'confirmation' IS DISTINCT FROM 'humanRequired')
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  IF command IN ('swap','changeQuantity','correctActuals','recordExisting')
    AND north_star_internal.booking_stock_link(t,e,r,released_binding->>'slotId') IS NOT NULL
    AND NOT (command='swap' AND released_binding ? 'stock')
    -- PAUSE-RENT-1: taking a pause back changes neither who has the unit nor when.
    AND NOT (command='correctActuals' AND released_binding->>'records' IS NOT DISTINCT FROM 'pauses') THEN RAISE EXCEPTION 'booking.stockLinkedRole'; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  -- Discovery reads identities only. Recheck the endpoints, including parents, under locks below.
  IF command NOT IN ('hold','setCapacity','recordExisting') THEN
    SELECT d.record_id INTO STRICT target FROM platform.booking_commitments f
      JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,(input->>'bookingId')::uuid)
        AND o.record_id=owner_id AND o.entity_id=released_binding->>'ownerEntity' AND f.slot_id=released_binding->>'slotId'
        AND d.entity_id=released_binding->>'resourceEntity'; END IF;
  IF command='recordExisting' THEN
    IF jsonb_typeof(input->'actuals') IS DISTINCT FROM 'array' OR jsonb_array_length(input->'actuals')>128 THEN RAISE EXCEPTION 'booking.invalidImport'; END IF;
    FOR imported_target IN SELECT target UNION SELECT (value->>'resourceId')::uuid FROM jsonb_array_elements(input->'actuals')
      WHERE value ? 'resourceId' ORDER BY 1 LOOP
      locked_diary:=north_star_internal.booking_register_resource(t,e,storage,released_binding,imported_target);
      keys:=array_append(keys,locked_diary.resource_key); END LOOP; END IF;
  diary:=north_star_internal.booking_register_resource(t,e,storage,released_binding,target);
  IF command='swap' THEN
    dest:=north_star_internal.booking_register_resource(t,e,storage,released_binding,(input->>'replacementResourceId')::uuid);
  ELSIF command='correctActuals' THEN
    SELECT d.* INTO dest FROM platform.booking_use_revisions u JOIN platform.booking_resources d ON d.resource_key=u.resource_key
      WHERE (u.tenant_id,u.environment_id,u.booking_id,u.evidence_id,u.revision)=
        (t,e,(input->>'bookingId')::uuid,(input->>'evidenceId')::uuid,(input->>'evidenceRevision')::integer); END IF;
  keys:=array_remove(keys||ARRAY[diary.resource_key,dest.resource_key],NULL);
  endpoint_keys:=keys; keys:=north_star_internal.booking_lock_diaries(keys);
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||e::text||key::text,0));
  -- The locked class diary stabilizes its named pins. Lock their module rows
  -- together with the existing endpoints in one canonical order.
  named_keys:=endpoint_keys;
  IF diary.kind='class' AND command IN ('confirm','changeInterval','start') THEN
    named_keys:=named_keys||ARRAY(SELECT p.resource_key FROM platform.booking_commitments p
      JOIN platform.booking_commitments c ON c.booking_id=p.parent_id
      WHERE c.resource_key=diary.resource_key AND c.booking_id=(input->>'bookingId')::uuid AND p.state<>'cancelled'); END IF;
  IF command IN ('start','return','swap') AND released_binding ? 'stock' THEN
    PERFORM north_star_internal.booking_lock_kit_endpoints(t,e,storage,(SELECT jsonb_agg(jsonb_build_object('binding',released_binding,
      'member',jsonb_build_object('recordId',owner_id),'target',unit.id)||coalesce((SELECT jsonb_build_object('stockItem',jsonb_build_object(
        'entity',(SELECT rel->>'targetEntityId' FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
          JOIN jsonb_array_elements(storage->'relations') rel ON rel->>'relationId'=v#>>'{block,roles,item}'
          WHERE v->>'operationId'=released_binding#>>'{stock,operationId}'),'id',g.reviewed#>>'{lines,0,itemId}'))
      FROM platform.inventory_document_grants g WHERE g.reviewed ? 'custody' AND (g.tenant_id,g.environment_id,g.principal_id,g.operation_id,
        g.reviewed#>>'{custody,requestKey}')=(t,e,principal,released_binding#>>'{stock,operationId}',key::text) AND g.source_record_id=unit.id ORDER BY g.attested_at DESC LIMIT 1),'{}'))
      FROM unnest(array_remove(ARRAY[target,CASE WHEN command='swap' THEN (input->>'replacementResourceId')::uuid END],NULL)) unit(id)));
  ELSIF cardinality(named_keys)=1 THEN
    PERFORM north_star_internal.booking_lock_endpoints(t,e,storage,released_binding->>'ownerEntity',owner_id,released_binding->>'resourceEntity',target);
  ELSE PERFORM north_star_internal.booking_lock_resource_endpoints(t,e,storage,released_binding->>'ownerEntity',owner_id,named_keys); END IF;
  owner_company := north_star_internal.booking_endpoint(t,e,storage,released_binding->>'ownerEntity',owner_id,false);
  target_company := north_star_internal.booking_endpoint(t,e,storage,released_binding->>'resourceEntity',target,false);
  IF (diary.kind,diary.unit,diary.quantity_scale) IS DISTINCT FROM (released_binding->>'kind',released_binding->>'unit',(released_binding->>'scale')::integer)
    OR target_company IS DISTINCT FROM diary.company_id OR (target_company IS NOT NULL AND target_company IS DISTINCT FROM owner_company)
    THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  policy_version := platform.lock_current_policy_epoch(t,e)::text;
  IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||policy_version THEN RAISE EXCEPTION 'booking.stalePolicy'; END IF;
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,op->>'permissionId',released_binding->>'ownerEntity',coalesce(op->'excludedRoleKeys','[]'));
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,released_binding->>'ownerReadPermission',released_binding->>'ownerEntity');
  PERFORM north_star_internal.booking_require_permission(t,e,principal,target_company,released_binding->>'resourceReadPermission',diary.entity_id);
  IF command IN ('correctActuals','recordExisting') THEN
    PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,released_binding->>'stewardPermission',released_binding->>'ownerEntity'); END IF;
  FOR locked_diary IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(endpoint_keys) AND resource_key<>diary.resource_key LOOP
    target_company:=north_star_internal.booking_endpoint(t,e,storage,locked_diary.entity_id,locked_diary.record_id,false);
    IF (locked_diary.kind,locked_diary.unit,locked_diary.quantity_scale) IS DISTINCT FROM (diary.kind,diary.unit,diary.quantity_scale)
      OR target_company IS DISTINCT FROM locked_diary.company_id OR (target_company IS NOT NULL AND target_company IS DISTINCT FROM owner_company)
      THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
    PERFORM north_star_internal.booking_require_permission(t,e,principal,target_company,released_binding->>'resourceReadPermission',locked_diary.entity_id); END LOOP;
  IF command='setCapacity' AND (owner_id<>target OR released_binding->>'ownerEntity'<>diary.entity_id OR diary.kind<>'pool') THEN RAISE EXCEPTION 'booking.invalidCapacity'; END IF;
  IF op->>'confirmation'='humanRequired' OR actor->>'channel'='WORKFLOW' THEN
    SELECT g.* INTO approval FROM platform.booking_approval_grants g
      WHERE g.grant_id=(actor->>'approvalGrantId')::uuid
        AND (g.tenant_id,g.environment_id,g.principal_id,g.release_id,g.fence,g.operation_id,g.request_key,g.input,g.channel)
          =(t,e,principal,r,expected_fence,action,key,booking_apply.input,actor->>'channel') FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'booking.approvalRequired'; END IF;
    actor := actor || jsonb_build_object('approvingHumanId',approval.human_id); END IF;
  SELECT * INTO prior_receipt FROM platform.booking_receipts WHERE NOT system_expiry AND (tenant_id,environment_id,request_key)=(t,e,key);
  IF FOUND THEN
    IF (prior_receipt.actor_id,prior_receipt.operation_id,prior_receipt.input,prior_receipt.release_id)
      IS DISTINCT FROM (principal,action,input,r) THEN RAISE EXCEPTION 'booking.requestKeyConflict'; END IF;
    RETURN prior_receipt.result; END IF;
  IF approval.consumed THEN RAISE EXCEPTION 'booking.approvalSpent'; END IF;
  IF approval.grant_id IS NOT NULL THEN
    UPDATE platform.booking_approval_grants SET consumed=true WHERE grant_id=approval.grant_id; END IF;
  SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=released_binding->>'ownerEntity';
  EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',owner_table)
    INTO STRICT owner_revision USING t,e,owner_id;
  IF owner_revision IS DISTINCT FROM (input->>'expectedOwnerRevision')::bigint THEN RAISE EXCEPTION 'booking.staleOwnerRevision'; END IF;
  -- BOOKING-SLOT-UI slice 3: after the receipt replay and the owner revision, the operation's own state limit.
  IF NOT north_star_internal.booking_owner_state_allowed(t,e,storage,released_binding->>'ownerEntity',command,op->'precondition',owner_id)
    THEN RAISE EXCEPTION 'booking.ownerStateNotAllowed'; END IF;
  -- Acquire all affected owner cursor locks in one order, including other companies' due holds.
  IF command<>'setCapacity' THEN
    INSERT INTO platform.booking_owner_cursors (tenant_id,environment_id,entity_id,company_id,record_id)
      VALUES (t,e,released_binding->>'ownerEntity',owner_company,owner_id) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT owner_row FROM platform.booking_owner_cursors WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,released_binding->>'ownerEntity',owner_id); END IF;
  PERFORM 1 FROM platform.booking_owner_cursors o WHERE o.owner_key=owner_row.owner_key OR EXISTS
    (SELECT FROM platform.booking_commitments f WHERE f.resource_key=ANY(keys) AND f.state IN ('hold','confirmed') AND f.owner_key=o.owner_key)
    ORDER BY o.owner_key FOR UPDATE;
  SELECT greatest(north_star_internal.booking_now(),max(decision_floor)) INTO decision FROM platform.booking_resources WHERE resource_key=ANY(keys);
  UPDATE platform.booking_resources SET decision_floor=decision WHERE resource_key=ANY(keys);
  FOR locked_diary IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(keys) ORDER BY resource_key LOOP
    PERFORM north_star_internal.booking_expire(locked_diary.resource_key,decision); END LOOP;
  -- The locked closure names every class whose promises this command can touch.
  classes:=ARRAY(SELECT resource_key FROM platform.booking_resources WHERE resource_key=ANY(keys) AND kind='class' ORDER BY resource_key);
  effective:=decision; BEGIN
  -- Refused decisions after expiry return a typed result, so due history commits even when a confirmation loses.
    IF diary.kind='class' AND command IN ('hold','changeInterval','changeQuantity','start') THEN
      PERFORM north_star_internal.booking_bind_class(t,e,r,diary.resource_key,released_binding); END IF;
    IF diary.kind='class' AND command IN ('swap','recordExisting','correctActuals') THEN RAISE EXCEPTION 'booking.unsupportedForClass'; END IF;
    IF command='recordExisting' THEN
      IF expected_rev IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      SELECT b.* INTO prior_receipt FROM platform.booking_commitments f JOIN platform.booking_history h USING (tenant_id,environment_id,booking_id)
        JOIN platform.booking_receipts b USING (tenant_id,environment_id,receipt_id)
        WHERE f.owner_key=owner_row.owner_key AND f.slot_id=released_binding->>'slotId' AND f.import_source_key=booking_apply.input->>'sourceKey' AND h.revision=1;
      IF FOUND THEN
        IF (prior_receipt.actor_id,prior_receipt.release_id,prior_receipt.operation_id,prior_receipt.input) IS DISTINCT FROM (principal,r,action,input)
          THEN RAISE EXCEPTION 'booking.sourceConflict'; END IF;
        RETURN prior_receipt.result; END IF; END IF;
    -- A command that adds planned demand to a class or a member compares the class
    -- answer before and after (Q1). Cancel, return, expiry, decrease and shorten do not.
    IF cardinality(classes)>0 AND command IN ('hold','changeInterval','changeQuantity','start','swap','recordExisting') THEN
      IF command IN ('hold','recordExisting') THEN
        SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
          FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
        SELECT occupied INTO class_focus FROM north_star_internal.booking_resolve_window(input->'interval',calendar,
          CASE WHEN command='hold' THEN decision ELSE '-infinity' END,NULL);
        IF command='recordExisting' AND input->>'state'='inUse' THEN class_focus:=tstzrange(lower(class_focus),NULL,'[)'); END IF;
      ELSE
        SELECT * INTO STRICT prior_fact FROM platform.booking_commitments WHERE (tenant_id,environment_id,booking_id,owner_key,resource_key)=
          (t,e,(input->>'bookingId')::uuid,owner_row.owner_key,diary.resource_key);
        class_focus:=prior_fact.occupied_interval;
        IF command='changeInterval' THEN
          SELECT range_merge(class_focus,occupied) INTO class_focus FROM north_star_internal.booking_resolve_window(input->'interval',
            prior_fact.calendar,decision,prior_fact.agreed_interval); END IF;
        IF prior_fact.state='inUse' THEN class_focus:=tstzrange(lower(class_focus),NULL,'[)'); END IF; END IF;
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,classes);
      class_before:=north_star_internal.booking_class_before(classes,decision,class_focus,blocked_units); END IF;
    IF command='setCapacity' THEN
      amount := (input->>'quantity')::numeric;
      IF amount IS NULL OR amount<0 OR amount>='Infinity' OR trunc(amount,diary.quantity_scale)<>amount OR
        nullif(trim(input->>'reason'),'') IS NULL THEN RAISE EXCEPTION 'booking.invalidCapacity'; END IF;
      SELECT * INTO capacity FROM platform.booking_pool_capacity WHERE resource_key=diary.resource_key AND valid_to IS NULL;
      latest := coalesce(capacity.revision,0);
      IF expected_rev IS DISTINCT FROM latest THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      UPDATE platform.booking_pool_capacity SET valid_to=decision WHERE resource_key=diary.resource_key AND valid_to IS NULL;
      INSERT INTO platform.booking_pool_capacity (tenant_id,environment_id,resource_key,revision,valid_from,quantity,receipt_id)
        VALUES (t,e,diary.resource_key,latest+1,decision,amount,receipt);
      PERFORM north_star_internal.booking_check_capacity(diary.resource_key);
      IF capacity.revision IS NOT NULL AND amount<capacity.quantity THEN
        PERFORM north_star_internal.booking_check_remaining(diary,decision,tstzrange(decision,NULL,'[)'));
        IF amount<(SELECT coalesce(sum(out_quantity),0) FROM platform.booking_commitments WHERE resource_key=diary.resource_key AND state='inUse')
          THEN RAISE EXCEPTION 'booking.capacityTaken'; END IF; END IF;
      RETURN north_star_internal.booking_evidence(t,e,r,actor,action,key,input,receipt,diary.resource_key,latest+1,
        to_jsonb(capacity),to_jsonb(amount),decision,'booking.capacityChanged',
        jsonb_build_object('resourceKey',diary.resource_key,'capacityRevision',latest+1,'validFrom',decision,'validTo',null),
        jsonb_build_object('resourceKey',diary.resource_key,'revision',latest+1)); END IF;
    IF command='recordExisting' THEN
      SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
        FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
      fact:=north_star_internal.booking_import(owner_row,diary,released_binding,input,calendar,decision);
    ELSIF command='hold' THEN
      amount := (input->>'quantity')::numeric;
      IF expected_rev IS DISTINCT FROM 0 OR amount IS NULL OR amount<=0 OR amount>='Infinity' OR trunc(amount,diary.quantity_scale)<>amount
        OR (diary.kind='unit' AND amount<>1) THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
      SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
        FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
      SELECT * INTO term FROM north_star_internal.booking_resolve_window(input->'interval',calendar,decision,NULL);
      INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,
        fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision,short_places)
        VALUES (t,e,owner_row.owner_key,released_binding->>'slotId',diary.resource_key,diary.kind,
          CASE WHEN diary.kind='unit' THEN diary.resource_key END,released_binding->>'fulfilmentMode',released_binding,calendar,input->'interval',
          term.agreed,term.occupied,amount,diary.unit,'hold',least(upper(term.occupied),decision+make_interval(secs=>coalesce((released_binding->>'holdSeconds')::integer,900))),1,
          CASE WHEN diary.kind='class' THEN 0 END)
        RETURNING * INTO STRICT fact;
    ELSE
      SELECT * INTO STRICT prior_fact FROM platform.booking_commitments WHERE (tenant_id,environment_id,booking_id,owner_key,resource_key)=
        (t,e,(input->>'bookingId')::uuid,owner_row.owner_key,diary.resource_key);
      IF prior_fact.group_id IS NOT NULL AND command IN ('confirm','cancel','changeInterval') THEN RAISE EXCEPTION 'booking.groupOperationRequired'; END IF;
      -- A named place belongs to its class claim: only the class commands move it.
      IF prior_fact.parent_id IS NOT NULL THEN RAISE EXCEPTION 'booking.classPlaceOperationRequired'; END IF;
      IF prior_fact.kind='class' THEN
        SELECT count(*) INTO places FROM platform.booking_commitments p
          WHERE (p.tenant_id,p.environment_id,p.parent_id)=(t,e,prior_fact.booking_id) AND p.state<>'cancelled';
        -- Slice 1 hands over named units only, at the decision instant, and takes them back together.
        IF command='start' AND (input->>'effectiveAt' IS NOT NULL OR prior_fact.short_places<>0 OR places<>prior_fact.quantity)
          THEN RAISE EXCEPTION 'booking.classUnassigned'; END IF;
        IF command='return' AND input ? 'returnedQuantity' AND (input->>'returnedQuantity')::numeric IS DISTINCT FROM prior_fact.out_quantity
          THEN RAISE EXCEPTION 'booking.classPartialReturn'; END IF;
        IF command='changeQuantity' THEN
          amount:=(input->>'quantity')::numeric;
          IF amount IS NULL OR amount<=0 OR amount>='Infinity' OR amount<>trunc(amount) THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
          IF amount<places THEN RAISE EXCEPTION 'booking.classPlacesAssigned'; END IF; END IF; END IF;
      IF prior_fact.state IN ('cancelled','completed','noShow','returned') AND command<>'correctActuals'
        AND NOT (prior_fact.state='noShow' AND prior_fact.fulfilment_mode='tracked' AND command='start')
        -- PAUSE-RENT-1: a pause that is over, entered after the return.
        AND NOT (prior_fact.state='returned' AND command='pause' AND input->>'until' IS NOT NULL)
        THEN RAISE EXCEPTION 'booking.closed'; END IF;
      IF expected_rev IS DISTINCT FROM prior_fact.revision THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
      IF command='confirm' AND prior_fact.state<>'hold' THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
      IF command='confirm' AND prior_fact.kind='class' AND places<prior_fact.quantity THEN
        blocked_units:=north_star_internal.booking_blocked_members(t,e,r,classes);
        PERFORM north_star_internal.booking_check_class_confirm(prior_fact,decision,blocked_units); END IF;
      IF released_binding->>'bindingVersion'='booking.fulfilment/v1' THEN
        -- PAUSE-RENT-1: down time is often heard of later than a hand-over. It may be
        -- entered as late as this role's use may be corrected; later than its hand-overs,
        -- only by who holds the role's right to correct them.
        IF command IN ('pause','resume') AND released_binding ? 'records' THEN
          effective:=CASE WHEN command='pause' AND released_binding->>'records'='chargeStops' THEN north_star_internal.booking_planned_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',
            (released_binding->>'maxCorrectionAgeDays')::integer,input->>'reason')
            ELSE north_star_internal.booking_effective_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',
              (released_binding->>'maxCorrectionAgeDays')::integer,input->>'reason') END;
          IF (decision AT TIME ZONE (prior_fact.calendar->>'zone'))::date-(effective AT TIME ZONE (prior_fact.calendar->>'zone'))::date
              >coalesce((prior_fact.binding->>'maxBackdateDays')::integer,0) THEN BEGIN
              PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,released_binding->>'stewardPermission',released_binding->>'ownerEntity');
            EXCEPTION WHEN raise_exception THEN RAISE EXCEPTION 'booking.lateEntryNeedsCorrectionRight'; END; END IF;
        ELSE
          effective:=north_star_internal.booking_effective_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',(prior_fact.binding->>'maxBackdateDays')::integer,input->>'reason'); END IF;
        fact:=north_star_internal.booking_fulfil(prior_fact,diary,dest,command,input,released_binding,decision,effective);
      ELSIF command='changeInterval' THEN
        SELECT * INTO term FROM north_star_internal.booking_resolve_window(input->'interval',prior_fact.calendar,decision,prior_fact.agreed_interval);
        UPDATE platform.booking_commitments SET agreed_interval=term.agreed,occupied_interval=term.occupied,entered_interval=input->'interval',
          deadline=least(deadline,upper(term.occupied)),revision=revision+1 WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact;
      ELSE
        IF command='cancel' AND prior_fact.state NOT IN ('hold','confirmed') THEN RAISE EXCEPTION 'booking.invalidState'; END IF;
        UPDATE platform.booking_commitments SET state=CASE WHEN command='confirm' THEN 'confirmed' ELSE 'cancelled' END,
          revision=revision+1 WHERE (tenant_id,environment_id,booking_id)=(t,e,prior_fact.booking_id) RETURNING * INTO STRICT fact; END IF; END IF;
    IF command IN ('hold','changeQuantity','changeInterval','swap','recordExisting') AND upper(fact.occupied_interval)>decision
      AND (CASE WHEN command='swap' THEN dest ELSE diary END).kind<>'class' THEN
      PERFORM north_star_internal.booking_check_remaining(CASE WHEN command='swap' THEN dest ELSE diary END,
        decision,tstzrange(greatest(decision,lower(fact.occupied_interval)),upper(fact.occupied_interval),'[)')); END IF;
    IF diary.kind='pool' THEN PERFORM north_star_internal.booking_check_capacity(diary.resource_key); END IF;
    IF class_before IS NOT NULL THEN PERFORM north_star_internal.booking_class_check(classes,decision,class_focus,blocked_units,class_before); END IF;
    result := north_star_internal.booking_record_change(prior_fact,fact,r,actor,action,key,input,input->>'reason',effective,decision);
    RETURN result;
  EXCEPTION WHEN exclusion_violation THEN IF command='start' THEN RETURN jsonb_build_object('refused','booking.capacityTaken'); END IF; RETURN jsonb_build_object('refused','booking.noLongerAvailable');
    WHEN unique_violation THEN IF SQLERRM LIKE '%booking_open_unit%' THEN RETURN jsonb_build_object('refused','booking.capacityTaken'); END IF; IF SQLERRM LIKE '%booking_live_owner_slot%' THEN RETURN jsonb_build_object('refused','booking.slotOccupied'); ELSE RAISE; END IF;
    WHEN raise_exception THEN IF SQLERRM LIKE 'booking.%' AND SQLERRM <> 'booking.evidenceMismatch' THEN RETURN jsonb_build_object('refused',SQLERRM); ELSE RAISE; END IF; END;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $function$;

-- By role that records pauses in this release: the booking that is out or came back
-- last, and its pauses in order. NULL when no role of this record does.
CREATE FUNCTION north_star_internal.booking_owner_pauses(own platform.booking_owner_cursors,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  WITH roles AS (SELECT DISTINCT op#>>'{booking,slotId}' AS slot_id
      FROM jsonb_array_elements(north_star_internal.booking_projection(own.tenant_id,own.environment_id,r,'operationCatalogPayload')->'operations') op
      WHERE op->>'lifecycle'='active' AND op#>'{booking,records}' IS NOT NULL AND op#>>'{booking,ownerEntity}'=own.entity_id),
    latest AS (SELECT DISTINCT ON (f.slot_id) f.* FROM platform.booking_commitments f JOIN roles USING (slot_id)
      WHERE (f.tenant_id,f.environment_id,f.owner_key)=(own.tenant_id,own.environment_id,own.owner_key) AND f.parent_id IS NULL
        AND f.state IN ('inUse','returned')
      ORDER BY f.slot_id,(f.state='inUse') DESC,lower(f.agreed_interval) DESC,f.booking_id)
  SELECT CASE WHEN EXISTS (SELECT FROM roles) THEN coalesce((SELECT jsonb_agg(jsonb_build_object('slotId',f.slot_id,'bookingId',f.booking_id,
      'revision',f.revision,'state',f.state,'now',north_star_internal.booking_now(),'times',coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.evidence_id,'revision',u.revision,
          'start',u.effective_start,'end',u.effective_end,'reason',u.reason) ORDER BY u.effective_start,u.evidence_id)
        FROM platform.booking_commitments b CROSS JOIN LATERAL north_star_internal.booking_current_evidence(b) u
        WHERE (b.tenant_id,b.environment_id,b.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
          AND u.evidence_kind='pause' AND NOT u.voided),'[]'::jsonb)) ORDER BY f.slot_id) FROM latest f),'[]'::jsonb) END
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_owner_pauses(platform.booking_owner_cursors,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION platform.booking_owner_live(r uuid,fence_number bigint,qid text,id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE own platform.booking_owner_cursors; bookings jsonb; exchanged jsonb; down jsonb; zone text; as_of timestamptz:=statement_timestamp(); BEGIN
  own:=north_star_internal.booking_usage_owner(r,fence_number,qid,id);
  SELECT coalesce(jsonb_agg(north_star_internal.booking_usage_terms(to_jsonb(f))||jsonb_build_object(
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(f)),'deadline',f.deadline) ORDER BY f.slot_id,f.booking_id),'[]'::jsonb)
    INTO bookings FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(own.tenant_id,own.environment_id) AND f.owner_key=own.owner_key
      AND f.state IN ('hold','confirmed','inUse') AND f.parent_id IS NULL AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage';
  -- Bounded by the roles on the owner (one live booking per role); kept as a guard.
  IF jsonb_array_length(bookings)>512 THEN RAISE EXCEPTION 'booking.usageLimit'; END IF;
  SELECT c.time_zone INTO zone FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=own.tenant_id;
  exchanged:=north_star_internal.booking_owner_exchanges(own);
  down:=north_star_internal.booking_owner_pauses(own,r);
  RETURN jsonb_build_object('schemaVersion','booking.ownerLive/v1','asOf',as_of,
    'ownerRef',jsonb_build_object('entityId',own.entity_id,'recordId',own.record_id),
    'ownerScope',CASE WHEN own.company_id IS NULL THEN '{"kind":"shared"}'::jsonb ELSE jsonb_build_object('kind','company','companyId',own.company_id) END,
    'zone',zone,'bookings',bookings)
    ||CASE WHEN exchanged IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('exchanged',exchanged) END
    ||CASE WHEN down IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('pauses',down) END; END $$;
