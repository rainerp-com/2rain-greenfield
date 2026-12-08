-- LINKED-STEP slice 1 (docs/design-notes/LINKED-STEP.md, Status AMENDED 2, §7, §10 DB).
--
-- A person's confirmed move on record A also does Hand over on the booking of the
-- record B that A's stored link names, in A's transaction. This migration adds no
-- authority: the step's booking grant is attested by the existing issuer login
-- (platform.attest_booking_approval, 0053) and matched and consumed by the existing
-- platform.booking_apply (0126). No change to booking_approval_grants,
-- attest_booking_approval or booking_apply.
--
-- 1. north_star_internal.booking_linked_state: a read-only definer the serving
--    interpreter calls (review and confirm) to read the live booking in a linkable
--    operation's role on an owner record, its hand-over history row (who and when),
--    the latest booking in that role when none is live (for the sentence only), and
--    mayHandOver -- the engine's own permission predicate with exactly the arguments
--    booking_apply passes, caught and returned as a boolean (ruling R4).
-- 2. platform.linked_step_runs: the audit join between A's request and B's booking,
--    insert-only through platform.record_linked_step_run, which derives who and when
--    from the booking's own hand-over history row and grants nothing.

-- The hand-over row of a booking's history: the one that moved it into use. History
-- names the operation by its id (booking_record_change's `action`), so the hand-over
-- is told by its before and after state, never by a verb.
CREATE FUNCTION north_star_internal.booking_is_handover(h platform.booking_history)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT h.after_fact->>'state'='inUse' AND coalesce(h.before_fact->>'state','') IN ('confirmed','noShow')
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_is_handover(platform.booking_history) FROM PUBLIC;

CREATE FUNCTION north_star_internal.booking_linked_state(r uuid,operation_id text,owner_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; role_binding jsonb; storage jsonb; owner_company uuid; owner_table text; owner_revision bigint;
  live_id uuid; live_state text; live_kind text; live_revision integer; live_start timestamptz; live_end timestamptz;
  live_resource uuid; latest text; started_at timestamptz; started_by uuid; may boolean := true; answer jsonb;
  started_name text; viewer_name text; BEGIN
  IF principal IS NULL OR owner_id IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  SELECT value INTO STRICT op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=operation_id AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  role_binding := op->'booking';
  -- S1: Hand over on a unit or pool fulfilment role, confirmed by a person.
  IF role_binding->>'bindingVersion' IS DISTINCT FROM 'booking.fulfilment/v1' OR role_binding->>'operation' IS DISTINCT FROM 'start'
    OR role_binding->>'kind' NOT IN ('unit','pool') OR op->>'confirmation' IS DISTINCT FROM 'humanRequired'
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  owner_company := north_star_internal.booking_endpoint(t,e,storage,role_binding->>'ownerEntity',owner_id,false);
  -- The read itself needs the owner read permission, as booking_apply does.
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,role_binding->>'ownerReadPermission',role_binding->>'ownerEntity');
  SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=role_binding->>'ownerEntity';
  EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL',owner_table)
    INTO STRICT owner_revision USING t,e,owner_id;
  -- mayHandOver: the engine's own predicate (booking_apply, 0126), caught.
  may := true; BEGIN
    PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,op->>'permissionId',role_binding->>'ownerEntity',coalesce(op->'excludedRoleKeys','[]'));
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM='booking.endpointUnavailable' THEN may := false; ELSE RAISE; END IF; END;
  SELECT f.booking_id,f.state,f.kind,f.revision,lower(f.agreed_interval::tstzrange),upper(f.agreed_interval::tstzrange),d.record_id
    INTO live_id,live_state,live_kind,live_revision,live_start,live_end,live_resource FROM platform.booking_commitments f
    JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.resource_key)=(f.tenant_id,f.environment_id,f.resource_key)
    WHERE (f.tenant_id,f.environment_id)=(t,e) AND o.entity_id=role_binding->>'ownerEntity' AND o.record_id=owner_id
      AND f.slot_id=role_binding->>'slotId' AND f.parent_id IS NULL AND f.state IN ('hold','confirmed','inUse');
  IF live_state='inUse' THEN
    SELECT h.effective_at,b.actor_id INTO started_at,started_by FROM platform.booking_history h
      JOIN platform.booking_receipts b ON (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id)
      WHERE (h.tenant_id,h.environment_id,h.booking_id)=(t,e,live_id) AND north_star_internal.booking_is_handover(h)
      ORDER BY h.revision DESC LIMIT 1;
    -- Names for the page only (a staff account's display name), never authority.
    SELECT a.display_name INTO started_name FROM platform.staff_accounts a
      WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,started_by); END IF;
  SELECT a.display_name INTO viewer_name FROM platform.staff_accounts a
    WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,principal);
  IF live_id IS NULL THEN
    SELECT f.state INTO latest FROM platform.booking_commitments f
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      WHERE (f.tenant_id,f.environment_id)=(t,e) AND o.entity_id=role_binding->>'ownerEntity' AND o.record_id=owner_id
        AND f.slot_id=role_binding->>'slotId' AND f.parent_id IS NULL
      ORDER BY lower(f.agreed_interval::tstzrange) DESC,f.booking_id DESC LIMIT 1; END IF;
  answer := jsonb_build_object('ownerCompany',owner_company,'ownerRevision',owner_revision,'mayHandOver',may,'viewerName',viewer_name,
    'now',north_star_internal.booking_now(),'latestState',latest,
    'live',CASE WHEN live_id IS NULL THEN NULL ELSE jsonb_build_object('bookingId',live_id,'state',live_state,
      'kind',live_kind,'revision',live_revision,'resourceId',live_resource,
      'agreed',jsonb_build_object('start',live_start,'end',live_end),
      'handedOverAt',started_at,'handedOverBy',started_by,'handedOverByName',started_name) END);
  RETURN answer;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;
