-- ASKED-SHORT-1: what somebody asked for and was not to be had. One table, closed to every login, a function that keeps an
-- ask and one that reads them. Nothing here books, moves or prices anything. No role, login or right of a person is added.
CREATE TABLE platform.asked_short (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  ask_id uuid NOT NULL DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL,
  -- `last_at` and `times`: the same ask again within a day of the first is this row.
  asked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  last_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  times integer NOT NULL DEFAULT 1 CHECK (times BETWEEN 1 AND 1000000),
  -- Each with its type: the record it was asked on, the thing or kind, the place and for whom.
  asking_type text NOT NULL CHECK (length(asking_type) BETWEEN 3 AND 180), asking_id uuid NOT NULL,
  thing_type text NOT NULL CHECK (length(thing_type) BETWEEN 3 AND 180), thing_id uuid NOT NULL,
  place_type text CHECK (length(place_type) BETWEEN 3 AND 180), place_id uuid,
  for_type text CHECK (length(for_type) BETWEEN 3 AND 180), for_id uuid,
  from_at timestamptz, until_at timestamptz CHECK (until_at > from_at),
  asked numeric NOT NULL CHECK (asked > 0 AND asked < 1e18),
  -- Empty: whoever refused did not count.
  short numeric CHECK (short > 0 AND short <= asked),
  unit text CHECK (length(unit) BETWEEN 1 AND 40),
  -- What the record it was asked on said it was worth then, for the part that was short; or its line that takes the thing.
  worth numeric CHECK (worth >= 0 AND worth < 1e18), currency_code text CHECK (currency_code ~ '^[A-Z]{3}$'),
  worth_of_line boolean NOT NULL DEFAULT false,
  -- More was asked by this person that day than is kept.
  more boolean NOT NULL DEFAULT false,
  PRIMARY KEY (tenant_id, environment_id, ask_id),
  CHECK ((place_type IS NULL) = (place_id IS NULL)), CHECK ((for_type IS NULL) = (for_id IS NULL)),
  CHECK ((from_at IS NULL) = (until_at IS NULL)), CHECK ((worth IS NULL) = (currency_code IS NULL))
);
CREATE INDEX asked_short_company ON platform.asked_short (tenant_id, environment_id, company_id, asked_at);
-- The amount of one record stands on one row, and the amount of a line on one for each thing: a sum never counts it twice.
CREATE UNIQUE INDEX asked_short_worth_of_record ON platform.asked_short (tenant_id, environment_id, asking_type, asking_id) WHERE worth IS NOT NULL AND NOT worth_of_line;
CREATE UNIQUE INDEX asked_short_worth_of_line ON platform.asked_short (tenant_id, environment_id, asking_type, asking_id, thing_type, thing_id) WHERE worth IS NOT NULL AND worth_of_line;
CREATE INDEX asked_short_person ON platform.asked_short (tenant_id, environment_id, company_id, principal_id, asked_at);
ALTER TABLE platform.asked_short ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.asked_short FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_asked_short ON platform.asked_short USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
REVOKE ALL ON platform.asked_short FROM PUBLIC;
CREATE FUNCTION north_star_internal.asked_short_stays() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'askedShort.stays'; END $$;
CREATE TRIGGER asked_short_stays BEFORE DELETE OR TRUNCATE ON platform.asked_short
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.asked_short_stays();
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.asked_short
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- Of these types, the ones whose records this person may read in this company, by the release that is asked.
CREATE FUNCTION north_star_internal.asked_short_open(c uuid, released uuid, types text[]) RETURNS text[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(r.type_id), '{}') FROM (SELECT q->>'sourceEntityId' AS type_id
    FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released, 'northstar.compiler:projection-family.query-catalog')->'queries') q
    WHERE q->>'queryType' = 'get' AND q->>'tier' = 'q0' AND q->>'lifecycle' = 'active' AND NOT (q ? 'readModel') AND q->>'sourceEntityId' = ANY (types)
    GROUP BY 1 HAVING bool_and(north_star_internal.ledger_may(c, q->>'permissionId', q->>'sourceEntityId'))) r $$;

