-- LOST-UNIT-1A: a booked unit that is out is reported lost, and that can be undone.
--
-- One press does everything through the engines that exist: the booking ends by its own Return, the
-- unit leaves stock by the slip of its record, the invoice is issued, all in one transaction
-- (packages/postgres-provider/src/loss-report.ts). This file holds what no engine keeps, and closes
-- the three places where a loss is no ordinary return:
--   1. platform.loss_reports: one row for each report, with what it made. A unit is lost while its
--      row is not undone. Nothing is deleted.
--   2. When it ended. The loss date may lie weeks back, later than the role lets a return be entered.
--      `booking_effective_instant` takes that one instant, in that one transaction, and no other.
--   3. The other half. A unit that left as stock comes back with its return (0221); a lost one goes out
--      of stock instead, from where it stands. `booking_stock_paired` leaves the two events of a report
--      to `loss_report_complete`, which asks at commit for exactly that slip, or for its put-back.
--   4. What a lost unit may not: be booked, confirmed, handed out or taken in exchange, from any door.
--      A booking that stands keeps its unit, dates and stage.
--   5. The undo opens the use again with the engine's own take-back (0293). Its age is asked of the
--      invoice and the slip, which carry the day of the press, never of the loss date.
-- No permission, role, account or table grant. EXECUTE for the runtime login on six functions: begin,
-- made and reopen, which ask the person's own rights, and three that read.

CREATE TABLE platform.loss_reports (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, loss_id uuid NOT NULL, company_id uuid NOT NULL,
  booking_id uuid NOT NULL, owner_entity_id text NOT NULL, owner_record_id uuid NOT NULL,
  unit_entity_id text NOT NULL, unit_record_id uuid NOT NULL, slot_id text NOT NULL,
  lost_on date NOT NULL, ended_at timestamptz NOT NULL, ended_revision integer NOT NULL,
  request_key uuid NOT NULL, release_id uuid NOT NULL, pressed_by uuid NOT NULL,
  pressed_at timestamptz NOT NULL DEFAULT transaction_timestamp(), pressed_xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
  -- What the press made: known when it is done, before the commit.
  invoice_entity_id text, invoice_id uuid, line_id uuid, slip_id uuid, stock_transaction_id uuid,
  undo_key uuid, undone_by uuid, undone_at timestamptz, undone_xact xid8, reopened_revision integer,
  PRIMARY KEY (tenant_id,environment_id,loss_id),
  UNIQUE (tenant_id,environment_id,request_key),
  FOREIGN KEY (tenant_id,environment_id,booking_id) REFERENCES platform.booking_commitments (tenant_id,environment_id,booking_id),
  CHECK ((slip_id IS NULL)=(stock_transaction_id IS NULL) AND (slip_id IS NULL OR line_id IS NOT NULL)),
  CHECK ((undone_at IS NULL)=(undo_key IS NULL) AND (undone_at IS NULL)=(undone_by IS NULL) AND (undone_at IS NULL)=(undone_xact IS NULL)));
CREATE UNIQUE INDEX loss_reports_unit_idx ON platform.loss_reports (tenant_id,environment_id,unit_entity_id,unit_record_id) WHERE undone_at IS NULL;
CREATE INDEX loss_reports_owner_idx ON platform.loss_reports (tenant_id,environment_id,owner_entity_id,owner_record_id);
CREATE INDEX loss_reports_booking_idx ON platform.loss_reports (tenant_id,environment_id,booking_id);
ALTER TABLE platform.loss_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.loss_reports FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.loss_reports FROM PUBLIC;

CREATE FUNCTION north_star_internal.unit_is_lost(t uuid,e uuid,entity text,id uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.loss_reports l WHERE (l.tenant_id,l.environment_id,l.unit_entity_id,l.unit_record_id)=(t,e,entity,id)
    AND l.undone_at IS NULL)
$$;