REVOKE ALL ON FUNCTION north_star_internal.booking_linked_state(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.booking_linked_state(uuid,text,uuid) TO north_star_runtime;

CREATE TABLE platform.linked_step_runs (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  parent_request_key uuid NOT NULL,
  step_id text NOT NULL CHECK (step_id ~ '^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$'),
  a_record uuid NOT NULL,
  a_operation text NOT NULL,
  b_record uuid NOT NULL,
  booking_id uuid NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('handedOver','alreadyOut')),
  booking_request_key uuid,
  handed_over_by uuid NOT NULL,
  handed_over_at timestamptz NOT NULL,
  human_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,parent_request_key,step_id),
  CHECK ((outcome='handedOver') = (booking_request_key IS NOT NULL)),
  FOREIGN KEY (tenant_id,environment_id,booking_id)
    REFERENCES platform.booking_commitments (tenant_id,environment_id,booking_id)
);
CREATE INDEX linked_step_runs_b_idx ON platform.linked_step_runs (tenant_id,environment_id,b_record);
CREATE INDEX linked_step_runs_booking_key_idx ON platform.linked_step_runs (tenant_id,environment_id,booking_request_key);
ALTER TABLE platform.linked_step_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.linked_step_runs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.linked_step_runs FROM PUBLIC;

