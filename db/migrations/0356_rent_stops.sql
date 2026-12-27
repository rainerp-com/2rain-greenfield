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

-- When the charge of a booking by its use ended, or will: when it stopped, else when it was collected,
-- else when it came back; null while it goes on. The one answer for whatever counts the time of a hire.
CREATE FUNCTION north_star_internal.booking_charge_ended(f platform.booking_commitments) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT least(m.stopped,m.collected,CASE WHEN f.state='returned' THEN (SELECT max(u.effective_end)
    FROM north_star_internal.booking_current_evidence(f) u WHERE u.evidence_kind='use' AND NOT u.voided) END) FROM north_star_internal.booking_moments(f) m
$$;

-- A stop planned for later that nobody took back: a return, an earlier time of it, or a collection took it
-- off, because it came before.
CREATE FUNCTION north_star_internal.booking_stop_came_off(p platform.booking_use_revisions) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT p.voided AND p.evidence_kind='pause' AND p.reason='operatorRequested' AND EXISTS (SELECT FROM platform.booking_use_revisions u
      WHERE (u.tenant_id,u.environment_id,u.booking_id,u.booking_revision)=(p.tenant_id,p.environment_id,p.booking_id,p.booking_revision) AND NOT u.voided
        AND (u.evidence_kind='use' AND u.effective_end<=p.effective_start
          OR u.evidence_kind='pause' AND u.reason='collected' AND u.effective_start<p.effective_start))
