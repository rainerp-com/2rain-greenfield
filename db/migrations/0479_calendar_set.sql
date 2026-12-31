-- CALENDAR-SET-1 (docs/execution/packets/CALENDAR-SET-1.md): a business sets its time zone and the hour its day begins.
--
-- 0073 keeps the calendar in versions, each from a day on, and lets a business have one alone, because bookings and
-- lists read a frozen copy of the first (platform.inventory_tenant_calendars). They ask the versions from here on, each
-- at the moment it is about, so a second version may follow. The frozen copy stays as it was provisioned: only the
-- provisioning, which compares itself with it, still reads it.
-- What was dated keeps its day: a change begins at the start of a day that is still to come (business_calendar_put).
-- No role, permission or table grant. Four functions may be called, by the pages' login alone (north_star_runtime):
-- two tell which calendar holds at a moment, and which held when; the two others are for an owner of the business.

-- Who set which version, from which day, with which form. Never changed, never deleted; no login reaches it.
CREATE TABLE platform.business_calendar_changes (
  tenant_id uuid NOT NULL, calendar_id uuid NOT NULL, version integer NOT NULL,
  form_id uuid NOT NULL, first_day date NOT NULL, set_by uuid NOT NULL, set_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (calendar_id,version), UNIQUE (calendar_id,form_id),
  FOREIGN KEY (tenant_id,calendar_id) REFERENCES platform.business_calendars(tenant_id,calendar_id),
  FOREIGN KEY (calendar_id,version) REFERENCES platform.business_calendar_versions(calendar_id,version)
);
ALTER TABLE platform.business_calendar_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.business_calendar_changes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.business_calendar_changes FROM PUBLIC;
CREATE TRIGGER business_calendar_changes_append_only BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.business_calendar_changes
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.business_calendar_append_only();
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF set_by ON platform.business_calendar_changes
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('set_by');

-- The calendar of a whole business at a moment, in the shape of the frozen copy it takes the place of.
CREATE FUNCTION north_star_internal.tenant_calendar_at(t uuid,at timestamptz)
RETURNS TABLE (tenant_id uuid,time_zone text,business_day_boundary time without time zone)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT t,v.time_zone,v.business_day_boundary FROM north_star_internal.business_calendar_at(t,NULL,NULL,at) v $$;
REVOKE ALL ON FUNCTION north_star_internal.tenant_calendar_at(uuid,timestamptz) FROM PUBLIC;

