-- SIGNIN-YES-1 (X42 S1): a person's yes, or no, inside a workflow is a passkey
-- decision bound to the exact step shown, used once, and asked again when the
-- step runs. Nothing here is on: the table below is empty, no migration, starter
-- or release writes it, and while it is empty the kind refuses everything. No
-- login gets a new right, and workflow_decide_approval stays revoked (0207).

-- The one switch. Only the installer's own login can write it, naming the ruling.
CREATE TABLE north_star_internal.staff_workflow_decision_openings (
  tenant_id uuid NOT NULL,
  environment_id uuid NOT NULL,
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ruling text NOT NULL CHECK (length(btrim(ruling)) BETWEEN 1 AND 500),
  PRIMARY KEY (tenant_id,environment_id)
);
ALTER TABLE north_star_internal.staff_workflow_decision_openings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON north_star_internal.staff_workflow_decision_openings FROM PUBLIC,north_star_runtime,
  north_star_workflow_worker,north_star_identity,north_star_activation_verifier;

CREATE FUNCTION north_star_internal.workflow_release_projection(t uuid,e uuid,release uuid,family text)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT convert_from(blob.canonical_bytes,'UTF8')::jsonb
    FROM platform.tenant_release_projection_links link
    JOIN platform.tenant_release_chunk_links chunk USING (tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs blob ON blob.content_hash=chunk.chunk_hash AND blob.artifact_kind='projectionChunk'
   WHERE (link.tenant_id,link.environment_id,link.release_id,link.projection_family_id)
     =(t,e,release,'northstar.compiler:projection-family.'||family)
$$;

-- Who may decide this exact step now: one name, or every account when none is
-- given. The switch is asked here, first, so it answers for every use: review,
-- issue, consumption, the count of other people, and the step's own transaction.
-- Whoever may not read the record may not approve a change to it (BATCH-250A).
-- Only creates: a run performs nothing else unattended, so nothing else is signed.
CREATE FUNCTION north_star_internal.staff_workflow_deciders(t uuid,e uuid,release uuid,operation_id text,inputs jsonb,only_person uuid)
RETURNS TABLE (principal_id uuid,active boolean) LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
#variable_conflict use_column
DECLARE operation jsonb; target jsonb; package jsonb; read_permission text; scope record; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.staff_workflow_decision_openings o WHERE (o.tenant_id,o.environment_id)=(t,e))
    THEN RETURN; END IF;
  SELECT o INTO operation FROM jsonb_array_elements(
      north_star_internal.workflow_release_projection(t,e,release,'operation-catalog')->'operations') o
    WHERE o->>'operationId'=operation_id AND o->>'lifecycle'='active' AND o->>'tier'='o0'
      AND o#>>'{effect,kind}'='createRecordEffect';
  SELECT x INTO target FROM jsonb_array_elements(
      north_star_internal.workflow_release_projection(t,e,release,'storage-target')->'entities') x
    WHERE x->>'entityId'=operation#>>'{effect,entity,targetId}';
  SELECT convert_from(v.desired_state,'UTF8')::jsonb INTO package FROM platform.tenant_releases r
    JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
    WHERE (r.tenant_id,r.environment_id,r.release_id)=(t,e,release);
  IF operation IS NULL OR target IS NULL OR package IS NULL THEN RETURN; END IF;
  SELECT * INTO scope FROM platform.workflow_approval_target_scope(t,e,target,operation#>>'{effect,kind}',inputs);
  IF NOT FOUND THEN RETURN; END IF;
  SELECT q#>>'{permission,targetId}' INTO read_permission FROM jsonb_array_elements(package->'queries') q
    WHERE q->>'queryId'=operation->>'readBackQueryId';
  IF read_permission IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT a.principal_id,a.status='active' FROM platform.staff_accounts a
   WHERE (a.tenant_id,a.environment_id)=(t,e) AND (only_person IS NULL OR a.principal_id=only_person)
     -- Counted as 0209 counts the other approvers: active, or re-enrolling.
     AND (a.status='active' OR (a.status='pending' AND (
       EXISTS (SELECT FROM platform.staff_invitations i WHERE (i.tenant_id,i.environment_id,i.principal_id)=(t,e,a.principal_id)
         AND i.kind='recover' AND i.retired_at IS NULL)
       OR EXISTS (SELECT FROM platform.staff_credentials c WHERE (c.tenant_id,c.environment_id,c.principal_id)=(t,e,a.principal_id)))))
     AND NOT north_star_internal.is_not_a_person(t,e,a.principal_id)
     AND NOT north_star_internal.staff_design_review_only(t,a.principal_id)
     AND (SELECT v.eligible FROM platform.release_approver_eligibility_events v WHERE v.tenant_id=t AND v.principal_id=a.principal_id
       ORDER BY v.policy_version DESC LIMIT 1) IS TRUE
     AND EXISTS (SELECT FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,a.principal_id)
        AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
        AND g.permission_id='northstar.runtime:permission.semantic-operation-boundary'
        AND g.resource_id='northstar.runtime:gateway.semantic-operation')
     AND NOT EXISTS (SELECT FROM (VALUES (operation->>'permissionId',true),(read_permission,false)) needed(id,acts)
      WHERE NOT EXISTS (SELECT FROM platform.current_policy_memberships m
        JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
        JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
        JOIN jsonb_array_elements(package->'permissions') permission
          ON permission->>'permissionId'=needed.id AND permission->>'lifecycle'='active'
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,a.principal_id)
          AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
          AND (m.legal_entity_id IS NULL OR m.legal_entity_id=scope.company_id)
          AND g.permission_id=needed.id AND g.resource_id=permission#>>'{resource,targetId}'
          AND NOT (needed.acts AND coalesce(operation->'excludedRoleKeys' ? r.role_key,false)))); END $$;

