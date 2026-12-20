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
-- platform.contact_decision_edge (0127, on main; not edited) is replaced
-- whole, two clause groups added before THEN; platform.contact_decide is
-- replaced whole with one clause added (review B1, below), calling the new
-- platform.contact_decision_slip_waits. Signatures are unchanged, so their
-- grants and revocations stand.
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
    -- HOLD-WRITERS-1 (review H1): a move a "Lines take stock" binding of this record type names (places, releases or re-holds the hold, leaves a take step or reopens the record) is pressed by staff only.
    -- A leave move counts only when it starts in a take step (review B1); contact_decision_slip_waits covers a slip waiting elsewhere.
    OR EXISTS(SELECT FROM jsonb_array_elements(app->'operations') o WHERE o->>'lifecycle'='active' AND o #>> '{lineStock,host,entity}'=entity
      AND (coalesce(o #> '{lineStock,host,reopenMoves}','[]') ? operation OR coalesce(o #> '{lineStock,host,hold,placeMoves}','[]') ? operation
        OR coalesce(o #> '{lineStock,host,hold,releaseMoves}','[]') ? operation OR coalesce(o #> '{lineStock,host,hold,approvedMoves}','[]') ? operation
        OR (coalesce(o #> '{lineStock,host,takeIn,leaveMoves}','[]') ? operation
          AND coalesce(o #> '{lineStock,host,takeIn,states}','[]') ? (move #>> '{fromState,targetId}'))))
    -- HOLD-WRITERS-1 (review H1): a calculation used on the record type that reads its step runs on a staff press only.
    OR EXISTS(SELECT FROM jsonb_array_elements(coalesce(app->'logicBlocks','[]')) b, jsonb_array_elements(coalesce(b->'uses','[]')) u,
        jsonb_array_elements(coalesce(u->'inputs','[]')) i
      WHERE u->>'entityId'=entity AND i->>'fieldId'=machine #>> '{stateField,fieldId}')
  THEN RETURN; END IF;
  state_field:=machine #>> '{stateField,fieldId}';
  from_state:=move #>> '{fromState,targetId}';
  to_state:=move #>> '{toState,targetId}';
  RETURN NEXT; END $$;

-- HOLD-WRITERS-1 fix (review B1). The edge above counts a move out of the
-- take steps only when it starts in one: a slip is readied only in a take
-- step and every staff move out of one refuses while it waits. A record can
-- still stand outside the take steps with a slip waiting when the take steps
-- changed under it (a rollback, then "Lines take stock" declared again with
-- other steps), so the door refuses, under its header lock, any move the
-- binding lists as leaving the take steps while a slip or return of this
-- record is Ready, as requireNothingWaiting refuses a staff press. Fails
-- closed: a binding whose slip storage cannot be resolved refuses.
CREATE FUNCTION platform.contact_decision_slip_waits(t uuid,e uuid,app jsonb,storage jsonb,entity text,
  operation text,company uuid,record uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE binding jsonb; doc jsonb; host text; spec jsonb; relation_column text; state_column text; waits boolean; BEGIN
  FOR binding IN SELECT o->'lineStock' FROM jsonb_array_elements(app->'operations') o
    WHERE o->>'lifecycle'='active' AND o #>> '{lineStock,host,entity}'=entity
      AND coalesce(o #> '{lineStock,host,takeIn,leaveMoves}','[]') ? operation LOOP
    FOR doc,host IN SELECT p->'documentPosting',x.host
      FROM (VALUES (binding #>> '{slip,issueOperation}',binding #>> '{slip,host}'),
        (binding #>> '{return,returnOperation}',binding #>> '{return,host}')) x(operation_id,host)
      LEFT JOIN jsonb_array_elements(app->'operations') p ON p->>'operationId'=x.operation_id LOOP
      SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=doc #>> '{header,entity}';
      SELECT r #>> '{relationColumn,physicalName}' INTO relation_column FROM jsonb_array_elements(storage->'relations') r
        WHERE r->>'relationId'=host AND r->>'sourceEntityId'=doc #>> '{header,entity}';
      SELECT c->>'physicalName' INTO state_column FROM jsonb_array_elements(spec->'columns') c
        WHERE c->>'canonicalFieldId'=doc #>> '{state,field}';
      IF spec IS NULL OR relation_column IS NULL OR state_column IS NULL OR doc #>> '{state,from}' IS NULL THEN RETURN true; END IF;
      EXECUTE format('SELECT EXISTS(SELECT FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I::text=$4::text AND %I::text=$5)',
        spec->>'physicalTableName',spec #>> '{legalEntity,column}',relation_column,state_column)
        INTO waits USING t,e,company,record,doc #>> '{state,from}';
      IF waits THEN RETURN true; END IF;
    END LOOP;
  END LOOP;
  RETURN false; END $$;
REVOKE ALL ON FUNCTION platform.contact_decision_slip_waits(uuid,uuid,jsonb,jsonb,text,text,uuid,uuid) FROM PUBLIC;

-- platform.contact_decide (0127, on main; not edited), replaced whole: the
-- body is 0127's except the one clause marked HOLD-WRITERS-1 in the refusal
-- before the proof is consumed. The signature is unchanged, so its owner,
-- SECURITY DEFINER, grants and revocations stand.
CREATE OR REPLACE FUNCTION platform.contact_decide(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,
  retry_key uuid,choice text,reviewed text,proof bytea)
RETURNS TABLE(decision uuid,outcome text,version uuid,digest text,to_state text,decided_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; d platform.contact_decisions;
  v platform.document_versions; link jsonb; storage jsonb; target jsonb; master jsonb; edge record;
  operation text; request bytea; observed timestamptz; moved record; event uuid; used bytea; state_column text;
  policy text; root text; field text; invocation uuid:=gen_random_uuid(); change uuid:=gen_random_uuid();
  domain_event uuid:=gen_random_uuid(); outbox uuid:=gen_random_uuid(); decided uuid:=gen_random_uuid();
  metadata jsonb; event_name text; BEGIN
  IF choice IS NULL OR choice NOT IN ('approve','decline') OR retry_key IS NULL OR reviewed IS NULL
    OR proof IS NULL OR octet_length(proof)<>32 THEN RETURN; END IF;
  -- The request key comes first, as in the shared idempotent writer.
  PERFORM pg_advisory_xact_lock(hashtextextended('contact-decision:'||t::text||':'||e::text||':'||retry_key::text,0));
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN; END IF;
  request:=sha256(convert_to(jsonb_build_array(s.grant_id,s.authentication_id,choice,reviewed,encode(proof,'hex'))::text,'UTF8'));
  SELECT * INTO d FROM platform.contact_decisions x WHERE (x.tenant_id,x.environment_id,x.request_key)=(t,e,retry_key);
  IF FOUND THEN
    -- A stored receipt is returned only after live contact scope and the release fence.
    g:=platform.contact_live_grant(s.grant_id,epoch);
    observed:=platform.staff_observed_time();
    IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at
      OR d.grant_id<>s.grant_id OR d.request_digest<>request THEN RETURN; END IF;
    RETURN QUERY SELECT d.decision_id,d.outcome,d.version_id,d.digest,d.to_state,d.decided_at; RETURN; END IF;
  -- 0116 lock order: issuer, contact account, grant; then pointer, policy and
  -- the record. The lines and company master precede the header, which is
  -- held FOR UPDATE before contact_live_grant re-reads every term.
  SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=s.grant_id;
  PERFORM FROM platform.staff_accounts x WHERE (x.tenant_id,x.environment_id,x.principal_id)=(g.tenant_id,g.environment_id,g.issuer_id) FOR SHARE;
  PERFORM FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=
    (g.tenant_id,g.environment_id,g.company_id,g.account_id) FOR UPDATE;
  PERFORM FROM platform.contact_grants x WHERE x.grant_id=g.grant_id FOR NO KEY UPDATE;
  PERFORM FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  SELECT x.policy_version::text INTO policy FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  SELECT * INTO v FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.owner_scope,x.entity_id,x.record_id,x.version_id,x.digest)=
    (t,e,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest);
  storage:=platform.document_storage(t,e);
  SELECT value INTO target FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=g.entity_id
    AND value->>'lifecycle'='active' AND value ? 'legalEntity' AND value->>'storageClass'='dedicatedTable';
  SELECT value INTO master FROM jsonb_array_elements(storage->'entities') WHERE value ? 'legalEntityMaster';
  IF v.version_id IS NULL OR v.generated_source IS NULL OR target IS NULL OR master IS NULL THEN RETURN; END IF;
  PERFORM platform.contact_lock_source_lines(t,e,storage,v.generated_source,g.company_id,g.record_id);
  EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 FOR SHARE',
    master->>'physicalTableName',master #>> '{recordIdentity,column}') USING t,e,g.company_id;
  EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I=$4 FOR UPDATE',
    target->>'physicalTableName',target #>> '{legalEntity,column}',target #>> '{recordIdentity,column}') USING t,e,g.company_id,g.record_id;
  g:=platform.contact_live_grant(s.grant_id,epoch); -- every term again, under the held locks
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN
    SELECT * INTO g FROM platform.contact_grants x WHERE x.grant_id=s.grant_id;
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(t,e,g.release_id)->'customerLinks')
    WHERE value->>'definitionId'=g.definition_id AND value #>> '{purpose,kind}'='decide';
  operation:=CASE choice WHEN 'approve' THEN link #>> '{purpose,approveOperationId}'
    WHEN 'decline' THEN link #>> '{purpose,declineOperationId}' END;
  SELECT * INTO edge FROM platform.contact_decision_edge(platform.document_app(t,e,g.release_id),g.entity_id,operation);
  state_column:=(SELECT c->>'physicalName' FROM jsonb_array_elements(target->'columns') c WHERE c->>'canonicalFieldId'=edge.state_field);
  -- A6: the issued currency, exact amounts and complete source row set, under
  -- the header lock, with revision verification on.
  IF link IS NULL OR reviewed IS DISTINCT FROM g.digest OR edge.to_state IS NULL OR state_column IS NULL
    OR platform.document_generated_allowed(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,true) IS DISTINCT FROM true
    OR EXISTS(SELECT FROM platform.contact_decisions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.definition_id,x.entity_id,x.record_id,x.version_id)=
      (t,e,g.company_id,g.definition_id,g.entity_id,g.record_id,g.version_id))
    -- HOLD-WRITERS-1 fix (review B1): a slip waiting on this record holds a move out of the take steps, as a staff press is held.
    OR platform.contact_decision_slip_waits(t,e,platform.document_app(t,e,g.release_id),storage,g.entity_id,operation,g.company_id,g.record_id) THEN
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  -- The proof: this session's unused, unexpired challenge for this grant,
  -- version, digest and answer, consumed here and only here.
  UPDATE platform.contact_decision_challenges c SET consumed_at=observed
    WHERE c.proof_digest=proof AND c.consumed_at IS NULL AND observed>=c.issued_at AND observed<c.expires_at
      AND (c.tenant_id,c.environment_id,c.company_id,c.handle_digest,c.grant_id,c.version_id,c.digest)=(t,e,g.company_id,handle,g.grant_id,g.version_id,g.digest)
      AND c.answer=choice
    RETURNING c.proof_digest INTO used;
  IF used IS NULL THEN
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  -- The generic transition writer's statement: prior state and live row pinned in the WHERE.
  EXECUTE format('UPDATE north_star_module.%I SET %I=$5,%I=%I+1 WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I=$4
    AND %I=$6 AND %I IS NULL RETURNING %I AS record,%I AS revision',target->>'physicalTableName',state_column,
    target #>> '{optimisticRevision,column}',target #>> '{optimisticRevision,column}',target #>> '{legalEntity,column}',
    target #>> '{recordIdentity,column}',state_column,target #>> '{archive,archivedAtColumn}',
    target #>> '{recordIdentity,column}',target #>> '{optimisticRevision,column}')
    INTO moved USING t,e,g.company_id,g.record_id,edge.to_state,edge.from_state;
  IF moved.record IS NULL THEN
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  -- What the shared move writer records: the transition occurrence under the
  -- governed-write marker, then one trust receipt (invocation, change
  -- document, domain event, outbox) for this move, by the named contact.
  PERFORM set_config('north_star.creation_action',operation,true),set_config('north_star.request_id',retry_key::text,true);
  PERFORM north_star_internal.record_transitions(target->>'physicalTableName',target #>> '{recordIdentity,column}',state_column,g.entity_id,g.company_id,g.record_id,edge.from_state,edge.to_state);
  SELECT r.content_hash INTO STRICT root FROM platform.tenant_releases r WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,g.release_id);
  field:=regexp_replace(edge.state_field,'[^A-Za-z0-9_.-]','.','g');
  IF length(field)>120 THEN field:='field.'||encode(sha256(convert_to(edge.state_field,'UTF8')),'hex'); END IF;
  metadata:=jsonb_build_object('operationId',jsonb_build_object('classification','INTERNAL','representation','VALUE','value',operation),
    'requestKind',jsonb_build_object('classification','INTERNAL','representation','VALUE','value','contact-decide'));
  event_name:=CASE WHEN operation LIKE '%:operation.%' THEN replace(operation,':operation.',':event.') ELSE operation||'.event' END;
  INSERT INTO platform.trust_action_invocations(tenant_id,environment_id,invocation_id,invocation_version,request_id,action_id,channel,outcome,
    correlation_id,release_id,release_content_hash,execution_principal_kind,execution_principal_id,
    policy_evidence_version,policy_decision,policy_version,policy_evaluator_version,policy_inputs,metadata,change_document_id,domain_event_id,outbox_id,recorded_at)
    VALUES(t,e,invocation,'northstar.action-invocation/v1',retry_key,operation,'UI','SUCCEEDED',decided,g.release_id,root,
      'HUMAN',g.account_id,'northstar.policy-decision-evidence/v1','ALLOW',coalesce(policy,'0'),'northstar.contact-decision/v1',
      metadata,metadata,change,domain_event,outbox,observed);
  INSERT INTO platform.trust_business_change_documents(tenant_id,environment_id,change_document_id,document_version,invocation_id,request_id,action_id,
    correlation_id,release_id,release_content_hash,record_type,record_id,revision,changes,execution_principal_kind,execution_principal_id,
    domain_event_id,outbox_id,recorded_at)
    VALUES(t,e,change,'northstar.business-change-document/v1',invocation,retry_key,operation,decided,g.release_id,root,
      g.entity_id,g.record_id::text,moved.revision,jsonb_build_array(jsonb_build_object('fieldId',field,'classification','INTERNAL',
        'oldState',jsonb_build_object('state','VALUE','representation','VALUE','value',edge.from_state),
        'newState',jsonb_build_object('state','VALUE','representation','VALUE','value',edge.to_state))),
      'HUMAN',g.account_id,domain_event,outbox,observed);
  INSERT INTO platform.trust_domain_events(tenant_id,environment_id,domain_event_id,domain_event_version,invocation_id,change_document_id,request_id,
    action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,payload,outbox_id,occurred_at)
    VALUES(t,e,domain_event,'northstar.trust-domain-event/v1',invocation,change,retry_key,operation,decided,g.release_id,root,
      event_name,'northstar.generic-module-event/v1',metadata,outbox,observed);
  INSERT INTO platform.trust_outbox(tenant_id,environment_id,outbox_id,outbox_version,invocation_id,change_document_id,domain_event_id,request_id,
    action_id,correlation_id,release_id,release_content_hash,event_type,event_schema_version,deduplication_key,recorded_at)
    VALUES(t,e,outbox,'northstar.trust-outbox/v1',invocation,change,domain_event,retry_key,operation,decided,g.release_id,root,
      event_name,'northstar.generic-module-event/v1',concat_ws(':',g.account_id,root,g.release_id,operation,retry_key),observed);
  event:=platform.contact_grant_event(g,'decide',g.account_id,s.authentication_id);
  INSERT INTO platform.contact_decisions(tenant_id,environment_id,company_id,decision_id,grant_id,account_id,definition_id,entity_id,record_id,
    version_id,digest,input_digest,outcome,operation_id,from_state,to_state,request_key,request_digest,release_id,fence,
    authentication_id,event_id,decided_at,invocation_id)
    VALUES(t,e,g.company_id,decided,g.grant_id,g.account_id,g.definition_id,g.entity_id,g.record_id,g.version_id,g.digest,
      v.generated_source->>'inputDigest',choice,operation,edge.from_state,edge.to_state,retry_key,request,g.release_id,g.fence,
      s.authentication_id,event,observed,invocation) RETURNING * INTO d;
  RETURN QUERY SELECT d.decision_id,d.outcome,d.version_id,d.digest,d.to_state,d.decided_at; END $$;