-- Insert-only, in A's transaction. Who and when come from the booking's own `start`
-- history row (the move into inUse; actor via its receipt), never from the caller; the
-- booking must be in use on exactly B. A second row for the same request and step
-- is refused by the key.
CREATE FUNCTION platform.record_linked_step_run(parent_request_key uuid,step_id text,a_record uuid,a_operation text,
  b_record uuid,booking_id uuid,outcome text,booking_request_key uuid,human_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  started_at timestamptz; started_by uuid; BEGIN
  IF nullif(current_setting('north_star.principal_id',true),'') IS NULL OR human_id IS NULL
    THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  SELECT h.effective_at,b.actor_id INTO started_at,started_by FROM platform.booking_commitments f
    JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    JOIN platform.booking_history h ON (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
    JOIN platform.booking_receipts b ON (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id)
    WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,record_linked_step_run.booking_id) AND f.state='inUse'
      AND o.record_id=b_record AND north_star_internal.booking_is_handover(h)
    ORDER BY h.revision DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  INSERT INTO platform.linked_step_runs (tenant_id,environment_id,parent_request_key,step_id,a_record,a_operation,b_record,
      booking_id,outcome,booking_request_key,handed_over_by,handed_over_at,human_id)
    VALUES (t,e,parent_request_key,step_id,a_record,a_operation,b_record,record_linked_step_run.booking_id,outcome,
      booking_request_key,started_by,started_at,human_id);
  RETURN jsonb_build_object('handedOverBy',started_by,'handedOverAt',started_at); END $$;
REVOKE ALL ON FUNCTION platform.record_linked_step_run(uuid,text,uuid,text,uuid,uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_linked_step_run(uuid,text,uuid,text,uuid,uuid,text,uuid,uuid) TO north_star_runtime;

-- B's linked hand-over lines ("Handed over by Sam, from Delivery DW-33"): the runs
-- that landed on owner record B in the role of the linkable operation, read under
-- B's own owner read permission -- the record that shows them. A's side carries
-- its runs in its own change document (note §7), so this reads B only.
CREATE FUNCTION platform.linked_step_runs_for(r uuid,operation_id text,record_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; role_binding jsonb; owner_company uuid; rows jsonb; BEGIN
  IF principal IS NULL OR record_id IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  SELECT value INTO STRICT op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=operation_id AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  role_binding := op->'booking';
  IF role_binding->>'bindingVersion' IS DISTINCT FROM 'booking.fulfilment/v1' OR role_binding->>'operation' IS DISTINCT FROM 'start'
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  -- B's own read: the owner exists in this release's storage, in a company, and
  -- the viewer holds the role's owner read permission for that company.
  owner_company := north_star_internal.booking_endpoint(t,e,north_star_internal.booking_projection(t,e,r,'storageTargetPayload'),
    role_binding->>'ownerEntity',record_id,false);
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,role_binding->>'ownerReadPermission',role_binding->>'ownerEntity');
  SELECT coalesce(jsonb_agg(jsonb_build_object('stepId',l.step_id,'aRecord',l.a_record,'aOperation',l.a_operation,
      'bRecord',l.b_record,'bookingId',l.booking_id,'outcome',l.outcome,'bookingRequestKey',l.booking_request_key,
      'handedOverBy',l.handed_over_by,'handedOverByName',hb.display_name,'handedOverAt',l.handed_over_at,
      'humanId',l.human_id,'humanName',hn.display_name,'createdAt',l.created_at)
      ORDER BY l.created_at,l.parent_request_key),'[]'::jsonb)
    INTO rows FROM platform.linked_step_runs l
    JOIN platform.booking_commitments f ON (f.tenant_id,f.environment_id,f.booking_id)=(l.tenant_id,l.environment_id,l.booking_id)
    LEFT JOIN platform.staff_accounts hb ON (hb.tenant_id,hb.environment_id,hb.principal_id)=(l.tenant_id,l.environment_id,l.handed_over_by)
    LEFT JOIN platform.staff_accounts hn ON (hn.tenant_id,hn.environment_id,hn.principal_id)=(l.tenant_id,l.environment_id,l.human_id)
    WHERE (l.tenant_id,l.environment_id)=(t,e) AND l.b_record=record_id AND f.slot_id=role_binding->>'slotId';
  RETURN rows;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;
REVOKE ALL ON FUNCTION platform.linked_step_runs_for(uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.linked_step_runs_for(uuid,text,uuid) TO north_star_runtime;
