-- X14 Decide (ADR-0081 amendment 2026-12-05). A named, enrolled contact holding
-- a live grant approves or declines the exact issued version through one
-- customer-designated ordinary move. One decision per reviewed version.

ALTER TABLE platform.contact_access_events DROP CONSTRAINT contact_access_events_event_type_check;
ALTER TABLE platform.contact_access_events ADD CONSTRAINT contact_access_events_event_type_check CHECK(event_type IN
  ('enroll-start','enroll','recover','issue','reissue','revoke','redeem','disclose','refuse','decide'));

CREATE TABLE platform.contact_decisions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  decision_id uuid NOT NULL DEFAULT gen_random_uuid(), grant_id uuid NOT NULL, account_id uuid NOT NULL,
  definition_id text NOT NULL, entity_id text NOT NULL, record_id uuid NOT NULL,
  version_id uuid NOT NULL, digest text NOT NULL, input_digest text NOT NULL,
  outcome text NOT NULL CHECK(outcome IN ('approve','decline')), operation_id text NOT NULL,
  from_state text NOT NULL, to_state text NOT NULL CHECK(from_state<>to_state),
  request_key uuid NOT NULL, request_digest bytea NOT NULL CHECK(octet_length(request_digest)=32),
  release_id uuid NOT NULL, fence bigint NOT NULL, authentication_id uuid NOT NULL,
  event_id uuid NOT NULL UNIQUE REFERENCES platform.contact_access_events(event_id),
  decided_at timestamptz NOT NULL, invocation_id uuid NOT NULL UNIQUE,
  PRIMARY KEY(tenant_id,environment_id,company_id,decision_id),
  UNIQUE(tenant_id,environment_id,request_key),
  UNIQUE(tenant_id,environment_id,company_id,definition_id,entity_id,record_id,version_id),
  FOREIGN KEY(tenant_id,environment_id,company_id,grant_id) REFERENCES platform.contact_grants,
  FOREIGN KEY(tenant_id,environment_id,company_id,account_id) REFERENCES platform.contact_accounts,
  FOREIGN KEY(tenant_id,environment_id,version_id) REFERENCES platform.document_versions(tenant_id,environment_id,version_id),
  FOREIGN KEY(tenant_id,environment_id,invocation_id) REFERENCES platform.trust_action_invocations(tenant_id,environment_id,invocation_id)
);
CREATE TRIGGER contact_decisions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.contact_decisions
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();
ALTER TABLE platform.contact_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.contact_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.contact_decisions FROM PUBLIC;

-- The outcome-bound proof (design read, open question 3). Opening a decision
-- issues one single-use challenge per outcome, bound to the contact session,
-- the grant, the issued version and its digest, and that answer. The server
-- keeps only the SHA-256 of each secret; contact_decide consumes the one it is
-- given, under the record lock, in the transaction that moves the record.
CREATE TABLE platform.contact_decision_challenges (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  proof_digest bytea PRIMARY KEY CHECK(octet_length(proof_digest)=32),
  handle_digest bytea NOT NULL CHECK(octet_length(handle_digest)=32),
  grant_id uuid NOT NULL, version_id uuid NOT NULL, digest text NOT NULL,
  answer text NOT NULL CHECK(answer IN ('approve','decline')),
  issued_at timestamptz NOT NULL, expires_at timestamptz NOT NULL, consumed_at timestamptz,
  FOREIGN KEY(tenant_id,environment_id,company_id,grant_id) REFERENCES platform.contact_grants,
  FOREIGN KEY(tenant_id,environment_id,version_id) REFERENCES platform.document_versions(tenant_id,environment_id,version_id),
  CHECK(expires_at>issued_at AND expires_at<=issued_at+interval '15 minutes'),
  CHECK(consumed_at IS NULL OR consumed_at>=issued_at)
);
ALTER TABLE platform.contact_decision_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.contact_decision_challenges FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.contact_decision_challenges FROM PUBLIC;

