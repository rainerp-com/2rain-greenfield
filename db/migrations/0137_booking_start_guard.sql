-- BOOKING-START-GUARD-1 (owed by BOOKING-SLOT-2): once a booking has been handed
-- over, its start can no longer move. Moving it later left a false free gap in the
-- diary while the unit was out, and a second hand-over was then refused unnamed.
-- Extending or shortening the end stays allowed under the existing overlap checks.
--
-- "Handed over" is the service-use protocol's test (an unvoided use leg, latest
-- revision of each leg), or a state that only a hand-over reaches (inUse, returned).
-- A class place has no legs of its own: it reads its class claim's. The start is
-- lower(agreed_interval), the hours the person agreed and the diary shows.

CREATE FUNCTION north_star_internal.booking_handed_over_at(f platform.booking_commitments)
RETURNS timestamptz LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT min(u.effective_start) FROM (SELECT DISTINCT ON (ev.evidence_id) ev.* FROM platform.booking_use_revisions ev
    WHERE (ev.tenant_id,ev.environment_id,ev.booking_id)=(f.tenant_id,f.environment_id,coalesce(f.parent_id,f.booking_id))
    ORDER BY ev.evidence_id,ev.revision DESC) u
  WHERE u.evidence_kind='use' AND NOT u.voided
$$;

-- The guard sits on the table every writer goes through (booking_apply, the kit and
-- class writers, the class-place mirror, any later calendar move), so no caller can
-- bypass it. booking_apply turns the raised booking.* code into {refused}.
CREATE FUNCTION north_star_internal.booking_guard_handed_over_start() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF lower(NEW.agreed_interval) IS DISTINCT FROM lower(OLD.agreed_interval) AND (OLD.state IN ('inUse','returned')
    OR north_star_internal.booking_handed_over_at(OLD) IS NOT NULL) THEN RAISE EXCEPTION 'booking.startHandedOver'; END IF;
  RETURN NEW; END $$;
-- Named to fire before booking_guard_fixed_unit (BEFORE triggers run by name), so a
-- moved start on a handed-over booking is refused for that reason first.
CREATE TRIGGER booking_guard_already_handed_over BEFORE UPDATE ON platform.booking_commitments
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.booking_guard_handed_over_start();

-- The executor's friendly check: would this Change hours move the start of a booking
-- already handed over? Returns the hand-over instant (for the sentence), else NULL.
-- A read-only definer scoped like booking_apply: one released booking operation, its
-- owner record and slot, the owner read permission. A replayed request key, a
-- booking not found there, or an interval booking_apply would refuse for its own
-- reason all answer NULL, so booking_apply keeps the last word.
CREATE FUNCTION north_star_internal.booking_start_after_handover(r uuid,operation_id text,owner_id uuid,id uuid,entered jsonb,
  p_request_key uuid)
RETURNS timestamptz LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  role_binding jsonb; owner_company uuid; f platform.booking_commitments; handed timestamptz; moved_start timestamptz; BEGIN
  IF principal IS NULL OR owner_id IS NULL OR id IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id)=(t,e,r)) THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  SELECT value->'booking' INTO STRICT role_binding FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=operation_id AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  IF role_binding->>'ownerEntity' IS NULL OR role_binding->>'slotId' IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  owner_company := north_star_internal.booking_endpoint(t,e,north_star_internal.booking_projection(t,e,r,'storageTargetPayload'),
    role_binding->>'ownerEntity',owner_id,false);
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,role_binding->>'ownerReadPermission',role_binding->>'ownerEntity');
  IF p_request_key IS NOT NULL AND EXISTS (SELECT FROM platform.booking_receipts WHERE NOT system_expiry
    AND (tenant_id,environment_id,request_key,actor_id)=(t,e,p_request_key,principal)) THEN RETURN NULL; END IF;
  SELECT f1.* INTO f FROM platform.booking_commitments f1 JOIN platform.booking_owner_cursors o
      ON (o.tenant_id,o.environment_id,o.owner_key)=(f1.tenant_id,f1.environment_id,f1.owner_key)
    WHERE (f1.tenant_id,f1.environment_id,f1.booking_id)=(t,e,id) AND f1.slot_id=role_binding->>'slotId'
      AND (o.entity_id,o.record_id)=(role_binding->>'ownerEntity',owner_id) AND o.company_id IS NOT DISTINCT FROM owner_company;
  IF NOT FOUND THEN RETURN NULL; END IF;
  handed := north_star_internal.booking_handed_over_at(f);
  IF handed IS NULL AND f.state NOT IN ('inUse','returned') THEN RETURN NULL; END IF;
  moved_start := NULL; BEGIN
    SELECT lower(w.agreed) INTO moved_start
      FROM north_star_internal.booking_resolve_window(entered,f.calendar,north_star_internal.booking_now(),f.agreed_interval) w;
  EXCEPTION WHEN raise_exception OR invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow THEN RETURN NULL; END;
  IF moved_start IS NOT DISTINCT FROM lower(f.agreed_interval) THEN RETURN NULL; END IF;
  RETURN coalesce(handed,lower(f.occupied_interval));
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

REVOKE ALL ON FUNCTION north_star_internal.booking_handed_over_at(platform.booking_commitments),
  north_star_internal.booking_guard_handed_over_start(),
  north_star_internal.booking_start_after_handover(uuid,text,uuid,uuid,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_start_after_handover(uuid,text,uuid,uuid,jsonb,uuid) TO north_star_runtime;
