-- HAS-NOW-1: one place that says who has what now. platform.record_holds (0264) kept what a
-- linked step or an exchange took; it now also has a row for a unit a booking handed over and
-- for a person's running clock. Such a row POINTS to the engine's own row (`engine_id`: the
-- booking, the time entry) and copies no time, person or quantity from it: the booking engine
-- still judges time, the stock engine quantity, and a row whose engine row is over counts for
-- nothing.
--
-- 1. The table: three columns' rules widened, one column added. Rows written before stay as
--    they are and mean what they meant.
-- 2. One writer for those rows, called by a trigger on each engine's own table, so in the
--    engine's own transaction and for every route into it (a press, a linked step, an
--    exchange, an import, a correction, the timer), without restating either engine.
-- 3. The reader north_star_internal.record_holds_of (0264), replaced whole: asked with no
--    list of links it answers what is stored about one record from both sides.
-- 4. north_star_internal.record_hold_own_move (0264), replaced whole: a cancel or archive lets
--    go of what a STEP took, never of what a booking or a clock has.
--
-- No table, permission, table grant, role grant or EXECUTE grant is added.

ALTER TABLE platform.record_holds
  ALTER COLUMN relation_id DROP NOT NULL,
  ADD COLUMN engine_id uuid,
  DROP CONSTRAINT record_holds_source_check,
  ADD CONSTRAINT record_holds_source_check CHECK (source IN ('step', 'exchange', 'opened', 'booking', 'clock')),
  ADD CONSTRAINT record_holds_points_check CHECK ((source IN ('booking', 'clock')) = (engine_id IS NOT NULL)
    AND (source IN ('booking', 'clock')) = (relation_id IS NULL));
COMMENT ON COLUMN platform.record_holds.engine_id IS
  'The booking or the time entry this row points to. taken_by then names the booking role or the time block.';
CREATE UNIQUE INDEX record_holds_engine_idx ON platform.record_holds
  (tenant_id, environment_id, engine_id) WHERE let_go_at IS NULL AND engine_id IS NOT NULL;

-- The one writer of a pointing row: `has` false, or another thing under the same engine row
-- (an exchange), closes the open one. Takes no lock but its own row's, after the engine's.
CREATE FUNCTION north_star_internal.record_hold_point(t uuid, e uuid, company uuid, kind text, engine uuid,
  holder_type text, holder uuid, held_type text, held uuid, part text, has boolean)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  UPDATE platform.record_holds h SET let_go_by = part, let_go_at = statement_timestamp()
    WHERE (h.tenant_id, h.environment_id, h.engine_id) = (t, e, engine) AND h.source = kind AND h.let_go_at IS NULL
      AND NOT (has AND (h.held_entity, h.held_id) = (held_type, held));
  -- A type every company shares has no owner to say it for, as in 0256.
  IF has AND company IS NOT NULL THEN
    INSERT INTO platform.record_holds (tenant_id, environment_id, company_id, holder_entity, holder_id,
        held_entity, held_id, source, engine_id, taken_by)
      VALUES (t, e, company, holder_type, holder, held_type, held, kind, engine, part)
      ON CONFLICT (tenant_id, environment_id, engine_id) WHERE let_go_at IS NULL AND engine_id IS NOT NULL DO NOTHING; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_point(uuid, uuid, uuid, text, uuid, text, uuid, text, uuid, text, boolean) FROM PUBLIC;

-- Handed over: `inUse`, in every way the engine has of saying so. Time a unit is out of
-- service (recordOutage) is nobody's.
CREATE FUNCTION north_star_internal.record_hold_booking() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE o platform.booking_owner_cursors; d platform.booking_resources; BEGIN
  IF NEW.binding->>'operation' = 'recordOutage'
    OR (NEW.state <> 'inUse' AND (TG_OP = 'INSERT' OR OLD.state <> 'inUse')) THEN RETURN NULL; END IF;
  SELECT * INTO STRICT o FROM platform.booking_owner_cursors c
    WHERE (c.tenant_id, c.environment_id, c.owner_key) = (NEW.tenant_id, NEW.environment_id, NEW.owner_key);
  SELECT * INTO STRICT d FROM platform.booking_resources b
    WHERE (b.tenant_id, b.environment_id, b.resource_key) = (NEW.tenant_id, NEW.environment_id, NEW.resource_key);
  PERFORM north_star_internal.record_hold_point(NEW.tenant_id, NEW.environment_id, o.company_id, 'booking', NEW.booking_id,
    o.entity_id, o.record_id, d.entity_id, d.record_id, NEW.slot_id, NEW.state = 'inUse');
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_booking() FROM PUBLIC;
CREATE TRIGGER record_hold_booking AFTER INSERT OR UPDATE ON platform.booking_commitments
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.record_hold_booking();

