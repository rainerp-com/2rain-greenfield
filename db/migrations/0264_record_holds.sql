-- BOOKING-EDGES-1, round 5: that a record HAS a bookable record is a stored fact.
--
-- 1. platform.record_holds: one row for each time a record took hold of the record
--    one of its links names; appended or closed, told of its holder's later moves, and
--    never deleted. Tenant, environment and company are in the key. Written only by
--    platform.record_hold_write, inside the governed write of the move it is about.
-- 2. north_star_internal.record_holds_of: who has a record now, read the same way.
-- 3. platform.contact_decide (0203), replaced whole with one line added: the customer's
--    answer moves a record too, so it tells what the record has, as every mover does
--    (test/architecture/record-state-writers.test.ts fails for one that does not).
-- 4. north_star_internal.require_record_archivable (0257), replaced whole: a merge also
--    refuses a record that has another one, or that another one has.
--
-- Neither function is an authority: they need no permission, give none and name
-- nobody to a person (the gateway decides whether a holder may be named). EXECUTE is
-- the runtime login's alone, not the module role's and nobody else's.
--
-- Nothing is backfilled. A record under way when this runs has nothing until its
-- next step, which is how every step worked before.

CREATE TABLE platform.record_holds (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  company_id uuid NOT NULL,
  hold_id uuid NOT NULL DEFAULT gen_random_uuid(),
  holder_entity text NOT NULL,
  holder_id uuid NOT NULL,
  relation_id text NOT NULL,
  held_entity text NOT NULL,
  held_id uuid NOT NULL,
  -- Where the hold comes from, which decides whether it still counts: the holder's own
  -- step; an exchange inside this booking of the holder; or the step of another record
  -- that opened the holder about this one.
  source text NOT NULL CHECK (source IN ('step', 'exchange', 'opened')),
  booking_id uuid,
  -- The holder's last own move that took it or kept it: its step says the stage it is had at.
  taken_by text NOT NULL,
  taken_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  -- The transaction that took it, and the holder's last move this row was told of.
  taken_xid xid8 NOT NULL DEFAULT pg_current_xact_id(),
  seen_xid xid8 NOT NULL DEFAULT pg_current_xact_id(),
  let_go_by text,
  let_go_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, company_id, hold_id),
  CHECK ((source = 'exchange') = (booking_id IS NOT NULL)),
  CHECK ((let_go_by IS NULL) = (let_go_at IS NULL))
);
CREATE UNIQUE INDEX record_holds_open_idx ON platform.record_holds
  (tenant_id, environment_id, holder_id, relation_id, source) WHERE let_go_at IS NULL;
CREATE INDEX record_holds_held_idx ON platform.record_holds
  (tenant_id, environment_id, held_id) WHERE let_go_at IS NULL;
CREATE INDEX record_holds_holder_idx ON platform.record_holds
  (tenant_id, environment_id, holder_id);
ALTER TABLE platform.record_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.record_holds FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.record_holds FROM PUBLIC;
-- A hold is compared with the moves its two records made since.
CREATE INDEX record_transition_occurrences_record_idx ON platform.record_creation_occurrences
  (tenant_id, environment_id, record_id, writer_xid) WHERE kind = 'transitioned';

-- Whether an open row still counts: the holder is live, in this company, and its link
-- still names the held record; the holder made no move this row was not told of (a
-- release without the step, or an older program, moved it on); and the held record has
-- not stood in a stage where it can be booked since. `stopped` are the stages the
-- release says stop bookings. So nothing stale counts after a rollback and back.
-- The hold of an exchange ends as every other does: by the holder's own step, its cancel
-- or archive, or the next exchange. Its booking may be returned or cancelled by then: it
-- only has to name the held record still. `left_by`: the booking that exchanged it in this
-- transaction.
CREATE FUNCTION north_star_internal.record_hold_counts(h platform.record_holds, storage jsonb, stopped text[], left_by uuid DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE holder jsonb; link jsonb; named boolean; BEGIN
  SELECT value INTO holder FROM jsonb_array_elements(storage->'entities')
    WHERE value->>'entityId' = h.holder_entity AND value->>'lifecycle' = 'active';
  SELECT value INTO link FROM jsonb_array_elements(storage->'relations')
    WHERE value->>'relationId' = h.relation_id AND value->>'sourceEntityId' = h.holder_entity
      AND value->>'targetEntityId' = h.held_entity;
  IF h.let_go_at IS NOT NULL OR holder IS NULL OR link IS NULL THEN RETURN false; END IF;
  EXECUTE format('SELECT true FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3
      AND legal_entity_id=$4 AND ($6 OR %I=$5) AND archived_at IS NULL',
    holder->>'physicalTableName', link->'relationColumn'->>'physicalName')
    INTO named USING h.tenant_id, h.environment_id, h.holder_id, h.company_id, h.held_id, h.source = 'exchange';
  RETURN named IS TRUE
    AND (h.source <> 'exchange' OR h.booking_id = left_by OR EXISTS (SELECT FROM platform.booking_commitments f
      JOIN platform.booking_resources d USING (tenant_id, environment_id, resource_key)
      WHERE (f.tenant_id, f.environment_id, f.booking_id) = (h.tenant_id, h.environment_id, h.booking_id)
        AND (d.entity_id, d.record_id) = (h.held_entity, h.held_id)))
    AND NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
      WHERE (o.tenant_id, o.environment_id, o.record_id) = (h.tenant_id, h.environment_id, h.holder_id)
        AND o.kind = 'transitioned' AND o.record_type = h.holder_entity AND o.writer_xid > h.seen_xid)
    AND NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
      WHERE (o.tenant_id, o.environment_id, o.record_id) = (h.tenant_id, h.environment_id, h.held_id)
        AND o.kind = 'transitioned' AND o.record_type = h.held_entity AND o.writer_xid > h.taken_xid
        AND o.to_state <> ALL (stopped)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_counts(platform.record_holds, jsonb, text[], uuid) FROM PUBLIC;