-- Keeps one ask of the person of this session, after the press itself was undone. It answers `kept`, `again` (the same ask
-- within a day: the row stays one, with the most that was asked for), `full` (this person or the company asked for more in
-- a day than is kept) or `off` (the company did not choose it). A person's asks go one after the other, so the counts hold.
CREATE FUNCTION platform.asked_short_keep(released uuid, c uuid, ask jsonb) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  who uuid := north_star_internal.agent_trail_person(c); now_at timestamptz := clock_timestamp(); n platform.asked_short; was platform.asked_short; newest uuid; more_short boolean; BEGIN
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.surface-manifest')->'askedShort', '[]')) one WHERE one->>'entityId' = ask->>'askingType') THEN RETURN 'off'; END IF;
  IF cardinality(north_star_internal.asked_short_open(c, released, ARRAY[ask->>'askingType'])) = 0 THEN
    RAISE EXCEPTION 'askedShort.denied' USING ERRCODE = '42501'; END IF;
  n.asking_type := ask->>'askingType'; n.asking_id := (ask->>'askingId')::uuid; n.thing_type := ask->>'thingType'; n.thing_id := (ask->>'thingId')::uuid;
  n.place_type := ask->>'placeType'; n.place_id := (ask->>'placeId')::uuid; n.for_type := ask->>'forType'; n.for_id := (ask->>'forId')::uuid;
  n.from_at := (ask->>'from')::timestamptz; n.until_at := (ask->>'until')::timestamptz; n.asked := (ask->>'asked')::numeric; n.short := (ask->>'short')::numeric;
  n.unit := ask->>'unit';
  -- More, or other hours, of what is booked already: the booking says of what, and how many it has.
  IF n.thing_id IS NULL THEN
    SELECT d.entity_id, d.record_id, coalesce(n.asked, f.quantity), coalesce(n.from_at, lower(f.agreed_interval)), coalesce(n.until_at, upper(f.agreed_interval))
        INTO n.thing_type, n.thing_id, n.asked, n.from_at, n.until_at
      FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id, environment_id, resource_key)
      JOIN platform.booking_owner_cursors o USING (tenant_id, environment_id, owner_key)
      WHERE (f.tenant_id, f.environment_id, f.booking_id, o.entity_id, o.record_id) = (t, e, (ask->>'bookingId')::uuid, n.asking_type, n.asking_id);
    IF NOT FOUND THEN RAISE EXCEPTION 'askedShort.invalid'; END IF; END IF;
  n.worth_of_line := ask ? 'worthOf';
  -- The record, or the line, says what all of it is worth; the part that was short is worth its share. Not counted, so not known.
  SELECT round((ask->>'worth')::numeric * least(n.short, b.base) / b.base, u.minor_unit), u.currency_code INTO n.worth, n.currency_code
    FROM platform.ledger_currencies u, (SELECT coalesce((ask->>'worthOf')::numeric, n.asked) AS base) b WHERE u.currency_code = ask->>'currency' AND n.short IS NOT NULL AND (ask->>'worth')::numeric >= 0;
  -- Two companies never wait for each other here, nor two people of one, but for the company's own count.
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.asked_short:' || t || ':' || e || ':' || c || ':' || who, 0));
  -- Nor do two people take the amount of the same record at once. After the lock of the person, always, so nobody waits in a ring.
  IF n.worth IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('northstar.asked_short.worth:' || t || ':' || e || ':' || n.asking_type || ':' || n.asking_id, 0)); END IF;
  SELECT * INTO was FROM platform.asked_short a WHERE (a.tenant_id, a.environment_id, a.company_id, a.principal_id) = (t, e, c, who)
      AND a.asked_at > now_at - interval '1 day' AND (a.asking_type, a.thing_type, a.thing_id) = (n.asking_type, n.thing_type, n.thing_id)
      AND (a.place_id, a.from_at, a.until_at) IS NOT DISTINCT FROM (n.place_id, n.from_at, n.until_at)
      -- The same customer; where none is known, the same record.
      AND a.for_id IS NOT DISTINCT FROM n.for_id AND (n.for_id IS NOT NULL OR a.asking_id = n.asking_id)
    ORDER BY a.asked_at DESC LIMIT 1;
  -- What the record is worth stands on another ask of it already: whatever else is asked on it has no amount of its own.
  IF n.worth IS NOT NULL AND EXISTS (SELECT FROM platform.asked_short a WHERE (a.tenant_id, a.environment_id, a.asking_type, a.asking_id) = (t, e, n.asking_type, n.asking_id)
      AND a.worth IS NOT NULL AND a.ask_id IS DISTINCT FROM was.ask_id
      AND (NOT (a.worth_of_line AND n.worth_of_line) OR (a.thing_type, a.thing_id) = (n.thing_type, n.thing_id))) THEN
    n.worth := NULL; n.currency_code := NULL; END IF;
  IF was.ask_id IS NOT NULL THEN
    more_short := (coalesce(n.short, 0), n.asked) > (coalesce(was.short, 0), was.asked);
    IF more_short THEN was.asked := n.asked; was.short := n.short; END IF;
    -- The row stands on the record it was first asked on, and the amount on it is that record's.
    IF n.worth IS NOT NULL AND was.asking_id = n.asking_id AND (more_short OR was.worth IS NULL) THEN
      was.worth := n.worth; was.currency_code := n.currency_code; was.worth_of_line := n.worth_of_line; END IF;
    UPDATE platform.asked_short a SET last_at = now_at, times = least(a.times + 1, 1000000),
        asked = was.asked, short = was.short, worth = was.worth, currency_code = was.currency_code, worth_of_line = was.worth_of_line
      WHERE (a.tenant_id, a.environment_id, a.ask_id) = (t, e, was.ask_id);
    RETURN 'again'; END IF;
  IF (SELECT count(*) >= 60 FROM platform.asked_short a WHERE (a.tenant_id, a.environment_id, a.company_id, a.principal_id) = (t, e, c, who)
        AND a.asked_at > now_at - interval '1 day')
    OR (SELECT count(*) >= 2000 FROM platform.asked_short a WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, c) AND a.asked_at > now_at - interval '1 day') THEN
    SELECT a.ask_id INTO newest FROM platform.asked_short a WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, c) AND a.asked_at > now_at - interval '1 day'
      ORDER BY (a.principal_id = who) DESC, a.asked_at DESC LIMIT 1;
    UPDATE platform.asked_short a SET more = true WHERE (a.tenant_id, a.environment_id, a.ask_id) = (t, e, newest) AND NOT a.more;
    RETURN 'full'; END IF;
  INSERT INTO platform.asked_short (tenant_id, environment_id, company_id, principal_id, asked_at, last_at, asking_type, asking_id, thing_type, thing_id,
      place_type, place_id, for_type, for_id, from_at, until_at, asked, short, unit, worth, currency_code, worth_of_line)
    VALUES (t, e, c, who, now_at, now_at, n.asking_type, n.asking_id, n.thing_type, n.thing_id, n.place_type, n.place_id, n.for_type, n.for_id,
      n.from_at, n.until_at, n.asked, n.short, n.unit, n.worth, n.currency_code, n.worth_of_line);
  RETURN 'kept'; END $$;