-- A running clock: the record has the person who is clocked in on it.
CREATE FUNCTION north_star_internal.record_hold_clock() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v platform.time_entry_revisions; BEGIN
  SELECT * INTO STRICT v FROM platform.time_entry_revisions r
    WHERE (r.tenant_id, r.environment_id, r.entry_id, r.revision) = (NEW.tenant_id, NEW.environment_id, NEW.entry_id, NEW.revision);
  PERFORM north_star_internal.record_hold_point(NEW.tenant_id, NEW.environment_id, NEW.company_id, 'clock', NEW.entry_id,
    NEW.entity_id, NEW.record_id, v.worker_entity_id, v.worker_record_id, NEW.block_id, NEW.state = 'open');
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_clock() FROM PUBLIC;
CREATE TRIGGER record_hold_clock AFTER INSERT OR UPDATE ON platform.time_entry_heads
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.record_hold_clock();

-- What is out and who is clocked in as this runs. The engines' own rows say it, so nothing
-- is guessed; what a step took before 0264 stays unknown, as 0264 says.
INSERT INTO platform.record_holds (tenant_id, environment_id, company_id, holder_entity, holder_id,
    held_entity, held_id, source, engine_id, taken_by)
  SELECT f.tenant_id, f.environment_id, o.company_id, o.entity_id, o.record_id, d.entity_id, d.record_id, 'booking', f.booking_id, f.slot_id
    FROM platform.booking_commitments f
    JOIN platform.booking_owner_cursors o USING (tenant_id, environment_id, owner_key)
    JOIN platform.booking_resources d USING (tenant_id, environment_id, resource_key)
    WHERE f.state = 'inUse' AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage' AND o.company_id IS NOT NULL
  UNION ALL SELECT h.tenant_id, h.environment_id, h.company_id, h.entity_id, h.record_id, v.worker_entity_id, v.worker_record_id,
      'clock', h.entry_id, h.block_id
    FROM platform.time_entry_heads h JOIN platform.time_entry_revisions v USING (tenant_id, environment_id, entry_id, revision)
    WHERE h.state = 'open' AND h.company_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- One open row as a value, or null where it no longer counts. `since` and `until` are the
