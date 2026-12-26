-- LOST-UNIT-1B: the booked one is lost: its use ends on the day it was lost, nothing comes back,
-- and what stock says of it leaves by an issue of its own. And that is taken back.
--
-- No new command, state, permission, role or table. The booking engine's own `return` and
-- `correctActuals` do both, on operations of a role whose binding says `records: losses`:
--   return          the use ends on a stated moment, as far back as its hand-over. The unit does not
--                   come back, so no transfer is asked for; where it had left as stock, one of its
--                   item must leave the place it stands at in the same transaction (an issue).
--   correctActuals  takes exactly that end back, however long ago the day was. The use goes on, and
--                   what had left stock must come back to that place in the same transaction.
-- Both ask the role's own right to return, the undo too: who may say it is lost may take it back.
-- Until it is taken back no correction, hand-over or return touches that use.
-- A release without such an operation calls none of the new branches.
CREATE FUNCTION north_star_internal.booking_records_losses(t uuid,e uuid,r uuid,action text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
    WHERE op->>'operationId'=action AND op#>>'{booking,records}'='losses')
$$;

-- What this event says of a loss: `lost`, `found` when one is taken back, else null.
CREATE FUNCTION north_star_internal.booking_loss_event(h platform.booking_history) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN (h.before_fact->>'state',h.after_fact->>'state') IN (('inUse','returned'),('returned','inUse'))
    AND EXISTS (SELECT FROM platform.booking_receipts b WHERE (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id)
      AND NOT b.system_expiry AND north_star_internal.booking_records_losses(b.tenant_id,b.environment_id,b.release_id,b.operation_id))
    THEN CASE h.after_fact->>'state' WHEN 'returned' THEN 'lost' ELSE 'found' END END
$$;

-- Did this booking end because its unit was lost, and does that stand?
CREATE FUNCTION north_star_internal.booking_lost(f platform.booking_commitments) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT f.state='returned' AND coalesce((SELECT north_star_internal.booking_loss_event(h)='lost' FROM platform.booking_history h
    WHERE (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id) ORDER BY h.revision DESC LIMIT 1),false)
$$;

-- Is this one lost: the last thing that happened to it was a use that ended so.
CREATE FUNCTION north_star_internal.booking_unit_lost(of_key uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT north_star_internal.booking_lost(f) FROM platform.booking_use_revisions u
    JOIN platform.booking_commitments f ON (f.tenant_id,f.environment_id,f.booking_id)=(u.tenant_id,u.environment_id,u.booking_id)
    WHERE u.resource_key=of_key AND u.evidence_kind='use' AND f.resource_key=of_key
    ORDER BY u.effective_start DESC,u.recorded_at DESC LIMIT 1),false)
$$;