-- The recipient resolution of 0116, admitting a Decide definition beside View.
CREATE OR REPLACE FUNCTION platform.contact_recipient(t uuid,e uuid,co uuid,definition text,record_key uuid,actor uuid)
RETURNS TABLE(entity text,contact_type text,contact_id uuid,link jsonb,release_id uuid,fence bigint)
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE storage jsonb; target jsonb; recipient jsonb; rel jsonb; BEGIN
  SELECT p.release_id,p.fence INTO release_id,fence FROM platform.active_release_pointers p
    WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(t,e,release_id)->'customerLinks')
    WHERE value->>'definitionId'=definition AND value #>> '{purpose,kind}' IN ('view','decide');
  entity:=link->>'entityId';
  PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true),
    set_config('north_star.principal_id',actor::text,true);
  IF link IS NULL OR NOT EXISTS(SELECT FROM platform.staff_accounts a WHERE
    (a.tenant_id,a.environment_id,a.principal_id)=(t,e,actor) AND a.status='active' FOR SHARE)
    OR NOT platform.document_granted(co::text,'northstar.contacts:permission.issue','northstar.contacts:resource.links')
    OR platform.document_fields(co::text,entity,'view',release_id) IS NULL THEN RETURN; END IF;
  storage:=platform.document_storage(t,e);
  SELECT value INTO target FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=entity
    AND value->>'lifecycle'='active' AND value ? 'legalEntity' AND value->>'storageClass'='dedicatedTable';
  SELECT value INTO rel FROM jsonb_array_elements(storage->'relations') WHERE value->>'relationId'=link->>'contactRelationId'
    AND value->>'sourceEntityId'=entity AND value->>'ownership'='reference';
  contact_type:=rel->>'targetEntityId';
  SELECT value INTO recipient FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId'=contact_type
    AND value->>'lifecycle'='active' AND value->>'storageClass'='dedicatedTable';
  IF target IS NULL OR recipient IS NULL THEN RETURN; END IF;
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2
    AND %I=$3 AND %I=$4 AND %I IS NULL FOR SHARE',rel #>> '{relationColumn,physicalName}',target->>'physicalTableName',
    target #>> '{legalEntity,column}',target #>> '{recordIdentity,column}',target #>> '{archive,archivedAtColumn}')
    INTO contact_id USING t,e,co,record_key;
  IF contact_id IS NULL OR platform.document_record_revision(t,e,storage,contact_type,
    CASE WHEN recipient ? 'legalEntity' THEN co::text ELSE 'shared' END,contact_id,NULL,NULL,true) IS NULL THEN RETURN; END IF;
  RETURN NEXT; END $$;

-- Design read A7, at the writer: the released operation must be an ordinary
-- generic transition of this record type whose only precondition is its prior
-- state, with no staff approval block, review arguments, guard rule, engine or
-- posting binding, no recordTransitioned trigger that could match its move and
-- no conditionOnRecord workflow on the record type (zero workflow starts), and
-- no change approval on the record or its line tables naming the landing state.
-- A parent-scoped child record type is refused: its moves carry parent guards.
-- One clause group per line (the expected-red controls name each).
CREATE FUNCTION platform.contact_decision_edge(app jsonb,entity text,operation text)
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
  THEN RETURN; END IF;
  state_field:=machine #>> '{stateField,fieldId}';
  from_state:=move #>> '{fromState,targetId}';
  to_state:=move #>> '{toState,targetId}';
  RETURN NEXT; END $$;

-- Lock every stored line of each child source FOR SHARE in identity order,
-- archived ones included, before the header. Line writers lock their own row,
-- then the company master, then the header; inserts take the header first.
CREATE FUNCTION platform.contact_lock_source_lines(t uuid,e uuid,storage jsonb,source jsonb,co uuid,record_key uuid)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE q jsonb; rel jsonb; child jsonb; BEGIN
  FOR q IN SELECT value FROM jsonb_array_elements(source->'queries') WHERE value ? 'parentRelationId'
    AND value->>'parentRelationId' IS NOT NULL ORDER BY value->>'parentRelationId' LOOP
    SELECT value INTO rel FROM jsonb_array_elements(storage->'relations')
      WHERE value->>'relationId'=q->>'parentRelationId' AND value->>'ownership'='parentScopedChild';
    SELECT value INTO child FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId'=rel->>'sourceEntityId' AND value->>'storageClass'='dedicatedTable';
    IF child IS NULL OR NOT child ? 'legalEntity' THEN RAISE EXCEPTION 'Unavailable decision source' USING ERRCODE='D0404'; END IF;
    EXECUTE format('SELECT count(*) FROM (SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2
      AND %I=$3 AND %I=$4 ORDER BY %I FOR SHARE) locked',child->>'physicalTableName',
      child #>> '{legalEntity,column}',rel #>> '{relationColumn,physicalName}',child #>> '{recordIdentity,column}')
      USING t,e,co,record_key; END LOOP;
  RETURN; END $$;