-- The asks of the last days on records of these types, for whoever may read those records in this company. Which names and
-- amounts of a row are told, the list asks for whoever looks, column by column.
CREATE FUNCTION north_star_internal.asked_short_rows(c uuid, released uuid, types text[], days integer)
RETURNS TABLE (row_id text, asking_type text, asking_id uuid, thing_type text, thing_id uuid, place_type text, place_id uuid, for_type text, for_id uuid,
  day date, from_at timestamptz, until_at timestamptz, asked numeric, short numeric, unit text, worth numeric, currency text, who text, asked_at timestamptz,
  times integer, more boolean, mine boolean, met boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); open text[]; BEGIN
  open := north_star_internal.asked_short_open(c, released, types);
  -- The day of a moment by the calendar the company had then, as every list tells it; its calendars are read once and not
  -- for each row. Before the first of them that one holds.
  RETURN QUERY WITH calendars AS MATERIALIZED (SELECT k.time_zone, k.business_day_boundary, k.effective_from FROM north_star_internal.schedule_calendar_rows(t, e, c) k)
  SELECT a.ask_id::text, a.asking_type, a.asking_id, a.thing_type, a.thing_id, a.place_type, a.place_id, a.for_type, a.for_id,
      (coalesce(a.from_at, a.asked_at) AT TIME ZONE its.time_zone - its.business_day_boundary)::date, a.from_at, a.until_at, a.asked, a.short, a.unit, a.worth, a.currency_code,
      p.display_name,
      a.asked_at, a.times, a.more, a.principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid,
      -- As many of that kind of thing are booked for this record by now, for all of those hours. Goods have no hours: not known.
      CASE WHEN a.from_at IS NOT NULL THEN a.asked <= coalesce((SELECT sum(f.quantity) FROM platform.booking_owner_cursors o
        JOIN platform.booking_commitments f USING (tenant_id, environment_id, owner_key) JOIN platform.booking_resources d USING (tenant_id, environment_id, resource_key)
        WHERE (o.tenant_id, o.environment_id, o.entity_id, o.company_id, o.record_id) = (t, e, a.asking_type, c, a.asking_id) AND d.entity_id = a.thing_type
          AND lower(f.agreed_interval) <= a.from_at AND upper(f.agreed_interval) >= a.until_at AND f.parent_id IS NULL
          AND (f.state IN ('confirmed', 'inUse', 'returned', 'completed') OR f.state = 'hold' AND f.deadline > statement_timestamp())), 0) END
    FROM platform.asked_short a LEFT JOIN platform.staff_accounts p ON (p.tenant_id, p.environment_id, p.principal_id) = (t, e, a.principal_id)
      LEFT JOIN LATERAL (SELECT k.time_zone, k.business_day_boundary FROM calendars k ORDER BY k.effective_from <= coalesce(a.from_at, a.asked_at) DESC,
        CASE WHEN k.effective_from <= coalesce(a.from_at, a.asked_at) THEN k.effective_from END DESC NULLS LAST, k.effective_from LIMIT 1) its ON true
    WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, c) AND a.asking_type = ANY (open)
      AND a.asked_at > statement_timestamp() - make_interval(days => least(greatest(days, 1), 3660)); END $$;

