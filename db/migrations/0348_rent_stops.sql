-- RENT-STOPS-1: two more moments of a booking between the hand-over and the return.
--
-- "Stopped" has been there since 0282: time of the reason 'operatorRequested', now or on a day to
-- come, that ends with the return. Here
-- 1. "collected" is a third reason: it is on its way back, not home. It is never still to come, it
--    ends with the return too, and the booking stays in use, so nobody else has the unit. Whatever
--    charges by use leaves both out, so without a stop the charge ends when it was collected.
-- 2. their order is one question: out, stopped, collected, back.
-- 3. either is put right or taken back by `correctActuals` on a binding that says `records: moments`,
--    under the role's right to correct, as far back as its use may be. No unit moves with it.
-- 4. reads of them: the day a record that follows the stop is needed, and where a unit is.
-- No table, permission, role, table grant, ledger role or account. A release without such an
-- operation has no such time, so every other answer stays as it was.
ALTER TABLE platform.booking_use_revisions DROP CONSTRAINT booking_use_revisions_check5,
  ADD CONSTRAINT booking_use_pause_reason CHECK (evidence_kind<>'pause' OR
    (reason IS NOT NULL AND reason IN ('operatorRequested','serviceInterrupted','collected')));

-- The two moments of a booking's use as they stand; null where there is none.
CREATE FUNCTION north_star_internal.booking_moments(f platform.booking_commitments,OUT stopped timestamptz,OUT collected timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  -- A stop after which the charge went on is over: the one that stands lasts to the return.
  SELECT max(p.effective_start) FILTER (WHERE p.reason='operatorRequested'),max(p.effective_start) FILTER (WHERE p.reason='collected')
    FROM (SELECT * FROM north_star_internal.booking_current_evidence(f) x WHERE x.evidence_kind='pause' AND NOT x.voided
        AND x.reason IN ('operatorRequested','collected')) p
    WHERE p.effective_end IS NULL OR (f.state='returned' AND north_star_internal.booking_ended_with_use(p))
$$;

-- One of the two put right, with what hangs on it; the caller writes the moment itself.
CREATE FUNCTION north_star_internal.booking_correct_moment(f platform.booking_commitments,was platform.booking_use_revisions,
  input jsonb,decision timestamptz,zone_name text,days integer)
RETURNS platform.booking_use_revisions LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE ev platform.booking_use_revisions:=was; now_ record; went timestamptz; back timestamptz; until timestamptz; p platform.booking_use_revisions; BEGIN
  IF was.evidence_kind<>'pause' OR was.reason NOT IN ('operatorRequested','collected') OR input ?| ARRAY['end','outcome','takeBack']
    OR (input ? 'start')=(input ? 'void') OR (input ? 'void' AND input->'void'<>'true'::jsonb) THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
  SELECT m.stopped,m.collected INTO now_ FROM north_star_internal.booking_moments(f) m;
  SELECT min(u.effective_start),CASE WHEN f.state='returned' THEN max(u.effective_end) END INTO went,back
    FROM north_star_internal.booking_current_evidence(f) u WHERE u.evidence_kind='use' AND NOT u.voided;
  -- One after which the charge went on again is history; it is put right by nothing here.
  IF was.effective_start IS DISTINCT FROM (CASE was.reason WHEN 'collected' THEN now_.collected ELSE now_.stopped END)
    THEN RAISE EXCEPTION 'booking.correctionNotLast'; END IF;
  IF input ? 'void' THEN ev.voided:=true;
  ELSE
    IF input->>'start' IS NULL THEN RAISE EXCEPTION 'booking.invalidEffectiveTime'; END IF;
    -- A stop may have been meant for a day to come, as long as nothing came after it.
    ev.effective_start:=CASE WHEN was.reason='operatorRequested' AND was.effective_end IS NULL AND now_.collected IS NULL
      THEN north_star_internal.booking_planned_instant(input->>'start',decision,zone_name,days,input->>'reason')
      ELSE north_star_internal.booking_effective_instant(input->>'start',decision,zone_name,days,input->>'reason') END;
    IF ev.effective_start=was.effective_start THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
    IF ev.effective_start<went OR ev.effective_start>back OR (was.reason='operatorRequested' AND ev.effective_start>now_.collected)
      OR (was.reason='collected' AND ev.effective_start<now_.stopped) THEN RAISE EXCEPTION 'booking.momentOrder'; END IF; END IF;
  -- A stop still to come that this collection took off counts again where it now lies before the end.
  IF was.reason='collected' THEN
    until:=coalesce(CASE WHEN ev.voided THEN back ELSE ev.effective_start END,'infinity');
    FOR p IN SELECT * FROM north_star_internal.booking_current_evidence(f) x WHERE x.evidence_kind='pause' AND x.reason='operatorRequested'
        AND x.voided AND x.effective_start<until AND EXISTS (SELECT FROM platform.booking_use_revisions c
          WHERE (c.tenant_id,c.environment_id,c.booking_id,c.evidence_id,c.booking_revision)=(was.tenant_id,was.environment_id,was.booking_id,was.evidence_id,x.booking_revision)
            AND NOT c.voided AND c.effective_start<x.effective_start) LOOP
      p.voided:=false; p.effective_end:=back; now_.stopped:=p.effective_start;
      PERFORM north_star_internal.booking_write_evidence(f,p,decision); END LOOP; END IF;
  -- Down time that this moment ended, and nobody else, ends with it as it stands now, or goes on.
  FOR p IN SELECT * FROM north_star_internal.booking_current_evidence(f) d WHERE d.evidence_kind='pause' AND d.reason='serviceInterrupted'
      AND NOT d.voided AND d.effective_end=greatest(was.effective_start,d.effective_start) AND EXISTS (SELECT FROM platform.booking_use_revisions c
        WHERE (c.tenant_id,c.environment_id,c.booking_id,c.evidence_id,c.booking_revision)=(was.tenant_id,was.environment_id,was.booking_id,was.evidence_id,d.booking_revision)) LOOP
    until:=CASE WHEN NOT ev.voided THEN ev.effective_start WHEN was.reason='operatorRequested' THEN coalesce(now_.collected,back)
      ELSE coalesce(now_.stopped,back) END;
    p.effective_end:=CASE WHEN until<=decision THEN greatest(until,p.effective_start) END;
    PERFORM north_star_internal.booking_write_evidence(f,p,decision); END LOOP;
  RETURN ev; END $$;

-- The day on which a record of its own that follows this role is needed (RECORD-FOLLOWS-1): the stop
-- of the charge; else, where the record has a day of its own (`planned`), the collection; else none. Of
-- the booking that is out or, with none held or confirmed since, of the one that came back last. By the
-- company's calendar, as a date, or as the wall time with its offset (`momentText`).
CREATE FUNCTION north_star_internal.booking_stop_day(owner_entity text,owner_id uuid,slot text,planned boolean,timed boolean) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT CASE WHEN timed THEN to_char(d.at AT TIME ZONE c.time_zone,'YYYY-MM-DD"T"HH24:MI:SS.MS')||'#'||
      extract(epoch FROM (d.at AT TIME ZONE c.time_zone)-(d.at AT TIME ZONE 'UTC'))::integer::text
      ELSE to_char(d.at AT TIME ZONE c.time_zone,'YYYY-MM-DD') END
    FROM (SELECT f.* FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      WHERE (f.tenant_id,f.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
        AND (o.entity_id,o.record_id,f.slot_id)=(owner_entity,owner_id,slot) AND f.parent_id IS NULL AND f.state IN ('hold','confirmed','inUse','returned')
      ORDER BY (f.state='inUse') DESC,(f.state IN ('hold','confirmed')) DESC,lower(f.agreed_interval) DESC,f.booking_id LIMIT 1) f
    JOIN platform.inventory_tenant_calendars c ON c.tenant_id=f.tenant_id
    CROSS JOIN LATERAL north_star_internal.booking_moments(f) m
    CROSS JOIN LATERAL (SELECT coalesce(m.stopped,CASE WHEN planned THEN m.collected END) AS at) d
    WHERE f.state IN ('inUse','returned') AND d.at IS NOT NULL
$$;

-- Whether this person's press on a booking was carried out before, for a press that is sent again.
CREATE FUNCTION north_star_internal.booking_pressed(key uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.booking_receipts b WHERE (b.tenant_id,b.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
    AND b.actor_id=nullif(current_setting('north_star.principal_id',true),'')::uuid AND b.request_key=key AND NOT b.system_expiry)
$$;

-- Where a unit is, for its page and its list: with the one who has it, on its way back, or home (no
-- row, or null). It names nobody and no record.
CREATE FUNCTION north_star_internal.booking_unit_places(of_entity text,ids uuid[]) RETURNS TABLE(record_id uuid,place text,since timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT d.record_id,CASE WHEN m.collected IS NULL THEN 'out' ELSE 'onTheWay' END,coalesce(m.collected,(SELECT max(u.effective_start)
      FROM north_star_internal.booking_current_evidence(f) u WHERE u.evidence_kind='use' AND NOT u.voided))
    FROM platform.booking_resources d JOIN platform.booking_commitments f USING (tenant_id,environment_id,resource_key)
    CROSS JOIN LATERAL north_star_internal.booking_moments(f) m
    WHERE (d.tenant_id,d.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND d.entity_id=of_entity AND d.record_id=ANY(ids) AND f.state='inUse' AND f.parent_id IS NULL
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_moments(platform.booking_commitments),
  north_star_internal.booking_correct_moment(platform.booking_commitments,platform.booking_use_revisions,jsonb,timestamptz,text,integer),
  north_star_internal.booking_stop_day(text,uuid,text,boolean,boolean),
  north_star_internal.booking_pressed(uuid),
  north_star_internal.booking_unit_places(text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_stop_day(text,uuid,text,boolean,boolean),
  north_star_internal.booking_pressed(uuid),
  north_star_internal.booking_unit_places(text,uuid[]) TO north_star_module_runtime;

-- 0347 whole, plus the lines marked RENT-STOPS-1.
CREATE OR REPLACE FUNCTION north_star_internal.booking_fulfil(previous platform.booking_commitments,d platform.booking_resources,
  dest platform.booking_resources,command text,input jsonb,binding jsonb,decision timestamptz,effective timestamptz)
RETURNS platform.booking_commitments LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  f platform.booking_commitments:=previous;
  ev platform.booking_use_revisions; prev_ev platform.booking_use_revisions; matched platform.booking_use_revisions;
  amount numeric; end_at timestamptz; reason text:=input->>'reason';
  actual_day_limit integer:=(binding->>'maxCorrectionAgeDays')::integer;
  zone_name text:=f.calendar->>'zone'; closing platform.booking_history;
  -- PAUSE-RENT-1: what this operation records, and nothing else.
  why text:=CASE binding->>'records' WHEN 'pauses' THEN 'serviceInterrupted' WHEN 'chargeStops' THEN 'operatorRequested' WHEN 'moments' THEN 'collected' END; BEGIN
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
    -- RENT-STOPS-1: what is on its way back is with nobody who could give it in exchange.
    IF (north_star_internal.booking_moments(f)).collected IS NOT NULL THEN RAISE EXCEPTION 'booking.collectedAlready'; END IF;
    IF f.kind<>'unit' OR f.state NOT IN ('hold','confirmed','inUse') OR dest.resource_key IS NULL OR dest.resource_key=d.resource_key
      THEN RAISE EXCEPTION 'booking.invalidSwap'; END IF;
    -- EXCHANGE-ASKS-1: what the company wants to know of an exchange, asked where every door passes.
    PERFORM north_star_internal.booking_exchange_asks(f.tenant_id,f.environment_id,binding,d,dest,reason);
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
    -- RENT-STOPS-1: on the truck. It is with the customer no more, so nothing is charged from then on, and
    -- it stays out until its return. One that stopped before it was collected; a stop still to come is taken off.
    IF command='pause' AND why='collected' THEN
      IF input->>'until' IS NOT NULL OR f.state<>'inUse' THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      IF ev.evidence_id IS NOT NULL THEN RAISE EXCEPTION 'booking.collectedAlready'; END IF;
      IF EXISTS (SELECT FROM north_star_internal.booking_current_evidence(f) p WHERE p.evidence_kind='pause' AND p.reason='operatorRequested'
        AND NOT p.voided AND p.effective_start<=decision AND coalesce(p.effective_end,'infinity')>effective AND p.effective_start>effective)
        THEN RAISE EXCEPTION 'booking.momentOrder'; END IF;
      FOR prev_ev IN SELECT * FROM north_star_internal.booking_current_evidence(f) p WHERE p.evidence_kind='pause'
        AND p.reason='operatorRequested' AND p.effective_end IS NULL AND NOT p.voided AND p.effective_start>effective LOOP
        prev_ev.voided:=true; PERFORM north_star_internal.booking_write_evidence(f,prev_ev,decision); END LOOP;
      ev.evidence_kind:='pause'; ev.reason:=why; ev.effective_start:=effective;
      PERFORM north_star_internal.booking_close_pause(f,'serviceInterrupted',effective,decision);
    ELSIF command='pause' AND why='operatorRequested' THEN
      -- RENT-STOPS-1: the charge stops before it is collected, or with that.
      IF effective>(north_star_internal.booking_moments(f)).collected THEN RAISE EXCEPTION 'booking.momentOrder'; END IF;
      IF input->>'until' IS NOT NULL OR (ev.evidence_id IS NOT NULL AND ev.effective_start<=decision) THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      -- One still to come is moved: the old day is taken back with the new one.
      IF ev.evidence_id IS NOT NULL THEN
        ev.voided:=true; PERFORM north_star_internal.booking_write_evidence(f,ev,decision); ev:=NULL; END IF;
      ev.evidence_kind:='pause'; ev.reason:=why; ev.effective_start:=effective;
      IF effective<=decision THEN PERFORM north_star_internal.booking_close_pause(f,'serviceInterrupted',effective,decision); END IF;
    ELSIF command='resume' AND why='operatorRequested' THEN
      IF ev.evidence_id IS NULL THEN RAISE EXCEPTION 'booking.invalidPause'; END IF;
      -- RENT-STOPS-1: collected, so it is used on by nobody.
      IF (north_star_internal.booking_moments(f)).collected IS NOT NULL THEN RAISE EXCEPTION 'booking.collectedAlready'; END IF;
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
    -- A return is as old as the return, not as the hand-over before it.
    IF binding->>'records' IS DISTINCT FROM 'losses' AND (decision AT TIME ZONE zone_name)::date-(CASE WHEN ev.evidence_kind IN ('use','assignment') AND NOT input ? 'start'
        AND (input ? 'end' OR input ? 'takeBack') THEN coalesce(ev.effective_end,ev.effective_start) ELSE ev.effective_start END AT TIME ZONE zone_name)::date>actual_day_limit THEN RAISE EXCEPTION 'booking.effectiveTimeOutsideBound'; END IF;
    -- LOST-UNIT-1B: one that was lost is put right by taking the loss back, and by nothing else.
    IF north_star_internal.booking_lost(previous) IS DISTINCT FROM (binding->>'records' IS NOT DISTINCT FROM 'losses') THEN RAISE EXCEPTION 'booking.lossFirst'; END IF;
    IF binding->>'records' IS NOT DISTINCT FROM 'losses' AND NOT input ? 'takeBack' THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
    -- RENT-STOPS-1: an operation that corrects the two moments touches nothing else.
    IF binding->>'records' IS NOT DISTINCT FROM 'moments' THEN
      ev:=north_star_internal.booking_correct_moment(f,ev,input,decision,zone_name,actual_day_limit);
    ELSIF input ? 'takeBack' THEN
      -- The last thing that happened to this unit's use, and nothing before it.
      IF input->'takeBack'<>'true'::jsonb OR input ?| ARRAY['start','end','void','outcome'] OR ev.evidence_kind<>'use' OR f.kind<>'unit'
        OR f.group_id IS NOT NULL OR dest.resource_key IS DISTINCT FROM f.resource_key OR ev.resource_key IS DISTINCT FROM f.resource_key
        THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
      SELECT * INTO STRICT matched FROM north_star_internal.booking_current_evidence(f) WHERE evidence_kind='assignment' AND resource_key=ev.resource_key
        AND effective_start=ev.effective_start AND effective_end IS NOT DISTINCT FROM ev.effective_end AND NOT voided;
      IF f.state='inUse' AND ev.effective_end IS NULL THEN
        -- Taken over from before the records here begin: it never was a confirmed booking.
        IF NOT EXISTS (SELECT FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
          AND north_star_internal.booking_is_handover(h)) THEN RAISE EXCEPTION 'booking.correctionBeforeRecord'; END IF;
        IF EXISTS (SELECT FROM north_star_internal.booking_current_evidence(f) u
          WHERE u.evidence_kind='use' AND NOT u.voided AND u.evidence_id<>ev.evidence_id) THEN RAISE EXCEPTION 'booking.correctionNotLast'; END IF;
        ev.voided:=true; matched.voided:=true; f.state:='confirmed'; f.out_quantity:=NULL;
        -- Down time of a use that never was is no down time.
        FOR prev_ev IN SELECT * FROM north_star_internal.booking_current_evidence(f) WHERE evidence_kind='pause' AND NOT voided LOOP
          prev_ev.voided:=true; PERFORM north_star_internal.booking_write_evidence(f,prev_ev,decision); END LOOP;
      ELSIF f.state='returned' AND ev.effective_end IS NOT NULL THEN
        SELECT * INTO STRICT closing FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
          AND north_star_internal.booking_is_return(h) ORDER BY h.revision DESC LIMIT 1;
        IF EXISTS (SELECT FROM north_star_internal.booking_current_evidence(f) u WHERE u.evidence_kind='use' AND NOT u.voided AND u.effective_start>ev.effective_start)
          THEN RAISE EXCEPTION 'booking.correctionNotLast'; END IF;
        f.state:='inUse'; f.out_quantity:=f.quantity;
        f.occupied_interval:=(closing.before_fact->>'occupied_interval')::platform.booking_interval;
        -- LOST-UNIT-1B: a loss taken back restores what stood beside the bookings of others when it was
        -- reported; one that began since relies on nothing of it. Only what was booked or went out later is in the way.
        IF binding->>'records' IS NOT DISTINCT FROM 'losses' THEN
          IF EXISTS (SELECT FROM platform.booking_commitments b WHERE b.resource_key=f.resource_key AND b.booking_id<>f.booking_id AND b.parent_id IS NULL
            AND (b.state='inUse' OR b.state IN ('hold','confirmed') AND NOT (f.occupied_interval @> decision) AND b.occupied_interval @> decision
              AND EXISTS (SELECT FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id,h.booking_id,h.revision)=(b.tenant_id,b.environment_id,b.booking_id,1)
                AND h.recorded_at>closing.recorded_at))) THEN RAISE EXCEPTION 'booking.capacityTaken'; END IF;
        ELSE PERFORM north_star_internal.booking_check_handover(d,f,decision,false); END IF;
        PERFORM north_star_internal.booking_check_use(f,d,ev.evidence_id,ev.effective_end,decision,f.out_quantity);
        -- Down time the return ended goes on: it was not ended by anybody.
        FOR prev_ev IN SELECT * FROM north_star_internal.booking_current_evidence(f) p WHERE evidence_kind='pause' AND NOT voided
          AND effective_end=ev.effective_end AND north_star_internal.booking_ended_with_use(p) LOOP
          prev_ev.effective_end:=NULL; PERFORM north_star_internal.booking_write_evidence(f,prev_ev,decision); END LOOP;
        -- A stop planned for later, which that return took off, is planned again.
        FOR prev_ev IN SELECT * FROM north_star_internal.booking_current_evidence(f) p WHERE north_star_internal.booking_stop_passed(p) LOOP
          prev_ev.voided:=false; prev_ev.effective_end:=NULL; PERFORM north_star_internal.booking_write_evidence(f,prev_ev,decision); END LOOP;
        ev.effective_end:=NULL; matched.effective_end:=NULL;
      ELSE RAISE EXCEPTION 'booking.correctionNotLast'; END IF;
      PERFORM north_star_internal.booking_write_evidence(f,matched,decision);
    ELSE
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
    IF ev.evidence_kind='use' AND ev.effective_end<>prev_ev.effective_end THEN
      FOR matched IN SELECT * FROM north_star_internal.booking_current_evidence(f) p WHERE evidence_kind='pause' AND NOT voided
        AND effective_end=prev_ev.effective_end AND north_star_internal.booking_ended_with_use(p) LOOP
        IF ev.effective_end<=matched.effective_start AND matched.reason='operatorRequested' THEN matched.voided:=true;
        ELSIF ev.effective_end<matched.effective_start THEN RAISE EXCEPTION 'booking.inconsistentTimeline';
        ELSE matched.effective_end:=ev.effective_end; END IF;
        PERFORM north_star_internal.booking_write_evidence(f,matched,decision); END LOOP;
      -- And one that the earlier time had taken off counts again, until it came back.
      FOR matched IN SELECT * FROM north_star_internal.booking_current_evidence(f) p WHERE north_star_internal.booking_stop_passed(p)
        AND p.booking_revision<f.revision AND p.effective_start<ev.effective_end LOOP
        matched.voided:=false; matched.effective_end:=ev.effective_end; PERFORM north_star_internal.booking_write_evidence(f,matched,decision); END LOOP; END IF;
    IF ev.evidence_kind IN ('assignment','use') THEN
      IF dest.resource_key IS DISTINCT FROM ev.resource_key THEN RAISE EXCEPTION 'booking.staleEvidence'; END IF;
      IF f.kind='unit' THEN
        SELECT * INTO STRICT matched FROM north_star_internal.booking_current_evidence(f) WHERE
          evidence_kind=CASE WHEN ev.evidence_kind='use' THEN 'assignment' ELSE 'use' END AND resource_key=ev.resource_key
          AND effective_start=prev_ev.effective_start AND effective_end IS NOT DISTINCT FROM prev_ev.effective_end AND NOT voided;
        matched.effective_start:=ev.effective_start; matched.effective_end:=ev.effective_end;
        PERFORM north_star_internal.booking_write_evidence(f,matched,decision); END IF;
      PERFORM north_star_internal.booking_check_use(f,dest,CASE WHEN ev.evidence_kind='use' THEN ev.evidence_id ELSE matched.evidence_id END,
        ev.effective_start,coalesce(ev.effective_end,decision),coalesce(ev.quantity,matched.quantity)); END IF; END IF;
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

-- 0347 whole, plus a collection as a step of an action.
CREATE OR REPLACE FUNCTION north_star_internal.booking_linked_state(r uuid,operation_id text,owner_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; role_binding jsonb; storage jsonb; owner_company uuid; owner_table text; owner_revision bigint;
  live_id uuid; live_state text; live_kind text; live_revision integer; live_start timestamptz; live_end timestamptz;
  live_resource uuid; latest text; latest_id uuid; latest_revision integer; latest_resource uuid;
  returned_at timestamptz; returned_by uuid; returned_name text;
  started_at timestamptz; started_by uuid; may boolean := true; answer jsonb;
  started_name text; viewer_name text; lapsed jsonb; BEGIN
  IF principal IS NULL OR owner_id IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  SELECT value INTO STRICT op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=operation_id AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  role_binding := op->'booking';
  -- S1 Hand over, S2 Return: on a unit or pool fulfilment role, confirmed by a person.
  IF role_binding->>'bindingVersion' IS DISTINCT FROM 'booking.fulfilment/v1' OR (role_binding->>'operation' NOT IN ('start','return')
      -- RENT-STOPS-1: S3, collected.
      AND NOT (role_binding->>'operation'='pause' AND role_binding->>'records' IS NOT DISTINCT FROM 'moments')
      AND NOT (role_binding->>'operation'='correctActuals' AND role_binding->>'records' IS NOT DISTINCT FROM 'losses'))
    OR role_binding->>'operation' IS NULL
    OR role_binding->>'kind' NOT IN ('unit','pool') OR op->>'confirmation' IS DISTINCT FROM 'humanRequired'
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  owner_company := north_star_internal.booking_endpoint(t,e,storage,role_binding->>'ownerEntity',owner_id,false);
  -- The read itself needs the owner read permission, as booking_apply does.
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,role_binding->>'ownerReadPermission',role_binding->>'ownerEntity');
  SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=role_binding->>'ownerEntity';
  EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL',owner_table)
    INTO STRICT owner_revision USING t,e,owner_id;
  -- mayHandOver: the step operation's permission, by the engine's own predicate
  -- (booking_apply, 0126), caught. For a Return role it is the Return permission.
  may := true; BEGIN
    PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,op->>'permissionId',role_binding->>'ownerEntity',coalesce(op->'excludedRoleKeys','[]'));
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='booking.endpointUnavailable' THEN may := false; ELSE RAISE; END IF; END;
  SELECT f.booking_id,f.state,f.kind,f.revision,lower(f.agreed_interval::tstzrange),upper(f.agreed_interval::tstzrange),d.record_id
    INTO live_id,live_state,live_kind,live_revision,live_start,live_end,live_resource FROM platform.booking_commitments f
    JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.resource_key)=(f.tenant_id,f.environment_id,f.resource_key)
    WHERE (f.tenant_id,f.environment_id)=(t,e) AND o.entity_id=role_binding->>'ownerEntity' AND o.record_id=owner_id
      AND f.slot_id=role_binding->>'slotId' AND f.parent_id IS NULL AND f.state IN ('hold','confirmed','inUse');
  IF live_state='inUse' THEN
    SELECT h.effective_at,b.actor_id INTO started_at,started_by FROM platform.booking_history h
      JOIN platform.booking_receipts b ON (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id)
      WHERE (h.tenant_id,h.environment_id,h.booking_id)=(t,e,live_id) AND north_star_internal.booking_is_handover(h)
      ORDER BY h.revision DESC LIMIT 1;
    -- Names for the page only (a staff account's display name), never authority.
    SELECT a.display_name INTO started_name FROM platform.staff_accounts a
      WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,started_by); END IF;
  SELECT a.display_name INTO viewer_name FROM platform.staff_accounts a
    WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,principal);
  IF live_id IS NULL THEN
    SELECT f.state,f.booking_id,f.revision,d.record_id INTO latest,latest_id,latest_revision,latest_resource
      FROM platform.booking_commitments f
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.resource_key)=(f.tenant_id,f.environment_id,f.resource_key)
      WHERE (f.tenant_id,f.environment_id)=(t,e) AND o.entity_id=role_binding->>'ownerEntity' AND o.record_id=owner_id
        AND f.slot_id=role_binding->>'slotId' AND f.parent_id IS NULL
      -- By state before start (fix round 1): a booking that went out and came back
      -- wins over one that never went out, so a cancelled or no-show booking with a
      -- later start never shadows a real return.
      ORDER BY (f.state='returned') DESC,lower(f.agreed_interval::tstzrange) DESC,f.booking_id DESC LIMIT 1;
    -- S2: who returned it and when, from its own return row (a Return role only).
    IF latest='returned' AND role_binding->>'operation'='return' THEN
      SELECT h.effective_at,b.actor_id INTO returned_at,returned_by FROM platform.booking_history h
        JOIN platform.booking_receipts b ON (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id)
        WHERE (h.tenant_id,h.environment_id,h.booking_id)=(t,e,latest_id) AND north_star_internal.booking_is_return(h)
        ORDER BY h.revision DESC LIMIT 1;
      SELECT a.display_name INTO returned_name FROM platform.staff_accounts a
        WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,returned_by); END IF; END IF;
  -- DELIVER-UNIT-1: the hours are over, nobody was handed anything, and the engine
  -- itself marked it (`booking_finalize_due`): its own Hand over still takes the
  -- real time from there (`booking_fulfil`). One a person marked stays closed.
  IF live_id IS NULL AND role_binding->>'operation'='start' THEN
    -- HIRE-RIGHT-1: the one question of all doors, so none offers what the engine then refuses.
    SELECT jsonb_build_object('bookingId',f.booking_id,'kind',f.kind,'revision',f.revision,'resourceId',d.record_id,
          'agreed',jsonb_build_object('start',lower(f.agreed_interval::tstzrange),'end',upper(f.agreed_interval::tstzrange)))
      INTO lapsed FROM platform.booking_commitments f
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.resource_key)=(f.tenant_id,f.environment_id,f.resource_key)
      WHERE (f.tenant_id,f.environment_id)=(t,e) AND o.entity_id=role_binding->>'ownerEntity' AND o.record_id=owner_id
        AND f.slot_id=role_binding->>'slotId' AND f.state='noShow'
        AND north_star_internal.booking_may_go_out_late(f,north_star_internal.booking_now())
      ORDER BY lower(f.agreed_interval::tstzrange) DESC,f.booking_id DESC LIMIT 1; END IF;
  answer := jsonb_build_object('ownerCompany',owner_company,'ownerRevision',owner_revision,'mayHandOver',may,'viewerName',viewer_name,
    'operation',role_binding->>'operation','lapsed',lapsed,'now',north_star_internal.booking_now(),'latestState',latest,
    'latest',CASE WHEN latest_id IS NULL OR role_binding->>'operation'<>'return' THEN NULL ELSE jsonb_build_object('bookingId',latest_id,
      'state',latest,'revision',latest_revision,'resourceId',latest_resource,
      'returnedAt',returned_at,'returnedBy',returned_by,'returnedByName',returned_name) END,
    'live',CASE WHEN live_id IS NULL THEN NULL ELSE jsonb_build_object('bookingId',live_id,'state',live_state,
      'kind',live_kind,'revision',live_revision,'resourceId',live_resource,
      'agreed',jsonb_build_object('start',live_start,'end',live_end),
      'handedOverAt',started_at,'handedOverBy',started_by,'handedOverByName',started_name)
      -- EXCHANGE-ASKS-1: only where each exchange is written down as a record of its own.
      ||CASE WHEN role_binding->>'operation'='return' AND live_state='inUse' THEN
        north_star_internal.booking_exchange_presses(t,e,role_binding->>'slotId',live_id) ELSE '{}'::jsonb END END);
  IF role_binding->>'records' IS NOT DISTINCT FROM 'losses' THEN
    answer:=answer||jsonb_build_object('loss',north_star_internal.booking_loss_facts(t,e,role_binding,coalesce(live_id,latest_id))); END IF;
  -- RENT-STOPS-1: when the charge stopped and when it was collected, of the one that is out.
  IF role_binding->>'records' IS NOT DISTINCT FROM 'moments' THEN
    answer:=answer||jsonb_build_object('moments',(SELECT to_jsonb(m) FROM platform.booking_commitments f
      CROSS JOIN LATERAL north_star_internal.booking_moments(f) m WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,live_id))); END IF;
  RETURN answer;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