-- Issue the two outcome challenges when the contact opens a live decision.
CREATE FUNCTION platform.contact_decision_open(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,
  approve_proof bytea,decline_proof bytea)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; observed timestamptz; BEGIN
  IF approve_proof IS NULL OR decline_proof IS NULL OR approve_proof=decline_proof THEN RETURN false; END IF;
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN false; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at
    OR NOT EXISTS(SELECT FROM jsonb_array_elements(platform.document_app(t,e,g.release_id)->'customerLinks') l
      WHERE l->>'definitionId'=g.definition_id AND l #>> '{purpose,kind}'='decide')
    OR EXISTS(SELECT FROM platform.contact_decisions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.definition_id,x.entity_id,x.record_id,x.version_id)=
      (t,e,g.company_id,g.definition_id,g.entity_id,g.record_id,g.version_id)) THEN RETURN false; END IF;
  INSERT INTO platform.contact_decision_challenges(tenant_id,environment_id,company_id,proof_digest,handle_digest,grant_id,
    version_id,digest,answer,issued_at,expires_at)
    SELECT t,e,g.company_id,p.proof,handle,g.grant_id,g.version_id,g.digest,p.answer,observed,least(s.expires_at,observed+interval '15 minutes')
      FROM (VALUES (approve_proof,'approve'),(decline_proof,'decline')) p(proof,answer);
  RETURN true; END $$;

CREATE FUNCTION platform.contact_decide(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,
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
      (t,e,g.company_id,g.definition_id,g.entity_id,g.record_id,g.version_id)) THEN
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

-- Reload the receipt: the live session and grant only, never another decision.
CREATE FUNCTION platform.contact_decision_receipt(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid)
RETURNS TABLE(decision uuid,outcome text,version uuid,digest text,to_state text,decided_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; observed timestamptz; BEGIN
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN RETURN; END IF;
  RETURN QUERY SELECT d.decision_id,d.outcome,d.version_id,d.digest,d.to_state,d.decided_at FROM platform.contact_decisions d
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.grant_id)=(g.tenant_id,g.environment_id,g.company_id,g.grant_id); END $$;

-- A refused decide with no stored receipt: was it this session's own challenge,
-- used or past its fifteen minutes? Then the page asks the contact to review
-- again; every other refusal stays generic. Reads nothing of any other session.
CREATE FUNCTION platform.contact_decision_challenge_spent(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,proof bytea)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; observed timestamptz; BEGIN
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant OR proof IS NULL THEN RETURN false; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN RETURN false; END IF;
  RETURN EXISTS(SELECT FROM platform.contact_decision_challenges c WHERE c.proof_digest=proof
    AND (c.tenant_id,c.environment_id,c.handle_digest,c.grant_id)=(t,e,handle,g.grant_id)
    AND (c.consumed_at IS NOT NULL OR observed>=c.expires_at)); END $$;

REVOKE ALL ON FUNCTION platform.contact_decision_edge(jsonb,text,text),
  platform.contact_lock_source_lines(uuid,uuid,jsonb,jsonb,uuid,uuid),
  platform.contact_decision_open(uuid,uuid,bytea,uuid,uuid,bytea,bytea),
  platform.contact_decide(uuid,uuid,bytea,uuid,uuid,uuid,text,text,bytea),
  platform.contact_decision_receipt(uuid,uuid,bytea,uuid,uuid),
  platform.contact_decision_challenge_spent(uuid,uuid,bytea,uuid,uuid,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_decision_open(uuid,uuid,bytea,uuid,uuid,bytea,bytea),
  platform.contact_decide(uuid,uuid,bytea,uuid,uuid,uuid,text,text,bytea),
  platform.contact_decision_receipt(uuid,uuid,bytea,uuid,uuid),
  platform.contact_decision_challenge_spent(uuid,uuid,bytea,uuid,uuid,bytea) TO north_star_contact;