-- The stages of a type in which a release says it cannot be booked (`blockedStatesOf`).
CREATE FUNCTION north_star_internal.record_hold_stopped(app jsonb, held_type text) RETURNS text[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT v), '{}') FROM jsonb_array_elements(app->'stateMachines') m, jsonb_array_elements(app->'operations') b,
      (VALUES ('resourceEntity', 'resourceBlocks'), ('memberEntity', 'memberBlocks')) k(booked, blocks),
      jsonb_array_elements_text(coalesce(b #> ARRAY['booking', k.blocks, 'values'], '[]')) v
    WHERE m->>'lifecycle' = 'active' AND m #>> '{entity,targetId}' = held_type AND b->>'lifecycle' = 'active'
      AND b #>> ARRAY['booking', k.booked] = held_type AND b #>> ARRAY['booking', k.blocks, 'fieldId'] = m #>> '{stateField,fieldId}' $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_stopped(jsonb, text) FROM PUBLIC;

-- Which record a link stands for now. The link stays as it was signed; a booking of the
-- holder that exchanged that record has another one, and it is the one the holder's own
-- actions move. `booking` is that booking, null where the link says it itself. First the
-- one the holder has, whatever became of its booking; where it has none, the one its
-- booking has or gave back. Only a step that starts where the linked record can be booked
-- (`taking`) begins again with the link once that booking is over.
CREATE FUNCTION north_star_internal.record_unit_now(r uuid, t uuid, e uuid, holder_type text, holder uuid, link text, held_type text, signed uuid,
  taking boolean, OUT unit uuid, OUT booking uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE h platform.record_holds; storage jsonb; stopped text[]; BEGIN
  FOR h IN SELECT * FROM platform.record_holds o WHERE (o.tenant_id, o.environment_id, o.holder_id, o.relation_id, o.held_entity)
      = (t, e, holder, link, held_type) AND o.let_go_at IS NULL AND (NOT taking OR EXISTS (SELECT FROM platform.booking_commitments f
        WHERE (f.tenant_id, f.environment_id, f.booking_id) = (t, e, o.booking_id) AND f.state IN ('hold', 'confirmed', 'inUse'))) LOOP
    IF storage IS NULL THEN
      storage := north_star_internal.booking_projection(t, e, r, 'storageTargetPayload');
      stopped := north_star_internal.record_hold_stopped(platform.document_app(t, e, r), held_type); END IF;
    IF north_star_internal.record_hold_counts(h, storage, stopped) THEN
      unit := h.held_id; booking := h.booking_id; EXIT; END IF; END LOOP;
  IF unit IS NULL THEN
    SELECT d.record_id, f.booking_id INTO unit, booking FROM platform.booking_owner_cursors o
      JOIN platform.booking_commitments f ON (f.tenant_id, f.environment_id, f.owner_key) = (o.tenant_id, o.environment_id, o.owner_key)
      JOIN platform.booking_resources d ON (d.tenant_id, d.environment_id, d.resource_key) = (f.tenant_id, f.environment_id, f.resource_key)
      WHERE (o.tenant_id, o.environment_id, o.entity_id, o.record_id) = (t, e, holder_type, holder) AND d.entity_id = held_type
        AND f.kind = 'unit' AND f.parent_id IS NULL AND (f.state IN ('hold', 'confirmed', 'inUse') OR (f.state = 'returned' AND NOT taking))
        AND (d.record_id = signed OR EXISTS (SELECT FROM platform.booking_history b
          JOIN platform.booking_resources was ON was.resource_key = (b.before_fact->>'resource_key')::uuid
          WHERE (b.tenant_id, b.environment_id, b.booking_id) = (t, e, f.booking_id) AND (was.entity_id, was.record_id) = (held_type, signed)))
      ORDER BY f.state = 'returned', (SELECT max(b.recorded_at) FROM platform.booking_history b
        WHERE (b.tenant_id, b.environment_id, b.booking_id) = (t, e, f.booking_id)) DESC, f.booking_id LIMIT 1; END IF;
  IF unit IS NULL OR unit = signed THEN unit := signed; booking := NULL; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_unit_now(uuid, uuid, uuid, text, uuid, text, text, uuid, boolean) FROM PUBLIC;

-- Whether the step of this action over this link starts where the linked record can be
-- booked: only such a step takes one anew (`stepOf` in record-holds.ts says the same).
CREATE FUNCTION north_star_internal.record_hold_takes(app jsonb, move text, link text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(app->'operations') a, jsonb_array_elements(app->'stateMachines') w,
      jsonb_array_elements(w->'transitions') x, jsonb_array_elements(coalesce(x->'linkedSteps', '[]')) s,
      jsonb_array_elements(app->'operations') o, jsonb_array_elements(app->'stateMachines') m, jsonb_array_elements(m->'transitions') y
    WHERE a->>'operationId' = move AND x->>'transitionId' = a #>> '{effect,transition,targetId}' AND w->>'lifecycle' = 'active'
      AND s->>'relationId' = link AND s->>'operationKind' = 'move' AND o->>'operationId' = s->>'operationId'
      AND m->>'lifecycle' = 'active' AND y->>'transitionId' = o #>> '{effect,transition,targetId}'
      AND y #>> '{fromState,targetId}' <> ALL (north_star_internal.record_hold_stopped(app, m #>> '{entity,targetId}'))) $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_takes(jsonb, text, text) FROM PUBLIC;

-- What a move of the holder itself does to what it has. `ends` (a cancel, an archive):
-- it lets go of all of it, each under the held record's row lock, also when that is
-- archived by now. Any other move: what it has it still has; one that missed an earlier
-- move is not brought back to life by this one. Granted to nobody: the writer below
-- and the customer's door call it.
CREATE FUNCTION north_star_internal.record_hold_own_move(t uuid, e uuid, storage jsonb, holder_type text, holder uuid, move text, ends boolean)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE h platform.record_holds; spec jsonb; BEGIN
  IF NOT ends THEN
    UPDATE platform.record_holds u SET seen_xid = pg_current_xact_id()
      WHERE (u.tenant_id, u.environment_id, u.holder_id) = (t, e, holder) AND u.holder_entity = holder_type AND u.let_go_at IS NULL
        AND NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
          WHERE (o.tenant_id, o.environment_id, o.record_id) = (t, e, holder) AND o.kind = 'transitioned'
            AND o.record_type = holder_type AND o.writer_xid > u.seen_xid AND o.writer_xid <> pg_current_xact_id());
    RETURN; END IF;
  FOR h IN SELECT * FROM platform.record_holds o WHERE (o.tenant_id, o.environment_id, o.holder_id) = (t, e, holder)
    AND o.holder_entity = holder_type AND o.let_go_at IS NULL ORDER BY o.held_id LOOP
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = h.held_entity;
    IF spec IS NOT NULL THEN
      EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR UPDATE',
        spec->>'physicalTableName') USING t, e, h.held_id; END IF;
    UPDATE platform.record_holds u SET let_go_by = move, let_go_at = statement_timestamp()
      WHERE (u.tenant_id, u.environment_id, u.company_id, u.hold_id) = (t, e, h.company_id, h.hold_id); END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_own_move(uuid, uuid, jsonb, text, uuid, text, boolean) FROM PUBLIC;

-- The one writer. `took`: the record `link` names, read here from the holder's own row
-- and locked, is the holder's from this move on; of one it has already, only `taken_by`
-- becomes this move, which says the stage its holder has it at. `letGo`: no longer (`link` null: none
-- of its links; a cancelled or archived record). `moved`: the holder made a move that
-- changes nothing, and what it has it still has. `exchanged`: the holder's
-- booking changed the record it has out for `other_unit` at `at_instant`. The link stays as it
-- was signed, so the caller names them (`at_instant` may be left out: a caller cannot
-- always read it to the microsecond); they are taken only as the booking's own last
-- event says them, and only a holder that has the record that came back has the other,
-- by the same move of its own (`taken_by`): that says the stage the other one takes over.
-- `opened`: the move `opener` makes in this transaction made the holder, about the record
-- both links name: the opener has it no longer, the holder has it, at one instant.
-- Answers whether there was something to write.
CREATE FUNCTION platform.record_hold_write(r uuid, what text, holder_type text, holder uuid, link text, move text,
  by_booking uuid DEFAULT NULL, other_unit uuid DEFAULT NULL, at_instant timestamptz DEFAULT NULL,
  opener uuid DEFAULT NULL, opener_link text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; relation jsonb; spec jsonb; h platform.record_holds; held uuid; company uuid; named uuid; event record; taken text := move; BEGIN
  -- Only inside the governed write of the move: what rolls the move back rolls this back.
  IF nullif(current_setting('north_star.principal_id', true), '') IS NULL
    OR coalesce(current_setting('north_star.creation_action', true), '') IN ('', 'sealed')
    THEN RAISE EXCEPTION 'recordHold.outsideWrite'; END IF;
  IF what NOT IN ('took', 'letGo', 'moved', 'exchanged', 'opened') OR holder IS NULL OR move IS NULL
    OR (what IN ('took', 'exchanged', 'opened') AND link IS NULL)
    OR (what = 'exchanged') IS DISTINCT FROM (num_nonnulls(by_booking, other_unit) = 2)
    OR (what <> 'exchanged' AND num_nonnulls(by_booking, other_unit, at_instant) > 0)
    OR num_nonnulls(opener, opener_link) <> (CASE what WHEN 'opened' THEN 2 ELSE 0 END)
    THEN RAISE EXCEPTION 'recordHold.unavailable'; END IF;
  IF what IN ('letGo', 'exchanged') AND NOT EXISTS (SELECT FROM platform.record_holds o
      WHERE (o.tenant_id, o.environment_id, o.holder_id) = (t, e, holder) AND o.let_go_at IS NULL
        AND (what = 'letGo' OR o.relation_id = link)) THEN RETURN false; END IF;
  IF what <> 'moved' THEN storage := north_star_internal.booking_projection(t, e, r, 'storageTargetPayload'); END IF;
  -- The holder's own move, which names no link: the same rule for every mover.
  IF what = 'moved' OR (what = 'letGo' AND link IS NULL) THEN
    PERFORM north_star_internal.record_hold_own_move(t, e, storage, holder_type, holder, move, what = 'letGo');
    RETURN true; END IF;
  IF what IN ('took', 'exchanged', 'opened') THEN
    SELECT value INTO STRICT relation FROM jsonb_array_elements(storage->'relations')
      WHERE value->>'relationId' = link AND value->>'sourceEntityId' = holder_type;
    SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId' = holder_type AND value->>'lifecycle' = 'active';
    company := north_star_internal.booking_endpoint(t, e, storage, holder_type, holder, false);
    EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
      relation->'relationColumn'->>'physicalName', spec->>'physicalTableName') INTO held USING t, e, holder;
    IF what = 'exchanged' THEN
      held := other_unit;
      SELECT was.record_id AS returned, b.effective_at AS instant, b.revision = f.revision AS last INTO event FROM platform.booking_history b
          JOIN platform.booking_commitments f ON (f.tenant_id, f.environment_id, f.booking_id) = (b.tenant_id, b.environment_id, b.booking_id)
          JOIN platform.booking_owner_cursors o ON (o.tenant_id, o.environment_id, o.owner_key) = (f.tenant_id, f.environment_id, f.owner_key)
          JOIN platform.booking_resources was ON was.resource_key = (b.before_fact->>'resource_key')::uuid
          JOIN platform.booking_resources now ON now.resource_key = (b.after_fact->>'resource_key')::uuid
          WHERE (b.tenant_id, b.environment_id, b.booking_id) = (t, e, by_booking) AND (at_instant IS NULL OR b.effective_at = at_instant)
            AND b.before_fact->>'state' IN ('hold', 'confirmed', 'inUse') AND was.resource_key <> now.resource_key
            AND (o.entity_id, o.record_id) = (holder_type, holder)
            AND (now.entity_id, now.record_id) = (relation->>'targetEntityId', other_unit)
          ORDER BY b.revision DESC LIMIT 1;
      IF event.returned IS NULL OR (at_instant IS NOT NULL AND NOT event.last)
        THEN RAISE EXCEPTION 'recordHold.noExchange'; END IF;
      -- The same press again after the booking went on, or a holder that did not have it.
      IF NOT event.last OR NOT EXISTS (SELECT FROM platform.record_holds u WHERE (u.tenant_id, u.environment_id, u.holder_id, u.relation_id)
          = (t, e, holder, link) AND (u.held_entity, u.held_id) = (relation->>'targetEntityId', event.returned) AND u.let_go_at IS NULL
        AND north_star_internal.record_hold_counts(u, storage, north_star_internal.record_hold_stopped(
          platform.document_app(t, e, r), relation->>'targetEntityId'), by_booking)) THEN RETURN false; END IF;
      at_instant := event.instant; END IF;
    IF what = 'took' THEN
      SELECT u.unit, u.booking INTO held, by_booking FROM north_star_internal.record_unit_now(r, t, e, holder_type, holder, link,
        relation->>'targetEntityId', held, north_star_internal.record_hold_takes(platform.document_app(t, e, r), move, link)) u; END IF;
    IF what = 'opened' THEN
      -- Made, and opened by a move, in this very transaction; both name one record.
      SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'relations')
        WHERE value->>'relationId' = opener_link AND value->>'targetEntityId' = relation->>'targetEntityId';
      EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND legal_entity_id=$4',
        spec->'relationColumn'->>'physicalName', (SELECT value->>'physicalTableName' FROM jsonb_array_elements(storage->'entities')
          WHERE value->>'entityId' = spec->>'sourceEntityId')) INTO named USING t, e, opener, company;
      SELECT o.held_id INTO named FROM platform.record_holds o WHERE (o.tenant_id, o.environment_id, o.holder_id, o.relation_id)
        = (t, e, opener, opener_link) AND o.source = 'exchange' AND o.let_go_at IS NULL
        UNION ALL SELECT named LIMIT 1;
      IF opener = holder OR named IS DISTINCT FROM held
        OR NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
          WHERE (o.tenant_id, o.environment_id, o.record_id, o.writer_xid) = (t, e, holder, pg_current_xact_id())
            AND o.kind = 'created' AND o.record_type = holder_type)
        OR NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
          WHERE (o.tenant_id, o.environment_id, o.record_id, o.writer_xid) = (t, e, opener, pg_current_xact_id())
            AND o.kind = 'transitioned' AND o.record_type = spec->>'sourceEntityId')
        THEN RAISE EXCEPTION 'recordHold.notOpened'; END IF; END IF;
    IF held IS NULL OR company IS NULL
      OR company IS DISTINCT FROM north_star_internal.booking_endpoint(t, e, storage, relation->>'targetEntityId', held, true)
      THEN RAISE EXCEPTION 'recordHold.unavailable'; END IF; END IF;
  IF what = 'took' THEN
    FOR h IN SELECT * FROM platform.record_holds o WHERE (o.tenant_id, o.environment_id, o.holder_id, o.holder_entity, o.relation_id, o.held_id)
        = (t, e, holder, holder_type, link, held) AND o.let_go_at IS NULL LOOP
      IF north_star_internal.record_hold_counts(h, storage, north_star_internal.record_hold_stopped(platform.document_app(t, e, r), h.held_entity)) THEN
        UPDATE platform.record_holds u SET taken_by = move WHERE (u.tenant_id, u.environment_id, u.company_id, u.hold_id) = (t, e, h.company_id, h.hold_id);
        RETURN true; END IF; END LOOP; END IF;
  FOR h IN SELECT * FROM platform.record_holds o
    WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.let_go_at IS NULL
      AND ((o.holder_id = holder AND o.holder_entity = holder_type AND o.relation_id = link)
        OR (what = 'opened' AND (o.holder_id, o.relation_id, o.held_id) = (opener, opener_link, held))) ORDER BY o.held_id
  LOOP
    -- Under the held record's row lock, also when it is archived by now.
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = h.held_entity;
    IF spec IS NOT NULL THEN
      EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR UPDATE',
        spec->>'physicalTableName') USING t, e, h.held_id; END IF;
    IF what = 'exchanged' THEN
      IF h.held_id = event.returned THEN taken := h.taken_by; END IF; END IF;
    UPDATE platform.record_holds u SET let_go_by = move, let_go_at = coalesce(at_instant, statement_timestamp())
      WHERE (u.tenant_id, u.environment_id, u.company_id, u.hold_id) = (t, e, h.company_id, h.hold_id); END LOOP;
  IF what IN ('took', 'exchanged', 'opened') THEN
    INSERT INTO platform.record_holds (tenant_id, environment_id, company_id, holder_entity, holder_id, relation_id,
        held_entity, held_id, source, booking_id, taken_by, taken_at)
      VALUES (t, e, company, holder_type, holder, link, relation->>'targetEntityId', held,
        CASE WHEN by_booking IS NOT NULL THEN 'exchange' WHEN what = 'took' THEN 'step' ELSE 'opened' END, by_booking, taken,
        coalesce(at_instant, statement_timestamp())); END IF;
  RETURN true;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'recordHold.unavailable'; END $$;
