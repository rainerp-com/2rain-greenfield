-- ROUTES-3B (docs/execution/packets/ROUTES-3B-1.md): the one writer of booking sets learns a fourth act and to leave a role out.
-- 1. All members of a set change their times together, each to its own: same group, same order of locks, each member's own
--    right and stage limit, the free time asked for each with its own old time left out, one receipt.
-- 2. A role of a set may book what a link of the record names. Then nothing else is booked in it, and where the company
--    says so it is left out exactly when that link is empty, read from the locked record.
-- booking_apply_kit is the text of 0141 with the lines marked ROUTES-3B or for changeInterval; a set that says neither has
-- the same facts and pins as before. The list of closed parts is the text of 0404 with two lines more.
-- 3. booking_record_hours, which the application's record reader calls already, also says which booking it is and what it
-- has booked. A person is told none of it but by a reader that asked their rights.
-- No role, permission, grant, table or new function. All of them keep the rights they have.
CREATE OR REPLACE FUNCTION north_star_internal.booking_apply_kit(t uuid,e uuid,r uuid,fence_number bigint,group_op jsonb,key uuid,input jsonb,actor jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  binding jsonb:=group_op->'booking'; command text:=binding->>'operation'; action text:=group_op->>'operationId';
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid;
  catalog jsonb:=north_star_internal.booking_projection(t,e,r,'operationCatalogPayload');
  storage jsonb:=north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  m jsonb; member_op jsonb; slot jsonb; plans jsonb:='[]'; plan jsonb; prepared jsonb:='[]';
  group_id_arg uuid:=CASE WHEN command='hold' THEN gen_random_uuid() ELSE (input->>'groupId')::uuid END;
  d platform.booking_resources; f platform.booking_commitments; o platform.booking_owner_cursors;
  diary_keys uuid[]:='{}'; cursors uuid[]:='{}'; company uuid; group_company uuid; company_set boolean:=false;
  root_found boolean:=false; target_id uuid; owner_id uuid; owner_revision bigint; owner_table text;
  previous_receipt platform.booking_receipts; approval platform.booking_approval_grants;
  policy_version text; decision timestamptz; kit_deadline timestamptz; term record; qty numeric; calendar jsonb;
  exact_set boolean:=binding->>'bindingVersion'='booking.exactSet/v1';
  set_pin jsonb; actual_slots text[]; declared_slots text[]; reviewed jsonb;
  member_count integer; n integer; expected jsonb; inserted platform.booking_commitments;
  classes uuid[]; blocked_units uuid[]; class_focus tstzrange; class_before jsonb;
  link jsonb; named uuid; held platform.booking_commitments; moves jsonb:='[]'; BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  IF jsonb_typeof(input->'members') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'booking.invalidGroup'; END IF;
  member_count:=jsonb_array_length(input->'members');
  IF member_count NOT BETWEEN 2 AND 20 OR group_id_arg IS NULL OR (command='hold' AND input ? 'groupId')
    OR (command NOT IN ('hold','confirm','cancel') AND NOT (exact_set AND command='changeInterval')) THEN RAISE EXCEPTION 'booking.invalidGroup'; END IF;
  FOR m IN SELECT item FROM jsonb_array_elements(input->'members') item
    LEFT JOIN jsonb_array_elements(catalog->'operations') op ON op->>'operationId'=item->>'operationId'
    ORDER BY op#>>'{booking,resourceEntity}',(item->>'resourceId')::uuid,item->>'operationId',item->>'recordId' LOOP
    IF NOT coalesce((binding->'memberOperations') ? (m->>'operationId'),false) THEN RAISE EXCEPTION 'booking.invalidGroup'; END IF;
    SELECT value INTO STRICT member_op FROM jsonb_array_elements(catalog->'operations') WHERE value->>'operationId'=m->>'operationId'
      AND value->>'lifecycle'='active' AND value#>>'{effect,capability,targetId}'='northstar.booking:capability.commitments'
      AND value#>>'{booking,bindingVersion}'='booking.commitment/v1' AND value#>>'{booking,operation}'=command;
    slot:=member_op->'booking'; owner_id:=(m->>'recordId')::uuid;
    IF command='hold' THEN
      target_id:=(m->>'resourceId')::uuid;
    ELSE
      SELECT d1.record_id INTO STRICT target_id FROM platform.booking_commitments c JOIN platform.booking_resources d1 USING(resource_key)
        JOIN platform.booking_owner_cursors o1 USING(owner_key) WHERE (c.tenant_id,c.environment_id,c.group_id,c.booking_id)=(t,e,group_id_arg,(m->>'bookingId')::uuid)
        AND (c.slot_id,d1.entity_id,o1.entity_id,o1.record_id)=(slot->>'slotId',slot->>'resourceEntity',slot->>'ownerEntity',owner_id); END IF;
    d:=north_star_internal.booking_register_resource(t,e,storage,slot,target_id); diary_keys:=array_append(diary_keys,d.resource_key);
    IF d.kind='class' THEN RAISE EXCEPTION 'booking.unsupportedForClass'; END IF;
    plans:=plans||jsonb_build_array(jsonb_build_object('member',m,'binding',slot,'target',target_id,'diary',d.resource_key,
      'permission',member_op->'permissionId','excludedRoles',coalesce(member_op->'excludedRoleKeys','[]'),
      'precondition',member_op->'precondition')); END LOOP;
  diary_keys:=north_star_internal.booking_lock_diaries(diary_keys);
  PERFORM pg_advisory_xact_lock(hashtextextended(t::text||e::text||key::text,0));
  PERFORM north_star_internal.booking_lock_kit_endpoints(t,e,storage,plans);
  policy_version:=platform.lock_current_policy_epoch(t,e)::text;
  IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||policy_version THEN RAISE EXCEPTION 'booking.stalePolicy'; END IF;
  FOR plan IN SELECT value FROM jsonb_array_elements(plans) ORDER BY value#>>'{binding,ownerEntity}',(value#>>'{member,recordId}')::uuid LOOP
    m:=plan->'member'; slot:=plan->'binding'; owner_id:=(m->>'recordId')::uuid;
    SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=(plan->>'diary')::uuid;
    company:=north_star_internal.booking_endpoint(t,e,storage,slot->>'ownerEntity',owner_id,false);
    IF (company_set AND company IS DISTINCT FROM group_company) OR (d.company_id IS NOT NULL AND d.company_id IS DISTINCT FROM company)
      OR north_star_internal.booking_endpoint(t,e,storage,d.entity_id,d.record_id,false) IS DISTINCT FROM d.company_id
      OR (d.kind,d.unit,d.quantity_scale) IS DISTINCT FROM (slot->>'kind',slot->>'unit',(slot->>'scale')::integer)
      THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
    IF (m->>'recordId',slot->>'ownerEntity')=(input->>'recordId',binding->>'ownerEntity') THEN
      IF m->'expectedOwnerRevision' IS DISTINCT FROM input->'expectedOwnerRevision' THEN RAISE EXCEPTION 'booking.staleOwnerRevision'; END IF;
      root_found:=true; END IF;
    group_company:=company; company_set:=true;
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,plan->>'permission',slot->>'ownerEntity',plan->'excludedRoles');
    PERFORM north_star_internal.booking_require_permission(t,e,principal,company,slot->>'ownerReadPermission',slot->>'ownerEntity');
    PERFORM north_star_internal.booking_require_permission(t,e,principal,d.company_id,slot->>'resourceReadPermission',d.entity_id);
    INSERT INTO platform.booking_owner_cursors(tenant_id,environment_id,company_id,entity_id,record_id)
      VALUES(t,e,company,slot->>'ownerEntity',owner_id) ON CONFLICT DO NOTHING;
    SELECT * INTO STRICT o FROM platform.booking_owner_cursors WHERE (tenant_id,environment_id,entity_id,record_id)=(t,e,slot->>'ownerEntity',owner_id)
      AND company_id IS NOT DISTINCT FROM company;
    cursors:=array_append(cursors,o.owner_key); prepared:=prepared||jsonb_build_array(plan||jsonb_build_object('ownerKey',o.owner_key)); END LOOP;
  IF exact_set THEN
    IF group_company IS NULL OR group_company IS DISTINCT FROM (input->>'companyId')::uuid THEN
      RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(prepared) p WHERE
      (p#>>'{binding,ownerEntity}',(p#>>'{member,recordId}')::uuid) IS DISTINCT FROM
      (binding->>'ownerEntity',(input->>'recordId')::uuid)) THEN RAISE EXCEPTION 'booking.invalidGroupOwner'; END IF;
    IF command='hold' THEN
      -- ROUTES-3B: a role that is booked only when its link is filled in may be missing here; that the link is
      -- really empty is read below, after the receipt. What is held is pinned, so later acts want the same roles.
      set_pin:=jsonb_build_object('version',1,'id',binding->>'setId','revision',binding->>'setRevision',
        'ownerEntity',binding->>'ownerEntity','slots',CASE WHEN binding ? 'links' THEN (SELECT jsonb_agg(s.id ORDER BY s.at)
          FROM jsonb_array_elements_text(binding->'slots') WITH ORDINALITY s(id,at)
          WHERE EXISTS (SELECT FROM jsonb_array_elements(prepared) p WHERE p#>>'{binding,slotId}'=s.id)
            OR NOT EXISTS (SELECT FROM jsonb_array_elements(binding->'links') l WHERE l->>'slotId'=s.id AND l->'mayBeEmpty'='true'::jsonb))
          ELSE binding->'slots' END)||CASE WHEN binding ? 'links' THEN jsonb_build_object('links',binding->'links') ELSE '{}'::jsonb END;
    ELSE
      -- Confirm and Cancel verify the set pinned at Hold, even after a release revises the declaration.
      SELECT c.binding->'exactSet' INTO set_pin FROM platform.booking_commitments c
        WHERE (c.tenant_id,c.environment_id,c.group_id)=(t,e,group_id_arg) ORDER BY c.booking_id LIMIT 1; END IF;
    SELECT array_agg(p#>>'{binding,slotId}' ORDER BY p#>>'{binding,slotId}') INTO actual_slots FROM jsonb_array_elements(prepared) p;
    SELECT array_agg(id ORDER BY id) INTO declared_slots FROM jsonb_array_elements_text(set_pin->'slots') id;
    IF actual_slots IS DISTINCT FROM declared_slots THEN RAISE EXCEPTION 'booking.incompleteSlotSet'; END IF;
    IF EXISTS (SELECT FROM jsonb_array_elements(prepared) p WHERE p#>>'{binding,kind}' IS DISTINCT FROM 'unit') THEN
      RAISE EXCEPTION 'booking.invalidGroup'; END IF; END IF;
  IF NOT root_found OR (SELECT count(DISTINCT (p->>'ownerKey',p#>>'{binding,slotId}')) FROM jsonb_array_elements(prepared) p)<>member_count
    THEN RAISE EXCEPTION 'booking.invalidGroup'; END IF;
  PERFORM north_star_internal.booking_require_permission(t,e,principal,group_company,group_op->>'permissionId',binding->>'ownerEntity',coalesce(group_op->'excludedRoleKeys','[]'));
  PERFORM north_star_internal.booking_require_permission(t,e,principal,group_company,binding->>'ownerReadPermission',binding->>'ownerEntity');
  IF group_op->>'confirmation'='humanRequired' OR actor->>'channel'='WORKFLOW' THEN
    SELECT g.* INTO approval FROM platform.booking_approval_grants g WHERE g.grant_id=(actor->>'approvalGrantId')::uuid
      AND (g.tenant_id,g.environment_id,g.principal_id,g.release_id,g.fence,g.operation_id,g.request_key,g.input,g.channel)=
        (t,e,principal,r,fence_number,action,key,booking_apply_kit.input,actor->>'channel') FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'booking.approvalRequired'; END IF;
    actor:=actor||jsonb_build_object('approvingHumanId',approval.human_id); END IF;
  SELECT * INTO previous_receipt FROM platform.booking_receipts WHERE NOT system_expiry AND (tenant_id,environment_id,request_key)=(t,e,key);
  IF FOUND THEN
    IF (previous_receipt.actor_id,previous_receipt.release_id,previous_receipt.operation_id,previous_receipt.input) IS DISTINCT FROM (principal,r,action,input)
      THEN RAISE EXCEPTION 'booking.requestKeyConflict'; END IF;
    RETURN previous_receipt.result; END IF;
  IF approval.consumed THEN RAISE EXCEPTION 'booking.approvalSpent'; END IF;
  IF approval.grant_id IS NOT NULL THEN UPDATE platform.booking_approval_grants SET consumed=true WHERE grant_id=approval.grant_id; END IF;
  PERFORM FROM platform.booking_owner_cursors oc WHERE oc.owner_key=ANY(cursors) OR EXISTS(SELECT FROM platform.booking_commitments b
    WHERE b.resource_key=ANY(diary_keys) AND b.state IN ('hold','confirmed') AND b.owner_key=oc.owner_key) ORDER BY oc.owner_key FOR UPDATE;
  SELECT greatest(north_star_internal.booking_now(),max(decision_floor)) INTO decision FROM platform.booking_resources WHERE resource_key=ANY(diary_keys);
  UPDATE platform.booking_resources SET decision_floor=decision WHERE resource_key=ANY(diary_keys);
  FOR d IN SELECT * FROM platform.booking_resources WHERE resource_key=ANY(diary_keys) ORDER BY resource_key LOOP
    PERFORM north_star_internal.booking_expire(d.resource_key,decision); END LOOP;
  classes:=ARRAY(SELECT resource_key FROM platform.booking_resources WHERE resource_key=ANY(diary_keys) AND kind='class' ORDER BY resource_key);
  /* A failed last member rolls back every proposed change, after committing any independently due history. */ BEGIN
    IF command<>'hold' AND (SELECT count(*) FROM platform.booking_commitments c WHERE
      (c.tenant_id,c.environment_id,c.group_id)=(t,e,group_id_arg))<>member_count THEN RAISE EXCEPTION 'booking.invalidGroup'; END IF;
    IF command<>'hold' THEN
      -- The Hold pin is authoritative: every member carries it, and it names this operation's set and owner.
      -- A loose kit operation has no pin and cannot move an exact set.
      IF (exact_set AND (set_pin->>'id',set_pin->>'ownerEntity') IS DISTINCT FROM (binding->>'setId',binding->>'ownerEntity'))
        OR EXISTS (SELECT FROM platform.booking_commitments c WHERE
        (c.tenant_id,c.environment_id,c.group_id)=(t,e,group_id_arg)
        AND c.binding->'exactSet' IS DISTINCT FROM set_pin) THEN RAISE EXCEPTION 'booking.setRevisionChanged'; END IF;
      IF command='changeInterval' THEN
        FOR plan IN SELECT value FROM jsonb_array_elements(prepared) LOOP
          m:=plan->'member';
          SELECT * INTO held FROM platform.booking_commitments c WHERE (c.tenant_id,c.environment_id,c.group_id,c.booking_id,c.owner_key,c.resource_key,c.revision)=
            (t,e,group_id_arg,(m->>'bookingId')::uuid,(plan->>'ownerKey')::uuid,(plan->>'diary')::uuid,(m->>'bookingRevision')::integer)
            AND c.state IN ('hold','confirmed');
          IF NOT FOUND THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
          -- Each member has a time of its own, by the calendar it was held under.
          SELECT * INTO term FROM north_star_internal.booking_resolve_window(m->'interval',held.calendar,decision,held.agreed_interval);
          IF (lower(term.agreed),upper(term.agreed)) IS DISTINCT FROM
             ((m#>>'{reviewed,start}')::timestamptz,(m#>>'{reviewed,end}')::timestamptz) THEN RAISE EXCEPTION 'booking.calendarChanged'; END IF;
          kit_deadline:=least(kit_deadline,held.deadline,upper(term.occupied));
          class_focus:=range_merge(coalesce(class_focus,held.occupied_interval),range_merge(held.occupied_interval,term.occupied));
          moves:=moves||jsonb_build_array(plan||jsonb_build_object('turn',extract(epoch FROM lower(held.occupied_interval))
            *CASE WHEN lower(term.occupied)>lower(held.occupied_interval) THEN -1 ELSE 1 END)); END LOOP;
        -- Two roles may have the same thing one after the other: what moves later goes last first, so neither meets the
        -- time the other is about to leave.
        SELECT jsonb_agg(value ORDER BY (value->>'turn')::numeric) INTO prepared FROM jsonb_array_elements(moves);
        IF cardinality(classes)>0 THEN
          blocked_units:=north_star_internal.booking_blocked_members(t,e,r,classes);
          class_before:=north_star_internal.booking_class_before(classes,decision,class_focus,blocked_units); END IF; END IF;
    ELSIF exact_set THEN
      SELECT jsonb_build_object('id',v.calendar_id,'version',v.version,'zone',v.time_zone,'boundary',v.business_day_boundary)
        INTO STRICT calendar FROM north_star_internal.business_calendar_at(t,e,group_company,decision) v;
      IF (calendar->>'id',calendar->'version') IS DISTINCT FROM
        (input#>>'{calendar,id}',input#>'{calendar,version}') THEN RAISE EXCEPTION 'booking.calendarChanged'; END IF;
    ELSE
      SELECT jsonb_build_object('id',tenant_id,'zone',time_zone,'boundary',business_day_boundary) INTO STRICT calendar
        FROM platform.inventory_tenant_calendars WHERE tenant_id=t; END IF;
    -- ROUTES-3B: a role books what the record's own link names, and is left out exactly when that link is empty.
    -- The record is locked and read here, never taken from the request. Cancel is never kept back.
    IF exact_set AND command<>'cancel' AND set_pin ? 'links' THEN
      FOR link IN SELECT value FROM jsonb_array_elements(set_pin->'links') LOOP
        SELECT format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
            rel#>>'{relationColumn,physicalName}',ent->>'physicalTableName') INTO STRICT owner_table
          FROM jsonb_array_elements(storage->'relations') rel JOIN jsonb_array_elements(storage->'entities') ent
            ON ent->>'entityId'=rel->>'sourceEntityId'
          WHERE rel->>'relationId'=link->>'relationId' AND rel->>'sourceEntityId'=binding->>'ownerEntity';
        EXECUTE owner_table INTO STRICT named USING t,e,(input->>'recordId')::uuid;
        SELECT (p->>'target')::uuid INTO target_id FROM jsonb_array_elements(prepared) p WHERE p#>>'{binding,slotId}'=link->>'slotId';
        IF named IS NULL AND link->'mayBeEmpty' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'booking.setLinkEmpty'; END IF;
        IF named IS DISTINCT FROM target_id THEN RAISE EXCEPTION 'booking.setLinkDiffers'; END IF; END LOOP; END IF;
    -- Members of a class: compare the class answer before and after the whole kit (Q1).
    IF command='hold' AND cardinality(classes)>0 THEN
      FOR plan IN SELECT value FROM jsonb_array_elements(prepared) LOOP
        SELECT * INTO term FROM north_star_internal.booking_resolve_window(plan->'member'->'interval',calendar,decision,NULL);
        class_focus:=CASE WHEN class_focus IS NULL THEN term.occupied ELSE range_merge(class_focus,term.occupied) END; END LOOP;
      blocked_units:=north_star_internal.booking_blocked_members(t,e,r,classes);
      class_before:=north_star_internal.booking_class_before(classes,decision,class_focus,blocked_units); END IF;
    FOR plan IN SELECT value FROM jsonb_array_elements(prepared) LOOP
      m:=plan->'member'; slot:=plan->'binding';
      SELECT value->>'physicalTableName' INTO STRICT owner_table FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=slot->>'ownerEntity';
      EXECUTE format('SELECT revision FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',owner_table)
        INTO STRICT owner_revision USING t,e,(m->>'recordId')::uuid;
      IF owner_revision IS DISTINCT FROM (m->>'expectedOwnerRevision')::bigint THEN RAISE EXCEPTION 'booking.staleOwnerRevision'; END IF;
      -- BOOKING-SLOT-UI slice 3: each member's own state limit, at its own owner row.
      IF NOT north_star_internal.booking_owner_state_allowed(t,e,storage,slot->>'ownerEntity',command,plan->'precondition',(m->>'recordId')::uuid)
        THEN RAISE EXCEPTION 'booking.ownerStateNotAllowed'; END IF;
      IF command='hold' THEN
        SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=(plan->>'diary')::uuid;
        qty:=(m->>'quantity')::numeric;
        IF qty IS NULL OR qty<=0 OR qty>='Infinity' OR trunc(qty,d.quantity_scale)<>qty OR (d.kind='unit' AND qty<>1) THEN RAISE EXCEPTION 'booking.invalidQuantity'; END IF;
        SELECT * INTO term FROM north_star_internal.booking_resolve_window(m->'interval',calendar,decision,NULL);
        IF exact_set THEN
          reviewed:=m->'reviewed';
          IF (lower(term.agreed),upper(term.agreed)) IS DISTINCT FROM
             ((reviewed->>'start')::timestamptz,(reviewed->>'end')::timestamptz) THEN RAISE EXCEPTION 'booking.calendarChanged'; END IF;
          slot:=slot||jsonb_build_object('exactSet',set_pin); END IF;
        kit_deadline:=least(kit_deadline,upper(term.occupied),decision+make_interval(secs=>(slot->>'holdSeconds')::integer));
        INSERT INTO platform.booking_commitments(tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,
          group_id,group_kind,fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
        VALUES(t,e,(plan->>'ownerKey')::uuid,slot->>'slotId',d.resource_key,d.kind,CASE WHEN d.kind='unit' THEN d.resource_key END,
          group_id_arg,'kit',slot->>'fulfilmentMode',slot,calendar,m->'interval',term.agreed,term.occupied,qty,d.unit,'hold',kit_deadline,1)
          RETURNING * INTO STRICT inserted;
        IF (inserted.tenant_id,inserted.environment_id,inserted.owner_key,inserted.slot_id,inserted.resource_key,inserted.kind,
          inserted.group_id,inserted.group_kind,inserted.fulfilment_mode,inserted.binding,inserted.calendar,inserted.entered_interval,
          inserted.agreed_interval,inserted.occupied_interval,inserted.quantity,inserted.unit,inserted.state,inserted.deadline,inserted.revision)
          IS DISTINCT FROM (t,e,(plan->>'ownerKey')::uuid,slot->>'slotId',d.resource_key,d.kind,group_id_arg,'kit'::text,
          slot->>'fulfilmentMode',slot,calendar,m->'interval',term.agreed,term.occupied,qty,d.unit,'hold'::text,kit_deadline,1)
          OR inserted.assigned_unit_key IS DISTINCT FROM (CASE WHEN d.kind='unit' THEN d.resource_key END)
          THEN RAISE EXCEPTION 'booking.evidenceMismatch'; END IF;
      ELSIF command='changeInterval' THEN
        SELECT * INTO STRICT held FROM platform.booking_commitments c WHERE (c.tenant_id,c.environment_id,c.booking_id)=(t,e,(m->>'bookingId')::uuid);
        SELECT * INTO term FROM north_star_internal.booking_resolve_window(m->'interval',held.calendar,decision,held.agreed_interval);
        SELECT h.after_fact||jsonb_build_object('revision',h.revision+1) INTO expected FROM platform.booking_history h
          WHERE (h.tenant_id,h.environment_id,h.booking_id,h.revision)=(t,e,(m->>'bookingId')::uuid,(m->>'bookingRevision')::integer);
        UPDATE platform.booking_commitments c SET agreed_interval=term.agreed,occupied_interval=term.occupied,entered_interval=m->'interval',
            deadline=kit_deadline,revision=c.revision+1
          WHERE (c.tenant_id,c.environment_id,c.group_id,c.booking_id,c.owner_key,c.resource_key,c.revision)=
            (t,e,group_id_arg,(m->>'bookingId')::uuid,(plan->>'ownerKey')::uuid,(plan->>'diary')::uuid,(m->>'bookingRevision')::integer)
            AND c.state IN ('hold','confirmed') RETURNING * INTO inserted;
        IF NOT FOUND THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
        -- The plan of the thing (its working hours) is written anew by booking_guard_plan, and may have changed since.
        IF (to_jsonb(inserted)-ARRAY['agreed_interval','occupied_interval','entered_interval','deadline'])#-'{binding,resourcePlan}'
            IS DISTINCT FROM (expected-ARRAY['agreed_interval','occupied_interval','entered_interval','deadline'])#-'{binding,resourcePlan}'
          OR (inserted.agreed_interval,inserted.occupied_interval,inserted.entered_interval,inserted.deadline)
            IS DISTINCT FROM (term.agreed,term.occupied,m->'interval',kit_deadline)
          THEN RAISE EXCEPTION 'booking.evidenceMismatch'; END IF;
      ELSE
        SELECT h.after_fact||jsonb_build_object('revision',h.revision+1,'state',CASE command WHEN 'confirm' THEN 'confirmed' ELSE 'cancelled' END)
          INTO expected FROM platform.booking_history h WHERE (h.tenant_id,h.environment_id,h.booking_id,h.revision)=
            (t,e,(m->>'bookingId')::uuid,(m->>'bookingRevision')::integer);
        UPDATE platform.booking_commitments c SET state=CASE command WHEN 'confirm' THEN 'confirmed' ELSE 'cancelled' END,revision=c.revision+1
          WHERE (c.tenant_id,c.environment_id,c.group_id,c.booking_id,c.owner_key,c.resource_key,c.revision)=
            (t,e,group_id_arg,(m->>'bookingId')::uuid,(plan->>'ownerKey')::uuid,(plan->>'diary')::uuid,(m->>'bookingRevision')::integer)
            AND (c.state='hold' OR (command='cancel' AND c.state='confirmed')) RETURNING * INTO inserted;
        IF NOT FOUND THEN RAISE EXCEPTION 'booking.staleRevision'; END IF;
        IF to_jsonb(inserted)#-'{binding,resourcePlan}' IS DISTINCT FROM expected#-'{binding,resourcePlan}' THEN RAISE EXCEPTION 'booking.evidenceMismatch'; END IF; END IF; END LOOP;
    IF command='hold' THEN
      UPDATE platform.booking_commitments c SET deadline=kit_deadline WHERE (c.tenant_id,c.environment_id,c.group_id)=(t,e,group_id_arg);
      GET DIAGNOSTICS n=ROW_COUNT;
      IF n<>member_count OR EXISTS(SELECT FROM platform.booking_commitments c WHERE
        (c.tenant_id,c.environment_id,c.group_id)=(t,e,group_id_arg) AND c.deadline IS DISTINCT FROM kit_deadline)
        THEN RAISE EXCEPTION 'booking.evidenceMismatch'; END IF;
      FOR f IN SELECT * FROM platform.booking_commitments c WHERE (c.tenant_id,c.environment_id,c.group_id)=(t,e,group_id_arg) LOOP
        SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=f.resource_key;
        IF d.kind='pool' THEN PERFORM north_star_internal.booking_check_capacity(d.resource_key); END IF;
        PERFORM north_star_internal.booking_check_remaining(d,decision,f.occupied_interval); END LOOP;
      IF class_before IS NOT NULL THEN PERFORM north_star_internal.booking_class_check(classes,decision,class_focus,blocked_units,class_before); END IF; END IF;
    IF command='changeInterval' THEN
      FOR f IN SELECT * FROM platform.booking_commitments c WHERE (c.tenant_id,c.environment_id,c.group_id)=(t,e,group_id_arg) LOOP
        SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=f.resource_key;
        PERFORM north_star_internal.booking_check_remaining(d,decision,
          tstzrange(greatest(decision,lower(f.occupied_interval)),upper(f.occupied_interval),'[)')); END LOOP;
      IF class_before IS NOT NULL THEN PERFORM north_star_internal.booking_class_check(classes,decision,class_focus,blocked_units,class_before); END IF; END IF;
    RETURN north_star_internal.booking_record_kit(t,e,group_id_arg,r,actor,action,key,input,decision,decision);
  EXCEPTION WHEN exclusion_violation THEN RETURN jsonb_build_object('refused','booking.noLongerAvailable');
    WHEN unique_violation THEN IF SQLERRM LIKE '%booking_live_owner_slot%' THEN RETURN jsonb_build_object('refused','booking.slotOccupied'); ELSE RAISE; END IF;
    WHEN raise_exception THEN IF SQLERRM LIKE 'booking.%' AND SQLERRM<>'booking.evidenceMismatch' THEN RETURN jsonb_build_object('refused',SQLERRM); ELSE RAISE; END IF; END;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END $$;

-- 0292 whole, plus which booking it is, in which set, and what it has booked: the comparison of a trip with its
-- bookings (place-plan-read.ts), asked of many records in one statement. The same login may call it as before.
CREATE OR REPLACE FUNCTION north_star_internal.booking_record_hours(owner_entity text,owner_id uuid,slots text[])
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
  -- `slots` null: every live booking. Else the roles whose hours the record's dates are; there one
  -- that is over and can still be handed over counts too, and is called noShow.
  WITH mine AS (SELECT f,upper(f.agreed_interval)<=north_star_internal.booking_now() AS over
    FROM platform.booking_commitments f JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    WHERE (f.tenant_id,f.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND (o.entity_id,o.record_id)=(owner_entity,owner_id) AND (slots IS NULL OR f.slot_id=ANY(slots)) AND f.parent_id IS NULL
      AND f.binding->>'operation' IS DISTINCT FROM 'recordOutage')
  SELECT coalesce(jsonb_agg(jsonb_build_object('slotId',(f).slot_id,'state',CASE WHEN slots IS NOT NULL AND over AND (f).state='confirmed' THEN 'noShow' ELSE (f).state END,
      'start',lower((f).agreed_interval),'end',upper((f).agreed_interval),
      'bookingId',(f).booking_id,'revision',(f).revision,'groupId',(f).group_id,'setId',(f).binding#>>'{exactSet,id}',
      'resourceId',(SELECT d.record_id FROM platform.booking_resources d WHERE d.resource_key=(f).resource_key)) ORDER BY (f).slot_id,(f).booking_id),'[]'::jsonb)
    FROM mine WHERE (f).state='inUse' OR ((f).state='hold' AND (f).deadline>north_star_internal.booking_now())
      OR ((f).state='confirmed' AND (slots IS NULL OR NOT over))
      OR (slots IS NOT NULL AND over AND north_star_internal.booking_may_go_out_late(f,north_star_internal.booking_now())) $$;

CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      -- BUTTON-ACTS-1: a button that starts an engine's action.
      ('addPopupActionRevision','$.**.kind ? (@ == "engineAction")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      -- RECORD-FOLLOWS-2: two buttons told apart by a choice; dates copied with their time.
      ('declareDocumentGeneration','$.**.mark'),
      ('declareDocumentGeneration','$.**.moments'),
      -- SMALL-GAPS-275: what is still to bill, on one list; a number an action gives.
      ('declareDocumentGeneration','$.**.kind ? (@ == "ready")'),
      ('declareNumbering','$.**.onMoves'),
      -- START-UNDO-1: one yes that calls off all that a press made.
      ('declareDocumentGeneration','$.**.kind ? (@ == "takeBack")'),
      -- LINES-MOVE-1: lines with their hours and held stock on another record.
      ('declareDocumentGeneration','$.**.kind ? (@ == "moveLines")'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      -- WAITING-STOCK-1: lines that get free stock with nobody pressing.
      ('extendLifecycle','$.**.waitsFrom'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('addRatePlanVersion','$.**.within'),
      ('addRatePlanVersion','$.**.rhythm'),
      ('addRatePlanVersion','$.**.closingDay'),
      -- FEE-AT-28-1: a fee charged once, billed with the first bill of its time.
      ('addRatePlanVersion','$.**.orWith'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('bindRatePlan','$.**.rhythm'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- GOING-OUT-1: what goes out only when it is paid, and who lets it go; and after its booked end.
      ('guardMove','$.**.kind ? (@ == "billsPaid")'),
      ('addBookingSlotTasks','$.**.late'),
      -- SMALL-GAPS-275: whom and what a record is agreed for.
      ('guardMove','$.**.kind ? (@ == "linkedActive")'),
      ('guardMove','$.**.kind ? (@ == "linksAgree")'),
      -- JOB-GAPS-276: what an action needs on the record, and the amounts a fill copies.
      ('guardMove','$.**.kind ? (@ == "hasLine")'),
      -- ROUTES-3: an action that waits until a work plan at a place holds.
      ('guardMove','$.**.kind ? (@ == "planHolds")'),
      ('guardMove','$.**.kind ? (@ == "numberGiven")'),
      ('guardMove','$.**.kind ? (@ == "filesGiven")'),
      ('declareLineFill','$.**.amounts'),
      -- SELL-HOME-1: what may be sold or written off, and how its stock leaves.
      ('guardMove','$.**.nobodyHas'),
      ('guardMove','$.**.stockLeaves'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      -- PAPER-NAMES-1: a field of a linked record, printed.
      ('addDocumentTemplateRevision','$.**.via'),
      -- SCAN-1: the code of the record on a paper, and labels.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "code")'),
      ('addDocumentTemplateRevision','$.**.documentKind ? (@ == "label")'),
      ('declareRecordCodes','$.**.camera'),
      -- and a button that a scan starts.
      ('addPopupActionRevision','$.**.scan'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      -- REPORT-OPENS-1: grouped by the record a paper was raised from.
      ('addReportRevision','$.**.raised'),
      ('addReportRevision','$.**.booked'),
      ('addMeasureRevision','$.**.raised'),
      ('addMeasureRevision','$.**.booked'),
      -- ROUTES-3B: a set whose times change, and roles that book what a link names.
      ('declareBookingSet','$.**.times'),
      ('declareBookingSet','$.**.links'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      -- EXCHANGE-ASKS-1: what an exchange asks, and the record it is written down as.
      ('addBookingSlotTasks','$.**.asks'),
      ('addBookingSlotTasks','$.**.placeChanges'),
      -- KIND-COUNT-1: what is booked by its name is asked for by kind too.
      ('addBookingSlotTasks','$.**.byKind'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- BILL-PRICE-1: a bill at another price than its goods came in at.
      ('declareStockCosts','$.**.billPrice'),
      -- PRICE-LIST-ANY-1: a formula over amounts people typed on saved records.
      ('addDerivedValue','$.**.savedRecords'),
      -- BATCH-276: a credit that lowers the account each of its lines was billed to.
      ('declareOpenItem','$.**.eachAccount'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines'),
      -- LOST-UNIT-2: a loss, and what an action does on the day, on another record and back.
      ('addBookingSlotTasks','$.**.losses'),
      ('extendLifecycle','$.**.asks'),
      ('extendLifecycle','$.**.right'),
      ('addLinkedStep','$.**.booked'),
      ('addLinkedStep','$.**.onDay'),
      ('addLinkedStep','$.**.addLine'),
      ('addLinkedStep','$.**.whenNothing'),
      ('addLinkedStep','$.**.undoes'),
      ('addLinkedStep','$.**.above'),
      -- RENT-STOPS-1: that it was collected, both moments put right, and a record that follows the stop.
      ('addBookingSlotTasks','$.**.moments'),
      ('declareFollower','$.**.stopOf'),
      -- FACTS-OF-DATES-1: months, weeks and days between two dates; a condition on a link.
      ('addDerivedValue','$.**.kind ? (@ == "booking")'),
      ('addDerivedValue','$.**.kind ? (@ == "calendarCount")'),
      ('addValidation','$.**.whenThen'),
      ('guardMove','$.**.kind ? (@ == "whenThen")'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "condition")'),
      -- LINES-FOLLOW-1: held and taken stock that follows a changed line; an item chosen later.
      ('extendLifecycle','$.**.linesFollow'),
      ('extendLifecycle','$.**.itemLater'),
      -- STAGE-BILLS-1: an agreed total, what waits, a difference and a deposit that follows.
      ('declareDocumentGeneration','$.**.kind ? (@ == "rules")'),
      -- SMART-LIST-1: a view that compares days, numbers and amounts, a list of its own over an
      -- engine's rows, a changed or taken off view, what is added up, and what a change takes over.
      ('saveListView','$.**.conditions'),
      ('saveListView','$.**.listLabel'),
      ('saveListView','$.**.view'),
      ('saveListView','$.**.off'),
      ('saveListView','$.**.totals'),
      ('saveListView','$.**.written'),
      ('arrangeLayout','$.**.written'),
      -- BOOKS-REPORT-1: a report on what an engine lists.
      ('addReportRevision','$.**.sourceId'),
      -- TICK-ACT-1: a button over the ticked rows of a list.
      ('addPopupActionRevision','$.**.kind ? (@ == "tickedRows")'),
      -- RECORD-PARTS-1: what an engine knows of a record, placed on its page.
      ('addLayoutRevision','$.**.kind ? (@ == "arrangeParts")'),
      ('addLayoutRevision','$.**.kind ? (@ == "placePart")'),
      ('addLayoutRevision','$.**.kind ? (@ == "removePart")'),
      -- IMPORT-BOOKS-1: an import whose rows run a step.
      ('declareFileImport','$.**.step'),
      ('declareBudget','$.**.step'),
      ('declareOpenItemCarryIn','$.**.step')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;
