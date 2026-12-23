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
  taken_by text NOT NULL,
  taken_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  -- The transaction that took it, and the holder's last move this row was told of.
  taken_xid xid8 NOT NULL DEFAULT pg_current_xact_id(),
  seen_xid xid8 NOT NULL DEFAULT pg_current_xact_id(),
  let_go_by text,
  let_go_at timestamptz,
  PRIMARY KEY (tenant_id, environment_id, company_id, hold_id),
  CHECK ((let_go_by IS NULL) = (let_go_at IS NULL))
);
CREATE UNIQUE INDEX record_holds_open_idx ON platform.record_holds
  (tenant_id, environment_id, holder_id, relation_id) WHERE let_go_at IS NULL;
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
      AND legal_entity_id=$4 AND %I=$5 AND archived_at IS NULL',
    holder->>'physicalTableName', link->'relationColumn'->>'physicalName')
    INTO named USING h.tenant_id, h.environment_id, h.holder_id, h.company_id, h.held_id;
  RETURN named IS TRUE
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
-- changes nothing, and what it has it still has.
CREATE FUNCTION platform.record_hold_write(r uuid, what text, holder_type text, holder uuid, link text, move text)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; relation jsonb; spec jsonb; h platform.record_holds; held uuid; company uuid; BEGIN
  -- Only inside the governed write of the move: what rolls the move back rolls this back.
  IF nullif(current_setting('north_star.principal_id', true), '') IS NULL
    OR coalesce(current_setting('north_star.creation_action', true), '') IN ('', 'sealed')
    THEN RAISE EXCEPTION 'recordHold.outsideWrite'; END IF;
  IF what NOT IN ('took', 'letGo', 'moved') OR holder IS NULL OR move IS NULL OR (what = 'took' AND link IS NULL)
    THEN RAISE EXCEPTION 'recordHold.unavailable'; END IF;
  IF what = 'moved' THEN
    -- One that missed an earlier move is not brought back to life by this one.
    UPDATE platform.record_holds u SET seen_xid = pg_current_xact_id()
      WHERE (u.tenant_id, u.environment_id, u.holder_id) = (t, e, holder) AND u.holder_entity = holder_type AND u.let_go_at IS NULL
        AND NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
          WHERE (o.tenant_id, o.environment_id, o.record_id) = (t, e, holder) AND o.kind = 'transitioned'
            AND o.record_type = holder_type AND o.writer_xid > u.seen_xid AND o.writer_xid <> pg_current_xact_id());
    RETURN; END IF;
  IF what = 'letGo' AND NOT EXISTS (SELECT FROM platform.record_holds o
      WHERE (o.tenant_id, o.environment_id, o.holder_id) = (t, e, holder) AND o.let_go_at IS NULL) THEN RETURN; END IF;
  storage := north_star_internal.booking_projection(t, e, r, 'storageTargetPayload');
  IF what = 'took' THEN
    SELECT value INTO STRICT relation FROM jsonb_array_elements(storage->'relations')
      WHERE value->>'relationId' = link AND value->>'sourceEntityId' = holder_type;
    SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId' = holder_type AND value->>'lifecycle' = 'active';
    company := north_star_internal.booking_endpoint(t, e, storage, holder_type, holder, false);
    EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
      relation->'relationColumn'->>'physicalName', spec->>'physicalTableName') INTO held USING t, e, holder;
    IF held IS NULL OR company IS NULL
      OR company IS DISTINCT FROM north_star_internal.booking_endpoint(t, e, storage, relation->>'targetEntityId', held, true)
      THEN RAISE EXCEPTION 'recordHold.unavailable'; END IF; END IF;
  FOR h IN SELECT * FROM platform.record_holds o
    WHERE (o.tenant_id, o.environment_id, o.holder_id) = (t, e, holder) AND o.holder_entity = holder_type
      AND (link IS NULL OR o.relation_id = link) AND o.let_go_at IS NULL ORDER BY o.held_id
  LOOP
    -- Under the held record's row lock, also when it is archived by now.
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = h.held_entity;
    IF spec IS NOT NULL THEN
      EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR UPDATE',
        spec->>'physicalTableName') USING t, e, h.held_id; END IF;
    UPDATE platform.record_holds u SET let_go_by = move, let_go_at = statement_timestamp()
      WHERE (u.tenant_id, u.environment_id, u.company_id, u.hold_id) = (t, e, h.company_id, h.hold_id); END LOOP;
  IF what = 'took' THEN
    INSERT INTO platform.record_holds (tenant_id, environment_id, company_id, holder_entity, holder_id, relation_id,
        held_entity, held_id, taken_by)
      VALUES (t, e, company, holder_type, holder, link, relation->>'targetEntityId', held, move); END IF;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'recordHold.unavailable'; END $$;
REVOKE ALL ON FUNCTION platform.record_hold_write(uuid, text, text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_hold_write(uuid, text, text, uuid, text, text) TO north_star_runtime;

-- Who has the record now, over the links whose steps this release says matter; and of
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
        AND h.held_entity = held_type AND h.relation_id = ANY (links)
        AND north_star_internal.record_hold_counts(h, storage, stopped); END IF;
  RETURN jsonb_build_object('holders', holders, 'had', asking IS NOT NULL AND EXISTS (SELECT FROM platform.record_holds h
    WHERE (h.tenant_id, h.environment_id, h.holder_id) = (t, e, asking) AND h.relation_id = asking_link)); END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_holds_of(uuid, text, uuid, text[], text[], uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.record_holds_of(uuid, text, uuid, text[], text[], uuid, text) TO north_star_runtime;
