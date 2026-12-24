-- SHOP-PLAN-1 (docs/execution/packets/SHOP-PLAN-1.md): a work plan needs every booking of a machine up
-- to the plan's last day, 366 days ahead, or a job booked in six weeks is planned for tomorrow. Each
-- call of 0110 costs 70 to 100 ms however little it is asked for, and it answered for 32 days and 100
-- stretches at most: 40 machines without bookings took 26 calls (2 s), with 1,400 bookings 39 (3.3 s).
--
-- Two numbers change. It may be asked for the whole plan at once (368 days: the plan, the day before it
-- and the hour of a clock change), and may give in one page all that one answer may hold (1,024).
-- An answer still covers at most 20 resources and 1,024 bookings (else it says `partial`). Same name,
-- arguments, grants, checks and answers. The booking calendar still asks for 31 days and 100 stretches
-- at most: the query gateway refuses more to anybody but the plan.
DO $migration$ DECLARE
  routine regprocedure := 'platform.booking_resource_window(uuid,bigint,text,uuid,uuid[],text[],timestamptz,timestamptz,uuid,timestamptz,text,integer,uuid,integer,text,text[],jsonb,boolean,boolean)';
  body text := pg_catalog.pg_get_functiondef(routine);
  days text := 'until_time-from_time > interval ''32 days''';
  page text := 'page_size NOT BETWEEN 1 AND 100'; BEGIN
  IF cardinality(string_to_array(body,days)) <> 2 OR cardinality(string_to_array(body,page || E'\n')) <> 2 THEN
    RAISE EXCEPTION 'booking_resource_window has another text than this migration changes'; END IF;
  body := replace(body,days,'until_time-from_time > interval ''368 days''');
  EXECUTE replace(body,page,'page_size NOT BETWEEN 1 AND 1024'); END $migration$;