REVOKE ALL ON FUNCTION north_star_internal.asked_short_stays(), north_star_internal.asked_short_open(uuid, uuid, text[]),
  platform.asked_short_keep(uuid, uuid, jsonb), north_star_internal.asked_short_rows(uuid, uuid, text[], integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.asked_short_keep(uuid, uuid, jsonb) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.asked_short_rows(uuid, uuid, text[], integer) TO north_star_module_runtime;

-- No program writes the table for a person (0469): asked again behind the last new table. How long it is kept (0486): what
-- was asked for on a record goes with that record; no booking, bill or count rests on it.
SELECT north_star_internal.program_guard_tables();
SELECT north_star_internal.erasing_answer('asked_short', NULL, false, 'what kinds of record an ask names, and in what it was counted',
  'asked short worth', '', '', 'asking_type currency_code for_type place_type thing_type unit');

-- The choice stays closed in the real sign-in, alone and inside a set, until its own review: `STAFF_PARTS_CLOSED` and
-- `onNoForm` in staff-review-kinds.ts hold the same. Both functions go on from the text that stands, with one line more.
DO $do$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('north_star_internal', 'staff_member_closed_part', $a$('guardMove','$.**.kind ? (@ == "bankMatched")')$a$, $b$('guardMove','$.**.kind ? (@ == "bankMatched")'),
      -- ASKED-SHORT-1: what was asked for and not to be had, kept.
      ('declareChangeHistory','$.**.of ? (@ == "askedShort")')$b$),
      ('north_star_internal', 'staff_part_waits', $a$    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "guardMove").** ? (@.kind == "bankMatched")')$a$, $b$    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "guardMove").** ? (@.kind == "bankMatched")')
    -- ASKED-SHORT-1: nor what was asked for and not to be had, kept.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareChangeHistory").** ? (@.of == "askedShort")')$b$)) AS t(space, routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace=one.space::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'ASKED-SHORT-1: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $do$;
