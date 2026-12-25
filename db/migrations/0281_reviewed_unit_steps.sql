-- DELIVER-UNIT-1: a list whose step hands over or takes back a unit that is
-- stock is reviewed as every list is (STEPS-1): the whole list runs in a
-- transaction that can never commit (0105: the marker's deferred fence raises
-- at COMMIT). Its stock needs an approval row, and nobody has said yes yet. One
-- written beforehand by the issuer's own login would stay when the trial is
-- undone, so inside that transaction, and only there, this function writes the
-- row itself, as 0268 does for the booking: it goes back with everything else.
--
-- 0099's body, its only earlier definition, with the block marked
-- DELIVER-UNIT-1. CREATE OR REPLACE keeps the grants: no role may do anything
-- new, and stock that is kept still needs the issuer's approval. What the
-- trial moves comes in a setting of that transaction, because the function's
-- arguments name it by its digest only; the movements are compared with it as
-- ever (`inventory_finish_document`).
CREATE OR REPLACE FUNCTION platform.inventory_lock_document_grant(g uuid,r uuid,f bigint,op text,c uuid,entity text,
  record uuid,revision bigint,digest text,ch text,h uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tried jsonb := nullif(current_setting('north_star.tried_unit_stock',true),'')::jsonb; BEGIN
  -- DELIVER-UNIT-1: a person's own review, in its own rehearsal, without an approval.
  IF tried ? 'custody' AND ch='UI' AND EXISTS (SELECT FROM platform.record_writer_attempts m
      WHERE m.transaction_id=pg_current_xact_id_if_assigned() AND m.mode='rehearsal'
        AND (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid)
        AND m.principal_id=h) THEN
    INSERT INTO platform.inventory_document_grants(grant_id,tenant_id,environment_id,principal_id,human_id,release_id,fence,
      operation_id,company_id,source_entity_id,source_record_id,source_revision,line_digest,channel,reviewed)
      VALUES(g,north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),h,h,r,f,op,c,entity,record,
        revision,digest,ch,tried) ON CONFLICT(grant_id) DO NOTHING; END IF;
  PERFORM FROM platform.inventory_document_grants a WHERE
    (a.grant_id,a.tenant_id,a.environment_id,a.principal_id,a.release_id,a.fence,a.operation_id,a.company_id,
     a.source_entity_id,a.source_record_id,a.source_revision,a.line_digest,a.channel,a.human_id)=
    (g,north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
     nullif(current_setting('north_star.principal_id',true),'')::uuid,r,f,op,c,entity,record,revision,digest,ch,h);
  IF NOT FOUND THEN RAISE EXCEPTION 'inventory.documentApprovalRequired'; END IF;
  IF NOT EXISTS (SELECT FROM platform.inventory_document_grants spent WHERE
    (spent.tenant_id,spent.environment_id,spent.company_id,spent.source_entity_id,spent.source_record_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity,record) AND spent.consumed_at IS NOT NULL)
  THEN PERFORM FROM platform.inventory_document_grants a WHERE a.grant_id=g FOR UPDATE; END IF; END $$;

-- 0139's body, its newest definition, with the block marked DELIVER-UNIT-1 and
-- the key `lapsed` it answers with. Under the same read right; it writes nothing.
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
  started_name text; viewer_name text; lapsed jsonb; BEGIN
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
  -- DELIVER-UNIT-1: the hours are over, nobody was handed anything, and the engine
  -- itself marked it (`booking_finalize_due`): its own Hand over still takes the
  -- real time from there (`booking_fulfil`). One a person marked stays closed.
  IF live_id IS NULL AND role_binding->>'operation'='start' THEN
    SELECT CASE WHEN f.state='noShow' AND f.fulfilment_mode='tracked' AND EXISTS (SELECT FROM platform.booking_history h
          WHERE (h.tenant_id,h.environment_id,h.booking_id,h.revision,h.operation)=(t,e,f.booking_id,f.revision,'markNoShow'))
        THEN jsonb_build_object('bookingId',f.booking_id,'kind',f.kind,'revision',f.revision,'resourceId',d.record_id,
          'agreed',jsonb_build_object('start',lower(f.agreed_interval::tstzrange),'end',upper(f.agreed_interval::tstzrange))) END
      INTO lapsed FROM platform.booking_commitments f
      JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
      JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.resource_key)=(f.tenant_id,f.environment_id,f.resource_key)
      WHERE (f.tenant_id,f.environment_id)=(t,e) AND o.entity_id=role_binding->>'ownerEntity' AND o.record_id=owner_id
        AND f.slot_id=role_binding->>'slotId' AND f.parent_id IS NULL AND f.state<>'cancelled'
      ORDER BY lower(f.agreed_interval::tstzrange) DESC,f.booking_id DESC LIMIT 1; END IF;
  answer := jsonb_build_object('ownerCompany',owner_company,'ownerRevision',owner_revision,'mayHandOver',may,'viewerName',viewer_name,
    'operation',role_binding->>'operation','lapsed',lapsed,'now',north_star_internal.booking_now(),'latestState',latest,
    'latest',CASE WHEN latest_id IS NULL OR role_binding->>'operation'<>'return' THEN NULL ELSE jsonb_build_object('bookingId',latest_id,
      'state',latest,'revision',latest_revision,'resourceId',latest_resource,
      'returnedAt',returned_at,'returnedBy',returned_by,'returnedByName',returned_name) END,
    'live',CASE WHEN live_id IS NULL THEN NULL ELSE jsonb_build_object('bookingId',live_id,'state',live_state,
      'kind',live_kind,'revision',live_revision,'resourceId',live_resource,
      'agreed',jsonb_build_object('start',live_start,'end',live_end),
      'handedOverAt',started_at,'handedOverBy',started_by,'handedOverByName',started_name) END);
  RETURN answer;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;
