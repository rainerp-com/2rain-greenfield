-- HOLD-WRITERS-1 (review H1 of batch 246, owner ruling 1). A customer's
-- Accept or Decline on a link is written by platform.contact_decide (0127),
-- which moves the record with its own UPDATE: it never holds or releases
-- line stock, never checks for a waiting parts slip and never runs a
-- calculation. So the released edge it re-reads may not be a move that a
-- "Lines take stock" binding of the record type names (hold placeMoves,
-- releaseMoves, approvedMoves, takeIn.leaveMoves, reopenMoves), nor a move
-- of a record type with a calculation (logicBlocks use) that reads its state
-- field. Compile (customerDecisionRefusal), apply and the Customize link form
-- refuse the same moves with the same sentence; this is the writer's own
-- re-read, so a release that slipped past them still cannot move the record.
--
-- The one body changed is platform.contact_decision_edge (0127, on main; not
-- edited): replaced whole, two clause groups added before THEN. The
-- signature is unchanged, so its grants and revocations stand.
-- Teaching the door to hold and release stock is a later packet.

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
    -- HOLD-WRITERS-1 (review H1): a move a "Lines take stock" binding of this record type names (places, releases or re-holds the hold, leaves the take steps or reopens the record) is pressed by staff only.
    OR EXISTS(SELECT FROM jsonb_array_elements(app->'operations') o WHERE o->>'lifecycle'='active' AND o #>> '{lineStock,host,entity}'=entity
      AND (coalesce(o #> '{lineStock,host,reopenMoves}','[]') ? operation OR coalesce(o #> '{lineStock,host,hold,placeMoves}','[]') ? operation
        OR coalesce(o #> '{lineStock,host,hold,releaseMoves}','[]') ? operation OR coalesce(o #> '{lineStock,host,hold,approvedMoves}','[]') ? operation
        OR coalesce(o #> '{lineStock,host,takeIn,leaveMoves}','[]') ? operation))
    -- HOLD-WRITERS-1 (review H1): a calculation used on the record type that reads its step runs on a staff press only.
    OR EXISTS(SELECT FROM jsonb_array_elements(coalesce(app->'logicBlocks','[]')) b, jsonb_array_elements(coalesce(b->'uses','[]')) u,
        jsonb_array_elements(coalesce(u->'inputs','[]')) i
      WHERE u->>'entityId'=entity AND i->>'fieldId'=machine #>> '{stateField,fieldId}')
  THEN RETURN; END IF;
  state_field:=machine #>> '{stateField,fieldId}';
  from_state:=move #>> '{fromState,targetId}';
  to_state:=move #>> '{toState,targetId}';
  RETURN NEXT; END $$;
