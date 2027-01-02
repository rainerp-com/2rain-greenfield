-- PICK-1: a booking that ends so long after it begins. The company chose the length, so
-- nobody types an end, and the database works it out from the start it takes itself: the
-- same press again is the same command, whenever it comes. Hours are counted as they pass,
-- days by the calendar of the business: three days from ten in the morning is ten in the
-- morning, also where the clocks change in between. An hour that is not there that day is
-- the next one that is. Only a booking that is made may say a length: whoever changes one
-- types its hours. What a booking says it is booked for is told by what was agreed wherever
-- a start or an end was not typed.
DO $$ DECLARE one record; said text; BEGIN FOR one IN SELECT * FROM (VALUES
    ('north_star_internal.booking_resolve_window(jsonb,jsonb,timestamptz,platform.booking_interval)',1,
      $a$  end_at := north_star_internal.booking_boundary(end_local,zone_name,(entered->>'endOffsetSeconds')::integer);$a$,
      $a$  IF entered ? 'length' THEN
    IF previous_agreement IS NOT NULL OR decision='-infinity' OR entered ?| ARRAY['end','endOffsetSeconds']
       OR (entered#>>'{length,count}' ~ '^[1-9][0-9]{0,2}$') IS NOT TRUE OR (entered#>>'{length,unit}' IN ('hours','days')) IS NOT TRUE
      THEN RAISE EXCEPTION 'booking.invalidInterval'; END IF;
    end_at := CASE WHEN entered#>>'{length,unit}'='hours' THEN start_at+make_interval(hours=>(entered#>>'{length,count}')::integer)
      ELSE (start_at AT TIME ZONE zone_name+make_interval(days=>(entered#>>'{length,count}')::integer)) AT TIME ZONE zone_name END;
  ELSE end_at := north_star_internal.booking_boundary(end_local,zone_name,(entered->>'endOffsetSeconds')::integer); END IF;$a$),
    -- The shared resolver does not own the company choice: direct runtime calls
    -- and all set members must still be constrained by the released binding.
    ('north_star_internal.booking_apply(uuid,bigint,text,uuid,jsonb,jsonb)',1,
      $a$  released_binding := op->'booking'; command := released_binding->>'operation';$a$,
      $a$  released_binding := op->'booking'; command := released_binding->>'operation';
  -- Only a single commitment Hold ever has a chosen length. This is true
  -- of the operation kind, without reading or disclosing the company's choice.
  IF released_binding->>'bindingVersion' IS DISTINCT FROM 'booking.commitment/v1' AND (input->'interval') ? 'length'
    THEN RAISE EXCEPTION 'booking.notAskedHere'; END IF;$a$),
    ('north_star_internal.booking_apply(uuid,bigint,text,uuid,jsonb,jsonb)',1,
      $a$  PERFORM north_star_internal.booking_require_permission(t,e,principal,target_company,released_binding->>'resourceReadPermission',diary.entity_id);$a$,
      $a$  PERFORM north_star_internal.booking_require_permission(t,e,principal,target_company,released_binding->>'resourceReadPermission',diary.entity_id);
  IF released_binding->>'bindingVersion'='booking.commitment/v1' AND command='hold'
    AND released_binding#>>'{makes,begins}'='now' AND (input#>>'{interval,kind}' IS DISTINCT FROM 'now'
      OR (input->'interval') ?| ARRAY['start','startOffsetSeconds']) THEN RAISE EXCEPTION 'booking.notAskedHere'; END IF;
  IF released_binding->>'bindingVersion'='booking.commitment/v1' AND command='hold'
    AND released_binding#>>'{makes,amount}'='one' AND (input->>'quantity')::numeric IS DISTINCT FROM 1
      THEN RAISE EXCEPTION 'booking.notAskedHere'; END IF;
  IF coalesce((input->'interval') ? 'length',false) OR released_binding#>'{makes,length}' IS NOT NULL THEN
    IF released_binding->>'bindingVersion' IS DISTINCT FROM 'booking.commitment/v1'
      OR command IS DISTINCT FROM 'hold' OR released_binding#>'{makes,length}' IS NULL
      OR input#>'{interval,length}' IS DISTINCT FROM released_binding#>'{makes,length}'
      OR (input#>>'{interval,kind}'='date' AND released_binding#>>'{makes,length,unit}'='hours')
      OR (input#>>'{interval,kind}'='now' AND (input->'interval') ?| ARRAY['start','startOffsetSeconds'])
      THEN RAISE EXCEPTION 'booking.notAskedHere'; END IF; END IF;$a$),
    ('north_star_internal.booking_apply_kit(uuid,uuid,uuid,bigint,jsonb,uuid,jsonb,jsonb)',1,
      $a$    IF NOT coalesce((binding->'memberOperations') ? (m->>'operationId'),false) THEN RAISE EXCEPTION 'booking.invalidGroup'; END IF;$a$,
      $a$    IF (m->'interval') ? 'length' THEN RAISE EXCEPTION 'booking.notAskedHere'; END IF;
    IF NOT coalesce((binding->'memberOperations') ? (m->>'operationId'),false) THEN RAISE EXCEPTION 'booking.invalidGroup'; END IF;$a$),
    ('north_star_internal.booking_move_open(uuid,text,uuid,text,text,boolean,uuid,uuid,jsonb)',1,
      $a$(SELECT CASE WHEN f.entered_interval->>'kind' = 'date'$a$,
      $a$(SELECT CASE WHEN NOT f.entered_interval ?& ARRAY['start','end']
                     THEN jsonb_build_object('start', to_char(lower(f.agreed_interval) AT TIME ZONE c.time_zone, 'YYYY-MM-DD"T"HH24:MI'),
                       'end', to_char(upper(f.agreed_interval) AT TIME ZONE c.time_zone, 'YYYY-MM-DD"T"HH24:MI'))
                   WHEN f.entered_interval->>'kind' = 'date'$a$)
  ) AS v(routine,times,was,becomes) LOOP
    said:=pg_catalog.pg_get_functiondef(one.routine::regprocedure);
    IF length(said)-length(replace(said,one.was,'')) IS DISTINCT FROM one.times*length(one.was) THEN
      RAISE EXCEPTION 'PICK-1: % is not the text this change was written for: %',one.routine,one.was; END IF;
    EXECUTE replace(said,one.was,one.becomes); END LOOP; END $$;

-- In the real sign-in what of a booking is asked, and when it is firm, waits for a review
-- of its own, as its dates do: alone, and inside a set of changes. Changed in place as in
-- 0542; anything unexpected stops here.
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('north_star_internal', 'staff_member_closed_part', $a$      ('addBookingSlotTasks','$.**.late'),
$a$, $b$      ('addBookingSlotTasks','$.**.late'),
      ('addBookingSlotTasks','$.**.making'),
$b$),
      ('north_star_internal', 'staff_part_waits', $a$    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')$a$, $b$    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**.making')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')$b$)) AS t(space, routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace=one.space::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'PICK-1: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $do$;