-- 0059 whole, with the one instant a report of this very transaction ends at.
CREATE OR REPLACE FUNCTION north_star_internal.booking_effective_instant(raw text,decision timestamptz,zone_name text,days integer,reason text)
RETURNS timestamptz LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE instant timestamptz; BEGIN
  IF raw IS NULL THEN RETURN decision; END IF;
  IF raw !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]{1,6})?)?(Z|[+-][0-9]{2}:[0-9]{2})$'
    THEN RAISE EXCEPTION 'booking.invalidEffectiveTime'; END IF;
  instant:=raw::timestamptz;
  IF NOT isfinite(instant) OR instant>decision OR days IS NULL OR days<0 OR
    ((decision AT TIME ZONE zone_name)::date-(instant AT TIME ZONE zone_name)::date>days
      AND NOT EXISTS (SELECT FROM platform.loss_reports l WHERE (l.tenant_id,l.environment_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
        AND l.pressed_xact=pg_current_xact_id_if_assigned() AND l.pressed_at=transaction_timestamp() AND l.ended_at=instant AND l.undone_at IS NULL))
    THEN RAISE EXCEPTION 'booking.effectiveTimeOutsideBound'; END IF;
  IF instant<decision AND nullif(trim(reason),'') IS NULL THEN RAISE EXCEPTION 'booking.backdateReasonRequired'; END IF;
  RETURN instant; END $$;

-- 0131 whole: a lost unit is blocked, for every read of who is free and for the count of a class.
CREATE OR REPLACE FUNCTION north_star_internal.booking_resource_blocked(t uuid,e uuid,r uuid,entity text,id uuid,company uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.unit_is_lost(t,e,entity,id)
    OR north_star_internal.booking_eval_block(t,e,id,company,north_star_internal.booking_block_operand(t,e,r,entity))
$$;
CREATE OR REPLACE FUNCTION north_star_internal.booking_blocked_members(t uuid,e uuid,r uuid,classes uuid[]) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH members AS MATERIALIZED (SELECT d.entity_id,d.record_id,d.company_id,d.resource_key FROM platform.booking_class_members m
    JOIN platform.booking_resources d ON d.resource_key=m.unit_key WHERE m.class_key=ANY(classes)
    AND (d.tenant_id,d.environment_id)=(t,e)),
  operands AS MATERIALIZED (SELECT entity_id,north_star_internal.booking_block_operand(t,e,r,entity_id) AS operand
    FROM (SELECT DISTINCT entity_id FROM members) types)
  SELECT ARRAY(SELECT m.resource_key FROM members m JOIN operands USING (entity_id)
    WHERE north_star_internal.unit_is_lost(t,e,m.entity_id,m.record_id)
      OR (operand IS NOT NULL AND north_star_internal.booking_eval_block(t,e,m.record_id,m.company_id,operand) IS DISTINCT FROM false))
$$;

-- No door books, confirms, hands out or exchanges to a lost unit. What stands may be cancelled, given
-- other dates or another unit, and its clock runs on.
CREATE FUNCTION north_star_internal.loss_guard_booking() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NEW.state NOT IN ('hold','confirmed','inUse') OR (TG_OP='UPDATE' AND NEW.resource_key IS NOT DISTINCT FROM OLD.resource_key
      AND (NEW.state=OLD.state)) THEN RETURN NEW; END IF;
  IF EXISTS (SELECT FROM platform.booking_resources d WHERE d.resource_key IN (NEW.resource_key,NEW.assigned_unit_key)
      AND north_star_internal.unit_is_lost(d.tenant_id,d.environment_id,d.entity_id,d.record_id)) THEN RAISE EXCEPTION 'booking.unitLost'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER booking_unit_lost BEFORE INSERT OR UPDATE ON platform.booking_commitments
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.loss_guard_booking();

-- While its report stands, the use of the booking is not put right or taken back: that is Undo.
CREATE FUNCTION north_star_internal.loss_guard_use() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NEW.evidence_kind IN ('use','assignment') AND EXISTS (SELECT FROM platform.loss_reports l
      WHERE (l.tenant_id,l.environment_id,l.booking_id)=(NEW.tenant_id,NEW.environment_id,NEW.booking_id) AND l.undone_at IS NULL
        AND l.ended_revision<>NEW.booking_revision) THEN RAISE EXCEPTION 'booking.reportedLost'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER booking_use_lost BEFORE INSERT ON platform.booking_use_revisions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.loss_guard_use();

-- Is this booking event the end, or the opening again, of a report?
CREATE FUNCTION north_star_internal.loss_event(h platform.booking_history) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.loss_reports l WHERE (l.tenant_id,l.environment_id,l.booking_id)=(h.tenant_id,h.environment_id,h.booking_id)
    AND h.revision IN (l.ended_revision,l.reopened_revision))
$$;

-- 0293 whole, but for the two events of a report.
CREATE OR REPLACE FUNCTION north_star_internal.booking_stock_paired() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE same boolean:=(NEW.after_fact->>'resource_key') IS NOT DISTINCT FROM (NEW.before_fact->>'resource_key');
  was boolean:=(NEW.before_fact->>'state') IS NOT DISTINCT FROM 'inUse'; now_out boolean:=(NEW.after_fact->>'state') IS NOT DISTINCT FROM 'inUse';
  link text; key text; fixed boolean:=north_star_internal.booking_stock_corrected(NEW); BEGIN
  -- LOST-UNIT-1A: its other half is a slip, or its put-back (loss_report_complete).
  IF north_star_internal.loss_event(NEW) THEN RETURN NULL; END IF;
  IF NOT fixed AND ((was AND now_out AND same) OR NOT (was OR now_out)) THEN RETURN NULL; END IF;
  SELECT north_star_internal.booking_stock_link(NEW.tenant_id,NEW.environment_id,b.release_id,NEW.after_fact->>'slot_id'),b.request_key::text
    INTO link,key FROM platform.booking_receipts b
    WHERE (b.tenant_id,b.environment_id,b.receipt_id)=(NEW.tenant_id,NEW.environment_id,NEW.receipt_id);
  IF fixed THEN
    -- A unit that left before its role was linked to stock has none to correct.
    IF NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
        AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(NEW.tenant_id,NEW.environment_id,NEW.booking_id::text)
        AND a.reviewed#>>'{custody,requestKey}' IS DISTINCT FROM key) THEN
      -- Handed over again, after its role was linked: that one needs its stock.
      IF NOT north_star_internal.booking_is_handover(NEW) THEN RETURN NULL; END IF;
      fixed:=false; END IF; END IF;
  IF fixed THEN
    IF link IS NULL THEN RAISE EXCEPTION 'booking.stockLinkRemoved'; END IF;
    IF NOT north_star_internal.booking_stock_true(NEW.tenant_id,NEW.environment_id,NEW.booking_id) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF;
    IF (was AND now_out AND same) OR NOT (was OR now_out) THEN RETURN NULL; END IF; END IF;
  -- A unit that left before its role was linked to stock has none to bring back.
  IF was AND EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(NEW.tenant_id,NEW.environment_id,NEW.booking_id::text)
      AND north_star_internal.booking_stock_open(a,key)) THEN
    -- The unit left as stock and this release no longer links its role: say that,
    -- not "use Return", which is what the person did.
    IF link IS NULL THEN RAISE EXCEPTION 'booking.stockLinkRemoved'; END IF;
    IF NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
        (NEW.tenant_id,NEW.environment_id,NEW.booking_id::text,'back')
      AND north_star_internal.booking_stock_matches(a,NEW,'back')) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF; END IF;
  IF now_out AND link IS NOT NULL AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
    AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}',a.reviewed#>>'{custody,phase}')=
      (NEW.tenant_id,NEW.environment_id,NEW.booking_id::text,'out')
    AND north_star_internal.booking_stock_matches(a,NEW,'out')) THEN RAISE EXCEPTION 'booking.stockTransferRequired'; END IF;
  RETURN NULL; END $$;