-- Where the unit of this booking stands in stock since it left: the way out that nothing brought
-- back, with the lot or serial number it left under. Null when no hand-over of it moved stock.
CREATE FUNCTION north_star_internal.booking_stock_stands(t uuid,e uuid,b uuid,of_key uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_strip_nulls(jsonb_build_object('itemId',a.reviewed#>>'{lines,0,itemId}','locationId',a.reviewed#>>'{lines,0,toLocationId}',
      'trackingNumber',a.reviewed#>>'{lines,0,trackingNumber}'))
    FROM platform.inventory_document_grants a JOIN platform.booking_resources d ON d.resource_key=of_key
      AND (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=(a.tenant_id,a.environment_id,a.source_entity_id,a.source_record_id)
    WHERE a.reviewed ? 'custody' AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(t,e,b::text)
      AND NOT a.reviewed->'custody' @> '{"corrects":"time"}' AND north_star_internal.booking_stock_open(a,NULL)
    ORDER BY a.consumed_at DESC LIMIT 1
$$;

-- 0293 whole: a loss, and one that is taken back, bring no transfer.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_paired() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE same boolean:=(NEW.after_fact->>'resource_key') IS NOT DISTINCT FROM (NEW.before_fact->>'resource_key');
  was boolean:=(NEW.before_fact->>'state') IS NOT DISTINCT FROM 'inUse'; now_out boolean:=(NEW.after_fact->>'state') IS NOT DISTINCT FROM 'inUse';
  link text; key text; fixed boolean:=north_star_internal.booking_stock_corrected(NEW); lost text:=north_star_internal.booking_loss_event(NEW);
  stands jsonb; BEGIN
  -- LOST-UNIT-1B: nothing comes back, or what had left does. As many pieces must leave the place it
  -- stands at, or come back to it, as this transaction says are lost or found there; and of an item
  -- followed by number, under the very number that left: another of its kind is another one.
  IF lost IS NOT NULL THEN
    stands:=north_star_internal.booking_stock_stands(NEW.tenant_id,NEW.environment_id,NEW.booking_id,(NEW.after_fact->>'resource_key')::uuid);
    IF stands IS NOT NULL AND (SELECT coalesce(sum(CASE lost WHEN 'lost' THEN -m.quantity_delta ELSE m.quantity_delta END),0) FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.item_id::text,m.location_id::text)=(NEW.tenant_id,NEW.environment_id,stands->>'itemId',stands->>'locationId')
          AND m.effect=CASE lost WHEN 'lost' THEN 'issue' ELSE 'return' END AND age(m.xmin)<=0
          AND (stands->>'trackingNumber' IS NULL OR EXISTS (SELECT FROM platform.inventory_document_grants a CROSS JOIN LATERAL jsonb_array_elements(a.reviewed->'lines') line
            WHERE (a.tenant_id,a.environment_id,a.transaction_id)=(m.tenant_id,m.environment_id,m.transaction_id) AND line->>'itemId'=m.item_id::text
              AND north_star_internal.stock_number_key(line->>'trackingNumber')=north_star_internal.stock_number_key(stands->>'trackingNumber'))))
      <(SELECT count(*) FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id)=(NEW.tenant_id,NEW.environment_id) AND age(h.xmin)<=0
          AND north_star_internal.booking_loss_event(h)=lost AND north_star_internal.booking_stock_stands(h.tenant_id,h.environment_id,h.booking_id,(h.after_fact->>'resource_key')::uuid)=stands)
      THEN RAISE EXCEPTION 'booking.lossStockRequired'; END IF;
    RETURN NULL; END IF;
  IF NOT fixed AND ((was AND now_out AND same) OR NOT (was OR now_out)) THEN RETURN NULL; END IF;
  SELECT north_star_internal.booking_stock_link(NEW.tenant_id,NEW.environment_id,b.release_id,NEW.after_fact->>'slot_id'),b.request_key::text
    INTO link,key FROM platform.booking_receipts b
    WHERE (b.tenant_id,b.environment_id,b.receipt_id)=(NEW.tenant_id,NEW.environment_id,NEW.receipt_id);
  IF fixed THEN
    -- A unit that left before its role was linked to stock has none to correct.
    IF NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
        AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(NEW.tenant_id,NEW.environment_id,NEW.booking_id::text)
        AND a.reviewed#>>'{custody,requestKey}' IS DISTINCT FROM key) THEN
      -- Handed over again, after its role was linked: that one needs its stock.
      IF NOT north_star_internal.booking_is_handover(NEW) THEN RETURN NULL; END IF;
      fixed:=false; END IF; END IF;
  IF fixed THEN
    IF link IS NULL THEN RAISE EXCEPTION 'booking.stockLinkRemoved'; END IF;
    IF NOT north_star_internal.booking_stock_true(NEW.tenant_id,NEW.environment_id,NEW.booking_id) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF;
    IF (was AND now_out AND same) OR NOT (was OR now_out) THEN RETURN NULL; END IF; END IF;
  -- A unit that left before its role was linked to stock has none to bring back.
  IF was AND EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(NEW.tenant_id,NEW.environment_id,NEW.booking_id::text)
      AND north_star_internal.booking_stock_open(a,key)) THEN
    -- The unit left as stock and this release no longer links its role: say that,
    -- not "use Return", which is what the person did.
    IF link IS NULL THEN RAISE EXCEPTION 'booking.stockLinkRemoved'; END IF;
    IF NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
        (NEW.tenant_id,NEW.environment_id,NEW.booking_id::text,'back')
      AND north_star_internal.booking_stock_matches(a,NEW,'back')) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF; END IF;
  IF now_out AND link IS NOT NULL AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
    AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
      (NEW.tenant_id,NEW.environment_id,NEW.booking_id::text,'out')
    AND north_star_internal.booking_stock_matches(a,NEW,'out')) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF;
  RETURN NULL; END $$;