-- May this one person decide it, with an account that is active now?
CREATE FUNCTION north_star_internal.staff_workflow_decider_holds(t uuid,e uuid,p uuid,release uuid,operation_id text,inputs jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT p IS NOT NULL AND EXISTS (SELECT FROM north_star_internal.staff_workflow_deciders(t,e,release,operation_id,inputs,p) d
    WHERE d.principal_id=p AND d.active)
$$;

-- Whose own entry started this run, from the change documents, never from what
-- the worker wrote. A run started by another run leads back to that run's entry.
CREATE FUNCTION north_star_internal.staff_workflow_starters(t uuid,e uuid,run uuid)
RETURNS SETOF uuid LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH RECURSIVE entry(run_id,depth) AS (
    SELECT run,0
    UNION
    SELECT x.run_id,entry.depth+1 FROM entry
      JOIN platform.workflow_runs r ON (r.tenant_id,r.environment_id,r.run_id)=(t,e,entry.run_id)
      JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
      JOIN platform.semantic_operation_receipts made ON (made.tenant_id,made.environment_id,made.domain_event_id)=(t,e,i.event_id)
      JOIN platform.workflow_effect_outbox x ON (x.tenant_id,x.environment_id,x.idempotency_key)=(t,e,made.idempotency_key)
     WHERE entry.depth<8
  )
  SELECT DISTINCT person.id FROM entry
    JOIN platform.workflow_runs r ON (r.tenant_id,r.environment_id,r.run_id)=(t,e,entry.run_id)
    JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    JOIN platform.trust_business_change_documents c ON (c.tenant_id,c.environment_id,c.domain_event_id)=(t,e,i.event_id)
    CROSS JOIN LATERAL unnest(ARRAY[c.execution_principal_id,c.initiating_human_id,c.delegating_principal_id]) person(id)
   WHERE person.id IS NOT NULL
$$;

-- The step a run waits on, as the person sees it and signs it. The worklist
-- proves the plan against its journal, source, release and definition.
CREATE FUNCTION north_star_internal.staff_workflow_target(t uuid,e uuid,p uuid,company uuid,kind text,outcome text,target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE caller text := coalesce(current_setting('north_star.principal_id',true),''); waiting record; plan jsonb; facts jsonb; own boolean; BEGIN
  PERFORM 1 FROM platform.workflow_runs WHERE tenant_id=t AND environment_id=e AND run_id=target FOR UPDATE;
  PERFORM set_config('north_star.principal_id',p::text,true);
  SELECT * INTO waiting FROM platform.workflow_approval_worklist(target) w ORDER BY w.cursor LIMIT 1;
  PERFORM set_config('north_star.principal_id',caller,true);
  IF waiting.run_id IS NULL THEN RETURN NULL; END IF;
  plan := convert_from(waiting.plan,'UTF8')::jsonb;
  IF plan->>'companyId' IS DISTINCT FROM company::text OR NOT north_star_internal.staff_workflow_decider_holds(
      t,e,p,(plan->>'releaseId')::uuid,plan#>>'{request,operationId}',plan#>'{request,input}') THEN RETURN NULL; END IF;
  own := EXISTS (SELECT FROM north_star_internal.staff_workflow_starters(t,e,target) s WHERE s=p);
  -- The owner's rule of 2026-12-20: one's own entry only while nobody else can say
  -- yes. Other accounts are locked, so one changing now is waited for (0209).
  IF own AND outcome='approve' THEN
    PERFORM 1 FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id)=(t,e) AND a.principal_id<>p
      ORDER BY a.principal_id FOR SHARE;
    IF EXISTS (SELECT FROM north_star_internal.staff_workflow_deciders(t,e,(plan->>'releaseId')::uuid,
        plan#>>'{request,operationId}',plan#>'{request,input}',NULL) d WHERE d.principal_id<>p)
      THEN RAISE EXCEPTION 'decision requires a separate approver' USING DETAIL='another approver can now decide',
        HINT='your own entry started this step, and someone else can approve it; ask them to decide it on Decisions'; END IF; END IF;
  SELECT jsonb_build_object('label',plan#>>'{request,summary}','action','Create '||coalesce((SELECT x->>'label' FROM jsonb_array_elements(package->'entities') x
          WHERE x->>'entityId'=operation#>>'{effect,entity,targetId}'),operation->>'operationId'),
      'figures',(SELECT coalesce(jsonb_agg(jsonb_build_object('label',coalesce(f->>'label',v.key),'value',v.value)
          ORDER BY (f->>'orderKey')::numeric,v.key),'[]'::jsonb)
        FROM jsonb_each(CASE WHEN jsonb_typeof(plan#>'{request,input,values}')='object' THEN plan#>'{request,input,values}' ELSE '{}' END) v
        LEFT JOIN jsonb_array_elements(package->'fields') f ON f->>'fieldId'=v.key),
      'operation',plan#>>'{request,operationId}','input',plan#>'{request,input}','workflow',run.workflow_id,'run',run.run_id,
      'instance',run.instance_id,'occurrence',source.event_id,'record',source.trigger_record_id,'startedByYou',own,'cursor',waiting.cursor,
      'company',company,'release',run.release_id,'root',run.release_root,'pointer',run.pointer_id,
      'fence',run.execution_fence::text,'planDigest',waiting.plan_digest)
    INTO facts
    FROM platform.workflow_runs run JOIN platform.workflow_instances source USING (tenant_id,environment_id,instance_id,workflow_id)
    JOIN platform.tenant_releases release USING (tenant_id,environment_id,release_id)
    JOIN platform.app_package_revisions revision ON (revision.tenant_id,revision.revision_id)=(release.tenant_id,release.app_package_revision_id)
    CROSS JOIN LATERAL (SELECT convert_from(revision.desired_state,'UTF8')::jsonb AS package) body
    CROSS JOIN LATERAL (SELECT o AS operation FROM jsonb_array_elements(
      north_star_internal.workflow_release_projection(t,e,run.release_id,'operation-catalog')->'operations') o
      WHERE o->>'operationId'=plan#>>'{request,operationId}') step
    WHERE (run.tenant_id,run.environment_id,run.run_id)=(t,e,target);
  RETURN facts; END $$;

-- The old door, opened only from here and only for a consumed proof.
CREATE FUNCTION north_star_internal.staff_consume_workflow(proof platform.staff_decision_proofs,facts jsonb)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE step jsonb := facts#>'{targets,0}'; BEGIN
  IF proof.outcome IS NULL OR proof.outcome NOT IN ('approve','decline') THEN RAISE EXCEPTION 'decision scope refused'; END IF;
  PERFORM set_config('north_star.principal_id',proof.principal_id::text,true);
  IF NOT platform.workflow_decide_approval((step->>'run')::uuid,(step->>'cursor')::integer,(step->>'fence')::bigint,
      step->>'planDigest',CASE proof.outcome WHEN 'approve' THEN 'APPROVED' ELSE 'DECLINED' END)
    THEN RAISE EXCEPTION 'reviewed workflow step is unavailable'; END IF;
  RETURN 'complete'; END $$;

-- What this person may decide, each company's steps on their own: the limit comes
-- after the question who may decide, so no other company's runs take a place. The
-- question depends on the operation and the company only (a create), so it is
-- asked once for each pair. `waits`: their own entry, while someone else decides.
CREATE FUNCTION north_star_internal.staff_workflow_choices(t uuid,e uuid,p uuid)
RETURNS TABLE (id uuid,company uuid,created_at timestamptz,waits boolean) LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH waiting AS MATERIALIZED (
    SELECT r.run_id,i.legal_entity_id AS company,r.created_at,r.release_id,plan.body#>>'{request,operationId}' AS operation_id,
        CASE WHEN plan.body#>'{request,input}' ? 'legalEntityId'
          THEN jsonb_build_object('legalEntityId',plan.body#>'{request,input,legalEntityId}') ELSE '{}' END AS place
      FROM north_star_internal.staff_workflow_decision_openings o
    JOIN platform.workflow_runs r USING (tenant_id,environment_id)
    JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
    JOIN platform.workflow_pending_approvals a ON (a.tenant_id,a.environment_id,a.run_id,a.fence)
      =(r.tenant_id,r.environment_id,r.run_id,r.execution_fence) AND a.status='PENDING'
    CROSS JOIN LATERAL (SELECT convert_from(a.plan,'UTF8')::jsonb AS body) plan
     WHERE (o.tenant_id,o.environment_id)=(t,e) AND r.status='WAITING' AND plan.body->>'companyId'=i.legal_entity_id::text
  ), step AS MATERIALIZED (
    SELECT asked.*,EXISTS (SELECT FROM north_star_internal.staff_workflow_deciders(
        t,e,asked.release_id,asked.operation_id,asked.place,NULL) d WHERE d.principal_id<>p) AS others
      FROM (SELECT DISTINCT release_id,operation_id,place FROM waiting) asked
     WHERE north_star_internal.staff_workflow_decider_holds(t,e,p,asked.release_id,asked.operation_id,asked.place)
  ), mine AS (
    SELECT w.run_id,w.company,w.created_at,CASE WHEN step.others
        THEN EXISTS (SELECT FROM north_star_internal.staff_workflow_starters(t,e,w.run_id) s WHERE s=p) ELSE false END AS waits
      FROM waiting w JOIN step USING (release_id,operation_id,place)
  )
  SELECT ranked.run_id,ranked.company,ranked.created_at,ranked.waits FROM (
    SELECT mine.*,row_number() OVER (PARTITION BY mine.waits ORDER BY mine.created_at DESC,mine.run_id) AS nth FROM mine) ranked
   WHERE ranked.nth<=64
$$;

-- 0208's text. Waiting steps come after every other pending decision, in 16
-- places of their own, counted by what this person may decide. A step of one's
-- own entry that a second person decides is told in 16 further places: the
-- starter may only decline it.
CREATE OR REPLACE FUNCTION platform.staff_review_choices(t uuid,e uuid,identity_key bytea)
RETURNS TABLE (kind text,target uuid,company uuid,label text) LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.staff_sessions; choice record; facts jsonb; steps integer := 0; told integer := 0; BEGIN
  s := north_star_internal.staff_decision_session(t,e,identity_key);
  FOR choice IN
    WITH c AS (SELECT * FROM north_star_internal.staff_decision_candidates(t,e)
      UNION ALL SELECT 'workflow',w.id,w.company,w.created_at,CASE WHEN w.waits THEN 'decline' ELSE 'approve' END
        FROM north_star_internal.staff_workflow_choices(t,e,s.principal_id) w)
    SELECT x.* FROM (
      (SELECT c.* FROM c WHERE c.kind NOT IN ('approver','workflow') ORDER BY c.created_at DESC,c.id,c.kind LIMIT 64)
      UNION ALL
      (SELECT c.* FROM c WHERE c.kind='workflow')
      UNION ALL
      (SELECT c.* FROM c WHERE c.kind='approver' ORDER BY c.created_at DESC,c.id LIMIT 52)) x
    ORDER BY x.kind='approver',x.kind='workflow',x.kind='workflow' AND x.answer='decline',x.created_at DESC,x.id,x.kind
  LOOP
    CONTINUE WHEN choice.kind='workflow' AND CASE choice.answer WHEN 'decline' THEN told ELSE steps END>=16; BEGIN
    facts := north_star_internal.staff_decision_terms(t,e,s.principal_id,choice.company,choice.kind,ARRAY[choice.id],choice.answer);
    kind := choice.kind; target := choice.id; company := choice.company;
    label := left(coalesce(facts #>> '{targets,0,label}',facts #>> '{targets,0,diff}',facts #>> '{targets,0,workflow}'),160);
    IF choice.kind='workflow' AND choice.answer='decline' THEN
      label := left(label,60)||' · your own entry started this, so it waits for another approver; you can only decline it';
      told := told+1;
    ELSIF choice.kind='workflow' THEN steps := steps+1; END IF;
    RETURN NEXT;
  EXCEPTION WHEN raise_exception THEN NULL; END; END LOOP; END $$;

-- 0209's text. A yes that no longer applies is recorded as not applied, with its
-- reason, instead of being tried until it expires behind "Confirmed".
CREATE OR REPLACE FUNCTION platform.staff_apply_decision(t uuid,e uuid,company uuid,kind text,evidence uuid,request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE proof platform.staff_decision_proofs; s platform.staff_sessions; identity_key bytea; facts jsonb; observed timestamptz; registration platform.staff_decision_kinds; verifier_action text; receipt jsonb; refusal_reason text; not_applied text; refused_detail text; BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'staff decision consumption requires READ COMMITTED'; END IF;
  SELECT * INTO STRICT proof FROM platform.staff_decision_proofs WHERE proof_id=evidence;
  IF (proof.tenant_id,proof.environment_id,proof.company_id) IS DISTINCT FROM (t,e,company)
    OR t IS DISTINCT FROM nullif(current_setting('north_star.tenant_id',true),'')::uuid
    OR e IS DISTINCT FROM nullif(current_setting('north_star.environment_id',true),'')::uuid
    THEN RAISE EXCEPTION 'decision proof scope changed'; END IF;
  registration := north_star_internal.staff_decision_registration(proof.decision_kind,proof.outcome,company,cardinality(proof.target_ids));
  IF registration.kind IS DISTINCT FROM kind THEN RAISE EXCEPTION 'decision proof scope changed'; END IF;
  SELECT identity_digest INTO identity_key FROM platform.staff_sessions WHERE family_id=proof.family_id;
  s := north_star_internal.staff_decision_session(t,e,identity_key);
  IF s.principal_id IS DISTINCT FROM proof.principal_id OR sha256(s.identity_digest) IS DISTINCT FROM proof.session_generation
    THEN RAISE EXCEPTION 'decision session changed'; END IF;
  -- The session row lock serializes consumers and revocation. A committed
  -- decision can return its receipt after the target ceases to be pending.
  SELECT jsonb_build_object('receipt',jsonb_build_object(
    'reference',d.proof_id,'request',d.request_id,'decidedAt',d.decided_at,'attempts',coalesce((
      SELECT jsonb_agg(a.activation_attempt_id ORDER BY array_position(proof.target_ids,a.preparation_id))
      FROM platform.release_approvals a WHERE (a.tenant_id,a.environment_id,a.staff_proof_id)=(t,e,evidence)
    ),'[]'::jsonb)) || jsonb_strip_nulls(jsonb_build_object('refusal',d.refusal,'reason',d.refusal_reason))) INTO receipt
  FROM platform.staff_decision_receipts d
  WHERE (d.tenant_id,d.environment_id,d.proof_id)=(t,e,evidence) AND d.xmin<>pg_current_xact_id()::xid;
  IF FOUND THEN
    PERFORM north_star_internal.staff_check_kind_authority(registration,t,e,proof.principal_id,company,proof.outcome,proof.target_ids);
    RETURN receipt; END IF; BEGIN
    facts := north_star_internal.staff_decision_terms(t,e,proof.principal_id,proof.company_id,proof.decision_kind,proof.target_ids,proof.outcome);
  EXCEPTION
    WHEN SQLSTATE 'PZ001' THEN
      IF kind<>'grant' THEN RAISE; END IF;
      refusal_reason := 'role-ceiling-changed';
    WHEN raise_exception THEN
      -- OWNER-SEAT-3: an owner-seat decision refused at the verifier is terminal.
      -- SOLE-OWNER-APPROVAL-1: so is an own approval the verifier now refuses.
      IF kind IN ('reviewer','approver','workflow') THEN not_applied := SQLERRM;
      ELSIF kind='customize' AND EXISTS (
          SELECT FROM jsonb_array_elements(proof.terms->'targets') signed WHERE signed ? 'ownApproval') THEN
        GET STACKED DIAGNOSTICS refused_detail = PG_EXCEPTION_DETAIL;
        not_applied := CASE WHEN refused_detail='another approver can now decide'
          THEN 'decision waits for another approver' ELSE SQLERRM END;
      ELSIF kind NOT IN ('grant','revoke') OR SQLERRM<>'decision target unavailable' THEN RAISE; END IF; END;
  -- The session serializes the proof. Read the clock after policy, pointer and
  -- target locks, and use that instant for both the receipt and membership.
  observed := platform.staff_observed_time();
  IF observed IS NULL OR observed<proof.authenticated_at OR observed>=proof.expires_at THEN RAISE EXCEPTION 'decision proof expired'; END IF;
  IF not_applied IS NULL AND kind IN ('reviewer','approver','workflow')
    AND sha256(convert_to(facts::text,'UTF8')) IS DISTINCT FROM proof.decision_digest THEN
    not_applied := 'reviewed decision changed'; END IF;
  IF not_applied IS NULL AND kind IN ('reviewer','approver') THEN BEGIN
      INSERT INTO platform.staff_decision_receipts(tenant_id,environment_id,proof_id,request_id,decided_at)
        VALUES(t,e,evidence,request,observed);
      EXECUTE format('SELECT north_star_internal.%I($1,$2)',registration.consume_function)
        INTO verifier_action USING proof,facts;
      RETURN facts || jsonb_build_object('verifierAction',verifier_action);
    EXCEPTION WHEN raise_exception OR check_violation THEN not_applied := SQLERRM; END; END IF;
  IF not_applied IS NOT NULL THEN
    not_applied := left(not_applied,200);
    INSERT INTO platform.staff_decision_receipts(tenant_id,environment_id,proof_id,request_id,decided_at,refusal,refusal_reason)
      VALUES(t,e,evidence,request,observed,'not-applied',not_applied);
    RETURN jsonb_build_object('receipt',jsonb_build_object('attempts','[]'::jsonb,'refusal','not-applied','reason',not_applied)); END IF;
  IF refusal_reason IS NOT NULL OR sha256(convert_to(facts::text,'UTF8')) IS DISTINCT FROM proof.decision_digest THEN
    IF kind NOT IN ('grant','revoke') THEN RAISE EXCEPTION 'reviewed decision changed'; END IF;
    refusal_reason := coalesce(refusal_reason,'review-required');
    INSERT INTO platform.staff_decision_receipts(tenant_id,environment_id,proof_id,request_id,decided_at,refusal)
      VALUES(t,e,evidence,request,observed,refusal_reason);
    RETURN jsonb_build_object('receipt',jsonb_build_object('attempts','[]'::jsonb,'refusal',refusal_reason)); END IF;
  INSERT INTO platform.staff_decision_receipts(tenant_id,environment_id,proof_id,request_id,decided_at)
    VALUES(t,e,evidence,request,observed);
  EXECUTE format('SELECT north_star_internal.%I($1,$2)',registration.consume_function)
    INTO verifier_action USING proof,facts;
  RETURN facts || jsonb_build_object('verifierAction',verifier_action); END $$;

-- No choices reader: this one's list depends on the person (staff_review_choices).
INSERT INTO platform.staff_decision_kinds(kind,outcomes,company_mode,max_targets,authority_function,label,display_order,
  terms_reader,consume_function)
VALUES ('workflow','{approve,decline}','required',1,'staff_platform_approver_authority','Decide a workflow step',8,
  'staff_workflow_target','staff_consume_workflow');

-- In a signed-in store a decided step names the proof consumed in the same
-- transaction, whoever writes it, and is never decided again.
ALTER TABLE platform.workflow_pending_approvals ADD COLUMN staff_proof_id uuid UNIQUE REFERENCES platform.staff_decision_proofs;
CREATE FUNCTION north_star_internal.staff_bind_workflow_decision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  NEW.staff_proof_id := NULL;
  IF NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot') THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND (OLD.status<>'PENDING' OR (NEW.tenant_id,NEW.environment_id,NEW.run_id,NEW.cursor,NEW.fence,NEW.plan,NEW.plan_digest)
      IS DISTINCT FROM (OLD.tenant_id,OLD.environment_id,OLD.run_id,OLD.cursor,OLD.fence,OLD.plan,OLD.plan_digest))
    THEN RAISE EXCEPTION 'a decided workflow step never changes'; END IF;
  IF NEW.status IN ('PENDING','STALE') AND NEW.decided_by IS NULL THEN RETURN NEW; END IF;
  SELECT proof.proof_id INTO NEW.staff_proof_id FROM platform.staff_decision_proofs proof
    JOIN platform.staff_decision_receipts receipt USING (tenant_id,environment_id,proof_id)
    CROSS JOIN LATERAL jsonb_array_elements(proof.terms->'targets') item
   WHERE (proof.tenant_id,proof.environment_id)=(NEW.tenant_id,NEW.environment_id) AND proof.decision_kind='workflow'
     AND receipt.xmin=pg_current_xact_id()::xid AND receipt.refusal IS NULL AND receipt.request_id=NEW.decision_request_id
     AND proof.principal_id=NEW.decided_by
     AND NEW.status=CASE proof.outcome WHEN 'approve' THEN 'APPROVED' WHEN 'decline' THEN 'DECLINED' END
     AND proof.company_id::text=convert_from(NEW.plan,'UTF8')::jsonb->>'companyId'
     AND (item->>'run',item->>'cursor',item->>'fence',item->>'planDigest')
       =(NEW.run_id::text,NEW.cursor::text,NEW.fence::text,NEW.plan_digest);
  IF NEW.staff_proof_id IS NULL THEN RAISE EXCEPTION 'workflow decision requires its current staff proof'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER zz_staff_bind_workflow_decision BEFORE INSERT OR UPDATE ON platform.workflow_pending_approvals
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.staff_bind_workflow_decision();

-- Does the step about to run still stand on a person's yes? Once a run has asked
-- about an operation, that operation runs only on a signed approval of these
-- exact figures, at the live fence, that no earlier step used, from a person who
-- may still decide it. A run that never asked keeps the unattended rules.
CREATE FUNCTION north_star_internal.staff_workflow_step_stands(t uuid,e uuid,run uuid,release uuid,fence bigint,effect uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH step AS (
    SELECT x.cursor,convert_from(j.canonical_bytes,'UTF8')::jsonb AS call FROM platform.workflow_effect_outbox x
      JOIN platform.workflow_journal j ON (j.tenant_id,j.environment_id,j.run_id,j.cursor,j.journal_id)
        =(x.tenant_id,x.environment_id,x.run_id,x.cursor,x.request_journal_id) AND j.kind='REQUEST'
     WHERE (x.tenant_id,x.environment_id,x.run_id,x.idempotency_key)=(t,e,run,effect)
  ), asked AS (
    SELECT a.*,convert_from(a.plan,'UTF8')::jsonb AS body FROM platform.workflow_pending_approvals a CROSS JOIN step
     WHERE (a.tenant_id,a.environment_id,a.run_id)=(t,e,run) AND a.cursor<step.cursor
       AND convert_from(a.plan,'UTF8')::jsonb#>>'{request,operationId}'=step.call->>'id'
  )
  SELECT EXISTS (SELECT FROM step) AND (NOT EXISTS (SELECT FROM asked) OR EXISTS (
    SELECT FROM asked CROSS JOIN step
      JOIN platform.staff_decision_proofs proof ON (proof.tenant_id,proof.environment_id,proof.proof_id,proof.principal_id)
        =(asked.tenant_id,asked.environment_id,asked.staff_proof_id,asked.decided_by)
     WHERE asked.status='APPROVED' AND asked.fence=staff_workflow_step_stands.fence
       AND proof.decision_kind='workflow' AND proof.outcome='approve' AND proof.company_id::text=asked.body->>'companyId'
       AND asked.body#>'{request,input}'=step.call->'input'
       AND NOT EXISTS (SELECT FROM platform.workflow_journal used WHERE (used.tenant_id,used.environment_id,used.run_id)=(t,e,run)
         AND used.kind='REQUEST' AND used.cursor>asked.cursor AND used.cursor<step.cursor
         AND convert_from(used.canonical_bytes,'UTF8')::jsonb-'kind'=step.call-'kind')
       AND north_star_internal.staff_workflow_decider_holds(t,e,proof.principal_id,release,step.call->>'id',step.call->'input')))
$$;

-- 0054's text, and in a signed-in store the question above. It is the last thing
-- asked before the write, in the write's transaction, under the policy lock.
CREATE OR REPLACE FUNCTION platform.workflow_lock_runnable_effect(
  requested_run uuid, requested_pointer uuid, requested_release uuid,
  requested_fence bigint, requested_effect uuid
) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$ BEGIN
  PERFORM 1
    FROM platform.workflow_runs AS r
    JOIN platform.workflow_effect_outbox AS e USING (tenant_id, environment_id, run_id)
    JOIN platform.workflow_definitions AS d USING (tenant_id, environment_id, release_id, workflow_id)
    JOIN platform.workflow_activation_watermarks AS w
      ON (w.tenant_id, w.environment_id, w.pointer_id, w.fence) =
         (r.tenant_id, r.environment_id, r.pointer_id, r.initial_fence)
    JOIN platform.workflow_activation_watermarks AS active
      ON (active.tenant_id, active.environment_id, active.pointer_id, active.fence, active.release_id, active.release_root) =
         (r.tenant_id, r.environment_id, r.pointer_id, r.execution_fence, r.release_id, r.release_root)
   WHERE r.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
     AND r.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
     AND d.automation_principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid
     AND r.run_id = requested_run AND r.pointer_id = requested_pointer AND r.release_id = requested_release
     AND r.execution_fence = requested_fence AND r.status = 'RUNNABLE'
     AND (r.execution_fence = r.initial_fence OR EXISTS (
       SELECT 1 FROM platform.workflow_retry_decisions AS retry
        WHERE (retry.tenant_id, retry.environment_id, retry.run_id, retry.fence) =
              (r.tenant_id, r.environment_id, r.run_id, r.execution_fence)
     ))
     AND e.idempotency_key = requested_effect
     AND w.verified_approval_binding AND active.verified_approval_binding
     AND w.definition_bindings->d.workflow_id->>'digest' = platform.workflow_definition_digest(d)
     AND active.definition_bindings->d.workflow_id->>'digest' = w.definition_bindings->d.workflow_id->>'digest'
   FOR UPDATE OF r;
  IF NOT FOUND THEN RETURN false; END IF;
  IF EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
    AND NOT north_star_internal.staff_workflow_step_stands(nullif(current_setting('north_star.tenant_id',true),'')::uuid,
      nullif(current_setting('north_star.environment_id',true),'')::uuid,requested_run,requested_release,requested_fence,requested_effect)
    THEN RAISE EXCEPTION 'workflow approval no longer stands' USING ERRCODE='PZ002'; END IF;
  RETURN true; END
$$;

REVOKE ALL ON FUNCTION north_star_internal.workflow_release_projection(uuid,uuid,uuid,text),
  north_star_internal.staff_workflow_decider_holds(uuid,uuid,uuid,uuid,text,jsonb),
  north_star_internal.staff_workflow_deciders(uuid,uuid,uuid,text,jsonb,uuid),north_star_internal.staff_workflow_starters(uuid,uuid,uuid),
  north_star_internal.staff_workflow_target(uuid,uuid,uuid,uuid,text,text,uuid),
  north_star_internal.staff_consume_workflow(platform.staff_decision_proofs,jsonb),
  north_star_internal.staff_workflow_choices(uuid,uuid,uuid),north_star_internal.staff_bind_workflow_decision(),
  north_star_internal.staff_workflow_step_stands(uuid,uuid,uuid,uuid,bigint,uuid) FROM PUBLIC;