DROP TRIGGER booking_stock_paired ON platform.booking_history;


-- 0088 whole. The use a report ended is opened again beside whatever was booked meanwhile, as it stood:
-- a later booking that waits for the unit was there before the report too.
CREATE OR REPLACE FUNCTION north_star_internal.booking_check_handover(d platform.booking_resources, f platform.booking_commitments,
  decision timestamptz,planned boolean) RETURNS void LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE limit_now numeric; others numeric; reopening boolean; BEGIN
  IF d.kind='class' THEN RETURN; END IF;
  IF d.kind='unit' THEN limit_now:=1;
  ELSE SELECT quantity INTO limit_now FROM platform.booking_pool_capacity WHERE resource_key=d.resource_key
    AND tstzrange(valid_from,valid_to,'[)') @> decision; END IF;
  reopening:=EXISTS (SELECT FROM platform.loss_reports l WHERE (l.tenant_id,l.environment_id,l.booking_id)=(f.tenant_id,f.environment_id,f.booking_id)
    AND l.undone_xact=pg_current_xact_id_if_assigned() AND l.undone_at=transaction_timestamp());
  SELECT coalesce(sum(CASE WHEN b.state='inUse' THEN b.out_quantity ELSE b.quantity END),0) INTO others FROM platform.booking_commitments b
    WHERE b.resource_key=d.resource_key AND b.booking_id<>f.booking_id AND
      ((b.state='inUse' AND (NOT planned OR upper(b.occupied_interval)<=decision)) OR
       (NOT planned AND NOT reopening AND b.state IN ('hold','confirmed') AND NOT (f.occupied_interval @> decision) AND b.occupied_interval @> decision));
  IF others+coalesce(f.out_quantity,f.quantity)>coalesce(limit_now,0) THEN RAISE EXCEPTION 'booking.capacityTaken'; END IF; END $$;

