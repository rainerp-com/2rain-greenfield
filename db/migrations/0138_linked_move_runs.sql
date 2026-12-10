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
--    read-back query permission of the move that landed on B, in B's company.
-- 3. platform.contact_decision_edge re-declared (amendment 6, M10): a customer
--    Decide move never carries a linked step (on its transition or its operation
--    effect), so the Decide door cannot move A without the step.

CREATE TABLE platform.linked_move_runs (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  parent_request_key uuid NOT NULL,
  step_id text NOT NULL CHECK (step_id ~ '^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$'),
  a_record uuid NOT NULL,
  a_operation text NOT NULL,
  b_record uuid NOT NULL,
  b_operation text NOT NULL,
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
-- key. The caller is a person's request (principal set); nothing here grants.
CREATE FUNCTION platform.record_linked_move_run(parent_request_key uuid,step_id text,a_record uuid,a_operation text,
  b_record uuid,b_operation text,outcome text,b_change_document_id uuid,human_id uuid)
RETURNS void LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id(); BEGIN
  IF nullif(current_setting('north_star.principal_id',true),'') IS NULL OR human_id IS NULL
    THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  INSERT INTO platform.linked_move_runs (tenant_id,environment_id,parent_request_key,step_id,a_record,a_operation,
      b_record,b_operation,outcome,b_change_document_id,human_id)
    VALUES (t,e,parent_request_key,step_id,a_record,a_operation,b_record,b_operation,outcome,b_change_document_id,human_id); END $$;
REVOKE ALL ON FUNCTION platform.record_linked_move_run(uuid,text,uuid,text,uuid,text,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.record_linked_move_run(uuid,text,uuid,text,uuid,text,text,uuid,uuid) TO north_star_runtime;

-- B's move lines ("Sent out by Sam, from Delivery DW-33 (Complete)"): the runs that
-- landed on B, each shown only when the viewer may read B through the read-back
-- query of the move that landed (its permission, on B's type, in B's company).
-- A refused read shows nothing for that run.
CREATE FUNCTION platform.linked_move_runs_for(r uuid,record_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET timezone='UTC' AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id',true),'')::uuid;
  ops jsonb; queries jsonb; storage jsonb; run platform.linked_move_runs; op jsonb; q jsonb; entity text;
  company uuid; staff text; human text; rows jsonb := '[]'::jsonb; BEGIN
  IF principal IS NULL OR record_id IS NULL THEN RAISE EXCEPTION 'linkedStep.unavailable'; END IF;
  ops := north_star_internal.booking_projection(t,e,r,'operationCatalogPayload');
  queries := north_star_internal.booking_projection(t,e,r,'queryCatalogPayload');
  storage := north_star_internal.booking_projection(t,e,r,'storageTargetPayload');
  FOR run IN SELECT * FROM platform.linked_move_runs l
      WHERE (l.tenant_id,l.environment_id)=(t,e) AND l.b_record=record_id ORDER BY l.created_at,l.parent_request_key
  LOOP
    SELECT value INTO op FROM jsonb_array_elements(ops->'operations')
      WHERE value->>'operationId'=run.b_operation AND value #>> '{effect,kind}'='transitionStateEffect';
    entity := op #>> '{effect,entity,targetId}';
    SELECT value INTO q FROM jsonb_array_elements(queries->'queries')
      WHERE value->>'queryId'=op->>'readBackQueryId' AND value->>'lifecycle'='active' AND value->>'sourceEntityId'=entity;
    CONTINUE WHEN op IS NULL OR q IS NULL; BEGIN
      company := north_star_internal.booking_endpoint(t,e,storage,entity,record_id,false);
      PERFORM north_star_internal.booking_require_permission(t,e,principal,company,q->>'permissionId',entity);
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
