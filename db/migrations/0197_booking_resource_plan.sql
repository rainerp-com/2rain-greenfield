-- RESOURCE-ALLOCATION-1 (review fix lane): a resource's plan. Customize
-- (declareResourceBlock with `plan`) writes `resourcePlan` on the unit Holds of a
-- named resource type. The plan binds the RESOURCE, not the role (review fix,
-- orchestrator ruling 1): at booking time this trigger reads the resource type's
-- current plan from the active release (booking_current_plan), whatever binding
-- made the row (a role added after the plan, a class placement, a booking held
-- before the plan went live and changed later), and stamps it on every top-level
-- unit row of the resource (or removes a stale one), so the exclusion below knows
-- which rows the plan counts:
--   calendar  {days:[1..7], from:'HH:MM', to:'HH:MM'}: a planned allocation lies
--             inside working hours of working days, in the business time zone;
--   timeOff   {entityId, relationId, fromFieldId, toFieldId}: no allocation
--             overlaps a day-off row (an owner-built record linking the resource,
--             whole days from..to in the business time zone); a day-off row of
--             the resource whose To is before its From refuses the booking with
--             booking.invalidResourceTimeOff (another resource's rows are never read);
--   capacityFieldId: a whole-number field of the resource: how many allocations
--             may overlap (blank or below 1 reads 1);
-- and the Hold of an "Overbook" operation (binding `overbook: true`, its own
-- permission, granted to no role by Customize) may exceed the capacity, never
-- the calendar or a day off.
--
-- Every writer of booking rows (hold, change hours, hand-over, kits, classes,
-- imports) passes through this BEFORE trigger. A row with a plan leaves the
-- one-at-a-time exclusion (re-added below by name), so this trigger counts the
-- overlap for it, and refuses an ordinary row that would overlap a plan row; the
-- writer holds the resource diary's row lock (booking_apply), so the count reads
-- every committed row of the resource (READ COMMITTED, booking_require_isolation).
-- An over-capacity refusal is an exclusion_violation, so booking_apply answers it
-- exactly as before: booking.noLongerAvailable (booking.capacityTaken on hand-over).

ALTER TABLE platform.booking_commitments DROP CONSTRAINT booking_commitments_resource_key_occupied_interval_excl,
  ADD CONSTRAINT booking_unit_one_at_a_time EXCLUDE USING gist (resource_key WITH =,occupied_interval WITH &&)
    WHERE (kind='unit' AND state IN ('hold','confirmed','inUse') AND binding->>'operation' IS DISTINCT FROM 'recordOutage' AND NOT (binding ? 'resourcePlan'));
CREATE INDEX booking_plan_rows ON platform.booking_commitments USING gist (resource_key,occupied_interval)
  WHERE kind='unit' AND state IN ('hold','confirmed','inUse') AND binding ? 'resourcePlan';

-- Whether [lo,hi) lies inside the working windows of `cal` in `zone`.
CREATE FUNCTION north_star_internal.booking_within_calendar(lo timestamptz,hi timestamptz,cal jsonb,zone text)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE cursor_at timestamptz := lo; local_day date; opens timestamptz; closes timestamptz; steps integer := 0; BEGIN
  IF lo IS NULL OR hi IS NULL OR zone IS NULL OR jsonb_typeof(cal->'days') IS DISTINCT FROM 'array'
    OR cal->>'from' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR cal->>'to' !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$'
    THEN RAISE EXCEPTION 'booking.invalidResourcePlan'; END IF;
  WHILE cursor_at < hi LOOP
    steps := steps+1;
    IF steps > 400 THEN RETURN false; END IF;
    local_day := (cursor_at AT TIME ZONE zone)::date;
    IF NOT (cal->'days' @> to_jsonb(extract(isodow FROM local_day)::integer)) THEN RETURN false; END IF;
    opens := (local_day + (cal->>'from')::time) AT TIME ZONE zone;
    closes := CASE WHEN cal->>'to'='24:00' THEN (local_day + 1)::timestamp AT TIME ZONE zone
      ELSE (local_day + (cal->>'to')::time) AT TIME ZONE zone END;
    IF cursor_at < opens OR cursor_at >= closes THEN RETURN false; END IF;
    cursor_at := closes; END LOOP;
  RETURN true; END $$;

-- The physical column of a field (or relation) of an entity in the active release.
CREATE FUNCTION north_star_internal.booking_plan_column(storage jsonb,entity text,field text)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('table',ent->>'physicalTableName','column',coalesce(
    (SELECT c->>'physicalName' FROM jsonb_array_elements(coalesce(ent->'columns','[]')) c WHERE c->>'canonicalFieldId'=field),
    (SELECT r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(coalesce(storage->'relations','[]')) r
      WHERE r->>'relationId'=field AND r->>'sourceEntityId'=entity)))
  FROM jsonb_array_elements(storage->'entities') ent WHERE ent->>'entityId'=entity AND ent->>'lifecycle'='active'
$$;

-- The resource type's current plan: any active unit Hold of the type carrying
-- one (the compiler keeps every such Hold's plan equal), or NULL.
CREATE FUNCTION north_star_internal.booking_current_plan(t uuid,e uuid,r uuid,entity text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT op#>'{booking,resourcePlan}' FROM jsonb_array_elements(
      north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations') op
   WHERE op->>'lifecycle'='active' AND op#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
     AND op#>>'{booking,bindingVersion}'='booking.commitment/v1' AND op#>>'{booking,operation}'='hold'
     AND op#>>'{booking,kind}'='unit' AND op#>>'{booking,resourceEntity}'=entity
     AND op#>'{booking,resourcePlan}' IS NOT NULL AND op#>'{booking,overbook}' IS NULL
   ORDER BY op->>'operationId' COLLATE "C" LIMIT 1
$$;

-- Why `proposed` cannot be allocated on resource `d` under `plan`, or NULL.
--   mode 'planned'  : the row is outside the exclusion; count every live row (capacity);
--   mode 'ordinary' : the row is inside the exclusion; only plan rows are checked here;
--   mode 'search'   : find-first-available; count every live row, and an outage blocks.
-- `planned` (hold or confirmed) binds the calendar and days off; a hand-over does not.
CREATE FUNCTION north_star_internal.booking_plan_refusal(t uuid,e uuid,r uuid,d platform.booking_resources,self uuid,
  proposed tstzrange,planned boolean,plan jsonb,zone text,overbook boolean,mode text)
RETURNS text LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE storage jsonb; spec jsonb; f jsonb; lo jsonb; hi jsonb; n integer; capacity numeric:=1; raw text; BEGIN
  IF plan IS NOT NULL AND jsonb_typeof(plan) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'booking.invalidResourcePlan'; END IF;
  -- Nested, not AND: SQL does not promise to evaluate the left side first.
  IF planned AND plan ? 'calendar' THEN
    IF NOT north_star_internal.booking_within_calendar(lower(proposed),upper(proposed),plan->'calendar',zone)
      THEN RETURN 'booking.outsideWorkingCalendar'; END IF; END IF;
  IF (planned AND plan ? 'timeOff') OR (plan ? 'capacityFieldId' AND NOT overbook) THEN
    storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload'); END IF;
  IF planned AND plan ? 'timeOff' THEN
    spec := plan->'timeOff';
    f := north_star_internal.booking_plan_column(storage,spec->>'entityId',spec->>'relationId');
    lo := north_star_internal.booking_plan_column(storage,spec->>'entityId',spec->>'fromFieldId');
    hi := north_star_internal.booking_plan_column(storage,spec->>'entityId',spec->>'toFieldId');
    IF f->>'column' IS NULL OR lo->>'column' IS NULL OR hi->>'column' IS NULL THEN RAISE EXCEPTION 'booking.invalidResourcePlan'; END IF;
    -- Only this resource's rows are read (the link filter is applied before any
    -- range is built), and a range is built only from ordered bounds.
    EXECUTE format('SELECT count(*) FILTER (WHERE x.%2$I::date>x.%3$I::date),
        count(*) FILTER (WHERE coalesce(x.%3$I::date,x.%2$I::date)>=x.%2$I::date AND tstzrange((x.%2$I::date)::timestamp AT TIME ZONE $4,
          (coalesce(x.%3$I::date,x.%2$I::date)+1)::timestamp AT TIME ZONE $4,''[)'') && $5)
        FROM (SELECT * FROM north_star_module.%4$I y WHERE (y.tenant_id,y.environment_id)=($1,$2) AND y.archived_at IS NULL
          AND y.%1$I=$3 AND y.%2$I IS NOT NULL OFFSET 0) x',
      f->>'column',lo->>'column',hi->>'column',f->>'table')
      INTO STRICT n,raw USING t,e,d.record_id,zone,proposed;
    IF n>0 THEN RAISE EXCEPTION 'booking.invalidResourceTimeOff'; END IF;
    IF raw::integer>0 THEN RETURN 'booking.resourceTimeOff'; END IF; END IF;
  IF mode='search' AND EXISTS (SELECT FROM platform.booking_commitments c WHERE c.resource_key=d.resource_key
      AND c.kind='unit' AND c.state IN ('hold','confirmed','inUse') AND c.binding->>'operation'='recordOutage' AND c.occupied_interval && proposed)
    THEN RETURN 'booking.noLongerAvailable'; END IF;
  IF overbook THEN RETURN NULL; END IF;
  IF mode='ordinary' THEN
    -- An ordinary row never overlaps a plan row (the exclusion no longer sees that pair).
    IF EXISTS (SELECT FROM platform.booking_commitments c WHERE c.resource_key=d.resource_key AND c.booking_id IS DISTINCT FROM self
        AND c.kind='unit' AND c.state IN ('hold','confirmed','inUse') AND c.binding ? 'resourcePlan' AND c.occupied_interval && proposed)
      THEN RETURN 'booking.noLongerAvailable'; END IF;
    RETURN NULL; END IF;
  IF plan ? 'capacityFieldId' THEN
    spec := north_star_internal.booking_plan_column(storage,d.entity_id,plan->>'capacityFieldId');
    IF spec->>'column' IS NULL THEN RAISE EXCEPTION 'booking.invalidResourcePlan'; END IF;
    EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',spec->>'column',spec->>'table')
      INTO raw USING t,e,d.record_id;
    capacity := greatest(1,coalesce(floor(nullif(raw,'')::numeric),1)); END IF;
  -- The most allocations live at one instant of the proposed interval, this one included.
  SELECT coalesce(max(x.n),0)+1 INTO n FROM (SELECT sum(delta) OVER (ORDER BY at NULLS LAST,delta) AS n FROM (
      SELECT lower(c.occupied_interval*proposed) AS at,1 AS delta FROM platform.booking_commitments c
        WHERE c.resource_key=d.resource_key AND c.booking_id IS DISTINCT FROM self AND c.kind='unit' AND c.state IN ('hold','confirmed','inUse')
          AND c.binding->>'operation' IS DISTINCT FROM 'recordOutage' AND c.occupied_interval && proposed
      UNION ALL SELECT upper(c.occupied_interval*proposed),-1 FROM platform.booking_commitments c
        WHERE c.resource_key=d.resource_key AND c.booking_id IS DISTINCT FROM self AND c.kind='unit' AND c.state IN ('hold','confirmed','inUse')
          AND c.binding->>'operation' IS DISTINCT FROM 'recordOutage' AND c.occupied_interval && proposed) changes) x;
  IF n>capacity THEN RETURN 'booking.noLongerAvailable'; END IF;
  RETURN NULL; END $$;

CREATE FUNCTION north_star_internal.booking_guard_plan() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.booking_resources; r uuid; plan jsonb; decision timestamptz; proposed tstzrange; refusal text; BEGIN
  IF NEW.kind<>'unit' OR NEW.state NOT IN ('hold','confirmed','inUse') OR NEW.binding->>'operation'='recordOutage' THEN RETURN NEW; END IF;
  -- Nothing new is occupied: an unchanged or shortened interval, except a confirmation (which rechecks).
  IF TG_OP='UPDATE' AND OLD.resource_key=NEW.resource_key AND OLD.occupied_interval @> NEW.occupied_interval
    AND OLD.state IN ('hold','confirmed','inUse') AND NOT (OLD.state='hold' AND NEW.state='confirmed') THEN RETURN NEW; END IF;
  SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=NEW.resource_key;
  decision := greatest(north_star_internal.booking_now(),d.decision_floor);
  proposed := NEW.occupied_interval*tstzrange(decision,NULL,'[)');
  IF isempty(proposed) THEN RETURN NEW; END IF;
  SELECT release_id INTO r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(NEW.tenant_id,NEW.environment_id);
  plan := CASE WHEN r IS NOT NULL THEN north_star_internal.booking_current_plan(NEW.tenant_id,NEW.environment_id,r,d.entity_id) END;
  -- A top-level row carries the resource's current plan (a class placement keeps
  -- its class binding and stays one at a time, but meets the calendar and days off).
  IF NEW.parent_id IS NULL THEN
    NEW.binding := CASE WHEN plan IS NULL THEN NEW.binding-'resourcePlan' ELSE jsonb_set(NEW.binding,'{resourcePlan}',plan) END; END IF;
  refusal := north_star_internal.booking_plan_refusal(NEW.tenant_id,NEW.environment_id,r,d,NEW.booking_id,proposed,
    NEW.state IN ('hold','confirmed'),plan,NEW.calendar->>'zone',coalesce(NEW.binding->'overbook'='true'::jsonb,false),
    CASE WHEN NEW.binding ? 'resourcePlan' THEN 'planned' ELSE 'ordinary' END);
  IF refusal='booking.noLongerAvailable' THEN RAISE EXCEPTION 'booking.noLongerAvailable' USING ERRCODE='exclusion_violation'; END IF;
  IF refusal IS NOT NULL THEN RAISE EXCEPTION '%',refusal; END IF;
  RETURN NEW; END $$;

-- Find first available (review fix, orchestrator ruling 4). Over the same
-- availability read (platform.booking_availability: both declared reads, the
-- caller's company, status blocks and skill matching for the work), each offered
-- named resource is searched for the earliest start in [from_time, until_time)
-- at which an allocation of `seconds` would be accepted by the booking writer's
-- own plan check (booking_plan_refusal, mode 'search': calendar, days off,
-- capacity, every live booking and outage). Candidate starts: from_time, every
-- end of a live booking, every opening time of the calendar, and the day after
-- each local midnight (days off end there); at most 2000 per resource. Read only; the answer is advice, the
-- Hold is still decided by the writer under its locks.
CREATE FUNCTION platform.booking_first_available(r uuid,fence_number bigint,qid text,ids uuid[],
  from_time timestamptz,until_time timestamptz,seconds integer,hold_operation text,work uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  base jsonb; item jsonb; entity text; d platform.booking_resources; plan jsonb; zone text; length interval;
  cand timestamptz; found timestamptz; answers jsonb:='[]'; best jsonb; as_of timestamptz; tried integer; BEGIN
  IF seconds IS NULL OR seconds<60 OR seconds>31*86400 THEN RAISE EXCEPTION 'booking.invalidAvailabilityWindow'; END IF;
  base := platform.booking_availability(r,fence_number,qid,ids,from_time,until_time,1,hold_operation,work);
  SELECT q->>'sourceEntityId' INTO STRICT entity FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'queryCatalogPayload')->'queries') q
    WHERE q->>'queryId'=qid;
  SELECT time_zone INTO STRICT zone FROM platform.inventory_tenant_calendars WHERE tenant_id=t;
  plan := north_star_internal.booking_current_plan(t,e,r,entity);
  length := make_interval(secs=>seconds);
  as_of := (base->>'asOf')::timestamptz;
  FOR item IN SELECT value FROM jsonb_array_elements(base->'resources') ORDER BY value->>'recordId' LOOP
    found := NULL;
    IF coalesce(item->>'kind','unit')='unit' AND NOT coalesce((item->>'blocked')::boolean,false) THEN
      d := NULL;
      SELECT * INTO d FROM platform.booking_resources x WHERE (x.tenant_id,x.environment_id,x.entity_id,x.record_id)=(t,e,entity,(item->>'recordId')::uuid);
      IF d.resource_key IS NULL THEN
        d.tenant_id:=t; d.environment_id:=e; d.entity_id:=entity; d.record_id:=(item->>'recordId')::uuid; END IF;
      tried := 0;
      FOR cand IN SELECT DISTINCT at FROM (
          SELECT greatest(from_time,as_of) AS at
          UNION ALL SELECT upper(c.occupied_interval) FROM platform.booking_commitments c
            WHERE c.resource_key=d.resource_key AND c.state IN ('hold','confirmed','inUse') AND upper(c.occupied_interval)<until_time
          UNION ALL SELECT ((day::date) + (plan#>>'{calendar,from}')::time) AT TIME ZONE zone
            FROM generate_series((from_time AT TIME ZONE zone)::date,(until_time AT TIME ZONE zone)::date,interval '1 day') day
            WHERE plan ? 'calendar'
          -- A day off ends at a day boundary: each local midnight is a candidate too.
          UNION ALL SELECT (day::date)::timestamp AT TIME ZONE zone
            FROM generate_series((from_time AT TIME ZONE zone)::date,(until_time AT TIME ZONE zone)::date,interval '1 day') day
            WHERE plan ? 'timeOff' AND NOT plan ? 'calendar') starts
        WHERE at>=greatest(from_time,as_of) AND at+length<=until_time ORDER BY at LOOP
        tried := tried+1;
        IF tried>2000 THEN EXIT; END IF;
        IF north_star_internal.booking_plan_refusal(t,e,r,d,NULL,tstzrange(cand,cand+length,'[)'),true,plan,zone,false,'search') IS NULL
          THEN found := cand; EXIT; END IF; END LOOP; END IF;
    answers := answers||jsonb_build_array(jsonb_build_object('recordId',item->>'recordId','start',found,
      'end',CASE WHEN found IS NOT NULL THEN found+length END));
    IF found IS NOT NULL AND (best IS NULL OR found<(best->>'start')::timestamptz) THEN best := answers->-1; END IF; END LOOP;
  RETURN jsonb_build_object('asOf',as_of,'seconds',seconds,'resources',answers,'first',coalesce(best,'null'::jsonb));
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

REVOKE ALL ON FUNCTION north_star_internal.booking_within_calendar(timestamptz,timestamptz,jsonb,text),
  north_star_internal.booking_plan_column(jsonb,text,text),north_star_internal.booking_current_plan(uuid,uuid,uuid,text),
  north_star_internal.booking_plan_refusal(uuid,uuid,uuid,platform.booking_resources,uuid,tstzrange,boolean,jsonb,text,boolean,text),
  north_star_internal.booking_guard_plan(),
  platform.booking_first_available(uuid,bigint,text,uuid[],timestamptz,timestamptz,integer,text,uuid) FROM PUBLIC;
-- NEW GRANT (named in the packet record): the runtime may call the read-only
-- find-first-available routine, exactly as it calls platform.booking_availability.
GRANT EXECUTE ON FUNCTION platform.booking_first_available(uuid,bigint,text,uuid[],timestamptz,timestamptz,integer,text,uuid) TO north_star_runtime;
CREATE TRIGGER booking_guard_plan BEFORE INSERT OR UPDATE ON platform.booking_commitments FOR EACH ROW
  EXECUTE FUNCTION north_star_internal.booking_guard_plan();

-- Overbook is explicit-only (orchestrator ruling 3): a role's "all" never
-- includes the permission of an Overbook operation (a booking Hold whose binding
-- carries `overbook: true`); only a role that names the permission holds it.
CREATE FUNCTION north_star_internal.booking_explicit_permissions(definition jsonb)
RETURNS SETOF text LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT op #>> '{permission,targetId}' FROM jsonb_array_elements(coalesce(definition->'operations','[]')) op
   WHERE op #> '{booking,overbook}'='true'::jsonb AND op #>> '{permission,targetId}' IS NOT NULL
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_explicit_permissions(jsonb) FROM PUBLIC;
-- Batch 245 integration: OWNER-SEAT-1 (0192) moved the catalog's selection
-- into staff_selected_grants, which staff_role_catalog calls. Its body is
-- repeated here unchanged except that its explicit set also takes the Overbook
-- permissions, so "all" excludes both the explicit-only capabilities and
-- Overbook. The owner seat names every active permission, so it still holds
-- Overbook (owner ruling 2026-12-18).
CREATE OR REPLACE FUNCTION north_star_internal.staff_selected_grants(definition jsonb, selection jsonb, manage boolean)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH explicit AS (
    SELECT op #>> '{permission,targetId}' AS permission
      FROM jsonb_array_elements(coalesce(definition->'operations','[]')) op
      JOIN platform.capability_engine_grants g ON g.explicit_only AND g.binding=''
        AND g.capability_id=op #>> '{effect,capability,targetId}'
     WHERE op #>> '{effect,kind}'='registeredCapabilityEffect' AND op #>> '{permission,targetId}' IS NOT NULL
    UNION
    SELECT north_star_internal.booking_explicit_permissions(definition)
  ), base AS (
    SELECT * FROM (VALUES
      ('northstar.runtime:permission.semantic-query-boundary','northstar.runtime:gateway.semantic-query'),
      ('northstar.runtime:permission.semantic-operation-boundary','northstar.runtime:gateway.semantic-operation'),
      ('northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity')) v(permission,resource)
    UNION
    SELECT 'northstar.runtime:permission.staff_company_manage','northstar.runtime:gateway.staff-membership' WHERE manage
    UNION
    SELECT permission->>'permissionId',permission #>> '{resource,targetId}'
      FROM jsonb_array_elements(coalesce(definition->'permissions','[]')) permission
     WHERE permission->>'lifecycle'='active'
       AND (selection ? (permission->>'permissionId') OR (selection='"all"'::jsonb
         AND permission->>'permissionId' NOT IN (SELECT permission FROM explicit)))
  ), engine AS (
    SELECT g.permission_id AS permission, g.resource_id AS resource
      FROM platform.capability_engine_grants g
     WHERE g.permission_id NOT IN (SELECT permission FROM base)
       AND (EXISTS (
         SELECT FROM jsonb_array_elements(coalesce(definition->'operations','[]')) op
          WHERE op->>'lifecycle' IS DISTINCT FROM 'retired' AND g.binding=''
            AND op #>> '{effect,kind}'='registeredCapabilityEffect'
            AND op #>> '{effect,capability,targetId}'=g.capability_id
            AND op #>> '{permission,targetId}' IN (SELECT permission FROM base))
       OR EXISTS (
         SELECT FROM jsonb_array_elements(coalesce(definition->'queries','[]')) q
          WHERE q->>'lifecycle' IS DISTINCT FROM 'retired' AND g.binding<>''
            AND q #>> '{readModel,capability,targetId}'=g.capability_id
            AND q #>> '{readModel,binding}'=g.binding
            AND q #>> '{permission,targetId}' IN (SELECT permission FROM base)))
  )
  SELECT jsonb_agg(jsonb_build_array(permission,resource) ORDER BY permission COLLATE "C",resource COLLATE "C")
    FROM (SELECT * FROM base UNION SELECT * FROM engine) AS selected(permission,resource)
$$;
