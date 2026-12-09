-- BILLING-BINDINGS-1B2 fix round 3 (review BILLING-BINDINGS-1B2-confirm2, rulings D1-D3).
--
-- A role whose slot a rate plan bills by booking possession bills one booking with
-- use per record, so BookingCapabilityExecutor refuses a command that would create a
-- second one. Round 2 read "has use" through the caller's query gateway, which needs
-- the caller to hold the bookings read ("See X bookings"); an API, workflow or
-- assistant caller with Hold and the owner read but not that read failed unnamed.
--
-- north_star_internal.booking_possession_state is the trusted platform read the
-- executor makes instead: a read-only definer, scoped to one released booking
-- operation's owner record, its slot and that record's company, returning one word
-- and nothing else:
--   'replay'   the request key already has this principal's receipt, or a
--              recordExisting source key already has its import on that record and
--              slot: booking_apply returns the prior result, so no check applies (D3);
--   'out'      a booking on that record and slot has an unvoided use leg still open;
--   'returned' it has unvoided use legs, all ended;
--   'none'     no use.
-- "Use" is the service-use protocol's test (engagementsWithUse: a booking with at
-- least one unvoided use leg, latest revision of each), as booking_owner_usage
-- delivers it. It needs the owner read permission, as booking_apply does; it never
-- needs the bookings read. No table, grant or existing function changes.

CREATE FUNCTION north_star_internal.booking_possession_state(r uuid,operation_id text,owner_id uuid,p_request_key uuid,p_source_key text)
RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; role_binding jsonb; owner_company uuid; owner_row platform.booking_owner_cursors; open_leg boolean; BEGIN
  IF principal IS NULL OR owner_id IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id)=(t,e,r)) THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  SELECT value INTO STRICT op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=operation_id AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  role_binding := op->'booking';
  IF role_binding->>'ownerEntity' IS NULL OR role_binding->>'slotId' IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  owner_company := north_star_internal.booking_endpoint(t,e,north_star_internal.booking_projection(t,e,r,'storageTargetPayload'),
    role_binding->>'ownerEntity',owner_id,false);
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,role_binding->>'ownerReadPermission',role_binding->>'ownerEntity');
  -- D3: booking_apply's receipt replay (0126) answers before any check.
  IF p_request_key IS NOT NULL AND EXISTS (SELECT FROM platform.booking_receipts WHERE NOT system_expiry
    AND (tenant_id,environment_id,request_key,actor_id)=(t,e,p_request_key,principal)) THEN RETURN 'replay'; END IF;
  SELECT * INTO owner_row FROM platform.booking_owner_cursors
    WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,role_binding->>'ownerEntity',owner_id);
  IF NOT FOUND THEN RETURN 'none'; END IF;
  IF owner_row.company_id IS DISTINCT FROM owner_company THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  -- D3: recordExisting's source-key replay (0126) answers before any check.
  IF p_source_key IS NOT NULL AND EXISTS (SELECT FROM platform.booking_commitments f WHERE f.owner_key=owner_row.owner_key
    AND f.slot_id=role_binding->>'slotId' AND f.import_source_key=p_source_key) THEN RETURN 'replay'; END IF;
  SELECT bool_or(u.effective_end IS NULL) INTO open_leg FROM platform.booking_commitments f
    JOIN LATERAL (SELECT DISTINCT ON (ev.evidence_id) ev.* FROM platform.booking_use_revisions ev
      WHERE (ev.tenant_id,ev.environment_id,ev.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
      ORDER BY ev.evidence_id,ev.revision DESC) u ON true
    WHERE (f.tenant_id,f.environment_id,f.owner_key)=(t,e,owner_row.owner_key) AND f.slot_id=role_binding->>'slotId'
      AND u.evidence_kind='use' AND NOT u.voided;
  RETURN CASE WHEN open_leg IS NULL THEN 'none' WHEN open_leg THEN 'out' ELSE 'returned' END;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_possession_state(uuid,text,uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_possession_state(uuid,text,uuid,uuid,text) TO north_star_runtime;
