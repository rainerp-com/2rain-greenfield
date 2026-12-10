-- LINKED-STEP-MOVE slice 1a (docs/design-notes/LINKED-STEP-MOVE.md, Status AMENDED, §7, §8 DB).
--
-- A person's confirmed move on record A also moves record B -- the record A's
-- stored link names -- through B's own declared move, in A's transaction, under
-- the same rules as pressing that move by hand. This migration adds no authority:
-- B's move runs through the generic writer under the module role, its decision
-- is the gateway's, and its evidence is a child accepted invocation written by
-- the trust service's private path. No change to booking_apply, the booking
-- grant table, the attest or platform.linked_step_runs.
--
-- 1. platform.linked_move_runs: the audit join between A's request and B's move,
--    insert-only through platform.record_linked_move_run. A sibling of
--    linked_step_runs (whose booking foreign key and outcome check are booking
--    invariants this packet does not loosen). No who/when for an already-moved B
--    in slice 1a (amendment 16): only the person who confirmed A.
-- 2. platform.linked_move_runs_for: B's lines, read under B's own read -- the
--    read-back query permission of the move that landed on B, in B's company
--    (stored with the run, so B's history survives a release change).
-- 3. platform.contact_decision_edge re-declared (amendment 6, M10): a customer
--    Decide move never carries a linked step (on its transition or its operation
--    effect), so the Decide door cannot move A without the step.

CREATE TABLE platform.linked_move_runs (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  parent_request_key uuid NOT NULL,
  step_id text NOT NULL CHECK (step_id ~ '^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$'),
  release_id uuid NOT NULL,
  a_record uuid NOT NULL,
  a_operation text NOT NULL,
  b_record uuid NOT NULL,
  b_entity text NOT NULL,
  b_operation text NOT NULL,
  b_read_permission text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('moved','alreadyMoved')),
  b_change_document_id uuid,
  human_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,parent_request_key,step_id),
  CHECK ((outcome='moved') = (b_change_document_id IS NOT NULL))
);
CREATE INDEX linked_move_runs_b_idx ON platform.linked_move_runs (tenant_id,environment_id,b_record);
ALTER TABLE platform.linked_move_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.linked_move_runs FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.linked_move_runs FROM PUBLIC;