-- The calendars of a business, or of a company of it, one after the other; NULL where there was only ever one, so that a
-- page asks no more of a moment than it did. `untilDay` is the first day that begins by the next one, as
-- calendar_for_civil_day has it; `now` is the one that holds at the moment asked for.
CREATE FUNCTION north_star_internal.calendar_spans(t uuid,e uuid,c uuid,at timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN count(*)>1 THEN jsonb_agg(jsonb_build_object('zone',w.time_zone,'boundary',w.business_day_boundary::text,
      'until',to_char(w.until AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'untilDay',(north_star_internal.business_day_of(w.next_zone,w.next_boundary,w.until-interval '1 microsecond')+1)::text,
      'now',w.effective_from<=at AND coalesce(w.until>at,true)) ORDER BY w.effective_from) END
    FROM (SELECT v.*,lead(v.effective_from) OVER o AS until,lead(v.time_zone) OVER o AS next_zone,lead(v.business_day_boundary) OVER o AS next_boundary
      FROM north_star_internal.schedule_calendar_rows(t,e,c) v WINDOW o AS (ORDER BY v.effective_from)) w $$;
REVOKE ALL ON FUNCTION north_star_internal.calendar_spans(uuid,uuid,uuid,timestamptz) FROM PUBLIC;

-- The same two for the pages: of the business they serve, and of a company, for who may read its calendar.
CREATE FUNCTION platform.business_calendar_of(at timestamptz)
RETURNS TABLE (tenant_id uuid,time_zone text,business_day_boundary time without time zone,spans jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT c.*,north_star_internal.calendar_spans(c.tenant_id,NULL,NULL,at)
    FROM north_star_internal.tenant_calendar_at(north_star_internal.trusted_tenant_id(),at) c $$;
CREATE FUNCTION platform.business_calendar_spans(c uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  PERFORM FROM platform.business_calendar_read(c);
  RETURN north_star_internal.calendar_spans(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,transaction_timestamp()); END $$;

-- A civil day begins where the version that holds on that day says.
CREATE OR REPLACE FUNCTION north_star_internal.booking_day_begins(t uuid,at date) RETURNS timestamptz
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT (at::timestamp+c.boundary) AT TIME ZONE c.zone FROM north_star_internal.calendar_for_civil_day(t,NULL,NULL,at) c $$;

-- The others keep their text but for where they read the calendar, and at which moment.
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
    ('north_star_internal.booking_apply_class(uuid,uuid,uuid,bigint,jsonb,uuid,jsonb,jsonb)',1,
      'FROM platform.inventory_tenant_calendars WHERE tenant_id=t','FROM north_star_internal.tenant_calendar_at(t,decision)'),
    ('north_star_internal.booking_apply_kit(uuid,uuid,uuid,bigint,jsonb,uuid,jsonb,jsonb)',1,
      'FROM platform.inventory_tenant_calendars WHERE tenant_id=t','FROM north_star_internal.tenant_calendar_at(t,decision)'),
    ('north_star_internal.booking_apply(uuid,bigint,text,uuid,jsonb,jsonb)',3,
      'FROM platform.inventory_tenant_calendars WHERE tenant_id=t','FROM north_star_internal.tenant_calendar_at(t,decision)'),
    ('north_star_internal.booking_day_ends(uuid,timestamptz)',1,
      'FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=t','FROM north_star_internal.tenant_calendar_at(t,decision) c'),
    ('north_star_internal.booking_live_answer(platform.booking_owner_cursors,jsonb,timestamptz)',1,
      'FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=own.tenant_id','FROM north_star_internal.tenant_calendar_at(own.tenant_id,as_of) c'),
    ('north_star_internal.booking_stock_shown(uuid,uuid,uuid,text,jsonb)',1,
      'FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=t','FROM north_star_internal.tenant_calendar_at(t,north_star_internal.booking_now()) c'),
    ('north_star_internal.record_has_now(uuid,uuid,uuid,text,uuid)',1,
      'FROM platform.inventory_tenant_calendars c WHERE c.tenant_id = t','FROM north_star_internal.tenant_calendar_at(t, north_star_internal.booking_now()) c'),
    -- A day off is told in the zone a booking made now is told in.
    ('north_star_internal.booking_unit_occupancy(uuid[],timestamptz)',1,
      'JOIN platform.inventory_tenant_calendars c ON c.tenant_id=u.tenant_id','CROSS JOIN LATERAL north_star_internal.tenant_calendar_at(u.tenant_id,$2) c'),
    -- The day something stopped is the day it was there, whatever the zone is by now.
    ('north_star_internal.booking_stop_day(text,uuid,text,boolean,boolean)',1,
      $a$    JOIN platform.inventory_tenant_calendars c ON c.tenant_id=f.tenant_id
    CROSS JOIN LATERAL north_star_internal.booking_moments(f) m
    CROSS JOIN LATERAL (SELECT coalesce(m.stopped,CASE WHEN planned THEN m.collected END) AS at) d$a$,
      $a$    CROSS JOIN LATERAL north_star_internal.booking_moments(f) m
    CROSS JOIN LATERAL (SELECT coalesce(m.stopped,CASE WHEN planned THEN m.collected END) AS at) d
    CROSS JOIN LATERAL north_star_internal.tenant_calendar_at(f.tenant_id,coalesce(d.at,'-infinity')) c$a$),
    ('platform.booking_first_available(uuid,bigint,text,uuid[],timestamptz,timestamptz,integer,text,uuid)',1,
      'FROM platform.inventory_tenant_calendars WHERE tenant_id=t','FROM north_star_internal.tenant_calendar_at(t,north_star_internal.booking_now())'),
    -- BATCH-303: the hours of a booking that is moved are written in the zone of now, in which every page, the assistant
    -- and the dates of the record tell them. Read in the zone it was made in, they were other hours. Days stay as made.
    ('north_star_internal.booking_resolve_window(jsonb,jsonb,timestamptz,platform.booking_interval)',1,
      $a$  zone_name text := calendar->>'zone';$a$,
      $a$  zone_name text := CASE WHEN previous_agreement IS NULL OR entered->>'kind'='date' THEN calendar->>'zone'
    ELSE coalesce((SELECT c.time_zone FROM north_star_internal.tenant_calendar_at(north_star_internal.trusted_tenant_id(),decision) c),calendar->>'zone') END;$a$),
    -- So does the check of working hours, days off and closed days of what is moved.
    ('north_star_internal.booking_guard_plan()',1,
      $a$NEW.calendar->>'zone'$a$,
      $a$CASE WHEN NEW.entered_interval->>'kind'='date' THEN NEW.calendar->>'zone'
      ELSE coalesce((SELECT c.time_zone FROM north_star_internal.tenant_calendar_at(NEW.tenant_id,decision) c),NEW.calendar->>'zone') END$a$),
    -- And the hours that a thing is told to be booked for, where they were typed in another zone than that of now.
    ('north_star_internal.booking_move_open(uuid,text,uuid,text,text,boolean,uuid,uuid,jsonb)',1,
      $a$    FROM (SELECT o.entity_id, o.record_id, f.state, f.entered_interval, f.agreed_interval,$a$,
      $a$    FROM (SELECT o.entity_id, o.record_id, f.state, (SELECT CASE WHEN f.entered_interval->>'kind' = 'date'
                     OR (coalesce((f.entered_interval->>'start')::timestamp = lower(f.agreed_interval) AT TIME ZONE c.time_zone, true)
                       AND coalesce((f.entered_interval->>'end')::timestamp = upper(f.agreed_interval) AT TIME ZONE c.time_zone, true)) THEN f.entered_interval
                   ELSE jsonb_build_object('start', to_char(lower(f.agreed_interval) AT TIME ZONE c.time_zone, 'YYYY-MM-DD"T"HH24:MI'),
                     'end', to_char(upper(f.agreed_interval) AT TIME ZONE c.time_zone, 'YYYY-MM-DD"T"HH24:MI')) END
                 FROM north_star_internal.tenant_calendar_at(t, north_star_internal.booking_now()) c) AS entered_interval, f.agreed_interval,$a$),
    -- The one writer: a business may have a second version, now that nobody works by the frozen copy.
    ('north_star_internal.business_calendar_put(uuid,uuid,uuid,timestamptz,text,time,smallint,smallint)',1,
      $a$  IF FOUND AND requested_company_id IS NULL THEN
    -- C1: the tenant default keeps one version while its frozen mirror exists.
    RAISE EXCEPTION 'calendar.defaultVersionClosed'; END IF;
$a$,'')
  ) AS v(routine,times,was,becomes) LOOP
    said:=pg_catalog.pg_get_functiondef(one.routine::regprocedure);
    IF length(said)-length(replace(said,one.was,'')) IS DISTINCT FROM one.times*length(one.was) THEN
      RAISE EXCEPTION 'CALENDAR-SET-1: % is not the text this change was written for: %',one.routine,one.was; END IF;
    EXECUTE replace(said,one.was,one.becomes); END LOOP;
  -- Nobody but the provisioning and the guard of the copy itself is left.
  SELECT string_agg(p.oid::regprocedure::text,', ') INTO said FROM pg_catalog.pg_proc p
    WHERE p.prosrc LIKE '%inventory\_tenant\_calendars%' AND p.oid<>ALL(ARRAY(SELECT o.oid FROM pg_catalog.pg_proc o
      WHERE o.proname='provision_inventory_scope'));
  IF said IS NOT NULL THEN RAISE EXCEPTION 'CALENDAR-SET-1: these still read the frozen calendar: %',said; END IF; END $do$;

-- What an owner is shown before anything is asked: the calendar that holds, those that wait for their day, the first day a
-- change can begin on and the last, whether this company has one of its own, and whether the business has a second place
-- (a trial beside the real one), which has the same calendar.
CREATE FUNCTION platform.business_calendar_standing(c uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  now_at timestamptz:=transaction_timestamp(); held record; today date; soon date; ahead jsonb; last_day date; BEGIN
  PERFORM north_star_internal.agent_limit_owner(c);
  SELECT v.* INTO held FROM north_star_internal.business_calendar_at(t,NULL,NULL,now_at) v;
  IF NOT FOUND THEN RAISE EXCEPTION 'calendar.undeclared'; END IF;
  today:=north_star_internal.business_day_of(held.time_zone,held.business_day_boundary,now_at);
  -- In the last ten minutes of a day the next one is too near: it must not have begun before the change is kept.
  soon:=north_star_internal.business_day_of(held.time_zone,held.business_day_boundary,now_at+interval '10 minutes');
  -- Each begins at the start of a day of the version before it.
  SELECT jsonb_agg(jsonb_build_object('zone',w.time_zone,'dayBegins',to_char(w.business_day_boundary,'HH24:MI'),'from',w.day::text) ORDER BY w.version),max(w.day)
    INTO ahead,last_day FROM (SELECT v.*,north_star_internal.business_day_of(lag(v.time_zone) OVER o,lag(v.business_day_boundary) OVER o,v.effective_from) AS day
      FROM platform.business_calendar_versions v WHERE (v.tenant_id,v.calendar_id)=(t,t) WINDOW o AS (ORDER BY v.version)) w WHERE w.effective_from>now_at;
  RETURN jsonb_build_object('zone',held.time_zone,'dayBegins',to_char(held.business_day_boundary,'HH24:MI'),'today',today::text,
    'version',(SELECT max(v.version) FROM platform.business_calendar_versions v WHERE (v.tenant_id,v.calendar_id)=(t,t)),
    'ahead',coalesce(ahead,'[]'),'first',(greatest(soon,last_day)+1)::text,'last',(today+92)::text,
    'own',EXISTS(SELECT FROM platform.business_calendars b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)),
    'shared',(SELECT count(*)>1 FROM platform.environments x WHERE x.tenant_id=t)); END $$;

-- Sets it from a day on, for the whole business. `form` is the key of the form: the same form sent twice sets it once.
-- `seen` is the newest version the owner was shown.
CREATE FUNCTION platform.business_calendar_change(c uuid,form uuid,zone text,day_begins time without time zone,first_day date,seen integer)
RETURNS integer LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.agent_limit_owner(c); t uuid:=north_star_internal.trusted_tenant_id();
  standing jsonb; prior platform.business_calendar_versions; made platform.business_calendar_versions; done platform.business_calendar_changes;
  next_version integer; starts timestamptz; BEGIN
  IF form IS NULL OR zone IS NULL OR day_begins IS NULL OR first_day IS NULL OR seen IS NULL THEN RAISE EXCEPTION 'calendar.scopeInvalid'; END IF;
  -- One at a time: what is read below is what the one before wrote.
  PERFORM FROM platform.business_calendars b WHERE (b.tenant_id,b.calendar_id)=(t,t) FOR UPDATE;
  SELECT * INTO done FROM platform.business_calendar_changes x WHERE (x.calendar_id,x.form_id)=(t,form);
  IF FOUND THEN
    SELECT v.* INTO STRICT made FROM platform.business_calendar_versions v WHERE (v.calendar_id,v.version)=(t,done.version);
    IF (done.set_by,done.first_day,made.time_zone,made.business_day_boundary) IS DISTINCT FROM (who,first_day,zone,day_begins) THEN RAISE EXCEPTION 'calendar.formOther'; END IF;
    RETURN done.version; END IF;
  standing:=platform.business_calendar_standing(c);
  IF (standing->>'shared')::boolean THEN RAISE EXCEPTION 'calendar.sharedPlace'; END IF;
  IF (standing->>'own')::boolean THEN RAISE EXCEPTION 'calendar.companyOwn'; END IF;
  SELECT v.* INTO STRICT prior FROM platform.business_calendar_versions v WHERE v.calendar_id=t ORDER BY v.version DESC LIMIT 1;
  IF prior.version<>seen THEN RAISE EXCEPTION 'calendar.changedSince'; END IF;
  IF (prior.time_zone,prior.business_day_boundary)=(zone,day_begins) THEN RAISE EXCEPTION 'calendar.sameAsBefore'; END IF;
  IF first_day<(standing->>'first')::date OR first_day>(standing->>'last')::date THEN RAISE EXCEPTION 'calendar.dayNotOffered'; END IF;
  starts:=(first_day+prior.business_day_boundary) AT TIME ZONE prior.time_zone;
  IF NOT EXISTS(SELECT FROM pg_catalog.pg_timezone_names z WHERE z.name=zone) THEN RAISE EXCEPTION 'calendar.timeZoneUnknown'; END IF;
  -- Days follow each other: that moment, and the one just before it, are of the day that begins there or of the one before it. A zone and an hour
  -- that together move the clock by a whole day would leave a day out, or bring one back.
  IF north_star_internal.business_day_of(zone,day_begins,starts) NOT IN (first_day,first_day-1)
    OR north_star_internal.business_day_of(zone,day_begins,starts-interval '1 microsecond') NOT IN (first_day,first_day-1) THEN RAISE EXCEPTION 'calendar.tooFarAtOnce'; END IF;
  next_version:=north_star_internal.business_calendar_put(t,NULL,NULL,starts,zone,day_begins,prior.week_start,prior.fiscal_year_start_month);
  INSERT INTO platform.business_calendar_changes(tenant_id,calendar_id,version,form_id,first_day,set_by) VALUES(t,t,next_version,form,first_day,who);
  RETURN next_version; END $$;

REVOKE ALL ON FUNCTION platform.business_calendar_of(timestamptz),platform.business_calendar_spans(uuid),platform.business_calendar_standing(uuid),
  platform.business_calendar_change(uuid,uuid,text,time without time zone,date,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.business_calendar_of(timestamptz),platform.business_calendar_spans(uuid),platform.business_calendar_standing(uuid),
  platform.business_calendar_change(uuid,uuid,text,time without time zone,date,integer) TO north_star_runtime;

-- In the real sign-in a button that starts an act of an engine is a closed part of `addPopupActionRevision` (0277). This one
-- act has a name of its own that the installer opens (`staff open-kinds setCalendar`, with the owner's ruling), and it alone:
-- no other act, and nothing else that is closed in such a button. STAFF_ACTS_OPENABLE in staff-review-kinds.ts is the twin.
CREATE FUNCTION north_star_internal.staff_act_opened(opened text[],member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(member->>'kind'='addPopupActionRevision' AND member#>>'{target,kind}'='engineAction'
    AND member#>>'{target,action}'=ANY(ARRAY['setCalendar']) AND member#>>'{target,action}'=ANY(opened)
    AND NOT north_star_internal.staff_member_closed_part(jsonb_set(member,'{target,kind}','"openedAct"')), false) $$;
REVOKE ALL ON FUNCTION north_star_internal.staff_act_opened(text[],jsonb) FROM PUBLIC;
DO $do$ DECLARE said text; was constant text:='AND NOT north_star_internal.staff_member_closed_part(member), false)'; BEGIN
  said:=pg_catalog.pg_get_functiondef('north_star_internal.staff_member_opened(text[],jsonb)'::regprocedure);
  IF length(said)-length(replace(said,was,'')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'CALENDAR-SET-1: staff_member_opened is not the text this change was written for'; END IF;
  EXECUTE replace(said,was,'AND NOT north_star_internal.staff_member_closed_part(member), false)
    OR north_star_internal.staff_act_opened(opened,member)'); END $do$;
