-- BOOKING-EDGES-1, round 5: that a record HAS a bookable record is a stored fact.
--
-- 1. platform.record_holds: one row for each time a record took hold of the record
--    one of its links names; appended or closed, never changed otherwise and never
--    deleted. Tenant, environment and company are in the key. Written only by
--    platform.record_hold_write, inside the governed write of the move it is about.
-- 2. north_star_internal.record_holds_of: who has a record now, read the same way.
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
-- still names the held record (or, after an exchange, its booking has it out); the holder made no move this row was not told of (a
-- release without the step, or an older program, moved it on); and the held record has
-- not stood in a stage where it can be booked since. `stopped` are the stages the
-- release says stop bookings. So nothing stale counts after a rollback and back.
CREATE FUNCTION north_star_internal.record_hold_counts(h platform.record_holds, storage jsonb, stopped text[])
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
    AND (h.source <> 'exchange' OR EXISTS (SELECT FROM platform.booking_commitments f
      JOIN platform.booking_resources d USING (tenant_id, environment_id, resource_key)
      WHERE (f.tenant_id, f.environment_id, f.booking_id) = (h.tenant_id, h.environment_id, h.booking_id)
        AND f.state = 'inUse' AND (d.entity_id, d.record_id) = (h.held_entity, h.held_id)))
    AND NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
      WHERE (o.tenant_id, o.environment_id, o.record_id) = (h.tenant_id, h.environment_id, h.holder_id)
        AND o.kind = 'transitioned' AND o.record_type = h.holder_entity AND o.writer_xid > h.seen_xid)
    AND NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
      WHERE (o.tenant_id, o.environment_id, o.record_id) = (h.tenant_id, h.environment_id, h.held_id)
        AND o.kind = 'transitioned' AND o.record_type = h.held_entity AND o.writer_xid > h.taken_xid
        AND o.to_state <> ALL (stopped)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_counts(platform.record_holds, jsonb, text[]) FROM PUBLIC;

-- The one writer. `took`: the record `link` names, read here from the holder's own row
-- and locked, is the holder's from this move on. `letGo`: no longer (`link` null: none
-- of its links; a cancelled or archived record). `moved`: the holder made a move that
-- changes nothing, and what it has it still has. `exchanged`: the holder's
-- booking changed the record it has out for `other_unit` at `at_instant`. The link stays as it
-- was signed, so the caller names them; they are taken only as the booking's own last
-- event says them, and from nobody but a holder that has the record that came back.
-- `opened`: the move `opener` makes in this transaction made the holder, about the record
-- both links name: the opener has it no longer, the holder has it, at one instant.
CREATE FUNCTION platform.record_hold_write(r uuid, what text, holder_type text, holder uuid, link text, move text,
  by_booking uuid DEFAULT NULL, other_unit uuid DEFAULT NULL, at_instant timestamptz DEFAULT NULL,
  opener uuid DEFAULT NULL, opener_link text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; relation jsonb; spec jsonb; h platform.record_holds; held uuid; company uuid; named uuid; BEGIN
  -- Only inside the governed write of the move: what rolls the move back rolls this back.
  IF nullif(current_setting('north_star.principal_id', true), '') IS NULL
    OR coalesce(current_setting('north_star.creation_action', true), '') IN ('', 'sealed')
    THEN RAISE EXCEPTION 'recordHold.outsideWrite'; END IF;
  IF what NOT IN ('took', 'letGo', 'moved', 'exchanged', 'opened') OR holder IS NULL OR move IS NULL
    OR (what IN ('took', 'exchanged', 'opened') AND link IS NULL)
    OR (what = 'exchanged') IS DISTINCT FROM (num_nonnulls(by_booking, other_unit, at_instant) = 3)
    OR (what <> 'exchanged' AND num_nonnulls(by_booking, other_unit, at_instant) > 0)
    OR num_nonnulls(opener, opener_link) <> (CASE what WHEN 'opened' THEN 2 ELSE 0 END)
    THEN RAISE EXCEPTION 'recordHold.unavailable'; END IF;
  IF what = 'moved' THEN
    -- One that missed an earlier move is not brought back to life by this one.
    UPDATE platform.record_holds u SET seen_xid = pg_current_xact_id()
      WHERE (u.tenant_id, u.environment_id, u.holder_id) = (t, e, holder) AND u.holder_entity = holder_type AND u.let_go_at IS NULL
        AND NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
          WHERE (o.tenant_id, o.environment_id, o.record_id) = (t, e, holder) AND o.kind = 'transitioned'
            AND o.record_type = holder_type AND o.writer_xid > u.seen_xid AND o.writer_xid <> pg_current_xact_id());
    RETURN; END IF;
  IF what IN ('letGo', 'exchanged') AND NOT EXISTS (SELECT FROM platform.record_holds o
      WHERE (o.tenant_id, o.environment_id, o.holder_id) = (t, e, holder) AND o.let_go_at IS NULL
        AND (what = 'letGo' OR o.relation_id = link)) THEN RETURN; END IF;
  storage := north_star_internal.booking_projection(t, e, r, 'storageTargetPayload');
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
      IF NOT EXISTS (SELECT FROM platform.booking_history b
          JOIN platform.booking_commitments f ON (f.tenant_id, f.environment_id, f.booking_id, f.revision) = (b.tenant_id, b.environment_id, b.booking_id, b.revision)
          JOIN platform.booking_owner_cursors o ON (o.tenant_id, o.environment_id, o.owner_key) = (f.tenant_id, f.environment_id, f.owner_key)
          JOIN platform.booking_resources was ON was.resource_key = (b.before_fact->>'resource_key')::uuid
          JOIN platform.booking_resources now ON now.resource_key = f.resource_key
          JOIN platform.record_holds u ON (u.tenant_id, u.environment_id, u.holder_id, u.held_entity, u.held_id) = (t, e, holder, was.entity_id, was.record_id)
          WHERE (b.tenant_id, b.environment_id, b.booking_id, b.effective_at) = (t, e, by_booking, at_instant)
            AND b.before_fact->>'state' = 'inUse' AND f.state = 'inUse' AND was.resource_key <> now.resource_key
            AND (o.entity_id, o.record_id) = (holder_type, holder)
            AND (now.entity_id, now.record_id) = (relation->>'targetEntityId', other_unit)
            AND u.relation_id = link AND u.let_go_at IS NULL)
        THEN RAISE EXCEPTION 'recordHold.noExchange'; END IF; END IF;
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
  FOR h IN SELECT * FROM platform.record_holds o
    WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.let_go_at IS NULL
      AND ((o.holder_id = holder AND o.holder_entity = holder_type AND (link IS NULL OR o.relation_id = link))
        OR (what = 'opened' AND (o.holder_id, o.relation_id, o.held_id) = (opener, opener_link, held))) ORDER BY o.held_id
  LOOP
    -- Under the held record's row lock, also when it is archived by now.
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = h.held_entity;
    IF spec IS NOT NULL THEN
      EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR UPDATE',
        spec->>'physicalTableName') USING t, e, h.held_id; END IF;
    UPDATE platform.record_holds u SET let_go_by = move, let_go_at = coalesce(at_instant, statement_timestamp())
      WHERE (u.tenant_id, u.environment_id, u.company_id, u.hold_id) = (t, e, h.company_id, h.hold_id); END LOOP;
  IF what IN ('took', 'exchanged', 'opened') THEN
    INSERT INTO platform.record_holds (tenant_id, environment_id, company_id, holder_entity, holder_id, relation_id,
        held_entity, held_id, source, booking_id, taken_by, taken_at)
      VALUES (t, e, company, holder_type, holder, link, relation->>'targetEntityId', held,
        CASE what WHEN 'took' THEN 'step' WHEN 'exchanged' THEN 'exchange' ELSE 'opened' END, by_booking, move,
        coalesce(at_instant, statement_timestamp())); END IF;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'recordHold.unavailable'; END $$;