-- What the live design says of one report: who may press it, and the operations it runs.
CREATE FUNCTION north_star_internal.loss_declared(released uuid,owner_type text,slot text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT r->'binding' FROM jsonb_array_elements(north_star_internal.billing_projection(released,'surface-manifest')->'lossReports') r
    WHERE (r#>>'{binding,entityId}',r#>>'{binding,slotId}')=(owner_type,slot)
$$;
-- The role the owner named. Every right is asked by each engine besides.
CREATE FUNCTION north_star_internal.loss_may_press(company uuid,role text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT role IS NULL OR EXISTS (SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
        nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND r.role_key='staff-business:'||role||':'||r.role_id::text
      AND (m.legal_entity_id IS NULL OR m.legal_entity_id=company))
$$;

-- The first act of a press: the day is judged, the unit is the one that is out now, and the row stands
-- before the engine is asked. The booking's diary is locked, so nothing of it moves after this.
CREATE FUNCTION platform.loss_begin(released uuid,key uuid,owner_type text,slot text,booking uuid,expected integer,day date)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; declared jsonb; f platform.booking_commitments;
  d platform.booking_resources; o platform.booking_owner_cursors; ev platform.booking_use_revisions; zone text; at timestamptz; ends timestamptz; id uuid:=gen_random_uuid(); BEGIN
  IF t IS NULL OR e IS NULL OR principal IS NULL OR key IS NULL OR day IS NULL THEN RAISE EXCEPTION 'loss.unavailable'; END IF;
  SELECT c.* INTO f FROM platform.booking_commitments c WHERE (c.tenant_id,c.environment_id,c.booking_id)=(t,e,booking);
  IF NOT FOUND THEN RAISE EXCEPTION 'loss.unavailable'; END IF;
  PERFORM north_star_internal.booking_lock_diaries(ARRAY[f.resource_key]);
  SELECT c.* INTO STRICT f FROM platform.booking_commitments c WHERE (c.tenant_id,c.environment_id,c.booking_id)=(t,e,booking);
  SELECT * INTO STRICT d FROM platform.booking_resources r WHERE r.resource_key=f.resource_key;
  SELECT * INTO STRICT o FROM platform.booking_owner_cursors c WHERE c.owner_key=f.owner_key;
  declared:=north_star_internal.loss_declared(released,owner_type,slot);
  IF declared IS NULL OR (o.entity_id,f.slot_id,f.kind) IS DISTINCT FROM (owner_type,slot,'unit') OR o.company_id IS NULL
    OR d.entity_id<>declared->>'unitEntityId' THEN RAISE EXCEPTION 'loss.unavailable'; END IF;
  IF NOT north_star_internal.loss_may_press(o.company_id,declared->>'roleKey') THEN RAISE EXCEPTION 'loss.notYours'; END IF;
  IF f.group_id IS NOT NULL OR f.parent_id IS NOT NULL THEN RAISE EXCEPTION 'loss.bookedInSet'; END IF;
  IF f.state<>'inUse' THEN RAISE EXCEPTION 'loss.notOut'; END IF;
  IF f.revision IS DISTINCT FROM expected THEN RAISE EXCEPTION 'loss.changed'; END IF;
  -- The stretch of the unit that is out now: after an exchange, from when that one went out.
  SELECT u.* INTO STRICT ev FROM north_star_internal.booking_current_evidence(f) u
    WHERE u.evidence_kind='use' AND NOT u.voided AND u.effective_end IS NULL AND u.resource_key=f.resource_key;
  zone:=f.calendar->>'zone';
  SELECT greatest(north_star_internal.booking_now(),d.decision_floor) INTO at;
  IF day>(at AT TIME ZONE zone)::date THEN RAISE EXCEPTION 'loss.future: %',(at AT TIME ZONE zone)::date; END IF;
  IF day<(ev.effective_start AT TIME ZONE zone)::date THEN RAISE EXCEPTION 'loss.beforeHandOver: %',(ev.effective_start AT TIME ZONE zone)::date; END IF;
  -- The day itself is charged: until its last moment, or until now.
  ends:=date_trunc('milliseconds',least(at,(day+1)::timestamp AT TIME ZONE zone-interval '1 millisecond'));
  IF ends<ev.effective_start THEN ends:=ev.effective_start; END IF;
  INSERT INTO platform.loss_reports (tenant_id,environment_id,loss_id,company_id,booking_id,owner_entity_id,owner_record_id,unit_entity_id,unit_record_id,
      slot_id,lost_on,ended_at,ended_revision,request_key,release_id,pressed_by)
    VALUES (t,e,id,o.company_id,booking,o.entity_id,o.record_id,d.entity_id,d.record_id,slot,day,ends,f.revision+1,key,released,principal);
  RETURN jsonb_build_object('lossId',id,'companyId',o.company_id,'ownerId',o.record_id,'unitId',d.record_id,'endedAt',
    to_char(ends,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'handedOver',to_char(ev.effective_start,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'zone',zone);
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'loss.changed'; END $$;

-- What the press made. Only its own transaction may say so, once.
CREATE FUNCTION platform.loss_made(loss uuid,invoice_type text,invoice uuid,line uuid,slip uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  UPDATE platform.loss_reports l SET (invoice_entity_id,invoice_id,line_id,slip_id,stock_transaction_id)=(invoice_type,invoice,line,slip,
      (SELECT m.transaction_id FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.source_record_id)=(l.tenant_id,l.environment_id,l.company_id,slip) LIMIT 1))
    WHERE (l.tenant_id,l.environment_id,l.loss_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),loss)
      AND l.pressed_xact=pg_current_xact_id() AND l.invoice_id IS NULL AND l.undone_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'loss.unavailable'; END IF; END $$;

-- Undo: the use goes on as if it had not ended, by the engine's own take-back. The person needs the
-- right to return this unit; Void and Put back ask for theirs.
CREATE FUNCTION platform.loss_reopen(released uuid,expected_fence bigint,loss uuid,key uuid,input jsonb,actor jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  principal uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; l platform.loss_reports; op jsonb; storage jsonb; bound jsonb;
  f platform.booking_commitments; was platform.booking_commitments; d platform.booking_resources; o platform.booking_owner_cursors; ev platform.booking_use_revisions;
  approval platform.booking_approval_grants; policy text; decision timestamptz; BEGIN
  IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'booking.requiresReadCommitted'; END IF;
  IF principal IS NULL OR key IS NULL OR (actor->'executionPrincipal'->>'principalId')::uuid IS DISTINCT FROM principal
    OR (actor->>'requestId')::uuid IS DISTINCT FROM nullif(current_setting('north_star.request_id',true),'')::uuid THEN RAISE EXCEPTION 'loss.unavailable'; END IF;
  PERFORM 1 FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'booking.staleRelease'; END IF;
  SELECT r.* INTO l FROM platform.loss_reports r WHERE (r.tenant_id,r.environment_id,r.loss_id)=(t,e,loss);
  IF NOT FOUND THEN RAISE EXCEPTION 'loss.unavailable'; END IF;
  SELECT c.* INTO STRICT f FROM platform.booking_commitments c WHERE (c.tenant_id,c.environment_id,c.booking_id)=(t,e,l.booking_id);
  PERFORM north_star_internal.booking_lock_diaries(ARRAY[f.resource_key]);
  SELECT r.* INTO STRICT l FROM platform.loss_reports r WHERE (r.tenant_id,r.environment_id,r.loss_id)=(t,e,loss) FOR UPDATE;
  IF l.undone_at IS NOT NULL THEN RAISE EXCEPTION 'loss.undone'; END IF;
  storage:=north_star_internal.booking_projection(t,e,released,'storageTargetPayload');
  SELECT v INTO op FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,released,'operationCatalogPayload')->'operations') v
    WHERE v#>>'{booking,slotId}'=l.slot_id AND v#>>'{booking,operation}'='return' AND v->>'lifecycle'='active';
  IF op IS NULL THEN RAISE EXCEPTION 'loss.roleGone'; END IF;
  bound:=op->'booking';
  PERFORM north_star_internal.booking_lock_endpoints(t,e,storage,l.owner_entity_id,l.owner_record_id,l.unit_entity_id,l.unit_record_id);
  IF north_star_internal.booking_endpoint(t,e,storage,l.owner_entity_id,l.owner_record_id,false) IS DISTINCT FROM l.company_id
    THEN RAISE EXCEPTION 'booking.endpointUnavailable'; END IF;
  policy:=platform.lock_current_policy_epoch(t,e)::text;
  IF actor->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||policy THEN RAISE EXCEPTION 'booking.stalePolicy'; END IF;
  PERFORM north_star_internal.booking_require_permission(t,e,principal,l.company_id,op->>'permissionId',l.owner_entity_id,coalesce(op->'excludedRoleKeys','[]'));
  PERFORM north_star_internal.booking_require_permission(t,e,principal,l.company_id,bound->>'ownerReadPermission',l.owner_entity_id);
  PERFORM north_star_internal.booking_require_permission(t,e,principal,(SELECT r.company_id FROM platform.booking_resources r WHERE r.resource_key=f.resource_key),
    bound->>'resourceReadPermission',l.unit_entity_id);
  IF NOT north_star_internal.loss_may_press(l.company_id,north_star_internal.loss_declared(released,l.owner_entity_id,l.slot_id)->>'roleKey') THEN RAISE EXCEPTION 'loss.notYours'; END IF;
  -- The person's one yes, bound to this attempt; in a rehearsal, which cannot commit, there is none yet (0268).
  IF NOT EXISTS (SELECT FROM platform.record_writer_attempts m WHERE m.transaction_id=pg_current_xact_id_if_assigned() AND m.mode='rehearsal'
      AND (m.tenant_id,m.environment_id,m.principal_id)=(t,e,principal)) THEN
    SELECT g.* INTO approval FROM platform.booking_approval_grants g WHERE g.grant_id=(actor->>'approvalGrantId')::uuid
      AND (g.tenant_id,g.environment_id,g.principal_id,g.release_id,g.fence,g.operation_id,g.request_key,g.input,g.channel)=
        (t,e,principal,released,expected_fence,op->>'operationId',key,loss_reopen.input,actor->>'channel') AND NOT g.consumed FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'booking.approvalRequired'; END IF;
    UPDATE platform.booking_approval_grants SET consumed=true WHERE grant_id=approval.grant_id;
    actor:=actor||jsonb_build_object('approvingHumanId',approval.human_id); END IF;
  SELECT * INTO STRICT o FROM platform.booking_owner_cursors c WHERE c.owner_key=f.owner_key FOR UPDATE;
  SELECT * INTO STRICT d FROM platform.booking_resources r WHERE r.resource_key=f.resource_key;
  decision:=greatest(north_star_internal.booking_now(),d.decision_floor);
  UPDATE platform.booking_resources SET decision_floor=decision WHERE resource_key=d.resource_key;
  SELECT c.* INTO STRICT was FROM platform.booking_commitments c WHERE (c.tenant_id,c.environment_id,c.booking_id)=(t,e,l.booking_id);
  SELECT u.* INTO ev FROM north_star_internal.booking_current_evidence(was) u WHERE u.evidence_kind='use' AND NOT u.voided
    AND u.booking_revision=l.ended_revision AND date_trunc('milliseconds',u.effective_end)=l.ended_at;
  IF NOT FOUND OR was.state<>'returned' OR d.record_id<>l.unit_record_id THEN RAISE EXCEPTION 'loss.changed'; END IF;
  UPDATE platform.loss_reports r SET (undo_key,undone_by,undone_at,undone_xact,reopened_revision)=
      (key,principal,transaction_timestamp(),pg_current_xact_id(),was.revision+1)
    WHERE (r.tenant_id,r.environment_id,r.loss_id)=(t,e,loss);
  f:=north_star_internal.booking_fulfil(was,d,d,'correctActuals',jsonb_build_object('evidenceId',ev.evidence_id,'evidenceRevision',ev.revision,
      'takeBack',true,'reason',input->>'reason'),bound||'{"maxCorrectionAgeDays":100000}',decision,decision);
  RETURN north_star_internal.booking_record_change(was,f,released,actor,op->>'operationId',key,input,input->>'reason',decision,decision); END $$;

-- Where the unit of a booking stands as stock: the transfer of the way out of its last unit that no way
-- back closed (0254). Null when it left without its stock, or before its role was linked to it.
CREATE FUNCTION platform.loss_unit_out(booking uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT a.reviewed#>'{lines,0}' FROM platform.booking_commitments b
    JOIN platform.booking_resources d ON d.resource_key=b.resource_key
    JOIN platform.inventory_document_grants a ON a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
      AND (a.tenant_id,a.environment_id,a.company_id,a.source_entity_id,a.source_record_id,a.reviewed#>>'{custody,bookingId}')=
        (b.tenant_id,b.environment_id,d.company_id,d.entity_id,d.record_id,b.booking_id::text)
    WHERE (b.tenant_id,b.environment_id,b.booking_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),booking)
      AND NOT a.reviewed->'custody' @> '{"corrects":"time"}' AND north_star_internal.booking_stock_open(a,'')
    ORDER BY a.attested_at DESC LIMIT 1
$$;

-- At commit a report is whole or it is not there.
CREATE FUNCTION north_star_internal.loss_report_complete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE l platform.loss_reports; f platform.booking_commitments; went jsonb; BEGIN
  SELECT r.* INTO STRICT l FROM platform.loss_reports r WHERE (r.tenant_id,r.environment_id,r.loss_id)=(NEW.tenant_id,NEW.environment_id,NEW.loss_id);
  SELECT c.* INTO STRICT f FROM platform.booking_commitments c WHERE (c.tenant_id,c.environment_id,c.booking_id)=(l.tenant_id,l.environment_id,l.booking_id);
  IF l.undone_at IS NOT NULL THEN
    IF l.undone_xact<>pg_current_xact_id() THEN RETURN NULL; END IF;
    IF (f.state,f.revision) IS DISTINCT FROM ('inUse',l.reopened_revision) THEN RAISE EXCEPTION 'loss.bookingApart'; END IF;
    IF NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE (d.tenant_id,d.environment_id,d.record_id,d.reason_code)=
        (l.tenant_id,l.environment_id,l.invoice_id,'openItem.void')) THEN RAISE EXCEPTION 'loss.invoiceApart'; END IF;
    -- Each piece the slip took is back, at the cents it left at (the stock engine compares those).
    IF l.stock_transaction_id IS NOT NULL AND EXISTS (SELECT FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(l.tenant_id,l.environment_id,l.company_id,l.stock_transaction_id)
          AND m.quantity_delta+coalesce((SELECT sum(b.quantity_delta) FROM platform.inventory_movement_facts b
            WHERE (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.movement_id)),0)<>0)
      THEN RAISE EXCEPTION 'loss.stockApart'; END IF;
    RETURN NULL; END IF;
  IF (f.state,f.revision) IS DISTINCT FROM ('returned',l.ended_revision) OR NOT EXISTS (SELECT FROM platform.booking_history h
      WHERE (h.tenant_id,h.environment_id,h.booking_id,h.revision)=(l.tenant_id,l.environment_id,l.booking_id,l.ended_revision)
        AND north_star_internal.booking_is_return(h) AND date_trunc('milliseconds',h.effective_at)=l.ended_at) THEN RAISE EXCEPTION 'loss.bookingApart'; END IF;
  IF NOT EXISTS (SELECT FROM platform.open_item_post_dispositions d WHERE (d.tenant_id,d.environment_id,d.company_id,d.entity_id,d.record_id,d.reason_code)=
      (l.tenant_id,l.environment_id,l.company_id,l.invoice_entity_id,l.invoice_id,'openItem.issue')) THEN RAISE EXCEPTION 'loss.invoiceApart'; END IF;
  -- The piece leaves from where the hand-over put it.
  went:=platform.loss_unit_out(l.booking_id);
  IF went IS NOT NULL AND l.stock_transaction_id IS NULL THEN RAISE EXCEPTION 'loss.stockApart'; END IF;
  IF l.stock_transaction_id IS NOT NULL AND (SELECT count(*)<>1 OR NOT bool_and(m.effect='issue' AND m.quantity_delta=-1 AND m.source_record_id=l.slip_id
        AND (went IS NULL OR (m.item_id::text,m.location_id::text)=(went->>'itemId',went->>'toLocationId'))) FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(l.tenant_id,l.environment_id,l.company_id,l.stock_transaction_id))
    THEN RAISE EXCEPTION 'loss.stockApart'; END IF;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER loss_report_complete AFTER INSERT OR UPDATE ON platform.loss_reports
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.loss_report_complete();

-- What is told of one record: the reports it stands in as the unit or as the booking record, and the
-- bookings that need another unit, from either side. IDs, dates and stages: whoever shows them asks
-- first whether the person may read each record.
CREATE FUNCTION platform.loss_reports_of(entity text,record uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  WITH at AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e),
  waits AS (SELECT b.booking_id,b.state,b.agreed_interval,b.entered_interval,b.calendar->>'zone' AS zone,o.entity_id,o.record_id,o.company_id,l.unit_entity_id,l.unit_record_id,l.lost_on
    FROM at JOIN platform.loss_reports l ON (l.tenant_id,l.environment_id)=(at.t,at.e) AND l.undone_at IS NULL
    JOIN platform.booking_resources d ON (d.tenant_id,d.environment_id,d.entity_id,d.record_id)=(l.tenant_id,l.environment_id,l.unit_entity_id,l.unit_record_id)
    JOIN platform.booking_commitments b ON d.resource_key IN (b.resource_key,b.assigned_unit_key) AND b.booking_id<>l.booking_id
    JOIN platform.booking_owner_cursors o ON o.owner_key=b.owner_key
    WHERE (b.state='confirmed' OR (b.state='hold' AND b.deadline>north_star_internal.booking_now())
        OR (b.state='noShow' AND upper(b.agreed_interval)>l.ended_at))
      AND ((l.unit_entity_id,l.unit_record_id)=(entity,record) OR (l.owner_entity_id,l.owner_record_id)=(entity,record) OR (o.entity_id,o.record_id)=(entity,record)))
  SELECT jsonb_build_object(
    'reports',coalesce((SELECT jsonb_agg(to_jsonb(l)-'pressed_xact'-'undone_xact'||jsonb_build_object('zone',(SELECT b.calendar->>'zone' FROM platform.booking_commitments b
        WHERE (b.tenant_id,b.environment_id,b.booking_id)=(l.tenant_id,l.environment_id,l.booking_id))) ORDER BY l.pressed_at DESC)
      FROM at JOIN platform.loss_reports l ON (l.tenant_id,l.environment_id)=(at.t,at.e)
      WHERE (l.unit_entity_id,l.unit_record_id)=(entity,record) OR (l.owner_entity_id,l.owner_record_id)=(entity,record)),'[]'),
    'waiting',coalesce((SELECT jsonb_agg(jsonb_build_object('bookingId',w.booking_id,'state',w.state,'entityId',w.entity_id,'recordId',w.record_id,'companyId',w.company_id,
        'unitEntityId',w.unit_entity_id,'unitId',w.unit_record_id,'lostOn',w.lost_on,'from',lower(w.agreed_interval),'to',upper(w.agreed_interval),'zone',w.zone)
      ORDER BY lower(w.agreed_interval),w.booking_id) FROM waits w),'[]'))
$$;

-- How a standing report ended the time of a record, for its charges: a rule that bills to the agreed end
-- stops there, and what is invoiced past it is said as after a correction. Null without one.
CREATE FUNCTION platform.loss_ended(entity text,record uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT jsonb_build_object('bookingId',l.booking_id,'slotId',l.slot_id,'startedAt',to_char(lower(f.agreed_interval),'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'endedAt',to_char(l.ended_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'exchanged',(SELECT count(DISTINCT u.resource_key)>1
        FROM north_star_internal.booking_current_evidence(f) u WHERE u.evidence_kind='use' AND NOT u.voided))
    FROM platform.loss_reports l JOIN platform.booking_commitments f USING (tenant_id,environment_id,booking_id)
    WHERE (l.tenant_id,l.environment_id,l.owner_entity_id,l.owner_record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND l.undone_at IS NULL
    ORDER BY l.ended_at DESC LIMIT 1
$$;

-- Who of the company's signed-in people holds every one of these rights, by name, and which of them the
-- asker lacks: a refusal says who can do it. Only for a person who may press here at all.
CREATE FUNCTION platform.loss_who_may(company uuid,permissions text[],role text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH at AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e,
      nullif(current_setting('north_star.principal_id',true),'')::uuid AS me),
  held AS (SELECT DISTINCT m.principal_id,g.permission_id FROM at JOIN platform.current_policy_memberships m ON (m.tenant_id,m.environment_id)=(at.t,at.e)
      JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=company)
      AND g.permission_id=ANY(permissions)),
  whole AS (SELECT h.principal_id FROM held h GROUP BY 1 HAVING count(*)=cardinality(permissions)),
  named AS (SELECT a.display_name AS name FROM at JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id)=(at.t,at.e) JOIN whole w USING (principal_id)
    WHERE a.status='active' AND a.principal_id<>at.me AND (role IS NULL OR EXISTS (SELECT FROM platform.current_policy_memberships m
        JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=(at.t,at.e,a.principal_id) AND m.revoked_at IS NULL AND r.revoked_at IS NULL
        AND (m.legal_entity_id IS NULL OR m.legal_entity_id=company) AND r.role_key='staff-business:'||role||':'||r.role_id::text))
    ORDER BY 1 LIMIT 5)
  SELECT jsonb_build_object('names',CASE WHEN north_star_internal.loss_may_press(company,role) AND EXISTS (SELECT FROM held h JOIN at ON h.principal_id=at.me)
      THEN (SELECT coalesce(jsonb_agg(n.name),'[]') FROM named n) ELSE '[]' END,
    'lacking',(SELECT coalesce(jsonb_agg(p ORDER BY p),'[]') FROM unnest(permissions) p WHERE NOT EXISTS (SELECT FROM held h JOIN at ON h.principal_id=at.me WHERE h.permission_id=p)))
$$;

REVOKE ALL ON FUNCTION north_star_internal.unit_is_lost(uuid,uuid,text,uuid),north_star_internal.loss_guard_booking(),north_star_internal.loss_guard_use(),
  north_star_internal.loss_event(platform.booking_history),north_star_internal.loss_declared(uuid,text,text),north_star_internal.loss_may_press(uuid,text),
  north_star_internal.loss_report_complete(),
  platform.loss_begin(uuid,uuid,text,text,uuid,integer,date),platform.loss_made(uuid,text,uuid,uuid,uuid),
  platform.loss_reopen(uuid,bigint,uuid,uuid,jsonb,jsonb),platform.loss_unit_out(uuid),platform.loss_reports_of(text,uuid),platform.loss_ended(text,uuid),platform.loss_who_may(uuid,text[],text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.loss_begin(uuid,uuid,text,text,uuid,integer,date),platform.loss_made(uuid,text,uuid,uuid,uuid),
  platform.loss_reopen(uuid,bigint,uuid,uuid,jsonb,jsonb),platform.loss_unit_out(uuid),platform.loss_reports_of(text,uuid),platform.loss_ended(text,uuid),platform.loss_who_may(uuid,text[],text) TO north_star_runtime;