$$;
-- Such a stop counts again where that is put right, but never beside a stop that was recorded since. (`but`:
-- one that is being taken back now.) BATCH-279: only the one that came off last, and only one of the hand-over
-- that stands: a hand-over that was taken back took its own with it, so however often a booking was put right,
-- one stop at most comes back, and never one from before the thing went out.
CREATE FUNCTION north_star_internal.booking_stop_taken_off(p platform.booking_use_revisions,but uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.booking_stop_came_off(p)
    AND EXISTS (SELECT FROM platform.booking_use_revisions u WHERE (u.tenant_id,u.environment_id,u.booking_id)=(p.tenant_id,p.environment_id,p.booking_id)
      AND u.evidence_kind='use' AND NOT u.voided AND u.effective_start<=p.effective_start
      AND NOT EXISTS (SELECT FROM platform.booking_use_revisions n WHERE (n.tenant_id,n.environment_id,n.booking_id,n.evidence_id)=(u.tenant_id,u.environment_id,u.booking_id,u.evidence_id)
        AND n.revision>u.revision)
      AND (SELECT min(h.booking_revision) FROM platform.booking_use_revisions h
        WHERE (h.tenant_id,h.environment_id,h.booking_id,h.evidence_id)=(u.tenant_id,u.environment_id,u.booking_id,u.evidence_id))<=p.booking_revision)
    AND NOT EXISTS (SELECT FROM platform.booking_use_revisions l WHERE (l.tenant_id,l.environment_id,l.booking_id)=(p.tenant_id,p.environment_id,p.booking_id)
      AND l.evidence_id<>p.evidence_id AND l.booking_revision>p.booking_revision AND north_star_internal.booking_stop_came_off(l)
      AND NOT EXISTS (SELECT FROM platform.booking_use_revisions n WHERE (n.tenant_id,n.environment_id,n.booking_id,n.evidence_id)=(l.tenant_id,l.environment_id,l.booking_id,l.evidence_id)
        AND n.revision>l.revision))
    AND NOT EXISTS (SELECT FROM platform.booking_use_revisions s WHERE (s.tenant_id,s.environment_id,s.booking_id)=(p.tenant_id,p.environment_id,p.booking_id)
      AND s.evidence_kind='pause' AND s.reason='operatorRequested' AND s.evidence_id<>p.evidence_id AND s.evidence_id IS DISTINCT FROM but
      AND s.booking_revision>p.booking_revision AND NOT s.voided
      AND NOT EXISTS (SELECT FROM platform.booking_use_revisions n WHERE (n.tenant_id,n.environment_id,n.booking_id,n.evidence_id)=(s.tenant_id,s.environment_id,s.booking_id,s.evidence_id)
        AND n.revision>s.revision))
$$;
-- 0293, asked of a return that is put right: also one that a collection took off, once that stands no more.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stop_passed(p platform.booking_use_revisions) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.booking_stop_taken_off(p,NULL) AND NOT EXISTS (SELECT FROM platform.booking_use_revisions c
    WHERE (c.tenant_id,c.environment_id,c.booking_id)=(p.tenant_id,p.environment_id,p.booking_id) AND c.evidence_kind='pause' AND c.reason='collected'
      AND NOT c.voided AND c.effective_start<p.effective_start AND NOT EXISTS (SELECT FROM platform.booking_use_revisions n
        WHERE (n.tenant_id,n.environment_id,n.booking_id,n.evidence_id)=(c.tenant_id,c.environment_id,c.booking_id,c.evidence_id) AND n.revision>c.revision))
$$;

-- One of the two put right, with what hangs on it; the caller writes the moment itself.
CREATE FUNCTION north_star_internal.booking_correct_moment(f platform.booking_commitments,was platform.booking_use_revisions,
  input jsonb,decision timestamptz,zone_name text,days integer)
RETURNS platform.booking_use_revisions LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE ev platform.booking_use_revisions:=was; now_ record; went timestamptz; back timestamptz; until timestamptz; again timestamptz; p platform.booking_use_revisions; BEGIN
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
  -- A stop still to come that was taken off counts again where it now lies before the end.
  IF was.reason='collected' OR ev.voided THEN
    until:=least(CASE WHEN was.reason<>'collected' THEN now_.collected WHEN NOT ev.voided THEN ev.effective_start END,back,'infinity');
    FOR p IN SELECT * FROM north_star_internal.booking_current_evidence(f) x WHERE x.effective_start<until
        AND north_star_internal.booking_stop_taken_off(x,CASE WHEN was.reason='operatorRequested' THEN was.evidence_id END) LOOP
      p.voided:=false; p.effective_end:=back; again:=p.effective_start;
      PERFORM north_star_internal.booking_write_evidence(f,p,decision); END LOOP; END IF;
  -- Down time that this moment ended, and nobody else, ends with it as it stands now, or goes on.
  FOR p IN SELECT * FROM north_star_internal.booking_current_evidence(f) d WHERE d.evidence_kind='pause' AND d.reason='serviceInterrupted'
      AND NOT d.voided AND d.effective_end=greatest(was.effective_start,d.effective_start) AND EXISTS (SELECT FROM platform.booking_use_revisions c
        WHERE (c.tenant_id,c.environment_id,c.booking_id,c.evidence_id,c.booking_revision)=(was.tenant_id,was.environment_id,was.booking_id,was.evidence_id,d.booking_revision)) LOOP
    until:=CASE WHEN NOT ev.voided THEN ev.effective_start WHEN was.reason='operatorRequested' THEN coalesce(again,now_.collected,back)
      ELSE coalesce(again,now_.stopped,back) END;
    p.effective_end:=CASE WHEN until<=decision THEN greatest(until,p.effective_start) END;
    PERFORM north_star_internal.booking_write_evidence(f,p,decision); END LOOP;
  RETURN ev; END $$;

-- One of the two that was heard of only after the return: from then on until it came back.
CREATE FUNCTION north_star_internal.booking_late_moment(f platform.booking_commitments,input jsonb,decision timestamptz,zone_name text,days integer)
RETURNS platform.booking_use_revisions LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE ev platform.booking_use_revisions; now_ record; went timestamptz; back timestamptz; BEGIN
  IF f.state<>'returned' OR input->>'moment' IS NULL OR input->>'moment' NOT IN ('stop','collected') OR input->>'start' IS NULL
    OR input ?| ARRAY['end','outcome','takeBack','void'] THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
  SELECT m.stopped,m.collected INTO now_ FROM north_star_internal.booking_moments(f) m;
  IF (CASE input->>'moment' WHEN 'stop' THEN now_.stopped ELSE now_.collected END) IS NOT NULL THEN RAISE EXCEPTION 'booking.staleEvidence'; END IF;
  SELECT min(u.effective_start),max(u.effective_end) INTO went,back FROM north_star_internal.booking_current_evidence(f) u
    WHERE u.evidence_kind='use' AND NOT u.voided;
  ev.evidence_kind:='pause'; ev.reason:=CASE input->>'moment' WHEN 'stop' THEN 'operatorRequested' ELSE 'collected' END;
  ev.effective_start:=north_star_internal.booking_effective_instant(input->>'start',decision,zone_name,days,input->>'reason'); ev.effective_end:=back;
  IF ev.effective_start<went OR ev.effective_start>=back OR (input->>'moment'='stop' AND ev.effective_start>now_.collected)
    OR (input->>'moment'='collected' AND ev.effective_start<now_.stopped) THEN RAISE EXCEPTION 'booking.momentOrder'; END IF;
  RETURN ev; END $$;

-- The day on which a record of its own that follows this role is needed (RECORD-FOLLOWS-1): the stop
-- of the charge; else, where the record has a day of its own (`planned`), the collection; else none; and
-- whether it is fetched already, so that nobody has to be sent for it (collected, or back). Of
-- the booking that is out or, with none held or confirmed since, of the one that came back last. By the
-- company's calendar, as a date, or as the wall time with its offset (`momentText`).
CREATE FUNCTION north_star_internal.booking_stop_day(owner_entity text,owner_id uuid,slot text,planned boolean,timed boolean,OUT day text,OUT fetched boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT CASE WHEN timed THEN to_char(d.at AT TIME ZONE c.time_zone,'YYYY-MM-DD"T"HH24:MI:SS.MS')||'#'||
      extract(epoch FROM (d.at AT TIME ZONE c.time_zone)-(d.at AT TIME ZONE 'UTC'))::integer::text
      ELSE to_char(d.at AT TIME ZONE c.time_zone,'YYYY-MM-DD') END,f.state='returned' OR m.collected IS NOT NULL
    FROM (SELECT f.* FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      WHERE (f.tenant_id,f.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
        AND (o.entity_id,o.record_id,f.slot_id)=(owner_entity,owner_id,slot) AND f.parent_id IS NULL AND f.state IN ('hold','confirmed','inUse','returned')
      ORDER BY (f.state='inUse') DESC,(f.state IN ('hold','confirmed')) DESC,lower(f.agreed_interval) DESC,f.booking_id LIMIT 1) f
    JOIN platform.inventory_tenant_calendars c ON c.tenant_id=f.tenant_id
    CROSS JOIN LATERAL north_star_internal.booking_moments(f) m
    CROSS JOIN LATERAL (SELECT coalesce(m.stopped,CASE WHEN planned THEN m.collected END) AS at) d
    WHERE f.state IN ('inUse','returned')
$$;

-- Whether this person's press on a booking was carried out before, for a press that is sent again.
CREATE FUNCTION north_star_internal.booking_pressed(key uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.booking_receipts b WHERE (b.tenant_id,b.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
    AND b.actor_id=nullif(current_setting('north_star.principal_id',true),'')::uuid AND b.request_key=key AND NOT b.system_expiry)
$$;

-- Where what is booked is now, for its own page and list (`of_entity` is what is booked) and for those of
-- the records that booked it: with the one who has it, on its way back, or lost; no row where it is home.
-- With the role, whose names a page writes, since when, and the company of the record that has it, in which
-- a person's right to its bookings is asked: what is booked may be shared. It names no record and nobody.
CREATE FUNCTION north_star_internal.booking_places(of_entity text,ids uuid[]) RETURNS TABLE(record_id uuid,slot_id text,place text,since timestamptz,stopped timestamptz,company uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  WITH mine AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e),
  out_ AS (SELECT d.record_id AS id,f.booking_id FROM mine JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id)=(mine.t,mine.e,of_entity)
      JOIN platform.booking_commitments f USING (tenant_id,environment_id,resource_key) WHERE d.record_id=ANY(ids) AND f.state='inUse' AND f.parent_id IS NULL
    UNION ALL SELECT o.record_id,f.booking_id FROM mine JOIN platform.booking_owner_cursors o ON (o.tenant_id,o.environment_id,o.entity_id)=(mine.t,mine.e,of_entity)
      JOIN platform.booking_commitments f USING (tenant_id,environment_id,owner_key) WHERE o.record_id=ANY(ids) AND f.state='inUse' AND f.parent_id IS NULL)
  SELECT out_.id,f.slot_id,CASE WHEN m.collected IS NULL THEN 'out' ELSE 'onTheWay' END,coalesce(m.collected,(SELECT max(u.effective_start)
      FROM north_star_internal.booking_current_evidence(f) u WHERE u.evidence_kind='use' AND NOT u.voided)),m.stopped,o.company_id
    FROM mine JOIN out_ ON true JOIN platform.booking_commitments f ON (f.tenant_id,f.environment_id,f.booking_id)=(mine.t,mine.e,out_.booking_id)
    JOIN platform.booking_owner_cursors o ON (o.tenant_id,o.environment_id,o.owner_key)=(f.tenant_id,f.environment_id,f.owner_key)
    CROSS JOIN LATERAL north_star_internal.booking_moments(f) m
  UNION ALL SELECT d.record_id,NULL,'lost',NULL,NULL,NULL FROM mine JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id)=(mine.t,mine.e,of_entity)
    WHERE d.record_id=ANY(ids) AND north_star_internal.booking_unit_lost(d.resource_key)
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_moments(platform.booking_commitments),
  north_star_internal.booking_charge_ended(platform.booking_commitments),
  north_star_internal.booking_stop_came_off(platform.booking_use_revisions),
  north_star_internal.booking_stop_taken_off(platform.booking_use_revisions,uuid),
  north_star_internal.booking_correct_moment(platform.booking_commitments,platform.booking_use_revisions,jsonb,timestamptz,text,integer),
  north_star_internal.booking_late_moment(platform.booking_commitments,jsonb,timestamptz,text,integer),
  north_star_internal.booking_stop_day(text,uuid,text,boolean,boolean),
  north_star_internal.booking_pressed(uuid),
  north_star_internal.booking_places(text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_stop_day(text,uuid,text,boolean,boolean),
  north_star_internal.booking_pressed(uuid) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_places(text,uuid[]) TO north_star_runtime;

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
    -- RENT-STOPS-1: a stop or a collection that was heard of only after the return.
    IF binding->>'records' IS NOT DISTINCT FROM 'moments' AND input->>'evidenceId' IS NULL THEN
      IF north_star_internal.booking_lost(previous) THEN RAISE EXCEPTION 'booking.lossFirst'; END IF;
      PERFORM north_star_internal.booking_write_evidence(f,north_star_internal.booking_late_moment(f,input,decision,zone_name,actual_day_limit),decision);
    ELSE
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
    PERFORM north_star_internal.booking_write_evidence(f,ev,decision); END IF;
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

-- 0347 whole, plus the two moments of a role whose unit is stock.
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
    AND NOT (command IN ('swap','correctActuals') AND released_binding ? 'stock')
    -- PAUSE-RENT-1: taking a pause back changes neither who has the unit nor when. RENT-STOPS-1: nor does
    -- another time for the stop or the collection (booking_correct_moment touches no use).
    AND NOT (command='correctActuals' AND coalesce(released_binding->>'records','') IN ('pauses','losses','moments')) THEN RAISE EXCEPTION 'booking.stockLinkedRole'; END IF;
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
  IF command IN ('start','return','swap','correctActuals') AND released_binding ? 'stock' THEN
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
  IF command IN ('correctActuals','recordExisting') AND released_binding->>'records' IS DISTINCT FROM 'losses' THEN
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
      IF prior_fact.group_id IS NOT NULL AND (command IN ('confirm','cancel','changeInterval') OR (command='correctActuals' AND input ? 'takeBack')) THEN RAISE EXCEPTION 'booking.groupOperationRequired'; END IF;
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
      -- HIRE-RIGHT-1: the clock's own "no show" (settled above, in this press or since the page
      -- was read) is the one step a late hand-over may be behind.
      IF expected_rev IS DISTINCT FROM prior_fact.revision
        AND NOT (command='start' AND prior_fact.state='noShow' AND expected_rev=prior_fact.revision-1
          AND EXISTS (SELECT FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id,h.booking_id,h.revision,h.operation)=
            (t,e,prior_fact.booking_id,prior_fact.revision,'markNoShow') AND h.before_fact->>'state'='confirmed'))
        THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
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
        ELSIF command='return' AND released_binding->>'records' IS NOT DISTINCT FROM 'losses' THEN
          -- LOST-UNIT-1B: often heard of weeks later. The hand-over is the only bound (booking_close_evidence).
          IF input ? 'returnedQuantity' OR prior_fact.kind<>'unit' OR input->>'effectiveAt' IS NULL THEN RAISE EXCEPTION 'booking.invalidEffectiveTime'; END IF;
          effective:=north_star_internal.booking_effective_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',36525,input->>'reason');
        ELSE
          effective:=north_star_internal.booking_effective_instant(input->>'effectiveAt',decision,prior_fact.calendar->>'zone',(prior_fact.binding->>'maxBackdateDays')::integer,input->>'reason'); END IF;
        -- A unit that is stock moves with its correction: only the last use of the booking, and one end of it.
        IF command='correctActuals' AND released_binding ? 'stock' AND (dest.resource_key IS DISTINCT FROM diary.resource_key OR input ?& ARRAY['start','end']
          OR EXISTS (SELECT FROM north_star_internal.booking_current_evidence(prior_fact) u JOIN platform.booking_use_revisions n ON
              (n.tenant_id,n.environment_id,n.booking_id,n.evidence_id,n.revision)=(u.tenant_id,u.environment_id,u.booking_id,(input->>'evidenceId')::uuid,(input->>'evidenceRevision')::integer)
            WHERE u.evidence_kind='use' AND NOT u.voided AND u.evidence_id<>n.evidence_id AND n.evidence_kind='use'
              AND (u.effective_start>n.effective_start OR input ? 'start'))) THEN RAISE EXCEPTION 'booking.correctionNotLast'; END IF;
        -- HIRE-RIGHT-1: never one the record has booked something else after.
        IF command='start' AND prior_fact.state='noShow' AND NOT north_star_internal.booking_may_go_out_late(prior_fact,decision)
          THEN RAISE EXCEPTION 'booking.closed'; END IF;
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
  IF role_binding->>'records' IN ('moments','losses') THEN
    answer:=answer||jsonb_build_object('moments',(SELECT to_jsonb(m) FROM platform.booking_commitments f
      CROSS JOIN LATERAL north_star_internal.booking_moments(f) m WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,live_id)),
      -- BATCH-279: also of the one that is back, for the undo of a list that said so.
      'collected',(SELECT (north_star_internal.booking_moments(f)).collected FROM platform.booking_commitments f
        WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,coalesce(live_id,latest_id)))); END IF;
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
      -- And a stop planned for later that was taken off, which counts again once that is put right.
      ||CASE WHEN f.moments THEN jsonb_build_object('off',(SELECT max(v.effective_start) FROM platform.booking_commitments b
        CROSS JOIN LATERAL north_star_internal.booking_current_evidence(b) v WHERE (b.tenant_id,b.environment_id,b.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
          AND north_star_internal.booking_stop_taken_off(v,(SELECT s.evidence_id FROM north_star_internal.booking_current_evidence(b) s
            WHERE s.evidence_kind='pause' AND s.reason='operatorRequested' AND NOT s.voided AND s.effective_start=(north_star_internal.booking_moments(b)).stopped LIMIT 1)))) ELSE '{}'::jsonb END
      ||CASE WHEN f.moments AND f.state='returned' THEN jsonb_build_object('back',(SELECT max(v.effective_end) FROM platform.booking_commitments b
        CROSS JOIN LATERAL north_star_internal.booking_current_evidence(b) v WHERE (b.tenant_id,b.environment_id,b.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
          AND v.evidence_kind='use' AND NOT v.voided)) ELSE '{}'::jsonb END ORDER BY f.slot_id) FROM latest f),'[]'::jsonb) END
$$;

-- 0352 whole, plus this packet's parts: closed for a signed-in owner until a review of their own.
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
      -- PAPER-NAMES-1: a field of a linked record, printed.
      ('addDocumentTemplateRevision','$.**.via'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      -- EXCHANGE-ASKS-1: what an exchange asks, and the record it is written down as.
      ('addBookingSlotTasks','$.**.asks'),
      ('addBookingSlotTasks','$.**.placeChanges'),
      -- KIND-COUNT-1: what is booked by its name is asked for by kind too.
      ('addBookingSlotTasks','$.**.byKind'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- BILL-PRICE-1: a bill at another price than its goods came in at.
      ('declareStockCosts','$.**.billPrice'),
      -- PRICE-LIST-ANY-1: a formula over amounts people typed on saved records.
      ('addDerivedValue','$.**.savedRecords'),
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

-- 0352 whole, plus the two moments.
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
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.byKind) || exists(@.moments))')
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
