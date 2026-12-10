-- LINKED-STEP slice 2 (docs/design-notes/LINKED-STEP.md §11 S2): Return is the second
-- linkable operation. A person's confirmed move on record A (a pickup work order
-- moved to Completed) also does Return on the booking of the record B that A's
-- stored link names, in A's transaction, under the same reviewed confirmation.
--
-- This migration adds no authority, exactly as 0132: the step's booking grant is
-- attested by the existing issuer login and matched and consumed by the existing
-- platform.booking_apply. No change to booking_approval_grants,
-- attest_booking_approval, booking_apply or the fulfilment engine. The Return step
-- sends no returnedQuantity, so the engine returns what is out (0088 booking_fulfil).
--
-- 1. north_star_internal.booking_linked_state reads a Return role too, says which
--    operation the role binds ('operation'), and, when no booking is live in that
--    role, the latest booking's id and revision (a returned booking before any other
--    state) and, if it was returned, its return history row (who and when) -- the
--    reviewed "already returned" case (ruling R1 applied to Return: it counts as
--    done only if the review itself showed it).
--    mayHandOver stays the step operation's own permission, computed by the engine's
--    predicate with the arguments booking_apply passes (R4): for a Return role it is
--    the Return permission.
-- 2. platform.linked_step_runs takes the outcomes 'returned' and 'alreadyReturned'.
--    handed_over_by / handed_over_at hold who and when the step's booking event was
--    recorded: the hand-over row for Hand over, the return row for Return.
-- 3. platform.record_linked_step_run derives who and when from the return row for a
--    Return outcome (the booking must be returned, on exactly B); platform.
--    linked_step_runs_for reads a Return role's runs as it reads Hand over's.

-- The return row of a booking's history: the one that moved it from in use to
-- returned (a full return; the step never sends a quantity).
CREATE FUNCTION north_star_internal.booking_is_return(h platform.booking_history)
RETURNS boolean LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, pg_temp AS $$
  SELECT h.after_fact->>'state'='returned' AND coalesce(h.before_fact->>'state','')='inUse'
$$;
REVOKE ALL ON FUNCTION north_star_internal.booking_is_return(platform.booking_history) FROM PUBLIC;

CREATE OR REPLACE FUNCTION north_star_internal.booking_linked_state(r uuid,operation_id text,owner_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  op jsonb; role_binding jsonb; storage jsonb; owner_company uuid; owner_table text; owner_revision bigint;
  live_id uuid; live_state text; live_kind text; live_revision integer; live_start timestamptz; live_end timestamptz;
  live_resource uuid; latest text; latest_id uuid; latest_revision integer; latest_resource uuid;
  returned_at timestamptz; returned_by uuid; returned_name text;
  started_at timestamptz; started_by uuid; may boolean := true; answer jsonb;
  started_name text; viewer_name text; BEGIN
  IF principal IS NULL OR owner_id IS NULL THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  SELECT value INTO STRICT op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'operationCatalogPayload')->'operations')
    WHERE value->>'operationId'=operation_id AND value->>'lifecycle'='active' AND
      value->'effect'->'capability'->>'targetId'='northstar.booking:capability.commitments';
  role_binding := op->'booking';
  -- S1 Hand over, S2 Return: on a unit or pool fulfilment role, confirmed by a person.
  IF role_binding->>'bindingVersion' IS DISTINCT FROM 'booking.fulfilment/v1' OR role_binding->>'operation' NOT IN ('start','return')
    OR role_binding->>'operation' IS NULL
    OR role_binding->>'kind' NOT IN ('unit','pool') OR op->>'confirmation' IS DISTINCT FROM 'humanRequired'
    THEN RAISE EXCEPTION 'booking.unsupportedBinding'; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  owner_company := north_star_internal.booking_endpoint(t,e,storage,role_binding->>'ownerEntity',owner_id,false);
  -- The read itself needs the owner read permission, as booking_apply does.
  PERFORM north_star_internal.booking_require_permission(t,e,principal,owner_company,role_binding->>'ownerReadPermission',role_binding->>'ownerEntity');
  SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=role_binding->>'ownerEntity';
  EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL',owner_table)
    INTO STRICT owner_revision USING t,e,owner_id;
  -- mayHandOver: the step operation's permission, by the engine's own predicate
  -- (booking_apply, 0126), caught. For a Return role it is the Return permission.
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
    SELECT f.state,f.booking_id,f.revision,d.record_id INTO latest,latest_id,latest_revision,latest_resource
      FROM platform.booking_commitments f
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.resource_key)=(f.tenant_id,f.environment_id,f.resource_key)
      WHERE (f.tenant_id,f.environment_id)=(t,e) AND o.entity_id=role_binding->>'ownerEntity' AND o.record_id=owner_id
        AND f.slot_id=role_binding->>'slotId' AND f.parent_id IS NULL
      -- By state before start (fix round 1): a booking that went out and came back
      -- wins over one that never went out, so a cancelled or no-show booking with a
      -- later start never shadows a real return.
      ORDER BY (f.state='returned') DESC,lower(f.agreed_interval::tstzrange) DESC,f.booking_id DESC LIMIT 1;
    -- S2: who returned it and when, from its own return row (a Return role only).
    IF latest='returned' AND role_binding->>'operation'='return' THEN
      SELECT h.effective_at,b.actor_id INTO returned_at,returned_by FROM platform.booking_history h
        JOIN platform.booking_receipts b ON (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id)
        WHERE (h.tenant_id,h.environment_id,h.booking_id)=(t,e,latest_id) AND north_star_internal.booking_is_return(h)
        ORDER BY h.revision DESC LIMIT 1;
      SELECT a.display_name INTO returned_name FROM platform.staff_accounts a
        WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,returned_by); END IF; END IF;
  answer := jsonb_build_object('ownerCompany',owner_company,'ownerRevision',owner_revision,'mayHandOver',may,'viewerName',viewer_name,
    'operation',role_binding->>'operation','now',north_star_internal.booking_now(),'latestState',latest,
    'latest',CASE WHEN latest_id IS NULL OR role_binding->>'operation'<>'return' THEN NULL ELSE jsonb_build_object('bookingId',latest_id,
      'state',latest,'revision',latest_revision,'resourceId',latest_resource,
      'returnedAt',returned_at,'returnedBy',returned_by,'returnedByName',returned_name) END,
    'live',CASE WHEN live_id IS NULL THEN NULL ELSE jsonb_build_object('bookingId',live_id,'state',live_state,
      'kind',live_kind,'revision',live_revision,'resourceId',live_resource,
      'agreed',jsonb_build_object('start',live_start,'end',live_end),
      'handedOverAt',started_at,'handedOverBy',started_by,'handedOverByName',started_name) END);
  RETURN answer;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