-- Insert-only, in A's transaction, after B's move (or B's FOR SHARE hold when it
-- was already moved). A second row for the same request and step is refused by the
-- key. Fix round 1 item 5: nothing the caller names is trusted. The person is the
-- request's principal; B, B's record type, B's move and its read-back permission come
-- from the pinned release and A's stored link; A must have moved in this transaction
-- under A's action and B must stand in the move's to-state in A's company; the outcome
-- is `moved` exactly when this transaction recorded B's move under B's own action, and
-- B's change document is then required. At commit (deferred), A's accepted receipt
-- for the request key and B's change document (B's record, B's move, A's correlation)
-- must exist.
CREATE FUNCTION platform.record_linked_move_run(r uuid,parent_request_key uuid,step_id text,a_record uuid,
  a_operation text,b_change_document_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  ops jsonb; storage jsonb; a_op jsonb; step jsonb; b_op jsonb; q jsonb; relation jsonb; a_spec jsonb; b_spec jsonb;
  state_column text; a_company uuid; b_company uuid; b uuid; b_state text; moved boolean; BEGIN
  IF principal IS NULL OR r IS NULL OR parent_request_key IS NULL OR a_record IS NULL
    THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  ops := north_star_internal.booking_projection(t,e,r,'operationCatalogPayload');
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  SELECT value INTO a_op FROM jsonb_array_elements(ops->'operations')
    WHERE value->>'operationId'=a_operation AND value->>'lifecycle'='active'
      AND value #>> '{effect,kind}'='transitionStateEffect';
  SELECT value INTO step FROM jsonb_array_elements(coalesce(a_op #> '{effect,linkedSteps}','[]'))
    WHERE value->>'stepId'=record_linked_move_run.step_id AND value->>'operationKind'='move';
  SELECT value INTO b_op FROM jsonb_array_elements(ops->'operations')
    WHERE value->>'operationId'=step->>'operationId' AND value->>'lifecycle'='active'
      AND value #>> '{effect,kind}'='transitionStateEffect' AND value #>> '{effect,entity,targetId}'=step->>'targetEntityId';
  SELECT value INTO q FROM jsonb_array_elements(north_star_internal.booking_projection(t,e,r,'queryCatalogPayload')->'queries')
    WHERE value->>'queryId'=b_op->>'readBackQueryId' AND value->>'lifecycle'='active'
      AND value->>'sourceEntityId'=step->>'targetEntityId';
  SELECT value INTO relation FROM jsonb_array_elements(storage->'relations')
    WHERE value->>'relationId'=step->>'relationId' AND value->>'sourceEntityId'=a_op #>> '{effect,entity,targetId}'
      AND value->>'targetEntityId'=step->>'targetEntityId';
  SELECT value INTO a_spec FROM jsonb_array_elements(storage->'entities')
    WHERE value->>'entityId'=a_op #>> '{effect,entity,targetId}';
  SELECT value INTO b_spec FROM jsonb_array_elements(storage->'entities')
    WHERE value->>'entityId'=step->>'targetEntityId';
  SELECT value->>'physicalName' INTO state_column FROM jsonb_array_elements(b_spec->'columns')
    WHERE value->>'canonicalFieldId'=b_op #>> '{effect,stateFieldId}';
  IF b_op IS NULL OR q IS NULL OR relation IS NULL OR state_column IS NULL
    OR NOT (a_spec ? 'legalEntity') OR NOT (b_spec ? 'legalEntity')
    THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  -- A's stored link names B; A is live in its company.
  EXECUTE format('SELECT %I,%I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I IS NULL',
      relation #>> '{relationColumn,physicalName}',a_spec #>> '{legalEntity,column}',a_spec->>'physicalTableName',
      a_spec #>> '{recordIdentity,column}',a_spec #>> '{archive,archivedAtColumn}')
    INTO b,a_company USING t,e,a_record;
  -- A moved in this transaction, under A's action.
  IF b IS NULL OR a_company IS NULL OR NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
      WHERE (o.tenant_id,o.environment_id,o.writer_xid,o.action_id,o.kind,o.record_type,o.record_id,o.company_id)
        =(t,e,pg_current_xact_id(),a_operation,'transitioned',a_op #>> '{effect,entity,targetId}',a_record,a_company)
        AND o.to_state=a_op #>> '{effect,toStateId}')
    THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  -- B is live in A's company and stands in the move's to-state.
  EXECUTE format('SELECT %I,%I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I IS NULL',
      b_spec #>> '{legalEntity,column}',state_column,b_spec->>'physicalTableName',
      b_spec #>> '{recordIdentity,column}',b_spec #>> '{archive,archivedAtColumn}')
    INTO b_company,b_state USING t,e,b;
  IF b_company IS DISTINCT FROM a_company OR b_state IS DISTINCT FROM b_op #>> '{effect,toStateId}'
    THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  -- Moved here exactly when this transaction recorded B's move under B's action.
  moved := EXISTS (SELECT FROM platform.record_creation_occurrences o
    WHERE (o.tenant_id,o.environment_id,o.writer_xid,o.action_id,o.kind,o.record_type,o.record_id,o.company_id)
      =(t,e,pg_current_xact_id(),b_op->>'operationId','transitioned',step->>'targetEntityId',b,b_company)
      AND o.from_state=b_op #>> '{effect,fromStateId}' AND o.to_state=b_op #>> '{effect,toStateId}');
  IF moved IS DISTINCT FROM (b_change_document_id IS NOT NULL) THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  INSERT INTO platform.linked_move_runs (tenant_id,environment_id,parent_request_key,step_id,release_id,a_record,a_operation,
      b_record,b_entity,b_operation,b_read_permission,outcome,b_change_document_id,human_id)
    VALUES (t,e,parent_request_key,record_linked_move_run.step_id,r,a_record,a_operation,b,step->>'targetEntityId',
      b_op->>'operationId',q->>'permissionId',CASE WHEN moved THEN 'moved' ELSE 'alreadyMoved' END,
      b_change_document_id,principal); END $$;
REVOKE ALL ON FUNCTION platform.record_linked_move_run(uuid,uuid,text,uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_linked_move_run(uuid,uuid,text,uuid,text,uuid) TO north_star_runtime;

-- At commit: the run is bound to A's accepted request (its receipt, under the same
-- person, release, action and key) and, when moved, to B's change document (B's
-- record, B's move, A's correlation). A row whose request rolled back never exists.
CREATE FUNCTION north_star_internal.linked_move_run_evidence() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE correlation uuid; BEGIN
  SELECT s.correlation_id INTO correlation FROM platform.semantic_operation_receipts s
    WHERE (s.tenant_id,s.environment_id,s.principal_id,s.release_id,s.action_id,s.idempotency_key)
      =(NEW.tenant_id,NEW.environment_id,NEW.human_id,NEW.release_id,NEW.a_operation,NEW.parent_request_key);
  IF correlation IS NULL THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  IF NEW.outcome='moved' AND NOT EXISTS (SELECT FROM platform.trust_business_change_documents d
      WHERE (d.tenant_id,d.environment_id,d.change_document_id)=(NEW.tenant_id,NEW.environment_id,NEW.b_change_document_id)
        AND d.record_id=NEW.b_record::text AND d.record_type=NEW.b_entity AND d.action_id=NEW.b_operation
        AND d.correlation_id=correlation)
    THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  RETURN NULL; END $$;
REVOKE ALL ON FUNCTION north_star_internal.linked_move_run_evidence() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER linked_move_run_evidence AFTER INSERT ON platform.linked_move_runs
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.linked_move_run_evidence();

-- B's move lines ("Sent out by Sam, from Delivery DW-33 (Complete)"): the runs that
-- landed on B, each shown only when the viewer may read B through the read-back
-- query of the move that landed (its permission, on B's type, in B's company).
-- A refused read shows nothing for that run. Fix round 1 item 6: the permission and
-- record type are the run's own (stored when it was recorded), so a later release
-- that renames or retires the move keeps B's history; only B's row is read through
-- the current release's storage.
CREATE FUNCTION platform.linked_move_runs_for(r uuid,record_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  storage jsonb; run platform.linked_move_runs; company uuid; human text; rows jsonb := '[]'::jsonb; BEGIN
  IF principal IS NULL OR record_id IS NULL THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  FOR run IN SELECT * FROM platform.linked_move_runs l
      WHERE (l.tenant_id,l.environment_id)=(t,e) AND l.b_record=record_id ORDER BY l.created_at,l.parent_request_key
  LOOP BEGIN
      company := north_star_internal.booking_endpoint(t,e,storage,run.b_entity,record_id,false);
      PERFORM north_star_internal.booking_require_permission(t,e,principal,company,run.b_read_permission,run.b_entity);
    EXCEPTION WHEN raise_exception OR no_data_found OR too_many_rows THEN CONTINUE; END;
    SELECT display_name INTO human FROM platform.staff_accounts s
      WHERE (s.tenant_id,s.environment_id,s.principal_id)=(t,e,run.human_id);
    rows := rows || jsonb_build_array(jsonb_build_object('stepId',run.step_id,'aRecord',run.a_record,
      'aOperation',run.a_operation,'bRecord',run.b_record,'bOperation',run.b_operation,'outcome',run.outcome,
      'humanId',run.human_id,'humanName',human,'createdAt',run.created_at)); END LOOP;
  RETURN rows; END $$;
REVOKE ALL ON FUNCTION platform.linked_move_runs_for(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.linked_move_runs_for(uuid,uuid) TO north_star_runtime;

-- M10 (amendment 6): 0127's admission, plus: neither the move's transition nor its
-- operation effect carries a linked step. Every other condition is unchanged.
CREATE OR REPLACE FUNCTION platform.contact_decision_edge(app jsonb,entity text,operation text)
RETURNS TABLE(state_field text,from_state text,to_state text)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE op jsonb; machine jsonb; move jsonb; BEGIN
  SELECT value INTO op FROM jsonb_array_elements(app->'operations') WHERE value->>'operationId'=operation;
  SELECT value INTO machine FROM jsonb_array_elements(app->'stateMachines')
    WHERE value #>> '{entity,targetId}'=entity AND value->>'lifecycle'='active';
  SELECT value INTO move FROM jsonb_array_elements(machine->'transitions')
    WHERE value->>'transitionId'=op #>> '{effect,transition,targetId}';
  IF op IS NULL OR move IS NULL OR op->>'lifecycle' IS DISTINCT FROM 'active'
    OR op #>> '{effect,kind}' IS DISTINCT FROM 'transitionStateEffect'
    OR op ?| ARRAY['booking','changeApproval','stagedChangeWriter','custody','stockBinding','documentPosting']
    OR move ?| ARRAY['approval','argumentFields']
    OR move ? 'linkedSteps'
    OR coalesce(op->'effect','{}'::jsonb) ? 'linkedSteps'
    OR op #>> '{precondition,kind}' IS DISTINCT FROM 'fieldComparisonPredicate'
    OR op #>> '{precondition,operator}' IS DISTINCT FROM 'equals'
    OR op #>> '{precondition,field,targetId}' IS DISTINCT FROM machine #>> '{stateField,fieldId}'
    OR op #>> '{precondition,value,kind}' IS DISTINCT FROM 'textValue'
    OR op #>> '{precondition,value,value}' IS DISTINCT FROM move #>> '{fromState,targetId}'
    OR EXISTS(SELECT FROM jsonb_array_elements(coalesce(app->'formulaRules','[]')) r
      WHERE (r->'boundOperationIds') ? operation)
    OR EXISTS(SELECT FROM jsonb_array_elements(coalesce(app->'relations','[]')) r
      WHERE r->>'ownership'='parentScopedChild' AND r #>> '{sourceEntity,targetId}'=entity)
    OR EXISTS(SELECT FROM jsonb_array_elements(app->'operations') o, jsonb_array_elements(coalesce(o #> '{effect,transitions}','[]')) x WHERE o->>'lifecycle'='active' AND o #>> '{effect,kind}'='registeredCapabilityEffect' AND x->>'targetId'=move->>'transitionId')
    OR EXISTS(SELECT FROM jsonb_array_elements(coalesce(app->'workflows','[]')) w WHERE w #>> '{trigger,kind}'='recordTransitioned' AND w #>> '{trigger,recordTypeId}'=entity AND w #>> '{trigger,toStateId}'=move #>> '{toState,targetId}' AND coalesce(w #>> '{trigger,fromStateId}',move #>> '{fromState,targetId}')=move #>> '{fromState,targetId}')
    OR EXISTS(SELECT FROM jsonb_array_elements(coalesce(app->'workflows','[]')) w WHERE w #>> '{trigger,kind}'='conditionOnRecord' AND w #>> '{trigger,recordTypeId}'=entity)
    -- A staff-approved edit of the record or of a line table in the landing state would reprice it on the old decision.
    OR EXISTS(SELECT FROM jsonb_array_elements(app->'operations') o, jsonb_array_elements(coalesce(o #> '{changeApproval,whileIn}','[]')) x
      WHERE o->>'lifecycle'='active' AND x->>'targetId'=move #>> '{toState,targetId}'
        AND (o #>> '{effect,entity,targetId}'=entity OR EXISTS(SELECT FROM jsonb_array_elements(coalesce(app->'relations','[]')) r
          WHERE r->>'ownership'='parentScopedChild' AND r #>> '{targetEntity,targetId}'=entity AND r #>> '{sourceEntity,targetId}'=o #>> '{effect,entity,targetId}')))
  THEN RETURN; END IF;
  state_field:=machine #>> '{stateField,fieldId}';
  from_state:=move #>> '{fromState,targetId}';
  to_state:=move #>> '{toState,targetId}';
  RETURN NEXT; END $$;
REVOKE ALL ON FUNCTION platform.contact_decision_edge(jsonb,text,text) FROM PUBLIC;
