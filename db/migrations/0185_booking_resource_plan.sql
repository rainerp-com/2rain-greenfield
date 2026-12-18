-- RESOURCE-ALLOCATION-1 (review fix lane): a resource's plan. Customize
-- (declareResourceBlock with `plan`) writes `resourcePlan` on every Hold of a
-- named (unit) resource type, and each booking row keeps the binding of the Hold
-- that made it (booking_apply), so this trigger reads the plan from the row itself:
--   calendar  {days:[1..7], from:'HH:MM', to:'HH:MM'}: a planned allocation lies
--             inside working hours of working days, in the business time zone;
--   timeOff   {entityId, relationId, fromFieldId, toFieldId}: no allocation
--             overlaps a day-off row (an owner-built record linking the resource,
--             whole days from..to in the business time zone);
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

CREATE FUNCTION north_star_internal.booking_guard_plan() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE plan jsonb := NEW.binding->'resourcePlan'; d platform.booking_resources; r uuid; storage jsonb;
  decision timestamptz; proposed tstzrange; zone text := NEW.calendar->>'zone'; spec jsonb; f jsonb; t jsonb;
  capacity numeric := 1; raw text; overlapping integer; BEGIN
  IF NEW.kind<>'unit' OR NEW.state NOT IN ('hold','confirmed','inUse') OR NEW.binding->>'operation'='recordOutage' THEN RETURN NEW; END IF;
  -- Nothing new is occupied: an unchanged or shortened interval, except a confirmation (which rechecks).
  IF TG_OP='UPDATE' AND OLD.resource_key=NEW.resource_key AND OLD.occupied_interval @> NEW.occupied_interval
    AND OLD.state IN ('hold','confirmed','inUse') AND NOT (OLD.state='hold' AND NEW.state='confirmed') THEN RETURN NEW; END IF;
  SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=NEW.resource_key;
  decision := greatest(north_star_internal.booking_now(),d.decision_floor);
  proposed := NEW.occupied_interval*tstzrange(decision,NULL,'[)');
  IF isempty(proposed) THEN RETURN NEW; END IF;
  IF plan IS NULL THEN
    -- An ordinary row never overlaps a plan row (the exclusion no longer sees that pair).
    IF EXISTS (SELECT FROM platform.booking_commitments c WHERE c.resource_key=NEW.resource_key AND c.booking_id<>NEW.booking_id
        AND c.kind='unit' AND c.state IN ('hold','confirmed','inUse') AND c.binding ? 'resourcePlan' AND c.occupied_interval && proposed)
      THEN RAISE EXCEPTION 'booking.noLongerAvailable' USING ERRCODE='exclusion_violation'; END IF;
    RETURN NEW; END IF;
  IF jsonb_typeof(plan) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'booking.invalidResourcePlan'; END IF;
  -- The calendar and days off bind planned allocations; a hand-over records what happened.
  IF NEW.state IN ('hold','confirmed') AND plan ? 'calendar'
    AND NOT north_star_internal.booking_within_calendar(lower(proposed),upper(proposed),plan->'calendar',zone)
    THEN RAISE EXCEPTION 'booking.outsideWorkingCalendar'; END IF;
  IF plan ? 'timeOff' OR plan ? 'capacityFieldId' THEN
    SELECT release_id INTO STRICT r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(NEW.tenant_id,NEW.environment_id);
    storage := north_star_internal.booking_projection(NEW.tenant_id,NEW.environment_id,r,'storageTargetPayload'); END IF;
  IF NEW.state IN ('hold','confirmed') AND plan ? 'timeOff' THEN
    spec := plan->'timeOff';
    f := north_star_internal.booking_plan_column(storage,spec->>'entityId',spec->>'relationId');
    t := north_star_internal.booking_plan_column(storage,spec->>'entityId',spec->>'fromFieldId');
    IF f->>'column' IS NULL OR t->>'column' IS NULL
      OR north_star_internal.booking_plan_column(storage,spec->>'entityId',spec->>'toFieldId')->>'column' IS NULL
      THEN RAISE EXCEPTION 'booking.invalidResourcePlan'; END IF;
    EXECUTE format('SELECT count(*) FROM north_star_module.%I x WHERE (x.tenant_id,x.environment_id)=($1,$2) AND x.archived_at IS NULL
        AND x.%I=$3 AND x.%I IS NOT NULL AND tstzrange((x.%I::date)::timestamp AT TIME ZONE $4,
          (coalesce(x.%I::date,x.%I::date)+1)::timestamp AT TIME ZONE $4,''[)'') && $5',
      f->>'table',f->>'column',t->>'column',t->>'column',
      north_star_internal.booking_plan_column(storage,spec->>'entityId',spec->>'toFieldId')->>'column',t->>'column')
      INTO overlapping USING NEW.tenant_id,NEW.environment_id,d.record_id,zone,proposed;
    IF overlapping>0 THEN RAISE EXCEPTION 'booking.resourceTimeOff'; END IF; END IF;
  IF NEW.binding->'overbook'='true'::jsonb THEN RETURN NEW; END IF;
  IF plan ? 'capacityFieldId' THEN
    spec := north_star_internal.booking_plan_column(storage,d.entity_id,plan->>'capacityFieldId');
    IF spec->>'column' IS NULL THEN RAISE EXCEPTION 'booking.invalidResourcePlan'; END IF;
    EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',spec->>'column',spec->>'table')
      INTO raw USING NEW.tenant_id,NEW.environment_id,d.record_id;
    capacity := greatest(1,coalesce(floor(nullif(raw,'')::numeric),1)); END IF;
  -- The most allocations live at one instant of the proposed interval, this one included.
  SELECT coalesce(max(n),0)+1 INTO overlapping FROM (SELECT sum(delta) OVER (ORDER BY at NULLS LAST,delta) AS n FROM (
      SELECT lower(c.occupied_interval*proposed) AS at,1 AS delta FROM platform.booking_commitments c
        WHERE c.resource_key=NEW.resource_key AND c.booking_id<>NEW.booking_id AND c.kind='unit' AND c.state IN ('hold','confirmed','inUse')
          AND c.binding->>'operation' IS DISTINCT FROM 'recordOutage' AND c.occupied_interval && proposed
      UNION ALL SELECT upper(c.occupied_interval*proposed),-1 FROM platform.booking_commitments c
        WHERE c.resource_key=NEW.resource_key AND c.booking_id<>NEW.booking_id AND c.kind='unit' AND c.state IN ('hold','confirmed','inUse')
          AND c.binding->>'operation' IS DISTINCT FROM 'recordOutage' AND c.occupied_interval && proposed) changes) running;
  IF overlapping>capacity THEN RAISE EXCEPTION 'booking.noLongerAvailable' USING ERRCODE='exclusion_violation'; END IF;
  RETURN NEW; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_within_calendar(timestamptz,timestamptz,jsonb,text),
  north_star_internal.booking_plan_column(jsonb,text,text),north_star_internal.booking_guard_plan() FROM PUBLIC;
CREATE TRIGGER booking_guard_plan BEFORE INSERT OR UPDATE ON platform.booking_commitments FOR EACH ROW
  EXECUTE FUNCTION north_star_internal.booking_guard_plan();