ALTER TABLE platform.linked_step_runs DROP CONSTRAINT linked_step_runs_outcome_check;
ALTER TABLE platform.linked_step_runs DROP CONSTRAINT linked_step_runs_check;
ALTER TABLE platform.linked_step_runs ADD CONSTRAINT linked_step_runs_outcome_check
  CHECK (outcome IN ('handedOver','alreadyOut','returned','alreadyReturned'));
ALTER TABLE platform.linked_step_runs ADD CONSTRAINT linked_step_runs_check
  CHECK ((outcome IN ('handedOver','returned')) = (booking_request_key IS NOT NULL));

-- Insert-only, in A's transaction. Who and when come from the booking's own history
-- row, never from the caller: the hand-over row (the booking in use on exactly B) for
-- Hand over, the return row (the booking returned on exactly B) for Return.
CREATE OR REPLACE FUNCTION platform.record_linked_step_run(parent_request_key uuid,step_id text,a_record uuid,a_operation text,
  b_record uuid,booking_id uuid,outcome text,booking_request_key uuid,human_id uuid)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  returning_step boolean := outcome IN ('returned','alreadyReturned');
  acted_at timestamptz; acted_by uuid; BEGIN
  IF nullif(current_setting('north_star.principal_id',true),'') IS NULL OR human_id IS NULL
    THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  SELECT h.effective_at,b.actor_id INTO acted_at,acted_by FROM platform.booking_commitments f
    JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    JOIN platform.booking_history h ON (h.tenant_id,h.environment_id,h.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
    JOIN platform.booking_receipts b ON (b.tenant_id,b.environment_id,b.receipt_id)=(h.tenant_id,h.environment_id,h.receipt_id)
    WHERE (f.tenant_id,f.environment_id,f.booking_id)=(t,e,record_linked_step_run.booking_id)
      AND f.state=CASE WHEN returning_step THEN 'returned' ELSE 'inUse' END
      AND o.record_id=b_record
      AND CASE WHEN returning_step THEN north_star_internal.booking_is_return(h) ELSE north_star_internal.booking_is_handover(h) END
    ORDER BY h.revision DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  INSERT INTO platform.linked_step_runs (tenant_id,environment_id,parent_request_key,step_id,a_record,a_operation,b_record,
      booking_id,outcome,booking_request_key,handed_over_by,handed_over_at,human_id)
    VALUES (t,e,parent_request_key,step_id,a_record,a_operation,b_record,record_linked_step_run.booking_id,outcome,
      booking_request_key,acted_by,acted_at,human_id);
  RETURN jsonb_build_object('handedOverBy',acted_by,'handedOverAt',acted_at); END $$;

-- B's linked lines, for a Hand over or a Return role, under B's own owner read.
CREATE OR REPLACE FUNCTION platform.linked_step_runs_for(r uuid,operation_id text,record_id uuid)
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
  IF role_binding->>'bindingVersion' IS DISTINCT FROM 'booking.fulfilment/v1' OR role_binding->>'operation' IS NULL
    OR role_binding->>'operation' NOT IN ('start','return')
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
    WHERE (l.tenant_id,l.environment_id)=(t,e) AND l.b_record=record_id AND f.slot_id=role_binding->>'slotId'
      AND l.outcome = ANY (CASE WHEN role_binding->>'operation'='return' THEN ARRAY['returned','alreadyReturned']
        ELSE ARRAY['handedOver','alreadyOut'] END);
  RETURN rows;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;
