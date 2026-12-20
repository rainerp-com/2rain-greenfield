-- CANCEL-EFFECTS-1 (docs/execution/packets/CANCEL-EFFECTS-1.md), joined with
-- RESOURCE-ALLOCATION-1 (0196) into one rule: a record does not move while a
-- booking it must give back is open. Two triggers, one read, one refusal:
--   1. a move the owner marked as cancelling the record (MOVE-KIND-1's stored
--      `meaning: 'cancels'`, compiled as `cancels: true` on the move's effect):
--      every open booking of the record AND of its lines (a line table can own a
--      booking role) blocks it;
--   2. a move out of the states a released role may be held in (0196,
--      booking.releaseOutsideStates): that role's live booking blocks it. The
--      roles due are 0196's own answer (booking_release_due, called unchanged).
--
-- north_star_internal.booking_move_open is the single state writer's read
-- (record-state-move.ts, assertRecordStateMove; the census in
-- test/architecture/record-state-writers.test.ts requires every writer of a
-- lifecycle state to call it). Read only, scoped to one record of one record type
-- in the trusted tenant and environment. It returns, for each open top-level
-- booking that blocks the move, its role's slot id, its owner record type and its
-- state ('hold' not lapsed, 'confirmed', 'inUse'), and nothing else (no resource,
-- interval, party or person); and `named`: whether the acting person holds a
-- "See <record type> bookings" permission (the caller names them per record type,
-- read from the pinned query catalog) for every record type listed, in the record's
-- company. Without it the refusal says only that an open booking blocks the move.
-- A class's outage rows are not bookings and are left out, as booking_owner_live does.
--
-- Race (READ COMMITTED only, as 0196): the caller holds the record's row lock (the
-- writer's UPDATE, or the capability's lock before its UPDATE); booking_apply locks
-- the owner and every owning ancestor (a line's header too, booking_endpoint_tree)
-- before it writes. A booking racing the move either committed before this
-- statement (and is seen) or waits and then meets the moved record. Under REPEATABLE
-- READ the snapshot could predate it, so the read refuses there (0196's guard,
-- booking.releaseNeedsReadCommitted, run first on every read). A missing tenant,
-- environment or argument
-- refuses (booking.endpointUnavailable) instead of answering "nothing open".
--
-- No table, grant on a table or existing function changes (0196 is unchanged; its
-- function is called from here). EXECUTE goes to the two writer logins, as 0119 and
-- 0196 give the same writer check.

CREATE FUNCTION north_star_internal.booking_move_open(r uuid, owner_entity text, owner_id uuid,
  state_field text, to_state text, cancelling boolean, actor uuid, company uuid, see jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; spec jsonb; relation jsonb; due jsonb := '[]'::jsonb;
  owners jsonb := '[]'::jsonb; open jsonb; named boolean; BEGIN
  IF t IS NULL OR e IS NULL OR r IS NULL OR owner_id IS NULL OR owner_entity IS NULL OR state_field IS NULL
    OR to_state IS NULL OR cancelling IS NULL OR actor IS NULL OR jsonb_typeof(see) IS DISTINCT FROM 'object'
    THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  -- Trigger 2: the released roles 0196 says are due on this move. Called first
  -- on every read, so 0196's own READ COMMITTED guard (booking.releaseNeedsReadCommitted)
  -- is this read's guard too, for both triggers: one guard, not two.
  due := north_star_internal.booking_release_due(r, owner_entity, owner_id, state_field, to_state);
  -- Trigger 1: the record itself and each of its lines (one level of parentScopedChild).
  IF cancelling THEN
    owners := jsonb_build_array(jsonb_build_object('entityId', owner_entity, 'recordId', owner_id));
    storage := north_star_internal.booking_projection(t, e, r, 'storageTargetPayload');
    FOR relation IN SELECT value FROM jsonb_array_elements(coalesce(storage->'relations', '[]'))
      WHERE value->>'targetEntityId' = owner_entity AND value->>'ownership' = 'parentScopedChild' LOOP
      SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
        WHERE value->>'entityId' = relation->>'sourceEntityId';
      IF spec IS NULL OR relation#>>'{relationColumn,physicalName}' IS NULL THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
      EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''entityId'', $4::text, ''recordId'', record_id)), ''[]''::jsonb)
          FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND %I = $3',
        spec->>'physicalTableName', relation#>>'{relationColumn,physicalName}')
        INTO open USING t, e, owner_id, relation->>'sourceEntityId';
      owners := owners || open; END LOOP; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('slotId', f.slot_id, 'entityId', o.entity_id, 'state', f.state)
           ORDER BY o.entity_id, f.slot_id, f.state, f.booking_id), '[]'::jsonb)
    INTO open
    FROM platform.booking_commitments f
    JOIN platform.booking_owner_cursors o USING (tenant_id, environment_id, owner_key)
   WHERE (f.tenant_id, f.environment_id) = (t, e)
     AND f.parent_id IS NULL
     AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage'
     AND (f.state IN ('confirmed', 'inUse') OR (f.state = 'hold' AND f.deadline > north_star_internal.booking_now()))
     AND (EXISTS (SELECT FROM jsonb_array_elements(owners) w
                   WHERE w->>'entityId' = o.entity_id AND (w->>'recordId')::uuid = o.record_id)
          OR (o.entity_id = owner_entity AND o.record_id = owner_id
              AND EXISTS (SELECT FROM jsonb_array_elements(due) d WHERE d->>'slotId' = f.slot_id)));
  -- Named only when the person may see the bookings of every record type listed.
  named := NOT EXISTS (
    SELECT FROM jsonb_array_elements(open) b
     WHERE NOT EXISTS (
       SELECT FROM platform.current_policy_memberships m
         JOIN platform.current_policy_roles ro USING (tenant_id, environment_id, role_id)
         JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
        WHERE (m.tenant_id, m.environment_id, m.principal_id) = (t, e, actor)
          AND m.revoked_at IS NULL AND ro.revoked_at IS NULL AND g.revoked_at IS NULL
          AND (m.legal_entity_id IS NULL OR m.legal_entity_id = company)
          AND jsonb_typeof(see->(b->>'entityId')) = 'array'
          AND see->(b->>'entityId') ? g.permission_id));
  RETURN jsonb_build_object('open', open, 'named', named); END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_move_open(uuid,text,uuid,text,text,boolean,uuid,uuid,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_move_open(uuid,text,uuid,text,text,boolean,uuid,uuid,jsonb)
  TO north_star_runtime, north_star_module_runtime;

-- CANCEL-EFFECTS-1 review fix (ruling 6): a booking role without a state limit is not
-- booked on a record in a state that only cancelling moves reach. The booking
-- executor (booking-capability-executor.ts) asks this read for the owner's current
-- state before Hold, Confirm or Change hours, and refuses there by name; booking_apply
-- keeps the last word (its expectedOwnerRevision check refuses a command whose owner
-- moved after the executor read it). Read only; returns one state id of a record the
-- caller already addresses, in the trusted tenant and environment.
CREATE FUNCTION north_star_internal.booking_owner_state(r uuid, owner_entity text, owner_id uuid, state_field text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; spec jsonb; col text; current_state text; BEGIN
  IF t IS NULL OR e IS NULL OR r IS NULL OR owner_id IS NULL OR owner_entity IS NULL OR state_field IS NULL
    THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  storage := north_star_internal.booking_projection(t, e, r, 'storageTargetPayload');
  SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = owner_entity;
  SELECT value->>'physicalName' INTO col FROM jsonb_array_elements(coalesce(spec->'columns', '[]')) WHERE value->>'canonicalFieldId' = state_field;
  IF col IS NULL THEN
    SELECT value->>'physicalName' INTO col FROM jsonb_array_elements(coalesce(spec->'derivedStateFields', '[]')) WHERE value->>'fieldId' = state_field; END IF;
  IF col IS NULL THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE tenant_id = $1 AND environment_id = $2 AND record_id = $3',
    col, spec->>'physicalTableName') INTO current_state USING t, e, owner_id;
  RETURN current_state; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_owner_state(uuid,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_owner_state(uuid,text,uuid,text) TO north_star_runtime;
