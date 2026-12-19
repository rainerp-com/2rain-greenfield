-- RESOURCE-ALLOCATION-1: a record that leaves the states its role may be held in
-- gives the booking back first. Customize (limitBookingStates with release) marks a
-- limited unit or pool role's Hold with booking.releaseOutsideStates. Every writer of
-- a lifecycle state column calls the single state writer's check
-- (assertRecordStateMove, record-state-move.ts; the census in
-- test/architecture/record-state-writers.test.ts requires the call): the generic move,
-- stock, line stock, fulfilment, purchasing, open items (posting) and settlement. That
-- check asks this function which released roles of the record still hold a live
-- booking although the move puts the record outside the role's limit, and refuses
-- the move when any does (a cancelled record keeps no booked resource). Archive is
-- already refused for every live booking (require_record_archivable, 0088).
--
-- Read only. Everything is read from the pinned release (operation catalog) and the
-- trusted tenant and environment; the caller names only the record and the move.
--
-- Race (READ COMMITTED only, checked below): the writer holds the owner row lock
-- (the move's UPDATE, or the capability's lock before its UPDATE), and booking_apply
-- locks the same row before it writes and reads the owner state FOR SHARE (0141). A
-- hold racing the move either commits first, and this statement's fresh snapshot sees
-- it, or waits and then meets the state limit. Under REPEATABLE READ the snapshot
-- would predate a hold that committed while the writer waited, so the function
-- refuses to answer there (booking.releaseNeedsReadCommitted) instead of answering
-- wrongly. An expired hold (past its deadline) is not live, as in the availability read.

CREATE FUNCTION north_star_internal.booking_release_due(r uuid,owner_entity text,owner_id uuid,state_field text,to_state text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  hold jsonb; due jsonb := '[]'::jsonb; BEGIN
  IF t IS NULL OR e IS NULL OR r IS NULL OR owner_id IS NULL OR owner_entity IS NULL OR state_field IS NULL OR to_state IS NULL
    THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  IF current_setting('transaction_isolation') <> 'read committed' THEN RAISE EXCEPTION 'booking.releaseNeedsReadCommitted'; END IF;
  FOR hold IN SELECT value FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'lifecycle'='active' AND value#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
      AND value#>>'{booking,bindingVersion}'='booking.commitment/v1' AND value#>>'{booking,operation}'='hold'
      AND value#>'{booking,releaseOutsideStates}'='true'::jsonb AND value#>>'{booking,ownerEntity}'=owner_entity
    ORDER BY value#>>'{booking,slotId}' LOOP
    -- The admitted limit shape (0141): any of state equalities over one field.
    IF hold#>>'{precondition,kind}' IS DISTINCT FROM 'anyPredicate' OR jsonb_typeof(hold#>'{precondition,terms}') IS DISTINCT FROM 'array'
      OR jsonb_array_length(hold#>'{precondition,terms}')=0
      OR EXISTS (SELECT FROM jsonb_array_elements(hold#>'{precondition,terms}') x WHERE x->>'kind' IS DISTINCT FROM 'fieldComparisonPredicate'
        OR x->>'operator' IS DISTINCT FROM 'equals' OR x#>>'{value,kind}' IS DISTINCT FROM 'textValue' OR x#>>'{value,value}' IS NULL
        OR x#>>'{field,targetId}' IS DISTINCT FROM hold#>>'{precondition,terms,0,field,targetId}')
      THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    -- A move of another state field, or into one of the allowed states, leaves the role alone.
    CONTINUE WHEN hold#>>'{precondition,terms,0,field,targetId}' IS DISTINCT FROM state_field
      OR EXISTS (SELECT FROM jsonb_array_elements(hold#>'{precondition,terms}') x WHERE x#>>'{value,value}'=to_state);
    IF EXISTS (SELECT FROM platform.booking_commitments f
        JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE (f.tenant_id,f.environment_id)=(t,e) AND o.entity_id=owner_entity AND o.record_id=owner_id
          AND f.slot_id=hold#>>'{booking,slotId}' AND f.parent_id IS NULL AND f.state IN ('hold','confirmed','inUse')
          AND NOT (f.state='hold' AND f.deadline<=north_star_internal.booking_now())) THEN
      due := due||jsonb_build_array(jsonb_build_object('slotId',hold#>>'{booking,slotId}','holdOperationId',hold->>'operationId')); END IF; END LOOP;
  RETURN due; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_release_due(uuid,text,uuid,text,text) FROM PUBLIC;
-- NEW GRANTS (named in the packet record): the runtime login, and the module runtime
-- role the single state writer's check runs under (as move_approval_consumed_here,
-- 0119), may call this one read-only SECURITY DEFINER function; it reads booking rows
-- neither role can read and returns only slot and operation IDs.
GRANT EXECUTE ON FUNCTION north_star_internal.booking_release_due(uuid,text,uuid,text,text) TO north_star_runtime, north_star_module_runtime;
