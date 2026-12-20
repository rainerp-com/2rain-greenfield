-- CANCEL-EFFECTS-1 (docs/execution/packets/CANCEL-EFFECTS-1.md, effect 1): a move the
-- owner marked as cancelling the record (MOVE-KIND-1's stored `meaning: 'cancels'`,
-- compiled as `cancels: true` on the move's effect) is refused while the record still
-- has an open booking, so a cancelled record never keeps a resource's capacity.
--
-- north_star_internal.booking_owner_open is the single state writer's read
-- (record-state-move.ts, assertRecordStateMove). It is a read-only definer, scoped to
-- one owner record of one record type in the trusted tenant and environment, and it
-- returns, for each open top-level booking, its role's slot id and its state, and
-- nothing else (no resource, interval, party or person):
--   'hold'      a hold whose deadline has not passed (a lapsed hold frees nothing
--               a later booking needs, and booking_apply expires it on its next touch);
--   'confirmed' a confirmed booking;
--   'inUse'     a booking handed over and not yet returned.
-- A class's outage rows are not bookings and are left out, as booking_owner_live does.
-- The caller holds the record's row lock (the writer's UPDATE lock, taken before the
-- read); booking_apply takes the same owner row lock before it writes a booking, so a
-- booking either committed before this read (and is seen) or waits for the move.
-- No table, grant on a table or existing function changes. EXECUTE goes to the two
-- writer logins, as 0119 gives move_approval_consumed_here (the same writer check).

CREATE FUNCTION north_star_internal.booking_owner_open(p_owner_entity text, p_owner uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('slotId', f.slot_id, 'state', f.state)
           ORDER BY f.slot_id, f.state, f.booking_id), '[]'::jsonb)
    FROM platform.booking_commitments f
    JOIN platform.booking_owner_cursors o USING (tenant_id, environment_id, owner_key)
   WHERE (f.tenant_id, f.environment_id) =
         (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND o.entity_id = p_owner_entity AND o.record_id = p_owner
     AND f.parent_id IS NULL
     AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage'
     AND (f.state IN ('confirmed', 'inUse')
          OR (f.state = 'hold' AND f.deadline > north_star_internal.booking_now()))
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_owner_open(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_owner_open(text, uuid)
  TO north_star_runtime, north_star_module_runtime;