-- 0336 whole, plus the return of a role with these moments.
CREATE OR REPLACE FUNCTION north_star_internal.booking_owner_pauses(own platform.booking_owner_cursors,operations jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  WITH roles AS (SELECT op#>>'{booking,slotId}' AS slot_id,bool_or(op#>>'{booking,records}'='moments') AS moments
      FROM jsonb_array_elements(operations) op
      WHERE op->>'lifecycle'='active' AND op#>'{booking,records}' IS NOT NULL AND op#>>'{booking,ownerEntity}'=own.entity_id GROUP BY 1),
    latest AS (SELECT DISTINCT ON (f.slot_id) f.*,roles.moments FROM platform.booking_commitments f JOIN roles USING (slot_id)
      WHERE (f.tenant_id,f.environment_id,f.owner_key)=(own.tenant_id,own.environment_id,own.owner_key) AND f.parent_id IS NULL
        AND f.state IN ('inUse','returned')
      ORDER BY f.slot_id,(f.state='inUse') DESC,lower(f.agreed_interval) DESC,f.booking_id)
  SELECT CASE WHEN EXISTS (SELECT FROM roles) THEN coalesce((SELECT jsonb_agg(jsonb_build_object('slotId',f.slot_id,'bookingId',f.booking_id,
      'revision',f.revision,'state',f.state,'now',north_star_internal.booking_now(),'times',coalesce((SELECT jsonb_agg(jsonb_build_object('id',u.evidence_id,'revision',u.revision,
          'start',u.effective_start,'end',u.effective_end,'reason',u.reason) ORDER BY u.effective_start,u.evidence_id)
        FROM platform.booking_commitments b CROSS JOIN LATERAL north_star_internal.booking_current_evidence(b) u
        WHERE (b.tenant_id,b.environment_id,b.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
          AND u.evidence_kind='pause' AND NOT u.voided),'[]'::jsonb))
      -- RENT-STOPS-1: when it came back, by which a stop or a collection that stands is known.
      ||CASE WHEN f.moments AND f.state='returned' THEN jsonb_build_object('back',(SELECT max(v.effective_end) FROM platform.booking_commitments b
        CROSS JOIN LATERAL north_star_internal.booking_current_evidence(b) v WHERE (b.tenant_id,b.environment_id,b.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
          AND v.evidence_kind='use' AND NOT v.voided)) ELSE '{}'::jsonb END ORDER BY f.slot_id) FROM latest f),'[]'::jsonb) END
$$;

-- 0347 whole, plus this packet's parts: closed for a signed-in owner until a review of their own.
CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      -- RECORD-FOLLOWS-2: two buttons told apart by a choice; dates copied with their time.
      ('declareDocumentGeneration','$.**.mark'),
      ('declareDocumentGeneration','$.**.moments'),
      -- SMALL-GAPS-275: what is still to bill, on one list; a number an action gives.
      ('declareDocumentGeneration','$.**.kind ? (@ == "ready")'),
      ('declareNumbering','$.**.onMoves'),
      -- START-UNDO-1: one yes that calls off all that a press made.
      ('declareDocumentGeneration','$.**.kind ? (@ == "takeBack")'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      -- WAITING-STOCK-1: lines that get free stock with nobody pressing.
      ('extendLifecycle','$.**.waitsFrom'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('addRatePlanVersion','$.**.within'),
      ('addRatePlanVersion','$.**.rhythm'),
      ('addRatePlanVersion','$.**.closingDay'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('bindRatePlan','$.**.rhythm'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- SMALL-GAPS-275: whom and what a record is agreed for.
      ('guardMove','$.**.kind ? (@ == "linkedActive")'),
      ('guardMove','$.**.kind ? (@ == "linksAgree")'),
      -- JOB-GAPS-276: what an action needs on the record, and the amounts a fill copies.
      ('guardMove','$.**.kind ? (@ == "hasLine")'),
      ('guardMove','$.**.kind ? (@ == "numberGiven")'),
      ('guardMove','$.**.kind ? (@ == "filesGiven")'),
      ('declareLineFill','$.**.amounts'),
      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
      ('guardMove','$.**.nobodyHas'),
      ('guardMove','$.**.stockLeaves'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      -- EXCHANGE-ASKS-1: what an exchange asks, and the record it is written down as.
      ('addBookingSlotTasks','$.**.asks'),
      ('addBookingSlotTasks','$.**.placeChanges'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- BATCH-276: a credit that lowers the account each of its lines was billed to.
      ('declareOpenItem','$.**.eachAccount'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines'),
      -- LOST-UNIT-2: a loss, and what an action does on the day, on another record and back.
      ('addBookingSlotTasks','$.**.losses'),
      ('extendLifecycle','$.**.asks'),
      ('extendLifecycle','$.**.right'),
      ('addLinkedStep','$.**.booked'),
      ('addLinkedStep','$.**.onDay'),
      ('addLinkedStep','$.**.addLine'),
      ('addLinkedStep','$.**.whenNothing'),
      ('addLinkedStep','$.**.undoes'),
      ('addLinkedStep','$.**.above'),
      -- RENT-STOPS-1: that it was collected, both moments put right, and a record that follows the stop.
      ('addBookingSlotTasks','$.**.moments'),
      ('declareFollower','$.**.stopOf')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

-- 0347 whole, plus the two moments.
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
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set. CLOCK-FIX-1: nor a credit for
    -- corrected time, which only "Correct time" writes. SMALL-GAPS-275: nor the list of what is
    -- ready to bill. START-UNDO-1: nor a button that undoes a press.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || exists(@.mark) || exists(@.moments)
        || @.kind == "unusedTime" || @.kind == "correctedTime"
        || @.kind == "ready" || @.kind == "takeBack")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.moments))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    -- RHYTHM-CUSTOMER-1: how often is billed as the customer or the record says,
    -- and a month that ends with a day of its own.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.rhythm')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.closingDay')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
