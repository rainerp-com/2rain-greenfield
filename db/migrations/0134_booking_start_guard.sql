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
-- A read-only definer that answers only where booking_apply itself would have reached
-- the start check (fix round 1, L1): the same active release and fence; an active
-- booking.commitment/v1 changeInterval; a replayed request key not yet seen; the
-- booking found on this owner record, slot and resource entity; endpoints in one
-- company; the operation's permission without an excluded role, the owner and the
-- resource read permissions; the owner record's and the booking's expected revisions;
-- a top-level booking (not a kit member, not a class place) that is not closed or
-- returned. Every other case, and every error, answers NULL, so booking_apply keeps
-- the last word and its own reason (staleRelease, closed, groupOperationRequired, ...).
CREATE FUNCTION north_star_internal.booking_start_after_handover(r uuid,expected_fence bigint,operation_id text,
  command jsonb,p_request_key uuid)
RETURNS timestamptz LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  owner_id uuid; id uuid; op jsonb; b jsonb; storage jsonb; owner_company uuid; target_company uuid;
  diary platform.booking_resources; f platform.booking_commitments; owner_table text; owner_revision bigint;
  handed timestamptz; moved_start timestamptz;
  allowed boolean; BEGIN
  owner_id := (command->>'recordId')::uuid; id := (command->>'bookingId')::uuid;
  IF principal IS NULL OR owner_id IS NULL OR id IS NULL OR p_request_key IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id,release_id,fence)=(t,e,r,expected_fence)) THEN RETURN NULL; END IF;
  SELECT value INTO STRICT op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=operation_id AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  b := op->'booking';
  IF b->>'bindingVersion' IS DISTINCT FROM 'booking.commitment/v1' OR b->>'operation' IS DISTINCT FROM 'changeInterval'
    OR b->>'kind' IS NULL OR b->>'kind' NOT IN ('pool','unit','class') OR op->>'confirmation' IS DISTINCT FROM 'humanRequired' THEN RETURN NULL; END IF;
  IF EXISTS (SELECT FROM platform.booking_receipts WHERE NOT system_expiry
    AND (tenant_id,environment_id,request_key)=(t,e,p_request_key)) THEN RETURN NULL; END IF;
  SELECT f1.* INTO f FROM platform.booking_commitments f1
    JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    WHERE (f1.tenant_id,f1.environment_id,f1.booking_id)=(t,e,id) AND f1.slot_id=b->>'slotId'
      AND (o.entity_id,o.record_id)=(b->>'ownerEntity',owner_id);
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO diary FROM platform.booking_resources
    WHERE (tenant_id,environment_id,resource_key)=(t,e,f.resource_key) AND entity_id=b->>'resourceEntity';
  IF NOT FOUND THEN RETURN NULL; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  owner_company := north_star_internal.booking_endpoint(t,e,storage,b->>'ownerEntity',owner_id,false);
  target_company := north_star_internal.booking_endpoint(t,e,storage,b->>'resourceEntity',diary.record_id,false);
  IF (diary.kind,diary.unit,diary.quantity_scale) IS DISTINCT FROM (b->>'kind',b->>'unit',(b->>'scale')::integer)
    OR target_company IS DISTINCT FROM diary.company_id OR (target_company IS NOT NULL AND target_company IS DISTINCT FROM owner_company)
    THEN RETURN NULL; END IF;
  -- booking_require_permission raises; here a missing permission answers NULL.
  allowed := false; BEGIN
    PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,op->>'permissionId',b->>'ownerEntity',coalesce(op->'excludedRoleKeys','[]'));
    PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,b->>'ownerReadPermission',b->>'ownerEntity');
    PERFORM north_star_internal.booking_require_permission(t,e,principal,target_company,b->>'resourceReadPermission',diary.entity_id);
    allowed := true;
  EXCEPTION WHEN raise_exception THEN allowed := false; END;
  IF NOT allowed THEN RETURN NULL; END IF;
  SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=b->>'ownerEntity';
  EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',owner_table)
    INTO STRICT owner_revision USING t,e,owner_id;
  IF owner_revision IS DISTINCT FROM (command->>'expectedOwnerRevision')::bigint THEN RETURN NULL; END IF;
  IF f.group_id IS NOT NULL OR f.parent_id IS NOT NULL OR f.state IN ('cancelled','completed','noShow','returned')
    OR (command->>'expectedRevision')::integer IS DISTINCT FROM f.revision THEN RETURN NULL; END IF;
  handed := north_star_internal.booking_handed_over_at(f);
  IF handed IS NULL AND f.state<>'inUse' THEN RETURN NULL; END IF;
  SELECT lower(w.agreed) INTO moved_start FROM north_star_internal.booking_resolve_window(command->'interval',f.calendar,
    greatest(north_star_internal.booking_now(),diary.decision_floor),f.agreed_interval) w;
  IF moved_start IS NOT DISTINCT FROM lower(f.agreed_interval) THEN RETURN NULL; END IF;
  RETURN coalesce(handed,lower(f.occupied_interval));
EXCEPTION WHEN raise_exception OR no_data_found OR too_many_rows OR data_exception THEN RETURN NULL; END $$;

REVOKE ALL ON FUNCTION north_star_internal.booking_handed_over_at(platform.booking_commitments),
  north_star_internal.booking_guard_handed_over_start(),
  north_star_internal.booking_start_after_handover(uuid,bigint,text,jsonb,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_start_after_handover(uuid,bigint,text,jsonb,uuid) TO north_star_runtime;
