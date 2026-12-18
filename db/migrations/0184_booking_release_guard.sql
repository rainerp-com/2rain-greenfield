-- RESOURCE-ALLOCATION-1: a record that leaves the states its role may be held in
-- gives the booking back first. Customize (limitBookingStates with release) marks a
-- limited unit or pool role's Hold with booking.releaseOutsideStates; after a move's
-- UPDATE, inside the move's transaction, the serving interpreter asks this function
-- which such roles of the moved record still hold a live booking although the
-- record's stored state is now outside the role's limit, and refuses the move when
-- any does (a cancelled work order keeps no technician, a cancelled delivery no
-- vehicle, a cancelled rental no unit).
--
-- Read only. Everything is read from the pinned release (operation catalog and
-- storage target) and the trusted tenant and environment; the caller names only the
-- record. The move's UPDATE already holds the owner row, and booking_apply locks the
-- same row FOR UPDATE before it writes (0059/0091), so a hold racing the move either
-- commits first (and is seen here) or waits and then meets the state limit (0141).
-- An expired hold (past its deadline) is not live, as in the availability read.

CREATE FUNCTION north_star_internal.booking_release_due(r uuid,owner_entity text,owner_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; spec jsonb; hold jsonb; field text; col text; current_state text; due jsonb := '[]'::jsonb; BEGIN
  IF t IS NULL OR e IS NULL OR r IS NULL OR owner_id IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=owner_entity;
  IF spec IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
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
    field := hold#>>'{precondition,terms,0,field,targetId}'; col := NULL;
    SELECT value->>'physicalName' INTO col FROM jsonb_array_elements(coalesce(spec->'columns','[]')) WHERE value->>'canonicalFieldId'=field;
    IF col IS NULL THEN
      SELECT value->>'physicalName' INTO col FROM jsonb_array_elements(coalesce(spec->'derivedStateFields','[]')) WHERE value->>'fieldId'=field; END IF;
    IF col IS NULL THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
    EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
      col,spec->>'physicalTableName') INTO STRICT current_state USING t,e,owner_id;
    CONTINUE WHEN EXISTS (SELECT FROM jsonb_array_elements(hold#>'{precondition,terms}') x WHERE x#>>'{value,value}'=current_state);
    IF EXISTS (SELECT FROM platform.booking_commitments f
        JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE (f.tenant_id,f.environment_id)=(t,e) AND o.entity_id=owner_entity AND o.record_id=owner_id
          AND f.slot_id=hold#>>'{booking,slotId}' AND f.parent_id IS NULL AND f.state IN ('hold','confirmed','inUse')
          AND NOT (f.state='hold' AND f.deadline<=north_star_internal.booking_now())) THEN
      due := due||jsonb_build_array(jsonb_build_object('slotId',hold#>>'{booking,slotId}','holdOperationId',hold->>'operationId')); END IF; END LOOP;
  RETURN due;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_release_due(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_release_due(uuid,text,uuid) TO north_star_runtime;
