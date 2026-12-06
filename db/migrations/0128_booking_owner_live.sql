-- BOOKING-SLOT-UI slice 1 (docs/design-notes/BOOKING-SLOT-UI.md §3.2.2, round 3
-- orchestrator ruling). The live answer of an owner's bookings read: the bookings
-- that are live now, at most one per role (booking_live_owner_slot, 0088), with
-- no window, no cursor, no history and no evidence, so no past-bookings or history
-- count can refuse it. Selected by the query argument usage:{live:true}.
--
-- booking_owner_usage, booking_usage_terms and booking.ownerUsage/v1 are unchanged.
-- The same owner and permission check (booking_usage_owner) and the same terms
-- function run here; the plain-slot resource and the hold deadline are completed
-- on top of the terms, so full mode's answer keeps its bytes.

-- The booking's current resource, under the person's own resource read grant (the
-- join booking_usage_terms uses for an exact set, for every binding). No grant, no id.
CREATE FUNCTION north_star_internal.booking_live_resource(body jsonb)
RETURNS uuid LANGUAGE sql STABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.record_id FROM platform.booking_resources d
  JOIN platform.current_policy_memberships m ON (m.tenant_id,m.environment_id)=(d.tenant_id,d.environment_id)
  JOIN platform.current_policy_roles r ON (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
  JOIN platform.current_policy_permission_grants g ON (g.tenant_id,g.environment_id,g.role_id)=(r.tenant_id,r.environment_id,r.role_id)
  WHERE (d.tenant_id,d.environment_id,d.resource_key)=((body->>'tenant_id')::uuid,(body->>'environment_id')::uuid,(body->>'resource_key')::uuid)
    AND m.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
    AND (m.legal_entity_id IS NULL OR m.legal_entity_id=d.company_id)
    AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
    AND (g.permission_id,g.resource_id)=(body#>>'{binding,resourceReadPermission}',d.entity_id)
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_live_resource(jsonb) FROM PUBLIC;

CREATE FUNCTION platform.booking_owner_live(r uuid,fence_number bigint,qid text,id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE own platform.booking_owner_cursors; bookings jsonb; zone text; as_of timestamptz:=statement_timestamp(); BEGIN
  own:=north_star_internal.booking_usage_owner(r,fence_number,qid,id);
  SELECT coalesce(jsonb_agg(north_star_internal.booking_usage_terms(to_jsonb(f))||jsonb_build_object(
      'resourceId',north_star_internal.booking_live_resource(to_jsonb(f)),'deadline',f.deadline) ORDER BY f.slot_id,f.booking_id),'[]'::jsonb)
    INTO bookings FROM platform.booking_commitments f
    WHERE (f.tenant_id,f.environment_id)=(own.tenant_id,own.environment_id) AND f.owner_key=own.owner_key
      AND f.state IN ('hold','confirmed','inUse') AND f.parent_id IS NULL AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage';
  -- Bounded by the roles on the owner (one live booking per role); kept as a guard.
  IF jsonb_array_length(bookings)>512 THEN RAISE EXCEPTION 'booking.usageLimit'; END IF;
  SELECT c.time_zone INTO zone FROM platform.inventory_tenant_calendars c WHERE c.tenant_id=own.tenant_id;
  RETURN jsonb_build_object('schemaVersion','booking.ownerLive/v1','asOf',as_of,
    'ownerRef',jsonb_build_object('entityId',own.entity_id,'recordId',own.record_id),
    'ownerScope',CASE WHEN own.company_id IS NULL THEN '{"kind":"shared"}'::jsonb ELSE jsonb_build_object('kind','company','companyId',own.company_id) END,
    'zone',zone,'bookings',bookings); END $$;
REVOKE ALL ON FUNCTION platform.booking_owner_live(uuid,bigint,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.booking_owner_live(uuid,bigint,text,uuid) TO north_star_runtime;