REVOKE ALL ON FUNCTION platform.record_hold_write(uuid, text, text, uuid, text, text, uuid, uuid, timestamptz, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_hold_write(uuid, text, text, uuid, text, text, uuid, uuid, timestamptz, uuid, text) TO north_star_runtime;

-- Who has the record now, over the links whose steps this release says matter (one that
-- was opened about it needs no step); and of
-- one record that asks: whether it had one over `asking_link` before, by which move and
-- over which link it has this one (`by`), and which record `asking_link` stands for `now`
-- (`record_unit_now`). The caller has
-- the held record's row locked where the answer decides a write.
CREATE FUNCTION north_star_internal.record_holds_of(
  r uuid, held_type text, held uuid, links text[], stopped text[], asking uuid, asking_link text,
  asking_type text DEFAULT NULL, taking boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; holders jsonb := '[]'; own jsonb; BEGIN
  IF nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN RAISE EXCEPTION 'recordHold.unavailable'; END IF;
  IF EXISTS (SELECT FROM platform.record_holds h
      WHERE (h.tenant_id, h.environment_id, h.held_id) = (t, e, held) AND h.let_go_at IS NULL) THEN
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
REVOKE ALL ON FUNCTION north_star_internal.record_holds_of(uuid, text, uuid, text[], text[], uuid, text, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.record_holds_of(uuid, text, uuid, text[], text[], uuid, text, text, boolean) TO north_star_runtime;

-- Whether a step of this type over this link (any link, where none is named) goes into or
-- out of a stage in which the linked record cannot be booked (`holdLinks`).
CREATE FUNCTION north_star_internal.record_hold_link(app jsonb, holder_type text, link text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(app->'stateMachines') w, jsonb_array_elements(w->'transitions') x,
      jsonb_array_elements(coalesce(x->'linkedSteps', '[]')) s, jsonb_array_elements(app->'operations') o,
      jsonb_array_elements(app->'stateMachines') m, jsonb_array_elements(m->'transitions') y
    WHERE w #>> '{entity,targetId}' = holder_type AND w->>'lifecycle' = 'active' AND (link IS NULL OR s->>'relationId' = link)
      AND s->>'operationKind' = 'move' AND o->>'operationId' = s->>'operationId' AND m->>'lifecycle' = 'active'
      AND y->>'transitionId' = o #>> '{effect,transition,targetId}'
      AND north_star_internal.record_hold_stopped(app, m #>> '{entity,targetId}')
        && ARRAY[y #>> '{fromState,targetId}', y #>> '{toState,targetId}']) $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_link(jsonb, text, text) FROM PUBLIC;

-- Which of these records have another one now, or are had by one: both sides of every
-- hold that counts under the release that is live. Read by the merge's own refusal.
CREATE FUNCTION north_star_internal.record_holds_among(records uuid[]) RETURNS TABLE (entity_id text, record_id uuid)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  r uuid; app jsonb; storage jsonb; h platform.record_holds; BEGIN
  FOR h IN SELECT * FROM platform.record_holds o WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.let_go_at IS NULL
      AND (o.holder_id = ANY (records) OR o.held_id = ANY (records)) LOOP
    IF r IS NULL THEN
      SELECT p.release_id INTO STRICT r FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e);
      app := platform.document_app(t, e, r);
      storage := north_star_internal.booking_projection(t, e, r, 'storageTargetPayload'); END IF;
    IF (h.source = 'opened' OR north_star_internal.record_hold_link(app, h.holder_entity, h.relation_id))
      AND north_star_internal.record_hold_counts(h, storage, north_star_internal.record_hold_stopped(app, h.held_entity)) THEN
      RETURN QUERY VALUES (h.holder_entity, h.holder_id), (h.held_entity, h.held_id); END IF; END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_holds_among(uuid[]) FROM PUBLIC;

-- The customer's answer on a link moves a record that may have another one. Told by the
-- release the answer was given under, as the state writer tells it (`writeOwnMove`): a
-- type no step of which takes anything says nothing. Nothing of it reaches the customer:
-- no row, no name, no right, no other answer.
CREATE FUNCTION north_star_internal.record_hold_answered(t uuid, e uuid, app jsonb, storage jsonb, holder_type text, holder uuid, operation text)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE machine jsonb; ends boolean; BEGIN
  IF NOT EXISTS (SELECT FROM platform.record_holds h
      WHERE (h.tenant_id, h.environment_id, h.holder_id) = (t, e, holder) AND h.let_go_at IS NULL) THEN RETURN; END IF;
  SELECT value INTO machine FROM jsonb_array_elements(app->'stateMachines')
    WHERE value #>> '{entity,targetId}' = holder_type AND value->>'lifecycle' = 'active';
  IF NOT north_star_internal.record_hold_link(app, holder_type, NULL) THEN RETURN; END IF;
  SELECT coalesce(bool_or(x->>'meaning' = 'cancels'), false) INTO ends FROM jsonb_array_elements(machine->'transitions') x,
      jsonb_array_elements(app->'operations') o
    WHERE o->>'operationId' = operation AND x->>'transitionId' = o #>> '{effect,transition,targetId}';
  PERFORM north_star_internal.record_hold_own_move(t, e, storage, holder_type, holder, operation, ends); END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_answered(uuid, uuid, jsonb, jsonb, text, uuid, text) FROM PUBLIC;

-- platform.contact_decide (0127, 0203), replaced whole: the body is 0203's except the one
-- line marked BOOKING-EDGES-1. The signature is unchanged, so its owner, SECURITY DEFINER,
-- grants and revocations stand.
CREATE OR REPLACE FUNCTION platform.contact_decide(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,
  retry_key uuid,choice text,reviewed text,proof bytea)
RETURNS TABLE(decision uuid,outcome text,version uuid,digest text,to_state text,decided_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; d platform.contact_decisions;
  v platform.document_versions; link jsonb; storage jsonb; target jsonb; master jsonb; edge record;
  operation text; request bytea; observed timestamptz; moved record; event uuid; used bytea; state_column text;
  policy text; root text; field text; invocation uuid:=gen_random_uuid(); change uuid:=gen_random_uuid();
  domain_event uuid:=gen_random_uuid(); outbox uuid:=gen_random_uuid(); decided uuid:=gen_random_uuid();
  metadata jsonb; event_name text; BEGIN
  IF choice IS NULL OR choice NOT IN ('approve','decline') OR retry_key IS NULL OR reviewed IS NULL
    OR proof IS NULL OR octet_length(proof)<>32 THEN RETURN; END IF;
  -- The request key comes first, as in the shared idempotent writer.
  PERFORM pg_advisory_xact_lock(hashtextextended('contact-decision:'||t::text||':'||e::text||':'||retry_key::text,0));
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN; END IF;
  request:=sha256(convert_to(jsonb_build_array(s.grant_id,s.authentication_id,choice,reviewed,encode(proof,'hex'))::text,'UTF8'));
  SELECT * INTO d FROM platform.contact_decisions x WHERE (x.tenant_id,x.environment_id,x.request_key)=(t,e,retry_key);
  IF FOUND THEN
    -- A stored receipt is returned only after live contact scope and the release fence.
    g:=platform.contact_live_grant(s.grant_id,epoch);
    observed:=platform.staff_observed_time();
    IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at
      OR d.grant_id<>s.grant_id OR d.request_digest<>request THEN RETURN; END IF;
    RETURN QUERY SELECT d.decision_id,d.outcome,d.version_id,d.digest,d.to_state,d.decided_at; RETURN; END IF;
  -- 0116 lock order: issuer, contact account, grant; then pointer, policy and
  -- the record. The lines and company master precede the header, which is
  -- held FOR UPDATE before contact_live_grant re-reads every term.
  SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=s.grant_id;
  PERFORM FROM platform.staff_accounts x WHERE (x.tenant_id,x.environment_id,x.principal_id)=(g.tenant_id,g.environment_id,g.issuer_id) FOR SHARE;
  PERFORM FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=
    (g.tenant_id,g.environment_id,g.company_id,g.account_id) FOR UPDATE;
  PERFORM FROM platform.contact_grants x WHERE x.grant_id=g.grant_id FOR NO KEY UPDATE;
  PERFORM FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  SELECT x.policy_version::text INTO policy FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  SELECT * INTO v FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.owner_scope,x.entity_id,x.record_id,x.version_id,x.digest)=
    (t,e,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest);
  storage:=platform.document_storage(t,e);
  SELECT value INTO target FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=g.entity_id
    AND value->>'lifecycle'='active' AND value ? 'legalEntity' AND value->>'storageClass'='dedicatedTable';
  SELECT value INTO master FROM jsonb_array_elements(storage->'entities') WHERE value ? 'legalEntityMaster';
  IF v.version_id IS NULL OR v.generated_source IS NULL OR target IS NULL OR master IS NULL THEN RETURN; END IF;
  PERFORM platform.contact_lock_source_lines(t,e,storage,v.generated_source,g.company_id,g.record_id);
  EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 FOR SHARE',
    master->>'physicalTableName',master #>> '{recordIdentity,column}') USING t,e,g.company_id;
  EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I=$4 FOR UPDATE',
    target->>'physicalTableName',target #>> '{legalEntity,column}',target #>> '{recordIdentity,column}') USING t,e,g.company_id,g.record_id;
  g:=platform.contact_live_grant(s.grant_id,epoch); -- every term again, under the held locks
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN
    SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=s.grant_id;
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(t,e,g.release_id)->'customerLinks')
    WHERE value->>'definitionId'=g.definition_id AND value #>> '{purpose,kind}'='decide';
  operation:=CASE choice WHEN 'approve' THEN link #>> '{purpose,approveOperationId}'
    WHEN 'decline' THEN link #>> '{purpose,declineOperationId}' END;
  SELECT * INTO edge FROM platform.contact_decision_edge(platform.document_app(t,e,g.release_id),g.entity_id,operation);
  state_column:=(SELECT c->>'physicalName' FROM jsonb_array_elements(target->'columns') c WHERE c->>'canonicalFieldId'=edge.state_field);
  -- A6: the issued currency, exact amounts and complete source row set, under
  -- the header lock, with revision verification on.
  IF link IS NULL OR reviewed IS DISTINCT FROM g.digest OR edge.to_state IS NULL OR state_column IS NULL
    OR platform.document_generated_allowed(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,true) IS DISTINCT FROM true
    OR EXISTS(SELECT FROM platform.contact_decisions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.definition_id,x.entity_id,x.record_id,x.version_id)=
      (t,e,g.company_id,g.definition_id,g.entity_id,g.record_id,g.version_id))
    -- HOLD-WRITERS-1 fix (review B1): a slip waiting on this record holds a move out of the take steps, as a staff press is held.
    OR platform.contact_decision_slip_waits(t,e,platform.document_app(t,e,g.release_id),storage,g.entity_id,operation,g.company_id,g.record_id) THEN
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  -- The proof: this session's unused, unexpired challenge for this grant,
  -- version, digest and answer, consumed here and only here.
  UPDATE platform.contact_decision_challenges c SET consumed_at=observed
    WHERE c.proof_digest=proof AND c.consumed_at IS NULL AND observed>=c.issued_at AND observed<c.expires_at
      AND (c.tenant_id,c.environment_id,c.company_id,c.handle_digest,c.grant_id,c.version_id,c.digest)=(t,e,g.company_id,handle,g.grant_id,g.version_id,g.digest)
      AND c.answer=choice
    RETURNING c.proof_digest INTO used;
  IF used IS NULL THEN
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  -- The generic transition writer's statement: prior state and live row pinned in the WHERE.
  EXECUTE format('UPDATE north_star_module.%I SET %I=$5,%I=%I+1 WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I=$4
    AND %I=$6 AND %I IS NULL RETURNING %I AS record,%I AS revision',target->>'physicalTableName',state_column,
    target #>> '{optimisticRevision,column}',target #>> '{optimisticRevision,column}',target #>> '{legalEntity,column}',
    target #>> '{recordIdentity,column}',state_column,target #>> '{archive,archivedAtColumn}',
    target #>> '{recordIdentity,column}',target #>> '{optimisticRevision,column}')
    INTO moved USING t,e,g.company_id,g.record_id,edge.to_state,edge.from_state;
  IF moved.record IS NULL THEN
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  -- What the shared move writer records: the transition occurrence under the
  -- governed-write marker, then one trust receipt (invocation, change
  -- document, domain event, outbox) for this move, by the named contact.
  PERFORM set_config('north_star.creation_action',operation,true),set_config('north_star.request_id',retry_key::text,true);
  PERFORM north_star_internal.record_transitions(target->>'physicalTableName',target #>> '{recordIdentity,column}',state_column,g.entity_id,g.company_id,g.record_id,edge.from_state,edge.to_state);
  -- BOOKING-EDGES-1: what the record has it still has, unless this answer cancels it.
  PERFORM north_star_internal.record_hold_answered(t,e,platform.document_app(t,e,g.release_id),storage,g.entity_id,g.record_id,operation);
  SELECT r.content_hash INTO STRICT root FROM platform.tenant_releases r WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,g.release_id);
  field:=regexp_replace(edge.state_field,'[^A-Za-z0-9_.-]','.','g');
  IF length(field)>120 THEN field:='field.'||encode(sha256(convert_to(edge.state_field,'UTF8')),'hex'); END IF;
  metadata:=jsonb_build_object('operationId',jsonb_build_object('classification','INTERNAL','representation','VALUE','value',operation),
    'requestKind',jsonb_build_object('classification','INTERNAL','representation','VALUE','value','contact-decide'));
  event_name:=CASE WHEN operation LIKE '%:operation.%' THEN replace(operation,':operation.',':event.') ELSE operation||'.event' END;
  INSERT INTO platform.trust_action_invocations(tenant_id,environment_id,invocation_id,invocation_version,request_id,action_id,channel,outcome,
    correlation_id,release_id,release_content_hash,execution_principal_kind,execution_principal_id,
    policy_evidence_version,policy_decision,policy_version,policy_evaluator_version,policy_inputs,metadata,change_document_id,domain_event_id,outbox_id,recorded_at)
    VALUES(t,e,invocation,'northstar.action-invocation/v1',retry_key,operation,'UI','SUCCEEDED',decided,g.release_id,root,
      'HUMAN',g.account_id,'northstar.policy-decision-evidence/v1','ALLOW',coalesce(policy,'0'),'northstar.contact-decision/v1',
      metadata,metadata,change,domain_event,outbox,observed);
  INSERT INTO platform.trust_business_change_documents(tenant_id,environment_id,change_document_id,document_version,invocation_id,request_id,action_id,
    correlation_id,release_id,release_content_hash,record_type,record_id,revision,changes,execution_principal_kind,execution_principal_id,
    domain_event_id,outbox_id,recorded_at)
    VALUES(t,e,change,'northstar.business-change-document/v1',invocation,retry_key,operation,decided,g.release_id,root,
      g.entity_id,g.record_id::text,moved.revision,jsonb_build_array(jsonb_build_object('fieldId',field,'classification','INTERNAL',
        'oldState',jsonb_build_object('state','VALUE','representation','VALUE','value',edge.from_state),
        'newState',jsonb_build_object('state','VALUE','representation','VALUE','value',edge.to_state))),
      'HUMAN',g.account_id,domain_event,outbox,observed);
  INSERT INTO platform.trust_domain_events(tenant_id,environment_id,domain_event_id,domain_event_version,invocation_id,change_document_id,request_id,
    action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,payload,outbox_id,occurred_at)
    VALUES(t,e,domain_event,'northstar.trust-domain-event/v1',invocation,change,retry_key,operation,decided,g.release_id,root,
      event_name,'northstar.generic-module-event/v1',metadata,outbox,observed);
  INSERT INTO platform.trust_outbox(tenant_id,environment_id,outbox_id,outbox_version,invocation_id,change_document_id,domain_event_id,request_id,
    action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,deduplication_key,recorded_at)
    VALUES(t,e,outbox,'northstar.trust-outbox/v1',invocation,change,domain_event,retry_key,operation,decided,g.release_id,root,
      event_name,'northstar.generic-module-event/v1',concat_ws(':',g.account_id,root,g.release_id,operation,retry_key),observed);
  event:=platform.contact_grant_event(g,'decide',g.account_id,s.authentication_id);
  INSERT INTO platform.contact_decisions(tenant_id,environment_id,company_id,decision_id,grant_id,account_id,definition_id,entity_id,record_id,
    version_id,digest,input_digest,outcome,operation_id,from_state,to_state,request_key,request_digest,release_id,fence,
    authentication_id,event_id,decided_at,invocation_id)
    VALUES(t,e,g.company_id,decided,g.grant_id,g.account_id,g.definition_id,g.entity_id,g.record_id,g.version_id,g.digest,
      v.generated_source->>'inputDigest',choice,operation,edge.from_state,edge.to_state,retry_key,request,g.release_id,g.fence,
      s.authentication_id,event,observed,invocation) RETURNING * INTO d;
  RETURN QUERY SELECT d.decision_id,d.outcome,d.version_id,d.digest,d.to_state,d.decided_at; END $$;

-- north_star_internal.require_record_archivable (0088, 0257), replaced whole: the body is
-- 0257's, and for a merge only, a record that has another one or is had by one is refused.
-- An ordinary archive is judged as before.
CREATE OR REPLACE FUNCTION north_star_internal.require_record_archivable(entity text,record uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE names jsonb:=nullif(current_setting('north_star.merging_names',true),'')::jsonb; busy jsonb; BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  -- Which of the finished records that name the duplicate, or of their lines, still has a unit out,
  -- a booking, a running clock, a live customer link, clocked time not billed yet or goods the
  -- supplier still has to credit: a stage never says that. All in one answer.
  IF names IS NOT NULL THEN
    WITH n AS MATERIALIZED (SELECT DISTINCT x.e,x.r,x.t FROM jsonb_to_recordset(names) x(e text,r uuid,t jsonb)), live AS (
      SELECT f.state,o.entity_id AS e,o.record_id AS r FROM platform.booking_commitments f
        JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
          AND f.state IN ('hold','confirmed','inUse')
      UNION ALL SELECT f.state,d.entity_id,d.record_id FROM platform.booking_commitments f
        JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id)=(f.tenant_id,f.environment_id)
          AND d.resource_key IN (f.resource_key,f.assigned_unit_key)
        WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
          AND f.state IN ('hold','confirmed','inUse')
    ), hits AS (
      SELECT n.e,n.r,CASE WHEN live.state='inUse' THEN 1 ELSE 2 END AS rank FROM n JOIN live USING (e,r)
      UNION ALL SELECT n.e,n.r,3 FROM n JOIN platform.time_entry_heads h ON (h.entity_id,h.record_id)=(n.e,n.r)
        WHERE (h.tenant_id,h.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND h.ended_at IS NULL
      -- As contact_open_link_count (0140): a link of an older release no longer opens.
      UNION ALL SELECT n.e,n.r,4 FROM n JOIN platform.contact_grants g ON (g.entity_id,g.record_id)=(n.e,n.r)
        JOIN platform.active_release_pointers p USING (tenant_id,environment_id,release_id,fence)
        JOIN platform.contact_realms m USING (tenant_id,environment_id,restore_generation)
        JOIN platform.contact_accounts a USING (tenant_id,environment_id,company_id,account_id,generation)
        WHERE (g.tenant_id,g.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND g.revoked_at IS NULL AND g.expires_at>clock_timestamp()
      -- `t`: a button of this release bills the time of the record at its present stage. An ended entry
      -- stays open until an issued line holds it. Where only approved time is billed, one that ended
      -- after the record's present approval never is; an approval its history does not show is unknown.
      UNION ALL SELECT n.e,n.r,5 FROM n
        LEFT JOIN LATERAL (SELECT min(a.at) FILTER (WHERE a.rev>coalesce(a.before,0)) AS since
          FROM (SELECT d.recorded_at AS at,d.revision AS rev,
              max(d.revision) FILTER (WHERE NOT n.t->'approved' ? (c#>>'{newState,value}')) OVER () AS before
            FROM platform.trust_business_change_documents d CROSS JOIN LATERAL jsonb_array_elements(d.changes) c
            WHERE (d.tenant_id,d.environment_id,d.record_type,d.record_id)=
                (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),n.e,n.r::text)
              AND d.invocation_outcome='SUCCEEDED' AND c->>'fieldId'=n.t->>'field' AND c#>>'{newState,value}' IS NOT NULL) a) entered ON true
        WHERE n.t IS NOT NULL AND EXISTS (SELECT FROM platform.time_entry_heads h
          WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
              (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),n.e,n.r)
            AND extract(epoch FROM h.ended_at-h.started_at)::bigint>0
            AND (NOT n.t ? 'approved' OR entered.since IS NULL
              OR floor(extract(epoch FROM h.ended_at))<floor(extract(epoch FROM entered.since)))
            AND NOT EXISTS (SELECT FROM platform.open_item_supplied_lines s
              WHERE (s.tenant_id,s.environment_id)=(h.tenant_id,h.environment_id) AND s.issued_at IS NOT NULL AND s.released_at IS NULL
                AND s.sources @> jsonb_build_array(jsonb_build_object('entityId',n.e,'recordId',n.r::text))
                AND s.sources#>'{0,entries}' ? h.entry_id::text))
      -- Billed goods that went back: on the return, on the bill, on the arrival, on the part itself.
      UNION ALL SELECT n.e,n.r,6 FROM platform.stock_return_credits_due d
        JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id)
        JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=
          (d.tenant_id,d.environment_id,d.company_id,d.receipt_movement_id)
        JOIN platform.bill_clearing_claims b ON (b.tenant_id,b.environment_id,b.company_id,b.claim_id)=
          (d.tenant_id,d.environment_id,d.company_id,d.bill_claim_id)
        JOIN n ON n.r=m.item_id OR (n.e,n.r) IN ((m.source_entity_id,m.source_record_id),(o.source_entity_id,o.source_record_id),(b.entity_id,b.record_id))
        WHERE (d.tenant_id,d.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
          AND d.quantity>coalesce((SELECT sum(u.quantity) FROM platform.stock_return_credit_uses u
            WHERE (u.tenant_id,u.environment_id,u.company_id,u.movement_id)=(d.tenant_id,d.environment_id,d.company_id,d.movement_id)),0)
      -- BOOKING-EDGES-1: a record that has another one, or that another one has.
      UNION ALL SELECT n.e,n.r,7 FROM n JOIN north_star_internal.record_holds_among((SELECT array_agg(n.r) FROM n)) h ON (h.entity_id,h.record_id)=(n.e,n.r)
    ) SELECT jsonb_agg(jsonb_build_object('r',h.r,'why',(ARRAY['out','booked','clock','link','time','credit','held'])[h.rank]))
      INTO busy FROM (SELECT DISTINCT hits.r,hits.rank FROM hits) h;
    IF busy IS NOT NULL THEN RAISE EXCEPTION 'merge.namedLive' USING DETAIL=busy::text; END IF; END IF;
  IF EXISTS (SELECT FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
      AND ((d.entity_id,d.record_id)=(entity,record) OR (o.entity_id,o.record_id)=(entity,record))
      AND f.state IN ('hold','confirmed','inUse')) THEN RAISE EXCEPTION 'booking.activeAllocation'; END IF;
  IF EXISTS (SELECT FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
    WHERE (u.tenant_id,u.environment_id,u.entity_id,u.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'booking.classMemberActive'; END IF;
  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;
  IF EXISTS (SELECT FROM platform.staff_record_links l WHERE (l.tenant_id,l.environment_id,l.entity_id,l.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND l.unlinked_at IS NULL)
    THEN RAISE EXCEPTION 'merge.staffLink'; END IF;
  IF EXISTS (SELECT FROM platform.time_entry_heads h WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND h.ended_at IS NULL)
    THEN RAISE EXCEPTION 'merge.runningClock'; END IF;
  IF EXISTS (SELECT FROM platform.contact_accounts a WHERE (a.tenant_id,a.environment_id,a.contact_type,a.contact_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'merge.contactAccount'; END IF;
  IF EXISTS (SELECT FROM platform.connection_links c WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'merge.connection'; END IF;
  IF EXISTS (SELECT FROM platform.billing_list_assignments b WHERE (b.tenant_id,b.environment_id,b.customer_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),record::text))
    THEN RAISE EXCEPTION 'merge.agreedPrices'; END IF;
  IF EXISTS (SELECT FROM platform.fixed_assets f WHERE (f.tenant_id,f.environment_id,f.entity_id,f.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND f.disposed_on IS NULL)
    THEN RAISE EXCEPTION 'merge.fixedAsset'; END IF;
  IF EXISTS (SELECT FROM north_star_internal.record_holds_among(ARRAY[record]) h WHERE (h.entity_id,h.record_id)=(entity,record))
    THEN RAISE EXCEPTION 'merge.held'; END IF; END $$;