REVOKE ALL ON FUNCTION platform.record_hold_write(uuid, text, text, uuid, text, text, uuid, uuid, timestamptz, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_hold_write(uuid, text, text, uuid, text, text, uuid, uuid, timestamptz, uuid, text) TO north_star_runtime;

-- Who has the record now, over the links whose steps this release says matter (one that
-- was opened about it needs no step); and of
-- one record that asks: whether it had one over `asking_link` before. The caller has
-- the held record's row locked where the answer decides a write.
CREATE FUNCTION north_star_internal.record_holds_of(
  r uuid, held_type text, held uuid, links text[], stopped text[], asking uuid, asking_link text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; holders jsonb := '[]'; BEGIN
  IF nullif(current_setting('north_star.principal_id', true), '') IS NULL THEN RAISE EXCEPTION 'recordHold.unavailable'; END IF;
  IF EXISTS (SELECT FROM platform.record_holds h
      WHERE (h.tenant_id, h.environment_id, h.held_id) = (t, e, held) AND h.let_go_at IS NULL) THEN
    storage := north_star_internal.booking_projection(t, e, r, 'storageTargetPayload');
    SELECT coalesce(jsonb_agg(jsonb_build_object('entityId', h.holder_entity, 'recordId', h.holder_id) ORDER BY h.taken_at, h.hold_id), '[]')
      INTO holders FROM platform.record_holds h
      WHERE (h.tenant_id, h.environment_id, h.held_id) = (t, e, held) AND h.let_go_at IS NULL
        AND h.held_entity = held_type AND (h.source = 'opened' OR h.relation_id = ANY (links))
        AND north_star_internal.record_hold_counts(h, storage, stopped); END IF;
  RETURN jsonb_build_object('holders', holders, 'had', asking IS NOT NULL AND EXISTS (SELECT FROM platform.record_holds h
    WHERE (h.tenant_id, h.environment_id, h.holder_id) = (t, e, asking) AND h.relation_id = asking_link)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_holds_of(uuid, text, uuid, text[], text[], uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.record_holds_of(uuid, text, uuid, text[], text[], uuid, text) TO north_star_runtime;