-- engine's own at this moment: a corrected hand-over is corrected here too. `until` is what was
-- agreed, and says nothing about whether it was given back. `part`: a unit of a set or class.
-- `canEnd`: false where nobody can end it any more: a clock whose person's account is closed,
-- and a thing a step took that is archived since, which no action can read. `forgotten`: a
-- clock open longer than the business's own "flag open after" hours. `stands`: the stage the
-- thing stands in; what a stage means is the reader's to judge. `mine`: the clock of the
-- person who asks, which a step of that person's own action can stop. `line`: the number of
-- the line, where that is what somebody is clocked in on.
CREATE FUNCTION north_star_internal.record_hold_value(h platform.record_holds, app jsonb, storage jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE since timestamptz := h.taken_at; until timestamptz; part boolean := false; ends boolean := true; forgotten boolean := false;
  spec jsonb; stage text; stands jsonb; mine boolean; line text; BEGIN
  IF h.let_go_at IS NOT NULL THEN RETURN NULL; END IF;
  IF h.source = 'booking' THEN
    SELECT coalesce((SELECT max(u.effective_start) FROM north_star_internal.booking_current_evidence(f) u
          WHERE u.evidence_kind = 'use' AND u.resource_key = f.resource_key AND NOT u.voided), h.taken_at),
        upper(f.agreed_interval), f.parent_id IS NOT NULL INTO since, until, part
      FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id, environment_id, resource_key)
      WHERE (f.tenant_id, f.environment_id, f.booking_id, f.state) = (h.tenant_id, h.environment_id, h.engine_id, 'inUse')
        AND (d.entity_id, d.record_id) = (h.held_entity, h.held_id);
    IF NOT FOUND THEN RETURN NULL; END IF;
  ELSIF h.source = 'clock' THEN
    SELECT c.started_at, EXISTS (SELECT FROM platform.staff_accounts a
        WHERE (a.tenant_id, a.environment_id, a.principal_id, a.status) = (c.tenant_id, c.environment_id, c.principal_id, 'active')),
        coalesce(north_star_internal.time_now() - c.started_at
          > make_interval(hours => (storage #>> '{timeClockRules,flagOpenAfterHours}')::integer), false),
        CASE WHEN c.principal_id::text = current_setting('north_star.principal_id', true) THEN true END
      INTO since, ends, forgotten, mine FROM platform.time_entry_heads c
      WHERE (c.tenant_id, c.environment_id, c.entry_id, c.state) = (h.tenant_id, h.environment_id, h.engine_id, 'open');
    IF NOT FOUND THEN RETURN NULL; END IF;
    SELECT x.value, c->>'physicalName' INTO spec, stage FROM jsonb_array_elements(storage->'entities') x, jsonb_array_elements(x.value->'columns') c
      WHERE x.value->>'entityId' = h.holder_entity AND c->>'canonicalFieldId' = replace(h.holder_entity, ':entity.', ':field.') || '_line_number';
    IF FOUND THEN
      EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND record_id = $3',
        stage, spec->>'physicalTableName') INTO line USING h.tenant_id, h.environment_id, h.holder_id; stage := NULL; END IF;
  ELSIF NOT (h.source = 'opened' OR north_star_internal.record_hold_link(app, h.holder_entity, h.relation_id))
    OR NOT north_star_internal.record_hold_counts(h, storage, north_star_internal.record_hold_stopped(app, h.held_entity))
    THEN RETURN NULL; END IF;
  SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = h.held_entity;
  IF h.source <> 'clock' AND spec IS NOT NULL THEN
    EXECUTE format('SELECT to_jsonb(x) FROM north_star_module.%I x WHERE tenant_id = $1 AND environment_id = $2 AND record_id = $3',
      spec->>'physicalTableName') INTO stands USING h.tenant_id, h.environment_id, h.held_id;
    ends := stands->>'archived_at' IS NULL;
    SELECT c->>'physicalName' INTO stage FROM jsonb_array_elements(app->'stateMachines') m, jsonb_array_elements(spec->'columns') c
      WHERE m->>'lifecycle' = 'active' AND m #>> '{entity,targetId}' = h.held_entity
        AND c->>'canonicalFieldId' = m #>> '{stateField,fieldId}'; END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object('source', h.source, 'by', h.taken_by, 'relationId', h.relation_id,
    'holder', jsonb_build_object('entityId', h.holder_entity, 'recordId', h.holder_id),
    'held', jsonb_build_object('entityId', h.held_entity, 'recordId', h.held_id),
    'since', since, 'until', until, 'part', part, 'canEnd', ends, 'forgotten', forgotten, 'stands', stands->>stage, 'mine', mine, 'line', line)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_value(platform.record_holds, jsonb, jsonb) FROM PUBLIC;

-- What is stored about one record: `who` has it, what it `has` itself or through its lines,
-- and how many other records `wait` for it with a live booking. `links`: where something is
-- stored, the stage of each record that a step of this record's own actions moves, by link;
-- left out where there is none (an empty link, an archived record).
CREATE FUNCTION north_star_internal.record_has_now(t uuid, e uuid, r uuid, entity text, record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE app jsonb; storage jsonb; link jsonb; spec jsonb; found uuid[]; mine uuid[] := ARRAY[record]; who jsonb := '[]'; has jsonb := '[]'; waiting integer;
  links jsonb := '{}'; linked uuid; stage text; BEGIN
  IF EXISTS (SELECT FROM platform.record_holds h WHERE (h.tenant_id, h.environment_id) = (t, e) AND h.let_go_at IS NULL
      AND (h.held_id = record OR h.holder_id = record OR h.holder_entity <> entity)) THEN
    app := platform.document_app(t, e, r);
    storage := north_star_internal.booking_projection(t, e, r, 'storageTargetPayload');
    -- The record's lines, where a line can have something of its own.
    FOR link IN SELECT value FROM jsonb_array_elements(coalesce(storage->'relations', '[]'))
      WHERE value->>'targetEntityId' = entity AND value->>'ownership' = 'parentScopedChild'
        AND EXISTS (SELECT FROM platform.record_holds h WHERE (h.tenant_id, h.environment_id, h.holder_entity) = (t, e, value->>'sourceEntityId')
          AND h.let_go_at IS NULL) LOOP
      SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = link->>'sourceEntityId';
      EXECUTE format('SELECT array_agg(record_id) FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3',
        spec->>'physicalTableName', link#>>'{relationColumn,physicalName}') INTO found USING t, e, record;
      mine := mine || coalesce(found, '{}'); END LOOP;
    SELECT coalesce(jsonb_agg(v.one ORDER BY v.one->>'since', v.hold_id) FILTER (WHERE (v.held_entity, v.held_id) = (entity, record)), '[]'),
        coalesce(jsonb_agg(v.one ORDER BY v.one->>'since', v.hold_id) FILTER (WHERE v.holder_id = ANY (mine)), '[]') INTO who, has
      FROM (SELECT h.hold_id, h.held_entity, h.held_id, h.holder_id, north_star_internal.record_hold_value(h, app, storage) AS one
        FROM platform.record_holds h WHERE (h.tenant_id, h.environment_id) = (t, e) AND h.let_go_at IS NULL
          AND (h.held_id = record OR h.holder_id = ANY (mine))) v WHERE v.one IS NOT NULL;
    IF has <> '[]' THEN
      FOR link IN SELECT x.value FROM jsonb_array_elements(coalesce(storage->'relations', '[]')) x
        WHERE x.value->>'sourceEntityId' = entity AND EXISTS (
          SELECT FROM jsonb_array_elements(app->'stateMachines') m, jsonb_array_elements(m->'transitions') y,
              jsonb_array_elements(coalesce(y->'linkedSteps', '[]')) s
            WHERE m->>'lifecycle' = 'active' AND m #>> '{entity,targetId}' = entity
              AND s->>'operationKind' = 'move' AND s->>'relationId' = x.value->>'relationId') LOOP
        SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = entity;
        EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND record_id = $3',
          link#>>'{relationColumn,physicalName}', spec->>'physicalTableName') INTO linked USING t, e, record;
        SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = link->>'targetEntityId';
        SELECT c->>'physicalName' INTO stage FROM jsonb_array_elements(app->'stateMachines') m, jsonb_array_elements(spec->'columns') c
          WHERE m->>'lifecycle' = 'active' AND m #>> '{entity,targetId}' = link->>'targetEntityId'
            AND c->>'canonicalFieldId' = m #>> '{stateField,fieldId}';
        IF linked IS NOT NULL AND stage IS NOT NULL THEN
          EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND record_id = $3 AND archived_at IS NULL',
            stage, spec->>'physicalTableName') INTO stage USING t, e, linked;
          IF stage IS NOT NULL THEN links := links || jsonb_build_object(link->>'relationId', stage); END IF; END IF; END LOOP; END IF; END IF;
  SELECT count(DISTINCT f.owner_key) INTO waiting FROM platform.booking_resources d
    JOIN platform.booking_commitments f USING (tenant_id, environment_id, resource_key)
    JOIN platform.booking_owner_cursors o USING (tenant_id, environment_id, owner_key)
    WHERE (d.tenant_id, d.environment_id, d.entity_id, d.record_id) = (t, e, entity, record)
      AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage' AND f.parent_id IS NULL
      AND (f.state = 'confirmed' AND upper(f.occupied_interval) > north_star_internal.booking_now()
        OR f.state = 'hold' AND f.deadline > north_star_internal.booking_now())
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(who) w WHERE w#>>'{holder,recordId}' = o.record_id::text);
  RETURN jsonb_build_object('who', who, 'has', has, 'waiting', waiting,
    'zone', (SELECT c.time_zone FROM platform.inventory_tenant_calendars c WHERE c.tenant_id = t))
    || CASE WHEN links = '{}' THEN '{}' ELSE jsonb_build_object('links', links) END; END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_has_now(uuid, uuid, uuid, text, uuid) FROM PUBLIC;

-- 0264's body with the first question marked HAS-NOW-1, and pointing rows left out of the
-- questions about links.
CREATE OR REPLACE FUNCTION north_star_internal.record_holds_of(
  r uuid, held_type text, held uuid, links text[], stopped text[], asking uuid, asking_link text,
  asking_type text DEFAULT NULL, taking boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; holders jsonb := '[]'; own jsonb; BEGIN
  IF nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN RAISE EXCEPTION 'recordHold.unavailable'; END IF;
  -- HAS-NOW-1: no links named: everything stored about this one record.
  IF links IS NULL THEN RETURN north_star_internal.record_has_now(t, e, r, held_type, held); END IF;
  IF EXISTS (SELECT FROM platform.record_holds h
      WHERE (h.tenant_id, h.environment_id, h.held_id) = (t, e, held) AND h.relation_id IS NOT NULL AND h.let_go_at IS NULL) THEN
    storage := north_star_internal.booking_projection(t, e, r, 'storageTargetPayload');
    SELECT coalesce(jsonb_agg(jsonb_build_object('entityId', h.holder_entity, 'recordId', h.holder_id) ORDER BY h.taken_at, h.hold_id), '[]'),
        (jsonb_agg(jsonb_build_object('operationId', h.taken_by, 'relationId', h.relation_id) ORDER BY h.taken_at DESC, h.hold_id)
          FILTER (WHERE h.holder_id = asking))->0
      INTO holders, own FROM platform.record_holds h
      WHERE (h.tenant_id, h.environment_id, h.held_id) = (t, e, held) AND h.let_go_at IS NULL
        AND h.held_entity = held_type AND (h.source = 'opened' OR h.relation_id = ANY (links))
        AND north_star_internal.record_hold_counts(h, storage, stopped); END IF;
  RETURN jsonb_build_object('holders', holders, 'by', own, 'had', asking IS NOT NULL AND EXISTS (SELECT FROM platform.record_holds h
    WHERE (h.tenant_id, h.environment_id, h.holder_id) = (t, e, asking) AND h.relation_id = asking_link),
    'now', CASE WHEN asking_type IS NOT NULL THEN
      (SELECT u.unit FROM north_star_internal.record_unit_now(r, t, e, asking_type, asking, asking_link, held_type, held, taking) u) END); END $$;

-- 0264's body with the two conditions marked HAS-NOW-1.
CREATE OR REPLACE FUNCTION north_star_internal.record_hold_own_move(t uuid, e uuid, storage jsonb, holder_type text, holder uuid, move text, ends boolean)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE h platform.record_holds; spec jsonb; BEGIN
  IF NOT ends THEN
    UPDATE platform.record_holds u SET seen_xid = pg_current_xact_id()
      WHERE (u.tenant_id, u.environment_id, u.holder_id) = (t, e, holder) AND u.holder_entity = holder_type AND u.let_go_at IS NULL
        -- HAS-NOW-1: a move of the record says nothing about an engine's own row.
        AND u.engine_id IS NULL
        AND NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
          WHERE (o.tenant_id, o.environment_id, o.record_id) = (t, e, holder) AND o.kind = 'transitioned'
            AND o.record_type = holder_type AND o.writer_xid > u.seen_xid AND o.writer_xid <> pg_current_xact_id());
    RETURN; END IF;
  FOR h IN SELECT * FROM platform.record_holds o WHERE (o.tenant_id, o.environment_id, o.holder_id) = (t, e, holder)
    AND o.holder_entity = holder_type AND o.let_go_at IS NULL
    -- HAS-NOW-1: only the engine ends what its own row says.
    AND o.engine_id IS NULL ORDER BY o.held_id LOOP
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = h.held_entity;
    IF spec IS NOT NULL THEN
      EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR UPDATE',
        spec->>'physicalTableName') USING t, e, h.held_id; END IF;
    UPDATE platform.record_holds u SET let_go_by = move, let_go_at = statement_timestamp()
      WHERE (u.tenant_id, u.environment_id, u.company_id, u.hold_id) = (t, e, h.company_id, h.hold_id); END LOOP; END $$;