-- 0254 whole, plus: a lost one is kept for nobody.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_booked(t uuid,e uuid,r uuid,c uuid,at_item uuid,at_place uuid)
RETURNS TABLE(entity_id text,record_id uuid,item_id uuid,location_id uuid,is_out boolean)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE link jsonb; decision timestamptz:=north_star_internal.booking_now(); BEGIN
  RETURN QUERY SELECT o.entity_id,o.record_id,o.item,o.place,true FROM (SELECT DISTINCT ON (d.resource_key) d.entity_id,d.record_id,
      (a.reviewed#>>'{lines,0,itemId}')::uuid AS item,(a.reviewed#>>'{lines,0,toLocationId}')::uuid AS place
    FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    JOIN platform.inventory_document_grants a ON a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
        (f.tenant_id,f.environment_id,f.booking_id::text,'out')
      -- Not one an exchange brought back. Written out, not a call for each unit: a
      -- slip of many lines asks this for every unit that is out.
      AND NOT EXISTS (SELECT FROM platform.inventory_document_grants b WHERE b.consumed_at IS NOT NULL AND b.reviewed ? 'custody'
        AND (b.tenant_id,b.environment_id,b.reviewed#>>'{custody,bookingId}',b.reviewed#>>'{custody,phase}',coalesce(b.reviewed#>>'{custody,leg}',''))=
          (a.tenant_id,a.environment_id,f.booking_id::text,'back',coalesce(a.reviewed#>>'{custody,leg}','')))
    WHERE (f.tenant_id,f.environment_id,f.state,d.company_id)=(t,e,'inUse',c)) o
    WHERE at_item IS NULL OR (o.item,o.place)=(at_item,at_place);
  FOR link IN SELECT value FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') LOOP
    RETURN QUERY EXECUTE format('SELECT $5,u.record_id,u.%1$I,u.%2$I,false FROM north_star_module.%3$I u
        JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=($1,$2,$5,u.record_id)
        WHERE (u.tenant_id,u.environment_id,u.legal_entity_id)=($1,$2,$3) AND u.archived_at IS NULL
          AND ($6 IS NULL OR (u.%1$I,u.%2$I)=($6,$7))
          AND EXISTS (SELECT FROM platform.booking_commitments f WHERE f.resource_key=d.resource_key AND (f.state=''inUse''
            OR (f.state=''confirmed'' AND upper(f.occupied_interval)>$4) OR (f.state=''hold'' AND f.deadline>$4)))
          AND NOT EXISTS (SELECT FROM platform.booking_commitments f JOIN platform.inventory_document_grants a
            ON a.consumed_at IS NOT NULL AND a.reviewed ? ''custody''
              AND (a.tenant_id,a.environment_id,a.reviewed#>>''{custody,bookingId}'',a.reviewed#>>''{custody,phase}'')=
                (f.tenant_id,f.environment_id,f.booking_id::text,''out'')
            WHERE f.resource_key=d.resource_key AND f.state=''inUse'')
          -- One that is lost stands nowhere, whoever booked it for later.
          AND NOT north_star_internal.booking_unit_lost(d.resource_key)',link->>'item',link->>'place',link->>'tab')
      USING t,e,c,decision,link->>'entity',at_item,at_place; END LOOP; END $$;

-- 0343 whole, plus the two lines of a loss.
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
    -- A return is as old as the return, not as the hand-over before it.
    IF binding->>'records' IS DISTINCT FROM 'losses' AND (decision AT TIME ZONE zone_name)::date-(CASE WHEN ev.evidence_kind IN ('use','assignment') AND NOT input ? 'start'
        AND (input ? 'end' OR input ? 'takeBack') THEN coalesce(ev.effective_end,ev.effective_start) ELSE ev.effective_start END AT TIME ZONE zone_name)::date>actual_day_limit THEN RAISE EXCEPTION 'booking.effectiveTimeOutsideBound'; END IF;
    -- LOST-UNIT-1B: one that was lost is put right by taking the loss back, and by nothing else.
    IF north_star_internal.booking_lost(previous) IS DISTINCT FROM (binding->>'records' IS NOT DISTINCT FROM 'losses') THEN RAISE EXCEPTION 'booking.lossFirst'; END IF;
    IF binding->>'records' IS NOT DISTINCT FROM 'losses' AND NOT input ? 'takeBack' THEN RAISE EXCEPTION 'booking.invalidCorrection'; END IF;
    IF input ? 'takeBack' THEN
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

-- 0293 whole, plus the right, the day and the role of a loss.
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
    -- PAUSE-RENT-1: taking a pause back changes neither who has the unit nor when.
    AND NOT (command='correctActuals' AND coalesce(released_binding->>'records','') IN ('pauses','losses')) THEN RAISE EXCEPTION 'booking.stockLinkedRole'; END IF;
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

-- 0293 whole, plus the last line.
CREATE OR REPLACE FUNCTION north_star_internal.booking_owner_corrections(own platform.booking_owner_cursors,operations jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT jsonb_agg(jsonb_build_object('slotId',b.slot_id,'bookingId',b.booking_id,'revision',b.revision,'state',b.state,
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(b)),'evidenceId',u.evidence_id,'evidenceRevision',u.revision,
      'handedOver',u.effective_start,'returned',u.effective_end,'exchanged',u.legs>1,
      -- The press that recorded a return: a record it opened is found by it.
      'pressed',(SELECT receipt.request_key FROM platform.booking_history h JOIN platform.booking_receipts receipt USING (tenant_id,environment_id,receipt_id)
        WHERE (h.tenant_id,h.environment_id,h.booking_id)=(b.tenant_id,b.environment_id,b.booking_id) AND b.state='returned'
          AND north_star_internal.booking_is_return(h) ORDER BY h.revision DESC LIMIT 1),
      -- Down time recorded in it, which goes with it or moves with its return.
      'paused',(SELECT count(*) FROM north_star_internal.booking_current_evidence(b) p WHERE p.evidence_kind='pause' AND NOT p.voided),
      -- A planned stop of the charge that its return took off, which counts again once it was back later.
      'stop',(SELECT min(p.effective_start) FROM north_star_internal.booking_current_evidence(b) p WHERE north_star_internal.booking_stop_passed(p)),
      -- Who else had the same one while a correction can still reach, each named only to a person who may read it.
      'others',(SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('start',x.effective_start,'end',x.effective_end,
          'by',CASE WHEN EXISTS (SELECT FROM platform.current_policy_memberships m
              JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
              JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE (m.tenant_id,m.environment_id,m.principal_id)=(b.tenant_id,b.environment_id,nullif(current_setting('north_star.principal_id',true),'')::uuid)
                AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=o.company_id)
                AND (g.permission_id,g.resource_id)=(f.binding->>'ownerReadPermission',o.entity_id))
            THEN jsonb_build_object('entityId',o.entity_id,'recordId',o.record_id) END)) ORDER BY x.effective_start),'[]')
        FROM (SELECT DISTINCT ON (y.booking_id,y.evidence_id) y.* FROM platform.booking_use_revisions y WHERE y.resource_key=b.resource_key AND y.evidence_kind='use'
            AND y.booking_id<>b.booking_id ORDER BY y.booking_id,y.evidence_id,y.revision DESC) x
          JOIN platform.booking_commitments f ON f.booking_id=x.booking_id JOIN platform.booking_owner_cursors o ON o.owner_key=f.owner_key
        WHERE NOT x.voided AND coalesce(x.effective_end,'infinity')>u.effective_start-make_interval(days=>(op#>>'{booking,maxCorrectionAgeDays}')::integer)),
      'agreed',jsonb_build_object('start',lower(b.agreed_interval),'end',upper(b.agreed_interval))) ORDER BY b.slot_id)
    FROM jsonb_array_elements(operations) op
    CROSS JOIN LATERAL (SELECT f.* FROM platform.booking_commitments f WHERE (f.tenant_id,f.environment_id,f.owner_key,f.slot_id)=
        (own.tenant_id,own.environment_id,own.owner_key,op#>>'{booking,slotId}') AND f.parent_id IS NULL AND f.group_id IS NULL AND f.state IN ('inUse','returned')
      ORDER BY (f.state='inUse') DESC,(SELECT max(h.recorded_at) FROM platform.booking_history h WHERE
        (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)) DESC,f.booking_id LIMIT 1) b
    CROSS JOIN LATERAL (SELECT ev.*,count(*) OVER () AS legs FROM north_star_internal.booking_current_evidence(b) ev WHERE ev.evidence_kind='use' AND NOT ev.voided
      ORDER BY ev.effective_start DESC LIMIT 1) u
    WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='correctActuals' AND NOT op->'booking' ? 'records' AND op#>>'{booking,kind}'='unit' AND op#>>'{booking,ownerEntity}'=own.entity_id
      -- One that is lost is put right by taking the loss back.
      AND NOT north_star_internal.booking_lost(b)
$$;

-- Until when the other bookings of the record had what they booked: the last one that came back, or was
-- lost, or that nobody hands over and is past; 'infinity' while one is out or still to come; null without
-- another. The record's own time ends with the last of them and of the loss.
CREATE FUNCTION north_star_internal.booking_others_until(f platform.booking_commitments) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT max(CASE WHEN x.state='returned' THEN (SELECT max(ev.effective_end) FROM north_star_internal.booking_current_evidence(x) ev
          WHERE ev.evidence_kind='use' AND NOT ev.voided)
      WHEN x.state='inUse' OR upper(x.agreed_interval)>north_star_internal.booking_now() THEN 'infinity'
      -- Its hours over, the engine calls one that nobody hands over 'completed'.
      WHEN x.state IN ('confirmed','completed') AND x.fulfilment_mode<>'tracked' THEN upper(x.agreed_interval) END)
    FROM platform.booking_commitments x
    WHERE (x.tenant_id,x.environment_id,x.owner_key)=(f.tenant_id,f.environment_id,f.owner_key) AND x.parent_id IS NULL
      AND x.booking_id<>f.booking_id AND x.binding->>'operation' IS DISTINCT FROM 'recordOutage'
      AND (x.state IN ('confirmed','completed','inUse','returned') OR x.state='hold' AND x.deadline>north_star_internal.booking_now())
$$;

-- The roles of this record whose last booking ended because its unit was lost, for its page and for
-- what its charges ask: they stop on that day, whatever the price rule says of an early return.
CREATE FUNCTION north_star_internal.booking_owner_losses(own platform.booking_owner_cursors,operations jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT jsonb_agg(jsonb_build_object('slotId',b.slot_id,'bookingId',b.booking_id,'resourceId',d.record_id,
      'agreed',jsonb_build_object('start',lower(b.agreed_interval),'end',upper(b.agreed_interval)),
      'since',u.since,'until',u.until,'exchanged',u.legs>1,'othersUntil',north_star_internal.booking_others_until(b)) ORDER BY b.slot_id)
    FROM jsonb_array_elements(operations) op
    CROSS JOIN LATERAL (SELECT f.* FROM platform.booking_commitments f WHERE (f.tenant_id,f.environment_id,f.owner_key,f.slot_id)=
        (own.tenant_id,own.environment_id,own.owner_key,op#>>'{booking,slotId}') AND f.parent_id IS NULL AND f.state IN ('inUse','returned')
      ORDER BY (f.state='inUse') DESC,(SELECT max(h.recorded_at) FROM platform.booking_history h WHERE
        (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)) DESC,f.booking_id LIMIT 1) b
    JOIN platform.booking_resources d ON d.resource_key=b.resource_key
    CROSS JOIN LATERAL (SELECT min(ev.effective_start) AS since,max(ev.effective_end) AS until,count(*) AS legs
      FROM north_star_internal.booking_current_evidence(b) ev WHERE ev.evidence_kind='use' AND NOT ev.voided) u
    WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='return' AND op#>>'{booking,records}'='losses' AND op#>>'{booking,ownerEntity}'=own.entity_id
      AND north_star_internal.booking_lost(b)
$$;

-- 0343 whole, plus which booking needs another unit.
CREATE OR REPLACE FUNCTION north_star_internal.booking_live_answer(own platform.booking_owner_cursors,operations jsonb,as_of timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE bookings jsonb; reasons jsonb; exchanged jsonb; lapsed jsonb; down jsonb; corrections jsonb; stock jsonb; undone jsonb; corrected jsonb; lost jsonb; zone text; BEGIN
  SELECT coalesce(jsonb_agg(north_star_internal.booking_usage_terms(to_jsonb(f))||jsonb_build_object(
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(f)),'deadline',f.deadline)
      -- LOST-UNIT-1B: it keeps its unit, its hours and its stage, and needs another one.
      ||CASE WHEN f.kind='unit' AND f.state IN ('hold','confirmed') AND north_star_internal.booking_unit_lost(f.resource_key) THEN '{"unitLost":true}'::jsonb ELSE '{}'::jsonb END ORDER BY f.slot_id,f.booking_id),'[]'::jsonb)
    INTO bookings FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(own.tenant_id,own.environment_id) AND f.owner_key=own.owner_key
      AND f.state IN ('hold','confirmed','inUse') AND f.parent_id IS NULL AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage';
  -- Bounded by the roles on the owner (one live booking per role); kept as a guard.
  IF jsonb_array_length(bookings)>512 THEN RAISE EXCEPTION 'booking.usageLimit'; END IF;
  SELECT c.time_zone INTO zone FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=own.tenant_id;
  exchanged:=north_star_internal.booking_owner_exchanges(own);
  reasons:=north_star_internal.booking_exchange_reasons(own);
  -- HIRE-RIGHT-1: the last booking of a role that ended without a hand-over, while the role
  -- still takes a hand-over that late and nothing else is booked in it.
  SELECT jsonb_agg(north_star_internal.booking_usage_terms(to_jsonb(f))||jsonb_build_object(
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(f)),'deadline',f.deadline)
      ||CASE WHEN f.kind='unit' AND north_star_internal.booking_unit_lost(f.resource_key) THEN '{"unitLost":true}'::jsonb ELSE '{}'::jsonb END ORDER BY f.slot_id) INTO lapsed
    FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(own.tenant_id,own.environment_id) AND f.owner_key=own.owner_key AND f.state='noShow'
      AND north_star_internal.booking_may_go_out_late(f,north_star_internal.booking_now());
  corrections:=north_star_internal.booking_owner_corrections(own,operations);
  stock:=north_star_internal.booking_owner_stock(own,operations); undone:=north_star_internal.booking_owner_undone(own,operations);
  corrected:=north_star_internal.booking_owner_corrected(own,operations);
  down:=north_star_internal.booking_owner_pauses(own,operations); lost:=north_star_internal.booking_owner_losses(own,operations);
  RETURN jsonb_build_object('schemaVersion','booking.ownerLive/v1','asOf',as_of,
    'ownerRef',jsonb_build_object('entityId',own.entity_id,'recordId',own.record_id),
    'ownerScope',CASE WHEN own.company_id IS NULL THEN '{"kind":"shared"}'::jsonb ELSE jsonb_build_object('kind','company','companyId',own.company_id) END,
    'zone',zone,'bookings',bookings)
    ||CASE WHEN exchanged IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('exchanged',exchanged) END
    -- EXCHANGE-ASKS-1: only where a reason must be typed.
    ||CASE WHEN reasons IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('exchangeReasons',reasons) END
    ||CASE WHEN lapsed IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('lapsed',lapsed) END
    ||CASE WHEN down IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('pauses',down) END
    ||CASE WHEN corrections IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('corrections',corrections) END
    ||CASE WHEN stock IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('stock',stock) END
    ||CASE WHEN undone IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('undone',undone) END
    ||CASE WHEN corrected IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('corrected',corrected) END
    ||CASE WHEN lost IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('lost',lost) END; END $$;

-- What a person reads before a unit is said to be lost, or that is taken back: the use it is about,
-- where stock says it stands, and who booked it for later, each named only to a person who may read
-- that record; a hold that is over counts for nothing.
CREATE FUNCTION north_star_internal.booking_loss_facts(t uuid,e uuid,role_binding jsonb,b uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT jsonb_build_object('bookingId',f.booking_id,'bookingRevision',f.revision,'lost',north_star_internal.booking_lost(f),
      'unit',jsonb_build_object('entityId',d.entity_id,'recordId',d.record_id),'since',u.effective_start,'until',u.effective_end,
      'evidenceId',u.evidence_id,'evidenceRevision',u.revision,'zone',f.calendar->>'zone','inSet',f.group_id IS NOT NULL,
      'stands',north_star_internal.booking_stock_stands(t,e,f.booking_id,f.resource_key),'othersUntil',north_star_internal.booking_others_until(f),
      'later',(SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('start',lower(n.agreed_interval),'end',upper(n.agreed_interval),
          'by',CASE WHEN EXISTS (SELECT FROM platform.current_policy_memberships m
              JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
              JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,nullif(current_setting('north_star.principal_id',true),'')::uuid)
                AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=o.company_id)
                AND (g.permission_id,g.resource_id)=(n.binding->>'ownerReadPermission',o.entity_id))
            THEN jsonb_build_object('entityId',o.entity_id,'recordId',o.record_id) END)) ORDER BY lower(n.agreed_interval),n.booking_id),'[]')
        FROM platform.booking_commitments n JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE (n.tenant_id,n.environment_id,n.resource_key)=(t,e,f.resource_key) AND n.booking_id<>f.booking_id AND n.parent_id IS NULL
          AND n.binding->>'operation' IS DISTINCT FROM 'recordOutage'
          AND (n.state='confirmed' AND upper(n.agreed_interval)>north_star_internal.booking_now() OR n.state='hold' AND n.deadline>north_star_internal.booking_now()
            -- Over already, and it may still be written down as handed over.
            OR n.state IN ('confirmed','noShow') AND lower(n.agreed_interval)>=u.effective_start AND north_star_internal.booking_may_go_out_late(n,north_star_internal.booking_now()))))
    FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    LEFT JOIN LATERAL (SELECT * FROM north_star_internal.booking_current_evidence(f) v WHERE v.evidence_kind='use' AND NOT v.voided
      ORDER BY v.effective_start DESC LIMIT 1) u ON true
    WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,b)
$$;

-- 0292 whole: the two operations of a loss are read as a step reads Hand over and Return.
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
  RETURN answer;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

-- The steps an action had in the release it was pressed in, for the action that takes that press back.
CREATE FUNCTION north_star_internal.pressed_steps(released uuid,operation_id text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_agg(jsonb_build_object('stepId',step->>'stepId','operationId',step->>'operationId'))
    FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.operation-catalog')->'operations') op
    CROSS JOIN LATERAL jsonb_array_elements(op#>'{effect,linkedSteps}') step
    WHERE op->>'operationId'=operation_id AND jsonb_typeof(op#>'{effect,linkedSteps}')='array'
$$;
REVOKE ALL ON FUNCTION north_star_internal.pressed_steps(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.pressed_steps(uuid,text) TO north_star_runtime;

-- LOST-UNIT-2: the names of the roles that hold all of these rights, and the reads of the cost or the
-- tick that stands for them (0301), and that somebody has in this company, for a person who may press but not do all of it. It tells no right, no person and nothing
-- of what a role may see; and nothing at all to who has not got the first of them, the press's own.
CREATE FUNCTION platform.roles_holding(company uuid,rights text[],costs text[]) RETURNS TABLE (role_key text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH mine AS (SELECT north_star_internal.trusted_tenant_id() t,north_star_internal.trusted_environment_id() e,
      nullif(current_setting('north_star.principal_id',true),'')::uuid p),
  held AS (SELECT m.principal_id,r.role_id,r.role_key,g.permission_id FROM mine
    JOIN platform.current_policy_memberships m ON (m.tenant_id,m.environment_id)=(mine.t,mine.e)
    JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id=company) AND g.permission_id=ANY(rights||costs||'northstar.roles:permission.stock_cost_unseen'::text))
  SELECT held.role_key FROM held WHERE cardinality(rights)>0
    AND EXISTS (SELECT FROM held own,mine WHERE (own.principal_id,own.permission_id)=(mine.p,rights[1]))
  GROUP BY held.role_id,held.role_key
  HAVING count(DISTINCT held.permission_id) FILTER (WHERE held.permission_id=ANY(rights))=(SELECT count(DISTINCT r) FROM unnest(rights) r)
    AND (bool_or(held.permission_id='northstar.roles:permission.stock_cost_unseen')
      OR count(DISTINCT held.permission_id) FILTER (WHERE held.permission_id=ANY(costs))=(SELECT count(DISTINCT r) FROM unnest(costs) r)) ORDER BY 1
$$;
REVOKE ALL ON FUNCTION platform.roles_holding(uuid,text[],text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.roles_holding(uuid,text[],text[]) TO north_star_runtime;

REVOKE ALL ON FUNCTION north_star_internal.booking_records_losses(uuid,uuid,uuid,text),
  north_star_internal.booking_loss_event(platform.booking_history),
  north_star_internal.booking_lost(platform.booking_commitments),
  north_star_internal.booking_unit_lost(uuid),
  north_star_internal.booking_stock_stands(uuid,uuid,uuid,uuid),
  north_star_internal.booking_owner_losses(platform.booking_owner_cursors,jsonb),
  north_star_internal.booking_others_until(platform.booking_commitments),
  north_star_internal.booking_loss_facts(uuid,uuid,jsonb,uuid) FROM PUBLIC;

-- 0346 whole (MOVE-IN-BOOKS-1), plus: one that is lost stands at no place. Its piece left stock, so
-- counting it at its yard would refuse the hand-over of those that do stand there.
CREATE OR REPLACE FUNCTION north_star_internal.unit_place_counts(t uuid,e uuid,r uuid,c uuid,of_item uuid,own text)
RETURNS TABLE(place uuid,pieces numeric,units bigint,goes_out boolean,moves bigint)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE fact record; link jsonb; away uuid[]; parts text[]; BEGIN
  SELECT key AS tab,value AS cols INTO fact FROM jsonb_each(north_star_internal.booked_stock_plan(t,e,r)->'facts') LIMIT 1;
  SELECT coalesce(array_agg(b.record_id),'{}') INTO away FROM north_star_internal.booking_stock_booked(t,e,r,c,NULL,NULL) b WHERE b.is_out;
  parts:=ARRAY[format('SELECT m.%I::uuid AS place,m.%I::numeric AS piece,0 AS unit,false AS outs,1 AS moved FROM north_star_module.%I m
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id,m.%I)=($1,$2,$3,$4) AND m.archived_at IS NULL %s',
    fact.cols->>'locationId',fact.cols->>'quantityDelta',fact.tab,fact.cols->>'itemId',
    CASE WHEN own IS NOT NULL THEN format('AND m.%I=$5',fact.cols->>'trackingNumber') END)];
  FOR link IN SELECT DISTINCT ON (x->>'tab',x->>'item',x->>'place') x FROM jsonb_array_elements(north_star_internal.booked_stock_plan(t,e,r)->'links') x LOOP
    parts:=parts||format('SELECT u.%I,0,1,false,0 FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.%I)=($1,$2,$3,$4)
      AND u.archived_at IS NULL AND u.record_id<>ALL($6)
      AND NOT EXISTS (SELECT FROM platform.booking_resources d WHERE (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=($1,$2,%L,u.record_id)
        AND north_star_internal.booking_unit_lost(d.resource_key)) %s',link->>'place',link->>'tab',link->>'item',link->>'entity',
      CASE WHEN own IS NULL THEN '' WHEN link->'numbers'='[]' THEN 'AND false'
        ELSE format('AND north_star_internal.stock_number_key(u.%I::text)=$5',link#>>'{numbers,0}') END); END LOOP;
  parts:=parts||format('SELECT h.location_id,0,1,false,0 FROM north_star_internal.%s h WHERE h.is_out AND h.item_id=$4',
    CASE WHEN own IS NULL THEN 'booking_stock_held($1,$2,$7,$3,NULL,NULL)' ELSE 'booking_stock_numbers($1,$2,$7,$3,NULL,NULL,$5)' END);
  FOR link IN SELECT DISTINCT jsonb_build_object('tab',ent->>'physicalTableName','item',i#>>'{relationColumn,physicalName}','out',o#>>'{relationColumn,physicalName}')
      FROM (SELECT north_star_internal.inventory_stock_plan(t,e,r) AS doc) plan, jsonb_array_elements(plan.doc#>'{documentStock,operations}') op,
        jsonb_array_elements(plan.doc->'entities') ent,jsonb_array_elements(plan.doc->'relations') i,jsonb_array_elements(plan.doc->'relations') o
      WHERE op#>>'{block,effect}'='transfer' AND ent->>'entityId'=op#>>'{block,header,entity}'
        AND i->>'relationId'=op#>>'{block,roles,item}' AND o->>'relationId'=op#>>'{block,roles,outLocation}' LOOP
    parts:=parts||format('SELECT DISTINCT u.%I,0::numeric,0,true,0 FROM north_star_module.%I u WHERE (u.tenant_id,u.environment_id,u.legal_entity_id,u.%I)=($1,$2,$3,$4)
      AND u.archived_at IS NULL',link->>'out',link->>'tab',link->>'item'); END LOOP;
  RETURN QUERY EXECUTE 'SELECT x.place,sum(x.piece),sum(x.unit),bool_or(x.outs),sum(x.moved) FROM ('||array_to_string(parts,' UNION ALL ')||') x(place,piece,unit,outs,moved)
    WHERE x.place IS NOT NULL GROUP BY 1' USING t,e,c,of_item,own,away,r; END $$;

-- 0346 whole: what this packet adds stays closed for a signed-in owner until a review of its own
-- (STAFF_PARTS_CLOSED holds the same). CREATE OR REPLACE keeps the grants.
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
      ('addLinkedStep','$.**.above')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

-- 0346 whole, plus the loss: no ready form writes it.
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
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses))')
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
