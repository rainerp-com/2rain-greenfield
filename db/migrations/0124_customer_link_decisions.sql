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
  decided_at timestamptz NOT NULL,
  PRIMARY KEY(tenant_id,environment_id,company_id,decision_id),
  UNIQUE(tenant_id,environment_id,request_key),
  UNIQUE(tenant_id,environment_id,company_id,definition_id,entity_id,record_id,version_id),
  FOREIGN KEY(tenant_id,environment_id,company_id,grant_id) REFERENCES platform.contact_grants,
  FOREIGN KEY(tenant_id,environment_id,company_id,account_id) REFERENCES platform.contact_accounts,
  FOREIGN KEY(tenant_id,environment_id,version_id) REFERENCES platform.document_versions(tenant_id,environment_id,version_id)
);
CREATE TRIGGER contact_decisions_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.contact_decisions
  FOR EACH STATEMENT EXECUTE FUNCTION platform.refuse_staff_audit_change();
ALTER TABLE platform.contact_decisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.contact_decisions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.contact_decisions FROM PUBLIC;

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
-- posting binding, and no workflow trigger that could match its move.
CREATE FUNCTION platform.contact_decision_edge(app jsonb,entity text,operation text)
RETURNS TABLE(state_field text,from_state text,to_state text)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE op jsonb; machine jsonb; move jsonb; BEGIN
  SELECT value INTO op FROM jsonb_array_elements(app->'operations') WHERE value->>'operationId'=operation;
  SELECT value INTO machine FROM jsonb_array_elements(app->'stateMachines')
    WHERE value #>> '{entity,targetId}'=entity AND value->>'lifecycle'='active';
  SELECT value INTO move FROM jsonb_array_elements(machine->'transitions')
    WHERE value->>'transitionId'=op #>> '{effect,transition,targetId}';
  IF op IS NULL OR move IS NULL OR op->>'lifecycle'<>'active' OR op #>> '{effect,kind}'<>'transitionStateEffect'
    OR op ?| ARRAY['booking','changeApproval','stagedChangeWriter','custody','stockBinding','documentPosting']
    OR move ?| ARRAY['approval','argumentFields']
    OR op #>> '{precondition,kind}' IS DISTINCT FROM 'fieldComparisonPredicate'
    OR op #>> '{precondition,operator}' IS DISTINCT FROM 'equals'
    OR op #>> '{precondition,field,targetId}' IS DISTINCT FROM machine #>> '{stateField,fieldId}'
    OR op #>> '{precondition,value,kind}' IS DISTINCT FROM 'textValue'
    OR op #>> '{precondition,value,value}' IS DISTINCT FROM move #>> '{fromState,targetId}'
    OR EXISTS(SELECT FROM jsonb_array_elements(coalesce(app->'formulaRules','[]')) r
      WHERE (r->'boundOperationIds') ? operation)
    OR EXISTS(SELECT FROM jsonb_array_elements(app->'operations') o,
      jsonb_array_elements(coalesce(o #> '{effect,transitions}','[]')) x
      WHERE o->>'lifecycle'='active' AND o #>> '{effect,kind}'='registeredCapabilityEffect'
        AND x->>'targetId'=move->>'transitionId')
    OR EXISTS(SELECT FROM jsonb_array_elements(coalesce(app->'workflows','[]')) w
      WHERE w #>> '{trigger,kind}'='recordTransitioned' AND w #>> '{trigger,recordTypeId}'=entity
        AND w #>> '{trigger,toStateId}'=move #>> '{toState,targetId}'
        AND coalesce(w #>> '{trigger,fromStateId}',move #>> '{fromState,targetId}')=move #>> '{fromState,targetId}')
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

CREATE FUNCTION platform.contact_decide(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid,
  request_key uuid,choice text,reviewed text)
RETURNS TABLE(decision uuid,outcome text,version uuid,digest text,to_state text,decided_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; d platform.contact_decisions;
  v platform.document_versions; link jsonb; storage jsonb; target jsonb; master jsonb; edge record;
  operation text; request bytea; observed timestamptz; moved uuid; event uuid; BEGIN
  IF choice IS NULL OR choice NOT IN ('approve','decline') OR request_key IS NULL OR reviewed IS NULL THEN RETURN; END IF;
  -- The request key comes first, as in the shared idempotent writer.
  PERFORM pg_advisory_xact_lock(hashtextextended('contact-decision:'||t::text||':'||e::text||':'||request_key::text,0));
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN; END IF;
  request:=sha256(convert_to(jsonb_build_array(s.grant_id,s.authentication_id,choice,reviewed)::text,'UTF8'));
  SELECT * INTO d FROM platform.contact_decisions x WHERE (x.tenant_id,x.environment_id,x.request_key)=(t,e,request_key);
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
  PERFORM FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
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
  -- A6: the issued currency, exact amounts and complete source row set, under
  -- the header lock, with revision verification on.
  IF link IS NULL OR reviewed IS DISTINCT FROM g.digest OR edge.to_state IS NULL
    OR platform.document_generated_allowed(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,true) IS DISTINCT FROM true
    OR EXISTS(SELECT FROM platform.contact_decisions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.definition_id,x.entity_id,x.record_id,x.version_id)=
      (t,e,g.company_id,g.definition_id,g.entity_id,g.record_id,g.version_id)) THEN
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  EXECUTE format('UPDATE north_star_module.%I SET %I=$1,%I=%I+1 WHERE tenant_id=$2 AND environment_id=$3 AND %I=$4 AND %I=$5
    AND %I=$6 AND %I IS NULL RETURNING %I',target->>'physicalTableName',
    (SELECT c->>'physicalName' FROM jsonb_array_elements(target->'columns') c WHERE c->>'canonicalFieldId'=edge.state_field),
    target #>> '{optimisticRevision,column}',target #>> '{optimisticRevision,column}',target #>> '{legalEntity,column}',
    target #>> '{recordIdentity,column}',
    (SELECT c->>'physicalName' FROM jsonb_array_elements(target->'columns') c WHERE c->>'canonicalFieldId'=edge.state_field),
    target #>> '{archive,archivedAtColumn}',target #>> '{recordIdentity,column}')
    INTO moved USING edge.to_state,t,e,g.company_id,g.record_id,edge.from_state;
  IF moved IS NULL THEN
    PERFORM platform.contact_grant_event(g,'refuse',g.account_id,s.authentication_id);
    RETURN; END IF;
  event:=platform.contact_grant_event(g,'decide',g.account_id,s.authentication_id);
  INSERT INTO platform.contact_decisions(tenant_id,environment_id,company_id,grant_id,account_id,definition_id,entity_id,record_id,
    version_id,digest,input_digest,outcome,operation_id,from_state,to_state,request_key,request_digest,release_id,fence,
    authentication_id,event_id,decided_at)
    VALUES(t,e,g.company_id,g.grant_id,g.account_id,g.definition_id,g.entity_id,g.record_id,g.version_id,g.digest,
      v.generated_source->>'inputDigest',choice,operation,edge.from_state,edge.to_state,request_key,request,g.release_id,g.fence,
      s.authentication_id,event,observed) RETURNING * INTO d;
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

REVOKE ALL ON FUNCTION platform.contact_decision_edge(jsonb,text,text),
  platform.contact_lock_source_lines(uuid,uuid,jsonb,jsonb,uuid,uuid),
  platform.contact_decide(uuid,uuid,bytea,uuid,uuid,uuid,text,text),
  platform.contact_decision_receipt(uuid,uuid,bytea,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.contact_decide(uuid,uuid,bytea,uuid,uuid,uuid,text,text),
  platform.contact_decision_receipt(uuid,uuid,bytea,uuid,uuid) TO north_star_contact;
